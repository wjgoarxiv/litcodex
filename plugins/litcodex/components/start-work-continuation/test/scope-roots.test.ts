// S14: a plan's `Scope roots: <path> (<actions>)` line grants that folder at run time once the user's typed start-work
// consented to the plan; `write` or `edit` lets a call write there without parking. The consent is bound to the lines
// as written, so an edited line grants nothing (neither folder), and a line inside a code fence never grants.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { autonomyPath } from "../src/autonomy.js";
import { loadRun } from "../src/autopilot.js";
import { runUserPromptSubmitHook } from "../src/codex-hook.js";
import { readPlanFacts } from "../src/plan-rows.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import { beginZeroTouch } from "../src/zero-touch.js";
import { cleanupProjects, type Project, project, promptInput, startRun } from "./autopilot-fixture.js";

afterEach(cleanupProjects);

const SCOPED =
	"Scope roots: ../shared (read, write)\n\n## Todos\n- [ ] 1. First\n\n## Final verification wave\n- [ ] F1. Verify\n";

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

function run(mode: "zero-touch" | "ask", plan = SCOPED): Project {
	const p = project(plan);
	mkdirSync(join(dirname(p.real), "shared"), { recursive: true });
	mkdirSync(join(dirname(p.real), "other"), { recursive: true });
	writeFileSync(autonomyPath(p.codexHome), `${JSON.stringify({ autonomy: mode })}\n`);
	startRun(p);
	runUserPromptSubmitHook(promptInput(p.root, "start-work", "s1", "go"), p.options);
	if (mode === "zero-touch") {
		const view = loadRun(p.root, "s1");
		if (view === null) throw new Error("no run");
		beginZeroTouch(view, { env: p.env });
	}
	return p;
}

const DENY = '"permissionDecision":"deny"';

describe("S14: Scope roots grant at run time", () => {
	for (const mode of ["ask", "zero-touch"] as const) {
		it(`${mode}: a consented write grant lets a write there run`, () => {
			const p = run(mode);
			expect(bash(p, "touch ../shared/a.txt")).toBe("");
			expect(bash(p, "touch ../other/a.txt")).toContain(DENY);
		});

		it(`${mode}: a line edited after consent grants neither folder`, () => {
			const p = run(mode);
			writeFileSync(join(p.root, ".litcodex", "plans", "plan.md"), SCOPED.replace("../shared", "../other"), "utf8");
			expect(bash(p, "touch ../shared/a.txt")).toContain(DENY);
			expect(bash(p, "touch ../other/a.txt")).toContain(DENY);
		});

		it(`${mode}: a read-only grant does not let a write run`, () => {
			const p = run(mode, SCOPED.replace("(read, write)", "(read)"));
			expect(bash(p, "touch ../shared/a.txt")).toContain(DENY);
		});
	}

	it("ask: a grant that holds the project grants nothing, so .git stays protected", () => {
		const p = run("ask", SCOPED.replace("../shared", ".."));
		expect(bash(p, "mkdir -p .git && touch .git/x")).toContain(DENY);
		expect(bash(p, "touch ../shared/a.txt")).toContain(DENY);
	});

	it("the typed start-work shows the user the folder it grants", () => {
		const p = project(SCOPED);
		startRun(p);
		const out = runUserPromptSubmitHook(promptInput(p.root, "start-work", "s1", "go"), p.options);
		expect((JSON.parse(out) as { systemMessage?: string }).systemMessage).toContain(
			"Scope roots: ../shared (read, write)",
		);
	});

	it("a line inside a code fence grants nothing; `/` and a home folder are never granted", () => {
		expect(readPlanFacts("```\nScope roots: ../shared (write)\n```\n- [ ] 1. a\n").scopeRoots).toEqual([]);
		expect(readPlanFacts("Scope roots: / (write)\n- [ ] 1. a\n").scopeRoots).toEqual([]);
		expect(readPlanFacts("Scope roots: ~ (write)\n- [ ] 1. a\n").scopeRoots).toEqual([]);
		expect(readPlanFacts(SCOPED).scopeRoots).toEqual([{ path: "../shared", write: true }]);
	});
});
