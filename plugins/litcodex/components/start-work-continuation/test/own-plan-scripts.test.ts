// Backlog 9.184: the plugin's own plan routes that write only under the project run inside a run, in both modes:
// `publish-plan` (create-only, `.litcodex/plans/<slug>.md` of the run's own project) and `plan check`. A `--cwd`
// outside the project, or another lifecycle route (`transition`, `init`), still does not run unasked.

import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { autonomyPath } from "../src/autonomy.js";
import { loadRun } from "../src/autopilot.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import { beginZeroTouch } from "../src/zero-touch.js";
import { startRun as baseStart, cleanupProjects, PLAN, type Project, project } from "./autopilot-fixture.js";

afterEach(cleanupProjects);

const CLI = resolve(fileURLToPath(new URL("../dist/cli.js", import.meta.url))).replaceAll("\\", "/");

function run(mode: "zero-touch" | "ask"): Project {
	const p = project(PLAN);
	writeFileSync(autonomyPath(p.codexHome), `${JSON.stringify({ autonomy: mode })}\n`);
	baseStart(p);
	writeFileSync(join(p.real, "draft.md"), "## Todos\n- [ ] 1. One\n", "utf8");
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

describe("9.184: the plugin's own plan routes inside a run", () => {
	for (const mode of ["zero-touch", "ask"] as const) {
		it(`${mode}: publish-plan into the run's own project runs`, () => {
			const p = run(mode);
			expect(bash(p, `node ${CLI} publish-plan --cwd . --slug next-plan < draft.md`)).toBe("");
		});
	}

	it("ask: publish-plan for another folder, or a lifecycle route, still parks", () => {
		const p = run("ask");
		expect(bash(p, `node ${CLI} publish-plan --cwd /etc --slug x < draft.md`)).toContain(
			'"permissionDecision":"deny"',
		);
		expect(bash(p, `node ${CLI} transition --cwd .`)).toContain('"permissionDecision":"deny"');
	});
});
