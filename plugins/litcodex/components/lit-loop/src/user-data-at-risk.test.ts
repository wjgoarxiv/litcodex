// src/user-data-at-risk.test.ts — planning asks what a new write or delete can destroy, plan review asks for that
// answer, and work review has one severity scale on which lost user data stays at the top, known or not.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROUTE_HEADS } from "./route-heads.js";

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\s+/gu, " ");
const planSkill = read("../../../skills/lit-plan/SKILL.md");
const planWorkflow = read("../../../skills/lit-plan/references/full-workflow.md");
const planAgent = read("../agents/litcodex-plan.toml");
const gapAgent = read("../agents/litcodex-metis.toml");
const planReviewer = read("../agents/litcodex-momus.toml");
const workReviewer = read("../agents/litcodex-litwork-reviewer.toml");
const reviewSkill = read("../../../skills/review-work/SKILL.md");
const reviewGates = read("../../../skills/review-work/references/blocking-review-gates.md");
const reviewDirective = read("../directives/review-work.md");
const reviewHead = ROUTE_HEADS["review-work"].replace(/\s+/gu, " ");

describe("planning asks what a new write or delete can destroy", () => {
	it("names the program's own data file, by another path or a link, and a check that tries it", () => {
		for (const text of [planSkill, planAgent]) {
			expect(text).toContain("the program's own data file");
			expect(text).toMatch(/another (spelling of its )?path/u);
			expect(text).toContain("link");
			expect(text).toMatch(/verification (runs|tries) the own-data case/u);
		}
		expect(planWorkflow).toContain("names the user data it could destroy, and its verification tries that case");
		expect(gapAgent).toContain("user data a new write or delete could destroy");
	});

	it("offers unrequested safeguards instead of planning them", () => {
		expect(planSkill).toMatch(/did not request \(a backup, .+?\) are offered in the approval message/u);
		expect(planAgent).toContain("Offer a safeguard nobody asked for; do not plan it");
	});
});

describe("plan review asks for the same answer", () => {
	it.each([
		["skills/review-work/SKILL.md", reviewSkill],
		["directives/review-work.md", reviewDirective],
	])("%s returns ITERATE when the answer or its check is missing", (_name, text) => {
		expect(text).toMatch(/what user data it could destroy.+?`?ITERATE`?/u);
	});

	it("the gate list carries it", () => {
		expect(reviewGates).toContain("the user data a new write, replace, or delete could destroy");
	});

	it("no when-in-doubt sentence of the plan reviewer waves it through", () => {
		expect(planReviewer).toContain("without saying what user data it could destroy IS a blocker");
		const lenient = planReviewer.match(/[Ww]hen in doubt, (approve|APPROVE)[^.]*\./gu) ?? [];
		expect(lenient).toHaveLength(2);
		for (const sentence of lenient) expect(sentence).toContain("user data");
	});
});

describe("work review has one severity scale", () => {
	it("every surface uses the same five levels and no other names", () => {
		for (const text of [reviewSkill, reviewDirective, reviewHead]) {
			for (const level of ["BLOCKER", "HIGH", "MEDIUM", "LOW", "NOTE"]) expect(text).toContain(level);
			expect(text).not.toMatch(/\b(CRITICAL|MAJOR|MINOR|NITPICK)\b/u);
		}
	});

	it("defines the top level and puts lost user data in it", () => {
		expect(reviewSkill).toMatch(/\*\*BLOCKER\*\*: [^*]*user data lost/u);
		expect(reviewDirective).toMatch(/BLOCKER is [^.]*user data lost/u);
		expect(reviewHead).toMatch(/BLOCKER \(lost user data, known or not/u);
	});

	it("a known problem keeps its level until the code prevents it or the user said to leave it", () => {
		for (const text of [reviewSkill, reviewDirective, workReviewer]) {
			expect(text).toContain("`known`");
			expect(text).toContain("until the code prevents it or the user said to leave it");
		}
		expect(reviewSkill).not.toContain("or accepted limitation");
	});
});
