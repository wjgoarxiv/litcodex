import { createHash } from "node:crypto";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { emptyWork, parkStep, updateAutopilot, withWork } from "../../start-work-continuation/src/autopilot-store.js";
import { runStopHook } from "../../start-work-continuation/src/codex-hook.js";
import { analyzePlanProgress } from "../../start-work-continuation/src/plan-progress.js";
import { readPlanFacts } from "../../start-work-continuation/src/plan-rows.js";
import { cardStatusText, readCardStatus, spokenMap } from "./card-status.js";
import { runStopPlanPersistenceHookCli, runUserPromptSubmitHookCli } from "./hook-cli.js";
import { activationMessage } from "./lit-mark.js";
import { writeThreadPointer } from "./live-step.js";
import { readRunEnds } from "./run-end.js";
import { workflowCard } from "./screen-card.js";
import { statuslineText } from "./statusline.js";
import {
	countPlanRows,
	planProgress,
	progressBar,
	readChecklist,
	readWorkflowSignals,
	recordWorkflowTurn,
	renderWorkflowMap,
	safeTitle,
	workflowMapCells,
	workflowMapLine,
	workflowMapText,
	workflowStopLine,
} from "./workflow-map.js";
import { recordStackEvent } from "./workflow-stack.js";

const roots: string[] = [];

afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function repo(): string {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-workflow-map-")));
	roots.push(root);
	return root;
}

const PLAN = [
	"# Plan",
	"## Todos",
	"- [x] 1. Wire the store",
	"- [x] 2. Add the reader",
	"- [x] 3. Render the map",
	"- [ ] 4. Show the map in `codex` via /tmp/x --flag",
	"- [ ] 5. Write the docs",
	"```",
	"- [ ] 9. fenced rows never count",
	"```",
	"## Final verification wave",
	"- [ ] F1. Plan compliance audit",
	"- [ ] F2. Code quality review",
	"## Notes",
	"- [ ] stray row outside the contract",
	"",
].join("\n");

function writePlan(root: string, body = PLAN, name = "boost.md"): void {
	mkdirSync(join(root, ".litcodex/plans"), { recursive: true });
	writeFileSync(join(root, ".litcodex/plans", name), body);
}

function writeWork(
	root: string,
	status: "active" | "paused" | "completed" | "abandoned",
	sessions = ["codex:s1"],
): void {
	mkdirSync(join(root, ".litcodex/start-work"), { recursive: true });
	const terminal = status === "completed" || status === "abandoned";
	writeFileSync(
		join(root, ".litcodex/start-work/state.json"),
		JSON.stringify({
			schema_version: 3,
			revision: 4,
			active_work_id: terminal ? null : "w1",
			works: {
				w1: {
					work_id: "w1",
					active_plan: ".litcodex/plans/boost.md",
					plan_name: "boost",
					session_ids: sessions,
					status,
					worktree_path: null,
					last_transition: { kind: "start_work_initialized", at: "2026-10-12T00:00:00.000Z" },
				},
			},
		}),
	);
}

function writeGoals(root: string, statuses: string[], session: string | null = "s1"): void {
	const dir = session === null ? join(root, ".litcodex/lit-loop") : join(root, ".litcodex/lit-loop", session);
	mkdirSync(dir, { recursive: true });
	writeFileSync(
		join(dir, "goals.json"),
		JSON.stringify({
			version: 1,
			goals: statuses.map((status, index) => ({ id: `G00${index + 1}`, title: `Goal ${index + 1}`, status })),
		}),
	);
}

function writePlanRecord(root: string, satisfied: boolean, session = "s1"): void {
	mkdirSync(join(root, ".litcodex/lit-plan"), { recursive: true });
	writeFileSync(
		join(root, ".litcodex/lit-plan", `${session}.json`),
		JSON.stringify({ version: 1, sessionId: session, activatedAt: 1, blocks: 0, satisfied }),
	);
}

describe("plan rows", () => {
	it("counts the same rows as the start-work progress reader", () => {
		const progress = analyzePlanProgress(PLAN);
		const rows = countPlanRows(PLAN);
		expect(rows.total).toBe(progress.total);
		expect(rows.total - rows.done).toBe(progress.remaining);
		expect(rows.next).toBe(progress.nextTaskLabel);
		expect(rows).toMatchObject({ done: 3, total: 7 });
	});

	it("counts every row when the plan has no contract sections", () => {
		expect(countPlanRows("- [x] a\n- [ ] b\n")).toEqual({ done: 1, total: 2, next: "b" });
	});
});

/** Every way a row can carry a mark, or only seem to. */
const HELD_PLAN = [
	"# Plan",
	"  BLOCKED: before any row",
	"## Todos",
	"- [x] 1. Done, its mark still there",
	"  BLOCKED: was waiting on a key",
	"- [ ] 2. Waits on a login",
	"",
	"  - BLOCKED: needs a login",
	"  - BLOCKED: and a second note",
	"- [ ] 3. Half done",
	"  Committed abc123. BLOCKED: needs a push",
	"- [ ] 4. Cannot be done",
	"\tIMPOSSIBLE: the service is gone",
	"- [ ] 5. Only speaks of the mark",
	"  Write `BLOCKED:` under a row, e.g. BLOCKED: no key",
	"  BLOCKED:",
	"```",
	"  BLOCKED: quoted",
	"```",
	"- [ ] 6. Ends before the note",
	"Prose at the margin.",
	"  BLOCKED: under the prose",
	"## Notes",
	"- [ ] 7. Outside the contract",
	"  BLOCKED: outside too",
	"## Final verification wave",
	"- [ ] F1. Audit",
	"",
].join("\n");

describe("blocked plan rows", () => {
	it("counts the open rows start-work itself reads as blocked", () => {
		const held = readPlanFacts(HELD_PLAN).rows.filter(
			(row) => !row.done && (row.blocked !== null || row.impossible !== null),
		);
		expect(held.map((row) => row.id)).toEqual(["2", "3", "4"]);
		expect(countPlanRows(HELD_PLAN)).toMatchObject({ done: 1, total: 7, blocked: 3 });
	});

	it("says nothing where no open row is blocked, and for a plan without rows", () => {
		expect(countPlanRows("- [x] a\n  BLOCKED: old\n- [ ] b\n")).toEqual({ done: 1, total: 2, next: "b" });
		expect(countPlanRows("# Plan\n\n  BLOCKED: no row above\n")).toEqual({ done: 0, total: 0, next: null });
	});

	it("reaches the work stage of the map, and only the number does", () => {
		const root = repo();
		writePlan(root, HELD_PLAN);
		writeWork(root, "active");
		expect(planProgress(root, ".litcodex/plans/boost.md")).toEqual({ done: 1, total: 7, blocked: 3 });
		const map = workflowMapCells("start-work", readWorkflowSignals(root, "s1"));
		expect(map?.cells.find((item) => item.key === "work")?.progress).toEqual({ done: 1, total: 7, blocked: 3 });
		const review = workflowMapCells("review-work", readWorkflowSignals(root, "s1"));
		expect(review?.cells.find((item) => item.key === "work")?.progress).toEqual({ done: 1, total: 7, blocked: 3 });
		expect(JSON.stringify(map)).not.toMatch(/needs|push|service/u);
		// The one-line map stays as it was.
		expect(workflowMapText(map as NonNullable<typeof map>)).toContain("● work 1/7 ──");
	});
});

describe("progress bar and titles", () => {
	it("draws one cell per task up to ten cells", () => {
		expect(progressBar(3, 7)).toBe("▰▰▰▱▱▱▱");
		expect(progressBar(0, 4)).toBe("▱▱▱▱");
		expect(progressBar(4, 4)).toBe("▰▰▰▰");
		expect([...progressBar(1, 40)]).toHaveLength(10);
		expect(progressBar(1, 40)).toBe("▰▱▱▱▱▱▱▱▱▱");
		expect(progressBar(39, 40)).toBe("▰▰▰▰▰▰▰▰▰▱");
	});

	it("keeps commands, paths and arguments out of a next-task title", () => {
		expect(safeTitle("F2. Code quality review")).toBe("Code quality review");
		expect(safeTitle("\u001b[31mred\u0007 text\u001b[0m")).toBe("red text");
		expect(safeTitle("\u009b1;38;2;1;2;3mred\u001b[2K text")).toBe("red text");
		expect(safeTitle("a".repeat(80))).toBe(`${"a".repeat(47)}…`);
		expect(safeTitle("`only code`")).toBeNull();
	});

	it("never cuts a title inside a character", () => {
		const rocket = "a".repeat(46);
		expect(safeTitle(`${rocket}🚀 and more`)).toBe(`${rocket}…`);
		expect(safeTitle(`${"a".repeat(45)}🚀 and more`)).toBe(`${"a".repeat(45)}🚀…`);
		expect(safeTitle(`${"a".repeat(45)}👍🏽 and more`)).toBe(`${"a".repeat(45)}…`);
		expect(safeTitle(`${"ก".repeat(46)}น้ำ and more`)).toBe(`${"ก".repeat(46)}…`);
		expect(safeTitle("half \ud83d of one")).toBe("half of one");
	});

	it("cuts a title at its first code span, path, variable or flag instead of deleting words mid-sentence", () => {
		expect(safeTitle("4. Show the map in `codex` via /tmp/x --flag")).toBe("Show the map in …");
		expect(safeTitle("2. Add the stop line to hooks/hooks.json and the README")).toBe("Add the stop line to …");
		expect(safeTitle("3. Teach the doctor about the --status-line flag")).toBe("Teach the doctor about the …");
		expect(safeTitle("5. Read the journal from $SESSION_DIR before synthesis")).toBe("Read the journal from …");
		expect(safeTitle("6. Retake the README pictures: `npm run qa:tmux`")).toBe("Retake the README pictures …");
		expect(safeTitle("1. LitCodex plain-text workflow map")).toBe("LitCodex plain-text workflow map");
		expect(safeTitle("7. Keep opt-in notify off - default stays quiet")).toBe(
			"Keep opt-in notify off - default stays quiet",
		);
	});

	it("drops a title when too little is left before the cut", () => {
		expect(safeTitle("8. Fix `safeTitle` truncation")).toBeNull();
		expect(safeTitle("run $HOME C:\\x\\y now")).toBeNull();
		expect(safeTitle("Update plugins/litcodex/hooks/hooks.json")).toBeNull();
		expect(safeTitle("Add --json to doctor")).toBeNull();
	});
});

describe("workflow map", () => {
	it("shows the work stage with the plan bar for an active start-work", () => {
		const root = repo();
		writePlan(root);
		writeWork(root, "active");
		expect(workflowMapLine(root, "s1", "start-work")).toBe(
			"✓ interview ── ✓ plan ── ● work 3/7 ── ○ review ── ○ done",
		);
	});

	it("derives the stage from saved state when the skill is outside the main chain", () => {
		const root = repo();
		writePlan(root);
		writeWork(root, "paused");
		expect(workflowMapLine(root, "s9", "lit-humanizer")).toBe(
			"✓ interview ── ✓ plan ── ● work paused 3/7 ── ○ review ── ○ done",
		);
	});

	it("reads an older version's pause at a boundary as running work, never PAUSED", () => {
		const root = repo();
		writePlan(root);
		writeWork(root, "paused");
		const path = join(root, ".litcodex/start-work/state.json");
		const state = JSON.parse(readFileSync(path, "utf8")) as { works: Record<string, Record<string, unknown>> };
		const work = state.works["w1"];
		if (work === undefined) throw new Error("fixture has no w1");
		work["pending_boundary"] = { boundary_id: "b1" };
		writeFileSync(path, JSON.stringify(state));
		expect(workflowMapLine(root, "s9", "lit-humanizer")).toBe(
			"✓ interview ── ✓ plan ── ● work 3/7 ── ○ review ── ○ done",
		);
	});

	it("shows a step the guard parked, read from the store's own written shape (H08)", () => {
		const root = repo();
		writePlan(root);
		writeWork(root, "active");
		updateAutopilot(root, (file) => {
			const { work } = parkStep(
				emptyWork("codex:s1"),
				{ command: "git push origin main", cwd: root, tier: "X", held: null, outward: true, row: "4" },
				"2026-12-17T00:00:00.000Z",
			);
			return { next: withWork(file, "w1", work), result: null };
		});
		expect(readWorkflowSignals(root, "s1").work?.parked).toMatchObject({ parkedCount: 1, state: "parked" });
	});

	it("draws no map for an outside skill when nothing is saved", () => {
		expect(workflowMapLine(repo(), "s1", "lit-humanizer")).toBeNull();
	});

	it("omits earlier stages that have no saved signal", () => {
		const root = repo();
		expect(workflowMapLine(root, "s1", "deep-interview")).toBe(
			"● interview ── ○ plan ── ○ work ── ○ review ── ○ done",
		);
		expect(workflowMapLine(root, "s1", "lit-plan")).toBe("● plan ── ○ work ── ○ review ── ○ done");
		expect(workflowMapLine(root, "s1", "review-work")).toBe("● review ── ○ done");
		expect(workflowMapLine(root, "s1", "lit-loop")).toBe("● work ── ○ review ── ○ done");
	});

	it("ignores later-stage state while the user is back in planning", () => {
		const root = repo();
		writePlan(root);
		writeWork(root, "active");
		expect(workflowMapLine(root, "s1", "lit-plan")).toBe("✓ interview ── ● plan ── ○ work ── ○ review ── ○ done");
	});

	it("reads the lit-plan record: drafting is the plan stage, a published plan is ready for work", () => {
		const root = repo();
		writePlanRecord(root, false);
		expect(workflowMapLine(root, "s1", null)).toBe("● plan ── ○ work ── ○ review ── ○ done");
		writePlanRecord(root, true);
		expect(workflowMapLine(root, "s1", null)).toBe("✓ interview ── ✓ plan ── ○ work ── ○ review ── ○ done");
		expect(workflowMapLine(root, "other", null)).toBeNull();
	});

	it("counts lit-loop goals when no start-work is running", () => {
		const root = repo();
		writeGoals(root, ["complete", "in_progress", "pending"]);
		expect(workflowMapLine(root, "s1", "lit-loop")).toBe("● work 1/3 ── ○ review ── ○ done");
		expect(workflowMapLine(root, "s2", "lit-loop")).toBe("● work ── ○ review ── ○ done");
	});

	it("stays on the last reached stage after the last goal passes and before the run is closed", () => {
		const root = repo();
		writeGoals(root, ["complete", "complete"]);
		expect(workflowMapLine(root, "s1", "lit-loop")).toBe("● work 2/2 ── ○ review ── ○ done");
		expect(workflowMapLine(root, "s1", null)).toBe("● work 2/2 ── ○ review ── ○ done");
	});

	it("uses unscoped goals only while one is still open", () => {
		const root = repo();
		writeGoals(root, ["complete", "pending"], null);
		expect(workflowMapLine(root, "s2", "lit-loop")).toBe("● work 1/2 ── ○ review ── ○ done");
		writeGoals(root, ["complete", "complete"], null);
		expect(workflowMapLine(root, "s2", "lit-loop")).toBe("● work ── ○ review ── ○ done");
	});

	it("marks a finished plan as done only for the session that ran it", () => {
		const root = repo();
		writePlan(root, PLAN.replaceAll("- [ ]", "- [x]"));
		writeWork(root, "completed");
		expect(workflowMapLine(root, "s1", null)).toBe("✓ interview ── ✓ plan ── ✓ work ── ✓ review ── ✓ done");
		expect(workflowMapLine(root, "s2", null)).toBeNull();
	});

	it("shows unfinished work beside the review stage", () => {
		const root = repo();
		writePlan(root);
		writeWork(root, "active");
		expect(workflowMapLine(root, "s1", "review-work")).toBe(
			"✓ interview ── ✓ plan ── ◐ work 3/7 ── ● review ── ○ done",
		);
		writePlan(root, PLAN.replaceAll("- [ ]", "- [x]"));
		expect(workflowMapLine(root, "s1", "review-work")).toBe("✓ interview ── ✓ plan ── ✓ work ── ● review ── ○ done");
	});

	it("starts the research family at decomposition when no journal is open", () => {
		expect(workflowMapLine(repo(), "s1", "litresearch")).toBe("● decompose ── ○ wave ── ○ verify ── ○ synthesis");
	});

	it("follows the saved research journal: waves, expansion, verification and synthesis", () => {
		const root = repo();
		const journal = join(root, ".litcodex/lit-loop/litresearch/20261012-101010");
		mkdirSync(journal, { recursive: true });
		expect(workflowMapLine(root, "s1", "litresearch")).toBe("● decompose ── ○ wave ── ○ verify ── ○ synthesis");
		writeFileSync(join(journal, "wave-1-codebase-hooks.md"), "x");
		expect(workflowMapLine(root, "s1", "litresearch")).toBe("✓ decompose ── ● wave 1 ── ○ verify ── ○ synthesis");
		writeFileSync(join(journal, "wave-3-expand-lease.md"), "x");
		expect(workflowMapLine(root, "s1", "litresearch")).toBe(
			"✓ decompose ── ● wave 3 expand ── ○ verify ── ○ synthesis",
		);
		writeFileSync(join(journal, "verify-lease-race.md"), "x");
		expect(workflowMapLine(root, "s1", "litresearch")).toBe("✓ decompose ── ✓ 3 waves ── ● verify ── ○ synthesis");
	});

	it("starts a new research at decomposition once the newest journal is synthesized or stale", () => {
		const root = repo();
		const journal = join(root, ".litcodex/lit-loop/litresearch/20261012-101010");
		mkdirSync(journal, { recursive: true });
		writeFileSync(join(journal, "wave-2-expand-a.md"), "x");
		writeFileSync(join(journal, "SYNTHESIS.md"), "x");
		expect(workflowMapLine(root, "s1", "litresearch")).toBe("● decompose ── ○ wave ── ○ verify ── ○ synthesis");
		rmSync(join(journal, "SYNTHESIS.md"));
		const old = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
		utimesSync(join(journal, "wave-2-expand-a.md"), old, old);
		utimesSync(journal, old, old);
		expect(workflowMapLine(root, "s1", "litresearch")).toBe("● decompose ── ○ wave ── ○ verify ── ○ synthesis");
	});

	it("fails open on unreadable or hostile state", () => {
		const root = repo();
		mkdirSync(join(root, ".litcodex/start-work"), { recursive: true });
		writeFileSync(join(root, ".litcodex/start-work/state.json"), "{not json");
		mkdirSync(join(root, ".litcodex/lit-loop/s1"), { recursive: true });
		writeFileSync(join(root, ".litcodex/lit-loop/s1/goals.json"), '{"goals":"nope"}');
		expect(readWorkflowSignals(root, "s1")).toEqual({ work: null, goals: null, plan: null, research: null });
		const outside = repo();
		writePlan(outside);
		mkdirSync(join(root, ".litcodex/plans"), { recursive: true });
		symlinkSync(join(outside, ".litcodex/plans/boost.md"), join(root, ".litcodex/plans/boost.md"));
		writeWork(root, "active");
		expect(readWorkflowSignals(root, "s1").work).toBeNull();
		expect(workflowMapLine("relative/path", "s1", "lit-loop")).toBe("● work ── ○ review ── ○ done");
	});

	it("never carries escape codes", () => {
		const root = repo();
		writePlan(root);
		writeWork(root, "active");
		const map = renderWorkflowMap("start-work", readWorkflowSignals(root, "s1"));
		expect(map).not.toMatch(/[\u0000-\u001f\u007f]/u);
	});
});

describe("stop line", () => {
	it("reports the tasks finished during the LIT turn and the next one", () => {
		const root = repo();
		writePlan(root, PLAN.replace("- [x] 2.", "- [ ] 2.").replace("- [x] 3.", "- [ ] 3."));
		writeWork(root, "active");
		recordWorkflowTurn(root, "s1", "t1", "start-work", 1000);
		writePlan(root);
		expect(workflowStopLine(root, "s1", "t1")).toBe("✨ turn done · 2 tasks ✓ · next ▸ Show the map in …");
	});

	it("says nothing for a turn that was not a LIT activation", () => {
		const root = repo();
		writePlan(root);
		writeWork(root, "active");
		recordWorkflowTurn(root, "s1", "t1", "start-work", 1000);
		expect(workflowStopLine(root, "s1", "t2")).toBeNull();
		expect(workflowStopLine(root, "s2", "t1")).toBeNull();
	});

	it("keeps the plain finish line when nothing is saved", () => {
		const root = repo();
		recordWorkflowTurn(root, "s1", "t1", "lit-humanizer", 1000);
		expect(workflowStopLine(root, "s1", "t1")).toBe("✨ turn done");
	});

	it("counts goals and singular units", () => {
		const root = repo();
		writeGoals(root, ["pending", "pending"]);
		recordWorkflowTurn(root, "s1", "t1", "lit-loop", 1000);
		writeGoals(root, ["complete", "pending"]);
		expect(workflowStopLine(root, "s1", "t1")).toBe("✨ turn done · 1 goal ✓ · next ▸ Goal 2");
	});

	it("reports a finished plan", () => {
		const root = repo();
		writePlan(root);
		writeWork(root, "active");
		recordWorkflowTurn(root, "s1", "t1", "start-work", 1000);
		writePlan(root, PLAN.replaceAll("- [ ]", "- [x]"));
		expect(workflowStopLine(root, "s1", "t1")).toBe("✨ turn done · 4 tasks ✓ · all 7 tasks ✓");
	});

	it("names the newest research wave written during the turn", () => {
		const root = repo();
		recordWorkflowTurn(root, "s1", "t1", "litresearch", 0);
		const journal = join(root, ".litcodex/lit-loop/litresearch/20261012-101010");
		mkdirSync(journal, { recursive: true });
		writeFileSync(join(journal, "wave-1-codebase-a.md"), "x");
		writeFileSync(join(journal, "wave-2-expand-b.md"), "x");
		expect(workflowStopLine(root, "s1", "t1")).toBe("✨ turn done · 🌊 wave 2");
	});
});

/** A start-work record the real continuation hook accepts: active, owned by s1, with authority. */
function writeContinuableWork(root: string, extra: Record<string, unknown> = {}): void {
	mkdirSync(join(root, ".litcodex/start-work"), { recursive: true });
	mkdirSync(join(root, ".litcodex/lit-loop"), { recursive: true });
	writeFileSync(
		join(root, ".litcodex/start-work/state.json"),
		JSON.stringify({
			schema_version: 3,
			revision: 0,
			history_floor_revision: 0,
			active_work_id: "w1",
			works: {
				w1: {
					work_id: "w1",
					active_plan: ".litcodex/plans/boost.md",
					plan_name: "boost",
					status: "active",
					session_ids: ["codex:s1"],
					authority: {
						authority_id: "authority-test",
						allowed_roots: [root],
						allowed_actions: ["edit"],
						forbidden_actions: ["publish"],
					},
					worktree_path: root,
					...extra,
				},
			},
		}),
	);
}

function stopInput(root: string, turnId: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		hook_event_name: "Stop",
		session_id: "s1",
		turn_id: turnId,
		transcript_path: null,
		cwd: root,
		model: "gpt-5.6",
		permission_mode: "default",
		stop_hook_active: false,
		last_assistant_message: "done",
		...extra,
	};
}

describe("stop line while start-work keeps the turn going", () => {
	const quiet = { stopHookActive: false, transcriptPath: null };

	it("says the turn continues at a checkpoint the continuation hook will block", () => {
		const root = repo();
		writePlan(root);
		writeContinuableWork(root);
		recordWorkflowTurn(root, "s1", "t1", "start-work", 1000);
		expect(workflowStopLine(root, "s1", "t1", quiet)).toBe("⏳ 3/7 tasks ✓ · continuing ▸ Show the map in …");
		expect(runStopHook(stopInput(root, "t1"))).toContain('"decision":"block"');
		// The same turn replays its lease, so a hook that runs after the continuation still agrees.
		expect(workflowStopLine(root, "s1", "t1", quiet)).toBe("⏳ 3/7 tasks ✓ · continuing ▸ Show the map in …");
		expect(runStopHook(stopInput(root, "t1"))).toContain('"decision":"block"');
	});

	it("keeps continuing through the one nudge, then says the turn is done once the inbox shows", () => {
		const root = repo();
		writePlan(root);
		writeContinuableWork(root);
		expect(runStopHook(stopInput(root, "t0"))).toContain('"decision":"block"');
		recordWorkflowTurn(root, "s1", "t1", "start-work", 1000);
		expect(workflowStopLine(root, "s1", "t1", quiet)).toBe("⏳ 3/7 tasks ✓ · continuing ▸ Show the map in …");
		expect(runStopHook(stopInput(root, "t1"))).toContain("No row changed since the last stop");
		recordWorkflowTurn(root, "s1", "t2", "start-work", 2000);
		expect(workflowStopLine(root, "s1", "t2", quiet)).toBe("✨ turn done · next ▸ Show the map in …");
		expect(runStopHook(stopInput(root, "t2"))).toContain('"systemMessage"');
		expect(workflowStopLine(root, "s1", "t2", quiet)).toBe("✨ turn done · next ▸ Show the map in …");
	});

	it("keeps the turn going when the host is already inside a continuation", () => {
		const root = repo();
		writePlan(root);
		writeContinuableWork(root);
		recordWorkflowTurn(root, "s1", "t1", "start-work", 1000);
		const active = { stopHookActive: true, transcriptPath: null };
		expect(workflowStopLine(root, "s1", "t1", active)).toBe("⏳ 3/7 tasks ✓ · continuing ▸ Show the map in …");
		expect(runStopHook(stopInput(root, "t1", { stop_hook_active: true }))).toContain('"decision":"block"');
	});

	it("says the turn is done under context pressure, and continues past a transcript longer than the read window", () => {
		const root = repo();
		writePlan(root);
		writeContinuableWork(root);
		recordWorkflowTurn(root, "s1", "t1", "start-work", 1000);
		const pressured = join(root, "pressured.jsonl");
		writeFileSync(pressured, `${JSON.stringify({ type: "error", error: { code: "context_length_exceeded" } })}\n`);
		expect(runStopHook(stopInput(root, "t1", { transcript_path: pressured }))).toBe("");
		expect(workflowStopLine(root, "s1", "t1", { stopHookActive: false, transcriptPath: pressured })).toMatch(
			/^✨ turn done/u,
		);
		const large = join(root, "large.jsonl");
		writeFileSync(large, `${JSON.stringify({ type: "message", text: "x".repeat(2_100_000) })}\n`);
		expect(workflowStopLine(root, "s1", "t1", { stopHookActive: false, transcriptPath: large })).toMatch(/^⏳/u);
		const recovered = join(root, "recovered.jsonl");
		writeFileSync(
			recovered,
			`${readFileSync(pressured, "utf8")}${JSON.stringify({ type: "compacted", payload: { replacement_history: [] } })}\n`,
		);
		expect(workflowStopLine(root, "s1", "t1", { stopHookActive: false, transcriptPath: recovered })).toMatch(/^⏳/u);
		const clean = join(root, "clean.jsonl");
		writeFileSync(clean, `${JSON.stringify({ type: "message", text: "fine" })}\n`);
		expect(workflowStopLine(root, "s1", "t1", { stopHookActive: false, transcriptPath: clean })).toMatch(/^⏳/u);
		expect(runStopHook(stopInput(root, "t1", { transcript_path: clean }))).toContain('"decision":"block"');
	});

	it("says the turn is done when the work lacks authority, belongs to another session or is finished", () => {
		const root = repo();
		writePlan(root);
		writeWork(root, "active");
		recordWorkflowTurn(root, "s1", "t1", "start-work", 1000);
		expect(runStopHook(stopInput(root, "t1"))).toBe("");
		expect(workflowStopLine(root, "s1", "t1", quiet)).toMatch(/^✨ turn done/u);
		writeContinuableWork(root, { session_ids: ["codex:other"] });
		expect(runStopHook(stopInput(root, "t1"))).toBe("");
		expect(workflowStopLine(root, "s1", "t1", quiet)).toMatch(/^✨ turn done/u);
		writeContinuableWork(root);
		writePlan(root, PLAN.replaceAll("- [ ]", "- [x]"));
		expect(workflowStopLine(root, "s1", "t1", quiet)).toBe("✨ turn done · 4 tasks ✓ · all 7 tasks ✓");
		// A finished plan with no Done-when check closes the run with one line, and never blocks.
		const closing = runStopHook(stopInput(root, "t1"));
		expect(closing).toContain("is complete: every row is ticked");
		expect(closing).not.toContain('"decision":"block"');
	});
});

async function drive(
	entry: typeof runStopPlanPersistenceHookCli,
	payload: Record<string, unknown>,
	root: string,
): Promise<{ code: number; stdout: string }> {
	const stdin = new PassThrough();
	const stdout = new PassThrough();
	let out = "";
	stdout.on("data", (chunk) => {
		out += chunk.toString();
	});
	stdin.end(JSON.stringify(payload));
	const code = await entry(stdin, stdout, new PassThrough(), root, { env: {} });
	return { code, stdout: out };
}

async function submit(root: string, prompt: string, extra: Record<string, unknown> = {}) {
	const stdin = new PassThrough();
	const stdout = new PassThrough();
	let out = "";
	stdout.on("data", (chunk) => {
		out += chunk.toString();
	});
	stdin.end(
		JSON.stringify({
			hook_event_name: "UserPromptSubmit",
			session_id: "s1",
			turn_id: "t1",
			transcript_path: null,
			cwd: root,
			model: "gpt-5.6",
			permission_mode: "default",
			prompt,
			...extra,
		}),
	);
	const code = await runUserPromptSubmitHookCli(stdin, stdout, new PassThrough(), root, { env: {} });
	return { code, stdout: out };
}

/** The Stop card after the plan above: it reads on from the host's hook label. */
function stopCard(note: string): string {
	return [
		`🔥 LIT · start-work · ${note}`,
		"✓ interview ── ✓ plan ── ● work 3/7",
		"○ review ── ○ done",
		"✓ Render the map",
		"▸ Show the map in …",
		"· Write the docs",
	].join("\n");
}

function stopEvent(root: string, turnId = "t1"): Record<string, unknown> {
	return {
		hook_event_name: "Stop",
		session_id: "s1",
		turn_id: turnId,
		transcript_path: null,
		cwd: root,
		model: "gpt-5.6",
		permission_mode: "default",
		stop_hook_active: false,
		last_assistant_message: "done",
	};
}

describe("readChecklist", () => {
	it("shows the last done row, the open row and the next one from the start-work plan", () => {
		const root = repo();
		writePlan(root);
		writeWork(root, "active");
		expect(readChecklist(root, "s1")).toEqual([
			{ state: "done", label: "Render the map" },
			{ state: "current", label: "Show the map in …" },
			{ state: "pending", label: "Write the docs" },
		]);
	});

	it("shows the last three rows when every task is done", () => {
		const root = repo();
		writePlan(root, PLAN.replaceAll("- [ ]", "- [x]"));
		writeWork(root, "active");
		expect(readChecklist(root, "s1").map((row) => row.state)).toEqual(["done", "done", "done"]);
	});

	it("falls back to the session goals, marking the goal in progress as current", () => {
		const root = repo();
		writeGoals(root, ["complete", "complete", "in_progress", "pending", "pending"]);
		expect(readChecklist(root, "s1")).toEqual([
			{ state: "done", label: "Goal 2" },
			{ state: "current", label: "Goal 3" },
			{ state: "pending", label: "Goal 4" },
		]);
		expect(readChecklist(repo(), "s1")).toEqual([]);
		expect(readChecklist("relative", "s1")).toEqual([]);
	});
});

describe("hook surfaces", () => {
	it("puts the card (map and checklist) under the activation banner as plain text", async () => {
		const root = repo();
		writePlan(root);
		writeWork(root, "active");
		const result = await submit(root, "$start-work boost");
		expect(result.code).toBe(0);
		const output = JSON.parse(result.stdout) as { systemMessage: string };
		expect(output.systemMessage).toBe(
			[
				activationMessage("start-work"),
				"✓ interview ── ✓ plan ── ● work 3/7",
				"○ review ── ○ done",
				"✓ Render the map",
				"▸ Show the map in …",
				"· Write the docs",
			].join("\n"),
		);
		expect(output.systemMessage).not.toContain("\u001b");
	});

	it.each([
		["an emoji on units 46 and 47", `${"Ship the parser and the reader for the book ".padEnd(46, "x")}🚀 and more`],
		[
			"a Thai title with an emoji there",
			`${"เขียนคู่มือการใช้งานให้ผู้อ่านเข้าใจง่ายและครบ".padEnd(46, "ก").slice(0, 46)}🚀 ต่อ`,
		],
	])("prints hook output Codex accepts for %s", async (_name, title) => {
		const root = repo();
		writePlan(root, PLAN.replace("4. Show the map in `codex` via /tmp/x --flag", `4. ${title}`));
		writeWork(root, "active");
		const start = await submit(root, "$start-work boost");
		const stop = await drive(runStopPlanPersistenceHookCli, stopEvent(root), root);
		for (const { stdout } of [start, stop]) {
			expect(JSON.parse(stdout)).toHaveProperty("systemMessage");
			expect(stdout).not.toMatch(/\\ud[89a-f]|[\ud800-\udfff]/iu);
		}
	});

	it("prints hook output Codex accepts when a record holds half a character", async () => {
		const root = repo();
		const dir = join(root, ".litcodex/lit-loop/s1");
		mkdirSync(dir, { recursive: true });
		const goals = [{ id: "G001", title: "Ship \ud83d the new reader", status: "pending" }];
		writeFileSync(join(dir, "goals.json"), JSON.stringify({ version: 1, goals }));
		const start = await submit(root, "lit-loop ship it");
		const stop = await drive(runStopPlanPersistenceHookCli, stopEvent(root), root);
		for (const { stdout } of [start, stop]) {
			const said = JSON.stringify(JSON.parse(stdout));
			expect(said).toContain("Ship");
			expect(said).not.toMatch(/[\ud800-\udfff]/u);
			expect(stdout).not.toMatch(/\\ud[89a-f]/iu);
		}
	});

	it("leaves the banner alone when the event has no absolute cwd", async () => {
		const root = repo();
		writePlan(root);
		writeWork(root, "active");
		const result = await submit(root, "$start-work boost", { cwd: undefined });
		expect((JSON.parse(result.stdout) as { systemMessage: string }).systemMessage).toBe(
			activationMessage("start-work"),
		);
	});

	it("ends a LIT turn with a summary card and stays quiet after an ordinary turn", async () => {
		const root = repo();
		writePlan(root, PLAN.replace("- [x] 3.", "- [ ] 3."));
		writeWork(root, "active");
		await submit(root, "$start-work boost");
		writePlan(root);
		const stop = await drive(runStopPlanPersistenceHookCli, stopEvent(root), root);
		expect(stop.code).toBe(0);
		// The checklist under it names the next task, so the note does not.
		expect(JSON.parse(stop.stdout)).toEqual({ systemMessage: stopCard("turn done · 1 task done") });
		const later = await drive(runStopPlanPersistenceHookCli, stopEvent(root, "t9"), root);
		expect(later.stdout).toBe("");
	});

	const stopped = async (root: string, over: Record<string, unknown> = {}): Promise<string> => {
		const stop = await drive(runStopPlanPersistenceHookCli, { ...stopEvent(root), ...over }, root);
		return (JSON.parse(stop.stdout) as { systemMessage: string }).systemMessage;
	};

	it("leaves out a path and checklist the turn's first card has shown, and shows them once they moved", async () => {
		const root = repo();
		writePlan(root);
		writeWork(root, "active");
		await submit(root, "$start-work boost");
		// The path is in the card above; the note alone names the next task.
		expect(await stopped(root)).toBe("🔥 LIT · start-work · turn done · next: Show the map in …");
		writePlan(root, PLAN.replace("- [ ] 4.", "- [x] 4."));
		const moved = await stopped(root);
		expect(moved).toContain("● work 4/7");
		expect(moved).not.toContain("next:");
		// Each Stop remembers what it showed, so a second one at the same place does not repeat it.
		expect(await stopped(root)).not.toContain("● work");
		await submit(root, "$start-work boost", { turn_id: "t2" });
		expect(await stopped(root, { turn_id: "t2" })).not.toContain("● work");
	});

	it("shows everything again when the turn becomes yours, the plan pauses or a stack stands over it", async () => {
		const root = repo();
		writePlan(root);
		writeWork(root, "active");
		await submit(root, "$start-work boost");
		const asked = await stopped(root, { last_assistant_message: "Which way?" });
		expect(asked).toContain("your turn · answer the question above");
		expect(asked).toContain("● work 3/7");
		expect(await stopped(root, { last_assistant_message: "Which way?" })).not.toContain("● work");
		writeWork(root, "paused");
		expect(await stopped(root)).toContain("● work paused 3/7");
		const at = new Date().toISOString();
		const frame = { family: "main", stage: "work", verdicts: {}, at };
		mkdirSync(join(root, ".litcodex/workflow-stack"), { recursive: true });
		writeFileSync(
			join(root, ".litcodex/workflow-stack/s1.json"),
			JSON.stringify({
				version: 1,
				sessionId: "s1",
				frames: [
					{ ...frame, skill: "lit-loop", role: "spine", status: "paused" },
					{ ...frame, skill: "start-work", role: "side", status: "active" },
				],
				history: [],
			}),
		);
		const stacked = await stopped(root);
		expect(stacked).toContain("● work paused 3/7");
		expect(stacked).toContain("paused: lit-loop (work)");
	});

	it("keeps the plan's checklist and next task out while a side run or research has the turn", async () => {
		const root = repo();
		writePlan(root);
		writeWork(root, "active");
		await submit(root, "$start-work boost");
		await submit(root, "lit-hijack the parser", { turn_id: "t2" });
		const side = await stopped(root, { turn_id: "t2" });
		expect(side).toContain("lit-hijack · turn done");
		expect(side).not.toContain("Show the map");
		expect(side).toContain("paused: start-work (work");
		await submit(root, "litresearch the parser", { turn_id: "t3" });
		const research = await stopped(root, { turn_id: "t3" });
		expect(research).toContain("litresearch · turn done");
		expect(research).not.toContain("Show the map");
	});

	it("wears done on a turn that ended with nothing open, and your turn on one that asked", () => {
		const brand = (root: string, options: { readonly ended?: boolean; readonly waiting?: boolean }): string =>
			(workflowCard(root, "s1", "start-work", "turn done", { color: true, ...options }) ?? "").split("\n")[0] ?? "";
		const open = repo();
		writePlan(open);
		writeWork(open, "active");
		const finished = repo();
		writePlan(finished, PLAN.replaceAll("- [ ]", "- [x]"));
		writeWork(finished, "completed");
		const [green, amber, brandStart] = ["48;2;61;220;132", "48;2;255;175;60", "48;2;125;207;255"];
		expect(brand(finished, { ended: true })).toContain(green);
		expect(brand(finished, {})).toContain(brandStart);
		expect(brand(open, { ended: true })).toContain(brandStart);
		expect(brand(open, { ended: true, waiting: true })).toContain(amber);
	});

	it.each([
		["asks", "All done. Shall I push?", "your turn · answer the question above", "turn", "ignited"],
		["asks nothing", "All done.", "turn done", "done", "complete"],
	])("says the same on the card and in the footer when a finished plan %s", async (_name, said, note, look, state) => {
		const root = repo();
		const env = { CODEX_HOME: join(root, ".home") };
		writePlan(root, PLAN.replaceAll("- [ ]", "- [x]"));
		writeWork(root, "active");
		await submit(root, "$start-work boost");
		writeWork(root, "completed");
		writeThreadPointer(env, "s1", root, Date.now());
		expect(await stopped(root, { last_assistant_message: said })).toContain(note);
		expect(readCardStatus("s1", env)).toMatchObject({ look, state });
	});

	it("tells one story on the Stop card and the footer after a finished lit-loop (9.208)", async () => {
		const root = repo();
		const env = { CODEX_HOME: join(root, ".home") };
		await submit(root, "lit fix the parser");
		writeGoals(root, ["complete", "complete"]);
		writeThreadPointer(env, "s1", root, Date.now());
		const card = await stopped(root, { last_assistant_message: "All done." });
		const footer = readCardStatus("s1", env);
		expect(footer).toMatchObject({ state: "complete" });
		const map = workflowMapText(spokenMap(footer) ?? { family: "main", cells: [], next: null });
		expect(map).toContain("✓ done");
		expect(card).toContain(map);
		expect(card).not.toContain("● work");
		expect(card).not.toContain("○ done");
		// The terminal status line and the plain card tell it too, and nothing on them says the run is going.
		const line = statuslineText(footer, { width: 400, color: false });
		const plain = cardStatusText(footer);
		expect(line).toContain(map);
		expect(plain).toContain(map);
		expect(footer.working).toBe(false);
		for (const surface of [line, plain, card]) expect(surface).not.toMatch(/running|working|ignited/iu);
		expect(line).toContain("done ✓");
	});

	it("is not your turn while start-work carries the turn on", async () => {
		const root = repo();
		const env = { CODEX_HOME: join(root, ".home") };
		writePlan(root);
		writeContinuableWork(root);
		await submit(root, "$start-work boost");
		writeThreadPointer(env, "s1", root, Date.now());
		const card = await stopped(root, { last_assistant_message: "Next I write the docs, fine?" });
		expect(card).toContain("continuing with: Show the map in …");
		expect(card).not.toContain("your turn");
		expect(readCardStatus("s1", env)).toMatchObject({ working: true, turnEndedAt: null });
		// Inside the continuation the autopilot still nudges once, so a question is not yet the user's turn.
		const nudged = await stopped(root, { last_assistant_message: "Which way?", stop_hook_active: true });
		expect(nudged).toContain("continuing with: Show the map in …");
		// Once the autopilot has spent its two blocks on this unchanged plan, the question is the user's turn.
		writeFileSync(
			join(root, ".litcodex/start-work/autopilot.json"),
			JSON.stringify({
				version: 1,
				consents: {},
				works: {
					w1: {
						session: "codex:s1",
						steps: [],
						refused: [],
						snapshot: null,
						paused: false,
						check: null,
						overflow: 0,
						budget: {
							state: "s",
							blocks: 2,
							inbox: true,
							turn: "earlier",
							last: '{"systemMessage":"inbox"}\n',
							plan: createHash("sha256")
								.update(readFileSync(join(root, ".litcodex/plans/boost.md")))
								.digest("hex"),
						},
					},
				},
			}),
		);
		const asked = await stopped(root, { last_assistant_message: "Which way?", stop_hook_active: true });
		expect(asked).toContain("your turn");
		expect(readCardStatus("s1", env).look).toBe("turn");
	});

	it("is not your turn while start-work carries on a turn that no LIT word began", async () => {
		const root = repo();
		const env = { CODEX_HOME: join(root, ".home") };
		writePlan(root);
		writeContinuableWork(root);
		await submit(root, "$start-work boost");
		writeThreadPointer(env, "s1", root, Date.now());
		await submit(root, "go on", { turn_id: "t2" });
		const event = { ...stopEvent(root), turn_id: "t2", last_assistant_message: "Next I write the docs, fine?" };
		await drive(runStopPlanPersistenceHookCli, event, root);
		expect(readCardStatus("s1", env)).toMatchObject({ working: true, turnEndedAt: null });
		expect(readRunEnds(root)).toEqual([]);
	});

	it("names the stage of a skill the same on the path and on the paused row", () => {
		for (const skill of ["deep-interview", "lit-brainstorm", "lit-crucible", "lit-plan", "litgoal", "lit-loop"]) {
			const root = repo();
			const { stack } = recordStackEvent(root, "s1", { type: "start", skill });
			const stage = stack.frames[0]?.stage;
			const current = workflowMapCells(skill, readWorkflowSignals(root, "s1"))?.cells.find(
				(item) => item.state === "current",
			);
			expect(current?.key, skill).toBe(stage);
		}
	});

	it("prints the continuing line from the real Stop hook at a start-work checkpoint", async () => {
		const root = repo();
		writePlan(root, PLAN.replace("- [x] 3.", "- [ ] 3."));
		writeContinuableWork(root);
		await submit(root, "$start-work boost");
		writePlan(root);
		const stop = await drive(runStopPlanPersistenceHookCli, stopEvent(root), root);
		expect(JSON.parse(stop.stdout)).toEqual({
			systemMessage: stopCard("3/7 tasks done\ncontinuing with: Show the map in …"),
		});
		// The autopilot drives the re-entry turn-end too, so the card still says the turn goes on.
		const last = await drive(runStopPlanPersistenceHookCli, { ...stopEvent(root), stop_hook_active: true }, root);
		expect(JSON.parse(last.stdout)).toEqual({
			systemMessage: "🔥 LIT · start-work · 3/7 tasks done\ncontinuing with: Show the map in …",
		});
	});

	it("lets a blocking lit-plan guard win over the summary line", async () => {
		const root = repo();
		await submit(root, "lit-plan the boost");
		const stop = await drive(runStopPlanPersistenceHookCli, stopEvent(root), root);
		const output = JSON.parse(stop.stdout) as Record<string, unknown>;
		expect(output["decision"]).toBe("block");
		expect(output["systemMessage"]).toBeUndefined();
	});
});
