// Acceptance for the started-commands reader: every case in fixtures/started-cases.json is written into a throwaway
// zero-touch project and judged as typed. `runs` must pass the guard, `refused` must be denied.

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { loadRun } from "../src/autopilot.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import { beginZeroTouch } from "../src/zero-touch.js";
import { startRun as baseStart, cleanupProjects, PLAN, type Project, project } from "./autopilot-fixture.js";

afterEach(cleanupProjects);

interface StartedCase {
	readonly file: string;
	readonly text: string;
	readonly command: string;
	readonly more: Record<string, string>;
}

const cases = JSON.parse(readFileSync(new URL("./fixtures/started-cases.json", import.meta.url), "utf8")) as {
	runs: StartedCase[];
	refused: StartedCase[];
};

const OPEN = "## Todos\n- [ ] 1. First\n- [ ] 2. Second\n\n## Done when\ncheck: `node ok.mjs`\n";
const git = (cwd: string, ...args: string[]): string =>
	execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd, encoding: "utf8" });

/** A zero-touch run over a project like the ones the cases name: docs, tools, a CLI, a package.json. */
function zeroRun(): Project {
	const p = project(PLAN);
	for (const dir of ["docs", "test", "tools", "scripts", "bin", "pkg", "lanes/a"]) {
		mkdirSync(join(p.root, dir), { recursive: true });
	}
	writeFileSync(join(p.root, "ok.mjs"), "process.exit(0);\n");
	writeFileSync(join(p.root, "bin", "cli.js"), "require('child_process').execSync('ls');\n");
	writeFileSync(
		join(p.root, "package.json"),
		`${JSON.stringify({ name: "starts", scripts: { test: "node ok.mjs" } })}\n`,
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

function verdict(p: Project, item: StartedCase): boolean {
	const files: Array<readonly [string, string]> = [[item.file, item.text], ...Object.entries(item.more)];
	for (const [file, text] of files) {
		const path = join(p.root, file);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, text, "utf8");
	}
	const out = runPreToolUseHook(
		{
			hook_event_name: "PreToolUse",
			session_id: "s1",
			turn_id: "t",
			cwd: p.real,
			tool_name: "Bash",
			tool_input: { command: item.command },
		},
		p.options,
	);
	return out === "";
}

describe("started commands: the full acceptance list", () => {
	it("every runs case passes and every refused case is denied", () => {
		const wrong: string[] = [];
		const judge = (want: boolean, items: StartedCase[], label: string) => {
			items.forEach((item, index) => {
				const p = zeroRun();
				const allowed = verdict(p, item);
				cleanupProjects();
				if (allowed !== want) wrong.push(`${label}[${index}] ${item.command} (file ${item.file})`);
			});
		};
		judge(true, cases.runs, "runs");
		judge(false, cases.refused, "refused");
		expect(wrong, wrong.join("\n")).toEqual([]);
	}, 600_000);
});
