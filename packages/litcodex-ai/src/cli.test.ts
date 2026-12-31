import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { dispatch, UNKNOWN_COMMAND_CODE } from "./cli.js";

// Resolve published surface paths relative to this test file (src/ sibling of bin/, dist/).
const binPath = fileURLToPath(new URL("../bin/litcodex.js", import.meta.url));
const distCliPath = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const manifestPath = fileURLToPath(new URL("../package.json", import.meta.url));
const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { version: string };
const node20Bin = [process.env["LIT_QA_NODE20_BIN"]?.trim(), process.execPath, "/usr/local/bin/node"].find(
	(candidate) =>
		candidate !== undefined &&
		candidate.length > 0 &&
		existsSync(candidate) &&
		/^v20\./.test(spawnSync(candidate, ["--version"], { encoding: "utf8" }).stdout),
);

// Assemble legacy/forwarder tokens from fragments so this test file does not itself
// trip the legacy-token scanner. These tokens MUST NOT appear in bin or dist output.
const NPX_TOKEN = ["n", "p", "x"].join("");
const FORWARD_TOKEN = ["o", "m", "o"].join("");
const HARNESS_FRAGMENT = ["oh", "my", "openagent"].join("-");

/** Run the published bin as a child process; capture stdout, stderr, exit code. */
function runBin(args: readonly string[]): { stdout: string; stderr: string; code: number } {
	try {
		const stdout = execFileSync(process.execPath, [binPath, ...args], {
			encoding: "utf8",
			stdio: ["ignore", "pipe", "pipe"],
		});
		return { stdout, stderr: "", code: 0 };
	} catch (err) {
		const e = err as { status?: number; stdout?: string; stderr?: string };
		return { stdout: e.stdout ?? "", stderr: e.stderr ?? "", code: e.status ?? 1 };
	}
}

describe("dispatch (pure routing core)", () => {
	it("--help returns exit 0 and LitCodex usage on stdout", () => {
		const r = dispatch(["--help"]);
		expect(r.exitCode).toBe(0);
		expect(r.stdout).toMatch(/^litcodex/);
		expect(r.stdout).toContain("litcodex install");
		expect(r.stdout).toContain("litcodex doctor");
		expect(r.stdout).toContain("litcodex loop");
		expect(r.stdout).not.toContain("litcodex observer");
		expect(r.stdout).not.toContain("litcodex skill-loop");
		expect(r.stdout).toContain("--dry-run");
		expect(r.stdout).toContain(
			"--model <gpt-6.3-astra|astra|gpt-6.2-sol|gpt-6.2-astra|gpt-6-astra|gpt-6.1-sol|gpt-6-sol|gpt-6-luna",
		);
		expect(r.stdout).toContain(
			"--subagent-model <gpt-6.3-astra|astra|gpt-6.2-sol|gpt-6.2-astra|gpt-6-astra|gpt-6.1-sol|gpt-6-sol|gpt-6-luna",
		);
		expect(r.stdout).toContain("--effort <low|medium|high|xhigh|max|ultra>");
		expect(r.stdout).toContain("--reconfigure");
		expect(r.stdout).toContain("--no-auto-update");
		expect(r.stderr).toBe("");
	});

	it("-h is identical to --help", () => {
		expect(dispatch(["-h"]).stdout).toBe(dispatch(["--help"]).stdout);
	});

	it("--help names Tern only where Tern is, or when it is asked about", () => {
		expect(dispatch(["--help"], () => true).stdout).toMatch(/^ {2}litcodex tern install\|remove\|status +\S/mu);
		for (const args of [["--help"], ["-h"], [], ["install", "--help"]])
			expect(dispatch(args, () => false).stdout).not.toMatch(/\btern\b/iu);
		expect(dispatch(["tern", "--help"], () => false).stdout).toContain("litcodex tern install");
	});

	it("--version prints exactly the manifest version + newline, exit 0", () => {
		const r = dispatch(["--version"]);
		expect(r.exitCode).toBe(0);
		expect(r.stdout).toBe(`${manifest.version}\n`);
	});

	it("--version is the pinned 1.1.28", () => {
		expect(manifest.version).toBe("1.1.28");
		expect(dispatch(["--version"]).stdout).toBe("1.1.28\n");
	});

	it("-v is identical to --version", () => {
		expect(dispatch(["-v"]).stdout).toBe(dispatch(["--version"]).stdout);
	});

	it("routes a known subcommand (doctor) to a local handler, exit 0, no spawn token", () => {
		const r = dispatch(["doctor"]);
		expect(r.exitCode).toBe(0);
		expect(r.stdout).not.toContain(NPX_TOKEN);
		expect(r.stderr).not.toContain(NPX_TOKEN);
	});

	it("no longer routes the office and film runtimes, which left with their skills", () => {
		for (const route of ["office-runtime", "motion-runtime"]) {
			const unknown = dispatch(["no-such-route"]).exitCode;
			expect(unknown).not.toBe(0);
			expect(dispatch([route, "install"]).exitCode, route).toBe(unknown);
			expect(dispatch(["help"]).stdout, route).not.toContain(route);
		}
	});

	it("--dry-run routing is position-independent and resolves install locally", () => {
		const lead = dispatch(["--dry-run", "install", "--no-tui"]);
		const trail = dispatch(["install", "--dry-run", "--no-tui"]);
		expect(lead.exitCode).toBe(0);
		expect(trail.exitCode).toBe(0);
		// Both resolve to the same install route; dry-run is a flag, not the subcommand.
		expect(lead.stdout).toContain("install");
		expect(trail.stdout).toContain("install");
		// Self-contained: never emits a forwarder/spawn token.
		expect(lead.stdout + lead.stderr).not.toContain(NPX_TOKEN);
	});

	it("--dry-run doctor routes to doctor and prints a LitCodex plan, exit 0", () => {
		const r = dispatch(["--dry-run", "doctor"]);
		expect(r.exitCode).toBe(0);
		expect(r.stdout.toLowerCase()).toContain("litcodex");
		expect(r.stdout).not.toContain(NPX_TOKEN);
	});

	it("unknown subcommand exits 1 with the unknown-command code and plain-text usage", () => {
		const r = dispatch(["frobnicate"]);
		expect(r.exitCode).toBe(1);
		expect(UNKNOWN_COMMAND_CODE).toBe("LITCODEX_INSTALL_UNKNOWN_COMMAND");
		expect(r.stderr).toContain(UNKNOWN_COMMAND_CODE);
		// Plain-text, not JSON.
		expect(r.stderr.trim().startsWith("{")).toBe(false);
		// No legacy/forwarder token in the rejection.
		expect(r.stderr).not.toContain(NPX_TOKEN);
		expect(r.stderr).not.toContain(FORWARD_TOKEN);
	});

	it.each(["observer", "skill-loop"])("does not expose the removed %s route", (route) => {
		const result = dispatch([route]);
		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toContain(UNKNOWN_COMMAND_CODE);
	});

	it("routes loop, hook, and config locally (no forwarding)", () => {
		for (const argv of [
			["loop", "status"],
			["hook", "user-prompt-submit"],
			["config", "migrate"],
		]) {
			const r = dispatch(argv);
			// Known routes never hit the unknown-command exit.
			expect(r.exitCode).not.toBe(1);
			expect(r.stdout + r.stderr).not.toContain(NPX_TOKEN);
		}
	});
});

describe("self-contained published bin (replaces SUPERSEDED forwarder tests #25-#28)", () => {
	it.skipIf(node20Bin === undefined)("starts the actual built CLI under an available Node 20 runtime", () => {
		if (node20Bin === undefined) throw new Error("Node 20 runtime unavailable");
		const r = spawnSync(node20Bin, [binPath, "--version"], {
			encoding: "utf8",
			stdio: ["ignore", "pipe", "pipe"],
		});
		expect(r.status).toBe(0);
		expect(r.stdout).toBe(`${manifest.version}\n`);
		expect(r.stderr).not.toContain("SyntaxError");
	});

	it("the package ships a dist/ build that the bin imports (#25: dist allowed)", () => {
		const distSource = readFileSync(distCliPath, "utf8");
		expect(distSource.length).toBeGreaterThan(0);
		const binSource = readFileSync(binPath, "utf8");
		expect(binSource).toContain("../dist/cli.js");
	});

	it("the bin and dist contain NO forwarder/npx token (#26: drop spawns-only-npx)", () => {
		const binSource = readFileSync(binPath, "utf8");
		const distSource = readFileSync(distCliPath, "utf8");
		// npx + the harness fragment are matched as substrings (collision-free).
		for (const token of [NPX_TOKEN, HARNESS_FRAGMENT]) {
			expect(binSource).not.toContain(token);
			expect(distSource).not.toContain(token);
		}
		// FORWARD_TOKEN is a BOUNDED legacy token (A3 C10): its three letters also appear inside the
		// legitimate `--codex-autonomous` install flag, which must NOT trip the guard — only a
		// word-bounded occurrence is forbidden. Match with ASCII word boundaries, not substring.
		const bounded = new RegExp(`(^|[^a-z0-9])${FORWARD_TOKEN}([^a-z0-9]|$)`, "i");
		expect(bounded.test(binSource)).toBe(false);
		expect(bounded.test(distSource)).toBe(false);
	});

	it("the bin never spawns a child process / references a harness package (#26)", () => {
		const binSource = readFileSync(binPath, "utf8");
		const distSource = readFileSync(distCliPath, "utf8");
		for (const spawnApi of ["spawnSync", "spawn(", "execSync", "exec(", "execFileSync", "child_process"]) {
			expect(binSource).not.toContain(spawnApi);
			expect(distSource).not.toContain(spawnApi);
		}
	});

	it("dispatches loop/hook/config locally rather than forwarding (#27/#28)", () => {
		// config migrate is a LOCAL route per C4, not a forwarded token.
		const cfg = dispatch(["config", "migrate"]);
		expect(cfg.exitCode).not.toBe(1);
		expect(cfg.stdout + cfg.stderr).not.toContain(NPX_TOKEN);
		// loop and hook resolve locally too.
		expect(dispatch(["loop", "help"]).exitCode).not.toBe(1);
		expect(dispatch(["hook", "user-prompt-submit"]).exitCode).not.toBe(1);
	});

	it("the canonical bin path exists and the dist/bin/ form does not (#33)", () => {
		expect(() => readFileSync(binPath, "utf8")).not.toThrow();
		const distBin = fileURLToPath(new URL("../dist/bin/litcodex.js", import.meta.url));
		expect(() => readFileSync(distBin, "utf8")).toThrow();
	});
});

/** The one line that names a command to run from a shell: where an agent finds the install guide. */
const withoutGuideLine = (text: string): string => text.replace(/^(?:Agent\?|Are you an agent\?) .*\n/mu, "");

describe("published bin end-to-end (process exit owner)", () => {
	it("--help exits 0 with LitCodex usage and no spawn token", () => {
		const r = runBin(["--help"]);
		expect(r.code).toBe(0);
		expect(r.stdout).toMatch(/^litcodex/);
		expect(withoutGuideLine(r.stdout)).not.toContain(NPX_TOKEN);
	});

	it("--version exits 0 printing the manifest version", () => {
		const r = runBin(["--version"]);
		expect(r.code).toBe(0);
		expect(r.stdout).toBe(`${manifest.version}\n`);
	});

	it("unknown subcommand exits non-zero with no legacy/forwarder token", () => {
		const r = runBin(["frobnicate"]);
		expect(r.code).not.toBe(0);
		expect(r.stderr).toContain(UNKNOWN_COMMAND_CODE);
		expect(r.stdout + r.stderr).not.toContain(NPX_TOKEN);
		expect(r.stdout + r.stderr).not.toContain(FORWARD_TOKEN);
	});

	it("--dry-run install routing prints the LitCodex plan and exits 0 (T17 real route)", () => {
		const r = runBin(["--dry-run", "install", "--no-tui"]);
		expect(r.code).toBe(0);
		expect(r.stdout).toContain("litcodex install plan (Codex)");
		expect(withoutGuideLine(r.stdout)).not.toContain(NPX_TOKEN);
	});
});

describe("hud route (second-window LIT card)", () => {
	it("is a known route with a line in the main help", () => {
		expect(dispatch(["hud"]).exitCode).toBe(0);
		expect(dispatch(["--help"]).stdout).toMatch(/^ {2}litcodex hud \[--session <id>\] \[--once\] +\S/mu);
		expect(dispatch(["frobnicate"]).stderr).toContain("hud");
	});

	it("answers `hud --help` with its own usage", () => {
		const r = runBin(["hud", "--help"]);
		expect(r.code).toBe(0);
		expect(r.stdout).toMatch(/^litcodex hud/u);
		expect(r.stdout).toContain("--session <id>");
		expect(r.stdout).toContain("--once");
		expect(r.stdout).toContain("Ctrl-C");
	});

	it("prints one plain frame with --once and refuses unknown options", () => {
		const home = mkdtempSync(join(tmpdir(), "litcodex-cli-hud-"));
		try {
			const env = { PATH: process.env["PATH"] ?? "", HOME: home, CODEX_HOME: join(home, ".codex") };
			const once = spawnSync(process.execPath, [binPath, "hud", "--once"], { encoding: "utf8", env });
			expect(once.status).toBe(0);
			expect(once.stdout).toContain("waiting for a LIT session");
			expect(once.stdout).not.toContain("\u001b");
			const bad = spawnSync(process.execPath, [binPath, "hud", "--frobnicate"], { encoding: "utf8", env });
			expect(bad.status).toBe(64);
			expect(bad.stderr).toContain("--frobnicate");
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	});
});

describe("screen-status route (LIT card colour)", () => {
	it("is a known route with a line in the main help", () => {
		expect(dispatch(["screen-status", "status"]).exitCode).toBe(0);
		expect(dispatch(["screen-status", "maybe"]).exitCode).toBe(64);
		expect(dispatch(["screen-status", "color", "on"]).exitCode).toBe(64);
		expect(dispatch(["--help"]).stdout).toMatch(/^ {2}litcodex screen-status on\|off\|status +\S/mu);
		expect(dispatch(["frobnicate"]).stderr).toContain("screen-status");
	});

	it("stores the switch under the Codex home and reports it", () => {
		const home = mkdtempSync(join(tmpdir(), "litcodex-cli-screen-"));
		try {
			const env = { PATH: process.env["PATH"] ?? "", HOME: home, CODEX_HOME: join(home, ".codex") };
			const status = spawnSync(process.execPath, [binPath, "screen-status", "status"], { encoding: "utf8", env });
			expect(status.status).toBe(0);
			expect(status.stdout).toContain("OFF");
			const on = spawnSync(process.execPath, [binPath, "screen-status", "on"], { encoding: "utf8", env });
			expect(on.status).toBe(0);
			expect(existsSync(join(home, ".codex/litcodex/screen-status.json"))).toBe(true);
			const dry = spawnSync(process.execPath, [binPath, "--dry-run", "screen-status", "off"], {
				encoding: "utf8",
				env,
			});
			expect(dry.status).toBe(0);
			const after = spawnSync(process.execPath, [binPath, "screen-status", "status"], { encoding: "utf8", env });
			expect(after.stdout).toContain("ON");
			const bad = spawnSync(process.execPath, [binPath, "screen-status", "maybe"], { encoding: "utf8", env });
			expect(bad.status).toBe(64);
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	});
});

describe("statusline route (one-line LIT status for a host status line)", () => {
	it("is a known route with a line in the main help", () => {
		expect(dispatch(["statusline"]).exitCode).toBe(0);
		expect(dispatch(["--help"]).stdout).toMatch(/^ {2}litcodex statusline +\S/mu);
	});

	it("prints one empty line and exits 0 with no LIT session, whatever stdin holds", () => {
		const home = mkdtempSync(join(tmpdir(), "litcodex-cli-statusline-"));
		try {
			const env = { PATH: process.env["PATH"] ?? "", HOME: home, CODEX_HOME: join(home, ".codex") };
			const run = spawnSync(process.execPath, [binPath, "statusline"], { encoding: "utf8", env, input: "{bad" });
			expect(run.status).toBe(0);
			expect(run.stdout).toBe("\n");
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	});
});

describe("run route (Codex with a live LIT panel)", () => {
	it("is a known route with a line in the main help", () => {
		expect(dispatch(["run"]).exitCode).toBe(0);
		expect(dispatch(["--help"]).stdout).toMatch(/^ {2}litcodex run \[-- <codex args>\] +\S/mu);
	});

	it("prints its own help, refuses its unknown options and passes everything after -- to Codex", () => {
		const help = runBin(["run", "--help"]);
		expect(help.code).toBe(0);
		expect(help.stdout).toContain("litcodex run [-- <codex args>...]");
		const refused = runBin(["run", "--model", "x"]);
		expect(refused.code).toBe(64);
		expect(refused.stderr).toContain('unknown option "--model"');
		const dry = runBin(["--dry-run", "run", "--", "--help", "--version"]);
		expect(dry.code).toBe(0);
		expect(dry.stdout).toMatch(/codex(?:\.cmd|\.ps1|\.exe)? --help --version in a pseudo-terminal/u);
	});
});
