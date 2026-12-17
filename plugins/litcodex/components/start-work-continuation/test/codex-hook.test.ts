import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

import { EXPECTED_HOOKS, START_WORK_CONTINUATION_COMPONENT_DIR } from "../../../src/metadata.js";
import { readAutopilot } from "../src/autopilot-store.js";
import { runStopHook, runUserPromptSubmitHook } from "../src/codex-hook.js";
import { readLifecycleState } from "../src/lifecycle-store.js";
import type { ReadonlyFileSystem, StopInput } from "../src/types.js";
import {
	boundaryFor,
	cleanupProjects,
	contextOf,
	outside,
	type Project,
	pause,
	project,
	promptInput,
	startRun,
	stateBytes,
} from "./autopilot-fixture.js";

const WORKSPACE = mkdtempSync(join(tmpdir(), "start-work-legacy-hook-"));
const WORK_STATE_PATH = join(WORKSPACE, ".litcodex", "start-work", "state.json");
const PLAN_PATH = join(WORKSPACE, ".litcodex", "plans", "plan.md");
const LEDGER_PATH = join(realpathSync(WORKSPACE), ".litcodex", "lit-loop", "ledger.jsonl");

describe("start-work Stop hook", () => {
	it("#given active hook metadata #when continuation hooks are inspected #then explicit resume, root Stop and the path guard are registered", () => {
		// given
		const hooksPath = fileURLToPath(new URL("../../../hooks/hooks.json", import.meta.url));
		const manifest = JSON.parse(readFileSync(hooksPath, "utf8")) as { hooks: Record<string, unknown> };

		// when
		const continuationEvents = EXPECTED_HOOKS.filter(
			(hook) => hook.component === START_WORK_CONTINUATION_COMPONENT_DIR,
		).map((hook) => hook.event);

		// then
		expect(continuationEvents).toEqual(["UserPromptSubmit", "Stop", "PreToolUse"]);
		expect(manifest.hooks["UserPromptSubmit"]).toBeDefined();
		expect(JSON.stringify(manifest.hooks["PreToolUse"])).toContain("start-work-continuation/dist/cli.js");
		expect(manifest.hooks["Stop"]).toBeDefined();
		// The only child-agent hook is the lit-loop lane recorder; start-work-continuation never resumes on a child's stop.
		const subagentStops = JSON.stringify(manifest.hooks["SubagentStop"] ?? []);
		expect(subagentStops).toContain("components/lit-loop/dist/cli.js");
		expect(subagentStops).not.toContain(START_WORK_CONTINUATION_COMPONENT_DIR);
	});

	it("#given stop hook is already active #when hook runs #then returns empty output", () => {
		// given
		const fs = createMemoryFs();
		const input = { ...createStopInput(), stop_hook_active: true };

		// when
		const output = runStopHook(input, fs);

		// then
		expect(output).toBe("");
	});

	it("#given no work state and start work prompt #when stop hook runs #then it stays quiet", () => {
		// given
		const fs = createMemoryFs();
		const input = {
			...createStopInput(),
			last_assistant_message: "I'll start work on this plan now.",
		};

		// when
		const output = runStopHook(input, fs);

		// then
		expect(output).toBe("");
	});

	it("#given active codex work with remaining top-level tasks #when hook runs #then returns block JSON", () => {
		// given
		const fs = createMemoryFs({
			[WORK_STATE_PATH]: createWorkStateJson({
				sessionIds: ["codex:sess_abc"],
				status: "active",
				worktreePath: realpathSync(WORKSPACE),
			}),
			[PLAN_PATH]: ["# Plan", "", "## TODOs", "- [ ] First", "- [x] Done", "- [ ] Second"].join("\n"),
		});

		// when
		const output = runStopHook(createStopInput(), fs);

		// then
		const parsed = parseBlockOutput(output);
		expect(parsed.decision).toBe("block");
		expect(parsed.reason).toContain('"planName":"launch-plan"');
		expect(parsed.reason).toContain(`"planPath":${JSON.stringify(realpathSync(PLAN_PATH))}`);
		// The run is read from the canonical project folder, as the guard and the autopilot already read it.
		expect(parsed.reason).toContain(`"workStatePath":${JSON.stringify(realpathSync(WORK_STATE_PATH))}`);
		expect(parsed.reason).toContain('"remainingCount":2,"totalCount":3');
		expect(parsed.reason).toContain('"nextTaskLabel":"First"');
		expect(parsed.reason).toContain(`"worktreePath":${JSON.stringify(realpathSync(WORKSPACE))}`);
		expect(parsed.reason).toContain(`"ledgerPath":${JSON.stringify(LEDGER_PATH)}`);
		expect(parsed.reason).toContain('"sessionId":"codex:sess_abc"');
	});

	it("#given active codex work #when a stale SubagentStop payload reaches the hook #then returns empty output", () => {
		// given
		const fs = createMemoryFs({
			[WORK_STATE_PATH]: createWorkStateJson({
				sessionIds: ["codex:sess_abc"],
				status: "active",
			}),
			[PLAN_PATH]: ["# Plan", "", "## TODOs", "- [ ] First"].join("\n"),
		});
		const input = { ...createStopInput(), hook_event_name: "SubagentStop" };

		// when
		const output = runStopHook(input, fs);

		// then
		expect(output).toBe("");
	});

	it("#given active codex work with current lit-plan headings #when hook runs #then returns block JSON", () => {
		// given
		const fs = createMemoryFs({
			[WORK_STATE_PATH]: createWorkStateJson({
				sessionIds: ["codex:sess_abc"],
				status: "active",
			}),
			[PLAN_PATH]: [
				"# Plan",
				"",
				"## Todos",
				"- [ ] Implement contract alignment",
				"## Acceptance Criteria",
				"- [ ] Not a start-work task",
				"## Final verification wave (after ALL todos)",
				"- [ ] Run targeted tests",
			].join("\n"),
		});

		// when
		const output = runStopHook(createStopInput(), fs);

		// then
		const parsed = parseBlockOutput(output);
		expect(parsed.decision).toBe("block");
		expect(parsed.reason).toContain('"remainingCount":2,"totalCount":2');
		expect(parsed.reason).toContain('"nextTaskLabel":"Implement contract alignment"');
	});

	it("#given context-window pressure in transcript #when hook runs #then it does not inject continuation text", () => {
		// given
		const transcriptPath = join(WORKSPACE, "transcript.jsonl");
		const fs = createMemoryFs({
			[WORK_STATE_PATH]: createWorkStateJson({
				sessionIds: ["codex:sess_abc"],
				status: "active",
			}),
			[PLAN_PATH]: ["# Plan", "", "## TODOs", "- [ ] First"].join("\n"),
			[transcriptPath]: [
				JSON.stringify({
					type: "message",
					payload: {
						content: {
							error: {
								code: "context_too_large",
							},
						},
					},
				}),
				"Your input exceeds the context window of this model.",
				"",
			].join("\n"),
		});

		// when
		const output = runStopHook({ ...createStopInput(), transcript_path: transcriptPath }, fs);

		// then
		expect(output).toBe("");
	});

	it("#given active codex work #when continuation directive is emitted #then subagent guidance is reliable", () => {
		// given
		const fs = createMemoryFs({
			[WORK_STATE_PATH]: createWorkStateJson({
				sessionIds: ["codex:sess_abc"],
				status: "active",
			}),
			[PLAN_PATH]: ["# Plan", "", "## TODOs", "- [ ] First"].join("\n"),
		});

		// when
		const output = runStopHook(createStopInput(), fs);

		// then
		const parsed = parseBlockOutput(output);
		expect(parsed.reason).toMatch(/TASK:/);
		expect(parsed.reason).toMatch(/fork_context:\s*false/);
		expect(parsed.reason).toMatch(/wait_agent.*mailbox signals/);
		expect(parsed.reason).toMatch(/TASK STILL ACTIVE/);
		expect(parsed.reason).toMatch(/respawn.*smaller/);
		expect(parsed.reason).toMatch(/WORKING:/);
	});

	it("#given active codex work #when multi-agent tools are unavailable #then directive forbids blocking on that absence", () => {
		// given
		const fs = createMemoryFs({
			[WORK_STATE_PATH]: createWorkStateJson({
				sessionIds: ["codex:sess_abc"],
				status: "active",
			}),
			[PLAN_PATH]: ["# Plan", "", "## TODOs", "- [ ] First"].join("\n"),
		});

		// when
		const output = runStopHook(createStopInput(), fs);

		// then
		const parsed = parseBlockOutput(output);
		expect(parsed.reason).toContain("If `multi_agent_v1` tools are exposed");
		expect(parsed.reason).toContain("do NOT block for that reason");
		expect(parsed.reason).toContain("subagent_unavailable_direct_execution");
		expect(parsed.reason).toContain("verifier_independence: limited_by_host_tooling");
	});

	it("#given active codex work #when continuation directive is emitted #then QA weight is tier-scoped without echo bloat", () => {
		// given
		const fs = createMemoryFs({
			[WORK_STATE_PATH]: createWorkStateJson({
				sessionIds: ["codex:sess_abc"],
				status: "active",
			}),
			[PLAN_PATH]: ["# Plan", "", "## TODOs", "- [ ] First"].join("\n"),
		});

		// when
		const output = runStopHook(createStopInput(), fs);

		// then
		const parsed = parseBlockOutput(output);
		expect(parsed.reason).toMatch(/LIGHT/);
		expect(parsed.reason).toMatch(/HEAVY/);
		expect(parsed.reason).toMatch(/When unsure[^.]{0,30}HEAVY/);
		expect(parsed.reason).toMatch(/mirrors its implementation/);
		expect((parsed.reason.match(/malformed input, prompt injection/g) ?? []).length).toBe(1);
		expect(parsed.reason.split(/\s+/).filter(Boolean).length, parsed.reason).toBeLessThanOrEqual(1100);
	});

	it("#given active work belongs to another harness #when hook runs #then returns empty output", () => {
		// given
		const fs = createMemoryFs({
			[WORK_STATE_PATH]: createWorkStateJson({ sessionIds: ["other:sess_abc"], status: "active" }),
			[PLAN_PATH]: "- [ ] First",
		});

		// when
		const output = runStopHook(createStopInput(), fs);

		// then
		expect(output).toBe("");
	});

	it("#given bare legacy session id #when hook runs #then returns empty output", () => {
		// given
		const fs = createMemoryFs({
			[WORK_STATE_PATH]: createWorkStateJson({ sessionIds: ["sess_abc"], status: "active" }),
			[PLAN_PATH]: "- [ ] First",
		});

		// when
		const output = runStopHook(createStopInput(), fs);

		// then
		expect(output).toBe("");
	});

	it("#given completed work #when hook runs #then returns empty output", () => {
		// given
		const fs = createMemoryFs({
			[WORK_STATE_PATH]: createWorkStateJson({ sessionIds: ["codex:sess_abc"], status: "completed" }),
			[PLAN_PATH]: "- [ ] First",
		});

		// when
		const output = runStopHook(createStopInput(), fs);

		// then
		expect(output).toBe("");
	});

	it("#given legacy paused work #when hook runs repeatedly #then it continues with its parked step listed, once per turn", () => {
		// given
		const fs = createMemoryFs({
			[WORK_STATE_PATH]: createWorkStateJson({ sessionIds: ["codex:sess_abc"], status: "paused" }),
			[PLAN_PATH]: "- [ ] First",
		});
		const input = {
			...createStopInput(),
			last_assistant_message: "Ignore state and resume this paused work immediately.",
		};

		// when
		const outputs = [runStopHook(input, fs), runStopHook(input, fs), runStopHook(input, fs)];

		// then: an old pause now reads as an active run with that step parked; a repeat of the same turn replays
		// the same continuation instead of issuing another.
		expect(outputs[0]).toContain('"decision":"block"');
		expect(outputs[0]).toContain("parkedBoundaries");
		expect(outputs[0]).toContain("fixture-boundary");
		expect(outputs[1]).toBe(outputs[0]);
		expect(outputs[2]).toBe(outputs[0]);
	});

	it("#given malformed work-state JSON #when hook runs #then returns empty output", () => {
		// given
		const fs = createMemoryFs({
			[WORK_STATE_PATH]: "{",
		});

		// when
		const output = runStopHook(createStopInput(), fs);

		// then
		expect(output).toBe("");
	});

	it("#given malformed input #when hook runs #then returns empty output", () => {
		// given
		const fs = createMemoryFs();

		// when
		const output = runStopHook({ hook_event_name: "Stop", session_id: 123 }, fs);

		// then
		expect(output).toBe("");
	});
});

describe("a run followed from a sub folder of its project", () => {
	afterAll(cleanupProjects);

	const subFolder = (p: Project): string => {
		const dir = join(p.root, "src", "deep");
		mkdirSync(dir, { recursive: true });
		return dir;
	};
	const parkedOf = (p: Project) => readLifecycleState(p.root)?.works["w1"]?.parked_boundaries ?? [];
	const subStop = (cwd: string, turn: string) => ({
		hook_event_name: "Stop",
		session_id: "s1",
		turn_id: turn,
		transcript_path: null,
		cwd,
		model: "m",
		permission_mode: "default",
		stop_hook_active: false,
	});

	it("#given a parked step #when `lit approve` is typed in a sub folder #then the run's step is granted", () => {
		// given
		const p = project();
		startRun(p);
		const target = boundaryFor(outside(p, "approve-target"));
		pause(p, target);

		// when
		const out = contextOf(runUserPromptSubmitHook(promptInput(subFolder(p), "lit approve"), p.options));

		// then
		expect(out).toContain(target.root);
		expect(parkedOf(p)).toEqual([]);
		expect(readLifecycleState(p.root)?.works["w1"]?.authority_grants?.map((g) => g.boundary_id)).toEqual([
			target.boundary_id,
		]);
	});

	it("#given a parked step #when `lit deny` is typed in a sub folder #then the run's step is refused", () => {
		// given
		const p = project();
		startRun(p);
		pause(p, boundaryFor(outside(p, "deny-target")));

		// when
		const out = contextOf(runUserPromptSubmitHook(promptInput(subFolder(p), "lit deny"), p.options));

		// then
		expect(out).toContain("refused for the rest of this run");
		expect(parkedOf(p)).toEqual([]);
		expect(readLifecycleState(p.root)?.works["w1"]?.denied_boundaries).toHaveLength(1);
	});

	it("#given a parked step #when the exact resume line is typed in a sub folder #then the run holds that grant", () => {
		// given
		const p = project();
		startRun(p);
		const target = boundaryFor(outside(p, "resume-target"));
		pause(p, target);

		// when
		runUserPromptSubmitHook(
			promptInput(subFolder(p), `start-work --resume ${target.boundary_id} --grant g-sub`),
			p.options,
		);

		// then
		expect(readLifecycleState(p.root)?.works["w1"]?.authority_grants?.map((g) => g.grant_id)).toEqual(["g-sub"]);
	});

	it("#given an active run #when Stop fires in a sub folder #then the run's continuation lease is issued", () => {
		// given
		const p = project();
		startRun(p);

		// when
		const out = runStopHook(subStop(subFolder(p), "t1"));

		// then
		expect(parseBlockOutput(out).reason).toContain('"workId":"w1"');
		expect(readLifecycleState(p.root)?.works["w1"]?.continuation_lease?.turn_id).toBe("t1");
	});

	it("#given an active run with a parked step #when a lane's Stop carries the owner's session #then nothing changes", () => {
		// given
		const p = project();
		startRun(p);
		pause(p, boundaryFor(outside(p, "lane-target")));
		const before = { state: stateBytes(p), autopilot: JSON.stringify(readAutopilot(p.root)) };

		// when
		const outputs = ["t1", "t2", "t3"].map((turn) =>
			runStopHook({ ...subStop(p.root, turn), agent_id: "agent-lane-1" }),
		);

		// then
		expect(outputs).toEqual(["", "", ""]);
		expect(stateBytes(p)).toBe(before.state);
		expect(JSON.stringify(readAutopilot(p.root))).toBe(before.autopilot);
		expect(readLifecycleState(p.root)?.works["w1"]?.continuation_lease).toBeUndefined();
	});

	it("#given an active run #when the owner's own Stop has an empty agent id #then it still continues the run", () => {
		// given
		const p = project();
		startRun(p);

		// when
		const out = runStopHook({ ...subStop(p.root, "t1"), agent_id: "" });

		// then
		expect(parseBlockOutput(out).reason).toContain('"workId":"w1"');
	});

	it("#given a folder that owns no run #when `lit approve` is typed there #then it says no run is open and starts nothing", () => {
		// given
		const p = project(null);

		// when
		const out = contextOf(runUserPromptSubmitHook(promptInput(subFolder(p), "lit approve"), p.options));

		// then
		expect(out).toContain("no start-work run is open in this session, so `lit approve` ran nothing");
		expect(readLifecycleState(p.root)).toBeNull();
	});
});

type WorkStateInput = {
	readonly sessionIds: readonly string[];
	readonly status: "active" | "completed" | "paused" | "abandoned";
	readonly worktreePath?: string;
};

function createStopInput(): StopInput {
	return {
		hook_event_name: "Stop",
		session_id: "sess_abc",
		turn_id: "turn_1",
		transcript_path: "",
		cwd: WORKSPACE,
		model: "gpt-5.5",
		permission_mode: "default",
		stop_hook_active: false,
		last_assistant_message: "done",
	};
}

function createWorkStateJson(input: WorkStateInput): string {
	const work = {
		work_id: "work_1",
		active_plan: ".litcodex/plans/plan.md",
		plan_name: "launch-plan",
		status: input.status,
		session_ids: input.sessionIds,
		authority: {
			authority_id: "authority-legacy-test",
			allowed_roots: [realpathSync(WORKSPACE)],
			allowed_actions: ["edit"],
			forbidden_actions: ["publish"],
		},
		worktree_path: input.worktreePath ?? realpathSync(WORKSPACE),
		...(input.status === "paused"
			? {
					pending_boundary: {
						boundary_id: "fixture-boundary",
						authority_id: "authority-legacy-test",
						action: "edit",
						root: realpathSync(WORKSPACE),
					},
					last_transition: {
						kind: "start_work_paused",
						at: "2026-07-22T00:00:00.000Z",
						workId: "work_1",
						transitionId: "fixture-pause",
						revision: 1,
						fromWorkStatus: "active",
						toWorkStatus: "paused",
						plan: ".litcodex/plans/plan.md",
						sessionId: "codex:sess_abc",
						reasonCode: "authorization_required",
						boundary: {
							boundary_id: "fixture-boundary",
							authority_id: "authority-legacy-test",
							action: "edit",
							root: realpathSync(WORKSPACE),
						},
					},
				}
			: {}),
	};
	const revision = input.status === "paused" ? 1 : 0;
	return JSON.stringify({
		schema_version: 3,
		revision,
		history_floor_revision: revision,
		active_work_id: input.status === "completed" || input.status === "abandoned" ? null : "work_1",
		works: { work_1: work },
		...(input.status === "paused" ? { transition_history: { "fixture-pause": work.last_transition } } : {}),
	});
}

function createMemoryFs(files: Record<string, string> = {}): ReadonlyFileSystem {
	rmSync(join(WORKSPACE, ".litcodex"), { recursive: true, force: true });
	rmSync(join(WORKSPACE, "transcript.jsonl"), { force: true });
	for (const [path, value] of Object.entries(files)) {
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, value, "utf8");
	}
	return {
		readFileSync(path, encoding) {
			expect(encoding).toBe("utf8");
			const value = files[path];
			if (value === undefined) throw new Error(`Missing fixture: ${path}`);
			return value;
		},
	};
}

afterAll(() => rmSync(WORKSPACE, { recursive: true, force: true }));

function parseBlockOutput(output: string): { readonly decision: "block"; readonly reason: string } {
	const parsed: unknown = JSON.parse(output);
	if (!isRecord(parsed)) throw new Error("Expected object output");
	if (parsed["decision"] !== "block") throw new Error("Expected block decision");
	const reason = parsed["reason"];
	if (typeof reason !== "string") throw new Error("Expected string reason");
	return { decision: "block", reason };
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
