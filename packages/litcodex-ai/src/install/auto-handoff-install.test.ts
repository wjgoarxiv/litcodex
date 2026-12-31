// The auto handoff default from install to uninstall, as the real `litcodex` runs it against a recording `codex` in a
// disposable home: the flag, the plan, the receipt, what the hooks and doctor then read, and what never writes.
import { spawnSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { questionCount } from "./index.js";
import { parseInstallOptions } from "./install-options.js";

const BIN = fileURLToPath(new URL("../../bin/litcodex.js", import.meta.url));
const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function box() {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-handoff-dial-")));
	roots.push(root);
	const home = join(root, "home");
	const codexHome = join(home, ".codex");
	const project = join(home, "project");
	const bin = join(root, "bin");
	for (const dir of [codexHome, project, bin]) mkdirSync(dir, { recursive: true });
	const log = join(root, "calls.log");
	const codex = join(bin, "codex");
	writeFileSync(
		codex,
		`#!/usr/bin/env node
const args = process.argv.slice(2);
require("node:fs").appendFileSync(${JSON.stringify(log)}, args.join(" ") + "\\n");
if (args.includes("--version")) console.log("codex-cli 0.172.0");
else if (args[0] === "features") console.log("tui_extensions_statusline  experimental  false");
else if (args[0] === "debug") console.log(JSON.stringify({ models: [] }));
else if (args.includes("doctor")) console.log(JSON.stringify({ checks: { "config.load": { status: "ok" } } }));
`,
	);
	chmodSync(codex, 0o755);
	const env: NodeJS.ProcessEnv = {
		PATH: `${bin}${delimiter}${process.env["PATH"] ?? ""}`,
		HOME: home,
		CODEX_HOME: codexHome,
		CODEX_BIN: codex,
		XDG_CACHE_HOME: join(home, ".cache"),
		XDG_CONFIG_HOME: join(home, ".config"),
		XDG_DATA_HOME: join(home, ".local", "share"),
		LITCODEX_NO_UPDATE_CHECK: "1",
		LITCODEX_NO_AUTO_UPDATE: "1",
		TERM: "xterm-256color",
	};
	const run = (args: string[], input = "") => {
		const done = spawnSync(process.execPath, [BIN, ...args], {
			cwd: project,
			env,
			input,
			encoding: "utf8",
			timeout: 60_000,
		});
		return { code: done.status, out: done.stdout, err: done.stderr };
	};
	const calls = (): string => (existsSync(log) ? readFileSync(log, "utf8") : "");
	return { codexHome, project, run, calls, file: join(codexHome, "litcodex", "auto-handoff.json") };
}

/** The reply the UserPromptSubmit hook gives to a typed `lit-handoff auto status`, read from the project folder. */
function statusReply(at: ReturnType<typeof box>): string {
	const payload = JSON.stringify({
		hook_event_name: "UserPromptSubmit",
		session_id: "sess-dial",
		cwd: at.project,
		prompt: "lit-handoff auto status",
	});
	const done = at.run(["hook", "user-prompt-submit"], payload);
	return (JSON.parse(done.out) as { reason?: string }).reason ?? done.out;
}

const parse = (args: string[]) => parseInstallOptions(args, { env: { CODEX_HOME: "/x" }, repoRoot: "/r" });

describe("--auto-handoff", () => {
	it.each([
		[["--auto-handoff", "70"], 70],
		[["--auto-handoff", "off"], "off"],
		[["--auto-handoff", "1"], 1],
		[["--auto-handoff", "99"], 99],
		[[], undefined],
	])("%j parses as %j", (args, value) => {
		expect(parse(args).autoHandoff).toBe(value);
	});

	it.each([["0"], ["100"], ["abc"], ["60%"], ["007"], ["on"], ["--yes"]])(
		"%j is refused with the flag named",
		(word) => {
			expect(() => parse(["--auto-handoff", word])).toThrow(
				/--auto-handoff requires a whole number from 1 to 99, or off/u,
			);
		},
	);

	it("a flag with no value is refused", () => {
		expect(() => parse(["--auto-handoff"])).toThrow(/--auto-handoff requires/u);
	});

	it("is one question fewer for the cards when it is given", () => {
		const io = { stdout: process.stdout, stderr: process.stderr, env: { CODEX_HOME: "/x" }, repoRoot: "/r" };
		const base = ["--model", "gpt-6.3-astra", "--style", "off", "--no-agent-file"];
		const asked = questionCount(base, parse(base), io);
		const given = [...base, "--auto-handoff", "70"];
		expect(questionCount(given, parse(given), io)).toBe(asked - 1);
	});

	it("counts two models, their two efforts and the route itself when no model flag is given", () => {
		const io = { stdout: process.stdout, stderr: process.stderr, env: { CODEX_HOME: "/x" }, repoRoot: "/r" };
		const count = (args: string[]) => questionCount(args, parse(args), io);
		expect(count([]) - count(["--model", "gpt-6.3-astra"])).toBe(5);
	});
});

describe.skipIf(process.platform === "win32")("the default from install to uninstall", { timeout: 60_000 }, () => {
	it("--yes alone never writes the file, and an existing one stays as it is", () => {
		const at = box();
		const install = at.run(["install", "--yes"]);
		expect(install.code, install.out + install.err).toBe(0);
		expect(existsSync(at.file)).toBe(false);
		expect(install.out).not.toContain("auto handoff");
		mkdirSync(join(at.codexHome, "litcodex"), { recursive: true });
		writeFileSync(at.file, '{"version":1,"enabled":true,"percent":55}\n');
		expect(at.run(["install", "--yes"]).code).toBe(0);
		expect(readFileSync(at.file, "utf8")).toBe('{"version":1,"enabled":true,"percent":55}\n');
	});

	it("--auto-handoff saves it, shows it in the receipt and the JSON, and the hooks and doctor then read it", () => {
		const at = box();
		const install = at.run(["install", "--yes", "--auto-handoff", "70"]);
		expect(install.code, install.out + install.err).toBe(0);
		expect(install.out).toContain("auto handoff: 70%");
		expect(JSON.parse(readFileSync(at.file, "utf8"))).toEqual({ version: 1, enabled: true, percent: 70 });
		const json = JSON.parse(at.run(["install", "--yes", "--json", "--auto-handoff", "65"]).out) as {
			autoHandoff?: string;
		};
		expect(json.autoHandoff).toBe("65%");
		expect(at.run(["install", "--yes", "--auto-handoff", "70"]).code).toBe(0);

		expect(statusReply(at)).toContain("ON at 70% (your default for every project)");
		expect(at.run(["doctor"]).out).toContain("automatic handoff: on at 70% (your default;");
		expect(at.run(["config"]).out).toMatch(/auto-handoff\s+on 70%/u);
		expect(at.run(["config", "auto-handoff", "status"]).out).toContain(
			"auto-handoff 70% (your default for every project;",
		);

		expect(at.run(["install", "--yes", "--auto-handoff", "off"]).code).toBe(0);
		expect(JSON.parse(readFileSync(at.file, "utf8"))).toEqual({ version: 1, enabled: false, percent: null });
		expect(statusReply(at)).toContain("OFF (your default for every project)");
		expect(at.run(["doctor"]).out).toContain("automatic handoff: off");
	});

	it("a project's own setting wins over it, an explicit off included", () => {
		const at = box();
		at.run(["install", "--yes", "--auto-handoff", "70"]);
		mkdirSync(join(at.project, ".litcodex", "auto-handoff"), { recursive: true });
		writeFileSync(
			join(at.project, ".litcodex", "auto-handoff", "settings.json"),
			'{"version":1,"enabled":false,"percent":null}\n',
		);
		expect(statusReply(at)).toContain("OFF");
		expect(statusReply(at)).not.toContain("your default");
		expect(at.run(["doctor"]).out).toContain("automatic handoff: off");
	});

	it("a bad value stops before anything changes: no call to codex, no file", () => {
		const at = box();
		for (const word of ["100", "0", "abc"]) {
			const bad = at.run(["install", "--yes", "--auto-handoff", word]);
			expect(bad.code).not.toBe(0);
			expect(bad.err).toContain("--auto-handoff requires a whole number from 1 to 99, or off");
		}
		expect(at.calls()).toBe("");
		expect(existsSync(at.file)).toBe(false);
	});

	it("a link where the file goes stops the install before anything changes", () => {
		const at = box();
		const elsewhere = join(at.codexHome, "..", "elsewhere");
		mkdirSync(elsewhere);
		symlinkSync(elsewhere, join(at.codexHome, "litcodex"));
		const stopped = at.run(["install", "--yes", "--auto-handoff", "70"]);
		expect(stopped.code).not.toBe(0);
		expect(stopped.err).toContain("--auto-handoff could not be saved");
		expect(at.calls()).toBe("");
		expect(existsSync(join(elsewhere, "auto-handoff.json"))).toBe(false);
	});

	it("--dry-run says what it would save and writes nothing", () => {
		const at = box();
		const dry = at.run(["install", "--dry-run", "--auto-handoff", "70"]);
		expect(dry.code, dry.out + dry.err).toBe(0);
		expect(dry.out).toContain(`Would save auto handoff 70% for every project in ${at.file}`);
		expect(existsSync(at.file)).toBe(false);
		expect(at.calls()).toBe("");
	});

	it("`config auto-handoff` changes it later, and uninstall removes only that file", () => {
		const at = box();
		at.run(["install", "--yes"]);
		expect(at.run(["config", "auto-handoff", "60"]).code).toBe(0);
		expect(statusReply(at)).toContain("ON at 60% (your default for every project)");
		mkdirSync(join(at.codexHome, "litcodex"), { recursive: true });
		writeFileSync(join(at.codexHome, "litcodex", "autonomy.json"), '{"autonomy":"ask"}\n');
		const dry = at.run(["--dry-run", "config", "auto-handoff", "50"]);
		expect(dry.code).toBe(0);
		expect(readFileSync(at.file, "utf8")).toContain('"percent":60');
		at.run(["uninstall"]);
		expect(existsSync(at.file)).toBe(false);
		expect(existsSync(join(at.codexHome, "litcodex", "autonomy.json"))).toBe(true);
		expect(at.run(["uninstall", "--dry-run"]).out).toContain("auto-handoff.json");
	});
});
