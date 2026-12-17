// The start-work guard reads a shell line by what it does: globs that only feed readers, a `$` with nothing to
// expand, flat read loops and `cd` chains. Local file steps inside the grants run without asking and are logged.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { readAutopilot, workOf } from "../src/autopilot-store.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import { assessCommand, type ShellContext } from "../src/shell-tier.js";
import { cleanupProjects, outside, type Project, project, startRun } from "./autopilot-fixture.js";

afterEach(cleanupProjects);

/** A project with `src/a.mjs`, `src/b.mjs`, `src/lib/`, `ok.mjs` and a `.env` that must never be read. */
function layout(): Project {
	const p = project();
	mkdirSync(join(p.real, "src", "lib"), { recursive: true });
	for (const file of ["src/a.mjs", "src/b.mjs", "ok.mjs", ".env"]) writeFileSync(join(p.real, file), "x\n");
	return p;
}

function ctx(p: Project, extra: Partial<ShellContext> = {}): ShellContext {
	return { cwd: p.real, project: p.real, roots: [p.real], env: p.env, ...extra };
}

const READS = [
	"ls src/ src/*/ && wc -l src/*.mjs",
	"grep -rln export src --include=*.mjs --include=*.js",
	"grep -E 'a|b$' src/a.mjs",
	'grep -E "end$" src/a.mjs',
	'rg "^$" src',
	"cat src/a.mjs; wc -l src/a.mjs",
	"cat src/a.mjs || true",
	'for f in src/a.mjs ok.mjs; do wc -l "$f"; done',
	// biome-ignore lint/suspicious/noTemplateCurlyInString: a shell brace form the loop reader substitutes
	"for f in src/*.mjs; do head -1 ${f}; done",
	"wc -l src/*.mjs | sort -n | tail -3",
	"find src -name '*.mjs' -newer ok.mjs",
	"cd src && ls *.mjs",
	"ls src/[ab].mjs src/?.mjs",
	"cat src/*.zz",
];

const STILL_PARKED = [
	"rm src/*.mjs",
	"touch src/*.mjs",
	"sed -i s/x/y/ src/*.mjs",
	'for f in src/*; do rm "$f"; done',
	'for b in main; do git push origin "$b"; done',
	"for f in src/*.mjs; do cat $f > ../out.txt; done",
	'cat "$(echo src/a.mjs)"',
	'echo "x`id`"',
	"ls $HOME",
	// biome-ignore lint/suspicious/noTemplateCurlyInString: a literal brace form the guard must keep parking
	"echo ${PATH}",
	"cat $'src/a.mjs'",
	"ls src; git push",
	"ls src/* > ../list.txt",
	"git push origin main",
	"npm publish",
];

describe("reads pass by meaning", () => {
	it("globs feeding readers, a literal `$`, read loops and `cd &&` chains pass", () => {
		const p = layout();
		for (const command of READS) expect(assessCommand(command, ctx(p)), command).toEqual({ kind: "pass" });
	});

	it("a glob that feeds a writer, an expansion that could run code, and tier X still park", () => {
		const p = layout();
		for (const command of STILL_PARKED) expect(assessCommand(command, ctx(p)).kind, command).toBe("park");
	});

	it("a glob that matches a secret file is refused, as the typed name is", () => {
		const p = layout();
		for (const command of ["cat .e*", "ls src; cat .en?", "head -1 .[e]nv"])
			expect(assessCommand(command, ctx(p)).kind, command).toBe("refused");
	});

	it("a glob matching a name that starts with `-` stays unread, so it cannot smuggle an option in", () => {
		const p = layout();
		writeFileSync(join(p.real, "src", "--pre=sh"), "x\n");
		const inSrc = ctx(p, { cwd: join(p.real, "src") });
		expect(assessCommand("rg x *", inSrc)).toMatchObject({ kind: "park", held: expect.stringContaining("glob") });
		expect(assessCommand("rg x *.mjs", inSrc)).toEqual({ kind: "pass" });
	});
});

describe("a `cd` is followed only through `&&`", () => {
	it("after `;` or `||` the next step is checked from both folders", () => {
		const p = layout();
		const narrow = ctx(p, { roots: [join(p.real, "src")] });
		expect(assessCommand("cd src && touch x.txt", narrow)).toMatchObject({ kind: "pass" });
		for (const command of ["cd src; touch x.txt", "cd src || touch x.txt"])
			expect(assessCommand(command, narrow), command).toMatchObject({ kind: "park", tier: "B" });
		// A `||` before the `cd` may skip it too; the reader beside it makes the step [X], as any mixed line is.
		expect(assessCommand("true || cd src && touch x.txt", narrow)).toMatchObject({ kind: "park" });
	});

	it("more than three unsure `cd` steps hold the command", () => {
		const p = layout();
		expect(assessCommand("cd src; cd lib; cd ..; cd ..; ls", ctx(p))).toMatchObject({ kind: "park", tier: "X" });
	});
});

describe("a read-only check in a package folder runs like the same call made there", () => {
	/** `pkg/` and `../elsewhere/` each hold a `package.json`; `tools/x.sh` is a shell script inside the project. */
	function packages(): Project {
		const p = layout();
		mkdirSync(join(p.real, "pkg"));
		mkdirSync(join(p.real, "tools"));
		writeFileSync(join(p.real, "pkg", "package.json"), "{}\n");
		writeFileSync(join(p.real, "tools", "x.sh"), "echo ok\n");
		writeFileSync(join(outside(p, "elsewhere"), "package.json"), "{}\n");
		return p;
	}

	it("`npm --prefix <folder>` with that folder's own test, check or build script passes", () => {
		const p = packages();
		for (const command of [
			"npm --prefix pkg run check",
			"npm --prefix pkg test",
			"npm --prefix=pkg run typecheck",
			"npm --prefix pkg run lint",
			"npm --prefix ./pkg run build",
			"bash tools/x.sh",
			"sh tools/x.sh",
		])
			expect(assessCommand(command, ctx(p)), command).toEqual({ kind: "pass" });
	});

	it("a release script, a registry verb, a folder outside the roots or without a package.json still parks", () => {
		const p = packages();
		for (const command of [
			"npm --prefix pkg run release",
			"npm --prefix pkg publish",
			"npm --prefix pkg version patch",
			"npm --prefix pkg run start",
			"npm --prefix pkg install",
			"npm --prefix ../elsewhere test",
			"npm --prefix=../elsewhere test",
			"npm --prefix src test",
			"npm --prefix missing test",
			"npm --prefix pkg --prefix ../elsewhere test",
			"npm --prefix",
		])
			expect(assessCommand(command, ctx(p)).kind, command).toBe("park");
	});

	it("a shell with inline code, with no script, or with a script that is not there is held or parked", () => {
		const p = packages();
		for (const command of ["bash -c 'x'", "bash", "sh", "zsh", "bash -x", "zsh missing.sh"])
			expect(assessCommand(command, ctx(p)).kind, command).toBe("park");
		expect(assessCommand("bash", ctx(p))).toMatchObject({ held: expect.any(String) });
	});

	it("a shell with any option before its script parks, an upper-case cluster too; the bare script passes", () => {
		const p = packages();
		mkdirSync(join(p.real, "tools"), { recursive: true });
		writeFileSync(join(p.real, "tools", "a.sh"), "echo hi\n");
		for (const command of [
			"bash -Bs tools/a.sh",
			"bash -S tools/a.sh",
			"sh -Cs tools/a.sh",
			"zsh -x tools/a.sh",
			"bash --norc tools/a.sh",
		])
			expect(assessCommand(command, ctx(p)).kind, command).toBe("park");
		expect(assessCommand("bash tools/a.sh", ctx(p)).kind).toBe("pass");
	});
});

describe("local file steps run unasked and are logged", () => {
	it("touch, mkdir, cp and mv onto new paths inside the grants pass and are marked local", () => {
		const p = layout();
		for (const command of ["touch fresh.txt", "mkdir -p build/x", "cp src/a.mjs src/c.mjs", "mv src/b.mjs src/d.mjs"])
			expect(assessCommand(command, ctx(p)), command).toEqual({ kind: "pass", local: true });
		expect(assessCommand("cat src/a.mjs", ctx(p))).toEqual({ kind: "pass" });
	});

	it("the guard records each one in the run's autopilot state and lets it run", () => {
		const p = layout();
		startRun(p);
		const out = runPreToolUseHook(
			{
				hook_event_name: "PreToolUse",
				session_id: "s1",
				turn_id: "t",
				cwd: p.real,
				tool_name: "Bash",
				tool_input: { command: "mkdir -p out && touch out/fresh.txt" },
			},
			p.options,
		);
		expect(out).toBe("");
		const work = workOf(readAutopilot(p.root), "w1", "codex:s1");
		expect(work.unasked).toEqual([
			{ command: "mkdir -p out && touch out/fresh.txt", cwd: p.real, at: expect.any(String) },
		]);
		expect(work.steps).toEqual([]);
	});

	it("outside the grants they still park as B, and `git add` keeps its tier", () => {
		const p = layout();
		const narrow = ctx(p, { roots: [join(p.real, "src")] });
		for (const command of ["touch fresh.txt", "git add ok.mjs"])
			expect(assessCommand(command, narrow), command).toMatchObject({ kind: "park", tier: "B" });
	});
});
