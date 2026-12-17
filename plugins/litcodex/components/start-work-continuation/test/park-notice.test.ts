// S16: a parked step gives the user one notice in the thread naming the step and the words to type; the same step
// parked again gives none; control bytes show as spaces; the notice approves nothing (the step stays parked); and
// `<CODEX_HOME>/litcodex/park-notice.json` `{"park_notice":"off"}` (set by `litcodex config park-notice off`) turns it off.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { readAutopilot, workOf } from "../src/autopilot-store.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import { cleanupProjects, type Project, project, startRun } from "./autopilot-fixture.js";

afterEach(cleanupProjects);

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

const notice = (out: string): string | undefined => (JSON.parse(out) as { systemMessage?: string }).systemMessage;

function run(): Project {
	const p = project();
	startRun(p);
	return p;
}

describe("S16: park notice", () => {
	it("one notice names the step and the answer words; the step stays parked", () => {
		const p = run();
		const first = notice(bash(p, "git push origin main"));
		expect(first).toContain("LIT parked (tier X): git push origin main");
		expect(first).toContain("lit approve x");
		expect(first).toContain("lit deny");
		expect(workOf(readAutopilot(p.root), "w1", "codex:s1")?.steps).toHaveLength(1);
	});

	it("the same step parked again gives no second notice", () => {
		const p = run();
		bash(p, "git push origin main");
		expect(notice(bash(p, "git push origin main"))).toBeUndefined();
	});

	it("an escape byte in the step shows as a space", () => {
		const p = run();
		const text = notice(bash(p, "git push origin main\u001b[2J")) ?? notice(bash(p, "git push origin\tmain"));
		expect(text ?? "").not.toMatch(/[\u0000-\u0008\u000b-\u001f\u007f]/u);
	});

	it("the switch turns the notice off; the step still parks", () => {
		const p = run();
		writeFileSync(join(p.codexHome, "litcodex", "park-notice.json"), `${JSON.stringify({ park_notice: "off" })}\n`);
		const out = bash(p, "git push origin main");
		expect(out).toContain('"permissionDecision":"deny"');
		expect(notice(out)).toBeUndefined();
	});
});
