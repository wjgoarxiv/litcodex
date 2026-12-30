// Self-contained LitCodex CLI dispatcher. Side-effecting child processes remain
// behind dedicated modules; unknown routes return a plain usage error.
// `dispatch` is pure; `runCli` owns install/config/loop/hud/hook process routes.

import { statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { runForegroundAutoUpdate } from "./auto-update.js";
import {
	readEffortChoice,
	readLeadModelChoice,
	readModelChoice,
	readSubagentEffortChoice,
	readSubagentModelChoice,
} from "./cli-model-route.js";
import { acceptedModelIds, FALLBACK_CATALOG } from "./config-migration/catalog.js";
import { runConfigMigrateCli } from "./config-migration/cli.js";
import { runAgentFileProjectCli, runConfigAgentFileCli, runConfigAttributionCli } from "./install/agent-file/cli.js";
import { AGENT_GUIDE, RUN } from "./install/agent-guide.js";
import { parseHandoffChoice, runConfigAutoHandoffCli } from "./install/auto-handoff-setting.js";
import { runConfigAutonomyCli } from "./install/autonomy-setting.js";
import { resolveCodexHome } from "./install/codex.js";
import { managedPluginVersion } from "./install/doctor.js";
import { EXTENSION_IDS } from "./install/extensions-catalogue.js";
import { realFs, realSpawn, renderDryRunPlan, runDoctorCli, runInstallCli, runUninstallCli } from "./install/index.js";
import { VALUE_FLAGS } from "./install/install-options.js";
import { managedMarketplaceRoot } from "./install/marketplace.js";
import { runConfigParkNoticeCli } from "./install/park-notice-setting.js";
import { buildInstallPlan } from "./install/plan.js";
import { runConfigQualityGateCli } from "./install/quality-gates-setting.js";
import { renderInstallPlan } from "./install/render-plan.js";
import {
	renderSettings,
	runConfigSettingCli,
	SETTING_KEYS,
	SETTING_VERB_KEYS,
	settingRows,
	settingValueKnown,
	unknownSettingMessage,
} from "./install/settings-command.js";
import { ternFiles } from "./install/tern-bar.js";
import { renderBanner, shouldDecorate } from "./ui.js";
import { maybeNotifyAndRefresh } from "./update-check.js";

/** Error code emitted when a subcommand is not in the routing table. */
export const UNKNOWN_COMMAND_CODE = "LITCODEX_INSTALL_UNKNOWN_COMMAND" as const;

/** Router usage code (EX_USAGE) for an unknown `config` sub-subcommand. */
export const CONFIG_USAGE_EXIT_CODE = 64 as const;

/** Outcome of dispatching an argv vector. Pure: no process side effects. */
export interface DispatchResult {
	readonly stdout: string;
	readonly stderr: string;
	readonly exitCode: number;
}

/** A route handler for the PURE router. Receives args AFTER the subcommand token. */
type RouteHandler = (rest: readonly string[], dryRun: boolean) => DispatchResult;

const manifest = createRequire(import.meta.url)("../package.json") as { version: string };

const ok = (stdout: string): DispatchResult => ({ stdout, stderr: "", exitCode: 0 });

/**
 * Pure dry-run install plan renderer for the synchronous router. Resolves typed options from the
 * process env WITHOUT any spawn or fs write, then renders the ordered LitCodex plan text.
 */
function renderInstallDryRun(rest: readonly string[]): string {
	const codexHome = resolveCodexHome(process.env);
	const plan = buildInstallPlan({
		dryRun: true,
		noTui: rest.includes("--no-tui"),
		autonomous: rest.includes("--codex-autonomous"),
		force: rest.includes("--force"),
		json: rest.includes("--json"),
		yes: rest.includes("--yes"),
		noAgentFile: rest.includes("--no-agent-file"),
		profile: readModelChoice(rest),
		leadModel: readLeadModelChoice(rest),
		effort: readEffortChoice(rest),
		subagentModel: readSubagentModelChoice(rest),
		subagentEffort: readSubagentEffortChoice(rest),
		reconfigure: rest.includes("--reconfigure") || rest.includes("--managed-upgrade"),
		codexHome,
		repoUrl: managedMarketplaceRoot(codexHome),
		repoRoot: process.cwd(),
	});
	return `${renderInstallPlan(plan)}\n`;
}

const SCREEN_STATUS_VERB = /^(?:on|off|status|light|dark|truecolor|256)$/u;

/**
 * Pure synchronous router. For `install --dry-run` it renders the real plan (pure). For the other
 * side-effecting routes it returns a non-error placeholder (the real work runs in `runCli`), so the
 * routing-level contract (known route ≠ exit 1, no forwarder token) is unit-testable without I/O.
 */
const ROUTES: Readonly<Record<string, RouteHandler>> = {
	install: (rest, dryRun) => (dryRun ? ok(renderInstallDryRun(rest)) : ok("litcodex install\n")),
	doctor: () => ok("litcodex doctor\n"),
	extensions: () => ok("litcodex extensions\n"),
	tern: () => ok("litcodex tern\n"),
	uninstall: () => ok("litcodex uninstall\n"),
	"agent-file": (rest) => {
		if (rest[0] === "--help" || rest[0] === "-h" || rest[0] === "project") {
			return ok("litcodex agent-file project [--dir <path>]\n");
		}
		return {
			stdout: "",
			stderr: "Usage: litcodex agent-file project [--dir <path>]\n",
			exitCode: 64,
		};
	},
	config: configRouteHandler,
	loop: () => ok("litcodex loop\n"),
	why: (rest) =>
		rest.join(" ").trim() === ""
			? { stdout: "", stderr: 'Usage: litcodex why "<prompt>"\n', exitCode: 64 }
			: ok("litcodex why\n"),
	hud: () => ok("litcodex hud\n"),
	statusline: () => ok(""),
	run: () => ok("litcodex run\n"),
	"screen-status": (rest) =>
		rest.length === 1 && SCREEN_STATUS_VERB.test(rest[0] ?? "")
			? ok(`litcodex screen-status ${rest[0]}\n`)
			: {
					stdout: "",
					stderr: "Usage: litcodex screen-status on|off|status or light|dark|truecolor|256\n",
					exitCode: 64,
				},
	sunset: (rest) =>
		rest.length === 1 && (rest[0] === "on" || rest[0] === "off" || rest[0] === "status")
			? ok(`litcodex sunset ${rest[0]}\n`)
			: { stdout: "", stderr: "Usage: litcodex sunset on|off|status\n", exitCode: 64 },
	hook: () => ok("litcodex hook\n"),
	update: () => ok("litcodex update\n"),
	path: () => ok("litcodex path\n"),
	prune: () => ok("litcodex prune\n"),
	invite: () => ok("litcodex invite\n"),
	sessions: () => ok("litcodex sessions\n"),
	evidence: () => ok("litcodex evidence\n"),
	"workflow-check": () => ok("litcodex workflow-check\n"),
	"workflow-stage": () => ok("litcodex workflow-stage\n"),
};

/**
 * Synchronous arm of the `config` route. The real `config migrate` work is async and is run by
 * `runCli` BEFORE `dispatch`; this sync handler only handles routing-level outcomes: an unknown
 * sub-subcommand → usage exit 64; a recognized `config migrate` → exit 0 placeholder.
 */
function configRouteHandler(rest: readonly string[]): DispatchResult {
	if (rest[0] === "migrate") {
		return ok("");
	}
	if (rest[0] === "agentFile" && rest.length === 2 && (rest[1] === "on" || rest[1] === "off")) {
		return ok("");
	}
	if (rest[0] === "attribution" && rest.length === 2 && (rest[1] === "keep" || rest[1] === "off")) {
		return ok("");
	}
	if (rest[0] === "autonomy" && rest.length === 2 && ["zero-touch", "ask", "status"].includes(rest[1] ?? "")) {
		return ok("");
	}
	if (rest[0] === "park-notice" && rest.length === 2 && ["on", "off", "status"].includes(rest[1] ?? "")) {
		return ok("");
	}
	if (
		rest[0] === "auto-handoff" &&
		rest.length === 2 &&
		(rest[1] === "status" || parseHandoffChoice(rest[1]) !== null)
	) {
		return ok("");
	}
	if (
		rest[0] === "receipt-gate" &&
		rest.length === 2 &&
		["off", "shadow", "enforce", "status"].includes(rest[1] ?? "")
	) {
		return ok("");
	}
	if (rest[0] === "verify-nudge" && rest.length === 2 && ["on", "off", "status"].includes(rest[1] ?? "")) {
		return ok("");
	}
	if (rest.length === 0) return ok("");
	if (rest.length === 2 && settingValueKnown(rest[0] ?? "", rest[1])) return ok("");
	if ((rest[0] === "screen-status" || rest[0] === "sunset") && rest.length === 2) {
		return (ROUTES[rest[0]] as RouteHandler)(rest.slice(1), false);
	}
	const sub = rest[0] ?? "<none>";
	if (SETTING_KEYS.includes(sub)) {
		return {
			stdout: "",
			stderr: `litcodex config ${sub}: unknown value "${rest[1] ?? "<none>"}". Run \`litcodex config\` to see its choices. Nothing was changed.\n`,
			exitCode: CONFIG_USAGE_EXIT_CODE,
		};
	}
	return { stdout: "", stderr: unknownSettingMessage(sub), exitCode: CONFIG_USAGE_EXIT_CODE };
}

const KNOWN_SUBCOMMANDS = Object.keys(ROUTES);

/** `tern`: with the line about Tern, which nobody without Tern needs. */
function renderHelp(tern: boolean): string {
	const modelIds = acceptedModelIds().join("|");
	return [
		"litcodex — self-contained LitCodex CLI for Codex",
		`Are you an agent? Run ${RUN} install --agent`,
		"",
		"Usage:",
		"  litcodex install [--dry-run] [options]   Install LitCodex into Codex (adds the round-ends icon font on macOS and Linux)",
		"  litcodex doctor                          Diagnose the LitCodex install",
		"  litcodex uninstall                       Remove LitCodex from Codex",
		"  litcodex update [--dry-run]              Check the registry now and install the newest LitCodex (rolls back on failure)",
		"  litcodex prune [--json] [--root <dir>]   Report the AGENTS.md text Codex loads every session (changes nothing)",
		"  litcodex invite [@<github-id>] [--json]  Record who invited you (on this machine only); bare: the line to share",
		"  litcodex sessions [--json]               List this project's live LIT sessions, newest first",
		"  litcodex evidence [--session <id>]       Print criteria, lanes and gates (writes nothing)",
		"  litcodex workflow-check [--json]         Report whether Codex has hooks, plugins, goals and helper agents on",
		"  litcodex workflow-stage <family> <stage> Move the LIT card's workflow map (families: main, research, loop)",
		`  litcodex extensions list|check|install|update|remove|prune-backups|prune-versions  Manage the ${EXTENSION_IDS.length} LitFamily extensions (dry run until --yes)`,
		...(tern
			? [
					"  litcodex tern install|remove|status      Show the LIT card and status line inside Tern's Codex chats (asks first)",
				]
			: []),
		"  litcodex config                          Show every setting, its value and its choices (writes nothing)",
		"  litcodex config migrate                  Migrate Codex config for LitCodex",
		"  litcodex config mark on|meta|off         Mark files the extension engines make: visible mark and metadata, metadata only, or none",
		"  litcodex config club on|off              Show the club look on the card once an inviter is recorded (on by default)",
		"  litcodex config look on|still|off        Theme and moving backdrop in the app card (on by default)",
		"  litcodex config motion full|subtle|off   Card motion level (full by default)",
		"  litcodex config accent sunset|amber|lime|violet|rose  Card accent colour (sunset by default)",
		"  litcodex config appearance auto|dark|light  Card colour appearance (auto by default)",
		"  litcodex config band always|auto|off     Show the card always, only during active tasks (auto), or never (off)",
		"  litcodex config notify off|finish|finish+sound  Notify when LIT work completes or a long turn ends (off by default)",
		"  litcodex config screen-status|sunset <value>  The same as litcodex screen-status or litcodex sunset",
		"  litcodex config agentFile on|off        Add or remove the LitFamily block in the global AGENTS.md",
		"  litcodex config attribution keep|off    Ask the model not to add AI attribution to commits and PRs (a request, not a guarantee)",
		"  litcodex config autonomy zero-touch|ask|status  How start-work runs: every local step on its own, or park outward steps for `lit approve`",
		"  litcodex config auto-handoff <percent|off|status>  Default percent of the context window for the automatic handoff, in every project (40 unless set)",
		"  litcodex config park-notice on|off|status  Show one line in the thread for each step a start-work run parks (on by default)",
		"  litcodex config receipt-gate off|shadow|enforce|status  Warn (shadow, the default) or hold the turn (enforce) when lit code changed after the last passing check",
		"  litcodex config verify-nudge on|off|status  Hold a turn once after a code edit with no check since (off by default)",
		"  litcodex agent-file project [--dir <path>] Add the LitFamily block to a repo AGENTS.md",
		"  litcodex loop <sub>                      Run a Lit-Loop subcommand",
		'  litcodex why "<prompt>"                  Show which route a prompt takes and the rule that chose it (writes nothing)',
		"  litcodex hud [--session <id>] [--once]   Watch the LIT card live from a second terminal window",
		"  litcodex screen-status on|off|status     Colour the LIT card; terminal `codex` only (off by default)",
		"  litcodex screen-status light|dark|truecolor|256",
		"                                           Fit that colour to a white window, or to 256 colours",
		"  litcodex statusline                      Print the newest LIT status as one line for a status line command",
		"  litcodex sunset on|off|status            Show the LIT sunset in the footer of the terminal `codex` (off by default)",
		"  litcodex run [-- <codex args>]           Run Codex with a live LIT panel in the bottom rows of this terminal",
		"  litcodex path                            Print the installed plugin folder (or the install line, exit 1)",
		"  litcodex hook user-prompt-submit         Run the UserPromptSubmit hook",
		"  litcodex --dry-run <command>             Resolve a command without applying it",
		"  litcodex --help                          Show this help",
		"  litcodex --version                       Show the @litfamily/litcodex version",
		"",
		"Install model options:",
		`  --model <${modelIds}> Select the LEAD model (default: ${FALLBACK_CATALOG.current.model})`,
		"  --effort <low|medium|high|xhigh|max|ultra> Select LEAD reasoning effort (catalog validated)",
		`  --subagent-model <${modelIds}> Select the helper route (default: ${FALLBACK_CATALOG.roles["default"]?.model ?? FALLBACK_CATALOG.current.model})`,
		"  --subagent-effort <low|medium|high|xhigh|max|ultra> Select helper effort (catalog validated)",
		"  --yes                                    Keep defaults; never prompt",
		"  --no-agent-file                        Skip the global AGENTS.md block for this run",
		"  --allow-downgrade                        Put this copy in place even when a newer LitCodex is installed",
		"  --permission-mode <safe|balanced|yolo>   Print the Codex flags for that mode; LitCodex writes no permission setting",
		"  --auto-handoff <percent|off>             Save the default percent of the context window for the automatic handoff (1-99)",
		"  --sunset-footer                          Turn on the LIT sunset in the Codex footer (Codex 0.172 or later)",
		"  --agent                                  Print the install guide for coding agents and stop",
		"  --reconfigure                           Explicitly apply the choice to the root model/effort",
		"  --no-auto-update                        Skip the foreground update barrier for this command",
		"",
		"Examples:",
		"  litcodex install",
		"  litcodex doctor",
		"  litcodex --dry-run install --no-tui",
		"",
	].join("\n");
}

function renderUnknown(subcommand: string): DispatchResult {
	const usage = [
		`${UNKNOWN_COMMAND_CODE}: unknown subcommand "${subcommand}".`,
		`Known subcommands: ${KNOWN_SUBCOMMANDS.join(", ")}.`,
		"Run `litcodex --help` for usage.",
		"",
	].join("\n");
	return { stdout: "", stderr: usage, exitCode: 1 };
}

function writeCliBanner(argv: readonly string[]): void {
	if (argv.includes("--json") || argv.includes("--no-tui")) return;
	process.stdout.write(
		renderBanner({
			version: manifest.version,
			tty: Boolean((process.stdout as NodeJS.WriteStream).isTTY),
			columns: (process.stdout as NodeJS.WriteStream).columns,
			color:
				shouldDecorate({
					isTty: Boolean((process.stdout as NodeJS.WriteStream).isTTY),
					env: process.env,
					noTui: argv.includes("--no-tui"),
					json: argv.includes("--json"),
				}) && !argv.includes("--dry-run"),
		}),
	);
}

/**
 * Pure dispatcher. Parses argv (already sliced past `node bin`), strips the position-independent
 * `--dry-run` flag, answers `--help`/`--version` locally, and routes the first non-flag token.
 * Unknown token → exit 1. No process spawns. No forwarding.
 * The help only looks whether a file of Tern's is here.
 */
export function dispatch(argv: readonly string[], hasTern = () => ternFiles(process.env).length > 0): DispatchResult {
	const dryRun = argv.includes("--dry-run");
	const rest = argv.filter((token) => token !== "--dry-run");

	if (rest.includes("--help") || rest.includes("-h")) {
		return ok(renderHelp(rest[0] === "tern" || hasTern()));
	}
	if (rest.includes("--version") || rest.includes("-v")) {
		return ok(`${manifest.version}\n`);
	}

	const subcommand = rest[0];
	if (subcommand === undefined) {
		return ok(renderHelp(hasTern()));
	}

	const handler = ROUTES[subcommand];
	if (handler === undefined) {
		return renderUnknown(subcommand);
	}
	return handler(rest.slice(1), dryRun);
}

/**
 * Async process entry used by `bin/litcodex.js`. It owns the side-effecting routes: install/doctor/
 * uninstall (install/* modules, which are the ONLY code that ever spawns `codex`), `config migrate`
 * (M13, in-process), and the bundled `@litcodex/lit-loop` runtime routes `loop`/`hook`. `run` starts
 * Codex itself from its own module (run.ts), only when the user asks for it. Returns the integer exit
 * code; the bin owns `process.exit`. No forwarding, no harness.
 */
export async function runCli(rawArgv: readonly string[]): Promise<number> {
	// `run` passes everything after `--` to Codex untouched, so it is routed before any flag is read.
	const split = rawArgv.indexOf("--");
	const own = split < 0 ? rawArgv : rawArgv.slice(0, split);
	if (own.find((token) => !token.startsWith("--dry-run")) === "run") {
		return runRoute(own, split < 0 ? [] : rawArgv.slice(split + 1));
	}
	if (asksForGuide(own)) {
		process.stdout.write(AGENT_GUIDE);
		return 0;
	}
	const normalized = normalizeDryRunValue(rawArgv);
	if (typeof normalized === "string") {
		process.stderr.write(
			`litcodex: ${normalized} is not a valid --dry-run; use --dry-run, --dry-run=true or --dry-run=false. Nothing was changed.\n`,
		);
		return USAGE_EXIT_CODE;
	}
	const argv = normalized;
	const dryRun = argv.includes("--dry-run");
	const rest = argv.filter((token) => token !== "--dry-run");
	const head = rest[0];
	const isHelp = rest.includes("--help") || rest.includes("-h");
	const isVersion = rest.includes("--version") || rest.includes("-v");

	// Read-only routes: a dry run is the real run.
	if (head === "prune") {
		const { pruneCommand } = await import("@litcodex/lit-loop/dist/prune.js");
		return pruneCommand(rest.slice(1), {
			cwd: process.cwd(),
			env: process.env,
			stdout: process.stdout,
			stderr: process.stderr,
		});
	}
	if (head === "evidence") {
		const { evidenceCommand } = await import("@litcodex/lit-loop/dist/evidence-view.js");
		return evidenceCommand(rest.slice(1), {
			cwd: process.cwd(),
			env: process.env,
			stdout: process.stdout,
			stderr: process.stderr,
		});
	}
	if (head === "sessions") {
		const { sessionsCommand } = await import("@litcodex/lit-loop/dist/sessions-list.js");
		return sessionsCommand(rest.slice(1), { cwd: process.cwd(), stdout: process.stdout, stderr: process.stderr });
	}
	if (head === "workflow-check") {
		const { workflowCheckCommand } = await import("./workflow-check.js");
		return workflowCheckCommand(rest.slice(1), { stdout: process.stdout, stderr: process.stderr, env: process.env });
	}
	if (head === "invite") {
		const { inviteCommand } = await import("@litcodex/lit-loop/dist/invite.js");
		if (dryRun && rest.length > 1 && !isHelp) {
			return writeDryRun(`litcodex invite ${rest.slice(1).join(" ")}`, [
				`Record the inviter in ${resolveCodexHome(process.env)}/litcodex/invite.json unless one is already there`,
			]);
		}
		return inviteCommand(rest.slice(1), { env: process.env, stdout: process.stdout, stderr: process.stderr });
	}
	if (head === "workflow-stage") {
		if (dryRun && !isHelp) {
			return writeDryRun(`litcodex workflow-stage ${rest.slice(1).join(" ")}`.trimEnd(), [
				"Record the stage on this session's workflow stack under .litcodex/",
			]);
		}
		const { workflowStageCommand } = await import("./workflow-check.js");
		return workflowStageCommand(rest.slice(1), {
			stdout: process.stdout,
			stderr: process.stderr,
			cwd: process.cwd(),
			env: process.env,
		});
	}
	if (head === "update") {
		const { updateCommand } = await import("./update-command.js");
		return updateCommand(dryRun ? [...rest.slice(1), "--dry-run"] : rest.slice(1), {
			stdout: process.stdout,
			stderr: process.stderr,
			env: process.env,
			current: manifest.version,
			// The icon font comes with an update, with no question, on macOS and Linux; "already here" is not worth a line.
			iconFont: async () => {
				if (process.platform === "win32") return null;
				const { addIconFont } = await import("./install/icon-font.js");
				const result = await addIconFont({ env: process.env, codexHome: resolveCodexHome(process.env) });
				return result.status === "present" ? null : result.line;
			},
			// After a successful update: one y/N offer of the extension pack in a terminal, one line anywhere else; then
			// the LIT card in Tern, brought up to date where it is in and asked about once where it is not.
			afterUpdated: async () => {
				const { offerExtensionPack } = await import("./install/extensions-offer.js");
				const { terminalPrompt } = await import("./install/extensions.js");
				const { offerTernBar } = await import("./install/tern-bar.js");
				const prompt = terminalPrompt(process.env);
				const asking = {
					env: process.env,
					interactive: prompt.interactive,
					write: (text: string) => process.stdout.write(text),
					confirm: async ({ question }: { question: string }) =>
						/^y(es)?$/iu.test((await prompt.ask(question)).trim()),
				};
				await offerExtensionPack({ ...asking, cwd: process.cwd() });
				await offerTernBar(asking);
			},
			payloadVersion: () => managedPluginVersion(realFs, managedMarketplaceRoot(resolveCodexHome(process.env))),
			reinstall: () => runInstallCli(["--yes", "--no-auto-update"]),
		});
	}

	if (head === "config" && (rest[1] === "screen-status" || rest[1] === "sunset")) {
		// The settings list names these two; their own commands do the work.
		return runCli(dryRun ? [...rest.slice(1), "--dry-run"] : rest.slice(1));
	}

	if (head === "hud") {
		// Read-only, so a dry run is the real run; `hud --help` prints the command's own usage.
		const { hudCommand } = await import("@litcodex/lit-loop/dist/hud-cli.js");
		return hudCommand(rest.slice(1), {
			stdin: process.stdin,
			stdout: process.stdout,
			stderr: process.stderr,
			env: process.env,
		});
	}

	if (head === "extensions") {
		// Every write verb is a dry run until --yes; a global --dry-run wins over --yes.
		// In a terminal, install / update / remove without --yes ask one y/N after the plan; a global --dry-run never does.
		const { runExtensionsCliAsking, terminalPrompt } = await import("./install/extensions.js");
		const args = rest.slice(1).filter((token) => !(dryRun && token === "--yes"));
		return runExtensionsCliAsking(
			args,
			{ stdout: process.stdout, stderr: process.stderr, env: process.env, cwd: process.cwd() },
			{},
			terminalPrompt(process.env, !dryRun),
		);
	}

	if (head === "tern" && !isHelp) {
		const { ternCommand } = await import("./install/tern-bar.js");
		const { terminalPrompt } = await import("./install/extensions.js");
		return ternCommand(
			rest.slice(1).filter((token) => !(dryRun && token === "--yes")),
			{ stdout: process.stdout, stderr: process.stderr, env: process.env },
			terminalPrompt(process.env, !dryRun),
		);
	}

	if (head === "statusline" && !isHelp) {
		// Read-only and always exit 0, so a dry run is the real run.
		const { statuslineCommand } = await import("@litcodex/lit-loop/dist/statusline.js");
		return statuslineCommand(rest.slice(1), { stdin: process.stdin, stdout: process.stdout, env: process.env });
	}

	if (head === "screen-status") {
		const { screenStatusCommand } = await import("@litcodex/lit-loop/dist/screen-status.js");
		const verb = rest[1];
		if (dryRun && verb !== "status" && SCREEN_STATUS_VERB.test(verb ?? "") && rest.length === 2) {
			return writeDryRun(`litcodex screen-status ${verb}`, [
				`Write ${resolveCodexHome(process.env)}/litcodex/screen-status.json with the card colour ${verb}`,
			]);
		}
		return screenStatusCommand(rest.slice(1), { stdout: process.stdout, stderr: process.stderr, env: process.env });
	}

	if (head === "sunset") {
		const { sunsetCommand } = await import("./sunset.js");
		const verb = rest[1];
		if (dryRun && (verb === "on" || verb === "off") && rest.length === 2) {
			return writeDryRun(`litcodex sunset ${verb}`, [
				`${verb === "on" ? "Choose" : "Remove"} the LIT sunset footer in ${resolveCodexHome(process.env)}/config.toml`,
			]);
		}
		return sunsetCommand(rest.slice(1), {
			stdout: process.stdout,
			stderr: process.stderr,
			env: process.env,
			fs: realFs,
			spawn: realSpawn,
		});
	}

	if (!isHelp && !isVersion) {
		if (head === "config" && rest[1] === "migrate") {
			const passthrough = dryRun ? [...rest.slice(2), "--dry-run"] : rest.slice(2);
			if (!passthrough.includes("--session-start")) writeCliBanner(passthrough);
			return runConfigMigrateCli(passthrough);
		}

		if (head === "config" && rest.length === 1) {
			// Read-only, so a dry run is the real run.
			const codexHome = resolveCodexHome(process.env);
			process.stdout.write(renderSettings(settingRows({ codexHome, env: process.env, cwd: process.cwd() })));
			return 0;
		}

		if (head === "config" && SETTING_VERB_KEYS.includes(rest[1] ?? "")) {
			const key = rest[1] as string;
			if (dryRun && settingValueKnown(key, rest[2]) && rest.length === 3) {
				return writeDryRun(`litcodex config ${key} ${rest[2]}`, [
					`Write ${resolveCodexHome(process.env)}/litcodex/settings.json with ${key} ${rest[2]}`,
				]);
			}
			return runConfigSettingCli(key, rest.slice(2), {
				out: process.stdout,
				err: process.stderr,
				codexHome: resolveCodexHome(process.env),
				env: process.env,
			});
		}

		if (head === "config" && rest[1] === "agentFile") {
			if (dryRun) {
				return writeDryRun(`litcodex config agentFile ${rest[2] ?? ""}`.trimEnd(), [
					`${rest[2] === "off" ? "Remove" : "Write"} the LitFamily block in the global AGENTS.md (dry run: writes no file)`,
				]);
			}
			return runConfigAgentFileCli(rest.slice(2), {
				env: process.env,
				out: process.stdout,
				err: process.stderr,
				codexHome: resolveCodexHome(process.env),
				version: manifest.version,
			});
		}

		if (head === "config" && rest[1] === "attribution") {
			if (dryRun) {
				return writeDryRun(`litcodex config attribution ${rest[2] ?? ""}`.trimEnd(), [
					`${rest[2] === "off" ? "Add" : "Remove"} the attribution request line in the LitFamily block of the global AGENTS.md (dry run: writes no file)`,
				]);
			}
			return runConfigAttributionCli(rest.slice(2), {
				env: process.env,
				out: process.stdout,
				err: process.stderr,
				codexHome: resolveCodexHome(process.env),
				version: manifest.version,
			});
		}

		if (head === "config" && rest[1] === "autonomy") {
			if (dryRun && rest[2] !== "status") {
				return writeDryRun(`litcodex config autonomy ${rest[2] ?? ""}`.trimEnd(), [
					`Write ${resolveCodexHome(process.env)}/litcodex/autonomy.json with the start-work mode ${rest[2] ?? ""}`.trimEnd(),
				]);
			}
			return runConfigAutonomyCli(rest.slice(2), {
				out: process.stdout,
				err: process.stderr,
				codexHome: resolveCodexHome(process.env),
			});
		}

		if (head === "config" && (rest[1] === "receipt-gate" || rest[1] === "verify-nudge")) {
			const key = rest[1];
			if (dryRun && rest[2] !== "status") {
				return writeDryRun(`litcodex config ${key} ${rest[2] ?? ""}`.trimEnd(), [
					`Write ${resolveCodexHome(process.env)}/litcodex/quality-gates.json with ${key} ${rest[2] ?? ""}`.trimEnd(),
				]);
			}
			return runConfigQualityGateCli(key, rest.slice(2), {
				out: process.stdout,
				err: process.stderr,
				codexHome: resolveCodexHome(process.env),
			});
		}

		if (head === "config" && rest[1] === "auto-handoff") {
			if (dryRun && rest[2] !== "status") {
				return writeDryRun(`litcodex config auto-handoff ${rest[2] ?? ""}`.trimEnd(), [
					`Write ${resolveCodexHome(process.env)}/litcodex/auto-handoff.json with the default ${rest[2] ?? ""}`.trimEnd(),
				]);
			}
			return runConfigAutoHandoffCli(rest.slice(2), {
				out: process.stdout,
				err: process.stderr,
				codexHome: resolveCodexHome(process.env),
			});
		}

		if (head === "config" && rest[1] === "park-notice") {
			if (dryRun && rest[2] !== "status") {
				return writeDryRun(`litcodex config park-notice ${rest[2] ?? ""}`.trimEnd(), [
					`Write ${resolveCodexHome(process.env)}/litcodex/park-notice.json with the park notice ${rest[2] ?? ""}`.trimEnd(),
				]);
			}
			return runConfigParkNoticeCli(rest.slice(2), {
				out: process.stdout,
				err: process.stderr,
				codexHome: resolveCodexHome(process.env),
			});
		}

		if (head === "agent-file") {
			if (dryRun) {
				return writeDryRun("litcodex agent-file project", [
					"Write the LitFamily project block into <dir>/AGENTS.md (no backup; a mistyped --dir is never created)",
				]);
			}
			return runAgentFileProjectCli(rest.slice(1), {
				cwd: process.cwd(),
				out: process.stdout,
				err: process.stderr,
				version: manifest.version,
			});
		}

		if (head === "install") {
			// Preserve position-independent --dry-run: pass the args after `install`, re-injecting
			// --dry-run (which `rest` already stripped) so the flag survives regardless of position.
			const installArgs = dryRun ? [...rest.slice(1), "--dry-run"] : rest.slice(1);
			const exitCode = await runInstallCli(installArgs);
			const barrierExitCode = notifyAfterManagementCommand("install", argv, exitCode);
			return barrierExitCode ?? exitCode;
		}
		if (head === "doctor") {
			const exitCode = runDoctorCli(rest.slice(1));
			const barrierExitCode = notifyAfterManagementCommand("doctor", argv, exitCode);
			return barrierExitCode ?? exitCode;
		}
		if (head === "path") {
			const refused = refuseUnknownOptions("path", rest.slice(1), []);
			if (refused !== undefined) return refused;
			const folder = join(managedMarketplaceRoot(resolveCodexHome(process.env)), "plugins", "litcodex");
			const manifest = join(folder, ".codex-plugin", "plugin.json");
			let installed = false;
			try {
				installed = statSync(folder).isDirectory() && statSync(manifest).isFile();
			} catch {
				installed = false;
			}
			if (installed) {
				process.stdout.write(`${folder}\n`);
				return 0;
			}
			process.stderr.write(
				`litcodex is not installed in ${resolveCodexHome(process.env)}. Install it first: ${RUN} install\n`,
			);
			return 1;
		}
		if (head === "uninstall") {
			const refused = refuseUnknownOptions("uninstall", rest.slice(1), ["--json", "--no-tui", "--no-auto-update"]);
			if (refused !== undefined) return refused;
			return runUninstallCli(dryRun ? [...rest.slice(1), "--dry-run"] : rest.slice(1));
		}
		if (head === "loop" && dryRun && rest[1] !== undefined && Object.hasOwn(LOOP_WRITE_STEPS, rest[1])) {
			return writeDryRun(`litcodex loop ${rest[1]}`, [LOOP_WRITE_STEPS[rest[1]] as string]);
		}
		if (head === "hook" && dryRun) {
			return writeDryRun(`litcodex hook ${rest[1] ?? ""}`.trimEnd(), [
				"Read the hook payload from stdin and run the hook (skipped: hooks change session and project state)",
			]);
		}
		if (head === "why") {
			const prompt = rest.slice(1);
			if (prompt.join(" ").trim() === "") return dispatchExit(dispatch(rest));
			const { whyCommand } = await import("@litcodex/lit-loop/dist/route-why.js");
			return whyCommand(prompt, { stdout: process.stdout, stderr: process.stderr });
		}
		if (head === "loop") {
			const { loopCommand } = await import("@litcodex/lit-loop/dist/loop-cli.js");
			return loopCommand(rest.slice(1), { stdout: process.stdout, stderr: process.stderr, stdin: process.stdin });
		}
		if (head === "hook") {
			if (
				rest[1] !== "user-prompt-submit" &&
				rest[1] !== "stop" &&
				rest[1] !== "session-start" &&
				rest[1] !== "post-compact"
			) {
				return dispatchExit(renderUnknown(rest[1] ?? "hook"));
			}
			const hooks = await import("@litcodex/lit-loop/dist/hook-cli.js");
			if (rest[1] === "stop")
				return hooks.runStopPlanPersistenceHookCli(process.stdin, process.stdout, process.stderr);
			if (rest[1] === "session-start")
				return hooks.runSessionStartHookCli(process.stdin, process.stdout, process.stderr);
			if (rest[1] === "post-compact")
				return hooks.runPostCompactHookCli(process.stdin, process.stdout, process.stderr);
			return hooks.runUserPromptSubmitHookCli(process.stdin, process.stdout, process.stderr);
		}
	}

	// The human-facing dispatcher routes get the same banner as install/doctor/uninstall. Machine
	// routes return above so their JSON/additionalContext protocols remain byte-for-byte intact.
	const result = dispatch(argv);
	const exitCode = dispatchExit(result);
	if (!isVersion && result.exitCode === 0 && result.stdout.length > 0) {
		writeCliBanner(argv);
	}
	return exitCode;
}

/** `--agent` alone or with `install`, beside any other flag. */
function asksForGuide(own: readonly string[]): boolean {
	if (!own.includes("--agent")) return false;
	const isValue = (at: number): boolean => VALUE_FLAGS.some((flag) => flag === own[at - 1]);
	const command = own.find((token, at) => !token.startsWith("-") && !isValue(at));
	return own[0] === "install" || own[0] === "--agent" || command === undefined || command === "install";
}

/** `litcodex run [--dry-run] [--help] [-- <codex args>]`; Codex's own arguments go only after `--`. */
async function runRoute(own: readonly string[], codexArgs: readonly string[]): Promise<number> {
	const { findCodex, RUN_HELP_TEXT, runCommand } = await import("./run.js");
	const normalized = normalizeDryRunValue(own);
	if (typeof normalized === "string") {
		process.stderr.write(
			`litcodex: ${normalized} is not a valid --dry-run; use --dry-run, --dry-run=true or --dry-run=false. Nothing was changed.\n`,
		);
		return USAGE_EXIT_CODE;
	}
	const dryRun = normalized.includes("--dry-run");
	const flags = normalized.filter((token) => token !== "--dry-run").slice(1);
	if (flags.includes("--help") || flags.includes("-h")) {
		process.stdout.write(RUN_HELP_TEXT);
		return 0;
	}
	if (flags.length > 0) {
		process.stderr.write(
			`litcodex run: unknown option "${flags[0]}". Put Codex's own arguments after \`--\`.\n\n${RUN_HELP_TEXT}`,
		);
		return USAGE_EXIT_CODE;
	}
	if (dryRun) {
		const command = [findCodex(process.env) ?? "codex", ...codexArgs].join(" ");
		return writeDryRun("litcodex run", [
			`Start ${command} in a pseudo-terminal four rows shorter and draw the LIT panel below it (writes no file)`,
		]);
	}
	return runCommand(codexArgs, {
		stdin: process.stdin,
		stdout: process.stdout,
		stderr: process.stderr,
		env: process.env,
		cwd: process.cwd(),
	});
}

/** Loop subcommands that write project state; a `--dry-run` of these prints the step instead. */
const LOOP_WRITE_STEPS: Readonly<Record<string, string>> = {
	create: "Derive goals and criteria from the brief and write the project's lit-loop plan and ledger",
	run: "Schedule the next runnable goal, update the lit-loop plan and append to the ledger",
	checkpoint: "Set the goal's terminal status in the lit-loop plan and append to the ledger",
	"record-evidence": "Record the criterion result and its evidence in the lit-loop plan and ledger",
};

const USAGE_EXIT_CODE = 64;

/**
 * `--dry-run=true` is `--dry-run`, `--dry-run=false` is an ordinary run. Any other value returns the
 * offending token so the caller can refuse before doing anything.
 */
function normalizeDryRunValue(argv: readonly string[]): readonly string[] | string {
	const out: string[] = [];
	for (const token of argv) {
		if (!token.startsWith("--dry-run=")) {
			out.push(token);
		} else if (token === "--dry-run=true") {
			out.push("--dry-run");
		} else if (token !== "--dry-run=false") {
			return token;
		}
	}
	return out;
}

/**
 * State-changing routes accept only the options they document. An unknown option (such as `-n`)
 * is refused before anything runs, so a mistyped dry run can never fall through to the real action.
 */
function refuseUnknownOptions(
	command: string,
	args: readonly string[],
	allowed: readonly string[],
): number | undefined {
	const unknown = args.find((arg) => !allowed.includes(arg));
	if (unknown === undefined) return undefined;
	const accepted = ["--dry-run", ...allowed].join(", ");
	process.stderr.write(
		`litcodex ${command}: unknown option "${unknown}". Accepted: ${accepted}. Nothing was changed.\n`,
	);
	return USAGE_EXIT_CODE;
}

function writeDryRun(title: string, steps: readonly string[]): number {
	process.stdout.write(renderDryRunPlan(title, steps));
	return 0;
}

/** Update notices run only after a successful management command has completed. */
function notifyAfterManagementCommand(
	command: "install" | "doctor",
	argv: readonly string[],
	exitCode: number,
): number | undefined {
	const gate = {
		current: manifest.version,
		command,
		argv,
		exitCode,
		stdinTty: Boolean((process.stdin as NodeJS.ReadStream).isTTY),
		stdoutTty: Boolean((process.stdout as NodeJS.WriteStream).isTTY),
		stderrTty: Boolean((process.stderr as NodeJS.WriteStream).isTTY),
		env: process.env,
	};
	const foregroundReceipt = runForegroundAutoUpdate({
		...gate,
		current: manifest.version,
		stderr: process.stderr,
	});
	maybeNotifyAndRefresh({
		...gate,
		current: manifest.version,
		stderr: process.stderr,
	});
	if (foregroundReceipt?.status === "unknown-state" || foregroundReceipt?.status === "failed") return 3;
	return undefined;
}

/** Write a pure dispatch result to the process streams and return its exit code. */
function dispatchExit(result: DispatchResult): number {
	if (result.stdout) {
		process.stdout.write(result.stdout);
	}
	if (result.stderr) {
		process.stderr.write(result.stderr);
	}
	return result.exitCode;
}
