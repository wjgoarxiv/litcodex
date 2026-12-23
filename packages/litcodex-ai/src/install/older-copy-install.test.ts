// An older `litcodex` copy (an old global one that `npx` picks without a version) must not replace a newer install.
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it } from "vitest";

const BIN = fileURLToPath(new URL("../../bin/litcodex.js", import.meta.url));
const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function box() {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-older-copy-")));
	roots.push(root);
	const home = join(root, "home");
	const codexHome = join(home, ".codex");
	const bin = join(root, "bin");
	for (const dir of [codexHome, bin]) mkdirSync(dir, { recursive: true });
	const codex = join(bin, "codex");
	writeFileSync(
		codex,
		`#!/usr/bin/env node
const args = process.argv.slice(2);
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
	};
	const install = (args: string[], extra: NodeJS.ProcessEnv = {}) =>
		spawnSync(process.execPath, [BIN, "install", "--yes", "--no-tui", ...args], {
			cwd: home,
			env: { ...env, ...extra },
			encoding: "utf8",
			timeout: 60_000,
		});
	const manifest = join(codexHome, "marketplaces", "litcodex", "plugins", "litcodex", ".codex-plugin", "plugin.json");
	return { install, manifest };
}

// The recording `codex` is a script with a shebang, which Windows does not run.
it.skipIf(process.platform === "win32")(
	"refuses over a newer install, and gives way to --allow-downgrade and to the updater's restore",
	{ timeout: 60_000 },
	() => {
		const at = box();
		expect(at.install([]).status).toBe(0);
		const current = JSON.parse(readFileSync(at.manifest, "utf8")) as { version: string };
		const newer = JSON.stringify({ ...current, version: "99.0.0" });
		writeFileSync(at.manifest, newer);
		for (const args of [[], ["--dry-run"]]) {
			const refused = at.install(args);
			expect(refused.status).toBe(1);
			expect(refused.stdout + refused.stderr).toMatch(/older than the installed 99\.0\.0/u);
			expect(refused.stdout + refused.stderr).toContain("@litfamily/litcodex@latest install");
		}
		expect(readFileSync(at.manifest, "utf8")).toBe(newer);
		for (const [args, extra] of [
			[["--allow-downgrade"], {}],
			[[], { LITCODEX_ALLOW_DOWNGRADE: "1" }],
		] as const) {
			writeFileSync(at.manifest, newer);
			const passed = at.install([...args], extra);
			expect(passed.stdout + passed.stderr).not.toMatch(/older than the installed/u);
		}
	},
);
