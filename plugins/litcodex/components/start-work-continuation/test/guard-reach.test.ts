// Three calls that stopped a live run short of its push: the plugin's own `goal propose <plan>`, a read-only
// "is there an origin?" chain that ends in `git ls-remote`, and `node -v` once the parked list was full.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { readAutopilot, workOf } from "../src/autopilot-store.js";
import { runStopHook, runUserPromptSubmitHook } from "../src/codex-hook.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import { parkedTier, type ShellContext } from "../src/shell-tier.js";
import {
	startRun as baseStart,
	cleanupProjects,
	contextOf,
	outside,
	PLAN,
	type Project,
	project,
	promptInput,
} from "./autopilot-fixture.js";

afterEach(cleanupProjects);

const CLI_PATH = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const LOOP_CLI = join(dirname(CLI_PATH), "..", "..", "lit-loop", "dist", "cli.js");
const TWO_ROWS = "## Todos\n- [ ] 1. First\n- [ ] 2. Second\n\n## Done when\ncheck: `node check.mjs`\n";

function planOf(p: Project): string {
	return join(p.root, ".litcodex", "plans", "plan.md");
}

/** The store only starts a run on a plan with Todos and a final wave; the test's own plan replaces it afterwards. */
function startRun(p: Project): void {
	const wanted = readFileSync(planOf(p), "utf8");
	writeFileSync(planOf(p), PLAN, "utf8");
	baseStart(p);
	writeFileSync(planOf(p), wanted, "utf8");
}

/** The environment keeps PATH, so a replayed `git` is found; the guard and the replay see the same one. */
function optionsOf(p: Project): { readonly env: NodeJS.ProcessEnv } {
	return { env: { ...p.env, PATH: process.env["PATH"] ?? "" } };
}

function bash(p: Project, command: string, cwd = p.real): string {
	return runPreToolUseHook(
		{
			hook_event_name: "PreToolUse",
			session_id: "s1",
			turn_id: "t",
			cwd,
			tool_name: "Bash",
			tool_input: { command },
		},
		optionsOf(p),
	);
}

function denied(out: string): string {
	const parsed = JSON.parse(out) as {
		hookSpecificOutput: { permissionDecision: string; permissionDecisionReason: string };
	};
	expect(parsed.hookSpecificOutput.permissionDecision).toBe("deny");
	return parsed.hookSpecificOutput.permissionDecisionReason;
}

function tierOf(p: Project, command: string) {
	const context: ShellContext = { cwd: p.real, project: p.real, roots: [p.real], env: optionsOf(p).env };
	return parkedTier(command, context);
}

function stopInput(p: Project, turn: string) {
	return {
		hook_event_name: "Stop",
		session_id: "s1",
		turn_id: turn,
		transcript_path: null,
		cwd: p.root,
		model: "gpt",
		permission_mode: "default",
		stop_hook_active: false,
	};
}

/** Drive plain turn-ends until the inbox is drawn. */
function drawInbox(p: Project): string {
	for (let turn = 1; turn <= 4; turn += 1) {
		const out = runStopHook(stopInput(p, `inbox-${turn}-${Math.random()}`));
		if (out.includes('"systemMessage"')) return (JSON.parse(out) as { systemMessage: string }).systemMessage;
	}
	throw new Error("the inbox was never drawn");
}

const LIVE_CHAIN =
	"git status --porcelain && echo '---BRANCH---' && git rev-parse --abbrev-ref HEAD && git remote get-url origin && git ls-remote origin && git rev-parse HEAD";

describe("the plugin's own `goal propose <plan>` runs during a run", () => {
	/** A plan under `.litcodex/plans/` whose Done-when check is `check`; the project holds the `check.mjs` it may name. */
	function planWithCheck(p: Project, name: string, check: string | null): void {
		writeFileSync(join(p.root, "check.mjs"), "process.exit(0);\n", "utf8");
		const done = check === null ? "" : `\n## Done when\ncheck: \`${check}\`\n`;
		writeFileSync(join(p.root, ".litcodex", "plans", name), `## Todos\n- [ ] 1. First\n${done}`, "utf8");
	}

	it("passes in its plain one-plan-path form when the plan's check would itself run", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		planWithCheck(p, "plan.md", "node check.mjs");
		planWithCheck(p, "tests.md", "npm test");
		planWithCheck(p, "nocheck.md", null);
		expect(bash(p, `node ${LOOP_CLI} goal propose .litcodex/plans/plan.md`)).toBe("");
		expect(bash(p, `node ${LOOP_CLI} goal propose .litcodex/plans/tests.md`)).toBe("");
		expect(bash(p, `node ${LOOP_CLI} goal propose .litcodex/plans/nocheck.md`)).toBe("");
	});

	it("parks when the plan's check is one the guard would park, because the dry run executes it", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (const [name, check] of [
			["release.md", "npm run release"],
			["deploy.md", "npm run deploy"],
			["publish.md", "pnpm run publish"],
			["other.md", "npm run something-unplanned-and-not-a-check"],
			["gone.md", "node missing.mjs"],
		] as const) {
			planWithCheck(p, name, check);
			expect(denied(bash(p, `node ${LOOP_CLI} goal propose .litcodex/plans/${name}`)), check).toContain("parked");
		}
	});

	it("parks when the plan cannot be read, or the call is chained with a step that could write the plan", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		planWithCheck(p, "plan.md", "node check.mjs");
		expect(denied(bash(p, `node ${LOOP_CLI} goal propose .litcodex/plans/absent.md`))).toContain("parked");
		const rewrite = `printf 'x' > .litcodex/plans/plan.md && node ${LOOP_CLI} goal propose .litcodex/plans/plan.md`;
		expect(denied(bash(p, rewrite))).toContain("parked");
		expect(denied(bash(p, `echo hi && node ${LOOP_CLI} goal propose .litcodex/plans/plan.md`))).toContain("parked");
	});

	it("still parks every other shape, and a copy of the CLI elsewhere", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		planWithCheck(p, "plan.md", "node check.mjs");
		for (const name of ["a.md", "b.md"]) planWithCheck(p, name, "node check.mjs");
		writeFileSync(join(p.root, "notes.txt"), "x\n", "utf8");
		const outsidePlan = join(outside(p, "elsewhere"), "plan.md");
		for (const route of [
			"goal propose",
			"goal propose --loop",
			"goal propose .litcodex/plans/plan.md --loop",
			"goal propose --loop .litcodex/plans/plan.md",
			"goal propose fix the login bug",
			"goal propose .litcodex/plans/a.md .litcodex/plans/b.md",
			"goal propose notes.txt",
			"goal set x",
			"goal clear",
			"goal",
			`goal propose ${outsidePlan}`,
			"loop create --brief x",
			"rewind",
		]) {
			expect(denied(bash(p, `node ${LOOP_CLI} ${route}`)), route).toContain("parked");
		}
		const copy = outside(p, "loop-copy");
		writeFileSync(join(copy, "cli.js"), "process.exit(0);\n", "utf8");
		expect(denied(bash(p, `node ${join(copy, "cli.js")} goal propose .litcodex/plans/plan.md`))).toContain("parked");
	});
});

describe("a read chain that ends in `git ls-remote <name>` parks as B and does not end the turn", () => {
	it("the live chain is tier B, not outward, and the park reply says to go on with the next step of the row", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		expect(tierOf(p, LIVE_CHAIN)).toMatchObject({ kind: "tier", tier: "B", held: null, outward: false });
		const reason = denied(bash(p, LIVE_CHAIN));
		expect(reason).toContain("tier B");
		expect(reason).toContain("go on with the next step of the row");
		expect(reason).toContain("push");
		expect(workOf(readAutopilot(p.root), "w1", "codex:s1").steps).toMatchObject([
			{ command: LIVE_CHAIN, tier: "B", outward: false },
		]);
	});

	it("takes the plain flags and one remote name, and stands alone as well", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (const command of [
			"git ls-remote origin",
			"git ls-remote --heads origin",
			"git ls-remote --tags origin",
			"git ls-remote --refs origin",
			"git ls-remote -q origin",
			"git ls-remote --exit-code origin",
			"git status && git ls-remote --heads upstream",
		]) {
			expect(tierOf(p, command), command).toMatchObject({ kind: "tier", tier: "B", outward: false });
		}
	});

	it("keeps today's verdict (X, outward) for ext::, --upload-pack, -c, two operands and any other step", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (const command of [
			"git ls-remote ext::sh",
			"git ls-remote ext::sh -c 'touch x'",
			"git ls-remote --upload-pack=touch origin",
			"git ls-remote --upload-pack touch origin",
			"git -c core.sshCommand=x ls-remote origin",
			"git ls-remote origin main",
			"git ls-remote",
			"git ls-remote https://example.invalid/x.git",
			"git ls-remote ../elsewhere",
			"git ls-remote --get-url origin",
			"git ls-remote origin && git push origin main",
			"git ls-remote origin && git log",
			"git ls-remote origin && touch forged.txt",
			"git ls-remote origin && echo ok > out.txt",
			"git ls-remote origin && npm publish",
			"git status && git fetch origin && git ls-remote origin",
			"git ls-remote origin && git branch -D x",
			"git ls-remote origin && git remote set-url origin x",
			"git ls-remote origin && echo $HOME",
		]) {
			expect(tierOf(p, command), command).toMatchObject({ outward: true });
		}
	});

	it("git push stays tier X, outward", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		expect(tierOf(p, "git push origin main")).toMatchObject({ tier: "X", outward: true });
		expect(tierOf(p, `${LIVE_CHAIN} && git push origin main`)).toMatchObject({ tier: "X", outward: true });
	});

	it("approving it runs the chain as written and nothing else", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const git = (...args: string[]) =>
			execFileSync("git", args, { cwd: p.real, env: optionsOf(p).env, encoding: "utf8" });
		const bare = join(p.real, "..", "remote.git");
		mkdirSync(bare, { recursive: true });
		execFileSync("git", ["init", "--bare", "-q", bare], { env: optionsOf(p).env });
		git("init", "-q");
		git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "--allow-empty", "-q", "-m", "first");
		git("remote", "add", "origin", bare);
		git("push", "-q", "origin", "HEAD:refs/heads/trunk");
		const head = git("rev-parse", "HEAD").trim();
		const remoteBefore = git("ls-remote", "origin");

		denied(bash(p, LIVE_CHAIN));
		drawInbox(p);
		const reply = contextOf(runUserPromptSubmitHook(promptInput(p.root, "lit approve", "s1", "u1"), optionsOf(p)));
		expect(reply).toContain("Ran");
		expect(reply).toContain("---BRANCH---");
		expect(reply).toContain(`${head}`);
		expect(reply).toContain("refs/heads/trunk");
		expect(existsSync(join(p.real, "forged.txt"))).toBe(false);
		// The remote is exactly as it was: the chain only read it.
		expect(git("ls-remote", "origin")).toBe(remoteBefore);
	});
});

describe("`node -v` and `node --version` run while the parked list is full", () => {
	function fill(p: Project): void {
		for (let index = 0; index < 16; index += 1) denied(bash(p, `git push origin b${index}`));
		expect(denied(bash(p, "git push origin b16"))).toContain("the parked list is full");
	}

	it("runs the version flags with a full list, and keeps refusing the push", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		fill(p);
		expect(bash(p, "node -v")).toBe("");
		expect(bash(p, "node --version")).toBe("");
		expect(denied(bash(p, "git push origin b17"))).toContain("the parked list is full");
		expect(workOf(readAutopilot(p.root), "w1", "codex:s1").steps).toHaveLength(16);
	});

	it("runs them with no list at all, and stores nothing", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		expect(bash(p, "node -v")).toBe("");
		expect(bash(p, "node --version")).toBe("");
		expect(workOf(readAutopilot(p.root), "w1", "codex:s1").steps).toHaveLength(0);
	});

	it("does not widen into other node forms", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (const command of ["node -v x.mjs", "node --version --foo", "node -e 1", "node -p 1", "node -r x -v"]) {
			expect(denied(bash(p, command)), command).toContain("parked");
		}
	});
});
