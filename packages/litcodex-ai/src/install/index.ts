// M12 / T17 — installer barrel + process-facing route entrypoints (S12 §cli routes).
//
// These are the functions the top-level dispatcher (src/cli.ts) calls for the `install`/`doctor`/
// `uninstall` routes. They own the ONE real default `spawn` (always `codex`, never an exec-wrapper), parse
// argv into typed `InstallOptions`, and return an integer exit code. `--dry-run` returns BEFORE any
// spawn or fs write (renders the plan only). Unknown/bad flags exit 1.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import readline from "node:readline/promises";
import { removeUserAutoHandoff, userSettingsPath } from "@litcodex/lit-loop/dist/auto-handoff-settings.js";
import { removeGlyphs } from "@litcodex/lit-loop/dist/glyph-choice.js";
import { forgetFontTry } from "@litcodex/lit-loop/dist/icon-font-start.js";
import { migrateCodexConfig, readLitCodexOutputStyleId } from "../config-migration/index.js";
import { type SunsetIo, sunsetQuestion, sunsetSurface, turnSunsetOff, turnSunsetOn } from "../sunset.js";
import {
	humanLabel,
	preflightLabel,
	renderBanner,
	renderInstallFailure,
	renderInstallReceipt,
	renderPreflightIntro,
	renderStepIntro,
	renderStepResult,
	Spinner,
	shouldDecorate,
} from "../ui.js";
import { isNewer } from "../update-check.js";
import { clearAttributionMode } from "./agent-file/attribution.js";
import {
	AGENT_FILE_QUESTION,
	ATTRIBUTION_QUESTION,
	agentFileDryRunLine,
	agentFileQuestionCount,
	removeGlobalAgentFile,
	runInstallAgentFile,
} from "./agent-file/cli.js";
import { AGENT_GUIDE, AGENT_POINTER, AGENT_STOP, inCodexAgent } from "./agent-guide.js";
import { hostCompactPercent } from "./auto-handoff-doctor.js";
import {
	type HandoffChoice,
	handoffChoiceLine,
	handoffInForce,
	handoffProblem,
	parseHandoffChoice,
	saveHandoffChoice,
} from "./auto-handoff-setting.js";
import { codexSpawnInvocation, type ReadonlyFsLike, resolveCodexHome, type SpawnLike } from "./codex.js";
import { doctorScopeFor, renderDoctorText, runDoctor } from "./doctor.js";
import { exitCodeForInstallError, InstallError, toErrorJson } from "./errors.js";
import { type ExecuteDeps, executeInstallPlan } from "./execute.js";
import { extensionsDoctorLine, extensionsNoticeLine } from "./extensions.js";
import { announceExtensions } from "./extensions-notice.js";
import { type OfferInput, offerExtensionPack } from "./extensions-offer.js";
import { listPayloadEntries, readRegularFileBuffer } from "./file-walk.js";
import { askInstalledCodex } from "./host-capabilities.js";
import { hudColourLine } from "./hud-colour.js";
import { addIconFont, type IconFontResult, iconFontPlanLine, removeIconFont } from "./icon-font.js";
import {
	CardAbort,
	type CardInput,
	type CardOutput,
	cardsAvailable,
	InstallCards,
	type StepCard,
} from "./install-cards.js";
import {
	chooseModelRoute,
	confirmModelRoute,
	promptModelRoute,
	renderModelRouteSummary,
	waitForModelRouteConfirmation,
} from "./install-model-prompt.js";
import type { OutputStyleId } from "./install-options.js";
import { hasExplicitModelRouteFlags, parseInstallOptions } from "./install-options.js";
import { NEXT_STEPS, renderPlainInstallResult } from "./install-output.js";
import {
	cardSteps,
	preflightName,
	renderInstallFailureCard,
	renderInstallSummary,
	renderUninstallCard,
	renderUninstallPlanCard,
	stepName,
	type UninstallCall,
} from "./install-presentation.js";
import { managedMarketplaceRoot } from "./marketplace.js";
import type { MaterializeMarketplaceResult } from "./marketplace-payload.js";
import { type MarketplaceSource, resolveBundledMarketplaceSource } from "./package-root.js";
import { permissionModeLine } from "./permission-modes.js";
import { buildInstallPlan } from "./plan.js";
import { renderInstallPlan } from "./render-plan.js";
import { roundEndsLine } from "./round-ends.js";
import { createBlockingSpinnerMotion } from "./spinner-motion.js";
import { offerTernBar, removeTernBar } from "./tern-bar.js";
import type { InstallOptions, InstallResult } from "./types.js";
import { runUninstall, uninstallPlanSteps } from "./uninstall.js";

export { renderDoctorText, runDoctor } from "./doctor.js";
export { INSTALL_ERROR_CODES, InstallError, toErrorJson } from "./errors.js";
export { executeInstallPlan } from "./execute.js";
export { renderCapability } from "./install-output.js";
export { buildInstallPlan } from "./plan.js";
export { INSTALL_PLAN_HEADER, renderInstallPlan } from "./render-plan.js";
export type { DoctorReport, InstallOptions, InstallResult, InstallStep } from "./types.js";

/** Process IO sink (injectable for tests; defaults to the real process streams). */
export interface RouteIo {
	readonly stdout: NodeJS.WritableStream;
	readonly stderr: NodeJS.WritableStream;
	readonly env: NodeJS.ProcessEnv;
	readonly repoRoot: string;
}

/** The real default spawn: argv array, with Windows script shims routed through ComSpec. */
export const realSpawn: SpawnLike = (cmd, args, opts) => {
	const invocation = codexSpawnInvocation(cmd, args, opts.env ?? process.env);
	const res = spawnSync(invocation.command, [...invocation.args], {
		stdio: opts.stdio,
		encoding: "utf8",
		timeout: opts.timeout,
		...(opts.maxBuffer === undefined ? {} : { maxBuffer: opts.maxBuffer }),
		shell: invocation.shell,
		windowsVerbatimArguments: invocation.windowsVerbatimArguments || opts.windowsVerbatimArguments === true,
		...(opts.env === undefined ? {} : { env: opts.env }),
		...(opts.cwd === undefined ? {} : { cwd: opts.cwd }),
	});
	const out: { status: number | null; error?: Error; stdout?: string; stderr?: string } = {
		status: res.status,
		stdout: res.stdout ?? "",
		stderr: res.stderr ?? "",
	};
	if (res.error) {
		out.error = res.error;
	}
	return out;
};

export const realFs: ReadonlyFsLike = {
	existsSync,
	readFileSync: (p, enc) => readFileSync(p, enc),
	readFileBufferSync: readRegularFileBuffer,
	listFilesRecursive: listPayloadEntries,
};

const realWriteFs = {
	existsSync,
	mkdirSync: (p: string, o: { recursive: true }) => {
		mkdirSync(p, o);
	},
	readdirSync: (p: string) => readdirSync(p) as string[],
	readFileSync: (p: string, e: "utf8") => readFileSync(p, e),
	writeFileSync: (p: string, d: string) => {
		writeFileSync(p, d);
	},
};

function defaultIo(): RouteIo {
	return {
		stdout: process.stdout,
		stderr: process.stderr,
		env: process.env,
		repoRoot: process.cwd(),
	};
}

const BANNER_LINE = "loop-native agent harness for Codex";

const STYLE_MENU = [
	{ styleId: "off" as OutputStyleId, label: "None / keep current", hint: "Leave output style unchanged" },
	{ styleId: "asd-ste100" as OutputStyleId, label: "ASD-STE100 (English)", hint: "Simplified Technical English" },
	{
		styleId: "asd-ste100-ko" as OutputStyleId,
		label: "ASD-STE100 (한국어)",
		hint: "Simplified Technical English (Korean)",
	},
	{ styleId: "eli5" as OutputStyleId, label: "ELI5 (English)", hint: "Explain Like I'm 5" },
	{ styleId: "eli5-ko" as OutputStyleId, label: "ELI5 (한국어)", hint: "ELI5 (Korean)" },
] as const;

const PACKAGE_VERSION = (createRequire(import.meta.url)("../../package.json") as { version: string }).version;

function formatStyleChoice(index: number, label: string, hint: string): string {
	return `  ${String(index).padStart(2, " ")}. ${label} - ${hint}`;
}

async function chooseStyleIndex(
	rl: readline.Interface,
	stdout: NodeJS.WritableStream,
	defaultIndex: number,
): Promise<number> {
	stdout.write("\nChoose an output style for LitCodex responses.\n");
	for (const [i, choice] of STYLE_MENU.entries()) {
		stdout.write(`${formatStyleChoice(i, choice.label, choice.hint)}\n`);
	}
	const answer = (
		(await rl.question(`Select 0-${String(STYLE_MENU.length - 1)} [${String(defaultIndex)}]: `)) ?? ""
	).trim();
	if (answer.length === 0) return defaultIndex;
	const selected = Number.parseInt(answer, 10);
	if (Number.isInteger(selected) && selected >= 0 && selected < STYLE_MENU.length) return selected;
	throw new InstallError("LITCODEX_INSTALL_BAD_FLAG", `Invalid style selection: ${answer}`, { flag: "--style" });
}

function interactiveInstall(opts: InstallOptions, io: RouteIo): boolean {
	const isTTY = process.stdin.isTTY === true && Boolean((io.stdout as NodeJS.WriteStream).isTTY);
	return isTTY && !opts.noTui && !opts.json && !opts.yes && !opts.dryRun && io.env["CI"] === undefined;
}

/** The pointer for an agent right after the banner's first line, which is the rule above a drawn mark. */
function withPointer(banner: string, pointer: string): string {
	const rows = banner.split("\n");
	const at = rows.findIndex((row) => row.trim() !== "") + 1;
	return [...rows.slice(0, at), pointer, ...rows.slice(at)].join("\n");
}

/** The cards for a person at a capable terminal, or undefined: then every plain prompt and line stays as it is. */
function terminalCards(io: RouteIo): InstallCards | undefined {
	const terminal = {
		input: process.stdin as unknown as CardInput,
		output: io.stdout as unknown as CardOutput,
		env: io.env,
	};
	if (!cardsAvailable(terminal)) return undefined;
	return new InstallCards({
		...terminal,
		motion: io.stdout === process.stdout ? (look) => createBlockingSpinnerMotion(process.stdout.fd, look) : undefined,
	});
}

function installCards(opts: InstallOptions, io: RouteIo): InstallCards | undefined {
	return interactiveInstall(opts, io) ? terminalCards(io) : undefined;
}

/** The questions this install may ask, for the cards' step count. */
export function questionCount(args: readonly string[], opts: InstallOptions, io: RouteIo): number {
	const { codexHome, noAgentFile } = opts;
	return (
		(hasExplicitModelRouteFlags(args) ? 0 : 5) +
		(opts.style === undefined ? 1 : 0) +
		(opts.autoHandoff === undefined ? 1 : 0) +
		agentFileQuestionCount({ env: io.env, codexHome, version: PACKAGE_VERSION, noAgentFile }) +
		(opts.sunsetFooter !== true && sunsetQuestion(sunsetIo(opts, io)) ? 1 : 0)
	);
}

function sunsetIo(opts: InstallOptions, io: RouteIo): SunsetIo {
	return { env: { ...io.env, CODEX_HOME: opts.codexHome }, fs: realFs, spawn: realSpawn };
}

const SUNSET_QUESTION = "Show the live LIT sunset in the Codex footer, beside your status line items? [Y/n] ";

/** Ask once about the sunset footer, or turn it on as the flag says. Returns the line to show. */
async function offerSunset(
	opts: InstallOptions,
	io: RouteIo,
	cards: InstallCards | undefined,
): Promise<string | undefined> {
	const deps = sunsetIo(opts, io);
	if (opts.sunsetFooter === true) return turnSunsetOn(deps).line;
	if (!interactiveInstall(opts, io) || !sunsetQuestion(deps)) return undefined;
	const yes =
		cards === undefined
			? await askPlain(opts, io, async (rl) => !/^\s*n/iu.test((await rl.question(SUNSET_QUESTION)).trim()))
			: await cards.confirm({
					title: "LIT sunset footer",
					note: "Shows the live sunset under Codex, beside your own status line items. It turns on an experimental Codex feature; litcodex sunset off undoes it.",
					initial: true,
					yes: "show",
					no: "off",
				});
	return yes ? turnSunsetOn(deps).line : turnSunsetOff(deps).line;
}

/** The environment with the Codex home this run works in, for what LIT's own surfaces read. */
const homeEnv = (io: RouteIo, codexHome: string): NodeJS.ProcessEnv => ({ ...io.env, CODEX_HOME: codexHome });

/** Whether an install adds the icon font: macOS and Linux, where the terminal does not draw the round ends itself. */
const addsIconFont = (): boolean => process.platform !== "win32";

/** What a dry run says about the choices beyond the plan: the footer, the icon font. */
function choiceDryRunLines(opts: InstallOptions, io: RouteIo): readonly string[] {
	const env = homeEnv(io, opts.codexHome);
	const footer = {
		on: "The LIT sunset footer is already on",
		off: `Would turn on the LIT sunset footer in ${join(opts.codexHome, "config.toml")}`,
		other: "Would leave your status line as it is: config.toml sets another one",
	};
	return [
		...(opts.sunsetFooter === true ? [footer[sunsetSurface(env)]] : []),
		...(addsIconFont() ? [iconFontPlanLine({ env, codexHome: opts.codexHome })] : []),
		...(opts.permissionMode === undefined ? [] : [permissionModeLine(opts.permissionMode)]),
		...(opts.autoHandoff === undefined
			? []
			: [
					handoffProblem(env) === null
						? `Would save auto handoff ${handoffChoiceLine(opts.autoHandoff)} for every project in ${userSettingsPath(env)}`
						: `Would stop: the auto handoff default cannot be saved (${handoffProblem(env)})`,
				]),
	];
}

/** Adds the icon font when none is here, with no question; a failure is one line and never stops the install. */
async function applyIconFont(opts: InstallOptions, io: RouteIo): Promise<IconFontResult | undefined> {
	return addsIconFont() ? addIconFont({ env: homeEnv(io, opts.codexHome), codexHome: opts.codexHome }) : undefined;
}

function installReadline(opts: InstallOptions, io: RouteIo): readline.Interface {
	return readline.createInterface({
		input: process.stdin,
		output: io.stdout,
		// Plain prompts must not re-enable readline's cursor escapes just because stdout is a TTY.
		terminal: shouldDecorate({
			isTty: Boolean((io.stdout as NodeJS.WriteStream).isTTY),
			env: io.env,
			noTui: opts.noTui,
			json: opts.json,
		}),
	});
}

/** One plain readline exchange: the interface never outlives its question. */
async function askPlain<Value>(
	opts: InstallOptions,
	io: RouteIo,
	ask: (rl: readline.Interface) => Promise<Value>,
): Promise<Value> {
	const rl = installReadline(opts, io);
	try {
		return await ask(rl);
	} finally {
		rl.close();
	}
}

/**
 * Contract §Prompt order: lead model+effort then helper model+effort, before the product's own
 * style prompt. Skipped (defaults kept) for --yes, non-TTY, --json, --no-tui, CI, or any explicit
 * model-route flag. Returns the (possibly updated) options plus whether prompting happened.
 */
async function promptModelRouteIfNeeded(
	args: readonly string[],
	opts: InstallOptions,
	io: RouteIo,
	cards: InstallCards | undefined,
): Promise<{ readonly opts: InstallOptions; readonly prompted: boolean }> {
	if (!interactiveInstall(opts, io) || hasExplicitModelRouteFlags(args)) {
		return { opts, prompted: false };
	}
	const route =
		cards === undefined
			? await askPlain(opts, io, (rl) => promptModelRoute(rl, io.stdout))
			: await chooseModelRoute(cards);
	return {
		opts: {
			...opts,
			profile: route.profile,
			leadModel: route.leadModel,
			effort: route.effort,
			subagentModel: route.subagentModel,
			subagentEffort: route.subagentEffort,
		},
		prompted: true,
	};
}

/** The auto handoff line the plan shows: the flag's value or the answer, nothing when neither was given. */
function handoffLine(opts: InstallOptions, answer: HandoffAnswer | undefined): string | undefined {
	const choice = opts.autoHandoff ?? answer?.choice;
	return choice === undefined ? undefined : handoffChoiceLine(choice);
}

/** Contract §Summary card: print the route and wait for Enter before the first write. */
async function confirmModelRouteSummary(
	opts: InstallOptions,
	io: RouteIo,
	color: boolean,
	cards: InstallCards | undefined,
	autoHandoff?: string,
): Promise<void> {
	if (cards !== undefined) return confirmModelRoute(cards, opts, opts.codexHome, autoHandoff);
	io.stdout.write(renderModelRouteSummary(opts, opts.codexHome, autoHandoff));
	await askPlain(opts, io, (rl) => waitForModelRouteConfirmation(rl, color));
}

async function promptOutputStyleIfNeeded(
	opts: InstallOptions,
	io: RouteIo,
	cards: InstallCards | undefined,
): Promise<OutputStyleId | undefined> {
	if (opts.style !== undefined) return opts.style as OutputStyleId;
	if (!interactiveInstall(opts, io)) return undefined;

	let currentStyleId: string | undefined;
	try {
		const configContent = readFileSync(join(opts.codexHome, "config.toml"), "utf8");
		currentStyleId = readLitCodexOutputStyleId(configContent);
	} catch {
		// config absent or unreadable — leave default at 0
	}
	const defaultIndex =
		currentStyleId !== undefined
			? Math.max(
					0,
					STYLE_MENU.findIndex((m) => m.styleId === currentStyleId),
				)
			: 0;

	const index =
		cards === undefined
			? await askPlain(opts, io, (rl) => chooseStyleIndex(rl, io.stdout, defaultIndex))
			: await cards.choose({
					title: "Output style",
					note: "How LitCodex words its replies; None leaves your current style alone.",
					choices: STYLE_MENU.map(({ label, hint }) => ({ label, detail: hint })),
					initial: defaultIndex,
					initialTag: defaultIndex === 0 ? "default" : "current",
				});
	return STYLE_MENU[index]?.styleId ?? "off";
}

const HANDOFF_NOTE = "When the chat fills up, LIT writes a handoff note so nothing is lost. At how much context?";
const HANDOFF_INFO =
	"Holds in every project. LIT saves the note and asks you to run /compact; Codex compacts by itself only in a project where you type lit-handoff auto on <percent> compact.";

/** What the auto handoff question settled: the value, and whether it differs from what is in force now. */
interface HandoffAnswer {
	readonly choice: HandoffChoice;
	readonly changed: boolean;
}

/**
 * The dial (or its plain question), asked before the plan. Never asked for --yes, --json, --dry-run, CI, a pipe or
 * a given --auto-handoff; an answer that is what is in force already changes nothing.
 */
async function promptAutoHandoffIfNeeded(
	opts: InstallOptions,
	io: RouteIo,
	cards: InstallCards | undefined,
): Promise<HandoffAnswer | undefined> {
	if (opts.autoHandoff !== undefined || !interactiveInstall(opts, io)) return undefined;
	const start = handoffInForce(homeEnv(io, opts.codexHome)).percent;
	const host = hostCompactPercent(realFs, opts.codexHome);
	const percent =
		cards === undefined
			? await askPlain(opts, io, async (rl) => {
					const shown = start === null ? "off" : String(start);
					const text = (
						await rl.question(
							`Auto handoff: write a handoff note at what percent of the context? (1-99 or off) [${shown}]: `,
						)
					).trim();
					if (text === "") return start;
					const choice = parseHandoffChoice(text);
					if (choice === null) {
						throw new InstallError("LITCODEX_INSTALL_BAD_FLAG", `Invalid auto handoff answer: ${text}`, {
							flag: "--auto-handoff",
						});
					}
					if (choice !== "off" && host !== null && choice >= host) {
						io.stdout.write(
							`Codex compacts on its own at about ${Math.round(host)}%, so a note at ${choice}% can come too late.\n`,
						);
					}
					return choice === "off" ? null : choice;
				})
			: await cards.dial({
					title: "Auto handoff",
					note: HANDOFF_NOTE,
					info: HANDOFF_INFO,
					initial: start,
					suggest: 40,
					min: 1,
					max: 99,
					host,
				});
	return { choice: percent === null ? "off" : percent, changed: percent !== start };
}

/** Saves the default this run chose; the line says what happened. A choice that is in force already writes nothing. */
function applyAutoHandoff(opts: InstallOptions, io: RouteIo, answer: HandoffAnswer | undefined): string | undefined {
	const choice = opts.autoHandoff ?? answer?.choice;
	if (choice === undefined) return undefined;
	const line = handoffChoiceLine(choice);
	if (opts.autoHandoff === undefined && answer?.changed !== true) return line;
	return saveHandoffChoice(homeEnv(io, opts.codexHome), choice)
		? line
		: `${line} (could not be saved, so it stays as it was)`;
}

const STEP_MARKS = { ok: "done", skipped: "done", failed: "fail" } as const;

/**
 * A colourless prompt reads a cooked line, where Ctrl+C is the terminal's own SIGINT. A card without colour ends the
 * process the same way; with colour the plain prompt reports an abort, and so does the card.
 */
function stopOnInterrupt(err: unknown, decorate: boolean): void {
	if (err instanceof CardAbort && err.interrupted && !decorate) process.kill(process.pid, "SIGINT");
}

function emitError(io: RouteIo, err: unknown): number {
	const json = toErrorJson(err);
	io.stderr.write(`${JSON.stringify(json)}\n`);
	io.stderr.write(`[litcodex] ${json.error.message}\n`);
	return err instanceof InstallError ? exitCodeForInstallError(err.code) : 1;
}

function writeCommandBanner(io: RouteIo, args: readonly string[]): void {
	if (args.includes("--json") || args.includes("--no-tui")) return;
	io.stdout.write(
		renderBanner({
			version: PACKAGE_VERSION,
			env: io.env,
			tty: Boolean((io.stdout as NodeJS.WriteStream).isTTY),
			columns: (io.stdout as NodeJS.WriteStream).columns,
			color:
				shouldDecorate({
					isTty: Boolean((io.stdout as NodeJS.WriteStream).isTTY),
					env: io.env,
					noTui: args.includes("--no-tui"),
					json: args.includes("--json"),
				}) && !args.includes("--dry-run"),
		}),
	);
}

/** `litcodex install [flags]` — render plan (dry-run) or execute against `codex`. */
/**
 * The installed plugin version when it is newer than this copy: `npx` without a version can run an old global one.
 * The auto-updater sets LITCODEX_ALLOW_DOWNGRADE=1 when it puts the previous version back after a failed update.
 */
function newerInstalledVersion(codexHome: string, env: NodeJS.ProcessEnv): string | null {
	if (env["LITCODEX_ALLOW_DOWNGRADE"] === "1") return null;
	try {
		const manifest = join(managedMarketplaceRoot(codexHome), "plugins", "litcodex", ".codex-plugin", "plugin.json");
		const { version } = JSON.parse(readFileSync(manifest, "utf8")) as { version?: unknown };
		return typeof version === "string" && isNewer(version, PACKAGE_VERSION) ? version : null;
	} catch {
		return null;
	}
}

export async function runInstallCli(args: readonly string[], io: RouteIo = defaultIo()): Promise<number> {
	let opts: InstallOptions;
	askInstalledCodex(io.env, realFs, realSpawn);
	try {
		opts = parseInstallOptions(args, io);
	} catch (err) {
		return emitError(io, err instanceof Error ? err : new Error(String(err)));
	}
	const newer = args.includes("--allow-downgrade") ? null : newerInstalledVersion(opts.codexHome, io.env);
	if (newer !== null)
		return emitError(
			io,
			new InstallError(
				"LITCODEX_INSTALL_OLDER_COPY",
				`this copy is LitCodex ${PACKAGE_VERSION}, older than the installed ${newer}; nothing was changed. Get the newest with: npx --yes @litfamily/litcodex@latest install. To go back to ${PACKAGE_VERSION} on purpose, add --allow-downgrade.`,
				{ installed: newer, running: PACKAGE_VERSION },
			),
		);
	const decorate = shouldDecorate({
		isTty: Boolean((io.stdout as NodeJS.WriteStream).isTTY),
		env: io.env,
		noTui: opts.noTui,
		json: opts.json,
	});
	const handoffUnsaved =
		opts.autoHandoff === undefined || opts.dryRun ? null : handoffProblem(homeEnv(io, opts.codexHome));
	if (handoffUnsaved !== null)
		return emitError(
			io,
			new InstallError(
				"LITCODEX_INSTALL_CONFIG_WRITE_FAILED",
				`--auto-handoff could not be saved (${handoffUnsaved}); nothing was changed.`,
				{ flag: "--auto-handoff" },
			),
		);
	const cards = installCards(opts, io);
	const banner =
		!opts.json && !opts.noTui && cards === undefined
			? renderBanner({
					version: PACKAGE_VERSION,
					env: io.env,
					tty: Boolean((io.stdout as NodeJS.WriteStream).isTTY),
					columns: (io.stdout as NodeJS.WriteStream).columns,
					color: decorate && !opts.dryRun,
				})
			: "";
	const pointer = opts.dryRun && inCodexAgent(io.env) ? `${AGENT_STOP}\n\n${AGENT_GUIDE}` : AGENT_POINTER;
	const opening = interactiveInstall(opts, io) || opts.json ? banner : withPointer(banner, pointer);
	if (opening) io.stdout.write(opening);
	cards?.banner(PACKAGE_VERSION, BANNER_LINE);
	cards?.begin(
		questionCount(args, opts, io),
		`Installs into ${opts.codexHome}. In config.toml only LitCodex's own keys change.`,
		AGENT_POINTER,
	);

	let prompted = false;
	let effectiveStyle: OutputStyleId | undefined;
	let handoffAnswer: HandoffAnswer | undefined;
	try {
		const routePrompt = await promptModelRouteIfNeeded(args, opts, io, cards);
		opts = routePrompt.opts;
		prompted = routePrompt.prompted;
		effectiveStyle = await promptOutputStyleIfNeeded(opts, io, cards);
		handoffAnswer = await promptAutoHandoffIfNeeded(opts, io, cards);
		if (prompted) await confirmModelRouteSummary(opts, io, decorate, cards, handoffLine(opts, handoffAnswer));
	} catch (err) {
		stopOnInterrupt(err, decorate);
		return emitError(io, err instanceof Error ? err : new Error(String(err)));
	}

	const plan = buildInstallPlan(opts);

	if (opts.dryRun) {
		// ZERO fs writes: render and return. Codex was started only if a flag named a model or effort we do not list.
		io.stdout.write(`${renderInstallPlan(plan, opts)}\n`);
		io.stdout.write(`${agentFileDryRunLine(opts.codexHome)}\n`);
		for (const line of choiceDryRunLines(opts, io)) io.stdout.write(`${line}\n`);
		return 0;
	}

	let result: InstallResult;
	const warnings: string[] = [];
	let stepCard: StepCard | undefined;
	let activeSpinner: Spinner | undefined;
	let activityPending = false;
	let marketplaceSource: MarketplaceSource | undefined;
	let marketplacePayload: MaterializeMarketplaceResult | undefined;
	try {
		if (!args.includes("--repo")) marketplaceSource = resolveBundledMarketplaceSource();
		const executeDeps: ExecuteDeps = {
			spawn: realSpawn,
			fs: realFs,
			env: io.env,
			now: () => Date.now(),
			repoRoot: io.repoRoot,
			migrateConfig: migrateCodexConfig,
			force: opts.force,
			codexHome: opts.codexHome,
			writeFs: realWriteFs,
			profile: opts.profile,
			leadModel: opts.leadModel,
			effort: opts.effort,
			subagentModel: opts.subagentModel,
			subagentEffort: opts.subagentEffort,
			...(effectiveStyle === undefined ? {} : { style: effectiveStyle }),
			reconfigure: opts.reconfigure,
			enforceCapabilityPreflight: true,
			...(cards !== undefined
				? { onWarning: (message: string) => warnings.push(message) }
				: decorate
					? {}
					: { onWarning: (message: string) => io.stderr.write(`Warning: ${message}\n`) }),
			onMarketplacePayload: (payload) => {
				marketplacePayload = payload;
			},
			...(marketplaceSource === undefined ? {} : { marketplaceSourceDir: marketplaceSource.root }),
		};
		if (cards !== undefined) {
			const steps = cardSteps(plan);
			stepCard = cards.steps(`Installing LitCodex ${PACKAGE_VERSION}`, steps);
			result = await executeInstallPlan(plan, {
				...executeDeps,
				onPreflightStart: (stage) => stepCard?.start(preflightName(stage)),
				onPreflightEnd: ({ stage, detail }) =>
					warnings.length > 0 && stage === "marketplace-payload"
						? stepCard?.end("warn", detail)
						: stepCard?.end("done"),
				onStepStart: (step) => stepCard?.start(stepName(step.kind)),
				onStepEnd: ({ status, detail }) =>
					stepCard?.end(STEP_MARKS[status], status === "failed" ? detail : undefined),
			});
			if (!result.ok) stepCard.stop();
			else if (warnings.length === 0) stepCard.fold("Install steps", `${steps.length} of ${steps.length} checked`);
			else
				stepCard.fold(
					"Install steps",
					`${steps.length} of ${steps.length} checked, ${warnings.length} to read`,
					"warn",
				);
		} else if (decorate) {
			io.stdout.write(`${renderPreflightIntro(opts.codexHome, true)}\n`);

			const motion = io.stdout === process.stdout ? createBlockingSpinnerMotion(process.stdout.fd) : undefined;
			const spinner = new Spinner(io.stdout, true, motion);
			activeSpinner = spinner;
			let stepIndex = 0;
			result = await executeInstallPlan(plan, {
				...executeDeps,
				onPreflightStart: (stage) => {
					activityPending = true;
					spinner.start(preflightLabel(stage));
				},
				onPreflightEnd: (preflightResult) => {
					const label = `${preflightLabel(preflightResult.stage)}: ${preflightResult.detail}`;
					if (preflightResult.status === "ok") spinner.succeed(label);
					else spinner.skip(label);
					activityPending = false;
				},
				onStepStart: (step) => {
					activityPending = true;
					io.stdout.write(`${renderStepIntro(step, stepIndex, plan.length, opts.codexHome, true)}\n`);
					spinner.start(humanLabel(step.kind));
				},
				onStepEnd: (stepResult) => {
					const label = humanLabel(stepResult.kind);
					const completedLabel = `${label}: ${stepResult.detail}`;
					switch (stepResult.status) {
						case "ok":
							spinner.succeed(completedLabel);
							break;
						case "skipped":
							spinner.skip(completedLabel);
							break;
						case "failed":
							spinner.fail(completedLabel);
							break;
					}
					io.stdout.write(renderStepResult(stepResult, true));
					io.stdout.write("\n");
					stepIndex += 1;
					activityPending = false;
				},
			});
		} else {
			result = await executeInstallPlan(plan, executeDeps);
		}
	} catch (err) {
		const stage = stepCard?.stop();
		if (cards !== undefined && (io.stderr as NodeJS.WriteStream).isTTY) {
			io.stderr.write(renderInstallFailureCard(cards, toErrorJson(err), stage));
			return err instanceof InstallError ? exitCodeForInstallError(err.code) : 1;
		}
		if (decorate) {
			if (activityPending) activeSpinner?.fail("Current operation stopped");
			io.stderr.write(renderInstallFailure(toErrorJson(err), true));
			return err instanceof InstallError ? exitCodeForInstallError(err.code) : 1;
		}
		return emitError(io, err instanceof Error ? err : new Error(String(err)));
	} finally {
		marketplaceSource?.cleanup();
	}

	const agentPrompt = !interactiveInstall(opts, io)
		? undefined
		: cards === undefined
			? () => askPlain(opts, io, async (rl) => !/^\s*n/iu.test((await rl.question(AGENT_FILE_QUESTION)).trim()))
			: () =>
					cards.confirm({
						title: "LitFamily block",
						note: "Adds the short LitFamily block to your global AGENTS.md and leaves your own text as it is; No leaves the file alone and remembers off.",
						initial: true,
						yes: "add",
						no: "off",
					});
	const attributionPrompt = !interactiveInstall(opts, io)
		? undefined
		: cards === undefined
			? () => askPlain(opts, io, async (rl) => /^\s*y/iu.test((await rl.question(ATTRIBUTION_QUESTION)).trim()))
			: () =>
					cards.confirm({
						title: "No-attribution line",
						note: "Yes also adds one line asking the model not to add AI attribution to commits or pull requests; No adds nothing.",
						initial: false,
						yes: "add",
						no: "no",
					});
	let agentFileLine: string;
	try {
		agentFileLine = await runInstallAgentFile({
			env: io.env,
			stdout: io.stdout,
			codexHome: opts.codexHome,
			version: PACKAGE_VERSION,
			yes: opts.yes,
			noAgentFile: opts.noAgentFile,
			dryRun: false,
			// The summary card shows the line itself.
			json: opts.json || cards !== undefined,
			...(agentPrompt === undefined ? {} : { prompt: agentPrompt }),
			...(attributionPrompt === undefined ? {} : { attributionPrompt }),
		});
	} catch (err) {
		if (!(err instanceof CardAbort)) throw err;
		stopOnInterrupt(err, decorate);
		return emitError(io, err);
	}

	let sunsetLine: string | undefined;
	try {
		if (result.ok) sunsetLine = await offerSunset(opts, io, cards);
	} catch (err) {
		if (!(err instanceof CardAbort)) throw err;
		stopOnInterrupt(err, decorate);
		return emitError(io, err);
	}

	const font = result.ok ? await applyIconFont(opts, io) : undefined;
	const autoHandoff = result.ok ? applyAutoHandoff(opts, io, handoffAnswer) : undefined;
	const ends = !result.ok
		? undefined
		: roundEndsLine({
				env: homeEnv(io, opts.codexHome),
				tty: Boolean((io.stdout as NodeJS.WriteStream).isTTY),
				fontWhy: font?.why,
			});

	if (opts.json) {
		const report = {
			...result,
			agentFile: agentFileLine,
			...(sunsetLine === undefined ? {} : { sunsetFooter: sunsetLine }),
			...(font === undefined ? {} : { iconFont: font.line }),
			...(autoHandoff === undefined ? {} : { autoHandoff }),
			...(opts.permissionMode === undefined ? {} : { permissions: permissionModeLine(opts.permissionMode) }),
			nextSteps: result.ok ? NEXT_STEPS : [],
			...(ends === undefined ? {} : { roundEnds: ends }),
		};
		io.stdout.write(`${JSON.stringify(report)}\n`);
	} else if (cards !== undefined) {
		io.stdout.write(
			renderInstallSummary(cards, result, {
				version: PACKAGE_VERSION,
				model: opts.leadModel,
				effort: opts.effort,
				subagentModel: opts.subagentModel,
				subagentEffort: opts.subagentEffort,
				agentFile: agentFileLine,
				warnings,
				...(autoHandoff === undefined ? {} : { autoHandoff }),
			}),
		);
	} else if (decorate) {
		io.stdout.write(
			renderInstallReceipt(result, {
				model: opts.leadModel,
				effort: opts.effort,
				subagentModel: opts.subagentModel,
				subagentEffort: opts.subagentEffort,
				color: true,
				...(autoHandoff === undefined ? {} : { autoHandoff }),
			}),
		);
	} else io.stdout.write(renderPlainInstallResult(result, autoHandoff));
	if (sunsetLine !== undefined && !opts.json)
		io.stdout.write(cards === undefined ? `${sunsetLine}\n` : cards.notice(`${sunsetLine}\n`));
	if (result.ok) {
		const writeNotice = (text: string): void => {
			io.stdout.write(cards === undefined ? text : cards.notice(text));
		};
		const confirm: OfferInput["confirm"] =
			cards === undefined
				? ({ question }) => askPlain(opts, io, async (rl) => /^\s*y/iu.test(await rl.question(question)))
				: ({ title, note }) => cards.confirm({ title, note, initial: false, yes: "install", no: "skip" });
		let asked = false;
		// The pack offer comes with a new payload; LitCodex's own --yes is not consent to it.
		if (marketplacePayload?.changed === true && interactiveInstall(opts, io)) {
			try {
				const outcome = await offerExtensionPack({
					env: io.env,
					cwd: io.repoRoot,
					interactive: true,
					write: writeNotice,
					confirm,
				});
				asked = outcome === "installed" || outcome === "declined" || outcome === "failed";
			} catch (err) {
				if (!(err instanceof CardAbort)) throw err;
				stopOnInterrupt(err, decorate);
				return emitError(io, err);
			}
		}
		announceExtensions({
			payload: marketplacePayload,
			env: io.env,
			json: opts.json,
			write: writeNotice,
			asked,
			...checkLineFor(io),
		});
		// Ours is brought up to date, and a person is asked once: Tern may have come after this release of LitCodex.
		try {
			await offerTernBar({
				env: homeEnv(io, opts.codexHome),
				interactive: interactiveInstall(opts, io),
				write: opts.json ? () => {} : writeNotice,
				confirm,
			});
		} catch (err) {
			if (!(err instanceof CardAbort)) throw err;
			stopOnInterrupt(err, decorate);
			return emitError(io, err);
		}
	}
	if (ends !== undefined && !opts.json) {
		const lines = [font?.status === "present" ? undefined : font?.line, ends]
			.filter((line) => line !== undefined)
			.join("\n");
		io.stdout.write(cards === undefined ? `${lines}\n` : cards.notice(`Round ends\n${lines}\n`));
	}
	if (result.ok && opts.permissionMode !== undefined && !opts.json) {
		const line = `${permissionModeLine(opts.permissionMode)}\n`;
		io.stdout.write(cards === undefined ? line : cards.notice(line));
	}
	return result.ok ? 0 : 3;
}

/**
 * `litcodex doctor [--json]` — read-only health report. Exit 0 when ok, 4 otherwise.
 * Doctor diagnostics never modify Codex config, install state, or plugin state. The top-level CLI
 * envelope around an eligible successful interactive doctor may display a cached advisory notice
 * and schedule a detached fixed-registry refresh that writes only `~/.litcodex/update-check.json`
 * and its product-owned locks. Failed, --json, --dry-run, non-TTY, CI, and opt-out doctor runs remain
 * side-effect-free.
 */
export function runDoctorCli(args: readonly string[], io: RouteIo = defaultIo()): number {
	const json = args.includes("--json");
	writeCommandBanner(io, args);
	const scope = doctorScopeFor(io.env);
	askInstalledCodex(io.env, realFs, realSpawn);
	const report = runDoctor({ spawn: realSpawn, fs: realFs, env: io.env, repoRoot: io.repoRoot, scope });
	const roundEnds = roundEndsLine({
		env: homeEnv(io, resolveCodexHome(io.env)),
		tty: Boolean((io.stdout as NodeJS.WriteStream).isTTY),
	});
	const out = io.stdout as NodeJS.WriteStream;
	const hudColour = hudColourLine(
		io.env,
		out.isTTY === true && out.columns > 0 && out.rows > 0 ? { columns: out.columns, rows: out.rows } : undefined,
	);
	if (json) io.stdout.write(`${JSON.stringify({ ...report, hudColour, roundEnds })}\n`);
	else
		io.stdout.write(
			`${renderDoctorText(report)}\n${extensionsDoctorLine({ env: io.env, cwd: io.repoRoot })}\n${hudColour}\n${roundEnds}\n`,
		);
	return report.ok ? 0 : 4;
}

function checkLineFor(io: RouteIo): { checkLine?: string } {
	const checkLine = extensionsNoticeLine({ env: io.env, cwd: io.repoRoot });
	return checkLine === undefined ? {} : { checkLine };
}

/** Shared text for a `--dry-run` of a state-changing route: the title, then numbered steps. */
export function renderDryRunPlan(title: string, steps: readonly string[]): string {
	return `${title} plan (dry run: nothing was changed)\n${steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}\n`;
}

/**
 * `litcodex uninstall [--json] [--dry-run]` — remove the registered plugin via `codex plugin remove`.
 * With `--dry-run` it prints the removal plan, runs no `codex` and changes no file.
 */
export function runUninstallCli(args: readonly string[], io: RouteIo = defaultIo()): number {
	const json = args.includes("--json");
	const plain = ["--json", "--no-tui"].some((flag) => args.includes(flag));
	const cards = plain ? undefined : terminalCards(io);
	if (cards === undefined) writeCommandBanner(io, args);
	else cards.banner(PACKAGE_VERSION, BANNER_LINE);
	const codexHome = resolveCodexHome(io.env);
	if (args.includes("--dry-run")) {
		const steps = uninstallPlanSteps(codexHome);
		io.stdout.write(
			cards !== undefined
				? renderUninstallPlanCard(cards, steps)
				: json
					? `${JSON.stringify({ ok: true, dryRun: true, codexHome, steps })}\n`
					: renderDryRunPlan("litcodex uninstall", steps),
		);
		return 0;
	}
	const env = io.env;
	const codexBin = env["CODEX_BIN"]?.trim() && existsSync(env["CODEX_BIN"].trim()) ? env["CODEX_BIN"].trim() : "codex";
	// On a card what Codex prints becomes rows, or stands above the card when the uninstall fails; everywhere else it
	// goes straight to the terminal as before.
	const calls: UninstallCall[] = [];
	const said: (() => void)[] = [];
	const cardSpawn: SpawnLike = (cmd, argv, opts) => {
		const res = realSpawn(cmd, argv, { ...opts, stdio: "pipe" });
		const [stdout, stderr] = [res.stdout ?? "", res.stderr ?? ""];
		said.push(
			() => io.stdout.write(stdout),
			() => io.stderr.write(stderr),
		);
		calls.push({
			target: argv.includes("marketplace") ? "Marketplace" : "Plugin",
			command: `codex ${argv.join(" ")}`,
			failure: res.error?.message ?? (res.status === 0 ? undefined : `exit ${res.status ?? "by signal"}`),
			lines: `${stdout}\n${stderr}`
				.split(/\r?\n/u)
				.map((line) => line.trim())
				.filter((line) => line !== ""),
		});
		return res;
	};
	const result = runUninstall({
		codexBin,
		codexHome,
		env,
		spawn: cards === undefined ? realSpawn : cardSpawn,
		fs: {
			existsSync,
			readdirSync: (path) => readdirSync(path),
			rmSync,
			rmdirSync: (path) => rmdirSync(path),
			readFileSync: (path, enc) => readFileSync(path, enc),
			writeFileSync: (path, data) => {
				writeFileSync(path, data);
			},
		},
	});

	const agentRemoval = removeGlobalAgentFile(codexHome, PACKAGE_VERSION);
	clearAttributionMode(codexHome);
	let fontRemoval: string | null = null;
	let ternRemoval: string | null = null;
	if (result.ok) {
		const own = homeEnv(io, codexHome);
		fontRemoval = removeIconFont({ env: own, codexHome });
		removeGlyphs(own);
		forgetFontTry(own);
		removeUserAutoHandoff(own);
		ternRemoval = removeTernBar(own);
	}

	if (json) {
		const report = {
			...result,
			agentFile: agentRemoval,
			...(fontRemoval === null ? {} : { iconFont: fontRemoval }),
			...(ternRemoval === null ? {} : { ternBar: ternRemoval }),
		};
		io.stdout.write(`${JSON.stringify(report)}\n`);
	} else {
		if (cards !== undefined) {
			if (!result.ok && said.length > 0) io.stdout.write("\n");
			if (!result.ok) for (const write of said) write();
			io.stdout.write(`${renderUninstallCard(cards, { ok: result.ok, calls, agentFile: agentRemoval })}\n`);
		}
		io.stdout.write(`${agentRemoval}\n`);
		if (fontRemoval !== null) io.stdout.write(`${fontRemoval}\n`);
		if (ternRemoval !== null) io.stdout.write(`${ternRemoval}\n`);
		if (result.ok) {
			io.stdout.write("litcodex uninstall: complete\n");
		} else {
			io.stderr.write("[litcodex] uninstall: codex plugin remove failed\n");
		}
	}
	return result.ok ? 0 : 3;
}
