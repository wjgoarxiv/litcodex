// Backlog 9.182 (a) and 9.185: `pmset -g` only reads power settings and `caffeinate -t N` only keeps the machine
// awake for N seconds, so both run inside a run in either mode. A `pmset` that changes a setting still parks.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { autonomyPath } from "../src/autonomy.js";
import { loadRun } from "../src/autopilot.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import { beginZeroTouch } from "../src/zero-touch.js";
import { startRun as baseStart, cleanupProjects, PLAN, type Project, project } from "./autopilot-fixture.js";

afterEach(cleanupProjects);

function run(mode: "zero-touch" | "ask"): Project {
	const p = project(PLAN);
	writeFileSync(autonomyPath(p.codexHome), `${JSON.stringify({ autonomy: mode })}\n`);
	baseStart(p);
	writeFileSync(join(p.root, ".litcodex", "plans", "plan.md"), "## Todos\n- [ ] 1. First\n", "utf8");
	if (mode === "zero-touch") {
		const view = loadRun(p.root, "s1");
		if (view === null) throw new Error("no run");
		beginZeroTouch(view, { env: p.env });
	}
	return p;
}

const bash = (p: Project, command: string): string =>
	runPreToolUseHook(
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

describe("9.182 (a): keep-awake and power reads", () => {
	for (const mode of ["zero-touch", "ask"] as const) {
		for (const command of ["pmset -g", "pmset -g batt", "caffeinate -t 600", "caffeinate -i -t 60"]) {
			it(`${mode}: \`${command}\` runs`, () => {
				expect(bash(run(mode), command)).toBe("");
			});
		}
	}

	it("ask: a pmset that changes a setting still parks", () => {
		expect(bash(run("ask"), "pmset -a sleep 0")).toContain('"permissionDecision":"deny"');
	});
});
