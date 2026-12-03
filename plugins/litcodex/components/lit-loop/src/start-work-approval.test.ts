import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runUserPromptSubmitHook } from "./codex-hook.js";
import { resolveSkillPath } from "./modes.js";

const ups = (prompt: string): unknown => ({ hook_event_name: "UserPromptSubmit", prompt });

function contextOf(prompt: string): string {
	const decision = runUserPromptSubmitHook(ups(prompt));
	expect(decision.kind, prompt).toBe("inject");
	if (decision.kind !== "inject") return "";
	const parsed = JSON.parse(decision.stdout) as { hookSpecificOutput: { additionalContext: string } };
	return parsed.hookSpecificOutput.additionalContext;
}

describe("a typed start-work is the user's approval of the plan it names", () => {
	it("says so first, names the plan and tells the model to start its first open row without asking again", () => {
		const context = contextOf("start-work .litcodex/plans/x.md");
		expect(context).toContain("Typing the start-work command for a plan is the user's approval of that plan");
		expect(context).toContain("Start its first open row now");
		expect(context).toContain("do not ask for approval again");
		expect(context).toContain("Plan named by the typed command: .litcodex/plans/x.md");
	});

	it("carries the same sentence for a bare start-work, without naming a plan it did not get", () => {
		const context = contextOf("start-work");
		expect(context).toContain("Typing the start-work command for a plan is the user's approval of that plan");
		expect(context).not.toContain("Plan named by the typed command");
	});

	it("keeps BLOCKED for the case where no plan is named by the command or published under .litcodex/plans/", () => {
		const context = contextOf("start-work");
		expect(context).toContain("BLOCKED");
		expect(context).toContain("only when no plan is named by the command, or published under `.litcodex/plans/`");
		expect(context).not.toContain("or visible");
	});

	it("a bare `lit` over a session that held start-work gets no plan line and no approval sentence", () => {
		const carried = runUserPromptSubmitHook(ups("lit"), () => ({ active: "start-work", resume: null, frame: null }));
		expect(carried.kind).toBe("inject");
		const text = carried.kind === "inject" ? carried.stdout : "";
		expect(text).not.toContain("Plan named by the typed command");
		expect(text).not.toContain("approval of that plan");
	});

	it("keeps a plan name from breaking out of its line", () => {
		const context = contextOf("start-work a`b.md");
		expect(context).toContain("Plan named by the typed command: a'b.md");
	});

	it("is also in the skill body that the route points the model at", () => {
		const skill = readFileSync(resolveSkillPath("start-work"), "utf8");
		expect(skill).toContain("Typing the start-work command for a plan is the user's approval of that plan");
		expect(skill).toMatch(
			/BLOCKED[^\n]*only when no plan is named by the command, or published under `\.litcodex\/plans\/`/u,
		);
	});
});
