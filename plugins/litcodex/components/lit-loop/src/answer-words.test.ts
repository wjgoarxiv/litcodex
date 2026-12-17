// `go` answers the plan's approval question exactly as `yes` does: the same consent record, the same 2-hour window,
// after a compaction and from a nested folder. A refused start keeps the question; `go` with nothing waiting starts
// nothing and names the plan to type; `go` never arms an offered goal and never answers another session's or an expired
// question. `lit cancel` from a nested folder still hands over the goal LitCodex armed.

import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { type CheckRunner, GOAL_DIR, GOAL_STATUS, ownedGoal, proposeGoal, proposeLoopGoal } from "./goal-pipeline.js";
import { runPostCompactHookCli, runSessionStartHookCli, runUserPromptSubmitHookCli } from "./hook-cli.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const PLAN =
	"# Retry fix\n\n## Todos\n- [ ] 1. Add the failing test\n- [x] 2. Read the loop\n\n## Done when\n- check: `npm test`\n";
const failing: CheckRunner = () => ({ status: 1 });
const NOW = Date.parse("2026-12-08T10:00:00Z");

function project(): string {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-answer-")));
	roots.push(root);
	mkdirSync(join(root, ".litcodex", "plans"), { recursive: true });
	writeFileSync(join(root, ".litcodex", "plans", "retry.md"), PLAN);
	mkdirSync(join(root, ".home"), { recursive: true });
	writeFileSync(join(root, ".home", "config.toml"), "");
	return root;
}

/** lit-plan's question, asked in session `s1`. */
function ask(root: string, sessionId = "s1"): void {
	proposeGoal({ cwd: root, planArg: ".litcodex/plans/retry.md", sessionId, run: failing, now: NOW });
}

const consentAt = (root: string): string => join(root, GOAL_DIR, "consent.json");

type Hook = typeof runUserPromptSubmitHookCli;

async function fire(
	root: string,
	prompt: string,
	options: { cwd?: string; session?: string; now?: number; hook?: Hook; extra?: Record<string, unknown> } = {},
): Promise<{ stdout: string; context: string }> {
	const stdin = new PassThrough();
	const stdout = new PassThrough();
	let out = "";
	stdout.on("data", (chunk) => {
		out += chunk.toString();
	});
	stdin.end(
		JSON.stringify({
			hook_event_name: "UserPromptSubmit",
			session_id: options.session ?? "s1",
			turn_id: `t-${Math.random()}`,
			cwd: options.cwd ?? root,
			prompt,
			...options.extra,
		}),
	);
	await (options.hook ?? runUserPromptSubmitHookCli)(stdin, stdout, new PassThrough(), options.cwd ?? root, {
		env: { CODEX_HOME: join(root, ".home") },
		now: options.now ?? NOW + 60_000,
	});
	const parsed = out === "" ? {} : (JSON.parse(out) as { hookSpecificOutput?: { additionalContext?: string } });
	return { stdout: out, context: parsed.hookSpecificOutput?.additionalContext ?? "" };
}

const STARTED = "LIT IGNITED · start-work";

describe("go answers the plan question as yes does", () => {
	it("starts the plan's work from the same record and spends the question", async () => {
		const root = project();
		ask(root);
		const go = await fire(root, "go");
		expect(go.stdout).toContain(STARTED);
		expect(go.context).toContain("`start-work retry`");
		expect(existsSync(consentAt(root))).toBe(false);
	});

	it.each(["lit go", "ㄱㄱ", "진행", "Go."])("%j is the same answer", async (word) => {
		const root = project();
		ask(root);
		expect((await fire(root, word)).stdout).toContain(STARTED);
	});

	it("never arms the offered goal; only `yes goal` does", async () => {
		const root = project();
		ask(root);
		const go = await fire(root, "go");
		expect(go.stdout).not.toContain("create_goal");
		expect(ownedGoal(root)).toBeNull();
		expect(existsSync(join(root, GOAL_DIR, "owner.json"))).toBe(false);
	});

	it("answers from a nested folder of the project", async () => {
		const root = project();
		ask(root);
		const deep = join(root, "src", "deep");
		mkdirSync(deep, { recursive: true });
		const go = await fire(root, "go", { cwd: deep });
		expect(go.stdout).toContain(STARTED);
		expect(go.context).toContain("`start-work retry`");
		expect(existsSync(consentAt(root))).toBe(false);
	});

	it("answers after a compaction", async () => {
		const root = project();
		ask(root);
		await fire(root, "", { hook: runPostCompactHookCli as Hook, extra: { hook_event_name: "PostCompact" } });
		await fire(root, "", {
			hook: runSessionStartHookCli as Hook,
			extra: { hook_event_name: "SessionStart", source: "compact" },
		});
		expect((await fire(root, "go")).stdout).toContain(STARTED);
	});

	it("a refused start keeps the question, so the same go works once the reason is gone", async () => {
		const root = project();
		ask(root);
		writeFileSync(join(root, ".litcodex", "plans", "retry.md"), PLAN.replace("- [ ] 1.", "- [x] 1."));
		const refused = await fire(root, "go");
		expect(refused.context).toContain("Work not started and no goal set");
		expect(existsSync(consentAt(root))).toBe(true);
		writeFileSync(join(root, ".litcodex", "plans", "retry.md"), PLAN);
		expect((await fire(root, "go")).stdout).toContain(STARTED);
	});

	it("a refused yes keeps the question too", async () => {
		const root = project();
		ask(root);
		writeFileSync(join(root, ".litcodex", "plans", "retry.md"), PLAN.replace("- [ ] 1.", "- [x] 1."));
		expect((await fire(root, "yes")).context).toContain("Work not started");
		expect(existsSync(consentAt(root))).toBe(true);
	});

	it("never answers another session's question", async () => {
		const root = project();
		ask(root, "s1");
		const go = await fire(root, "go", { session: "s2" });
		expect(go.stdout).not.toContain(STARTED);
		expect(existsSync(consentAt(root))).toBe(true);
	});

	it("never answers an expired question", async () => {
		const root = project();
		ask(root);
		const go = await fire(root, "go", { now: NOW + 121 * 60_000 });
		expect(go.stdout).not.toContain(STARTED);
		expect(go.context).toContain("no plan is waiting for approval");
	});

	it("still answers a question asked 90 minutes ago", async () => {
		const root = project();
		ask(root);
		expect((await fire(root, "go", { now: NOW + 90 * 60_000 })).stdout).toContain(STARTED);
	});

	it("never answers a lit-loop goal question", async () => {
		const root = project();
		proposeLoopGoal({ cwd: root, check: "npm test", objective: "fix it", sessionId: "s1", run: failing, now: NOW });
		const go = await fire(root, "go");
		expect(go.stdout).not.toContain("create_goal");
		expect(ownedGoal(root)).toBeNull();
	});
});

describe("go with nothing waiting starts nothing", () => {
	it("names the plan to type", async () => {
		const root = project();
		const go = await fire(root, "go");
		expect(go.stdout).not.toContain(STARTED);
		expect(go.context).toContain("no plan is waiting for approval in this session");
		expect(go.context).toContain("`start-work retry`");
		expect(existsSync(consentAt(root))).toBe(false);
	});

	it("with no open plan, says how to write one", async () => {
		const root = project();
		rmSync(join(root, ".litcodex", "plans", "retry.md"));
		const go = await fire(root, "go");
		expect(go.context).toContain("`lit plan <task>`");
	});
});

describe("lit cancel hands over the goal LitCodex armed, from any folder of the project", () => {
	it("a nested folder still finds the owned goal and drops it", async () => {
		const root = project();
		ask(root);
		expect((await fire(root, "yes goal")).stdout).toContain("create_goal");
		expect(ownedGoal(root)).not.toBeNull();
		const deep = join(root, "src");
		mkdirSync(deep, { recursive: true });
		const cancel = await fire(root, "lit cancel", { cwd: deep });
		expect(cancel.context).toContain("/goal clear");
		expect(cancel.context).toContain(GOAL_STATUS.clearByUser("").split("[lit:]")[0]);
		expect(ownedGoal(root)).toBeNull();
	});
});
