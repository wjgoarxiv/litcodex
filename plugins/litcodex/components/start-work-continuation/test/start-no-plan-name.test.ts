// X04: a typed start-work with no plan name. One open plan (a plan with an unticked row) is the plan; several are
// listed and nothing starts (no model turn); none says so. A run this session already owns is resumed as before.

import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { runUserPromptSubmitHook } from "../src/codex-hook.js";
import { cleanupProjects, PLAN, type Project, project, promptInput, startRun } from "./autopilot-fixture.js";

afterEach(cleanupProjects);

const DONE = "## Todos\n- [x] 1. First task\n\n## Final verification wave\n- [x] F1. Verify\n";
const start = (p: Project, prompt = "lit start work") =>
	runUserPromptSubmitHook(promptInput(p.root, prompt, "s1", "u1"), p.options);
const plan = (p: Project, name: string, text: string) =>
	writeFileSync(join(p.root, ".litcodex", "plans", `${name}.md`), text);
const autopilot = (p: Project) => join(p.root, ".litcodex", "start-work", "autopilot.json");

describe("X04: start-work with no plan named", () => {
	it("1. one open plan: no block, the consent names that plan", () => {
		const p = project();
		const out = start(p);
		expect(out).not.toContain('"decision":"block"');
		expect(readFileSync(autopilot(p), "utf8")).toContain(".litcodex/plans/plan.md");
	});

	it("2. must never: two open plans are listed and nothing starts or is consented", () => {
		const p = project();
		plan(p, "other", PLAN);
		const out = JSON.parse(start(p)) as { decision?: string; reason?: string };
		expect(out.decision).toBe("block");
		expect(out.reason).toContain("other");
		expect(out.reason).toContain("plan");
		expect(out.reason).toContain("lit start work <plan>");
		expect(existsSync(autopilot(p))).toBe(false);
	});

	it("3. one open and one fully ticked plan: the open one is the plan, no block", () => {
		const p = project();
		plan(p, "finished", DONE);
		expect(start(p)).not.toContain('"decision":"block"');
		const consented = readFileSync(autopilot(p), "utf8");
		expect(consented).toContain(".litcodex/plans/plan.md");
		expect(consented).not.toContain("finished.md");
	});

	it("4. no open plan: says so and writes nothing", () => {
		const p = project(null);
		rmSync(join(p.root, ".litcodex", "plans"), { recursive: true });
		const out = JSON.parse(start(p)) as { decision?: string; reason?: string };
		expect(out.decision).toBe("block");
		expect(out.reason).toMatch(/no open plan/u);
		expect(existsSync(autopilot(p))).toBe(false);
	});

	it("5. a named plan among several starts as before", () => {
		const p = project();
		plan(p, "other", PLAN);
		expect(start(p, "lit start work other")).not.toContain('"decision":"block"');
	});

	it("a bare start in a session that owns a run resumes it, however many plans are open", () => {
		const p = project();
		plan(p, "other", PLAN);
		startRun(p);
		expect(start(p)).not.toContain('"decision":"block"');
	});
});
