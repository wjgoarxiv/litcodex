import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { runUserPromptSubmitHook } from "./codex-hook.js";
import {
	buildSkillPlan,
	installedExtensions,
	naturalCompanions,
	PLAN_CAP,
	parsePlanHatch,
	READ_ONLY_SKILLS,
	skillPlanContext,
	skillPlanLine,
} from "./skill-plan.js";

const homes: string[] = [];
const codexHome = (installed: readonly string[] = []): NodeJS.ProcessEnv => {
	const root = mkdtempSync(join(tmpdir(), "litcodex-plan-"));
	homes.push(root);
	for (const id of installed) {
		mkdirSync(join(root, "skills", id), { recursive: true });
		writeFileSync(join(root, "skills", id, "SKILL.md"), `---\nname: ${id}\n---\n`);
	}
	return { CODEX_HOME: root, HOME: root };
};
afterEach(() => {
	for (const root of homes.splice(0)) rmSync(root, { recursive: true, force: true });
});

const contextOf = (prompt: string, env: NodeJS.ProcessEnv = codexHome()): string => {
	const previous = process.env["CODEX_HOME"];
	process.env["CODEX_HOME"] = env["CODEX_HOME"];
	try {
		const decision = runUserPromptSubmitHook({ hook_event_name: "UserPromptSubmit", prompt });
		if (decision.kind !== "inject") return "";
		const parsed = JSON.parse(decision.stdout) as { hookSpecificOutput: { additionalContext: string } };
		return parsed.hookSpecificOutput.additionalContext;
	} finally {
		if (previous === undefined) delete process.env["CODEX_HOME"];
		else process.env["CODEX_HOME"] = previous;
	}
};

describe("skill plan (S1)", () => {
	it("collects every matching route in priority order, deduplicated", () => {
		expect(
			naturalCompanions("lit make a dashboard with charts of the measured data and an architecture diagram"),
		).toEqual(["frontend-ui-ux", "lit-scientific-visualization", "lit-diagram-drawer"]);
		expect(naturalCompanions("lit 측정 데이터 그래프를 넣은 발표자료 만들어줘")).toEqual([
			"lit-pptx",
			"lit-scientific-visualization",
		]);
	});

	it("routes a requested workbook to lit-xlsx but not an xlsx input-file name", () => {
		expect(naturalCompanions("lit make a budget spreadsheet with three scenarios")).toEqual(["lit-xlsx"]);
		expect(naturalCompanions("lit 엑셀로 예산표 만들어줘")).toEqual(["lit-xlsx"]);
		expect(naturalCompanions("lit make a plot from results.xlsx")).toEqual(["lit-scientific-visualization"]);
		expect(parsePlanHatch("lit +xlsx +excel")?.skills).toEqual(["lit-xlsx"]);
	});

	it("leaves a plain prompt on one route", () => {
		expect(naturalCompanions("lit fix the flaky retry test")).toEqual([]);
		expect(buildSkillPlan({ primary: "lit-loop", companions: [], text: "lit fix the flaky retry test" })).toBeNull();
		expect(contextOf("lit fix the flaky retry test")).not.toContain("Skill plan:");
	});

	it("ignores route words inside code spans, fences and quotes", () => {
		expect(naturalCompanions("lit rename `dashboard chart diagram` in the parser")).toEqual([]);
		expect(naturalCompanions('lit grep for "make a slide deck" in the logs')).toEqual([]);
		expect(naturalCompanions("lit fix this\n```\nmake a landing page with charts of data\n```\n")).toEqual([]);
	});

	it("keeps every fitting companion up to the limit of 8", () => {
		const plan = buildSkillPlan({
			primary: "lit-loop",
			companions: ["frontend-ui-ux", "lit-scientific-visualization", "lit-diagram-drawer", "lit-docx"],
			text: "",
		});
		expect(PLAN_CAP).toBe(8);
		// Four deliverables make it a large ask, so lit-crucible joins first; nothing is left out.
		expect(plan?.entries.map((e) => e.id)).toEqual([
			"lit-loop",
			"lit-crucible",
			"frontend-ui-ux",
			"lit-scientific-visualization",
			"lit-diagram-drawer",
			"lit-docx",
		]);
		expect(plan?.dropped).toEqual([]);
	});

	it("marks a missing extension as not installed and asks once, with the command, for all of them", () => {
		const plan = buildSkillPlan({
			primary: "lit-loop",
			companions: ["lit-scientific-visualization", "lit-diagram-drawer"],
			text: "",
			installed: new Set(["lit-diagram-drawer"]),
		});
		expect(plan).not.toBeNull();
		const line = skillPlanLine(plan as NonNullable<typeof plan>);
		expect(line).toBe(
			"Skill plan: 1 lit-loop (primary) → 2 lit-scientific-visualization (not installed) → 3 lit-diagram-drawer",
		);
		const context = skillPlanContext(plan as NonNullable<typeof plan>, new Set(["lit-diagram-drawer"]));
		expect(context).toContain("Catalog (installed here):");
		expect(context).not.toMatch(/Catalog[^\n]*lit-pptx/u);
		expect(context).toContain(
			"Not installed: lit-scientific-visualization. Ask the user once for all of them, one y/N in their language; on an explicit yes run `litcodex extensions install lit-scientific-visualization --yes` yourself",
		);
		expect(context).toContain("on a no or an unclear answer install nothing and do not ask again this session");
		expect(context).not.toContain("skipped after its install line");
	});

	it("reads installed extensions from CODEX_HOME/skills only when the skill file is there", () => {
		const env = codexHome(["lit-pptx"]);
		expect([...installedExtensions(env)]).toEqual(["lit-pptx"]);
		expect([...installedExtensions(codexHome())]).toEqual([]);
	});

	it("adds lit-crucible first for a large or risky design ask, never for an explanation", () => {
		expect(
			buildSkillPlan({ primary: "lit-loop", companions: [], text: "lit redesign the storage layer" })?.entries.map(
				(e) => e.id,
			),
		).toEqual(["lit-loop", "lit-crucible"]);
		expect(
			buildSkillPlan({ primary: "lit-loop", companions: [], text: "lit 인증 모듈 재설계" })?.entries[1]?.id,
		).toBe("lit-crucible");
		expect(buildSkillPlan({ primary: "lit-loop", companions: [], text: "lit explain the architecture" })).toBeNull();
	});

	it("keeps read-only routes free of companions that write", () => {
		const plan = buildSkillPlan({
			primary: "review-work",
			companions: ["frontend-ui-ux", "litresearch"],
			text: "",
		});
		expect(plan?.entries.map((e) => e.id)).toEqual(["review-work", "litresearch"]);
		expect(plan?.dropped).toEqual([{ id: "frontend-ui-ux", why: "review-work is read-only" }]);
	});

	it("takes `lit +viz +ui <task>` as the exact plan", () => {
		const hatch = parsePlanHatch("lit +viz +ui +nope build the results page");
		expect(hatch).toEqual({
			skills: ["lit-scientific-visualization", "frontend-ui-ux"],
			unknown: ["nope"],
			extra: [],
		});
		const plan = buildSkillPlan({ primary: "lit-loop", companions: ["lit-docx"], forced: hatch, text: "" });
		expect(plan?.entries.map((e) => e.id)).toEqual(["lit-loop", "lit-scientific-visualization", "frontend-ui-ux"]);
		const context = skillPlanContext(plan as NonNullable<typeof plan>);
		expect(context).toContain("keep it exactly");
		expect(context).toContain("Ignored unknown plan names: +nope.");
		expect(parsePlanHatch("lit fix a + b overflow")).toBeNull();
	});

	it("reaches the hook: a bare-lit prompt carries the plan block after the route head", () => {
		const context = contextOf("lit build a landing page with a chart of the experiment results");
		expect(context).toContain("<litcodex-skill-plan>");
		expect(context).toContain(
			"Skill plan: 1 lit-loop (primary) → 2 frontend-ui-ux (not installed) → 3 lit-scientific-visualization (not installed)",
		);
		expect(Buffer.byteLength(context, "utf8")).toBeLessThan(9_832);
		const forced = contextOf("lit +crucible +plan move the queue to the new broker");
		expect(forced).toContain("Skill plan: 1 lit-loop (primary) → 2 lit-crucible → 3 lit-plan");
	});

	it("does not touch a route reached without `lit`", () => {
		expect(contextOf("litresearch compare chart libraries for a dashboard")).not.toContain("Skill plan:");
	});
});

describe("read-only skills never set a goal (S4)", () => {
	it.each([...READ_ONLY_SKILLS])("%s carries goal: never in its frontmatter", (id) => {
		const text = readFileSync(fileURLToPath(new URL(`../../../skills/${id}/SKILL.md`, import.meta.url)), "utf8");
		const frontmatter = /^---\n([\s\S]*?)\n---\n/u.exec(text)?.[1] ?? "";
		expect(frontmatter).toMatch(/^goal: never$/mu);
	});
});

describe("A3: a bare lit plans every fitting skill", () => {
	const letters = "abcdefghijklmnopqrstuvwxyz";

	it("a bare lit deck, graph and report request plans lit-loop plus all three", () => {
		const context = contextOf("lit make a slide deck, a chart of the measured data and a report in word");
		const line = /Skill plan: [^\n]*/u.exec(context)?.[0] ?? "";
		expect(line.startsWith("Skill plan: 1 lit-loop (primary)")).toBe(true);
		for (const id of ["lit-pptx", "lit-scientific-visualization", "lit-docx"]) expect(line, id).toContain(id);
		expect(context).not.toContain("Left out:");
	});

	it("more than 8 companions are cut, each named with its reason", () => {
		const companions = [
			"frontend-ui-ux",
			"lit-scientific-visualization",
			"lit-diagram-drawer",
			"lit-docx",
			"lit-pptx",
			"lit-schematic",
			"litresearch",
			"structural-search",
			"lit-typographic-motion",
			"visual-qa",
		];
		const plan = buildSkillPlan({ primary: "lit-loop", companions, text: "" });
		// lit-crucible joins first (a large ask), so the last three wait over the limit.
		expect(plan?.entries).toHaveLength(9);
		expect(plan?.entries[1]?.id).toBe("lit-crucible");
		expect(plan?.dropped).toEqual([
			{ id: "structural-search", why: "over the limit of 8 companions" },
			{ id: "lit-typographic-motion", why: "over the limit of 8 companions" },
			{ id: "visual-qa", why: "over the limit of 8 companions" },
		]);
		const context = skillPlanContext(plan as NonNullable<typeof plan>);
		expect(context).toContain("Left out: lit-typographic-motion (over the limit of 8 companions).");
		expect(context).toContain("Left out: visual-qa (over the limit of 8 companions).");
	});

	it("a plan block over 3000 bytes is cut, and the cut is named with its reason", () => {
		const unknown = Array.from(
			{ length: 90 },
			(_, index) => `+u${letters[index % 26]}${letters[Math.floor(index / 26)]}-${"q".repeat(26)}`,
		);
		const hatch = parsePlanHatch(`lit +viz +ui +qa +research +review +debug +deck +doc ${unknown.join(" ")} go`);
		expect(hatch?.skills).toHaveLength(8);
		const plan = buildSkillPlan({ primary: "lit-loop", companions: [], text: "", forced: hatch });
		const context = skillPlanContext(plan as NonNullable<typeof plan>);
		expect(Buffer.byteLength(context, "utf8")).toBeLessThanOrEqual(3000);
		expect(context).toMatch(/and \d+ more, left out: the plan block would pass 3000 bytes/u);
		expect(context).toContain("9 lit-docx");
	});

	it("the code-task check stays linear on a huge dotless token and a long path", () => {
		const prompt = `lit write the report ${"a".repeat(100_000)} ${Array.from({ length: 50_000 }, () => "a").join("/")}`;
		const start = performance.now();
		naturalCompanions(prompt);
		expect(performance.now() - start).toBeLessThan(200);
		expect(naturalCompanions(`lit fix ${"d/".repeat(60)}report.mjs and make the 보고서`)).not.toContain("lit-docx");
		expect(naturalCompanions("lit make the 보고서")).toContain("lit-docx");
	});

	it("lit plan keeps its own lead", () => {
		const plan = buildSkillPlan({ primary: "lit-plan", companions: ["lit-pptx", "lit-docx"], text: "" });
		expect(plan?.entries[0]?.id).toBe("lit-plan");
	});

	it("the hatch lit +a +b +c +d keeps all four", () => {
		const hatch = parsePlanHatch("lit +viz +ui +deck +doc build the report");
		expect(hatch?.skills).toEqual(["lit-scientific-visualization", "frontend-ui-ux", "lit-pptx", "lit-docx"]);
		const plan = buildSkillPlan({ primary: "lit-loop", companions: [], text: "", forced: hatch });
		expect(plan?.entries.map((entry) => entry.id)).toEqual([
			"lit-loop",
			"lit-scientific-visualization",
			"frontend-ui-ux",
			"lit-pptx",
			"lit-docx",
		]);
	});
});

describe("N-CX3: a project-level extension copy counts as installed", () => {
	const projectWith = (folder: string, id: string): string => {
		const root = mkdtempSync(join(tmpdir(), "litcodex-project-"));
		homes.push(root);
		mkdirSync(join(root, ".git"), { recursive: true });
		mkdirSync(join(root, "src", "deep"), { recursive: true });
		mkdirSync(join(root, folder, "skills", id), { recursive: true });
		writeFileSync(join(root, folder, "skills", id, "SKILL.md"), `---\nname: ${id}\n---\n`);
		return root;
	};

	for (const folder of [".agents", ".codex"]) {
		it(`a copy only in the project's ${folder}/skills is installed, from any folder of the project`, () => {
			const root = projectWith(folder, "lit-pptx");
			expect([...installedExtensions(codexHome(), root)]).toEqual(["lit-pptx"]);
			expect([...installedExtensions(codexHome(), join(root, "src", "deep"))]).toEqual(["lit-pptx"]);
			const plan = buildSkillPlan({
				primary: "lit-loop",
				companions: ["lit-pptx"],
				text: "",
				installed: installedExtensions(codexHome(), root),
			});
			expect(skillPlanLine(plan as NonNullable<typeof plan>)).toBe("Skill plan: 1 lit-loop (primary) → 2 lit-pptx");
		});
	}

	it("another project's copy does not count", () => {
		const other = projectWith(".agents", "lit-pptx");
		const root = mkdtempSync(join(tmpdir(), "litcodex-project-"));
		homes.push(root);
		mkdirSync(join(root, ".git"));
		expect(other).not.toBe(root);
		expect([...installedExtensions(codexHome(), root)]).toEqual([]);
	});
});

describe("B3: relayed text changes no skill choice", () => {
	const teammate = '<teammate-message teammate_id="lane-a" summary="s">lit +viz the numbers</teammate-message>';
	const notification = "<subagent_notification>lit +viz +ui the dashboard</subagent_notification>";
	const laneReport = "> lane-a: done. lit +viz the revenue chart next.";

	it("a hatch inside relayed text is not the user's plan", () => {
		for (const prompt of [teammate, notification, laneReport]) expect(parsePlanHatch(prompt), prompt).toBeNull();
	});

	it("the user's own lit +deck after a relayed block wins", () => {
		for (const block of [teammate, notification, laneReport]) {
			expect(parsePlanHatch(`${block}\nlit +deck the results`)?.skills, block).toEqual(["lit-pptx"]);
		}
	});

	it("the hatch prefers the last one in the user's own text", () => {
		expect(parsePlanHatch("lit +viz the chart, or rather: lit +deck the results")?.skills).toEqual(["lit-pptx"]);
	});

	it("deliverable words inside relayed text pick no companion", () => {
		expect(naturalCompanions("lit make a slide deck of the results")).toEqual(["lit-pptx"]);
		expect(naturalCompanions("> lane-a: make a slide deck of the results\nlit fix the login button")).toEqual([]);
		expect(
			naturalCompanions(
				"<subagent_notification>make a slide deck of the results</subagent_notification>\nlit fix the login button",
			),
		).toEqual([]);
	});
});
