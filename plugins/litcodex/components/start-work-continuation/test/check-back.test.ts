// S17 (host limit: no Codex hook can send a prompt, so nothing schedules `lit check-back`). Weaker form: the user types
// `lit check-back` and the hook answers it from saved state with no model turn (`decision: "block"`), so the turn can
// neither write nor run anything. The same state gives the same words, and repeated words say only that nothing changed.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { runUserPromptSubmitHook } from "../src/codex-hook.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import { cleanupProjects, type Project, project, promptInput, startRun } from "./autopilot-fixture.js";

afterEach(cleanupProjects);

const checkBack = (p: Project, turn: string) =>
	JSON.parse(runUserPromptSubmitHook(promptInput(p.root, "lit check-back", "s1", turn), p.options)) as {
		decision?: string;
		reason?: string;
		hookSpecificOutput?: unknown;
	};

describe("S17: lit check-back (typed)", () => {
	it("answers from saved state with no model turn: rows, parked steps", () => {
		const p = project();
		startRun(p);
		runPreToolUseHook(
			{
				hook_event_name: "PreToolUse",
				session_id: "s1",
				turn_id: "t",
				cwd: p.real,
				tool_name: "Bash",
				tool_input: { command: "git push origin main" },
			},
			p.options,
		);
		const out = checkBack(p, "u1");
		expect(out.decision).toBe("block");
		expect(out.hookSpecificOutput).toBeUndefined();
		expect(out.reason).toContain("0 of 3 rows done");
		expect(out.reason).toContain("1 step parked");
		expect(out.reason).not.toMatch(/\d{1,2}:\d{2}|\d{4}-\d{2}-\d{2}/u);
	});

	it("unchanged state says only that nothing changed; a ticked row gives a new report", () => {
		const p = project();
		startRun(p);
		checkBack(p, "u1");
		expect(checkBack(p, "u2").reason).toBe("LIT check-back: nothing changed since the last report.");
		writeFileSync(
			join(p.root, ".litcodex", "plans", "plan.md"),
			"## Todos\n- [x] 1. First task\n- [ ] 2. Second task\n\n## Final verification wave\n- [ ] F1. Verify\n",
		);
		expect(checkBack(p, "u3").reason).toContain("1 of 3 rows done");
	});

	it("with no run it says so, still with no model turn", () => {
		const p = project();
		const out = checkBack(p, "u1");
		expect(out.decision).toBe("block");
		expect(out.reason).toContain("no start-work run");
	});
});
