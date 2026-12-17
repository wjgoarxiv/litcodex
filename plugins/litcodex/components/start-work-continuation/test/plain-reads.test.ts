// B-GUARD-FULL: docker listing commands, ps piped to grep, and find with time-comparison predicates
// pass the guard without taking a slot in the parked list.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import { startRun as baseStart, cleanupProjects, PLAN, type Project, project } from "./autopilot-fixture.js";

afterEach(cleanupProjects);

const TWO_ROWS = "## Todos\n- [ ] 1. First\n- [ ] 2. Second\n\n## Done when\ncheck: `node check.mjs`\n";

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

function passes(p: Project, command: string): void {
	expect(bash(p, command), command).toBe("");
}

function parks(p: Project, command: string): void {
	const out = JSON.parse(bash(p, command)) as { hookSpecificOutput: { permissionDecision: string } };
	expect(out.hookSpecificOutput.permissionDecision, command).toBe("deny");
}

describe("plain looking commands pass the guard without taking a parked slot", () => {
	it("docker ps and docker images, with their listing flags", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		passes(p, "docker ps");
		passes(p, "docker ps -a");
		passes(p, 'docker ps --format "{{.Names}} {{.Status}}"');
		passes(p, "docker ps -a --filter name=bench --no-trunc");
		passes(p, "docker images -q");
	});

	it("every other docker verb, or an operand, parks", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		parks(p, "docker run alpine");
		parks(p, "docker rm bench");
		parks(p, "docker exec bench sh");
		parks(p, "docker logs bench");
		parks(p, "docker inspect bench");
		parks(p, "docker ps bench");
	});

	it("ps piped to grep passes", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		passes(p, 'ps aux | grep -c "harbor"');
	});

	it("find with -newermt and -newerXY passes; $(…) in the value or -delete action parks", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		passes(p, "find . -newermt 2026-12-13 -type f");
		passes(p, "find . -newermm ./ref.txt");
		parks(p, 'find . -newermt "$(date)"');
		parks(p, "find . -newermm -delete");
	});
});
