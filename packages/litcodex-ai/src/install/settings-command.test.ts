import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { dispatch } from "../cli.js";
import { runConfigAutonomyCli } from "./autonomy-setting.js";
import { readMarkSetting, renderSettings, runConfigSettingCli, SETTING_KEYS, settingRows } from "./settings-command.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function world(): { codexHome: string; cwd: string; env: NodeJS.ProcessEnv } {
	const root = mkdtempSync(join(tmpdir(), "litcodex-settings-"));
	roots.push(root);
	const codexHome = join(root, "home", ".codex");
	const cwd = join(root, "project");
	mkdirSync(codexHome, { recursive: true });
	mkdirSync(join(cwd, ".git"), { recursive: true });
	return { codexHome, cwd, env: { HOME: join(root, "home"), CODEX_HOME: codexHome } };
}

function sink(): { stream: NodeJS.WritableStream; text: () => string } {
	let text = "";
	const stream = {
		write: (chunk: string): boolean => {
			text += chunk;
			return true;
		},
	} as unknown as NodeJS.WritableStream;
	return { stream, text: () => text };
}

function set(w: ReturnType<typeof world>, key: string, ...rest: string[]) {
	const out = sink();
	const err = sink();
	const code = runConfigSettingCli(key, rest, {
		out: out.stream,
		err: err.stream,
		codexHome: w.codexHome,
		env: w.env,
	});
	return { code, out: out.text(), err: err.text() };
}

function list(w: ReturnType<typeof world>): string {
	return renderSettings(settingRows({ codexHome: w.codexHome, env: w.env, cwd: w.cwd }));
}

describe("C15: one `litcodex config` that shows and changes every setting", () => {
	it("bare config lists every key with its current value and choices, and writes nothing", () => {
		const w = world();
		const before = readdirSync(w.codexHome);
		const project = readdirSync(w.cwd);
		const text = list(w);
		expect(readdirSync(w.cwd)).toEqual(project);
		for (const key of SETTING_KEYS) expect(text).toMatch(new RegExp(`^${key}\\s`, "mu"));
		for (const key of [
			"autonomy",
			"mark",
			"club",
			"look",
			"motion",
			"accent",
			"appearance",
			"band",
			"notify",
			"park-notice",
			"screen-status",
			"sunset",
		]) {
			expect(SETTING_KEYS).toContain(key);
		}
		expect(text).toMatch(/^mark\s+on\s+\(on, meta, off\)/mu);
		expect(text).toMatch(/^receipt-gate\s+shadow\s+\(off, shadow, enforce\)/mu);
		expect(text).toMatch(/^verify-nudge\s+off\s+\(on, off\)/mu);
		expect(text).toContain("litcodex config <key> <value>");
		expect(readdirSync(w.codexHome)).toEqual(before);
	});

	it("`config mark meta` stores the choice where an extension can read it, and the list shows it", () => {
		const w = world();
		const result = set(w, "mark", "meta");
		expect(result.code, result.err).toBe(0);
		expect(result.out).toBe("mark meta (on, meta, off)\n");
		expect(readMarkSetting(w.codexHome)).toBe("meta");
		expect(JSON.parse(readFileSync(join(w.codexHome, "litcodex", "settings.json"), "utf8"))).toEqual({
			mark: "meta",
		});
		expect(list(w)).toMatch(/^mark\s+meta\s/mu);
	});

	it("`config spinner off` stores the choice beside the others, and the fire words are on until then", () => {
		const w = world();
		expect(list(w)).toMatch(/^spinner\s+on\s+\(on, off\)/mu);
		set(w, "club", "off");
		expect(set(w, "spinner", "off").out).toBe("spinner off (on, off)\n");
		expect(JSON.parse(readFileSync(join(w.codexHome, "litcodex", "settings.json"), "utf8"))).toEqual({
			club: "off",
			spinner: "off",
		});
		expect(readdirSync(w.codexHome)).toEqual(["litcodex"]);
		expect(dispatch(["config", "spinner", "off"]).exitCode).toBe(0);
		expect(dispatch(["config", "spinner", "maybe"]).exitCode).toBe(64);
		expect(dispatch(["--help"]).stdout).toContain("litcodex config spinner on|off");
	});

	it("a value outside the key's choices exits 64, names the choices and writes nothing", () => {
		const w = world();
		const result = set(w, "mark", "yes");
		expect(result.code).toBe(64);
		expect(result.err).toContain("on, meta, off");
		expect(existsSync(join(w.codexHome, "litcodex", "settings.json"))).toBe(false);
		expect(readMarkSetting(w.codexHome)).toBe("on");
	});

	it("an unknown key exits 64 and names every key, autonomy included", () => {
		const routed = dispatch(["config", "frobnicate", "on"]);
		expect(routed.exitCode).toBe(64);
		for (const key of SETTING_KEYS) expect(routed.stderr).toContain(key);
		expect(routed.stderr).toContain("autonomy");
	});

	it("club changes through the verb, and an autonomy change shows in the list", () => {
		const w = world();
		expect(set(w, "club", "off").out).toBe("club off (on, off)\n");
		const out = sink();
		runConfigAutonomyCli(["ask"], { out: out.stream, err: sink().stream, codexHome: w.codexHome });
		const text = list(w);
		expect(text).toMatch(/^club\s+off\s/mu);
		expect(text).not.toMatch(/^glyphs\s/mu);
		expect(text).toMatch(/^autonomy\s+ask\s+\(zero-touch, ask\)/mu);
	});

	it("the routes are known, named in --help, and the bare list is read-only", () => {
		expect(dispatch(["config"]).exitCode).toBe(0);
		for (const key of ["mark", "club", "screen-status", "sunset"]) {
			expect(dispatch(["config", key, "--help"]).exitCode).toBe(0);
		}
		expect(dispatch(["config", "mark", "on"]).exitCode).toBe(0);
		expect(dispatch(["config", "mark", "maybe"]).exitCode).toBe(64);
		const help = dispatch(["--help"]).stdout;
		expect(help).toContain("litcodex config                          Show every setting");
		expect(help).toContain("litcodex config mark on|meta|off");
		expect(help).toContain("litcodex config club on|off");
		expect(help).not.toContain("litcodex config glyphs");
		expect(dispatch(["config", "glyphs", "round"]).exitCode).toBe(64);
	});
});
