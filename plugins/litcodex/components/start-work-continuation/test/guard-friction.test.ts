// Guard friction during long runs: wait loops and `;` read chains are read as reads, the project's own declared npm
// scripts run under the grants unless they (or a script they call) release, `lit clear` empties the parked list
// without refusing anything, and a full list never stops a call that needs no parking.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { inboxText, loadRun, parseRunWord } from "../src/autopilot.js";
import { parkStep, readAutopilot, updateAutopilot, withWork, workOf } from "../src/autopilot-store.js";
import { runUserPromptSubmitHook } from "../src/codex-hook.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import { assessCommand, type ShellContext } from "../src/shell-tier.js";
import {
	cleanupProjects,
	contextOf,
	outside,
	type Project,
	project,
	promptInput,
	startRun,
} from "./autopilot-fixture.js";

afterEach(cleanupProjects);

const SCRIPTS = {
	test: "vitest run",
	"test:foo": "node ok.mjs",
	foo: "node ok.mjs",
	build: "tsc -b",
	deploy: "node ok.mjs",
	ship: "npm publish --access public",
	tagger: "node ok.mjs",
	posttagger: "git tag v1 && git push --tags",
	indirect: "npm run ship",
	viaAll: "run-s foo ship",
	deep1: "npm run deep2",
	deep2: "npm run deep3",
	deep3: "npm run deep4",
	deep4: "npm run deep5",
	deep5: "node ok.mjs",
	missing: "npm run nowhere",
	elsewhere: "npm --prefix ../other run foo",
	cut: "changeset version",
	bumpy: "node ok.mjs && npm version patch",
	moved: "npm dist-tag add pkg@1 next",
	notes: "gh release create v1",
};

/** A project with `ok.mjs`, `logs/run.log`, `sub/foo-1/`, a package.json with `SCRIPTS`, and `packages/x`. */
function layout(): Project {
	const p = project();
	mkdirSync(join(p.real, "logs"), { recursive: true });
	mkdirSync(join(p.real, "sub", "foo-1"), { recursive: true });
	mkdirSync(join(p.real, "packages", "x"), { recursive: true });
	writeFileSync(join(p.real, "ok.mjs"), "process.exit(0);\n");
	writeFileSync(join(p.real, "logs", "run.log"), "done\n");
	writeFileSync(join(p.real, "package.json"), JSON.stringify({ name: "fixture", scripts: SCRIPTS }));
	writeFileSync(
		join(p.real, "packages", "x", "package.json"),
		JSON.stringify({ name: "x", scripts: { test: "vitest run", foo: "node ../../ok.mjs", ship: "npm publish" } }),
	);
	return p;
}

function ctx(p: Project, extra: Partial<ShellContext> = {}): ShellContext {
	return { cwd: p.real, project: p.real, roots: [p.real], env: p.env, ...extra };
}

const kind = (p: Project, command: string): string => assessCommand(command, ctx(p)).kind;
/** A path as a POSIX shell word: the guard reads a Windows path's backslashes as escapes, as `sh` does. */
const posix = (path: string): string => path.replaceAll("\\", "/");

describe("(a) wait loops and `;` read chains are reads", () => {
	it("a flat until/while loop of reads and sleeps passes", () => {
		const p = layout();
		for (const command of [
			"until grep -q done logs/run.log; do sleep 5; done",
			'until grep -qE "done x|# exit" logs/run.log; do sleep 30; done',
			`until grep -q done ${posix(p.real)}/logs/run.log; do sleep 30; done`,
			"until test -f logs/run.log; do sleep 5; done",
			"while test -f logs/missing.log; do sleep 1; done",
			"until grep -q done logs/run.log 2>/dev/null; do echo waiting; sleep 2; done",
		])
			expect(assessCommand(command, ctx(p)), command).toEqual({ kind: "pass" });
	});

	it("a `;` before a `cd &&` chain of reads passes", () => {
		const p = layout();
		for (const command of [
			`date -u +%H:%M; cd ${posix(p.real)}/sub && ls -d foo-* 2>/dev/null`,
			"cd sub && ls -d foo-* 2>/dev/null",
			"cat ok.mjs; wc -l ok.mjs; ls logs",
		])
			expect(assessCommand(command, ctx(p)), command).toEqual({ kind: "pass" });
	});

	it("a loop that writes, runs a program, redirects to a file, expands, or nests stays parked", () => {
		const p = layout();
		for (const command of [
			"until rm -rf logs; do sleep 1; done",
			"until grep -q x $(cat logs/run.log); do sleep 1; done",
			"until grep -q x `cat logs/run.log`; do sleep 1; done",
			"while true; do echo x > logs/out.txt; done",
			"while true; do echo x >> logs/run.log; done",
			"while true; do node ok.mjs; done",
			"until test -f a; do until test -f b; do sleep 1; done; done",
			"until test -f a; do for f in ok.mjs; do cat $f; done; done",
			"while true; do touch logs/x; done",
			"until git push; do sleep 1; done",
			"while ! grep -q done logs/run.log; do sleep 5; done",
			"until test -f a; do sleep 1 & done",
			"until test -f a; do (cat ok.mjs); done",
		])
			expect(kind(p, command), command).toBe("park");
	});

	it("a loop or chain that reads a secret is refused", () => {
		const p = layout();
		writeFileSync(join(p.real, ".env"), "x\n");
		expect(kind(p, "until grep -q x .env; do sleep 1; done")).toBe("refused");
		expect(kind(p, "while true; do cat .env; sleep 1; done")).toBe("refused");
		expect(kind(p, "date -u; cat .env")).toBe("refused");
	});
});

describe("(b) the project's own declared npm scripts", () => {
	it("npm test with args, a declared script and npm --prefix inside the project run", () => {
		const p = layout();
		for (const command of [
			"npm test -- --watch=false",
			"npm run test:foo -- --grep x",
			"npm run foo",
			"npm run-script foo",
			"npm run foo -- ok.mjs",
			"npm --prefix packages/x test",
			"npm --prefix packages/x run foo",
			"npm run build",
		])
			expect(assessCommand(command, ctx(p)), command).toEqual({ kind: "pass" });
	});

	it("undeclared, release-named, registry, install and outside-folder forms keep parking", () => {
		const p = layout();
		const away = outside(p, "other");
		writeFileSync(join(away, "package.json"), JSON.stringify({ scripts: { test: "vitest" } }));
		for (const command of [
			"npm run",
			"npm run undeclared",
			"npm run deploy",
			"npm install",
			"npm ci",
			"npm exec vitest",
			"npm link",
			"npm publish",
			"npm version patch",
			`npm --prefix ${away} test`,
			"npm run foo -- ../other/x.js",
		])
			expect(kind(p, command), command).toBe("park");
	});

	it("a script whose body, hooks or called scripts release, or cannot be followed, parks", () => {
		const p = layout();
		for (const command of [
			"npm run ship",
			"npm run tagger",
			"npm run indirect",
			"npm run viaAll",
			"npm run deep1",
			"npm run missing",
			"npm run elsewhere",
			"npm run cut",
			"npm run bumpy",
			"npm run moved",
			"npm run notes",
			"npm --prefix packages/x run ship",
		])
			expect(kind(p, command), command).toBe("park");
		// Even the repo's own check names park when their body releases.
		writeFileSync(
			join(p.real, "package.json"),
			JSON.stringify({ scripts: { test: "vitest && npm publish", build: "tsc", postbuild: "git push" } }),
		);
		for (const command of ["npm test", "npm test -- -u", "npm run build"])
			expect(kind(p, command), command).toBe("park");
	});
});

describe("(b) package-manager steps in a script body", () => {
	const BODIES = {
		readsNpm: "npm --version",
		shortRead: "npm -v && node ok.mjs",
		callsCheck: "npm run check:version",
		callsCheck2: "npm run version:check",
		"check:version": "node ok.mjs",
		"version:check": "node ok.mjs",
		viaRegistry: "npm --registry https://registry.example publish",
		yarnNpm: "yarn npm publish",
		pnpmAll: "pnpm -r publish",
		unlistedFlag: "npm --foo bar publish",
		quiet: "npm --silent publish",
		quoted: "npm 'version' patch",
		commits: "git commit -am wip",
		resets: "git reset --hard",
		cleans: "git clean -fdx",
		configures: "git config user.name x",
	};

	it("a version read or a check script named after versions runs; a release subcommand anywhere in the step parks", () => {
		const p = layout();
		writeFileSync(join(p.real, "package.json"), JSON.stringify({ scripts: BODIES }));
		// The script names avoid the release-name filter, which judges the typed name before any body.
		for (const name of ["readsNpm", "shortRead", "callsCheck", "callsCheck2"])
			expect(assessCommand(`npm run ${name}`, ctx(p)), name).toEqual({ kind: "pass" });
		for (const name of [
			"viaRegistry",
			"yarnNpm",
			"pnpmAll",
			"unlistedFlag",
			"quiet",
			"quoted",
			"commits",
			"resets",
			"cleans",
			"configures",
		]) {
			const verdict = assessCommand(`npm run ${name}`, ctx(p));
			expect(verdict.kind, name).toBe("park");
			if (verdict.kind === "park") expect(verdict.tier, name).toBe("X");
		}
	});
});

describe("(e) date", () => {
	it("plain date with -u, -R or a +format is a read; setting the clock is not", () => {
		const p = layout();
		for (const command of ["date", "date -u", "date -R", "date +%s", "date -u +%Y-%m-%dT%H:%M:%SZ"])
			expect(assessCommand(command, ctx(p)), command).toEqual({ kind: "pass" });
		for (const command of ["date -s 10:00", "date 0101000026", "date --set=10:00"])
			expect(kind(p, command), command).toBe("park");
	});
});

function bash(p: Project, command: string): string {
	return runPreToolUseHook(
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
}

function reason(out: string): string {
	const parsed = JSON.parse(out) as { hookSpecificOutput: { permissionDecisionReason: string } };
	return parsed.hookSpecificOutput.permissionDecisionReason;
}

const answer = (p: Project, prompt: string, turn = "u1"): string =>
	contextOf(runUserPromptSubmitHook(promptInput(p.root, prompt, "s1", turn), p.options));

const steps = (p: Project) => workOf(readAutopilot(p.root), "w1", "codex:s1").steps;

/** Fill the X list (16) and the held list (32) through the guard, and the B list (32) through the store. */
function fillLists(p: Project): void {
	for (let index = 0; index < 17; index += 1) bash(p, `git push origin b${index}`);
	for (let index = 0; index < 33; index += 1) bash(p, `cat "$HOME"/held-${index}.txt`);
	updateAutopilot(p.root, (file) => {
		let work = workOf(file, "w1", "codex:s1");
		for (let index = 0; index < 33; index += 1)
			work = parkStep(
				work,
				{ command: `touch b-${index}`, cwd: p.real, tier: "B", held: null, outward: false, row: "1" },
				`at-${index}`,
			).work;
		return { next: withWork(file, "w1", work), result: undefined };
	});
}

describe("(c) lit clear", () => {
	it("is parsed only as the whole prompt, in English and Korean", () => {
		expect(parseRunWord("lit clear")).toEqual({ kind: "clear" });
		expect(parseRunWord("  lit 비우기 ")).toEqual({ kind: "clear" });
		expect(parseRunWord("lit clear now")).toBeNull();
		expect(parseRunWord("please lit clear")).toBeNull();
	});

	it("drops this session's parked and held steps, refuses none and resets the full-list count", () => {
		const p = layout();
		startRun(p);
		fillLists(p);
		expect(steps(p).length).toBeGreaterThan(0);
		expect(workOf(readAutopilot(p.root), "w1", "codex:s1").overflow).toBeGreaterThan(0);
		const reply = answer(p, "lit clear");
		expect(reply).toContain("`lit clear` cleared");
		expect(reply).toContain("none ran and none is refused");
		const work = workOf(readAutopilot(p.root), "w1", "codex:s1");
		expect(work.steps).toEqual([]);
		expect(work.refused).toEqual([]);
		expect(work.overflow).toBe(0);
		expect(work.snapshot).toBeNull();
		// Not refused: the same command parks again instead of being turned away as denied.
		const again = reason(bash(p, "git push origin b0"));
		expect(again).toContain("parked this call");
		expect(again).not.toContain("lit deny");
	});

	it("with nothing parked says it cleared nothing", () => {
		const p = layout();
		startRun(p);
		expect(answer(p, "lit 비우기")).toContain("`lit clear` cleared 0 parked steps");
	});

	it("lit deny still refuses what it drops", () => {
		const p = layout();
		startRun(p);
		bash(p, "git push origin main");
		answer(p, "lit deny");
		expect(reason(bash(p, "git push origin main"))).toContain("answered `lit deny`");
	});

	it("is named next to lit deny in the inbox and in the full-list refusal", () => {
		const p = layout();
		startRun(p);
		fillLists(p);
		const run = loadRun(p.root, "s1");
		expect(run).not.toBeNull();
		if (run === null) return;
		const inbox = inboxText(run, readAutopilot(p.root));
		expect(inbox).toContain("`lit deny` drops every parked step");
		expect(inbox.indexOf("`lit clear`")).toBeGreaterThan(inbox.indexOf("`lit deny`"));
		expect(reason(bash(p, "git push origin b99"))).toContain("`lit clear`");
	});
});

describe("(d) full lists stop only calls that need parking", () => {
	it("reads, tests, declared scripts, wait loops and `;` read chains still run", () => {
		const p = layout();
		startRun(p);
		fillLists(p);
		for (const command of [
			"cat ok.mjs",
			"ls logs",
			"git status",
			"node ok.mjs",
			"npm test",
			"npm run foo",
			"until test -f logs/run.log; do sleep 1; done",
			"date -u +%H:%M; cd sub && ls -d foo-*",
		])
			expect(bash(p, command), command).toBe("");
		expect(reason(bash(p, "git push origin late"))).toContain("already wait for the user's OK");
	});
});
