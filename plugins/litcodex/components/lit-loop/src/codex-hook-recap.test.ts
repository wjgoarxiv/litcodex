// src/codex-hook-recap.test.ts — the recap words after lit-recap moved into lit-adhd (S5).
//
// Drives runUserPromptSubmitHook directly (no process IO): every old recap word routes to lit-adhd and names
// the recap view with the one-line moved note; `lit adhd recap [session]` names the view without the note;
// the bare brief names the verdict card, `detail` the board. Near-miss prose stays a noop.

import { describe, expect, it } from "vitest";
import { type HookDecision, runUserPromptSubmitHook } from "./codex-hook.js";
import { matchLitTrigger } from "./trigger.js";

const ups = (prompt: string): unknown => ({ hook_event_name: "UserPromptSubmit", prompt });

const parseInject = (decision: HookDecision): string => {
	expect(decision.kind).toBe("inject");
	if (decision.kind !== "inject") throw new Error("not inject");
	expect(decision.mode).toBe("lit-adhd");
	return (JSON.parse(decision.stdout) as { hookSpecificOutput: { additionalContext: string } }).hookSpecificOutput
		.additionalContext;
};

describe("recap words open the lit-adhd recap view", () => {
	it.each(["recap", "lit-recap", "litrecap", "리캡", "lit recap this session", "recap --brief"])(
		"%s routes to lit-adhd with the moved note",
		(prompt) => {
			const ctx = parseInject(runUserPromptSubmitHook(ups(prompt)));
			expect(ctx).toContain(
				"lit-adhd view: recap. Run the collector with exactly these flags: `--recap --moved --lang ko --format md`.",
			);
			expect(ctx).not.toContain("<lit-recap-mode>");
		},
	);

	it("lit adhd recap [session] opens the view without the note", () => {
		const ctx = parseInject(runUserPromptSubmitHook(ups("lit adhd recap 019a3f")));
		expect(ctx).toContain("`--recap 019a3f --lang ko`");
		expect(ctx).not.toContain("--moved");
		expect(ctx).not.toContain("--format");
	});

	it("lit adhd recap with no session asks for the journey map as markdown, in the prompt's language", () => {
		expect(parseInject(runUserPromptSubmitHook(ups("lit adhd recap")))).toContain("`--recap --lang ko --format md`");
		expect(parseInject(runUserPromptSubmitHook(ups("lit adhd recap --en")))).toContain(
			"`--recap --lang en --format md`",
		);
	});

	it("the bare brief gets the card and detail gets the board", () => {
		expect(parseInject(runUserPromptSubmitHook(ups("lit adhd")))).toContain("lit-adhd view: card");
		expect(parseInject(runUserPromptSubmitHook(ups("lit adhd 자세히")))).toContain("`--detail --lang ko`");
	});

	it.each([
		["lit adhd", "ko"],
		["lit adhd what did I do yesterday", "ko"],
		["lit adhd show me where I left off", "ko"],
		["lit adhd --en", "en"],
		["lit adhd in English please", "en"],
		["lit adhd 영어로", "en"],
	])("R5: the code picks the language for %s (%s)", (prompt, lang) => {
		expect(parseInject(runUserPromptSubmitHook(ups(prompt)))).toContain(`--lang ${lang}\``);
	});

	it("stays a noop for near-miss prose and slash commands", () => {
		expect(runUserPromptSubmitHook(ups("recapture the flag")).kind).toBe("noop");
		expect(runUserPromptSubmitHook(ups("/recap")).kind).toBe("noop");
	});
});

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

	it.each([
		"recap",
		"lit recap",
		"lit-recap",
		"litrecap",
		"lit adhd recap",
		"recap 보여줘",
		"recap해줘",
		"lit recap해줘",
		"recap.",
	])("%s still opens the recap view", (prompt) => {
		expect(parseInject(runUserPromptSubmitHook(ups(prompt)))).toContain("lit-adhd view: recap.");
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
		["lit recap해줘", "lit-adhd"],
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

describe("a long run of punctuation after recap costs linear time", () => {
	// The end-of-word strip once rescanned the run from every dot when a letter ended the word.
	it.each([".", ",", "!", "?", ".,!?"])("100,000 x %j ending in a letter is read in well under a second", (mark) => {
		const prompt = `lit adhd recap ${mark.repeat(100_000)}a`;
		const started = Date.now();
		const view = parseInject(runUserPromptSubmitHook(ups(prompt)));
		expect(Date.now() - started).toBeLessThan(2_000);
		expect(view).toContain("`--recap --lang ko --format md`");
	});
});

describe("a language word after recap picks the language, never a session", () => {
	it.each([
		["lit adhd recap en", "`--recap --lang en --format md`"],
		["lit adhd recap english", "`--recap --lang en --format md`"],
		["lit adhd recap English please", "`--recap --lang ko --format md`"],
		["lit recap english homework session", "`--recap --moved --lang ko --format md`"],
		["lit adhd recap en en", "`--recap --lang en --format md`"],
		["lit adhd recap 019a2b3c-1111-7222-8333-444455556666", "`--recap 019a2b3c --lang ko`"],
		["lit adhd recap 019a2b3c-1111-7222-8333-444455556666 english", "`--recap 019a2b3c --lang en`"],
		["lit adhd recap english 019a2b3c-1111-7222-8333-444455556666", "`--recap 019a2b3c --lang en`"],
		["lit adhd recap --en abcd1234", "`--recap abcd1234 --lang en`"],
		["lit adhd recap --ko abcd1234", "`--recap abcd1234 --lang ko`"],
		["lit adhd recap abcd1234 please", "`--recap abcd1234 --lang ko`"],
		["lit adhd recap\nabcd1234", "`--recap abcd1234 --lang ko`"],
		["lit adhd recap abcd1234 beef1234", "`--recap abcd1234 --lang ko`"],
		["lit adhd recap 영어로", "`--recap --lang en --format md`"],
		["lit adhd recap ko", "`--recap --lang ko --format md`"],
		["lit adhd recap korean", "`--recap --lang ko --format md`"],
		["lit adhd recap 한국어로", "`--recap --lang ko --format md`"],
		["lit adhd recap --ko", "`--recap --lang ko --format md`"],
		["lit adhd recap 019a3f en", "`--recap 019a3f --lang en`"],
		["lit adhd recap en 019a3f", "`--recap 019a3f --lang en`"],
		["lit adhd recap 019a3f", "`--recap 019a3f --lang ko`"],
		["recap en", "`--recap --moved --lang en --format md`"],
	])("%s", (prompt, flags) => {
		expect(parseInject(runUserPromptSubmitHook(ups(prompt)))).toContain(flags);
	});
});
