// The Stop continuation can suggest lit-crucible's mid-run check. It does so a single time for each row, on the
// second nudge of a row that stays put, and never on a first nudge or while rows keep getting ticked.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { readAutopilot, workOf } from "../src/autopilot-store.js";
import { runStopHook } from "../src/codex-hook.js";
import { cleanupProjects, type Project, project, startRun } from "./autopilot-fixture.js";

afterEach(cleanupProjects);

const THREE = "## Todos\n- [ ] 1. First\n- [ ] 2. Second\n- [ ] 3. Third\n";
const ONE_DONE = "## Todos\n- [x] 1. First\n- [ ] 2. Second\n- [ ] 3. Third\n";
const TWO_DONE = "## Todos\n- [x] 1. First\n- [x] 2. Second\n- [ ] 3. Third\n";

const stop = (p: Project, turn: string) => ({
	hook_event_name: "Stop",
	session_id: "s1",
	turn_id: turn,
	transcript_path: null,
	cwd: p.root,
	model: "gpt",
	permission_mode: "default",
	stop_hook_active: false,
});

const plan = (p: Project, text: string): void =>
	writeFileSync(join(p.root, ".litcodex", "plans", "plan.md"), text, "utf8");
const reason = (out: string): string => (out === "" ? "" : ((JSON.parse(out) as { reason?: string }).reason ?? ""));
const OFFER = /lit-crucible[^\n]*mid-run check/u;
const REWORDED = "## Todos\n- [ ] 1. First, done another way\n- [ ] 2. Second\n- [ ] 3. Third\n";

function started(text = THREE): Project {
	// The store starts a run only on a plan with Todos and a final wave; the test's own plan replaces it afterwards.
	const p = project();
	startRun(p);
	plan(p, text);
	return p;
}

describe("the stuck-row offer", () => {
	it("is absent from a new run's first nudge and present in the second nudge of an unchanged row", () => {
		const p = started();
		const first = reason(runStopHook(stop(p, "t1")));
		expect(first).not.toMatch(OFFER);
		const second = reason(runStopHook(stop(p, "t2")));
		expect(second).toContain("No row changed since the last stop");
		expect(second).toMatch(OFFER);
		expect(second).toContain("references/premortem.md");
	});

	it("is made once per row, even when the row comes up stuck again", () => {
		const p = started();
		runStopHook(stop(p, "t1"));
		expect(reason(runStopHook(stop(p, "t2")))).toMatch(OFFER);
		expect(workOf(readAutopilot(p.root), "w1", "codex:s1").crucible_offered).toEqual(["1"]);
		// The row is ticked and then unticked: the state is new, the row is the same.
		plan(p, ONE_DONE);
		runStopHook(stop(p, "t3"));
		plan(p, THREE);
		expect(reason(runStopHook(stop(p, "t4")))).not.toMatch(OFFER);
		expect(reason(runStopHook(stop(p, "t5")))).not.toMatch(OFFER);
	});

	it("is tied to the row number, so a reworded row gets no second offer", () => {
		const p = started();
		runStopHook(stop(p, "t1"));
		expect(reason(runStopHook(stop(p, "t2")))).toMatch(OFFER);
		plan(p, ONE_DONE);
		runStopHook(stop(p, "t3"));
		plan(p, REWORDED);
		for (const turn of ["t4", "t5", "t6"]) expect(reason(runStopHook(stop(p, turn)))).not.toMatch(OFFER);
		expect(workOf(readAutopilot(p.root), "w1", "codex:s1").crucible_offered).toEqual(["1"]);
	});

	it("remembers every row it offered, not only the last", () => {
		const p = started();
		runStopHook(stop(p, "t1"));
		expect(reason(runStopHook(stop(p, "t2")))).toMatch(OFFER);
		plan(p, ONE_DONE);
		runStopHook(stop(p, "t3"));
		expect(reason(runStopHook(stop(p, "t4")))).toMatch(OFFER);
		expect(workOf(readAutopilot(p.root), "w1", "codex:s1").crucible_offered).toEqual(["1", "2"]);
		plan(p, THREE);
		runStopHook(stop(p, "t5"));
		expect(reason(runStopHook(stop(p, "t6")))).not.toMatch(OFFER);
		expect(workOf(readAutopilot(p.root), "w1", "codex:s1").crucible_offered).toEqual(["1", "2"]);
	});

	it("names the skill to load, the way Codex loads it, and carries no command line", () => {
		const p = started();
		runStopHook(stop(p, "t1"));
		const text = reason(runStopHook(stop(p, "t2")));
		expect(text).toContain("$litcodex:lit-crucible");
		expect(text).not.toMatch(/\blit crucible\b|\brun the lit-crucible\b/u);
	});

	it("stays silent while rows are being ticked, and comes once for the next row that sticks", () => {
		const p = started();
		runStopHook(stop(p, "t1"));
		plan(p, ONE_DONE);
		expect(reason(runStopHook(stop(p, "t2")))).not.toMatch(OFFER);
		plan(p, TWO_DONE);
		expect(reason(runStopHook(stop(p, "t3")))).not.toMatch(OFFER);
		const stuck = reason(runStopHook(stop(p, "t4")));
		expect(stuck).toContain("No row changed since the last stop");
		expect(stuck).toMatch(OFFER);
		expect(workOf(readAutopilot(p.root), "w1", "codex:s1").crucible_offered).toEqual(["3"]);
	});

	it("asks nothing of the model beyond the check: it ends, ticks and changes nothing by itself", () => {
		const p = started();
		runStopHook(stop(p, "t1"));
		const text = reason(runStopHook(stop(p, "t2")));
		expect(text).toMatch(/CONTINUE, FIX or STOP/u);
		expect(text).not.toMatch(/end the run|tick the row/iu);
	});
});
