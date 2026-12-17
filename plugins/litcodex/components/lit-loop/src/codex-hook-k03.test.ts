import { describe, expect, it } from "vitest";
import { type HookDecision, runUserPromptSubmitHook } from "./codex-hook.js";

const ups = (prompt: string): unknown => ({ hook_event_name: "UserPromptSubmit", prompt });

function contextOf(decision: HookDecision): string {
	if (decision.kind !== "inject") return "";
	return (JSON.parse(decision.stdout) as { hookSpecificOutput: { additionalContext: string } }).hookSpecificOutput
		.additionalContext;
}

// Picker families (autoconference, autoresearch, wikify): the picker's $litcodex: form opens the
// skill. Bare, lit-prefixed and nested-mode words stay inert by the next-version corpus contract.
describe("K03: picker families open by their $litcodex: name", () => {
	it.each([
		"$litcodex:autoconference survey the field",
		"$litcodex:autoresearch tune the parser",
		"$litcodex:wikify remember this finding",
	])("routes %s to its skill", (prompt) => {
		const skill = prompt.split(/[\s:]/u).find((part) => ["autoconference", "autoresearch", "wikify"].includes(part));
		const decision = runUserPromptSubmitHook(ups(prompt));
		expect(decision.kind === "inject" && decision.mode).toBe(skill);
		const context = contextOf(decision);
		expect(context.replace(/\\/gu, "/")).toMatch(new RegExp(`/skills/${skill}/SKILL\\.md$`, "mu"));
	});

	it("leaves bare, slash and later mentions alone", () => {
		for (const prompt of [
			"autoconference survey the field",
			"autoresearch optimize this",
			"wikify ingest raw notes",
			"/autoresearch:debug",
			"/wikify:init",
			"should I run wikify later?",
		]) {
			expect(runUserPromptSubmitHook(ups(prompt)), prompt).toEqual({ kind: "noop" });
		}
	});

	it("keeps the existing lit wikify route (the bare-lit loop)", () => {
		const decision = runUserPromptSubmitHook(ups("lit wikify remember this finding"));
		expect(decision.kind === "inject" && decision.mode).toBe("lit-loop");
	});
});
