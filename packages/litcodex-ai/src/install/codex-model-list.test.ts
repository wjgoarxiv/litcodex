// A model and an effort word LitCodex has never heard of, listed by a fake `codex` in a disposable home: every
// command that takes or meets a model.
import { spawnSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import type readline from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { dispatch } from "../cli.js";
import { FALLBACK_CATALOG, modelsOf, setModelSources } from "../config-migration/catalog.js";
import type { SpawnLike } from "./codex.js";
import { askInstalledCodex } from "./host-capabilities.js";
import { menuRows, promptModelRoute } from "./install-model-prompt.js";

const BIN = fileURLToPath(new URL("../../bin/litcodex.js", import.meta.url));
const roots: string[] = [];
afterEach(() => {
	setModelSources([]);
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const row = (slug: string, efforts: readonly string[], priority: number, visibility = "list") => ({
	slug,
	visibility,
	priority,
	default_reasoning_level: "low",
	supported_reasoning_levels: efforts.map((effort) => ({ effort, description: "" })),
	context_window: 272_000,
});
const ASTRA = row("gpt-6.3-astra", ["low", "medium", "high", "xhigh", "max", "ultra", "persistent"], 1);
const NEW = row("gpt-7-astra", ["low", "xhigh", "hyperfocus"], 0);
const HIDDEN = row("codex-hidden", ["low"], 9, "hide");
const LIVE_ONLY = row("gpt-7-luna", ["low", "hyperfocus"], 2);

function box(bundled: readonly unknown[] | null = [ASTRA, NEW, HIDDEN], live: readonly unknown[] = [LIVE_ONLY]) {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-model-list-")));
	roots.push(root);
	const home = join(root, "home");
	const codexHome = join(home, ".codex");
	const project = join(home, "project");
	for (const dir of [codexHome, project]) mkdirSync(dir, { recursive: true });
	const log = join(root, "calls.log");
	const codex = join(root, "codex");
	const print = (models: readonly unknown[] | null) =>
		models === null ? "process.exit(2)" : `console.log(${JSON.stringify(JSON.stringify({ models }))})`;
	const write = (list: readonly unknown[] | null, more: readonly unknown[]): void => {
		writeFileSync(
			codex,
			`#!/usr/bin/env node
const args = process.argv.slice(2);
require("node:fs").appendFileSync(${JSON.stringify(log)}, args.join(" ") + "\\n");
if (args.includes("--version")) console.log("codex-cli 0.180.0");
else if (args[0] === "debug") { if (args.includes("--bundled")) ${print(list)}; else ${print(more)}; }
else if (args.includes("doctor")) console.log(JSON.stringify({ checks: { "config.load": { status: "ok" } } }));
else if (args.join(" ") === "plugin marketplace list --json") console.log(JSON.stringify([{ name: "litcodex", source: ${JSON.stringify(join(codexHome, "marketplaces", "litcodex"))} }]));
else if (args.join(" ").startsWith("plugin list")) console.log("litcodex@litcodex  installed");
`,
		);
		chmodSync(codex, 0o755);
	};
	write(bundled, live);
	const env: NodeJS.ProcessEnv = {
		PATH: `${root}${delimiter}${process.env["PATH"] ?? ""}`,
		HOME: home,
		CODEX_HOME: codexHome,
		CODEX_BIN: codex,
		XDG_CACHE_HOME: join(home, ".cache"),
		XDG_CONFIG_HOME: join(home, ".config"),
		XDG_DATA_HOME: join(home, ".local", "share"),
		LITCODEX_NO_UPDATE_CHECK: "1",
		LITCODEX_NO_AUTO_UPDATE: "1",
		LITCODEX_ICON_FONT_SOURCE: join(root, "no-font.zip"),
		CI: "1",
		TERM: "xterm-256color",
	};
	const run = (...args: string[]) => {
		const done = spawnSync(process.execPath, [BIN, ...args], {
			cwd: project,
			env,
			encoding: "utf8",
			timeout: 60_000,
		});
		return { code: done.status, out: done.stdout, err: done.stderr, all: done.stdout + done.stderr };
	};
	const ok = (...args: string[]) => {
		const done = run(...args);
		expect(done.code, done.all).toBe(0);
		return done;
	};
	const config = join(codexHome, "config.toml");
	const helper = join(codexHome, "litcodex-default.toml");
	return {
		run,
		ok,
		relist: write,
		config,
		helper,
		read: (path: string) => readFileSync(path, "utf8"),
		asked: () => (existsSync(log) ? readFileSync(log, "utf8") : "").split("\n").filter((l) => l.startsWith("debug")),
		calls: () => (existsSync(log) ? readFileSync(log, "utf8") : ""),
	};
}

const LEAD = ["--model", "gpt-7-astra", "--effort", "hyperfocus"];
const HELPER = ["--subagent-model", "gpt-7-astra", "--subagent-effort", "hyperfocus"];

describe.skipIf(process.platform === "win32")("install with a model only Codex lists", () => {
	it("--dry-run shows the chosen models and asks for the network list only when the first one lacks an answer", () => {
		const at = box();
		const lead = at.ok("install", "--dry-run", ...LEAD, ...HELPER).out;
		expect(lead).toContain("gpt-7-astra / hyperfocus");
		expect(lead).toContain("  - default=gpt-7-astra/hyperfocus");
		expect(at.calls()).toBe("debug models --bundled\n");
		expect(at.ok("install", "--dry-run", "--model", "gpt-6.3-astra", "--effort", "ultra").out).toContain(
			"gpt-6.3-astra / ultra",
		);
		expect(at.ok("install", "--dry-run", "--model", "gpt-7-astra").out).toContain("gpt-7-astra / xhigh");
		expect(at.ok("install", "--dry-run", "--subagent-model", "gpt-7-luna").out).toContain("default=gpt-7-luna/low");
		expect(at.asked().filter((line) => line === "debug models")).toHaveLength(1);
	}, 60_000);

	it("asks nothing for --help, for the default route or for a route our own list has", () => {
		const at = box();
		at.ok("--help");
		at.ok("install", "--help");
		at.ok("install", "--dry-run", "--yes");
		at.ok("install", "--dry-run", "--model", "gpt-6.2-sol", "--effort", "ultra");
		expect(at.calls()).toBe("");
	}, 60_000);

	it("refuses an id nobody lists and a hidden one, names the known ids and says how newer ones come", () => {
		for (const at of [box(), box(null, [])]) {
			for (const flag of ["--model", "--subagent-model"]) {
				const done = at.run("install", "--dry-run", flag, "gpt-7-astar");
				expect(done.code).toBe(1);
				expect(done.err).toMatch(new RegExp(`${flag} requires one of: gpt-6\\.3-astra.*update Codex`, "u"));
			}
			expect(at.run("install", "--dry-run", "--model", "codex-hidden").code).toBe(1);
			expect(at.run("install", "--dry-run", "--model", "gpt-6-luna", "--effort", "hyperfocus").code).toBe(1);
		}
		expect(box().run("install", "--dry-run", "--model", "typo").err).toMatch(/gpt-7-astra.*gpt-7-luna/u);
		expect(box(null, []).run("install", "--dry-run", "--model", "gpt-6.3-astra", "--effort", "ultra").code).toBe(1);
	}, 60_000);

	it("installs it, keeps it through plain installs, stays healthy, and takes it out again", () => {
		const at = box();
		at.ok("install", "--yes", ...LEAD, ...HELPER);
		// Codex is asked once; the preflight reads the same answer.
		expect(at.asked()).toEqual(["debug models --bundled"]);
		const [config, helper] = [at.read(at.config), at.read(at.helper)];
		for (const text of [config, helper]) {
			expect(text).toMatch(/^model = "gpt-7-astra"$/mu);
			expect(text).toMatch(/^model_reasoning_effort = "hyperfocus"$/mu);
		}
		// The second one is what the automatic update runs.
		for (const args of [["--yes"], ["--no-auto-update"]]) {
			at.ok("install", ...args);
			expect(at.read(at.config)).toBe(config);
			expect(at.read(at.helper)).toBe(helper);
		}
		const doctor = JSON.parse(at.ok("doctor", "--json").out);
		expect(doctor.effectiveConfig).toMatchObject({
			state: "applied",
			detail: expect.stringContaining("gpt-7-astra · hyperfocus"),
		});
		expect(doctor.agentRouting).toMatchObject({ healthy: true, issues: [] });
		// Codex has no list any more: still nothing is replaced or called broken, and uninstall knows its own file.
		at.relist(null, []);
		at.ok("install", "--yes");
		expect(at.read(at.config)).toBe(config);
		expect(at.read(at.helper)).toBe(helper);
		expect(JSON.parse(at.ok("doctor", "--json").out).issues).toEqual([]);
		at.ok("uninstall");
		expect(existsSync(at.helper)).toBe(false);
		expect(at.read(at.config)).not.toMatch(/gpt-7-astra|hyperfocus|agents\.default/u);
	}, 120_000);

	it("keeps a new effort of a model we know through a plain install, doctor and uninstall", () => {
		const at = box();
		at.ok(
			"install",
			"--yes",
			"--model",
			"astra",
			"--effort",
			"persistent",
			"--subagent-model",
			"astra",
			"--subagent-effort",
			"ultra",
		);
		const [config, helper] = [at.read(at.config), at.read(at.helper)];
		expect(config).toMatch(/^model_reasoning_effort = "persistent"$/mu);
		expect(helper).toMatch(/^model_reasoning_effort = "ultra"$/mu);
		at.ok("install", "--yes");
		expect(at.read(at.config)).toBe(config);
		expect(at.read(at.helper)).toBe(helper);
		const doctor = JSON.parse(at.ok("doctor", "--json").out);
		expect(doctor.effectiveConfig.state).toBe("applied");
		expect(doctor.agentRouting.healthy).toBe(true);
		at.relist(null, []);
		at.ok("uninstall");
		expect(existsSync(at.helper)).toBe(false);
	}, 120_000);

	it("uninstall keeps a helper file whose model the user typed in, or whose text the user changed", () => {
		for (const [from, to] of [
			['model = "gpt-7-astra"', 'model = "my-own-model"'],
			["Role: general-purpose", "Role: my"],
		] as const) {
			const at = box();
			at.ok("install", "--yes", ...HELPER);
			const mine = at.read(at.helper).replace(from, to);
			expect(mine).toContain(to);
			writeFileSync(at.helper, mine);
			at.ok("install", "--yes");
			at.ok("uninstall");
			expect(at.read(at.helper)).toBe(mine);
		}
	}, 120_000);

	it("--reconfigure and --managed-upgrade treat it as they treat a model we ship", () => {
		for (const flag of ["--reconfigure", "--managed-upgrade"]) {
			const outcome = [["gpt-6.2-sol", "ultra"] as const, ["gpt-7-astra", "hyperfocus"] as const].map(
				([model, effort]) => {
					const at = box();
					at.ok("install", "--yes", "--model", model, "--effort", effort);
					at.ok("install", "--yes", flag);
					const replaced = at.read(at.config);
					at.ok("install", "--yes", flag, "--model", model, "--effort", effort);
					expect(at.read(at.config)).toMatch(new RegExp(`^model = "${model.replaceAll(".", "\\.")}"$`, "mu"));
					return replaced;
				},
			);
			expect(outcome[0]).toMatch(new RegExp(`^model = "${FALLBACK_CATALOG.current.model}"$`, "mu"));
			expect(outcome[1]?.match(/^model.*$/gmu)).toEqual(outcome[0]?.match(/^model.*$/gmu));
		}
	}, 120_000);

	it("writes a new Sol as it is under a ChatGPT login", () => {
		const at = box([row("gpt-8-sol", ["low", "xhigh"], 1)]);
		writeFileSync(
			join(dirname(at.config), "auth.json"),
			JSON.stringify({ auth_mode: "chatgpt", tokens: { id_token: "x" } }),
		);
		at.ok("install", "--yes", "--model", "gpt-8-sol", "--subagent-model", "gpt-8-sol");
		expect(at.read(at.config)).toMatch(/^model = "gpt-8-sol"$/mu);
		expect(at.read(at.helper)).toMatch(/^model = "gpt-8-sol"$/mu);
	}, 60_000);

	it.each([
		["gpt-6.2-sol", "gpt-6.2-sol"],
		["gpt-6.1-sol", "gpt-6.1-sol"],
		["gpt-5.6", "gpt-5.6-sol"],
	])(
		"writes the picked Sol under a ChatGPT login: %s as %s",
		(picked, written) => {
			const at = box(null);
			writeFileSync(
				join(dirname(at.config), "auth.json"),
				JSON.stringify({ auth_mode: "chatgpt", tokens: { id_token: "x" } }),
			);
			at.ok("install", "--yes", "--model", picked);
			expect(at.read(at.config)).toMatch(new RegExp(`^model = "${written.replaceAll(".", "\\.")}"$`, "mu"));
		},
		60_000,
	);

	it("config migrate takes it, and refuses what nobody lists", () => {
		const at = box();
		at.ok("config", "migrate", ...LEAD);
		expect(at.read(at.config)).toMatch(/^model = "gpt-7-astra"$/mu);
		expect(at.asked()).toEqual(["debug models --bundled"]);
		expect(at.run("config", "migrate", "--model", "gpt-7-astar").err).toMatch(/gpt-7-astra.*update Codex/u);
		expect(at.run("config", "migrate", "--model", "astra", "--effort", "hyperfocus").code).toBe(2);
	}, 60_000);
});

describe("the menus and the plain dispatcher", () => {
	const spawn =
		(bundled: string, live: string): SpawnLike =>
		(_cmd, args) => ({ status: 0, stdout: args.includes("--bundled") ? bundled : live });
	const list = (...models: readonly unknown[]) => JSON.stringify({ models });
	const env = { CODEX_BIN: "/fake/codex" };
	/** Answers the plain questions in order, then Enter; returns the route and what was on the screen. */
	const plain = async (...answers: string[]) => {
		const shown: string[] = [];
		const route = await promptModelRoute(
			{
				question: async (prompt: string) => {
					shown.push(prompt);
					return answers.shift() ?? "";
				},
			} as unknown as readline.Interface,
			{ write: (chunk: string) => shown.push(chunk) } as unknown as NodeJS.WritableStream,
		);
		const text = shown.join("");
		return { route, text, titles: text.match(/^Choose .*$/gmu) };
	};
	const fs = { existsSync: () => true, readFileSync: () => "" };

	it("Enter through everything takes the default route, model first and then its effort", async () => {
		askInstalledCodex(env, fs, spawn(list(ASTRA, NEW, HIDDEN), list(LIVE_ONLY)));
		const { route, titles } = await plain();
		expect(route).toEqual({
			profile: "astra",
			leadModel: "gpt-6.3-astra",
			effort: "xhigh",
			subagentModel: "gpt-6-luna",
			subagentEffort: "max",
		});
		expect(titles).toEqual([
			"Choose the LEAD model (plans and reviews).",
			"Choose the LEAD effort for gpt-6.3-astra.",
			"Choose the HELPER model (spawned/delegated agents).",
			"Choose the HELPER effort for gpt-6-luna.",
		]);
	});

	it("shows new models right after the recommended one, in both menus, and returns the picked row", async () => {
		askInstalledCodex(env, fs, spawn(list(ASTRA, NEW, HIDDEN), list(LIVE_ONLY)));
		const { route, text } = await plain("1", "2", "0", "1");
		expect(menuRows("lead").slice(0, 4)).toMatchObject([
			{ model: "gpt-6.3-astra", efforts: ["xhigh", "low", "medium", "high", "max", "ultra", "persistent"] },
			{ model: "gpt-7-astra", efforts: ["xhigh", "low", "hyperfocus"] },
			{ model: "gpt-7-luna", efforts: ["low", "hyperfocus"] },
			{ model: "gpt-6.2-sol" },
		]);
		expect(
			menuRows("helper")
				.map((r) => r.model)
				.slice(0, 3),
		).toEqual(["gpt-6-luna", "gpt-7-astra", "gpt-7-luna"]);
		expect(text).toMatch(/ 1\. gpt-7-astra +— new in your Codex\n/u);
		expect(text).not.toContain("codex-hidden");
		expect(route).toEqual({
			profile: "astra",
			leadModel: "gpt-7-astra",
			effort: "hyperfocus",
			subagentModel: "gpt-6-luna",
			subagentEffort: "high",
		});
	});

	it.each([
		["our own list", "", ""],
		["what Codex adds", list(ASTRA, NEW, HIDDEN), list(LIVE_ONLY)],
	])("the two questions reach every pair a role may take, once, and no other: %s", async (_name, bundled, live) => {
		const reached = { lead: [] as string[], helper: [] as string[] };
		askInstalledCodex(env, fs, spawn(bundled, live));
		await plain();
		for (const role of ["lead", "helper"] as const) {
			for (const [at, row] of menuRows(role).entries()) {
				for (const index of row.efforts.keys()) {
					const { route } = await plain(...(role === "lead" ? [] : ["", ""]), String(at), String(index));
					reached[role].push(
						role === "lead"
							? `${route.leadModel}/${route.effort}`
							: `${route.subagentModel}/${route.subagentEffort}`,
					);
				}
			}
			const allowed = modelsOf().flatMap((model) =>
				model.installerMenu[role].map((effort) => `${model.id}/${effort}`),
			);
			expect(reached[role].sort()).toEqual(allowed.sort());
		}
	});

	it("takes the only effort of a model without asking", async () => {
		askInstalledCodex(env, fs, spawn(list(row("gpt-7-mono", ["hyperfocus"], 0)), ""));
		const { route, titles } = await plain("1", "1");
		expect(route).toMatchObject({ leadModel: "gpt-7-mono", effort: "hyperfocus" });
		expect(route).toMatchObject({ subagentModel: "gpt-7-mono", subagentEffort: "hyperfocus" });
		expect(titles?.filter((title) => title.includes("effort"))).toEqual([]);
	});

	it("refuses a row that is not there, in the model and in the effort question", async () => {
		const [models, efforts] = [menuRows("lead").length, menuRows("lead")[0]?.efforts.length];
		await expect(plain(String(models))).rejects.toThrow(`Invalid model selection: ${models}`);
		await expect(plain("0", String(efforts))).rejects.toThrow(`Invalid effort selection: ${efforts}`);
		await expect(plain("0", "0", "x")).rejects.toThrow("Invalid model selection: x");
		await expect(plain("0", "0", "0", "-1")).rejects.toThrow("Invalid effort selection: -1");
	});

	it("reads a list longer than the 1 MiB Node keeps by default", () => {
		const options: unknown[] = [];
		askInstalledCodex(env, fs, (_cmd, args, opts) => {
			options.push([args.join(" "), opts.maxBuffer]);
			return { status: 0, stdout: "" };
		});
		menuRows("lead");
		expect(options).toEqual([]);
		expect(dispatch(["install", "--dry-run", "--model", "typo"]).exitCode).toBe(1);
		expect(options).toEqual([
			["debug models --bundled", 64 * 1024 * 1024],
			["debug models", 64 * 1024 * 1024],
		]);
	});

	it("the synchronous dry run shows the chosen model or the refusal, never the default instead", () => {
		expect(dispatch(["install", "--dry-run", "--model", "gpt-7-astra"])).toMatchObject({
			exitCode: 1,
			stdout: "",
			stderr: expect.stringContaining("--model requires one of"),
		});
		askInstalledCodex(env, fs, spawn(list(NEW), ""));
		expect(dispatch(["install", "--dry-run", ...LEAD]).stdout).toContain("gpt-7-astra / hyperfocus");
	});
});
