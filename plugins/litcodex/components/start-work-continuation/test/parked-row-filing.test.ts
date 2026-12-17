// Plan 2D D-B: a parked step is filed under the first open row, but the model may have been serving a later one. The
// park reply numbers the step and asks for `BLOCKED: step #<id>: <reason>` under the row it served; every reader
// (skip-row, the replay's released rows) resolves the row through that line and falls back to the stored row.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { stepRow } from "../src/autopilot.js";
import { readAutopilot, workOf } from "../src/autopilot-store.js";
import { runStopHook, runUserPromptSubmitHook } from "../src/codex-hook.js";
import { readPlanFacts } from "../src/plan-rows.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import {
	startRun as baseStart,
	cleanupProjects,
	contextOf,
	PLAN,
	type Project,
	project,
	promptInput,
} from "./autopilot-fixture.js";

afterEach(cleanupProjects);

const ROWS = (second = "") =>
	`## Todos\n- [ ] 1. Commit, do not push\n- [ ] 2. Publish the work\n${second}\n## Done when\ncheck: \`node check.mjs\`\n`;

function planFile(p: Project): string {
	return join(p.root, ".litcodex", "plans", "plan.md");
}

function startRun(p: Project): void {
	const wanted = readFileSync(planFile(p), "utf8");
	writeFileSync(planFile(p), PLAN, "utf8");
	baseStart(p);
	writeFileSync(planFile(p), wanted, "utf8");
}

function bash(p: Project, command: string): string {
	return runPreToolUseHook(
		{
			hook_event_name: "PreToolUse",
			session_id: "s1",
			turn_id: "t",
			cwd: p.real,
			tool_name: "Bash",
			tool_input: { command },
		},
		p.options,
	);
}

function reasonOf(out: string): string {
	return (JSON.parse(out) as { hookSpecificOutput: { permissionDecisionReason: string } }).hookSpecificOutput
		.permissionDecisionReason;
}

function steps(p: Project) {
	return workOf(readAutopilot(p.root), "w1", "codex:s1").steps;
}

function answer(p: Project, prompt: string): string {
	return contextOf(runUserPromptSubmitHook(promptInput(p.root, prompt, "s1", "u1"), p.options));
}

describe("D-B a parked step is filed under the row it served", () => {
	it("the park reply numbers the step and asks for BLOCKED: step #id under the row it served", () => {
		const p = project(ROWS());
		startRun(p);
		const reason = reasonOf(bash(p, "git push origin main"));
		const id = steps(p)[0]?.id ?? "";
		expect(id).toMatch(/^p-[0-9a-f]{12}$/u);
		expect(reason).toContain(
			`It is step #${id}: if it belongs to another row, write \`BLOCKED: step #${id}: <reason>\` under that row.`,
		);
	});

	it("a push parked while row 1 is still open is filed under row 1 and skip-row 2 drops it once row 2 names it", () => {
		const p = project(ROWS());
		startRun(p);
		bash(p, "git push origin main");
		expect(steps(p).map((step) => step.row)).toEqual(["1"]);
		const id = steps(p)[0]?.id ?? "";
		writeFileSync(planFile(p), ROWS(`  BLOCKED: step #${id}: the push needs the user\n`), "utf8");
		expect(answer(p, "lit skip-row 2")).toContain("Rows 2 are ticked as skipped");
		expect(steps(p)).toHaveLength(0);
	});

	it("skip-row 1 keeps a step that a later row names", () => {
		const p = project(ROWS());
		startRun(p);
		bash(p, "git push origin main");
		const id = steps(p)[0]?.id ?? "";
		writeFileSync(
			planFile(p),
			`## Todos\n- [ ] 1. Commit, do not push\n  BLOCKED: waits on a key\n- [ ] 2. Publish the work\n  BLOCKED: step #${id}: the push needs the user\n`,
			"utf8",
		);
		answer(p, "lit skip-row 1");
		expect(steps(p).map((step) => step.command)).toEqual(["git push origin main"]);
	});

	it("stepRow lets the named row win and falls back to the stored row", () => {
		const facts = readPlanFacts(ROWS("  BLOCKED: step #p-aaaaaaaaaaaa: needs the user\n"));
		const step = { id: "p-aaaaaaaaaaaa", row: "1" };
		expect(stepRow(step, facts)).toBe("2");
		expect(stepRow({ id: "p-bbbbbbbbbbbb", row: "1" }, facts)).toBe("1");
		expect(stepRow({ id: "p-bbbbbbbbbbbb", row: null }, facts)).toBeNull();
		expect(stepRow(step, readPlanFacts(ROWS()))).toBe("1");
	});

	it("stepRow reads every BLOCKED line of a row, not only the first", () => {
		const plain = readPlanFacts(ROWS("  BLOCKED: needs the user\n  BLOCKED: step #p-aaaaaaaaaaaa: the push\n"));
		expect(stepRow({ id: "p-aaaaaaaaaaaa", row: "1" }, plain)).toBe("2");
		const two = readPlanFacts(
			ROWS("  BLOCKED: step #p-aaaaaaaaaaaa: the push\n  BLOCKED: step #p-bbbbbbbbbbbb: the tag\n"),
		);
		expect(stepRow({ id: "p-aaaaaaaaaaaa", row: "1" }, two)).toBe("2");
		expect(stepRow({ id: "p-bbbbbbbbbbbb", row: "1" }, two)).toBe("2");
		expect(two.rows[1]?.blocked).toBe("step #p-aaaaaaaaaaaa: the push");
	});

	it("stepRow ignores a ticked row that names the step", () => {
		const text = `## Todos\n- [ ] 1. Commit, do not push\n- [x] 2. Publish the work\n  BLOCKED: step #p-aaaaaaaaaaaa: the push\n`;
		expect(stepRow({ id: "p-aaaaaaaaaaaa", row: "1" }, readPlanFacts(text))).toBe("1");
	});

	it("lit skip-row 2 drops two steps that row 2 names on two lines, behind a plain BLOCKED line", () => {
		const p = project(ROWS());
		startRun(p);
		bash(p, "git push origin main");
		bash(p, "git push origin other");
		const [first, second] = steps(p).map((step) => step.id);
		writeFileSync(
			planFile(p),
			ROWS(
				`  BLOCKED: needs the user\n  BLOCKED: step #${first}: push main\n  BLOCKED: step #${second}: push other\n`,
			),
			"utf8",
		);
		answer(p, "lit skip-row 2");
		expect(steps(p)).toHaveLength(0);
	});
});

describe("D-B the approve reply names the row that named the step", () => {
	it.skipIf(process.platform === "win32")("lit approve x closes with the named row, not the stored one", () => {
		const p = project(ROWS());
		startRun(p);
		const gone = join(p.real, "..", "zz-parked-row-gone");
		mkdirSync(gone, { recursive: true });
		bash(p, `rm -rf ${gone}`);
		expect(steps(p).map((step) => step.row)).toEqual(["1"]);
		const id = steps(p)[0]?.id ?? "";
		writeFileSync(planFile(p), ROWS(`  BLOCKED: step #${id}: the removal needs the user\n`), "utf8");
		for (let turn = 1; turn <= 4; turn += 1) {
			const out = runStopHook({
				hook_event_name: "Stop",
				session_id: "s1",
				turn_id: `inbox-${turn}`,
				transcript_path: null,
				cwd: p.root,
				model: "gpt",
				permission_mode: "default",
				stop_hook_active: false,
			});
			if (out.includes('"systemMessage"')) break;
		}
		const reply = contextOf(runUserPromptSubmitHook(promptInput(p.root, "lit approve x", "s1", "u2"), p.options));
		expect(existsSync(gone)).toBe(false);
		expect(reply).toContain("Row 2 waited on this step");
		expect(reply).not.toContain("Row 1 waited");
	});
});

// 1.1.2 hotfix: a `BLOCKED:` or `IMPOSSIBLE:` note under a row also counts when it follows a finished sentence on
// the same line ("Committed 4e2775b. BLOCKED: …"); a mention inside a sentence, in backticks or after "e.g." does not.
const NOTE_ROW = (note: string): string => `## Todos\n- [ ] 1. First\n${note}\n- [ ] 2. Second\n`;

describe("hotfix: a BLOCKED or IMPOSSIBLE marker after a finished sentence", () => {
	it("marks the row when the note starts the line or follows a finished sentence", () => {
		expect(readPlanFacts(NOTE_ROW("  Committed 4e2775b. BLOCKED: x")).rows[0]?.blocked).toBe("x");
		expect(readPlanFacts(NOTE_ROW("  - BLOCKED: x")).rows[0]?.blocked).toBe("x");
		expect(readPlanFacts(NOTE_ROW("  * BLOCKED: x")).rows[0]?.blocked).toBe("x");
		expect(readPlanFacts(NOTE_ROW("  Tried twice; BLOCKED: x")).rows[0]?.blocked).toBe("x");
		expect(readPlanFacts(NOTE_ROW("  Done (see log.) BLOCKED: x")).rows[0]?.blocked).toBe("x");
		expect(readPlanFacts(NOTE_ROW("  No key! IMPOSSIBLE: y")).rows[0]?.impossible).toBe("y");
		expect(readPlanFacts(NOTE_ROW("  Committed 4e2775b. BLOCKED: run `git push` later")).rows[0]?.blocked).toBe(
			"run `git push` later",
		);
		expect(
			readPlanFacts(NOTE_ROW("  Committed. BLOCKED: step #p-aaaaaaaaaaaa: the push")).rows[0]?.blockedNotes,
		).toEqual(["step #p-aaaaaaaaaaaa: the push"]);
	});

	it("does not mark the row for a mention inside a sentence, in backticks, or after an abbreviation", () => {
		for (const note of [
			"  If it fails, write BLOCKED: x",
			"  Failure branch: BLOCKED: x",
			"  Write `BLOCKED: x` when it fails.",
			"  Done. `BLOCKED: x`",
			"  Use a marker, e.g. BLOCKED: x",
			"  Use a marker, i.e. BLOCKED: x",
			"  Markers, etc. BLOCKED: x",
			"  Compare cf. BLOCKED: x",
			"  This vs. BLOCKED: x",
			"  (notes) IMPOSSIBLE: x",
		]) {
			const row = readPlanFacts(NOTE_ROW(note)).rows[0];
			expect(row?.blocked ?? null, note).toBeNull();
			expect(row?.impossible ?? null, note).toBeNull();
		}
	});
});
