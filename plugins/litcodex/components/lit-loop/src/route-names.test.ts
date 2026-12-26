// src/route-names.test.ts — a route word inside a name, a path or a compound word picks no route of its own.
//
// Drives runUserPromptSubmitHook and the matcher directly (no process IO).

import { describe, expect, it } from "vitest";
import { runUserPromptSubmitHook } from "./codex-hook.js";
import { matchLitTrigger } from "./trigger.js";

const ups = (prompt: string): unknown => ({ hook_event_name: "UserPromptSubmit", prompt });

// A route word counts only as a word of its own: inside a path, file name, URL or a hyphen, underscore or dot-joined
// name it never picks a route.
describe("route words inside names pick no route", () => {
	it.each([
		["lit continue /x/2026-12-19-recap-readme/RESUME.md", "lit-loop"],
		["lit continue HANDOFF.md", "lit-loop"],
		["lit fix docs/review-notes.md", "lit-loop"],
		["lit fix review.md", "lit-loop"],
		["lit fix plan.md", "lit-loop"],
		["lit fix recap.md", "lit-loop"],
		["lit fix my-recap.md", "lit-loop"],
		["lit fix C:\\x\\recap.md", "lit-loop"],
	])("%s stays on %s", (prompt, mode) => {
		const decision = runUserPromptSubmitHook(ups(prompt));
		expect(decision.kind).toBe("inject");
		if (decision.kind === "inject") expect(decision.mode).toBe(mode);
	});

	it.each([
		"recap-oc2닫아줘",
		"close the tab my-recap.md",
		"open notes/2026-12-19-recap.md",
		"see https://example.com/recap/today",
		"read my_recap_notes",
		"read foo.recap",
		"open recap.md",
		"open recap/notes.md",
	])("%s routes nothing", (prompt) => {
		expect(runUserPromptSubmitHook(ups(prompt)).kind).toBe("noop");
	});
});

// Ordinary compound words and slash-joined alternatives keep the token they had before names stopped routing (release 1.1.10).
describe("compound words keep the route they had", () => {
	it.each([
		["lit code-review this PR", "lit"],
		["lit self-review my diff", "lit"],
		["lit re-plan this", "lit"],
		["lit 코드-리뷰 해줘", "lit"],
		["lit plan/review this", "lit-plan"],
		["lit review/plan this", "review-work"],
		["lit research/plan this", "litresearch"],
		["lit review/fix this", "review-work"],
		["lit review/tidy this", "review-work"],
		["lit plan/design this", "lit-plan"],
		["lit review/a/b this", "review-work"],
		["lit 리뷰/수정해줘", "lit"],
		["lit 계획/리뷰 해줘", "lit"],
		["lit docs/review", "lit"],
		["lit fix src/plan/index.ts", "lit"],
		["lit plan-b.md", "lit"],
		["lit my_review_notes", "lit"],
		["lit https://x.y/review", "lit"],
		["lit recap-oc2", "lit"],
		["lit review-and-fix this", "lit"],
		["lit plan-only, no code", "lit"],
		["lit q3-plan for the launch", "lit"],
		["lit post-merge-review this", "lit"],
		["post-merge-review-work this", "review-work"],
		["lit review.고쳐줘", "review-work"],
		["lit plan.고쳐줘", "lit-plan"],
		["lit... fix this", "lit"],
		["lit.고쳐줘", "lit"],
		["lit review(src/a.ts)", "review-work"],
		["lit review:src/a.ts", "review-work"],
		["$lit review/tidy this", "review-work"],
		["/lit review/tidy this", null],
		["lit: review/tidy this", "lit"],
		["lit, review/tidy this", "lit"],
		["lit src/a.ts리뷰해줘", "lit"],
		["lit API/DB계획 세워줘", "lit"],
		["lit 리캡.md 고쳐줘", "lit"],
		["lit recap은 빼고 고쳐줘", "lit"],
		["lit recap해줘", "lit"],
	])("%s routes to %s", (prompt, token) => {
		expect(matchLitTrigger(prompt)?.token ?? null).toBe(token);
	});

	it.each([
		"lit review.md",
		"lit plan/",
		"lit research/notes.md",
		"lit review/",
		"lit review/notes.md",
		"lit plan/x.md",
		"lit plan//x",
		"lit review/a\\b",
		"lit plan/https://x",
	])("%s names a file or folder, so it stays plain lit", (prompt) => {
		expect(matchLitTrigger(prompt)?.token).toBe("lit");
	});
});
