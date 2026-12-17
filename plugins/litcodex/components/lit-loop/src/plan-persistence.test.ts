import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { runStopPlanPersistenceHookCli, runUserPromptSubmitHookCli } from "./hook-cli.js";
import {
	evaluatePlanPersistence,
	PLAN_PERSISTENCE_MAX_BLOCKS,
	PLAN_PUBLISHER_COMMAND,
	recordLitPlanActivation,
} from "./plan-persistence.js";
import { takeGo } from "./rewind-go.js";

const roots: string[] = [];

afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function workspace(): string {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-plan-persistence-")));
	roots.push(root);
	return root;
}

function writePlan(root: string, name: string, body: string, mtimeMs: number): string {
	const dir = join(root, ".litcodex", "plans");
	mkdirSync(dir, { recursive: true });
	const path = join(dir, name);
	writeFileSync(path, body);
	utimesSync(path, mtimeMs / 1000, mtimeMs / 1000);
	return path;
}

const CHECKBOX_PLAN =
	"# Plan\n\n## Todos\n- [ ] 1. First task\n- [ ] 2. Second task\n\n## Final verification wave\n- [ ] F1. Verify\n";
const PROSE_PLAN = "# Plan\n\nWe will do things.\n\n## Todos\n- First task (no checkbox)\n";

function stopInput(root: string, sessionId = "sess_plan", lastMessage = "done"): string {
	return JSON.stringify({
		hook_event_name: "Stop",
		session_id: sessionId,
		turn_id: "turn_1",
		transcript_path: null,
		cwd: root,
		model: "gpt-5.6-luna",
		permission_mode: "default",
		stop_hook_active: false,
		last_assistant_message: lastMessage,
	});
}

async function run(
	entry: typeof runStopPlanPersistenceHookCli | typeof runUserPromptSubmitHookCli,
	root: string,
	input: string,
): Promise<{ code: number; stdout: string; stderr: string }> {
	const stdin = new PassThrough();
	const stdout = new PassThrough();
	const stderr = new PassThrough();
	let out = "";
	let err = "";
	stdout.on("data", (chunk) => {
		out += chunk.toString();
	});
	stderr.on("data", (chunk) => {
		err += chunk.toString();
	});
	stdin.end(input);
	const code = await entry(stdin, stdout, stderr, root);
	return { code, stdout: out, stderr: err };
}

describe("an interview turn that asks and then lists the options", () => {
	it("is not blocked for a missing plan file; a turn that asks nothing still is", async () => {
		const question =
			"I read the retry loop.\n\n**Which limit should the plan use?**\n\n1. Three tries (recommended)\n2. Five tries\n\nPick one or name another.";
		const asking = workspace();
		recordLitPlanActivation(asking, "sess_plan", 5_000);
		expect(
			(await run(runStopPlanPersistenceHookCli, asking, stopInput(asking, "sess_plan", question))).stdout,
		).not.toContain('"decision":"block"');
		const telling = workspace();
		recordLitPlanActivation(telling, "sess_plan", 5_000);
		const told = "## What changed?\nI read the retry loop.";
		expect(
			(await run(runStopPlanPersistenceHookCli, telling, stopInput(telling, "sess_plan", told))).stdout,
		).toContain('"decision":"block"');
	});
});

describe("lit-plan persistence guard (pure evaluator)", () => {
	it("passes when no lit-plan activation was recorded for the session", () => {
		const root = workspace();
		expect(evaluatePlanPersistence(root, "sess_plan")).toEqual({ decision: "pass" });
	});

	it("blocks when the lit-plan mode is active and no .litcodex/plans/*.md was written after the prompt", () => {
		const root = workspace();
		writePlan(root, "older.md", CHECKBOX_PLAN, 1_000);
		recordLitPlanActivation(root, "sess_plan", 5_000);
		const result = evaluatePlanPersistence(root, "sess_plan");
		expect(result).toMatchObject({ decision: "block" });
		const reason = result.decision === "block" ? result.reason : "";
		expect(reason).toContain(".litcodex/plans/<slug>.md");
		expect(reason).toContain(PLAN_PUBLISHER_COMMAND);
		expect(reason).toContain("publish-plan");
	});

	it("blocks with a checkbox reason when the newest plan has zero top-level `- [ ] N.` rows", () => {
		const root = workspace();
		recordLitPlanActivation(root, "sess_plan", 5_000);
		writePlan(root, "prose.md", PROSE_PLAN, 6_000);
		const result = evaluatePlanPersistence(root, "sess_plan");
		expect(result).toMatchObject({ decision: "block" });
		const reason = result.decision === "block" ? result.reason : "";
		expect(reason).toContain("- [ ] N.");
		expect(reason).toContain("prose.md");
		expect(reason).toContain(PLAN_PUBLISHER_COMMAND);
	});

	it("passes once a checkbox plan exists after the prompt and stays satisfied on later turns", () => {
		const root = workspace();
		recordLitPlanActivation(root, "sess_plan", 5_000);
		expect(evaluatePlanPersistence(root, "sess_plan").decision).toBe("block");
		writePlan(root, "feature.md", CHECKBOX_PLAN, 7_000);
		expect(evaluatePlanPersistence(root, "sess_plan")).toEqual({ decision: "pass" });
		// A later turn in the same session (no new plan write) is not blocked again.
		expect(evaluatePlanPersistence(root, "sess_plan")).toEqual({ decision: "pass" });
	});

	it("caps at two blocks per session, then passes", () => {
		const root = workspace();
		recordLitPlanActivation(root, "sess_plan", 5_000);
		for (let index = 0; index < PLAN_PERSISTENCE_MAX_BLOCKS; index += 1) {
			expect(evaluatePlanPersistence(root, "sess_plan").decision).toBe("block");
		}
		expect(evaluatePlanPersistence(root, "sess_plan")).toEqual({ decision: "pass" });
	});

	it("scopes the guard per session id", () => {
		const root = workspace();
		recordLitPlanActivation(root, "sess_a", 5_000);
		expect(evaluatePlanPersistence(root, "sess_b")).toEqual({ decision: "pass" });
		expect(evaluatePlanPersistence(root, "sess_a").decision).toBe("block");
	});
});

describe("a saved plan arms `go`", () => {
	const NOW = Date.parse("2026-10-27T12:00:00.000Z");
	const MIN = 60_000;
	const notePath = (root: string, sid: string): string => join(root, `.litcodex/adhd/next-${sid}.json`);

	it("writes a start-plan note bound to the session once the plan is saved", () => {
		const root = workspace();
		recordLitPlanActivation(root, "sess_plan", NOW - 10 * MIN);
		expect(evaluatePlanPersistence(root, "sess_plan", NOW).decision).toBe("block");
		expect(existsSync(notePath(root, "sess_plan"))).toBe(false);
		writePlan(root, "feature.md", CHECKBOX_PLAN, NOW - MIN);
		expect(evaluatePlanPersistence(root, "sess_plan", NOW)).toEqual({ decision: "pass" });
		const note = JSON.parse(readFileSync(notePath(root, "sess_plan"), "utf8")) as Record<string, unknown>;
		expect(note).toMatchObject({ sessionId: "sess_plan", kind: "start-plan", plan: "feature.md", at: NOW });
	});

	it("lets `go` in the same session start that plan, and only that session", () => {
		const root = workspace();
		recordLitPlanActivation(root, "sess_plan", NOW - 10 * MIN);
		writePlan(root, "feature.md", CHECKBOX_PLAN, NOW - MIN);
		evaluatePlanPersistence(root, "sess_plan", NOW);
		expect(takeGo(root, "sess_other", NOW + MIN)).toBeNull();
		expect(takeGo(root, "sess_plan", NOW + MIN)).toMatchObject({ kind: "run", prompt: "start-work feature" });
	});

	it("does nothing for a note older than two hours", () => {
		const root = workspace();
		recordLitPlanActivation(root, "sess_plan", NOW - 10 * MIN);
		writePlan(root, "feature.md", CHECKBOX_PLAN, NOW - MIN);
		evaluatePlanPersistence(root, "sess_plan", NOW);
		expect(takeGo(root, "sess_plan", NOW + 121 * MIN)?.kind).toBe("hint");
	});

	it("still starts the plan on a go 90 minutes after it was saved", () => {
		const root = workspace();
		recordLitPlanActivation(root, "sess_plan", NOW - 10 * MIN);
		writePlan(root, "feature.md", CHECKBOX_PLAN, NOW - MIN);
		evaluatePlanPersistence(root, "sess_plan", NOW);
		expect(takeGo(root, "sess_plan", NOW + 90 * MIN)).toMatchObject({ kind: "run", prompt: "start-work feature" });
	});

	it("still starts the named plan when another plan is open too", () => {
		const root = workspace();
		writePlan(root, "older.md", CHECKBOX_PLAN, NOW - 60 * MIN);
		recordLitPlanActivation(root, "sess_plan", NOW - 10 * MIN);
		writePlan(root, "feature.md", CHECKBOX_PLAN, NOW - MIN);
		evaluatePlanPersistence(root, "sess_plan", NOW);
		expect(takeGo(root, "sess_plan", NOW + MIN)).toMatchObject({ kind: "run", prompt: "start-work feature" });
	});
});

describe("lit-plan persistence guard (hook CLI)", () => {
	it("records the activation on a lit-plan UserPromptSubmit and blocks the Stop until a checkbox plan exists", async () => {
		const root = workspace();
		const submit = await run(
			runUserPromptSubmitHookCli,
			root,
			JSON.stringify({
				hook_event_name: "UserPromptSubmit",
				session_id: "sess_plan",
				turn_id: "turn_1",
				cwd: root,
				prompt: "lit-plan: add a README badge",
			}),
		);
		expect(submit.code).toBe(0);
		expect(submit.stdout).toContain("<lit-plan-mode>");

		const blocked = await run(runStopPlanPersistenceHookCli, root, stopInput(root));
		expect(blocked.code).toBe(0);
		expect(blocked.stderr).toBe("");
		const decision = JSON.parse(blocked.stdout) as { decision: string; reason: string };
		expect(decision.decision).toBe("block");
		expect(decision.reason).toContain(PLAN_PUBLISHER_COMMAND);

		writePlan(root, "readme-badge.md", CHECKBOX_PLAN, Date.now() + 5_000);
		const passed = await run(runStopPlanPersistenceHookCli, root, stopInput(root));
		// A pass carries only the LIT turn summary card, never a block decision.
		const card = "🔥 LIT · lit-plan · turn done\n✓ interview ── ● plan ── ○ work\n○ review ── ○ done";
		expect(passed).toEqual({ code: 0, stdout: `${JSON.stringify({ systemMessage: card })}\n`, stderr: "" });
	});

	it("lets an interview question end the turn and keeps its blocks for a plan that was never saved", async () => {
		const root = workspace();
		recordLitPlanActivation(root, "sess_plan", Date.now());
		const stop = (message: string, extra: Record<string, unknown> = {}) =>
			run(
				runStopPlanPersistenceHookCli,
				root,
				JSON.stringify({ ...JSON.parse(stopInput(root)), last_assistant_message: message, ...extra }),
			);
		expect((await stop("Which database should the plan target?")).stdout).not.toContain('"decision":"block"');
		expect((await stop("BLOCKED: no access to the schema")).stdout).not.toContain('"decision":"block"');
		for (let index = 0; index < PLAN_PERSISTENCE_MAX_BLOCKS; index += 1) {
			expect((await stop("The plan is finished.")).stdout).toContain('"decision":"block"');
		}
	});

	it("a subagent's Stop spends none of the parent's blocks", async () => {
		const root = workspace();
		recordLitPlanActivation(root, "sess_plan", Date.now());
		const state = join(root, ".litcodex/lit-plan/sess_plan.json");
		const before = readFileSync(state, "utf8");
		const child = await run(
			runStopPlanPersistenceHookCli,
			root,
			JSON.stringify({ ...JSON.parse(stopInput(root)), agent_id: "agent-1" }),
		);
		expect(child.stdout).toBe("");
		expect(readFileSync(state, "utf8")).toBe(before);
	});

	it("does not block a Stop for a session that never activated lit-plan", async () => {
		const root = workspace();
		await run(
			runUserPromptSubmitHookCli,
			root,
			JSON.stringify({
				hook_event_name: "UserPromptSubmit",
				session_id: "sess_loop",
				turn_id: "turn_1",
				cwd: root,
				prompt: "litwork: fix the flaky test",
			}),
		);
		const result = await run(runStopPlanPersistenceHookCli, root, stopInput(root, "sess_loop"));
		const card = "🔥 LIT · litwork · turn done";
		expect(result).toEqual({ code: 0, stdout: `${JSON.stringify({ systemMessage: card })}\n`, stderr: "" });
	});
});
