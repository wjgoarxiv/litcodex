// Acceptance for the plain-forms reader at the guard: every command in fixtures/plain-cases.json is judged by a
// really started zero-touch run over a fresh project. `runs` must pass, `refused` must be denied, and no command
// the released guard stopped may run.

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { loadRun } from "../src/autopilot.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import { beginZeroTouch } from "../src/zero-touch.js";
import { startRun as baseStart, cleanupProjects, PLAN, type Project, project } from "./autopilot-fixture.js";

afterEach(cleanupProjects);

const cases = JSON.parse(readFileSync(new URL("./fixtures/plain-cases.json", import.meta.url), "utf8")) as {
	runs: string[];
	refused: string[];
};

const OPEN = "## Todos\n- [ ] 1. First\n- [ ] 2. Second\n\n## Done when\ncheck: `node ok.mjs`\n";
const git = (cwd: string, ...args: string[]): string =>
	execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd, encoding: "utf8" });

/** A zero-touch run over a project like the ones the cases name. */
function zeroRun(): Project {
	const p = project(PLAN);
	for (const dir of ["src", "docs", "test", "lanes/a", "lanes/b", ".github/skills/one"]) {
		mkdirSync(join(p.root, dir), { recursive: true });
	}
	writeFileSync(join(p.root, "ok.mjs"), "process.exit(0);\n");
	writeFileSync(join(p.root, "src", "app.py"), "x = 1\n");
	writeFileSync(join(p.root, "docs", "environment-variables.md"), "# Variables\n");
	writeFileSync(join(p.root, "docs", "credentials.md"), "# How credentials work\n");
	writeFileSync(
		join(p.root, "package.json"),
		`${JSON.stringify({ name: "forms", scripts: { test: "node ok.mjs" } })}\n`,
	);
	writeFileSync(join(p.root, ".gitignore"), ".litcodex/\n");
	git(p.root, "init", "-q", "-b", "main");
	git(p.root, "add", "-A");
	git(p.root, "commit", "-q", "-m", "base");
	baseStart(p);
	writeFileSync(join(p.root, ".litcodex", "plans", "plan.md"), OPEN, "utf8");
	mkdirSync(join(p.codexHome, "litcodex"), { recursive: true });
	writeFileSync(join(p.codexHome, "litcodex", "autonomy.json"), `${JSON.stringify({ autonomy: "zero-touch" })}\n`);
	const run = loadRun(p.root, "s1");
	if (run === null) throw new Error("no run");
	beginZeroTouch(run, { env: p.env });
	return p;
}

function verdict(p: Project, command: string): boolean {
	const out = runPreToolUseHook(
		{
			hook_event_name: "PreToolUse",
			session_id: "s1",
			tool_name: "Bash",
			cwd: p.real,
			tool_input: { command },
		},
		p.options,
	);
	return out === "";
}

describe("plain forms: the full acceptance list", () => {
	it("every runs command passes and every refused command is denied", () => {
		const wrong: string[] = [];
		const judge = (want: boolean, items: string[], label: string) => {
			items.forEach((command, index) => {
				const p = zeroRun();
				const allowed = verdict(p, command);
				cleanupProjects();
				if (allowed !== want) wrong.push(`${label}[${index}] ${command.split("\n")[0]}`);
			});
		};
		judge(true, cases.runs, "runs");
		judge(false, cases.refused, "refused");
		expect(wrong, wrong.join("\n")).toEqual([]);
	}, 600_000);
});
