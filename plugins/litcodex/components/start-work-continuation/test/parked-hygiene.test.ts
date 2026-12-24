// The parked list stays tidy: a parked step nobody asked for again in 12 hours expires and frees its slot, an answer to
// a list shown more than 30 minutes ago runs nothing and shows the list as it is now (unless it holds only pushes and tags
// that would do what they did then), a failed step stops only the later
// steps parked in the same turn, and `node --check <file>` (or `-c`) is a read of that file that runs unasked.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { sealSnapshot } from "../src/autopilot-seal.js";
import {
	autopilotPathFor,
	parkStep,
	readAutopilot,
	updateAutopilot,
	withWork,
	workOf,
} from "../src/autopilot-store.js";
import { runStopHook, runUserPromptSubmitHook } from "../src/codex-hook.js";
import { readLifecycleState, statePathFor } from "../src/lifecycle-store.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import {
	startRun as baseStart,
	cleanupProjects,
	contextOf,
	PLAN,
	type Project,
	project,
	promptInput,
} from "./autopilot-fixture.js";

afterEach(cleanupProjects);

const TWO_ROWS = "## Todos\n- [ ] 1. First\n- [ ] 2. Second\n";
const HOUR = 60 * 60 * 1000;
const posix = (path: string): string => path.replaceAll("\\", "/");
const posixOnly = it.skipIf(process.platform === "win32");

function startRun(p: Project): void {
	const plan = join(p.root, ".litcodex", "plans", "plan.md");
	const wanted = readFileSync(plan, "utf8");
	writeFileSync(plan, PLAN, "utf8");
	baseStart(p, "s1");
	writeFileSync(plan, wanted, "utf8");
}

function bash(p: Project, command: string, turn = "t"): string {
	return runPreToolUseHook(
		{
			hook_event_name: "PreToolUse",
			session_id: "s1",
			turn_id: turn,
			cwd: p.real,
			tool_name: "Bash",
			tool_input: { command },
		},
		p.options,
	);
}

function parked(p: Project, command: string, turn = "t"): void {
	expect(bash(p, command, turn), command).toContain("parked this call");
}

function drawInbox(p: Project): string {
	for (let turn = 1; turn <= 4; turn += 1) {
		const out = runStopHook({
			hook_event_name: "Stop",
			session_id: "s1",
			turn_id: `inbox-${turn}-${Math.random()}`,
			transcript_path: null,
			cwd: p.root,
			model: "gpt",
			permission_mode: "default",
			stop_hook_active: false,
		});
		if (out.includes('"systemMessage"')) return (JSON.parse(out) as { systemMessage: string }).systemMessage;
	}
	throw new Error("the inbox was never drawn");
}

function answer(p: Project, prompt: string, turn = "u1"): string {
	return contextOf(runUserPromptSubmitHook(promptInput(p.root, prompt, "s1", turn), p.options));
}

function work(p: Project) {
	return workOf(readAutopilot(p.root), "w1", "codex:s1");
}

function storeB(p: Project, command: string, at: string): void {
	updateAutopilot(p.root, (file) => {
		const next = parkStep(
			workOf(file, "w1", "codex:s1"),
			{ command, cwd: p.real, tier: "B", held: null, outward: false, row: "1" },
			at,
		).work;
		return { next: withWork(file, "w1", next), result: undefined };
	});
}

function outsideDir(p: Project, name: string): string {
	const path = join(p.real, "..", name);
	mkdirSync(path, { recursive: true });
	return realpathSync(path);
}

describe("a parked step nobody asked for again in 12 hours expires", () => {
	it("drops the old step on load, counts it, and keeps the fresh one", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		storeB(p, "touch old.txt", new Date(Date.now() - 13 * HOUR).toISOString());
		storeB(p, "touch new.txt", new Date(Date.now() - HOUR).toISOString());
		const now = work(p);
		expect(now.steps.map((step) => step.command)).toEqual(["touch new.txt"]);
		expect(now.expired).toBe(1);
	});

	it("a step asked for again inside the 12 hours stays", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		storeB(p, "touch again.txt", new Date(Date.now() - 11 * HOUR).toISOString());
		storeB(p, "touch again.txt", new Date(Date.now() - HOUR).toISOString());
		const step = work(p).steps[0];
		expect(step?.last_seen).toBeDefined();
		// Parked 13 hours ago, last asked for an hour ago: it stays.
		updateAutopilot(p.root, (file) => {
			const current = workOf(file, "w1", "codex:s1");
			const aged = current.steps.map((item) => ({
				...item,
				parked_at: new Date(Date.now() - 13 * HOUR).toISOString(),
			}));
			return { next: withWork(file, "w1", { ...current, steps: aged }), result: undefined };
		});
		expect(work(p).steps.map((item) => item.command)).toEqual(["touch again.txt"]);
		expect(work(p).expired ?? 0).toBe(0);
	});
});

describe("an answer to a list shown more than 30 minutes ago runs nothing", () => {
	posixOnly("shows the list again, and the next answer runs it", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		storeB(p, "touch one.txt", new Date().toISOString());
		drawInbox(p);
		listIsOld(p);
		const reply = answer(p, "lit approve");
		expect(reply).toContain("ran nothing");
		expect(reply).toContain("the list you saw is more than 30 minutes old");
		expect(reply).toContain("touch one.txt");
		expect(existsSync(join(p.root, "one.txt"))).toBe(false);
		answer(p, "lit approve", "u2");
		expect(existsSync(join(p.root, "one.txt"))).toBe(true);
	});

	const tagRun = (): Project => {
		const p = project(TWO_ROWS);
		git(p, "init", "-q", "-b", "main");
		git(p, "commit", "-q", "--allow-empty", "-m", "one");
		git(p, "remote", "add", "origin", join(p.real, "..", "one.git"));
		startRun(p);
		parked(p, "git tag v9");
		drawInbox(p);
		return p;
	};

	posixOnly("a list of tags and pushes runs when nothing they would mark or send changed", () => {
		const p = tagRun();
		listIsOld(p);
		answer(p, "lit approve x");
		expect(git(p, "tag")).toBe("v9");
	});

	posixOnly("it is shown again when a commit was made or the remote address changed since", () => {
		for (const change of [
			["commit", "-q", "--allow-empty", "-m", "two"],
			["remote", "set-url", "origin", "/nowhere/two.git"],
		]) {
			const p = tagRun();
			listIsOld(p);
			git(p, ...change);
			expect(answer(p, "lit approve x")).toContain("git tag v9");
			expect(git(p, "tag")).toBe("");
			answer(p, "lit approve x", "u2");
			expect(git(p, "tag")).toBe("v9");
		}
	});

	posixOnly("it is shown again when a step was parked since, or when another step in it runs code", () => {
		const p = tagRun();
		parked(p, "git tag v10");
		listIsOld(p);
		answer(p, "lit approve x");
		expect(git(p, "tag")).toBe("");
		const other = tagRun();
		const file = `${posix(outsideDir(other, "zz-old"))}/a.txt`;
		parked(other, `touch ${file}`);
		drawInbox(other);
		listIsOld(other);
		answer(other, "lit approve x");
		expect([git(other, "tag"), existsSync(file)]).toEqual(["", false]);
	});
});

/** The list on screen, as if it had been shown 31 minutes ago. */
function listIsOld(p: Project): void {
	updateAutopilot(p.root, (file) => {
		const current = workOf(file, "w1", "codex:s1");
		if (current.snapshot === null) throw new Error("no list was drawn");
		const aged = { ...current.snapshot, shown_at: new Date(Date.now() - 31 * 60 * 1000).toISOString() };
		sealSnapshot(p.root, "w1", aged);
		return { next: withWork(file, "w1", { ...current, snapshot: aged }), result: undefined };
	});
}

function git(p: Project, ...args: string[]): string {
	return execFileSync("git", ["-c", "user.email=t@t.invalid", "-c", "user.name=t", ...args], {
		cwd: p.real,
		encoding: "utf8",
	}).trim();
}

describe("a step parked again after its script changed", () => {
	const changed = "process.exit(0); // changed, and longer than before\n";

	posixOnly("runs on the answer to the first list that shows it", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		writeFileSync(join(p.root, "go.mjs"), "process.exit(0);\n");
		const file = `${posix(outsideDir(p, "zz-again"))}/a.txt`;
		parked(p, `touch ${file} && node go.mjs`);
		writeFileSync(join(p.root, "go.mjs"), changed);
		expect(bash(p, `touch ${file} && node go.mjs`)).toContain("already parked");
		drawInbox(p);
		answer(p, "lit approve x");
		expect(existsSync(file)).toBe(true);
	});

	posixOnly("is shown once more when the list on screen still had the old script", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		writeFileSync(join(p.root, "go.mjs"), "process.exit(0);\n");
		const file = `${posix(outsideDir(p, "zz-shown"))}/a.txt`;
		parked(p, `touch ${file} && node go.mjs`);
		drawInbox(p);
		writeFileSync(join(p.root, "go.mjs"), changed);
		bash(p, `touch ${file} && node go.mjs`);
		expect(answer(p, "lit approve x")).toContain("node go.mjs");
		expect(existsSync(file)).toBe(false);
		answer(p, "lit approve x", "u2");
		expect(existsSync(file)).toBe(true);
	});
});

describe("a finished run", () => {
	const close = (command: string): string | undefined => {
		const p = project("## Todos\n- [ ] 1. First\n");
		startRun(p);
		parked(p, command);
		writeFileSync(join(p.root, ".litcodex", "plans", "plan.md"), "## Todos\n- [x] 1. First\n");
		drawInbox(p);
		return readLifecycleState(p.root)?.works["w1"]?.status;
	};

	it("closes when only a plain remote read, or a step no answer can run, is still parked", () => {
		for (const command of ["git fetch", "git fetch origin main", "npm view x version", "echo $(date)"])
			expect([command, close(command)]).toEqual([command, "completed"]);
	});

	it("stays open for a push, or a fetch that writes a branch or names a program", () => {
		for (const command of [
			"git push",
			"git fetch origin a:b",
			"git fetch --upload-pack=./x origin",
			"git fetch && git push",
		])
			expect([command, close(command)]).toEqual([command, "active"]);
	});
});

describe("a failed step stops only the later steps parked in the same turn", () => {
	posixOnly("the same turn's next step stays parked; another turn's step still runs", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const out = outsideDir(p, "zz-turns");
		parked(p, `rm ${posix(out)}/missing.txt`, "turn-a");
		parked(p, `touch ${posix(out)}/a2.txt`, "turn-a");
		parked(p, `touch ${posix(out)}/b.txt`, "turn-b");
		drawInbox(p);
		const reply = answer(p, "lit approve x");
		expect(reply).toContain(`Failed \`rm ${posix(out)}/missing.txt\``);
		expect(reply).toContain("an earlier step parked in the same turn failed");
		expect(existsSync(join(out, "a2.txt"))).toBe(false);
		expect(existsSync(join(out, "b.txt"))).toBe(true);
		// The failed step stays parked with its last result; the held-back one stays parked untried.
		expect(work(p).steps.map((step) => [step.command, step.last_result])).toEqual([
			[`rm ${posix(out)}/missing.txt`, "exited 1"],
			[`touch ${posix(out)}/a2.txt`, undefined],
		]);
	});

	posixOnly("names every failed step when steps of two turns fail", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const out = outsideDir(p, "zz-two-fail");
		parked(p, `rm ${posix(out)}/gone-a.txt`, "turn-a");
		parked(p, `rm ${posix(out)}/gone-b.txt`, "turn-b");
		drawInbox(p);
		const reply = answer(p, "lit approve x");
		expect(reply).toContain(`Failed \`rm ${posix(out)}/gone-a.txt\``);
		expect(reply).toContain(`Failed \`rm ${posix(out)}/gone-b.txt\``);
	});
});

describe("an approved step runs once at most", () => {
	posixOnly("also when the run record cannot be saved before or after it", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const step = `touch ${posix(outsideDir(p, "zz-once"))}/a.txt && node go.mjs`;
		const lock = `${autopilotPathFor(p.root)}.lock`;
		const later = Date.now() / 1000 + 3600;
		// The step itself makes the record busy, so what it did cannot be saved after it.
		writeFileSync(
			join(p.root, "go.mjs"),
			`import { appendFileSync, utimesSync, writeFileSync } from "node:fs";
appendFileSync("runs.txt", "x");
writeFileSync(${JSON.stringify(lock)}, "another hook");
utimesSync(${JSON.stringify(lock)}, ${later}, ${later});
`,
		);
		const marks = join(p.root, "runs.txt");
		const runs = (): string => (existsSync(marks) ? readFileSync(marks, "utf8") : "");
		parked(p, step);
		drawInbox(p);
		writeFileSync(lock, "another hook");
		utimesSync(lock, later, later);
		expect(answer(p, "lit approve x")).toContain("ran nothing");
		expect(runs()).toBe("");
		rmSync(lock);
		const reply = answer(p, "lit approve x", "u2");
		expect(reply).toContain("could not save this answer");
		expect(reply).toContain(`Ran \`${step}\``);
		expect(runs()).toBe("x");
		rmSync(lock);
		expect(work(p).steps).toEqual([]);
		answer(p, "lit approve x", "u3");
		expect(runs()).toBe("x");
	});

	posixOnly("a step another hook parks meanwhile stays on the list, after the ones that did not run", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const out = outsideDir(p, "zz-meanwhile");
		const state = JSON.stringify(autopilotPathFor(p.root));
		// Stands for another hook: it adds one step to the stored list while the approved step runs.
		writeFileSync(
			join(p.root, "lane.mjs"),
			`import { readFileSync, writeFileSync } from "node:fs";
const file = JSON.parse(readFileSync(${state}, "utf8"));
const step = { id: "p-lane", command: "git push origin lane", cwd: process.cwd(), tier: "X", held: null, outward: true };
file.works.w1.steps.push({ ...step, row: null, asked: 1, parked_at: new Date().toISOString() });
writeFileSync(${state}, JSON.stringify(file));
`,
		);
		parked(p, `rm ${posix(out)}/missing.txt`, "turn-a");
		parked(p, `touch ${posix(out)}/b.txt && node lane.mjs`, "turn-b");
		drawInbox(p);
		expect(answer(p, "lit approve x")).toContain("ran 1 of 2 listed [X] steps");
		expect(work(p).steps.map((step) => step.command)).toEqual([
			`rm ${posix(out)}/missing.txt`,
			"git push origin lane",
		]);
	});

	posixOnly("a cancel typed in another session while a step runs stops the next step and brings none back", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const out = outsideDir(p, "zz-cancelled");
		parked(p, `touch ${posix(out)}/a.txt && node cancel.mjs`, "turn-a");
		parked(p, `touch ${posix(out)}/b.txt`, "turn-b");
		drawInbox(p);
		// The first step puts the files in place that a cancel from another session leaves, taken from a real one.
		const files = [statePathFor(p.root), autopilotPathFor(p.root)];
		const open = files.map((file) => readFileSync(file, "utf8"));
		contextOf(runUserPromptSubmitHook(promptInput(p.root, "lit cancel", "s2", "c1"), p.options));
		const closed = files.map((file) => [file, readFileSync(file, "utf8")]);
		files.forEach((file, index) => {
			writeFileSync(file, open[index] ?? "", "utf8");
		});
		writeFileSync(
			join(p.root, "cancel.mjs"),
			`import { writeFileSync } from "node:fs";
for (const [file, text] of ${JSON.stringify(closed)}) writeFileSync(file, text);
`,
		);
		const reply = answer(p, "lit approve x");
		expect(reply).toContain("This run was ended while the approved steps ran");
		expect(reply).toContain("ran 1 of 2 listed [X] steps");
		expect(reply).toContain("do no further row of that plan");
		expect(existsSync(join(out, "a.txt"))).toBe(true);
		expect(existsSync(join(out, "b.txt"))).toBe(false);
		expect(work(p).steps).toEqual([]);
	});
});

describe("`node --check <file>` is a read of that file", () => {
	it("runs `node --check` and `node -c` on one file unasked, and stores nothing", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		writeFileSync(join(p.root, "x.mjs"), "export {};\n");
		expect(bash(p, "node --check x.mjs")).toBe("");
		expect(bash(p, "node -c x.mjs")).toBe("");
		expect(work(p).steps).toHaveLength(0);
	});

	it("does not widen into other node forms, and a protected file stays refused", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (const command of ["node --check a.mjs b.mjs", "node --check -e 1", "node -c"]) {
			expect(bash(p, command), command).toContain("parked");
		}
		expect(bash(p, "node --check .env")).toContain("refused");
	});
});
