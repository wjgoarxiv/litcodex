// A start-work run whose plan has every row ticked is finished work. When the host died before the closing Stop and
// the user types start-work for another plan, the prompt hook records the old run as completed before the model runs
// `init`, from the same session and from a new one. These tests go through the real hooks: UserPromptSubmit, the
// PreToolUse guard on the model's `init`, and the store call the CLI makes. A run with an open row, a parked step, a
// lane at work or a Done-when check that did not pass stays live, and so does one when the plan named does not exist.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { runStopHook, runUserPromptSubmitHook } from "../src/codex-hook.js";
import {
	initializeWork,
	inspectLifecycleState,
	readLifecycleState,
	reconcileLifecycleState,
	transitionWork,
} from "../src/lifecycle-store.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import { cleanupProjects, type Project, project, promptInput } from "./autopilot-fixture.js";

afterEach(cleanupProjects);

const OPEN = "## Todos\n- [x] 1. Done\n\n## Final verification wave\n- [ ] F1. Verify\n";
const DONE = "## Todos\n- [x] 1. Done\n\n## Final verification wave\n- [x] F1. Verified\n";
const DONE_WITH_CHECK = `${DONE}\n## Done when\ncheck: \`node check.mjs\`\n`;

const plansDir = (p: Project): string => join(p.root, ".litcodex", "plans");

/** A project with `one.md` running in session `s1` and `two.md` waiting. `one.md` is rewritten after the start. */
function twoPlans(): Project {
	const p = project(null);
	writeFileSync(join(plansDir(p), "one.md"), OPEN, "utf8");
	writeFileSync(join(plansDir(p), "two.md"), OPEN, "utf8");
	initializeWork(
		p.root,
		{
			initId: "init-1",
			expectedRevision: 0,
			workId: "w1",
			plan: ".litcodex/plans/one.md",
			planName: "one",
			sessionId: "s1",
			worktreePath: null,
			authority: {
				authorityId: "a1",
				allowedRoots: [p.real],
				allowedActions: ["edit", "read"],
				forbiddenActions: ["publish"],
			},
		},
		p.options,
	);
	return p;
}

function finish(p: Project, text = DONE): void {
	writeFileSync(join(plansDir(p), "one.md"), text, "utf8");
}

/** The typed `start-work <plan>` through the real prompt hook; its parsed answer. */
function typed(p: Project, session: string, plan = "two", turn = "t9"): { systemMessage?: string } {
	const out = runUserPromptSubmitHook(promptInput(p.root, `start-work ${plan}`, session, turn), p.options);
	return out === "" ? {} : (JSON.parse(out) as { systemMessage?: string });
}

const statusOf = (p: Project, workId: string): string | undefined => readLifecycleState(p.root)?.works[workId]?.status;

/** The model's `init` for `two.md`, guarded by the real PreToolUse hook and then run through the store as the CLI does. */
function modelRunsInit(p: Project, session: string): { guard: string; started: boolean } {
	const revision = readLifecycleState(p.root)?.revision ?? 0;
	const body = JSON.stringify({ cwd: p.real, init_id: "init-2", expected_revision: revision, work_id: "w2" });
	const guard = runPreToolUseHook(
		{
			hook_event_name: "PreToolUse",
			session_id: session,
			turn_id: "t10",
			cwd: p.real,
			tool_name: "Bash",
			tool_input: { command: `node ${join(__dirname, "..", "dist", "cli.js")} init <<'EOF'\n${body}\nEOF` },
		},
		p.options,
	);
	let started = false;
	if (guard === "") {
		initializeWork(
			p.root,
			{
				initId: "init-2",
				expectedRevision: revision,
				workId: "w2",
				plan: ".litcodex/plans/two.md",
				planName: "two",
				sessionId: session,
				worktreePath: null,
				authority: {
					authorityId: "a2",
					allowedRoots: [p.real],
					allowedActions: ["edit", "read"],
					forbiddenActions: ["publish"],
				},
			},
			p.options,
		);
		started = true;
	}
	return { guard, started };
}

describe("a finished start-work run gives way to the next plan the user starts", () => {
	it.each([
		["the same session", "s1"],
		["a new session", "s2"],
	])(
		"%s: the prompt hook records the old run as finished, then the model's init starts the new one",
		(_name, session) => {
			const p = twoPlans();
			finish(p);

			const answer = typed(p, session);

			expect(answer.systemMessage).toContain("recorded one as finished");
			expect(answer.systemMessage).toContain("Done when check was not run at that moment");
			expect(statusOf(p, "w1")).toBe("completed");
			const init = modelRunsInit(p, session);
			expect(init.guard).toBe("");
			expect(init.started).toBe(true);
			expect(readLifecycleState(p.root)?.active_work_id).toBe("w2");
			const ledger = readFileSync(join(p.root, ".litcodex", "lit-loop", "ledger.jsonl"), "utf8")
				.split(/\r?\n/)
				.filter((line) => line !== "")
				.map((line) => (JSON.parse(line) as { kind: string }).kind);
			expect(ledger).toEqual(["start_work_initialized", "start_work_completed", "start_work_initialized"]);
		},
	);

	it("a retyped start records it once", () => {
		const p = twoPlans();
		finish(p);
		expect(typed(p, "s2").systemMessage).toContain("recorded one as finished");
		expect(typed(p, "s2", "two", "t11").systemMessage ?? "").not.toContain("recorded");
		expect(statusOf(p, "w1")).toBe("completed");
	});

	it("still refuses while a row is open: the run stays, and a new session is told it is live", () => {
		const p = twoPlans();
		const answer = typed(p, "s2");
		expect(answer.systemMessage).toContain("did not take over");
		expect(statusOf(p, "w1")).toBe("active");
		expect(modelRunsInit(p, "s2").guard).not.toBe("");
	});

	it("still refuses while a parked step waits for the user", () => {
		const p = twoPlans();
		const parked = transitionWork(
			p.root,
			{
				action: "pause",
				expectedRevision: 1,
				sessionId: "s1",
				transitionId: "park-1",
				workId: "w1",
				reasonCode: "authorization_required",
				boundary: { boundary_id: "b1", authority_id: "a1", action: "deploy", root: p.real },
			},
			p.options,
		);
		expect(parked.outcome).toBe("parked");
		finish(p);

		expect(typed(p, "s1").systemMessage ?? "").not.toContain("recorded");
		expect(statusOf(p, "w1")).toBe("active");
	});

	it("still refuses when the old plan cannot be read", () => {
		const p = twoPlans();
		writeFileSync(join(plansDir(p), "one.md"), "", "utf8");
		expect(typed(p, "s2").systemMessage ?? "").not.toContain("recorded");
		expect(statusOf(p, "w1")).toBe("active");
	});

	it("still refuses while a lane of the run is at work", () => {
		const p = twoPlans();
		finish(p);
		const lanes = join(p.root, ".litcodex", "lane-state", "s1");
		mkdirSync(lanes, { recursive: true });
		writeFileSync(
			join(lanes, "lane-a.json"),
			JSON.stringify({ agentId: "a", name: null, started: true, startedAt: Date.now(), at: Date.now(), steps: 0 }),
			"utf8",
		);
		expect(typed(p, "s2").systemMessage ?? "").not.toContain("recorded");
		expect(statusOf(p, "w1")).toBe("active");
	});

	it("still refuses when the run's own Done-when check failed, and records nothing", () => {
		const p = twoPlans();
		finish(p, DONE_WITH_CHECK);
		writeFileSync(join(p.root, "check.mjs"), "process.exit(1);\n", "utf8");
		const stopped = runStopHook(
			{
				hook_event_name: "Stop",
				session_id: "s1",
				turn_id: "t5",
				transcript_path: null,
				cwd: p.root,
				model: "gpt",
				permission_mode: "default",
				stop_hook_active: false,
			},
			undefined,
		);
		expect(stopped).toContain("Done-when check");

		expect(typed(p, "s2").systemMessage ?? "").not.toContain("recorded");
		expect(typed(p, "s1", "two", "t12").systemMessage ?? "").not.toContain("recorded");
		expect(statusOf(p, "w1")).toBe("active");
	});

	it.each([
		["is empty", ""],
		["has no checkbox rows", "# Two\n\nJust words.\n"],
		["has no final verification row", "## Todos\n- [ ] 1. Do it\n"],
	])("closes nothing when the plan named %s, because init would refuse it", (_name, text) => {
		const p = twoPlans();
		finish(p);
		writeFileSync(join(plansDir(p), "two.md"), text, "utf8");
		for (const session of ["s1", "s2"]) expect(typed(p, session).systemMessage ?? "").not.toContain("recorded");
		expect(statusOf(p, "w1")).toBe("active");
	});

	it("still refuses when the run's Done-when line is one LitCodex will not run, and records nothing", () => {
		const p = twoPlans();
		finish(p, `${DONE}\n## Done when\ncheck: \`curl http://example.invalid/x\`\n`);
		const stopped = runStopHook({
			hook_event_name: "Stop",
			session_id: "s1",
			turn_id: "t5",
			transcript_path: null,
			cwd: p.root,
			model: "gpt",
			permission_mode: "default",
			stop_hook_active: false,
		});
		expect(stopped).toContain("cannot run its Done-when line");

		expect(typed(p, "s2").systemMessage ?? "").not.toContain("recorded");
		expect(statusOf(p, "w1")).toBe("active");
	});

	it("closes nothing when the plan named does not exist, or is the run's own plan", () => {
		const p = twoPlans();
		finish(p);
		expect(typed(p, "s2", "nothing-here").systemMessage ?? "").not.toContain("recorded");
		expect(typed(p, "s1", "one", "t12").systemMessage ?? "").not.toContain("recorded");
		expect(statusOf(p, "w1")).toBe("active");
	});

	it("closes nothing when the state is only read", () => {
		const p = twoPlans();
		finish(p);
		readLifecycleState(p.root);
		inspectLifecycleState(p.root);
		reconcileLifecycleState(p.root);
		runUserPromptSubmitHook(promptInput(p.root, "hello there", "s2"), p.options);
		expect(statusOf(p, "w1")).toBe("active");
	});
});
