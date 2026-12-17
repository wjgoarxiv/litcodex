// `lit approve`, `lit approve x`, `lit deny` and `lit cancel` do what they say: the list runs in the order it was
// parked, a step parked after the list the user answered stops the answer and the list is drawn again, a step whose
// file changed since it parked is dropped unrun, `lit deny` counts what it cleared, a word with no run open starts
// nothing, and `lit cancel` takes over a dead holder's lock, empties the inbox and closes the goal of the run.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { nativeGoalObjective } from "../src/autopilot.js";
import { parkStep, readAutopilot, updateAutopilot, withWork, workOf } from "../src/autopilot-store.js";
import { runStopHook, runUserPromptSubmitHook } from "../src/codex-hook.js";
import { readLifecycleState } from "../src/lifecycle-store.js";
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
const posix = (path: string): string => path.replaceAll("\\", "/");

function planFile(p: Project): string {
	return join(p.root, ".litcodex", "plans", "plan.md");
}

/** The store starts a run only on a plan with a final wave; the test's own plan replaces it afterwards. */
function startRun(p: Project, session = "s1"): void {
	const wanted = readFileSync(planFile(p), "utf8");
	writeFileSync(planFile(p), PLAN, "utf8");
	baseStart(p, session);
	writeFileSync(planFile(p), wanted, "utf8");
}

function bash(p: Project, command: string, cwd = p.real): string {
	return runPreToolUseHook(
		{
			hook_event_name: "PreToolUse",
			session_id: "s1",
			turn_id: "t",
			cwd,
			tool_name: "Bash",
			tool_input: { command },
		},
		p.options,
	);
}

function parked(p: Project, command: string): void {
	const out = bash(p, command);
	expect(out, command).toContain("parked this call (tier X");
}

const stop = (p: Project, turn: string) => ({
	hook_event_name: "Stop",
	session_id: "s1",
	turn_id: turn,
	transcript_path: null,
	cwd: p.root,
	model: "gpt",
	permission_mode: "default",
	stop_hook_active: false,
});

function drawInbox(p: Project): string {
	for (let turn = 1; turn <= 4; turn += 1) {
		const out = runStopHook(stop(p, `inbox-${turn}-${Math.random()}`));
		if (out.includes('"systemMessage"')) return (JSON.parse(out) as { systemMessage: string }).systemMessage;
	}
	throw new Error("the inbox was never drawn");
}

function answer(p: Project, prompt: string, turn = "u1", cwd = p.root, session = "s1"): string {
	return contextOf(runUserPromptSubmitHook(promptInput(cwd, prompt, session, turn), p.options));
}

function steps(p: Project) {
	return workOf(readAutopilot(p.root), "w1", "codex:s1").steps;
}

/** Store B steps the way the guard does under a narrower grant (the store always grants the project itself). */
function storeB(p: Project, commands: readonly string[]): void {
	updateAutopilot(p.root, (file) => {
		let work = workOf(file, "w1", "codex:s1");
		for (const command of commands) {
			work = parkStep(
				work,
				{ command, cwd: p.real, tier: "B", held: null, outward: false, row: "1" },
				`${command}-${Math.random()}`,
			).work;
		}
		return { next: withWork(file, "w1", work), result: undefined };
	});
}

function outsideDir(p: Project, name: string): string {
	const path = join(p.real, "..", name);
	mkdirSync(path, { recursive: true });
	return realpathSync(path);
}

/** A pid no process holds: a child that has already exited. */
function deadPid(): number {
	const child = spawnSync(process.execPath, ["--version"], { stdio: "ignore" });
	expect(child.pid).toBeGreaterThan(0);
	return child.pid ?? 0;
}

// A replay runs the parked command through /bin/sh, which a Windows host does not have.
const posixOnly = it.skipIf(process.platform === "win32");

describe("lit approve and lit approve x run in parked order", () => {
	posixOnly("the list shows the steps newest first and an answer runs them in parked order", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const out = outsideDir(p, "zz-order");
		parked(p, `mkdir ${posix(out)}/d`);
		parked(p, `touch ${posix(out)}/d/f.txt`);
		const inbox = drawInbox(p);
		expect(inbox).toContain("newest first (an answer runs them in the order they were parked)");
		expect(inbox).toContain(`1. [X] \`touch ${posix(out)}/d/f.txt\``);
		expect(inbox).toContain(`2. [X] \`mkdir ${posix(out)}/d\``);
		// The touch needs the folder the mkdir makes, so it succeeds only when the oldest step runs first.
		answer(p, "lit approve x");
		expect(existsSync(join(out, "d", "f.txt"))).toBe(true);
		expect(steps(p)).toHaveLength(0);
	});

	posixOnly("an [X] step parked after the shown list: nothing runs and the list is drawn again", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const gone = outsideDir(p, "zz-first");
		const later = outsideDir(p, "zz-later");
		parked(p, `rm -rf ${posix(gone)}`);
		drawInbox(p);
		parked(p, `rm -rf ${posix(later)}`);
		const reply = answer(p, "lit approve x");
		expect(reply).toContain("ran nothing");
		expect(reply).toContain("1 [X] step was parked after the list");
		expect(reply).toContain(`rm -rf ${posix(later)}`);
		expect(existsSync(gone)).toBe(true);
		expect(existsSync(later)).toBe(true);
		expect(steps(p)).toHaveLength(2);
		// The redrawn list is the one the next answer runs, in parked order.
		answer(p, "lit approve x", "u2");
		expect(existsSync(gone)).toBe(false);
		expect(existsSync(later)).toBe(false);
		expect(steps(p)).toHaveLength(0);
	});

	posixOnly("a [B] step parked after the shown list: lit approve runs nothing and redraws", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		storeB(p, ["touch one.txt"]);
		drawInbox(p);
		storeB(p, ["touch two.txt"]);
		const reply = answer(p, "lit approve");
		expect(reply).toContain("1 [B] step was parked after the list");
		expect(existsSync(join(p.root, "one.txt"))).toBe(false);
		answer(p, "lit approve", "u2");
		expect(existsSync(join(p.root, "one.txt"))).toBe(true);
		expect(existsSync(join(p.root, "two.txt"))).toBe(true);
	});

	posixOnly("a step whose named file changed after it parked is dropped unrun and named", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const out = outsideDir(p, "zz-stale");
		writeFileSync(join(out, "a.txt"), "first\n");
		parked(p, `rm -f ${posix(out)}/a.txt`);
		drawInbox(p);
		writeFileSync(join(out, "a.txt"), "changed since\n");
		const reply = answer(p, "lit approve x");
		expect(reply).toContain("dropped 1 step, not run, because a file it names changed after it was parked");
		expect(reply).toContain("a.txt");
		expect(existsSync(join(out, "a.txt"))).toBe(true);
		expect(steps(p)).toHaveLength(0);
	});

	posixOnly("a cp destination that appeared after parking drops the step unrun", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const out = outsideDir(p, "zz-dest");
		writeFileSync(join(out, "src.txt"), "source\n");
		parked(p, `cp ${posix(out)}/src.txt ${posix(out)}/dst.txt`);
		drawInbox(p);
		writeFileSync(join(out, "dst.txt"), "someone else's\n");
		const reply = answer(p, "lit approve x");
		expect(reply).toContain("dropped 1 step, not run");
		expect(readFileSync(join(out, "dst.txt"), "utf8")).toBe("someone else's\n");
	});

	posixOnly("a file changed by an earlier step of the same list does not make a later step stale", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const out = outsideDir(p, "zz-chain");
		writeFileSync(join(out, "a.txt"), "old\n");
		writeFileSync(join(out, "b.txt"), "new\n");
		parked(p, `cp ${posix(out)}/b.txt ${posix(out)}/a.txt`);
		parked(p, `rm -f ${posix(out)}/a.txt`);
		drawInbox(p);
		const reply = answer(p, "lit approve x");
		expect(reply).not.toContain("dropped");
		expect(existsSync(join(out, "a.txt"))).toBe(false);
		expect(steps(p)).toHaveLength(0);
	});
});

describe("lit deny counts what it cleared", () => {
	it("two steps, one step and none, each with the right plural", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		parked(p, "git push origin one");
		parked(p, "git push origin two");
		expect(answer(p, "lit deny")).toContain("`lit deny` cleared 2 parked steps");
		parked(p, "git push origin three");
		expect(answer(p, "lit deny", "u2")).toContain("`lit deny` cleared 1 parked step;");
		expect(answer(p, "lit deny", "u3")).toContain("`lit deny` cleared 0 parked steps");
	});
});

describe("an answer word with no run open starts nothing", () => {
	it.each([
		["lit approve", "`lit approve` ran nothing: nothing is parked"],
		["lit approve x", "`lit approve x` ran nothing: nothing is parked"],
		["lit deny", "`lit deny` cleared 0 parked steps"],
	])("%s says in one line that no run is open", (word, line) => {
		const p = project(TWO_ROWS);
		const reply = answer(p, word);
		expect(reply).toContain("no start-work run is open in this session");
		expect(reply).toContain(line);
		expect(readLifecycleState(p.root)).toBeNull();
		expect(existsSync(join(p.root, ".litcodex", "start-work"))).toBe(false);
	});
});

describe("lit cancel closes the run", () => {
	it("takes over a dead holder's lock after about a second; a live holder still gets busy", () => {
		const dead = project(TWO_ROWS);
		startRun(dead);
		const lock = join(dead.root, ".litcodex/start-work/state.json.lock");
		writeFileSync(lock, JSON.stringify({ token: "x", createdAt: Date.now() - 2_000, pid: deadPid() }));
		expect(answer(dead, "lit cancel")).toContain("cancelled w1");
		expect(readLifecycleState(dead.root)?.works["w1"]?.status).toBe("abandoned");
		const live = project(TWO_ROWS);
		startRun(live);
		writeFileSync(
			join(live.root, ".litcodex/start-work/state.json.lock"),
			JSON.stringify({ token: "x", createdAt: Date.now() - 2_000, pid: process.pid }),
		);
		expect(answer(live, "lit cancel")).toContain("held the start-work state lock");
		expect(readLifecycleState(live.root)?.works["w1"]?.status).toBe("active");
	});

	it("empties the inbox and says in one line what it closed", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		parked(p, "git push origin one");
		parked(p, "git push origin two");
		const reply = answer(p, "lit cancel");
		expect(reply).toContain(
			"LitCodex start-work cancelled w1 (plan): the run is abandoned, its guard is off and 2 parked steps were cleared, none ran.",
		);
		expect(steps(p)).toHaveLength(0);
	});

	it("finds the run from a nested folder and from another session", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const deep = join(p.root, "src", "deep");
		mkdirSync(deep, { recursive: true });
		expect(answer(p, "lit cancel", "u1", deep, "s2")).toContain("cancelled w1");
		expect(readLifecycleState(p.root)?.works["w1"]?.status).toBe("abandoned");
	});

	it("with nothing open, says where it looked", () => {
		const p = project(TWO_ROWS);
		const reply = answer(p, "lit cancel");
		expect(reply).toContain("no start-work in progress");
		expect(reply).toContain(`looked in ${p.real} and the folders above it`);
	});

	it("closes the goal: native goal LitCodex armed for the run", () => {
		const p = project(`goal: native\n${TWO_ROWS}`);
		startRun(p);
		const reply = answer(p, "lit cancel");
		const objective = nativeGoalObjective({ work: { plan_name: "plan" } as never });
		expect(reply).toContain("get_goal");
		expect(reply).toContain(JSON.stringify(objective));
		expect(reply).toContain("/goal clear");
		const plain = project(TWO_ROWS);
		startRun(plain);
		expect(answer(plain, "lit cancel")).not.toContain("get_goal");
	});
});
