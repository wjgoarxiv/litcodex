import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const SKILL_DIR = fileURLToPath(new URL("./lit-team/", import.meta.url));
const SCRIPT = join(SKILL_DIR, "scripts", "team.mjs");

const roots: string[] = [];

function scratch(): string {
	const dir = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-lit-team-install-")));
	roots.push(dir);
	return dir;
}

function run(script: string, cwd: string, codexHome: string, args: readonly string[]) {
	const result = spawnSync(process.execPath, [script, ...args], {
		cwd,
		encoding: "utf8",
		env: { ...process.env, CODEX_HOME: codexHome },
	});
	return { status: result.status ?? -1, stdout: result.stdout, stderr: result.stderr };
}

const INIT = ["init", "--name", "docs", "--session-name", "audit", "--session", "team-1"];

afterEach(() => {
	for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("lit-team state stays out of the plugin install folders #given/#when/#then", () => {
	const installFolders: [string, string[]][] = [
		["the host plugin cache", ["plugins", "cache", "litcodex", "litcodex", "1.0.58", "project"]],
		["another marketplace's cache", ["plugins", "cache", "other-market", "other", "2.0.0", "project"]],
		["the managed marketplace copy", ["marketplaces", "litcodex", "plugins", "litcodex", "project"]],
	];

	for (const [label, parts] of installFolders) {
		it(`writes nothing and says why when the project folder is inside ${label}`, () => {
			const codexHome = scratch();
			const cwd = join(codexHome, ...parts);
			mkdirSync(cwd, { recursive: true });
			const result = run(SCRIPT, cwd, codexHome, INIT);
			expect(result.status).toBe(65);
			expect(result.stderr).toMatch(/inside the plugin install folder/);
			expect(existsSync(join(cwd, ".litcodex"))).toBe(false);
		});
	}

	it("refuses the other mutating subcommands too, before any lock folder appears", () => {
		const codexHome = scratch();
		const cwd = join(codexHome, "plugins", "cache", "litcodex", "litcodex", "1.0.58", "project");
		mkdirSync(cwd, { recursive: true });
		for (const args of [
			["add-member", "--team", "team-1", "--id", "A", "--focus", "alpha", "--lens", "area"],
			["archive", "--team", "team-1"],
			["delete", "--team", "team-1", "--force"],
		]) {
			const result = run(SCRIPT, cwd, codexHome, args);
			expect(result.status).toBe(65);
			expect(result.stderr).toMatch(/inside the plugin install folder/);
		}
		expect(existsSync(join(cwd, ".litcodex"))).toBe(false);
	});

	it("refuses when the project folder is inside the plugin root this copy of the script lives in", () => {
		const base = scratch();
		const pluginRoot = join(base, "somewhere", "litcodex");
		mkdirSync(join(pluginRoot, ".codex-plugin"), { recursive: true });
		writeFileSync(join(pluginRoot, ".codex-plugin", "plugin.json"), '{"name":"litcodex"}\n');
		const copy = join(pluginRoot, "skills", "lit-team");
		cpSync(SKILL_DIR, copy, { recursive: true });
		const cwd = join(pluginRoot, "work");
		mkdirSync(cwd, { recursive: true });
		const result = run(join(copy, "scripts", "team.mjs"), cwd, join(base, "codex-home"), INIT);
		expect(result.status).toBe(65);
		expect(result.stderr).toMatch(/inside the plugin install folder/);
		expect(existsSync(join(cwd, ".litcodex"))).toBe(false);
	});

	it("still creates team state in an ordinary project folder", () => {
		const base = scratch();
		const codexHome = join(base, "codex-home");
		const cwd = join(base, "project");
		mkdirSync(cwd, { recursive: true });
		const result = run(SCRIPT, cwd, codexHome, INIT);
		expect(result.status).toBe(0);
		expect(existsSync(join(cwd, ".litcodex", "teams", "team-1", "team.json"))).toBe(true);
	});

	it("still works for a script copy whose parent folder is no plugin root", () => {
		const base = scratch();
		const copy = join(base, "project", "skills", "lit-team");
		cpSync(SKILL_DIR, copy, { recursive: true });
		const cwd = join(base, "project");
		const result = run(join(copy, "scripts", "team.mjs"), cwd, join(base, "codex-home"), INIT);
		expect(result.status).toBe(0);
		expect(existsSync(join(cwd, ".litcodex", "teams", "team-1", "team.json"))).toBe(true);
	});
});
