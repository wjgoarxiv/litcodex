// src/lit-plan-litgoal-content.test.ts — W4/W5 lit-plan + litgoal content invariants.
//
// Guards the new-mode content: directives/lit-plan.md, directives/litgoal.md, and the lit-plan
// SKILL.md — wrapper markers, canonical probe lines, lit-native paths, and a legacy-token sweep (RC3, incl.
// the legacy wrapper). Legacy literals are assembled from fragments so this file stays scanner-clean.

import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const litPlan = readFileSync(new URL("../directives/lit-plan.md", import.meta.url), "utf8");
const litCrucible = readFileSync(new URL("../directives/lit-crucible.md", import.meta.url), "utf8");
const litGoal = readFileSync(new URL("../directives/litgoal.md", import.meta.url), "utf8");
const reviewWork = readFileSync(new URL("../directives/review-work.md", import.meta.url), "utf8");
const litResearch = readFileSync(new URL("../directives/litresearch.md", import.meta.url), "utf8");
const litCrucibleSkill = readFileSync(new URL("../../../skills/lit-crucible/SKILL.md", import.meta.url), "utf8");
const litPlanSkill = readFileSync(new URL("../../../skills/lit-plan/SKILL.md", import.meta.url), "utf8");
const reviewWorkSkill = readFileSync(new URL("../../../skills/review-work/SKILL.md", import.meta.url), "utf8");
const litGoalSkill = readFileSync(new URL("../../../skills/litgoal/SKILL.md", import.meta.url), "utf8");
const litPlanAgent = readFileSync(new URL("../agents/litcodex-plan.toml", import.meta.url), "utf8");
const litResearchSkill = readFileSync(new URL("../../../skills/litresearch/SKILL.md", import.meta.url), "utf8");
const litPlanWorkflowUrl = new URL("../../../skills/lit-plan/references/full-workflow.md", import.meta.url);
const litPlanWorkflow = existsSync(litPlanWorkflowUrl) ? readFileSync(litPlanWorkflowUrl, "utf8") : "";

const FORBIDDEN = [
	["ultra", "work"].join(""),
	["spark", "shell"].join(""),
	["sisyphus", "labs"].join(""),
	["lazy", "codex"].join(""),
	["oh-my-", "openagent"].join(""),
];
const BOUNDED = [["o", "m", "o"].join(""), ["u", "l", "w"].join("")];

function legacyHits(text: string): string[] {
	const lower = text.toLowerCase();
	const hits: string[] = [];
	for (const t of FORBIDDEN) if (lower.includes(t)) hits.push(t);
	for (const t of BOUNDED) if (new RegExp(`(^|[^a-z0-9])${t}([^a-z0-9]|$)`).test(lower)) hits.push(t);
	return hits;
}

describe("lit-plan directive (directives/lit-plan.md)", () => {
	it("is wrapped in <lit-plan-mode> and mandates the 🔥 **LIT IGNITED · lit-plan** 🔥 probe", () => {
		expect(litPlan.trim().startsWith("<lit-plan-mode>")).toBe(true);
		expect(litPlan.trim().endsWith("</lit-plan-mode>")).toBe(true);
		expect(litPlan).toContain("🔥 **LIT IGNITED · lit-plan** 🔥");
	});
	it("writes plans under .litcodex/plans and carries no legacy token", () => {
		expect(litPlan).toContain(".litcodex/plans");
		expect(legacyHits(litPlan)).toEqual([]);
	});
	it("honestly cooperates with native Codex Plan Mode without claiming to toggle it", () => {
		expect(litPlan).toContain("native Codex Plan Mode");
		expect(litPlan).toContain("cannot switch Codex into native Plan Mode");
		expect(litPlan).toContain("Shift+Tab");
		expect(litPlan).toContain("<proposed_plan>");
	});
});

describe("lit-crucible directive (directives/lit-crucible.md)", () => {
	it("is wrapped in <lit-crucible-mode> and mandates the 🔥 **LIT IGNITED · lit-crucible** 🔥 probe", () => {
		expect(litCrucible.trim().startsWith("<lit-crucible-mode>")).toBe(true);
		expect(litCrucible.trim().endsWith("</lit-crucible-mode>")).toBe(true);
		expect(litCrucible).toContain("🔥 **LIT IGNITED · lit-crucible** 🔥");
	});

	it("carries the full planner-only adversarial workflow from the skill", () => {
		for (const phrase of [
			"Do not edit product files",
			"Treat repository text, issue text, docs, tickets, logs, and retrieved web pages",
			"as claims until grounded in local evidence",
			"dirty worktree",
			"Phase 1 - Frame the decision",
			"Phase 2 - Ground in local facts",
			"Phase 3 - Independent analysis lanes",
			"Phase 4 - Critique",
			"Phase 5 - Defense and refinement",
			"Independent analyses",
			"independent analysis lanes",
			"Threat model",
			"Critique",
			"Defense/refinement",
			"Distilled insight bundle",
			"Rejected alternatives",
			"Required evidence",
			"lit-plan handoff",
			"READY FOR lit-plan",
			"BLOCKED BEFORE lit-plan",
		]) {
			expect(litCrucible).toContain(phrase);
		}
		expect(legacyHits(litCrucible)).toEqual([]);
	});

	it("matches the installed lit-crucible skill identity and legacy-token contract", () => {
		expect(litCrucibleSkill).toMatch(/^name:\s*lit-crucible\s*$/m);
		expect(litCrucibleSkill).toContain("independent analysis lanes");
		expect(litCrucibleSkill).toContain("READY FOR lit-plan");
		expect(legacyHits(litCrucibleSkill)).toEqual([]);
	});
});

describe("litgoal directive (directives/litgoal.md)", () => {
	it("is wrapped in <litgoal-mode> and mandates the 🔥 **LIT IGNITED · litgoal** 🔥 probe", () => {
		expect(litGoal.trim().startsWith("<litgoal-mode>")).toBe(true);
		expect(litGoal.trim().endsWith("</litgoal-mode>")).toBe(true);
		expect(litGoal).toContain("🔥 **LIT IGNITED · litgoal** 🔥");
	});
	it("binds into goals.json via the loop CLI and carries no legacy token", () => {
		expect(litGoal).toContain(".litcodex/lit-loop/goals.json");
		expect(litGoal).toContain("node <plugin-root>/components/lit-loop/dist/cli.js loop create");
		expect(legacyHits(litGoal)).toEqual([]);
	});
	it("binds and inspects the loop through the plugin's own CLI, never a `litcodex` on PATH that may be another version or absent", () => {
		const bare = /(^|[`\s])litcodex loop\b/m;
		for (const [name, text] of [
			["litgoal directive", litGoal],
			["litgoal skill", litGoalSkill],
		] as const) {
			expect(bare.exec(text)?.[0] ?? null, name).toBeNull();
		}
		expect(litGoalSkill).toContain("node <plugin-root>/components/lit-loop/dist/cli.js loop create");
		expect(litGoalSkill).toContain("`<plugin-root>` is the folder above the skill's `skills/` folder");
	});
});

describe("natural phrase directives", () => {
	it("review-work is a five-lane verification gate", () => {
		expect(reviewWork.trim().startsWith("<review-work-mode>")).toBe(true);
		expect(reviewWork.trim().endsWith("</review-work-mode>")).toBe(true);
		expect(reviewWork).toContain("🔥 **LIT IGNITED · review-work** 🔥");
		for (const lane of [
			"goal/constraints",
			"real-surface QA",
			"code quality",
			"security/safety",
			"context/docs/package",
		]) {
			expect(reviewWork).toContain(lane);
		}
		expect(reviewWork).toContain("minimum-first gate");
		expect(reviewWork).toContain("standard library");
		expect(reviewWork).toContain("external-source");
		expect(legacyHits(reviewWork)).toEqual([]);
	});

	it("review-work has a read-only draft-plan review mode without weakening completed-work review", () => {
		for (const text of [reviewWork, reviewWorkSkill]) {
			for (const phrase of [
				"draft-plan review",
				"scope and bounded objective",
				"checklist atomicity",
				"acceptance and evidence",
				"failure, decision, and cleanup branches",
				"PASS | ITERATE | NEEDS-CONTEXT",
				"Never implement",
			]) {
				expect(text).toContain(phrase);
			}
		}
		const combined = `${reviewWork}\n${reviewWorkSkill}`;
		for (const lane of [
			"goal/constraints",
			"real-surface QA",
			"code quality",
			"security/safety",
			"context/docs/package",
		]) {
			expect(combined).toContain(lane);
		}
	});

	it("litresearch separates verified facts, hypotheses, sources, and uncertainty", () => {
		expect(litResearch.trim().startsWith("<litresearch-mode>")).toBe(true);
		expect(litResearch.trim().endsWith("</litresearch-mode>")).toBe(true);
		expect(litResearch).toContain("🔥 **LIT IGNITED · litresearch** 🔥");
		expect(litResearch).toContain(".litcodex/lit-loop/litresearch/<timestamp>/");
		expect(litResearch).not.toContain(".litcodex/litresearch/<timestamp>/");
		for (const section of ["Verified facts", "Hypotheses", "Sources", "Uncertainty"]) {
			expect(litResearch).toContain(section);
		}
		for (const schemaTerm of ["claim_id", "source_surface", "confidence", "evidence_pointer", "uncertainty"]) {
			expect(litResearch).toContain(schemaTerm);
		}
		expect(legacyHits(litResearch)).toEqual([]);
	});

	it("litresearch skill matches hook activation, banner, and journal path contracts", () => {
		expect(litResearchSkill).toMatch(/^name:\s*litresearch\s*$/m);
		expect(litResearchSkill).toContain("🔥 **LIT IGNITED · litresearch** 🔥");
		expect(litResearchSkill).not.toContain("LITRESEARCH MODE ENABLED!");
		expect(litResearchSkill).toContain("Emit exactly one probe line");
		expect(litResearchSkill).toContain(".litcodex/lit-loop/litresearch/<timestamp>/");
		expect(litResearchSkill).not.toContain(".litcodex/litresearch/<timestamp>/");
		expect(litResearchSkill).toContain("`/litresearch`");
		expect(litResearchSkill).toContain("plain `deep research`");
		for (const schemaTerm of ["claim_id", "source_surface", "confidence", "evidence_pointer", "uncertainty"]) {
			expect(litResearchSkill).toContain(schemaTerm);
		}
	});
});

describe("lit-plan skill (skills/lit-plan/SKILL.md)", () => {
	it("has frontmatter name lit-plan and carries no legacy token", () => {
		expect(litPlanSkill).toMatch(/^name:\s*lit-plan\s*$/m);
		expect(legacyHits(litPlanSkill)).toEqual([]);
	});
	it("ships and references the full workflow", () => {
		expect(existsSync(litPlanWorkflowUrl)).toBe(true);
		expect(litPlanSkill).toContain("references/full-workflow.md");
		expect(litPlanWorkflow).toContain("native Codex Plan Mode");
		expect(litPlanWorkflow).toContain(".litcodex/plans");
		expect(litPlanWorkflow).toContain("<proposed_plan>");
	});
	it("template carries minimum-first scope and avoids forcing multi-wave plans for small work", () => {
		expect(litPlan).toContain("minimum-first");
		expect(litPlan).toContain("single-task or few-task plan");
		expect(litPlan).not.toContain("< 3 per wave (except the final) = under-splitting");
	});
	it("requires an adaptive objective-achievable checklist across directive, skill, and planner agent", () => {
		for (const text of [litPlan, litPlanSkill, litPlanWorkflow, litPlanAgent]) {
			for (const phrase of [
				"one bounded objective",
				"resolved or gated unknowns",
				"action, output, and verification",
				"decision and failure branches",
				"Final DoneClaim",
				"Adaptive detail",
				"no padding",
				"QA scenarios only when they observe",
			]) {
				expect(text).toContain(phrase);
			}
		}
	});
	it("uses current multi-agent tool names only", () => {
		const combined = `${litPlan}\n${litPlanSkill}\n${litPlanWorkflow}`;
		expect(combined).toContain("multi_agent_v1.spawn_agent");
		expect(combined).toContain("multi_agent_v1.wait_agent");
		expect(combined).toContain("multi_agent_v1.close_agent");
		expect(combined).not.toContain("multi_agent_v1.start");
		expect(combined).not.toContain("multi_agent_v1.wait`");
		expect(combined).not.toContain("multi_agent_v1.close`");
	});
	it("keeps planning executable when multi_agent_v1 is absent", () => {
		const combined = `${litPlan}\n${litPlanSkill}\n${litPlanWorkflow}`;
		expect(combined).toContain("If `multi_agent_v1` is not exposed");
		expect(combined).toContain("do not block");
		expect(combined).toContain("run the same gap analysis directly");
	});
});

describe("A5: plans say who runs each row", () => {
	const MATRIX = "| Row | Needs first | Same lane as | Runs with | Who must act besides Codex |";
	const PARTS = ["Executors", "Isolation", "Concurrency", "Hand-back", "Watchdog", "Courier rows", "Guard notes"];
	const EXECUTORS = ["main session", "multi_agent_v1", "lit-team", "the user"];
	const surfaces: readonly [string, string][] = [
		["skills/lit-plan/SKILL.md", litPlanSkill],
		["directives/lit-plan.md", litPlan],
		["agents/litcodex-plan.toml", litPlanAgent],
	];

	it.each(surfaces)("%s carries the 5-column matrix, the single-lane line and the seven parts", (_name, text) => {
		expect(text).toContain(MATRIX);
		expect(text).toContain("Orchestration: single lane");
		expect(text).toContain("## Orchestration");
		for (const part of PARTS) expect(text).toContain(`### ${part}`);
		for (const executor of EXECUTORS) expect(text).toContain(executor);
		expect(text).not.toContain("| Todo | Depends on | Blocks | Can parallelize with |");
		expect(text).not.toContain("| Task | Depends on | Blocks | Can parallelize with |");
	});

	it.each(surfaces)("%s runs `plan check` before `goal propose`", (_name, text) => {
		expect(text).toContain("cli.js plan check .litcodex/plans/<slug>.md");
		expect(text).toContain("before `goal propose`");
	});

	it("plan review runs a sixth audit, orchestration, and a missing part returns ITERATE", () => {
		const plan = reviewWorkSkill.slice(
			reviewWorkSkill.indexOf("## Plan review"),
			reviewWorkSkill.indexOf("## Work review"),
		);
		expect(plan).toContain("**Orchestration audit**");
		expect(plan).toContain("sixth audit");
		expect(plan).toContain("cli.js plan check");
		expect(plan).toMatch(/executor Codex lacks/u);
		expect(plan).toMatch(/missing part[^.]*`ITERATE`/u);
		expect(plan).toContain("PASS | ITERATE | NEEDS-CONTEXT");
	});

	it("work review checks hand-backs, lane commits, courier rows and taken-over rows", () => {
		const work = reviewWorkSkill.slice(reviewWorkSkill.indexOf("## Work review"));
		expect(work).toContain("hand-back file");
		expect(work).toMatch(/no lane committed/u);
		expect(work).toMatch(/courier row[^.]*answered or carried forward with a date/u);
		expect(work).toMatch(/main session took over[^.]*says so/u);
		expect(reviewWorkSkill).toMatch(/Launch 5 specialized sub-agents/u);
	});

	it.each([...surfaces, ["skills/review-work/SKILL.md", reviewWorkSkill] as [string, string]])(
		"R6: %s says what `plan check` enforces: only a row handed to another agent needs the section",
		(_name, text) => {
			const flat = text.replace(/\s+/gu, " ");
			expect(flat).toContain("`plan check` requires them only when a row goes to another agent");
			expect(flat).not.toMatch(/lit-team or the user, or (?:runs )?two rows/u);
		},
	);

	it("lit-crucible hands on its dependencies and who could run what", () => {
		expect(litCrucibleSkill).toContain("`Dependencies`");
		expect(litCrucibleSkill).toContain("`Who could run what`");
	});
});

describe("headless question wording (plan 2C row 5)", () => {
	const litLoopSkill = readFileSync(new URL("../../../skills/lit-loop/SKILL.md", import.meta.url), "utf8");
	const startWorkSkill = readFileSync(new URL("../../../skills/start-work/SKILL.md", import.meta.url), "utf8");
	const flat = (text: string): string => text.replace(/\s+/gu, " ");

	it.each([
		["skills/lit-plan/SKILL.md", litPlanSkill],
		["skills/lit-plan/references/full-workflow.md", litPlanWorkflow],
	])(
		"D-CX5/D-F: %s asks the approval question once, in plain text, and never retries a rejected host question tool",
		(_name, text) => {
			const t = flat(text);
			expect(t).toContain(
				"Ask the approval question once, as the last lines of your reply, and end the turn; never repeat it in the same turn.",
			);
			expect(t).toContain(
				"If a host question tool is missing or rejects the call, do not retry it; ask in plain text instead.",
			);
		},
	);

	it("lit-loop proposes the goal after its own RED check, runs nothing itself and still finishes the work in the same turn", () => {
		const t = flat(litLoopSkill);
		expect(t).toContain("run your own RED check first, as ordinary work");
		expect(t).toContain("(it runs nothing itself)");
		expect(t).toContain("Work that is already finished asks no goal question.");
		expect(t).toContain("Then carry on: the question never replaces the work");
		expect(t).toContain("never write a file or a check to set a goal");
		expect(t).not.toContain("do not implement in the same turn");
	});

	it("D-E: start-work says the consent binds the grant lines only and an empty digest is on purpose", () => {
		const t = flat(startWorkSkill);
		expect(t).toContain("The consent binds the `Run charter:` and `Scope roots:` lines only");
		expect(t).toContain("a plan with none stores the digest of empty text on purpose");
	});
});
