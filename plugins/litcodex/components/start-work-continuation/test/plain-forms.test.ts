// The plain-forms reader: text that is only written is data, a name set once to a plain value (or by a `for` list)
// stands for its value, and a single-key `git config` read is a read. Anything the reader does not follow comes
// back exactly as typed, and the guard-level acceptance for started commands is in started-cases.test.ts.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { loadRun } from "../src/autopilot.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import { beginZeroTouch } from "../src/zero-touch.js";
import { plainForms } from "../src/zero-touch-plain-forms.js";
import { startRun as baseStart, cleanupProjects, PLAN, type Project, project } from "./autopilot-fixture.js";

afterEach(cleanupProjects);

const heredoc = (code: string, after = ""): string => `python3 - <<'EOF'\n${code}\nEOF${after}`;
const EDIT = "p='docs/a.md'\ns=open(p,encoding='utf8').read()\n";

describe("plainForms", () => {
	it("leaves Python as typed when a name outside ASCII, an unknown module or a script file is in it", () => {
		for (const command of [
			heredoc("import os\nos.ｓystem('git push')"),
			heredoc("import pickle\npickle.loads(b'x')"),
			"python3 <<'EOF' run.py\nprint('git push')\nEOF",
		]) {
			expect(plainForms(command), command).toEqual([command]);
		}
	});

	it("gives the command itself when there is nothing to simplify or something it does not follow", () => {
		for (const command of [
			"git status",
			"echo $(date)",
			"echo `date`",
			"cat <(ls)",
			"echo 'open",
			"p=$(ls); git -C $p log",
			"node <<'EOF'\nrun()\nEOF",
		]) {
			expect(plainForms(command), command).toEqual([command]);
		}
	});

	it("gives one form per value of a loop, and the command itself past sixteen", () => {
		expect(plainForms("for p in a b; do ls $p; done")).toEqual([
			"for p in a b; do ls a; done",
			"for p in a b; do ls b; done",
		]);
		const many = `for p in ${Array.from({ length: 17 }, (_, at) => `d${at}`).join(" ")}; do ls $p; done`;
		expect(plainForms(many)).toEqual([many]);
	});

	it("keeps the code and the paths of a Python edit, and drops its prose", () => {
		const [form] = plainForms(heredoc("p='docs/a.md'\nopen(p,'w').write('run git push now') # why"));
		expect(form).toBe(heredoc('p="docs/a.md"\nopen(p,"").write("") '));
	});

	it("answers in well under a second for a very long command", () => {
		const python = (code: string): string => heredoc(code.repeat(2000));
		const long = [
			python("s=s.replace('a','b').replace(f'{x!r:>{w}}',\"c\")\n"),
			python("x=((#\n"),
			`echo ${"((#<<A ".repeat(20_000)}`,
			"a=b;".repeat(40_000),
			`${"run x;".repeat(20_000)}`,
			`${Array.from({ length: 700 }, (_, at) => `a${at}=b`).join(";")}; ls $a1 $a2 $a3`,
			heredoc(`x=${"f'{".repeat(20_000)}`),
			`for p in ${"a ".repeat(16)}; do ls ${"$p ".repeat(1200)}; done`,
		];
		for (const command of long) {
			// The fastest of up to three: a busy machine can hold up one run, a scan that freezes is slow every time.
			let ms = Number.POSITIVE_INFINITY;
			for (let run = 0; run < 3 && ms >= 1000; run += 1) {
				const start = performance.now();
				plainForms(command);
				ms = Math.min(ms, performance.now() - start);
			}
			expect(ms, command.slice(0, 40)).toBeLessThan(1000);
		}
	}, 60_000);
});

const OPEN = "## Todos\n- [ ] 1. First\n- [ ] 2. Second\n\n## Done when\ncheck: `node ok.mjs`\n";
const git = (cwd: string, ...args: string[]): string =>
	execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd, encoding: "utf8" });

function zeroRun(): Project {
	const p = project(PLAN);
	for (const dir of ["src", "docs", "lanes/a", "lanes/b"]) mkdirSync(join(p.root, dir), { recursive: true });
	writeFileSync(join(p.root, "ok.mjs"), "process.exit(0);\n");
	writeFileSync(join(p.root, "src", "app.py"), "x = 1\n");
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

describe("what stays as it was", () => {
	const judge = (p: Project, command: string): string =>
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

	it("a run that asks reads a command as typed", () => {
		const p = project(PLAN);
		baseStart(p);
		expect(judge(p, "cat > notes.md <<'EOF'\nsee ~/.ssh/config\nEOF")).toContain("refused this call");
	});

	it("a command with more folder changes than it can follow may stand anywhere", () => {
		const p = zeroRun();
		const cds = ["src", "docs", "lanes", "src", "docs"].map((folder) => `false || cd ${folder}`);
		expect(judge(p, `${cds.join("; ")}; false || cd ../../../../..; touch new.txt`)).toContain("did not run");
	});

	it("an interactive shell ignores -n, so the script it is given is read", () => {
		const p = zeroRun();
		writeFileSync(join(p.root, "a.sh"), "git push\n");
		expect(judge(p, "bash -n a.sh")).toBe("");
		expect(judge(p, "bash -in a.sh")).toContain("did not run");
	});
});

describe("zero-touch judges a command in its plain form", () => {
	it("runs ordinary edits and reads whose text only mentions forbidden verbs", () => {
		const p = zeroRun();
		const runs = [
			heredoc(
				`${EDIT}s=s.replace('old','''then \`git push origin main\` and \`npm publish\`\n'''+s)\nopen(p,'w').write(s)`,
			),
			`cat > docs/verdict.md <<'EOF'\n${"The run never does `git push` by itself. ".repeat(20)}\nEOF`,
			'for p in a b; do echo "== $p"; git -C lanes/$p status --short; done',
			"git config user.name",
			"git -C lanes/a config --get user.email; git log -1 --format=%an",
			"sed -n 1,20p docs/environment-variables.md",
		];
		for (const command of runs) {
			writeFileSync(join(p.root, "docs", "environment-variables.md"), "# Variables\n");
			const out = runPreToolUseHook(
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
			expect(out, command).toBe("");
		}
	});
});
