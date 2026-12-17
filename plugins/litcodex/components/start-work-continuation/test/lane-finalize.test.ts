// S13: a helper lane that lost its stop event can be closed by the session that owns the run
// (`lane-finalize --cwd <path> --session-id <id> --lane <lane>`), after which the run can complete. The inbox names
// that command for a lane silent 30+ minutes. Another session never closes a lane of a run it does not own.

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { finalizeLane, inboxText, loadRun } from "../src/autopilot.js";
import { readAutopilot } from "../src/autopilot-store.js";
import { runStopHook } from "../src/codex-hook.js";
import { cleanupProjects, type Project, project, startRun } from "./autopilot-fixture.js";

afterEach(cleanupProjects);

const TICKED = "## Todos\n- [x] 1. First\n- [x] 2. Second\n\n## Done when\ncheck: `node check.mjs`\n";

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

function withLane(p: Project, plan: string): string {
	writeFileSync(join(p.root, "check.mjs"), "process.exit(0);\n", "utf8");
	startRun(p);
	writeFileSync(join(p.root, ".litcodex", "plans", "plan.md"), plan, "utf8");
	const lanes = join(p.root, ".litcodex", "lane-state", "s1");
	mkdirSync(lanes, { recursive: true });
	const file = join(lanes, "lane-a1.json");
	writeFileSync(file, JSON.stringify({ started: true, at: Date.now() - 40 * 60 * 1000, name: "lane-a" }));
	return file;
}

describe("S13: lane-finalize", () => {
	it("the inbox names the close command for a lane silent 30+ minutes", () => {
		const p = project();
		withLane(p, "## Todos\n- [ ] 1. First\n");
		const run = loadRun(p.root, "s1");
		if (run === null) throw new Error("no run");
		const text = inboxText(run, readAutopilot(p.root), ["lane-a"]);
		expect(text).toContain("lane-finalize --cwd");
		expect(text).toContain("--lane lane-a");
	});

	it("the owner closes the lane, and the run can complete", () => {
		const p = project();
		const file = withLane(p, TICKED);
		writeFileSync(file, JSON.stringify({ started: true, at: Date.now(), name: "lane-a" }));
		expect(runStopHook(stop(p, "t1"))).toContain("its lanes are still running (lane-a)");
		expect(finalizeLane(p.root, "s1", "lane-a")).toMatchObject({ ok: true });
		expect(existsSync(file)).toBe(false);
		expect(runStopHook(stop(p, "t2"))).not.toContain("still running");
	});

	it("another session is refused and the lane stays", () => {
		const p = project();
		const file = withLane(p, TICKED);
		expect(finalizeLane(p.root, "s2", "lane-a")).toMatchObject({ ok: false });
		expect(existsSync(file)).toBe(true);
	});

	it("a lane name that is not a lane of the run is refused", () => {
		const p = project();
		withLane(p, TICKED);
		expect(finalizeLane(p.root, "s1", "../../plans")).toMatchObject({ ok: false });
		expect(finalizeLane(p.root, "s1", "nope")).toMatchObject({ ok: false });
	});
});
