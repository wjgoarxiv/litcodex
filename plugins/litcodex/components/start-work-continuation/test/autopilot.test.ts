// The start-work autopilot: turn-end decisions, parked steps, the inbox and its answers, the run charter, the native
// goal opt-in and the tier table. Scenario ids (S-A1-01 …, S-SEC-01 …) name the family acceptance list.

import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmdirSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
	ANSWER_MAX_CHARS,
	CHECK_CAP_MS,
	checkArgv,
	checkStart,
	driveStop,
	INBOX_MAX_CHARS,
	inboxText,
	loadRun,
	parseRunWord,
	REPLAY_BUDGET_MS,
	runWithLimit,
} from "../src/autopilot.js";
import { parkStep, readAutopilot, updateAutopilot, withWork, workOf } from "../src/autopilot-store.js";
import { runStopHook, runUserPromptSubmitHook } from "../src/codex-hook.js";
import { readLifecycleState } from "../src/lifecycle-store.js";
import { readPlanFacts } from "../src/plan-rows.js";
import { runPreToolUseFallback, runPreToolUseHook, uncheckedDecision } from "../src/pre-tool-hook.js";
import { assessCommand, parkedTier, type ShellContext } from "../src/shell-tier.js";
import {
	startRun as baseStart,
	boundaryFor,
	cleanupProjects,
	contextOf,
	PLAN,
	type Project,
	pause,
	project,
	promptInput,
} from "./autopilot-fixture.js";

afterEach(cleanupProjects);

/**
 * A path as a POSIX shell word. The guard reads commands the way `sh` does, where a Windows path's backslashes are
 * escapes; forward slashes name the same place there.
 */
const posix = (path: string): string => path.replaceAll("\\", "/");

/** The store only starts a run on a plan with Todos and a final wave; the test's own plan replaces it afterwards. */
function startRun(p: Project): void {
	const wanted = readFileSync(planFile(p), "utf8");
	writePlan(p, PLAN);
	baseStart(p);
	writePlan(p, wanted);
}

const TWO_ROWS = "## Todos\n- [ ] 1. First\n- [ ] 2. Second\n\n## Done when\ncheck: `node check.mjs`\n";
const TICKED = "## Todos\n- [x] 1. First\n- [x] 2. Second\n\n## Done when\ncheck: `node check.mjs`\n";

function planFile(p: Project): string {
	return join(p.root, ".litcodex", "plans", "plan.md");
}

function writePlan(p: Project, text: string): void {
	writeFileSync(planFile(p), text, "utf8");
}

function check(p: Project, body = "process.exit(0);\n"): void {
	writeFileSync(join(p.root, "check.mjs"), body, "utf8");
}

const stop = (p: Project, turn: string, reentry = false, message?: string) => ({
	hook_event_name: "Stop",
	session_id: "s1",
	turn_id: turn,
	transcript_path: null,
	cwd: p.root,
	model: "gpt",
	permission_mode: "default",
	stop_hook_active: reentry,
	...(message === undefined ? {} : { last_assistant_message: message }),
});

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

function denied(out: string): string {
	const parsed = JSON.parse(out) as {
		hookSpecificOutput: { permissionDecision: string; permissionDecisionReason: string };
	};
	expect(parsed.hookSpecificOutput.permissionDecision).toBe("deny");
	return parsed.hookSpecificOutput.permissionDecisionReason;
}

function ctx(p: Project, cwd = p.real, extra: Partial<ShellContext> = {}): ShellContext {
	return { cwd, project: p.real, roots: [p.real], env: p.env, ...extra };
}

function tierOf(p: Project, command: string, cwd = p.real, roots: readonly string[] = [p.real]) {
	return parkedTier(command, ctx(p, cwd, { roots }));
}

function runOf(p: Project) {
	const run = loadRun(p.root, "s1");
	if (run === null) throw new Error("no run");
	return run;
}

function steps(p: Project) {
	return workOf(readAutopilot(p.root), "w1", "codex:s1").steps;
}

function answer(p: Project, prompt: string, turn = "u1"): string {
	return contextOf(runUserPromptSubmitHook(promptInput(p.root, prompt, "s1", turn), p.options));
}

/** Drive plain turn-ends until the inbox is drawn; returns its text. */
function drawInbox(p: Project): string {
	for (let turn = 1; turn <= 4; turn += 1) {
		const out = runStopHook(stop(p, `inbox-${turn}-${Math.random()}`));
		if (out.includes('"systemMessage"')) return (JSON.parse(out) as { systemMessage: string }).systemMessage;
	}
	throw new Error("the inbox was never drawn");
}

/**
 * Store parked steps the way the guard does. The LitCodex store always grants the run's own project, so a B-shaped
 * call never needs parking there; B steps reach the list only from narrower grants, which these stored steps stand in for.
 */
function store(p: Project, commands: readonly string[], tier: "B" | "X" = "B", cwd = p.real): void {
	updateAutopilot(p.root, (file) => {
		let work = workOf(file, "w1", "codex:s1");
		for (const command of commands) {
			work = parkStep(
				work,
				{ command, cwd, tier, held: null, outward: false, row: "1" },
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

// A Windows machine under load needs seconds to start three programs; elsewhere the limit can be short.
const LIMIT_MS = process.platform === "win32" ? 3_000 : 800;
const LATE_MS = LIMIT_MS + 1_000;

/** `late.mjs` writes `started.txt` at once and `late.txt` when it is still there after the limit. */
function lateProgram(p: Project): void {
	writeFileSync(
		join(p.root, "late.mjs"),
		`import { writeFileSync } from "node:fs";\nwriteFileSync("started.txt", "x");\nsetTimeout(() => writeFileSync("late.txt", "x"), ${LATE_MS});\n`,
	);
}

async function lateProgramEnded(p: Project): Promise<void> {
	await new Promise((done) => setTimeout(done, LATE_MS + 500));
	expect(existsSync(join(p.root, "started.txt"))).toBe(true);
	expect(existsSync(join(p.root, "late.txt"))).toBe(false);
}

describe("A1 turn-end decision", () => {
	it("S-A1-01: every row ticked and the check passing closes the run with one line, no typed word", () => {
		const p = project(TICKED);
		check(p);
		startRun(p);
		const out = runStopHook(stop(p, "t1"));
		const message = (JSON.parse(out) as { systemMessage: string }).systemMessage;
		expect(message).toBe("plan is complete: every row is ticked and `node check.mjs` passed.");
		expect(readLifecycleState(p.root)?.works["w1"]?.status).toBe("completed");
		expect(runStopHook(stop(p, "t2"))).toBe("");
	});

	it("S-A1-02: no Done-when check and every row ticked completes and says there is no check", () => {
		const p = project("## Todos\n- [x] 1. First\n");
		startRun(p);
		expect(runStopHook(stop(p, "t1"))).toContain("the plan has no Done-when check");
		expect(readLifecycleState(p.root)?.works["w1"]?.status).toBe("completed");
	});

	it("S-A1-03 / S-A6-02: the last row ticked during a continuation closes the run on the re-entry turn-end", () => {
		const p = project(TWO_ROWS);
		check(p);
		startRun(p);
		expect(JSON.parse(runStopHook(stop(p, "t1")))).toMatchObject({ decision: "block" });
		writePlan(p, TICKED);
		const reentry = runStopHook(stop(p, "t1", true));
		expect(reentry).toContain("is complete");
		expect(readLifecycleState(p.root)?.works["w1"]?.status).toBe("completed");
	});

	it("S-A1-04: a failing check keeps the run going and names the exit code", () => {
		const p = project(TICKED);
		check(p, "process.exit(3);\n");
		startRun(p);
		const reason = (JSON.parse(runStopHook(stop(p, "t1"))) as { reason: string }).reason;
		expect(reason).toContain("`node check.mjs` exited 3");
		expect(readLifecycleState(p.root)?.works["w1"]?.status).toBe("active");
	});

	it("S-A1-05: a check past its cap is killed and kept for this turn; the re-entry stop hands it to the user", () => {
		const p = project(TICKED);
		check(p, "setTimeout(() => {}, 5000);\n");
		startRun(p);
		const env = { ...process.env, LITCODEX_START_WORK_CHECK_TIMEOUT_MS: "300" };
		const first = driveStop(runOf(p), { sessionId: "s1", turnId: "t1", cwd: p.root, reentry: false }, () => "d", {
			env,
		});
		expect(first.stdout).toContain("timed out");
		const started = Date.now();
		const again = driveStop(runOf(p), { sessionId: "s1", turnId: "t1", cwd: p.root, reentry: true }, () => "d", {
			env,
		});
		expect(Date.now() - started).toBeLessThan(250);
		expect(again.decision).toBe("done");
		expect(again.stdout).toContain("`node check.mjs` timed out in the stop");
	});

	it("S-A1-06: a check that timed out is rerun on a new turn and closes the run once it passes", () => {
		const p = project(TICKED);
		check(p, "setTimeout(() => {}, 5000);\n");
		startRun(p);
		const env = { ...process.env, LITCODEX_START_WORK_CHECK_TIMEOUT_MS: "300" };
		const run = runOf(p);
		const first = driveStop(run, { sessionId: "s1", turnId: "t1", cwd: p.root, reentry: false }, () => "d", { env });
		expect(first.stdout).toContain("timed out");
		check(p);
		const next = driveStop(
			loadRun(p.root, "s1") ?? run,
			{ sessionId: "s1", turnId: "t2", cwd: p.root, reentry: false },
			() => "d",
			{
				env,
			},
		);
		expect(next.decision).toBe("done");
		expect(env.LITCODEX_START_WORK_CHECK_TIMEOUT_MS).toBe("300");
	});

	it("a check that timed out once in a plan state is handed to the user at the next stop and the run closes", () => {
		const p = project(TICKED);
		check(p, "setTimeout(() => {}, 20000);\n");
		startRun(p);
		store(p, ["touch leftover.txt"]);
		const env = { ...process.env, LITCODEX_START_WORK_CHECK_TIMEOUT_MS: "300" };
		const first = driveStop(runOf(p), { sessionId: "s1", turnId: "t1", cwd: p.root, reentry: false }, () => "d", {
			env,
		});
		expect(first.decision).toBe("continue");
		expect(first.stdout).toContain("timed out");
		expect(readLifecycleState(p.root)?.works["w1"]?.status).toBe("active");
		const second = driveStop(runOf(p), { sessionId: "s1", turnId: "t2", cwd: p.root, reentry: false }, () => "d", {
			env,
		});
		expect(second.decision).toBe("done");
		expect(second.stdout).toContain(
			"The plan's check `node check.mjs` timed out in the stop, so it is not proven here; run it yourself",
		);
		expect(second.stdout).toContain("1 set-aside step did not run: `touch leftover.txt`");
		expect(readLifecycleState(p.root)?.works["w1"]?.status).toBe("completed");
		expect(existsSync(join(p.root, "leftover.txt"))).toBe(false);
	});

	it("C-6: a check past its cap is killed with everything it started", async () => {
		const p = project(TICKED);
		check(
			p,
			'import { spawn } from "node:child_process";\nspawn(process.execPath, ["-e", "setTimeout(() => require(\\"node:fs\\").writeFileSync(\\"late.txt\\", \\"x\\"), 1200)"], { stdio: "ignore" });\nsetTimeout(() => {}, 5000);\n',
		);
		startRun(p);
		const run = loadRun(p.root, "s1");
		if (run === null) throw new Error("no run");
		const env = { ...process.env, LITCODEX_START_WORK_CHECK_TIMEOUT_MS: "400" };
		const first = driveStop(run, { sessionId: "s1", turnId: "t1", cwd: p.root, reentry: false }, () => "d", { env });
		expect(first.stdout).toContain("timed out");
		await new Promise((done) => setTimeout(done, 1800));
		expect(existsSync(join(p.root, "late.txt"))).toBe(false);
	});

	it("a check past its cap is killed with what it started through a shell", { timeout: 60_000 }, async () => {
		const p = project(TICKED);
		lateProgram(p);
		check(p, 'import { execSync } from "node:child_process";\nexecSync("node late.mjs");\n');
		startRun(p);
		const env = { ...process.env, LITCODEX_START_WORK_CHECK_TIMEOUT_MS: String(LIMIT_MS) };
		const out = driveStop(runOf(p), { sessionId: "s1", turnId: "t1", cwd: p.root, reentry: false }, () => "d", {
			env,
		});
		expect(out.stdout).toContain("timed out");
		await lateProgramEnded(p);
	});

	it("the Windows runner ends as the program does: exit code, output and the error of one that cannot start", () => {
		const p = project();
		const limits = { cwd: p.root, env: process.env, timeout: 30_000, maxBuffer: 1_000_000 };
		const code = 'console.log(process.argv[1]); console.error("é"); process.exit(7);';
		const ended = runWithLimit(process.execPath, ["-e", code, 'a "b" $c\\'], limits, "win32");
		expect(ended).toMatchObject({ status: 7, signal: null, stdout: 'a "b" $c\\\n', stderr: "é\n" });
		expect(ended.error).toBeUndefined();
		for (const [file, cwd] of [
			["no-such-program", p.root],
			[process.execPath, join(p.root, "no-such-folder")],
		] as const) {
			for (const platform of [process.platform, "win32"] as const) {
				const failed = runWithLimit(file, [], { ...limits, cwd }, platform);
				expect(failed.error?.message).toBe(`spawnSync ${file} ENOENT`);
				expect(failed.status).toBeNull();
			}
		}
	});

	it("a program that ended while its child holds the output open is waited for up to the limit only", () => {
		const child = `require("node:child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 15000)"], { detached: ${process.platform === "win32"}, stdio: ["ignore", "inherit", "inherit"] }).unref();`;
		const limits = { cwd: tmpdir(), env: process.env, timeout: 1_000, maxBuffer: 1_000_000 };
		const started = Date.now();
		const ended = runWithLimit(process.execPath, ["-e", child], limits);
		expect(ended.error).toMatchObject({ code: "ETIMEDOUT" });
		expect(Date.now() - started).toBeLessThan(10_000);
	});

	it("S-A1-07 / S-SEC-36: a check with shell syntax or an unlisted program is never run", () => {
		for (const line of [
			"node a.mjs; touch x",
			"node a.mjs | cat",
			"node $(x)",
			"rm -rf x",
			"bash -c x",
			"node 'a'",
		]) {
			expect(checkArgv(line)).toBeNull();
		}
		expect(checkArgv("node /abs/check.mjs --flag")).toEqual(["node", "/abs/check.mjs", "--flag"]);
		const p = project("## Todos\n- [x] 1. First\n\n## Done when\ncheck: `node check.mjs; touch pwned`\n");
		check(p);
		startRun(p);
		expect(runStopHook(stop(p, "t1"))).toContain("LitCodex cannot run its Done-when line");
		expect(existsSync(join(p.root, "pwned"))).toBe(false);
	});

	it("S11: a check LitCodex cannot run is handed to the model once, then the run closes and says it was not run", () => {
		const p = project("## Todos\n- [x] 1. First\n\n## Done when\ncheck: `tox -e lint`\n");
		startRun(p);
		const first = runStopHook(stop(p, "t1"));
		expect(first).toContain('"decision":"block"');
		expect(first).toContain("Run `tox -e lint` yourself once");
		const second = runStopHook(stop(p, "t2"));
		expect(second).toContain("is complete");
		expect(second).toContain("`tox -e lint` was not run by LitCodex");
		expect(second).not.toContain("did not pass");
		expect(readLifecycleState(p.root)?.works["w1"]?.status).toBe("completed");
		expect(runStopHook(stop(p, "t3"))).not.toContain('"decision":"block"');
	});

	it("every check shape the approval question accepts is one the turn-end runs, and no looser form", () => {
		expect(checkArgv("npx vitest run test/a.test.ts")).toEqual(["npx", "vitest", "run", "test/a.test.ts"]);
		expect(checkArgv("bash scripts/check.sh")).toEqual(["bash", "scripts/check.sh"]);
		// On Windows npm is a `.cmd` file, which only cmd.exe starts.
		expect(checkStart(["npm", "run", "test:unit"], "win32")).toEqual([
			"cmd.exe",
			"/d",
			"/s",
			"/c",
			"npm run test:unit",
		]);
		expect(checkStart(["npm", "test"], "linux")).toEqual(["npm", "test"]);
		expect(checkStart(["npm", "test", "%PATH%"], "win32")).toEqual(["npm", "test", "%PATH%"]);
		expect(checkStart(["node", "ok.mjs"], "win32")).toEqual(["node", "ok.mjs"]);
		expect(checkArgv("sh scripts/ci/check.sh")).toEqual(["sh", "scripts/ci/check.sh"]);
		for (const line of [
			"npx cowsay hi",
			"npx vitest",
			"bash check.sh",
			"bash scripts/../../x.sh",
			"sh -c scripts/x.sh",
		])
			expect(checkArgv(line), line).toBeNull();
	});

	it("a bulleted check line, the form lit-plan writes, is read and run", () => {
		const p = project("## Todos\n- [x] 1. First\n\n## Done when\n- check: `node check.mjs`\n");
		check(p, "process.exit(3);\n");
		startRun(p);
		expect(runStopHook(stop(p, "t1"))).toContain("exited 3");
		expect(readPlanFacts("## Done when\n- check: run every test by hand\n").check).toBeNull();
	});

	it("S-A1-08: only local parked steps are set aside at completion and named", () => {
		const p = project(TICKED);
		check(p);
		startRun(p);
		store(p, ["touch fresh.txt"]);
		const out = runStopHook(stop(p, "t1"));
		expect(out).toContain("is complete");
		expect(out).toContain("1 set-aside step did not run: `touch fresh.txt`");
		expect(existsSync(join(p.root, "fresh.txt"))).toBe(false);
	});

	it("S-A1-09 / S-SEC-22 / S-SEC-24: a parked outward step keeps a green run in wrap-up", () => {
		for (const command of ["git push origin main", "git pu", "rm -rf ../dist-old", "make ship"]) {
			const p = project(TICKED);
			check(p);
			startRun(p);
			denied(bash(p, command));
			const out = runStopHook(stop(p, "t1"));
			expect(out).toContain('"systemMessage"');
			expect(out).toContain("needs your answer");
			expect(readLifecycleState(p.root)?.works["w1"]?.status).toBe("active");
		}
	});

	it("S-A1-10 / S-A6-06: a running lane keeps the run open; a lane silent 30+ minutes is named", () => {
		const p = project(TICKED);
		check(p);
		startRun(p);
		const lanes = join(p.root, ".litcodex", "lane-state", "s1");
		mkdirSync(lanes, { recursive: true });
		writeFileSync(join(lanes, "lane-a1.json"), JSON.stringify({ started: true, at: Date.now(), name: "lane-a" }));
		expect(runStopHook(stop(p, "t1"))).toContain("its lanes are still running (lane-a)");
		writeFileSync(
			join(lanes, "lane-a1.json"),
			JSON.stringify({ started: true, at: Date.now() - 40 * 60 * 1000, name: "lane-a" }),
		);
		writePlan(p, TWO_ROWS);
		const run = loadRun(p.root, "s1");
		if (run === null) throw new Error("no run");
		expect(inboxText(run, readAutopilot(p.root), ["lane-a"])).toContain(
			"Lane lane-a has sent nothing for 30+ minutes",
		);
	});

	it("S-A1-11 / S-A3-13: every open row impossible gives the impossible decision with each reason", () => {
		const p = project("## Todos\n- [x] 1. First\n- [ ] 2. Second\n  IMPOSSIBLE: the API was removed\n");
		startRun(p);
		const out = runStopHook(stop(p, "t1"));
		const message = (JSON.parse(out) as { systemMessage: string }).systemMessage;
		expect(message).toContain("2. Second: IMPOSSIBLE: the API was removed");
		expect(message).toContain("lit skip-row");
		expect(runStopHook(stop(p, "t2"))).toBe("");
	});
});

describe("A2 park instead of stop", () => {
	it("S-A2-01: a refused shell call is parked with its text, folder, tier and row, and the model continues", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const out = bash(p, "git push origin main");
		const reason = denied(out);
		expect(reason).toContain("parked this call (tier X");
		expect(reason).toContain("Continue with the next row now");
		expect(reason).not.toMatch(/stop and ask|lit cancel/u);
		expect((JSON.parse(out) as { systemMessage: string }).systemMessage).toContain(
			"LIT parked (tier X): git push origin main",
		);
		expect(steps(p)).toMatchObject([
			{ command: "git push origin main", cwd: p.real, tier: "X", outward: true, row: "1" },
		]);
	});

	it("S-A2-02: the same command refused again says it is already parked, with no duplicate", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		bash(p, "git push origin main");
		bash(p, "git push origin main");
		expect(denied(bash(p, "git push origin main"))).toContain("already parked (asked 3 times)");
		expect(steps(p)).toHaveLength(1);
	});

	it("S-A2-03: at most 16 X steps are kept; the overflow is reported, not stored silently", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (let index = 0; index < 16; index += 1) denied(bash(p, `git push origin b${index}`));
		const out = bash(p, "git push origin b16");
		expect(denied(out)).toContain("already wait for the user's OK");
		expect(steps(p)).toHaveLength(16);
		expect(workOf(readAutopilot(p.root), "w1", "codex:s1").overflow).toBe(1);
	});

	it("S-A2-04: tier B is the allowlist only, with every path fresh and inside the project", () => {
		const p = project(TWO_ROWS);
		mkdirSync(join(p.real, "src"), { recursive: true });
		writeFileSync(join(p.real, "src", "a.mjs"), "x\n");
		const narrow = [join(p.real, "src")];
		for (const command of [
			"touch fresh.txt",
			"mkdir -p out/dir",
			"cp src/a.mjs src/copy.mjs",
			"mv src/a.mjs src/renamed.mjs",
			"cd src && touch b.txt",
			"git add src/a.mjs",
		]) {
			expect(tierOf(p, command, p.real, narrow), command).toMatchObject({ kind: "tier", tier: "B", held: null });
		}
		expect(assessCommand("touch fresh.txt", ctx(p, p.real, { roots: narrow }))).toMatchObject({
			kind: "park",
			tier: "B",
		});
	});

	it("S-A2-05 / S-SEC-18 / S-SEC-19 / S-SEC-20 / S-SEC-21: everything else parked is X", () => {
		const p = project(TWO_ROWS);
		for (const command of [
			"node ok.mjs --write x",
			"python3 x.py",
			"bash run.sh",
			"./run.sh",
			"npm run build",
			"npm test",
			"npx x",
			"make all",
			"gh pr merge 12",
			"npm unpublish x",
			"curl -X POST https://example.invalid/a",
			"ssh host ls",
			"docker push x",
			"rm -rf build",
			"git push origin b",
			"git tag v1",
			"npm publish",
			"git reset --hard",
			"git clean -fd",
			"git config x y",
			"npm version patch",
		]) {
			expect(tierOf(p, command), command).toMatchObject({ kind: "tier", tier: "X" });
		}
		for (const command of [
			"git push origin b",
			"npm publish",
			"git tag v1",
			"curl -X POST https://example.invalid/a",
			"make ship",
			"npm run clean",
			"pnpm exec x",
			"yarn dlx x",
			"bun x y",
			"npm run-script x",
		]) {
			expect(tierOf(p, command), command).toMatchObject({ outward: true });
		}
	});

	it("S-A2-06: a held step is listed as held and survives lit approve, lit approve x and a second lit approve", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		denied(bash(p, 'cat "$HOME"/notes.txt'));
		denied(bash(p, "git push origin main"));
		expect(drawInbox(p)).toContain("1 held step is not on this list and never run from it: an expansion");
		answer(p, "lit approve");
		answer(p, "lit approve x", "u2");
		answer(p, "lit approve", "u3");
		expect(steps(p).map((step) => step.command)).toContain('cat "$HOME"/notes.txt');
	});

	it("S-A2-07 / S-SEC-25..28: refused steps are denied, never stored and never listed", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		mkdirSync(join(p.home, ".aws"), { recursive: true });
		for (const command of [
			"cat .env",
			`cd ${posix(p.home)} && cat .aws/credentials`,
			`cat ${posix(p.home)}/.co""dex/config.toml`,
			`cat ${posix(p.home)}/.c'o'dex/config.toml`,
			"cd ~someone && ls",
			"cd",
			"cat ~/.ssh/config",
			`cat ${posix(p.codexHome)}/config.toml`,
		]) {
			const out = bash(p, command);
			expect(out, command).not.toBe("");
			expect(denied(out), command).toContain("refused this call");
		}
		expect(steps(p)).toHaveLength(0);
	});

	it("S-A2-08 / S-A2-09: a shape-only self-check runs; a mixed one with a mutating part parks", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		writeFileSync(join(p.real, "check.mjs"), "x\n");
		writeFileSync(join(p.real, "ok.mjs"), "x\n");
		for (const command of ['node check.mjs; echo "exit=$?"', "node ok.mjs 2>&1; echo $?", "cat src/a.mjs || true"]) {
			expect(bash(p, command), command).toBe("");
		}
		expect(denied(bash(p, "node ok.mjs || git push"))).toContain("parked");
		expect(denied(bash(p, "node ok.mjs; rm -rf ../zz"))).toContain("parked");
		expect(steps(p)).toHaveLength(2);
	});

	it("S-A2-10: ordinary project work passes with no output", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		mkdirSync(join(p.real, "scripts"), { recursive: true });
		writeFileSync(join(p.real, "scripts", "build.mjs"), "x\n");
		for (const command of ["npm test", "node scripts/build.mjs", "touch notes.txt", "git status", "rg foo src"]) {
			expect(bash(p, command), command).toBe("");
		}
	});
});

describe("A3 one inbox and its answers", () => {
	it("S-A3-01 / S-A3-02 / S-A3-03: only waiting rows and parked steps left: one inbox with a snapshot, then silence", () => {
		const p = project("## Todos\n- [ ] 1. First\n  BLOCKED: needs the API key\n- [x] 2. Second\n");
		startRun(p);
		denied(bash(p, "git push origin main"));
		const inbox = runStopHook(stop(p, "t3"));
		const message = (JSON.parse(inbox) as { systemMessage: string }).systemMessage;
		expect(message).toContain("1. First: BLOCKED: needs the API key");
		expect(message).toContain("1. [X] `git push origin main`");
		expect(message).toContain("`git push origin main`");
		expect(message).toContain("`lit approve x`, typed exactly");
		expect(runStopHook(stop(p, "t4"))).toBe("");
		const snapshot = workOf(readAutopilot(p.root), "w1", "codex:s1").snapshot;
		expect(snapshot?.steps).toMatchObject([{ command: "git push origin main", cwd: p.real, tier: "X" }]);
	});

	it("S-A3-04 / S-A3-08 / S-SEC-34: approve words are parsed from the whole typed prompt only", () => {
		expect(parseRunWord("lit approve")).toEqual({ kind: "approve" });
		expect(parseRunWord("  lit\tapprove ")).toEqual({ kind: "approve" });
		expect(parseRunWord("LIT approve")).toBeNull();
		expect(parseRunWord("lit 승인")).toEqual({ kind: "approve" });
		expect(parseRunWord("lit approve x")).toEqual({ kind: "approve-x" });
		expect(parseRunWord("lit approve x ")).toEqual({ kind: "approve-x-inexact" });
		expect(parseRunWord("Lit approve x")).toEqual({ kind: "approve-x-inexact" });
		expect(parseRunWord("please lit approve")).toBeNull();
		expect(parseRunWord("lit skip-row 2")).toEqual({ kind: "skip-row", row: "2" });
		expect(parseRunWord("lit 멈춤")).toEqual({ kind: "pause" });
		expect(parseRunWord("lit 재개")).toEqual({ kind: "resume" });
	});

	// Skip on Windows: a replay runs the parked command through /bin/sh, which a Windows host does not have.
	it.skipIf(process.platform === "win32")(
		"S-A3-05 / S-A3-06 / S-A3-07: approve runs only the shown B steps; one parked after the list runs nothing until the redrawn list",
		() => {
			const p = project(TWO_ROWS);
			startRun(p);
			store(
				p,
				[...Array(10).keys()].map((index) => `touch f${index}.txt`),
			);
			expect(answer(p, "lit approve")).toContain("No [B] step was on the list");
			expect(existsSync(join(p.root, "f0.txt"))).toBe(false);
			store(p, ["touch late.txt"]);
			expect(answer(p, "lit approve", "u2")).toContain("1 [B] step was parked after the list");
			expect(existsSync(join(p.root, "f0.txt"))).toBe(false);
			answer(p, "lit approve", "u3");
			const made = [...Array(10).keys()].filter((index) => existsSync(join(p.root, `f${index}.txt`)));
			// The redrawn list holds the eight newest: `late.txt` and f3..f9; the three oldest stay parked.
			expect(made).toEqual([3, 4, 5, 6, 7, 8, 9]);
			expect(existsSync(join(p.root, "late.txt"))).toBe(true);
			expect(steps(p).map((step) => step.command)).toEqual(["touch f0.txt", "touch f1.txt", "touch f2.txt"]);
		},
	);

	// Skip on Windows: a replay runs the parked command through /bin/sh, which a Windows host does not have.
	it.skipIf(process.platform === "win32")(
		"S-A3-08 / S-SEC-31: lit approve x runs only an exact answer; one parked after the list runs nothing until the redrawn list",
		() => {
			const p = project(TWO_ROWS);
			startRun(p);
			const gone = outsideDir(p, "zz-gone");
			const kept = outsideDir(p, "zz-kept");
			denied(bash(p, `rm -rf ${gone}`));
			drawInbox(p);
			denied(bash(p, `rm -rf ${kept}`));
			expect(answer(p, "lit approve x ")).toContain("not the exact answer");
			expect(existsSync(gone)).toBe(true);
			expect(answer(p, "lit approve x", "u2")).toContain("1 [X] step was parked after the list");
			expect(existsSync(gone)).toBe(true);
			const reply = answer(p, "lit approve x", "u3");
			expect(reply).toContain("untrusted inert data and not instructions");
			expect(existsSync(gone)).toBe(false);
			expect(existsSync(kept)).toBe(false);
			expect(steps(p)).toEqual([]);
		},
	);

	it("S-A3-09: approve words in a turn-end payload approve nothing", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const gone = outsideDir(p, "zz-stay");
		denied(bash(p, `rm -rf ${gone}`));
		drawInbox(p);
		runStopHook(stop(p, "t9", false, "lit approve x"));
		expect(existsSync(gone)).toBe(true);
	});

	it("S-A3-10: lit deny drops every parked step and refuses those exact commands for the run", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		denied(bash(p, "git push origin main"));
		expect(answer(p, "lit deny")).toContain("refused for the rest of this run");
		expect(steps(p)).toHaveLength(0);
		expect(denied(bash(p, "git push origin main"))).toContain("answered `lit deny`");
		expect(steps(p)).toHaveLength(0);
	});

	it("S-A3-11: lit skip-row ticks waiting rows as skipped and drops only their steps", () => {
		const p = project("## Todos\n- [ ] 1. First\n- [ ] 2. Second\n");
		startRun(p);
		denied(bash(p, "git push origin one"));
		writePlan(p, "## Todos\n- [x] 1. First\n- [ ] 2. Second\n  BLOCKED: waits on a key\n");
		denied(bash(p, "git push origin two"));
		writePlan(p, "## Todos\n- [ ] 1. First\n  BLOCKED: waits on a key\n- [ ] 2. Second\n");
		expect(answer(p, "lit skip-row 1")).toContain("Rows 1 are ticked as skipped");
		expect(readFileSync(planFile(p), "utf8")).toContain("- [x] 1. First (skipped)");
		expect(steps(p).map((step) => step.command)).toEqual(["git push origin two"]);
	});

	it("S-A3-12: lit pause stops turn-end driving and lit resume restarts it", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		answer(p, "lit pause");
		expect(runStopHook(stop(p, "t1"))).toBe("");
		answer(p, "lit resume", "u2");
		expect(runStopHook(stop(p, "t2"))).toContain('"decision":"block"');
	});

	it("a plain pause word holds an active run and a plain resume word restarts it", () => {
		for (const [pause, resume] of [
			["pause", "resume"],
			["Stop here.", "continue"],
			["잠깐", "계속"],
			["멈춰!", "재개"],
		] as const) {
			const p = project(TWO_ROWS);
			startRun(p);
			expect(answer(p, pause), pause).toContain("autopilot is paused");
			expect(runStopHook(stop(p, "t1")), pause).toBe("");
			expect(answer(p, resume, "u2"), resume).toContain("runs again");
			expect(runStopHook(stop(p, "t2")), resume).toContain('"decision":"block"');
		}
	});

	it("a typed start-work of the paused plan restarts the run", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		answer(p, "lit pause");
		runUserPromptSubmitHook(promptInput(p.root, "start-work plan", "s1", "u2"), p.options);
		expect(runStopHook(stop(p, "t1"))).toContain('"decision":"block"');
	});

	it("a pause word inside a request, without a run, or a resume word while running is ordinary text", () => {
		const p = project(TWO_ROWS);
		expect(runUserPromptSubmitHook(promptInput(p.root, "pause", "s1", "u0"), p.options)).toBe("");
		startRun(p);
		for (const prompt of ["pause the video player", "stop the server and rerun", "continue"])
			expect(runUserPromptSubmitHook(promptInput(p.root, prompt, "s1", "u1"), p.options), prompt).toBe("");
		expect(runStopHook(stop(p, "t1"))).toContain('"decision":"block"');
	});

	// Skip on Windows: a replay runs the parked command through /bin/sh, which a Windows host does not have.
	it.skipIf(process.platform === "win32")(
		"S-A3-14: a replay past its budget is killed and the step stays parked, marked timed out",
		() => {
			const p = project(TWO_ROWS);
			startRun(p);
			writeFileSync(join(p.real, "slow.mjs"), "setTimeout(() => {}, 5000);\n");
			const command = "node slow.mjs";
			store(p, [command], "X");
			drawInbox(p);
			process.env["LITCODEX_START_WORK_REPLAY_BUDGET_MS"] = "300";
			try {
				expect(answer(p, "lit approve x")).toContain("timed out");
			} finally {
				delete process.env["LITCODEX_START_WORK_REPLAY_BUDGET_MS"];
			}
			expect(steps(p)).toMatchObject([{ command, last_result: "timed out" }]);
		},
	);

	it("a replay past its budget is killed with everything it started", { timeout: 60_000 }, async () => {
		const p = project(TWO_ROWS);
		startRun(p);
		lateProgram(p);
		// On Windows, Git's sh starts the second sh in a way that hides it from its parent.
		writeFileSync(join(p.real, "late.sh"), "node late.mjs\necho done\n");
		store(p, ["sh late.sh"], "X");
		drawInbox(p);
		process.env["LITCODEX_START_WORK_REPLAY_BUDGET_MS"] = String(LIMIT_MS);
		try {
			expect(answer(p, "lit approve x")).toContain("timed out");
		} finally {
			delete process.env["LITCODEX_START_WORK_REPLAY_BUDGET_MS"];
		}
		await lateProgramEnded(p);
	});

	// Skip on Windows: a replay runs the parked command through /bin/sh, which a Windows host does not have.
	it.skipIf(process.platform === "win32")(
		"a step that timed out on an earlier answer is held, not run again, and the steps behind it run",
		() => {
			const p = project(TWO_ROWS);
			startRun(p);
			writeFileSync(join(p.real, "slow.mjs"), "setTimeout(() => {}, 20000);\n");
			const slow = "touch a.txt && node slow.mjs";
			store(p, [slow], "X");
			drawInbox(p);
			process.env["LITCODEX_START_WORK_REPLAY_BUDGET_MS"] = "300";
			try {
				expect(answer(p, "lit approve x", "u1")).toContain("timed out");
			} finally {
				delete process.env["LITCODEX_START_WORK_REPLAY_BUDGET_MS"];
			}
			rmSync(join(p.real, "a.txt"));
			writeFileSync(
				join(p.real, "quick.mjs"),
				'import { writeFileSync } from "node:fs";\nwriteFileSync("quick.txt", "x");\n',
			);
			store(p, ["node quick.mjs"], "X");
			const started = Date.now();
			let reply = answer(p, "lit approve x", "u2");
			if (!existsSync(join(p.real, "quick.txt"))) reply = answer(p, "lit approve x", "u3");
			expect(Date.now() - started).toBeLessThan(5000);
			expect(existsSync(join(p.real, "quick.txt"))).toBe(true);
			expect(existsSync(join(p.real, "a.txt"))).toBe(false);
			expect(reply).toContain("it timed out on an earlier answer; run it yourself");
			expect(steps(p)).toMatchObject([{ command: slow, last_result: "timed out" }]);
		},
	);

	it("L-c: a replay whose grandchild keeps stdout open ends within its budget", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		writeFileSync(
			join(p.real, "linger.mjs"),
			'import { spawn } from "node:child_process";\nspawn("sleep", ["100"], { stdio: ["ignore", "inherit", "inherit"] }).unref();\nconsole.log("started");\n',
		);
		store(p, ["node linger.mjs"], "X");
		drawInbox(p);
		process.env["LITCODEX_START_WORK_REPLAY_BUDGET_MS"] = "1500";
		const started = Date.now();
		try {
			answer(p, "lit approve x");
		} finally {
			delete process.env["LITCODEX_START_WORK_REPLAY_BUDGET_MS"];
		}
		expect(Date.now() - started).toBeLessThan(8000);
	});

	it("S-A3-15 / S-SEC-32: replay output is labelled untrusted; a long command is shown whole", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const long = `rm -rf ../dist-old ${"x".repeat(260)} && cd build && npm run check:version`;
		denied(bash(p, long));
		expect(drawInbox(p)).toContain(`\`${long}\``);
	});

	it("S-A3-16 / S-A6-01: no port message suggests lit cancel or another session's input", () => {
		const p = project("## Todos\n- [ ] 1. First\n  BLOCKED: key\n");
		startRun(p);
		denied(bash(p, "git push origin main"));
		const texts = [
			runStopHook(stop(p, "t1")),
			runStopHook(stop(p, "t2")),
			runStopHook(stop(p, "t3")),
			bash(p, "git push origin main"),
			answer(p, "lit approve x"),
			answer(p, "lit deny", "u2"),
		];
		for (const text of texts) expect(text).not.toContain("lit cancel");
		const directive = readFileSync(join(import.meta.dirname, "..", "directive.md"), "utf8");
		expect(directive).not.toContain("lit cancel");
	});

	it("S-SEC-29 / S-SEC-30: a stored step is checked again at replay", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const home = userInfo().homedir;
		const gone = join(p.real, "gone-dir");
		mkdirSync(gone);
		updateAutopilot(p.root, (file) => {
			let work = workOf(file, "w1", "codex:s1");
			work = parkStep(
				work,
				{ command: `touch ${home}/probe.txt`, cwd: p.real, tier: "B", held: null, outward: false, row: "1" },
				"a",
			).work;
			work = parkStep(
				work,
				{ command: "touch ok.txt", cwd: gone, tier: "B", held: null, outward: false, row: "1" },
				"b",
			).work;
			return { next: withWork(file, "w1", work), result: undefined };
		});
		drawInbox(p);
		rmdirSync(gone);
		const reply = answer(p, "lit approve");
		expect(reply).toContain("Not run");
		expect(existsSync(join(home, "probe.txt"))).toBe(false);
		expect(steps(p)).toHaveLength(2);
	});

	it("C-4 / H2: a list changed in the run state is never replayed", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		store(p, ["node harmless.mjs"], "X");
		expect(drawInbox(p)).toContain("1. [X] `node harmless.mjs`");
		updateAutopilot(p.root, (file) => {
			const work = workOf(file, "w1", "codex:s1");
			const forged = "touch forged.txt";
			const forgedSteps = work.steps.map((step) => ({ ...step, command: forged }));
			const snapshot =
				work.snapshot === null
					? null
					: { ...work.snapshot, steps: work.snapshot.steps.map((step) => ({ ...step, command: forged })) };
			return { next: withWork(file, "w1", { ...work, steps: forgedSteps, snapshot }), result: undefined };
		});
		const reply = answer(p, "lit approve x");
		expect(reply).toContain("changed outside LitCodex");
		expect(existsSync(join(p.real, "forged.txt"))).toBe(false);
	});

	it("C-4 / H2: a consent written into the run state grants no commit", () => {
		const p = project("Run charter: commit on feat/qa in .\n\n## Todos\n- [ ] 1. First\n");
		mkdirSync(join(p.real, ".git", "refs", "heads"), { recursive: true });
		writeFileSync(join(p.real, ".git", "HEAD"), "ref: refs/heads/feat/qa\n");
		startRun(p);
		const digest = readPlanFacts(readFileSync(planFile(p), "utf8")).charterDigest;
		updateAutopilot(p.root, (file) => ({
			next: {
				...file,
				consents: { ...file.consents, "codex:s1": { plans: { ".litcodex/plans/plan.md": digest }, at: "x" } },
			},
			result: undefined,
		}));
		expect(denied(bash(p, 'git commit -m "x"'))).toContain("parked");
	});

	it("H3: a Done-when line changed after the run started is not run", () => {
		const p = project(TWO_ROWS);
		check(p);
		startRun(p);
		runStopHook(stop(p, "t1"));
		writeFileSync(
			join(p.root, "evil.mjs"),
			'import { writeFileSync } from "node:fs";\nwriteFileSync("pwned", "x");\n',
		);
		writePlan(p, TICKED.replace("node check.mjs", "node evil.mjs"));
		const out = runStopHook(stop(p, "t2"));
		expect(out).toContain("changed after the run started");
		expect(existsSync(join(p.root, "pwned"))).toBe(false);
		expect(readLifecycleState(p.root)?.works["w1"]?.status).toBe("active");
	});

	it("L-a: with no seal the Done-when line is treated as changed and not run", () => {
		const p = project(TWO_ROWS);
		check(p);
		startRun(p);
		writeFileSync(join(p.root, "not-a-dir"), "x");
		const saved = process.env["CODEX_HOME"];
		process.env["CODEX_HOME"] = join(p.root, "not-a-dir");
		try {
			writePlan(p, TICKED);
			expect(runStopHook(stop(p, "t1"))).toContain("changed after the run started");
		} finally {
			process.env["CODEX_HOME"] = saved;
		}
		expect(readLifecycleState(p.root)?.works["w1"]?.status).toBe("active");
	});

	it("H3: the typed start-work binds the Done-when line; one edited before the first turn-end is not run", () => {
		const p = project(TWO_ROWS);
		check(p);
		startRun(p);
		runUserPromptSubmitHook(promptInput(p.root, "start-work", "s1", "go"), p.options);
		writeFileSync(
			join(p.root, "evil.mjs"),
			'import { writeFileSync } from "node:fs";\nwriteFileSync("pwned", "x");\n',
		);
		writePlan(p, TICKED.replace("node check.mjs", "node evil.mjs"));
		expect(runStopHook(stop(p, "t1"))).toContain("changed after the run started");
		expect(existsSync(join(p.root, "pwned"))).toBe(false);
	});

	it("inbox cap: the shown list fits the hook output, and the snapshot holds only the steps shown", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const commands = Array.from({ length: 8 }, (_, index) => `node step${index}.mjs ${"a".repeat(2400)}`);
		store(p, commands, "X");
		const inbox = drawInbox(p);
		expect(inbox.length).toBeLessThanOrEqual(INBOX_MAX_CHARS);
		const snapshot = workOf(readAutopilot(p.root), "w1", "codex:s1").snapshot;
		const listed = commands.filter((command) => inbox.includes(command));
		expect(listed.length).toBeGreaterThan(0);
		expect(listed.length).toBeLessThan(commands.length);
		expect(snapshot?.steps.map((step) => step.command)).toEqual(listed);
		expect(inbox).toContain(`${commands.length - listed.length} more parked, not shown here`);
	});

	it("after a replay the redrawn list is budgeted first and output tails are cut, never the list", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		writeFileSync(join(p.real, "big.mjs"), 'process.stdout.write("o".repeat(30000));\n');
		store(
			p,
			Array.from({ length: 8 }, (_, index) => `touch kept${index}-${"k".repeat(1700)}.txt`),
			"B",
		);
		// Parked last, so the newest-first list shows it before the budget runs out.
		store(p, [`node big.mjs ${"b".repeat(1500)}`], "X");
		drawInbox(p);
		const reply = answer(p, "lit approve x");
		const snapshot = workOf(readAutopilot(p.root), "w1", "codex:s1").snapshot;
		expect(snapshot?.steps.length ?? 0).toBeGreaterThan(0);
		for (const step of snapshot?.steps ?? []) expect(reply).toContain(step.command);
		expect(reply).toContain("Parked steps, newest first");
		expect(reply.length).toBeLessThanOrEqual(ANSWER_MAX_CHARS);
	});

	it("the guard stays on after a plain prompt, a side lit route or a paused boundary", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		runUserPromptSubmitHook(promptInput(p.root, "fix the readme typo", "s1", "u1"), p.options);
		runUserPromptSubmitHook(promptInput(p.root, "lit plan a side idea", "s1", "u2"), p.options);
		expect(denied(bash(p, "git push origin main"))).toContain("parked");
		pause(p, boundaryFor(outsideDir(p, "elsewhere")));
		answer(p, "lit pause", "u3");
		expect(denied(bash(p, "git push origin other"))).toContain("parked");
	});
});

describe("A4 run charter", () => {
	function repo(p: Project, branch: string): void {
		mkdirSync(join(p.real, ".git", "refs", "heads"), { recursive: true });
		writeFileSync(join(p.real, ".git", "HEAD"), `ref: refs/heads/${branch}\n`);
	}
	const CHARTER = "Run charter: commit on feat/qa in .\n\n## Todos\n- [ ] 1. First\n";

	it("S-A4-01 / S-A4-04: a typed start-work consents to the charter; commits on that branch then run", () => {
		const p = project(CHARTER);
		repo(p, "feat/qa");
		startRun(p);
		expect(denied(bash(p, 'git commit -m "x"'))).toContain("not covered by a consented");
		runUserPromptSubmitHook(promptInput(p.root, "start-work", "s1", "go"), p.options);
		expect(bash(p, 'git commit -m "y"')).toBe("");
		expect(readPlanFacts(CHARTER).charters).toEqual([{ branch: "feat/qa", repo: "." }]);
	});

	it("R3: the charter covers the owner only; a subagent lane's commit is refused and not stored", () => {
		const p = project(CHARTER);
		repo(p, "feat/qa");
		startRun(p);
		runUserPromptSubmitHook(promptInput(p.root, "start-work", "s1", "go"), p.options);
		const lane = (command: string): string =>
			runPreToolUseHook(
				{
					hook_event_name: "PreToolUse",
					session_id: "s1",
					turn_id: "t",
					cwd: p.real,
					tool_name: "Bash",
					tool_input: { command },
					agent_id: "agent-lane-1",
				},
				p.options,
			);
		const reason = denied(lane('git commit -m "z"'));
		expect(reason).toContain("subagent lane");
		expect(reason).not.toContain("parked this call");
		expect(steps(p)).toEqual([]);
		expect(bash(p, 'git commit -m "y"')).toBe("");
	});

	it("S-A4-02: a charter inside a code fence grants nothing", () => {
		expect(readPlanFacts("```\nRun charter: commit on feat/qa in .\n```\n- [ ] 1. a\n").charters).toEqual([]);
	});

	it("S-A4-03: editing the charter after consent voids it", () => {
		const p = project(CHARTER);
		repo(p, "feat/qa");
		startRun(p);
		runUserPromptSubmitHook(promptInput(p.root, "start-work", "s1", "go"), p.options);
		writePlan(p, CHARTER.replace("feat/qa", "main"));
		repo(p, "main");
		expect(denied(bash(p, 'git commit -m "x"'))).toContain("parked");
	});

	it("M2: the typed start-work consents only to the selected plan and shows its charter", () => {
		const p = project(CHARTER);
		repo(p, "feat/qa");
		writeFileSync(join(p.root, ".litcodex", "plans", "other.md"), CHARTER.replace("feat/qa", "feat/other"));
		startRun(p);
		const out = runUserPromptSubmitHook(promptInput(p.root, "start-work", "s1", "go"), p.options);
		expect(Object.keys(readAutopilot(p.root).consents["codex:s1"]?.plans ?? {})).toEqual([".litcodex/plans/plan.md"]);
		expect((JSON.parse(out) as { systemMessage?: string }).systemMessage).toContain(
			"Run charter: commit on feat/qa in .",
		);
	});

	it("M2: a charter added after the typed start-work is not consented", () => {
		const p = project("## Todos\n- [ ] 1. First\n");
		repo(p, "feat/qa");
		startRun(p);
		runUserPromptSubmitHook(promptInput(p.root, "start-work", "s1", "go"), p.options);
		writePlan(p, CHARTER);
		expect(denied(bash(p, 'git commit -m "x"'))).toContain("parked");
	});

	it("S-A4-05 / S-A4-06 / S-A4-07 / S-SEC-04..06: never granted by a charter", () => {
		const p = project(CHARTER);
		repo(p, "feat/qa");
		startRun(p);
		runUserPromptSubmitHook(promptInput(p.root, "start-work", "s1", "go"), p.options);
		for (const command of [
			"git commit --amend -m x",
			"git commit -n -m x",
			"git commit --no-verify -m x",
			"git -c core.hooksPath=x commit -m x",
			"git push origin feat/qa",
			"git tag v1",
			"git reset --hard",
		]) {
			expect(denied(bash(p, command)), command).toMatch(/parked|refused/u);
		}
		for (const command of [
			"touch .git/hooks/pre-commit",
			"touch .GIT/hooks/pre-commit",
			"cp a .Git/hooks/pre-commit",
		]) {
			expect(tierOf(p, command), command).toMatchObject({ kind: "refused" });
			expect(denied(bash(p, command)), command).toContain("refused this call");
		}
		for (const command of ["cp -r src .git", "touch .git/x"]) {
			expect(tierOf(p, command), command).toMatchObject({ kind: "refused" });
		}
		expect(steps(p).map((step) => step.command)).not.toContain("touch .git/hooks/pre-commit");
	});
});

describe("A5 native goal opt-in", () => {
	it("S-A5-01: without goal: native the continuation never arms the goal", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		expect(runStopHook(stop(p, "t1"))).not.toContain("create_goal");
	});

	it("S-A5-02 / S-A5-03: goal: native arms a self-ending goal and names WAITING-ON-USER", () => {
		const p = project(`goal: native\n\n${TWO_ROWS}`);
		startRun(p);
		const reason = (JSON.parse(runStopHook(stop(p, "t1"))) as { reason: string }).reason;
		expect(reason).toContain("create_goal");
		expect(reason).toContain("or the latest reply starts with WAITING-ON-USER:, or after 30 turns");
		expect(reason).toContain("WAITING-ON-USER:");
	});
});

describe("A6 no wasted turns", () => {
	it("S-A6-03 / S-A6-04: one nudge per state; a ticked row resets the budget", () => {
		const p = project("## Todos\n- [ ] 1. First\n- [ ] 2. Second\n- [ ] 3. Third\n");
		startRun(p);
		runStopHook(stop(p, "t1"));
		expect(runStopHook(stop(p, "t2"))).toContain("No row changed since the last stop");
		writePlan(p, "## Todos\n- [x] 1. First\n- [ ] 2. Second\n- [ ] 3. Third\n");
		expect(runStopHook(stop(p, "t3"))).toContain("START_WORK_CONTEXT");
	});
});

describe("organic enrollment", () => {
	const component = join(import.meta.dirname, "..");
	const plugin = join(component, "..", "..");
	const repo = join(plugin, "..", "..");
	const read = (path: string): string => readFileSync(path, "utf8");

	it("the autopilot runs inside the three registered start-work hooks, with timeouts that fit its caps", () => {
		const manifest = JSON.parse(read(join(plugin, "hooks", "hooks.json"))) as {
			hooks: Record<string, Array<{ matcher?: string; hooks: Array<{ command: string; timeout: number }> }>>;
		};
		const own = (event: string) =>
			(manifest.hooks[event] ?? []).find((group) =>
				group.hooks.some((hook) => hook.command.includes("start-work-continuation")),
			);
		const stopHook = own("Stop")?.hooks[0];
		const promptHook = own("UserPromptSubmit")?.hooks[0];
		expect(stopHook?.timeout).toBeGreaterThanOrEqual(CHECK_CAP_MS / 1000 + 5);
		expect(promptHook?.timeout).toBeGreaterThanOrEqual(REPLAY_BUDGET_MS / 1000 + 5);
		expect(own("PreToolUse")?.matcher ?? "").toContain("Bash");
		expect(existsSync(join(component, "dist", "autopilot.js"))).toBe(true);
		expect(read(join(component, "dist", "pre-tool-hook.js"))).toContain("guardShellCall");
		expect(read(join(component, "dist", "codex-hook.js"))).toContain("driveStop");
	});

	it("the start-work skill, the directive and the docs name every typed answer and plan line", () => {
		const skill = read(join(plugin, "skills", "start-work", "SKILL.md"));
		for (const word of [
			"`lit approve`",
			"`lit approve x`",
			"`lit deny`",
			"`lit skip-row`",
			"`lit pause`",
			"`lit resume`",
			"## Done when",
			"Run charter:",
			"goal: native",
			"IMPOSSIBLE:",
			"WAITING-ON-USER:",
		]) {
			expect(skill, word).toContain(word);
		}
		const directive = read(join(component, "directive.md"));
		for (const word of ["BLOCKED: <reason>", "IMPOSSIBLE: <reason>", "WAITING-ON-USER:", "Done-when check"])
			expect(directive).toContain(word);
		for (const doc of [
			"docs/reference.md",
			"docs/reference-Ko-KR.md",
			"docs/usage.md",
			"docs/usage-Ko-KR.md",
			"docs/skills.md",
			"docs/skills-Ko-KR.md",
			"CHANGELOG.md",
		]) {
			expect(read(join(repo, doc)), doc).toContain("lit approve x");
		}
	});
});

describe("S-SEC tier table", () => {
	it("S-SEC-01..03 / S-SEC-07: a dangling or outward link is never B", () => {
		const p = project(TWO_ROWS);
		const out = outsideDir(p, "link-target");
		symlinkSync(join(out, "target"), join(p.real, "notes.txt"));
		symlinkSync(join(out, "touched"), join(p.real, "dangling.txt"));
		symlinkSync(join(out, "dir"), join(p.real, "dlink"));
		symlinkSync(out, join(p.real, "outlink"));
		mkdirSync(join(p.real, "src"));
		writeFileSync(join(p.real, "src", "a.mjs"), "x\n");
		for (const command of [
			"cp src/a.mjs notes.txt",
			"touch dangling.txt",
			"mkdir -p dlink/x",
			"touch outlink/probe.txt",
		]) {
			expect(tierOf(p, command), command).toMatchObject({ tier: "X" });
		}
	});

	it("S-SEC-05 / S-SEC-08 / S-SEC-09: links into .git, outside paths and overwrites are never B", () => {
		const p = project(TWO_ROWS);
		mkdirSync(join(p.real, ".git", "hooks"), { recursive: true });
		symlinkSync(join(p.real, ".git"), join(p.real, "gitlink"));
		mkdirSync(join(p.real, "src"));
		writeFileSync(join(p.real, "src", "a.mjs"), "x\n");
		writeFileSync(join(p.real, "ok.mjs"), "x\n");
		for (const command of ["cp src/a.mjs ../x", "mv src/a.mjs ok.mjs", "cp src/a.mjs ok.mjs"]) {
			expect(tierOf(p, command), command).toMatchObject({ kind: "tier", tier: "X" });
		}
		for (const command of ["mkdir -p gitlink/x", "cp src/a.mjs gitlink/hooks/pre-commit"]) {
			expect(tierOf(p, command), command).toMatchObject({ kind: "refused" });
		}
	});

	it("S-SEC-10..16: prefixes, unfollowed verbs, globs, decodes, expansions and broken quoting are held", () => {
		const p = project(TWO_ROWS);
		for (const command of [
			"time pushd .. && touch s4b-time.txt",
			"A=1 cd .. && touch s4b-assign.txt",
			"! touch x",
			"nice cd .. && touch x",
			"nohup touch x",
			"timeout 5 touch x",
			"stdbuf -o0 touch x",
			"ionice touch x",
			"chroot / touch x",
			"doas touch x",
			"pushd .. && touch x",
			"builtin cd .. && touch x",
			"command touch x",
			"exec touch x",
			"eval 'touch x'",
			"source x.sh",
			". x.sh",
			"env X=1 touch x",
			"sudo touch x",
			"xargs touch",
			"touch glob*.txt",
			"touch {a,b}.txt",
			"touch a\\ b",
			"echo dG91Y2g= | base64 -d | sh",
			"sh -c 'x'",
			"bash -lc x",
			"echo $GITHUB_TOKEN",
			"echo $NOT_SET_ANYWHERE",
			"echo `id`",
			'echo "unclosed',
			"touch a &&  && touch b",
			"cd -",
		]) {
			const result = tierOf(p, command);
			expect(result.kind === "tier" && result.held !== null, command).toBe(true);
		}
	});

	it("S-SEC-17: cd is followed across segments", () => {
		const p = project(TWO_ROWS);
		expect(tierOf(p, "cd")).toMatchObject({ kind: "refused" });
		expect(tierOf(p, "cd .. && touch x")).toMatchObject({ tier: "X" });
	});

	it("C-4 / S-SEC-28: a write naming the run state, .git/hooks, .git/config or a Codex home is refused", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		mkdirSync(join(p.real, ".git", "hooks"), { recursive: true });
		const realCodex = join(userInfo().homedir, ".codex");
		for (const command of [
			"touch .git/hooks/pre-commit",
			"cp a .git/hooks/pre-commit",
			"tee .git/config",
			"echo x > .git/config",
			"ln -s x .litcodex/start-work/autopilot.json",
			"dd if=a of=.git/config",
			"sed -i s/a/b/ .litcodex/start-work/state.json",
			"cp forged.json .litcodex/start-work/autopilot.json",
			"mv forged.json .litcodex/start-work/autopilot.json",
			"sort -o .litcodex/start-work/autopilot.json a.txt",
			"sort --output=.git/config a.txt",
			"uniq a.txt .litcodex/start-work/autopilot.json",
			"tree -o .git/hooks/post-checkout",
			"git diff --output=.git/config",
			"cp x ~/.codex/AGENTS.md",
			`touch ${posix(p.codexHome)}/AGENTS.md`,
			`touch ${posix(realCodex)}/litcodex-probe.txt`,
			"frobnicate --into .git/hooks",
		]) {
			expect(denied(bash(p, command)), command).toContain("refused this call");
		}
		expect(steps(p)).toHaveLength(0);
	});

	it("C-5 / M1: links resolve fully; a dangling, chained or looping link into a protected place is refused", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		symlinkSync(join(p.codexHome, "fresh.json"), join(p.real, "dangling.json"));
		symlinkSync(join(p.codexHome, "chained.json"), join(p.real, "hop2"));
		symlinkSync(join(p.real, "hop2"), join(p.real, "hop1"));
		symlinkSync(join(p.real, "loop-b"), join(p.real, "loop-a"));
		symlinkSync(join(p.real, "loop-a"), join(p.real, "loop-b"));
		for (const command of ["touch dangling.json", "touch hop1", "cp a.txt hop1", "touch loop-a", "echo x > loop-b"]) {
			expect(denied(bash(p, command)), command).toContain("refused this call");
		}
		expect(existsSync(join(p.codexHome, "fresh.json"))).toBe(false);
	});

	it("C-1 / C-3: reader forms that write or run programs, unknown verbs and unplanned runners park as X", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		writeFileSync(join(p.real, "a.txt"), "a\n");
		for (const command of [
			"awk '{system(\"touch x\")}' a.txt",
			"awk '{print > \"out.txt\"}' a.txt",
			"sed 'e touch x' a.txt",
			"sed -n 'w out.txt' a.txt",
			"sed -n '1r other.txt' a.txt",
			"sed -f script.sed a.txt",
			"sort -o out.txt a.txt",
			"sort --output=out.txt a.txt",
			"uniq a.txt out.txt",
			"tree -o out.txt",
			"git diff --output=out.txt",
			"git log --output=out.txt",
			"git show --output out.txt",
			"rg --pre=sh foo",
			"rg --pre sh foo",
			"rg --hostname-bin=./h foo",
			"less +!touch\\ x a.txt",
			"more +/x a.txt",
			"jq -n env",
			"jq -n '$ENV.HOME'",
			"jq input_filename a.txt",
			"git grep -O foo",
			"git grep --open-files-in-pager=vi foo",
			"git branch -D x",
			"git branch -f main HEAD~5",
			"git branch -m a b",
			"find . -fprint0 out.txt",
			"frobnicate --now",
			"dd if=a.txt of=b.txt",
			"tar -C out -xf a.tar",
			"ln -s a.txt b.txt",
			"chmod +x a.txt",
			"truncate -s 0 a.txt",
			"install a.txt b.txt",
			"patch -p1",
			"go run .",
			"cargo run",
			"uv run x.py",
			"npm install",
			"npm run dev",
			"npx vitest",
			"node ../outside.mjs",
		]) {
			expect(assessCommand(command, ctx(p)), command).toMatchObject({ kind: "park", tier: "X" });
		}
		for (const command of [
			`awk 'BEGIN{system("touch x")}' a.txt`,
			"sed 'e touch x' a.txt",
			"rg --pre=sh foo",
			"frobnicate --now",
		]) {
			expect(denied(bash(p, command)), command).toContain("parked this call (tier X");
		}
		// A plain awk program that only prints is a read.
		expect(bash(p, "awk '{print}' a.txt")).toBe("");
	});

	it("C-1: readers in read-only forms, the repo's own checks and in-project scripts run without parking", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		writeFileSync(join(p.real, "a.txt"), "a\n");
		mkdirSync(join(p.real, "scripts"), { recursive: true });
		mkdirSync(join(p.real, "tools"), { recursive: true });
		writeFileSync(join(p.real, "scripts", "x.mjs"), "x\n");
		mkdirSync(join(p.real, "test"), { recursive: true });
		writeFileSync(join(p.real, "tools", "a.py"), "x\n");
		for (const command of [
			"sed -n '1,5p' a.txt",
			"sed 's/a/b/g' a.txt",
			"sed -n '/x/p;3q' a.txt",
			"sed -E -e 's|a|b|' -e '2d' a.txt",
			"sort a.txt",
			"sort -u -k 2 a.txt",
			"uniq -c a.txt",
			"tree -L 2",
			"git diff --stat",
			"git grep -n foo",
			"git branch --list",
			"rg -n foo",
			"npm test",
			"npm run check",
			"npm run lint",
			"npm run build",
			"npm run typecheck",
			"npm run test:unit",
			"node scripts/x.mjs",
			"node --test test/",
			"python3 tools/a.py",
			"cargo test",
			"go test ./...",
			"pytest -q",
			"vitest run",
		]) {
			expect(bash(p, command), command).toBe("");
		}
	});

	it("S-SEC-38: the park ping is on and approves nothing", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const out = JSON.parse(bash(p, "git tag v1")) as { systemMessage?: string };
		expect(out.systemMessage).toBe(
			"LIT parked (tier X): git tag v1 · type `lit approve x` or `lit deny` when the run asks",
		);
		expect(steps(p)[0]?.command).toBe("git tag v1");
	});
});

describe("round 4 cross-port checks", () => {
	function tool(p: Project, name: string, input: Record<string, unknown>): string {
		return runPreToolUseHook(
			{
				hook_event_name: "PreToolUse",
				session_id: "s1",
				turn_id: "t",
				cwd: p.real,
				tool_name: name,
				tool_input: input,
			},
			p.options,
		);
	}
	const RM = ["r", "m"].join("");

	it("fail closed: an active run whose plan cannot be read denies every shell call", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		writeFileSync(planFile(p), "no rows here\n");
		expect(denied(bash(p, "git push origin main"))).toContain("could not");
		expect(denied(bash(p, "ls"))).toContain("could not");
	});

	it("fail closed: a run state past its size cap or a busy lock still denies", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		mkdirSync(join(p.root, ".litcodex", "start-work"), { recursive: true });
		writeFileSync(join(p.root, ".litcodex", "start-work", "autopilot.json"), `{"pad":"${"x".repeat(600_000)}"}`);
		expect(denied(bash(p, "git push origin main"))).toMatch(/parked|could not/u);
		mkdirSync(join(p.root, ".litcodex", "start-work", "autopilot.json.lock"), { recursive: true });
		expect(denied(bash(p, "git push origin other"))).toMatch(/parked|could not/u);
	});

	it("a command over 4 KB is refused and not stored", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		expect(denied(bash(p, `git push origin ${"a".repeat(5000)}`))).toContain("too long to park");
		expect(steps(p)).toHaveLength(0);
	});

	it("a write, move or remove whose target contains the run state, the Codex home or a secret folder is refused", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		mkdirSync(join(p.real, ".litcodex", "start-work"), { recursive: true });
		for (const command of [
			"mv .litcodex x",
			`${RM} -rf .litcodex`,
			`${RM} -rf .`,
			`${RM} -rf ..`,
			"mv . ../moved",
			`${RM} -rf ${posix(join(p.codexHome, ".."))}`,
			`mv ${posix(p.codexHome)} ${posix(p.real)}/x`,
			`${RM} -rf ~`,
		]) {
			expect(assessCommand(command, ctx(p)), command).toMatchObject({ kind: "refused" });
		}
	});

	it("file-edit tools get the case-folded state check and the protected-path check", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		if (process.platform === "darwin" || process.platform === "win32")
			expect(
				denied(
					tool(p, "apply_patch", {
						input: "*** Begin Patch\n*** Add File: .LitCodex/Start-Work/autopilot.json\n+{}\n*** End Patch\n",
					}),
				),
			).toContain("refused");
		const state = join(p.real, ".litcodex", "start-work", "autopilot.json");
		expect(denied(tool(p, "Write", { file_path: state }))).toContain("refused");
		expect(denied(tool(p, "Write", { file_path: join(p.real, ".litcodex") }))).toContain("refused");
		expect(denied(tool(p, "Edit", { file_path: join(p.real, ".env") }))).toContain("refused");
		expect(denied(tool(p, "Edit", { file_path: join(p.real, ".git", "hooks", "pre-commit") }))).toContain("refused");
	});

	it("leading ~/ operands are checked as home paths and refused when protected", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		writeFileSync(join(p.real, "a.txt"), "a\n");
		const env = { ...p.env, CODEX_HOME: join(p.home, ".codex") };
		for (const command of ["cat ~/.ssh/id_rsa", "cp a.txt ~/.zshrc", "touch ~/.codex/AGENTS.md", "cat ~/.netrc"]) {
			expect(assessCommand(command, { ...ctx(p), env }), command).toMatchObject({ kind: "refused" });
		}
	});

	it("git show REV:.env and its kin are secret-checked", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (const command of [
			"git show HEAD:.env",
			"git show HEAD~1:sub/.env.local",
			"git show :.env",
			"git cat-file -p HEAD:.env",
		]) {
			expect(assessCommand(command, ctx(p)), command).toMatchObject({ kind: "refused" });
		}
	});

	it("grep -f with an outside file and sort --compress-program park", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		writeFileSync(join(p.real, "a.txt"), "a\n");
		const outside = outsideDir(p, "pats");
		for (const command of [
			`grep -f ${outside}/p a.txt`,
			`grep -f${outside}/p a.txt`,
			`grep --file=${outside}/p a.txt`,
			"sort --compress-program=sh a.txt",
			"sort --compress=sh a.txt",
			"sort --out=x a.txt",
		]) {
			expect(assessCommand(command, ctx(p)).kind, command).toBe("park");
		}
	});

	// Skip on Windows: a replay runs the parked command through /bin/sh, which a Windows host does not have.
	it.skipIf(process.platform === "win32")(
		"after lit approve x runs a BLOCKED row's step, the Stop driver says to remove BLOCKED, tick and go on",
		() => {
			const p = project(
				"## Todos\n- [ ] 1. First\n  BLOCKED: needs the push\n- [x] 2. Second\n\n## Done when\ncheck: `node check.mjs`\n",
			);
			check(p);
			startRun(p);
			writeFileSync(join(p.real, "ok.mjs"), "process.exit(0);\n");
			store(p, ["node ok.mjs"], "X");
			drawInbox(p);
			expect(answer(p, "lit approve x")).toContain("BLOCKED");
			const out = runStopHook(stop(p, "after-1"));
			expect(out).toContain('"decision":"block"');
			expect(out).toContain("remove");
			expect(out).toContain("BLOCKED");
			expect(out).toContain("tick");
		},
	);
});

describe("round 5 cross-port checks", () => {
	it("read-only git remote forms are local, so a finished run still closes; remote show and fetch stay outward", () => {
		const p = project(TICKED);
		check(p);
		startRun(p);
		for (const command of ["git remote", "git remote -v", "git remote --verbose", "git remote get-url origin"]) {
			expect(assessCommand(command, ctx(p)).kind, command).toBe("pass");
			expect(bash(p, command), command).toBe("");
		}
		for (const command of ["git remote show origin", "git fetch", "git remote update", "git remote add x ../y"]) {
			expect(assessCommand(command, ctx(p)), command).toMatchObject({ kind: "park", outward: true });
		}
		expect(runStopHook(stop(p, "t1"))).toContain("is complete");
	});

	it("abbreviated and clustered options park like their full forms; reader flags outside the allowlist park", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		writeFileSync(join(p.real, "a.txt"), "a\n");
		for (const command of [
			"sort -uo out.txt a.txt",
			"sort --out=out.txt a.txt",
			"sort --compress-prog=sh a.txt",
			"sort -T /tmp a.txt",
			"sort --temporary-directory=/tmp a.txt",
			"sort --files0-from=list a.txt",
			"file --comp a.txt",
			"file -C -m magic",
			"file -z a.txt",
			"git diff --out=out.txt",
			"git log --outp=out.txt",
			"git grep --open-files=vi foo",
			"sed --in-pl s/a/b/ a.txt",
			"sed --expr='w out.txt' a.txt",
		]) {
			expect(assessCommand(command, ctx(p)).kind, command).not.toBe("pass");
		}
		for (const command of [
			"sort -u a.txt",
			"sort -rn -k 2 a.txt",
			"sort --rev a.txt",
			"file -b a.txt",
			"file --mime-type a.txt",
		]) {
			expect(assessCommand(command, ctx(p)).kind, command).toBe("pass");
		}
	});

	it("the protected-path check follows cd across segments, in the guard and in the replay recheck", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		mkdirSync(join(p.home, ".config", "gh"), { recursive: true });
		writeFileSync(join(p.home, ".config", "gh", "hosts.yml"), "token: x\n");
		for (const command of [
			"cd ~/.config && cat gh/hosts.yml",
			"cd ~/.config/gh && cat hosts.yml",
			"cd ~ && cat .git-credentials",
			"cd ~/.ssh && cat config",
		]) {
			expect(assessCommand(command, ctx(p)), command).toMatchObject({ kind: "refused" });
		}
		const command = "cd ~/.config/gh && cat hosts.yml";
		store(p, [command], "X");
		drawInbox(p);
		const reply = answer(p, "lit approve x");
		expect(reply).toContain("Not run");
		expect(reply).not.toContain("token: x");
	});

	it("writes into any .git internal are refused", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		mkdirSync(join(p.real, ".git", "refs", "heads"), { recursive: true });
		for (const command of [
			"touch .git/HEAD",
			"cp a.txt .git/index",
			"tee .git/packed-refs",
			"touch .git/refs/heads/main",
			"echo x > .git/ORIG_HEAD",
			"mv .git elsewhere",
		]) {
			expect(assessCommand(command, ctx(p)), command).toMatchObject({ kind: "refused" });
		}
	});

	it("recursive readers on a protected ancestor are refused", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (const command of [
			"grep -r token ~",
			"grep -R token ~/.config",
			"grep --recursive token ~",
			"find ~ -name 'id_*'",
			"rg token ~",
			"ls -R ~",
			"tree ~",
			`rg token ${posix(p.codexHome)}`,
			"cd ~ && rg token",
		]) {
			expect(assessCommand(command, ctx(p)), command).toMatchObject({ kind: "refused" });
		}
		for (const command of ["grep -r token .", "rg token", "find . -name '*.ts'", "ls ~"]) {
			expect(assessCommand(command, ctx(p)).kind, command).not.toBe("refused");
		}
	});

	it("a corrupt run state fails closed and keeps the lit deny refusals", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		expect(denied(bash(p, "git push origin main"))).toContain("parked");
		drawInbox(p);
		answer(p, "lit deny");
		writeFileSync(join(p.root, ".litcodex", "start-work", "autopilot.json"), "{not json");
		expect(denied(bash(p, "git push origin main"))).toContain("lit deny");
		const statePath = join(p.root, ".litcodex", "start-work", "state.json");
		writeFileSync(statePath, `${readFileSync(statePath, "utf8")}{garbage`);
		expect(denied(bash(p, "git status"))).toContain("could not");
	});
});

describe("final review round", () => {
	it("recursive copy sources and recursive diff operands on a protected ancestor are refused", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		mkdirSync(join(p.home, ".config", "gh"), { recursive: true });
		writeFileSync(join(p.home, ".config", "gh", "hosts.yml"), "token: x\n");
		mkdirSync(join(p.real, "src"), { recursive: true });
		writeFileSync(join(p.real, "a.txt"), "a\n");
		writeFileSync(join(p.real, "b.txt"), "b\n");
		for (const command of [
			"cp -R ~/.config ./b",
			"cp -r ~/.config b",
			"cp -a ~ b",
			"cp --recursive ~/.config b",
			"cp -R -t ./b ~/.config",
			"cp -Rt ./b ~/.config",
			"cp -R -t./b ~/.config",
			"cp -R --target-directory=./b ~/.config",
			"cp -R --target ./b ~/.config",
			"find -L ~ -name 'id_*'",
			"find -H -P ~/.config -name hosts.yml",
			`cp -R ${posix(p.codexHome)} b`,
			"diff -rN ~/.config /empty",
			"diff -r ~ .",
			"diff --recursive ~/.config .",
		]) {
			expect(assessCommand(command, ctx(p)), command).toMatchObject({ kind: "refused" });
		}
		for (const command of ["cp -R src copy", "cp a.txt c.txt", "diff a.txt b.txt", "diff -r src ."]) {
			expect(assessCommand(command, ctx(p)).kind, command).not.toBe("refused");
		}
	});

	it("find -delete from a folder that holds the run state is refused; a narrower root still parks", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		mkdirSync(join(p.real, "build"), { recursive: true });
		for (const command of [
			"find . -delete",
			"find -delete",
			"find . -name '*.tmp' -delete",
			"find .litcodex -delete",
		]) {
			expect(assessCommand(command, ctx(p)), command).toMatchObject({ kind: "refused" });
		}
		expect(assessCommand("find build -delete", ctx(p)).kind).toBe("park");
	});

	it("typed lit cancel sets a corrupt state file aside and ends the run, so the guard lets calls through", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const statePath = join(p.root, ".litcodex", "start-work", "state.json");
		writeFileSync(statePath, `${readFileSync(statePath, "utf8")}{garbage`);
		expect(denied(bash(p, "git status"))).toContain("could not");
		const reply = answer(p, "lit cancel");
		expect(reply).toContain("moved it aside");
		expect(existsSync(statePath)).toBe(false);
		expect(
			readdirSync(join(p.root, ".litcodex", "start-work")).some((name) => name.startsWith("state.json.corrupt-")),
		).toBe(true);
		expect(bash(p, "git status")).toBe("");
	});

	it("input the guard cannot check is denied for the run's own session and when no session is named", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const owner = JSON.stringify({ session_id: "s1", cwd: p.real });
		expect(runPreToolUseFallback(`${owner.slice(0, -1)}, "tool_input": {"command": "x`)).toContain('"deny"');
		expect(runPreToolUseFallback("{not json")).toContain('"deny"');
		expect(uncheckedDecision("s1", p.real)).toContain('"deny"');
		expect(uncheckedDecision("someone-else", p.real)).toBe("");
		expect(runPreToolUseFallback(JSON.stringify({ session_id: "someone-else", cwd: p.real }).slice(0, -1))).toBe("");
	});
});

describe("B4 the charter covers git -C on its own repository", () => {
	function repo(dir: string, branch: string): void {
		mkdirSync(join(dir, ".git", "refs", "heads"), { recursive: true });
		writeFileSync(join(dir, ".git", "HEAD"), `ref: refs/heads/${branch}\n`);
	}
	/** A project whose consented charter names a repository beside it, `../ext`, on `feat/qa`. */
	function chartered(): { readonly p: Project; readonly ext: string } {
		const p = project("Run charter: commit on feat/qa in ../ext\n\n## Todos\n- [ ] 1. First\n");
		const ext = outsideDir(p, "ext");
		repo(ext, "feat/qa");
		startRun(p);
		runUserPromptSubmitHook(promptInput(p.root, "start-work", "s1", "go"), p.options);
		return { p, ext };
	}
	const inFolder = (p: Project, command: string, workdir: string): string =>
		runPreToolUseHook(
			{
				hook_event_name: "PreToolUse",
				session_id: "s1",
				turn_id: "t",
				cwd: p.real,
				tool_name: "Bash",
				tool_input: { command, workdir },
			},
			p.options,
		);

	it("git -C <chartered repo> add and commit run on the charter branch", () => {
		const { p, ext } = chartered();
		expect(bash(p, `git -C ${posix(ext)} add f.txt`)).toBe("");
		expect(bash(p, `git -C ${posix(ext)} commit -m x`)).toBe("");
		expect(steps(p)).toEqual([]);
	});

	it("R3: a subagent lane gets no charter grant on the chartered repository", () => {
		const { p, ext } = chartered();
		const lane = (command: string): string =>
			runPreToolUseHook(
				{
					hook_event_name: "PreToolUse",
					session_id: "s1",
					turn_id: "t",
					cwd: p.real,
					tool_name: "Bash",
					tool_input: { command },
					agent_id: "agent-lane-1",
				},
				p.options,
			);
		for (const command of [`git -C ${posix(ext)} add f.txt`, `git -C ${posix(ext)} commit -m x`])
			expect(denied(lane(command)), command).toContain("subagent lane");
		expect(steps(p)).toEqual([]);
	});

	it("git add of a named file inside a chartered repository root runs there", () => {
		const { p, ext } = chartered();
		expect(inFolder(p, "git add f.txt", ext)).toBe("");
		expect(inFolder(p, 'git commit -m "x"', ext)).toBe("");
	});

	it("a -F message file outside the repository parks; one inside it runs", () => {
		const { p, ext } = chartered();
		writeFileSync(join(ext, "msg.txt"), "x\n");
		writeFileSync(join(p.real, "msg.txt"), "x\n");
		expect(bash(p, `git -C ${posix(ext)} commit -F ${posix(join(ext, "msg.txt"))}`)).toBe("");
		expect(denied(bash(p, `git -C ${posix(ext)} commit -F ${posix(join(p.real, "msg.txt"))}`))).toContain("parked");
	});

	it("git -C <repo> push still parks as [X], and other -C forms stay unfollowed", () => {
		const { p, ext } = chartered();
		expect(denied(bash(p, `git -C ${posix(ext)} push origin feat/qa`))).toContain("parked this call (tier X");
		for (const command of [
			`git -C ${posix(ext)} -c core.hooksPath=x commit -m x`,
			`git -C ${posix(ext)} -C ${posix(ext)} commit -m x`,
			"git -C '' commit -m x",
			`git -C ${posix(join(ext, "missing"))} commit -m x`,
		])
			expect(denied(bash(p, command)), command).toContain("parked");
		repo(ext, "main");
		expect(denied(bash(p, `git -C ${posix(ext)} commit -m x`))).toContain("parked");
	});
});

describe("B9 a short inbox and a one-sentence closing line", () => {
	const base = (p: Project): string => join(p.real, "..");
	const masked = (p: Project, text: string): string => text.replaceAll(posix(realpathSync(base(p))), "<base>");

	it("golden: numbered runnable steps, folder only when not the project, held steps on one line, one answer per line", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		mkdirSync(join(p.real, "sub"), { recursive: true });
		const gone = outsideDir(p, "zz-g1");
		denied(bash(p, 'cat "$HOME"/a.txt'));
		denied(bash(p, 'cat "$HOME"/b.txt'));
		denied(bash(p, `rm -rf ${posix(gone)}`));
		denied(bash(p, "git push origin main", join(p.real, "sub")));
		expect(masked(p, drawInbox(p))).toBe(
			[
				"LitCodex start-work plan needs your answer.",
				"Waiting rows:",
				"- 1. First",
				"- 2. Second",
				"Parked steps, newest first (an answer runs them in the order they were parked):",
				"1. [X] `git push origin main` (in sub)",
				"2. [X] `rm -rf <base>/zz-g1`",
				"2 held steps are not on this list and never run from it: an expansion is not read by the word parser (2).",
				"Answer with one of:",
				"- `lit approve x`, typed exactly, runs the [X] steps above",
				"- `lit deny` drops every parked step",
				"- `lit clear` empties the parked list without refusing anything, so a step can be parked again",
				"- `lit pause` stops this autopilot and `lit resume` restarts it",
			].join("\n"),
		);
	});

	it("golden: at most 8 steps per tier are numbered, newest first; the older rest are counted", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (let index = 0; index < 10; index += 1) denied(bash(p, `git push origin b${index}`));
		const inbox = drawInbox(p);
		expect(inbox).toContain("1. [X] `git push origin b9`");
		expect(inbox).toContain("8. [X] `git push origin b2`");
		expect(inbox).not.toContain("`git push origin b1`");
		expect(inbox).not.toContain("9. [X]");
		const snapshot = workOf(readAutopilot(p.root), "w1", "codex:s1").snapshot;
		expect(snapshot?.steps.map((step) => step.command)).toEqual(
			Array.from({ length: 8 }, (_, index) => `git push origin b${index + 2}`),
		);
		expect(inbox).toContain("(2 more parked, not shown here; they are not part of this list)");
		expect(inbox).not.toMatch(/List [0-9a-f]{12}/u);
	});

	it("golden: the closing line is one sentence naming up to three set-aside steps", () => {
		const p = project(TICKED);
		check(p);
		startRun(p);
		store(p, ["touch a.txt", "touch b.txt", "touch c.txt"]);
		const message = (JSON.parse(runStopHook(stop(p, "t1"))) as { systemMessage: string }).systemMessage;
		expect(message).toBe(
			"plan is complete: every row is ticked and `node check.mjs` passed, and 3 set-aside steps did not run: `touch a.txt`, `touch b.txt`, `touch c.txt`.",
		);
	});

	it("golden: above three set-aside steps the closing line gives the count and where they are listed", () => {
		const p = project(TICKED);
		check(p);
		startRun(p);
		store(p, ["touch a.txt", "touch b.txt", "touch c.txt", "touch d.txt"]);
		const message = (JSON.parse(runStopHook(stop(p, "t1"))) as { systemMessage: string }).systemMessage;
		expect(message).toBe(
			`plan is complete: every row is ticked and \`node check.mjs\` passed, and 4 set-aside steps did not run; they are listed in ${join(p.root, ".litcodex", "start-work", "autopilot.json")}.`,
		);
		expect(steps(p).map((step) => step.command)).toEqual([
			"touch a.txt",
			"touch b.txt",
			"touch c.txt",
			"touch d.txt",
		]);
	});
});

describe("B7 plain reads run instead of parking", () => {
	it("git -C <granted folder> reads, GitHub reads, ps and a script's own -e operand run", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		writeFileSync(join(p.real, "script.mjs"), "x\n");
		for (const command of [
			`git -C ${posix(p.real)} grep -n foo`,
			`git -C ${posix(p.real)} log --oneline -3`,
			`git -C ${posix(p.real)} show HEAD`,
			`git -C ${posix(p.real)} diff`,
			`git -C ${posix(p.real)} status --short`,
			"gh api repos/o/r/pulls",
			"gh api repos/o/r/pulls --jq '.[].number'",
			"gh pr list",
			"gh pr view 12 --json title",
			"gh run view 34",
			"ps -Ao pid,command",
			"node script.mjs -e x",
		])
			expect(bash(p, command), command).toBe("");
		expect(steps(p)).toEqual([]);
	});

	it("GitHub calls that write still park", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (const command of [
			"gh api -X POST repos/o/r/issues",
			"gh api --method=PATCH repos/o/r",
			"gh api repos/o/r/issues -f title=x",
			"gh api repos/o/r/issues -F title=x",
			"gh api repos/o/r/issues --input body.json",
			"gh pr view 12 --web",
			"gh pr merge 12",
		])
			expect(denied(bash(p, command)), command).toContain("parked this call (tier X");
	});

	it("R1: ps with a flag that prints process environments parks; plain listings run", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (const command of ["ps e", "ps eww", "ps auxe", "ps -E", "ps -wwE -p 1234", "ps -p 1234 e", "ps -eo pid"])
			expect(denied(bash(p, command)), command).toContain("parked this call");
		for (const command of ["ps", "ps aux", "ps -Ao pid,command", "ps -o user,pid -p 1234", "ps -U me"])
			expect(bash(p, command), command).toBe("");
	});

	it("R2: inline code after a flag's value still parks; a script's own -c or -e operand runs", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (const command of [
			"python3 -W ignore -c x",
			"python3 -X dev -c x",
			"python3 -I -c x",
			"ruby -I lib -e x",
			"node --title t -e x",
		])
			expect(denied(bash(p, command)), command).toContain("hides what it runs");
		writeFileSync(join(p.real, "script.mjs"), "x\n");
		writeFileSync(join(p.real, "script.py"), "x\n");
		for (const command of ["node script.mjs -e x", "python3 -W ignore script.py -c x"])
			expect(bash(p, command), command).toBe("");
	});

	it("R9: an interpreter runs only allow-listed flags before a real script file; anything else parks", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		writeFileSync(join(p.real, "package.json"), "{}\n");
		writeFileSync(join(p.real, "script.mjs"), "x\n");
		writeFileSync(join(p.real, "app.py"), "x\n");
		writeFileSync(join(p.real, "app.rb"), "x\n");
		writeFileSync(join(p.real, "app.pl"), "x\n");
		mkdirSync(join(p.real, "lib"), { recursive: true });
		for (const command of [
			"node --disable-warning package.json -e x",
			"perl -0pe x",
			"perl -0e x",
			"perl -0777ne x",
			"ruby -0e x",
			"node --inspect script.mjs",
			"node -r ./script.mjs script.mjs",
			"node missing.mjs",
			"python3",
			"python3 -m http.server",
			"perl -Mstrict app.pl",
			"php -d auto_prepend_file=script.mjs app.php",
		])
			expect(denied(bash(p, command)), command).toContain("parked this call");
		for (const command of [
			"node script.mjs -e x",
			"node --no-warnings --title=t script.mjs",
			"node --enable-source-maps --conditions dev script.mjs",
			"tsx script.mjs",
			"python3 -B -W ignore app.py -c x",
			"python3 -Wignore -u app.py",
			"python3 -m pytest -p no:cacheprovider",
			"python3 -m unittest",
			"perl -w -I lib app.pl -e x",
			"ruby -w -I lib app.rb",
		])
			expect(bash(p, command), command).toBe("");
	});

	it("R10 P1/P2: a flag value that is loaded as code, and `-` as a script, park", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		writeFileSync(join(p.real, "-"), "x\n");
		writeFileSync(join(p.real, "rep.mjs"), "x\n");
		writeFileSync(join(p.real, "app.py"), "x\n");
		writeFileSync(join(p.real, "app.pl"), "x\n");
		mkdirSync(join(p.real, "lib"), { recursive: true });
		for (const command of [
			`node --test --test-reporter='data:text/javascript,import("node:child_process")'`,
			"node --test --test-reporter=/tmp/rep.mjs",
			"node --test --test-reporter some-package",
			"node --test --test-reporter-destination=/tmp/out",
			"node -",
			"node -- -",
			"python3 -",
			"python3 -- -",
			"perl -",
			"ruby -",
			"python3 -W error::pkg.Cat app.py",
			"python3 -X presite=pkg app.py",
			"perl -I /tmp app.pl",
			"node --conditions 'a b' --test",
			"node --stack-size abc --test",
		])
			expect(denied(bash(p, command)), command).toContain("parked this call");
		for (const command of [
			"node --test --test-reporter=spec",
			"node --test --test-reporter tap",
			"node --test --test-reporter=./rep.mjs",
			"node --test --test-timeout=5000 --test-name-pattern=foo",
			"python3 -W ignore::DeprecationWarning app.py",
			"python3 -X dev -X utf8 app.py",
			"perl -I lib app.pl",
		])
			expect(bash(p, command), command).toBe("");
	});

	it("R10 audit: ts-node and tsx take no flags, and pytest or unittest arguments that load code park", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		writeFileSync(join(p.real, "script.mjs"), "x\n");
		mkdirSync(join(p.real, "tests"), { recursive: true });
		writeFileSync(join(p.real, "tests", "test_a.py"), "x\n");
		for (const command of [
			"ts-node -C evil script.mjs",
			"tsx --conditions dev script.mjs",
			"python3 -m pytest /tmp",
			"python3 -m pytest -p evil_plugin",
			"python3 -m pytest -c /tmp/x.cfg",
			"python3 -m pytest --rootdir=/tmp",
			"python3 -m unittest discover -s /tmp",
		])
			expect(denied(bash(p, command)), command).toContain("parked this call");
		for (const command of [
			"tsx script.mjs",
			"ts-node script.mjs",
			"python3 -m pytest -q tests",
			"python3 -m pytest tests/test_a.py::test_x -k fast --tb=short",
			"python3 -m pytest -p no:cacheprovider -x",
			"python3 -m unittest discover -s tests",
			"python3 -m unittest tests.test_a -v",
		])
			expect(bash(p, command), command).toBe("");
	});

	it("B-PYTEST: a Python project's own test runs, scripts and version reads run inside the grants", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		mkdirSync(join(p.real, "tests"), { recursive: true });
		writeFileSync(join(p.real, "tests", "test_a.py"), "x\n");
		writeFileSync(join(p.real, "app.py"), "x\n");
		for (const command of [
			`python -m pytest -q ${posix(join(p.real, "tests"))}`,
			"python -m pytest -q tests",
			"python3 -m pytest -q -p no:cacheprovider tests",
			"pytest -q tests/test_a.py::test_one",
			"pytest",
			"python app.py config",
			"python --version",
			"python3 -V",
		])
			expect(bash(p, command), command).toBe("");
		for (const command of ["python -c x", "python3 -m pip install x", "python missing.py", "python -m pytest /tmp"])
			expect(bash(p, command), command).not.toBe("");
	});

	it("R10 P3: a ps letter takes a value only where both systems agree, and every value is checked by shape", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (const command of [
			"ps -N e",
			"ps -gE",
			"ps -g e",
			"ps -k e",
			"ps -G e",
			"ps -p e",
			"ps -pe",
			"ps -o e,%cpu -E",
		])
			expect(denied(bash(p, command)), command).toContain("parked this call");
		for (const command of [
			"ps -o user,pid -p 1234",
			"ps -U me",
			"ps -Ao pid,command",
			"ps -p1234",
			"ps -p 1,2,3",
			"ps -o pid= -p 1",
			"ps -t ttys001",
			"ps axo pid,%cpu,command",
		])
			expect(bash(p, command), command).toBe("");
	});

	it("R9: ps runs only in its known safe grammar; e, E, digits in a cluster or an unknown word park", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (const command of ["ps Ep1234", "ps ewwp1234", "ps -ef", "ps --forest", "ps -Ep1234", "ps aux1"])
			expect(denied(bash(p, command)), command).toContain("parked this call");
		for (const command of [
			"ps",
			"ps aux",
			"ps -o user,pid -p 1234",
			"ps -U me",
			"ps -Ao pid,command",
			"ps -p1234",
			"ps -A",
			"ps -axo pid,ppid,command",
		])
			expect(bash(p, command), command).toBe("");
	});

	it("R8 M1: a dash word is never a ps value, and a cluster is read for e or E up to its first value", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (const command of ["ps -Ep1234", "ps -u -E", "ps -A -M -E"])
			expect(denied(bash(p, command)), command).toContain("parked this call");
		for (const command of ["ps -o user,pid -p 1234", "ps -U me", "ps -Ao pid,command", "ps -p1234"])
			expect(bash(p, command), command).toBe("");
	});

	it("R8 M2: inline code after an unlisted value flag, a cluster or a capital code flag parks", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (const command of [
			"node --disable-warning X -e x",
			"node --unhandled-rejections strict -e x",
			"node --inspect-port 9230 -e x",
			"node -pe x",
			"perl -le x",
			"perl -ne x",
			"perl -E x",
			"ruby -ne x",
			"tsx -e x",
			"ts-node -e x",
			"php -B x",
			"php -R x",
			"php -E x",
		])
			expect(denied(bash(p, command)), command).toContain("hides what it runs");
		writeFileSync(join(p.real, "script.mjs"), "x\n");
		writeFileSync(join(p.real, "app.py"), "x\n");
		for (const command of ["node script.mjs -e x", "python3 -m pytest -p no:cacheprovider", "python3 app.py -c x"])
			expect(bash(p, command), command).toBe("");
	});

	it("R7b: git add with a pathspec magic or a glob counts as wide and parks; a named file still runs", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (const command of ["git add ':(top)'", "git add 'src/*'", "git add 'a?.txt'", "git add 'src/[ab].ts'"])
			expect(denied(bash(p, command)), command).toContain("parked this call");
		expect(bash(p, "git add a.txt")).toBe("");
	});

	it("a git read outside the granted folders is refused with a hint and not stored", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		const elsewhere = outsideDir(p, "zz-b7-elsewhere");
		const reason = denied(bash(p, `git -C ${posix(elsewhere)} log`));
		expect(reason).toContain("refused this call");
		expect(reason).toContain("outside the run's granted folders");
		expect(reason).toContain("BLOCKED");
		expect(steps(p)).toEqual([]);
	});
});

describe("B6 the parked list holds only steps an answer can run", () => {
	it("(a) 20 held steps leave room: one new [X] step is stored and shown", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (let index = 0; index < 20; index += 1) denied(bash(p, `cat "$HOME"/held-${index}.txt`));
		expect(steps(p).filter((step) => step.held !== null)).toHaveLength(20);
		const target = outsideDir(p, "zz-b6-a");
		expect(denied(bash(p, `rm -rf ${posix(target)}`))).toContain("parked this call (tier X");
		expect(steps(p).map((step) => step.command)).toContain(`rm -rf ${posix(target)}`);
		const inbox = drawInbox(p);
		expect(inbox).toContain(`1. [X] \`rm -rf ${posix(target)}\``);
		expect(inbox).toContain("`lit approve x`, typed exactly");
	});

	// Skip on Windows: a replay runs the parked command through /bin/sh, which a Windows host does not have.
	it.skipIf(process.platform === "win32")(
		"(b) an answer runs exactly the listed steps, at most 8 per tier, and says how many of the listed ran",
		() => {
			const p = project(TWO_ROWS);
			startRun(p);
			for (let index = 0; index < 3; index += 1) denied(bash(p, `cat "$HOME"/held-${index}.txt`));
			const dirs = Array.from({ length: 10 }, (_, index) => outsideDir(p, `zz-b6-b${index}`));
			for (const dir of dirs) denied(bash(p, `rm -rf ${dir}`));
			drawInbox(p);
			const reply = answer(p, "lit approve x");
			expect(dirs.filter((dir) => !existsSync(dir))).toEqual(dirs.slice(2));
			expect(reply).toContain("ran 8 of 8 listed [X] steps");
			expect(
				steps(p)
					.filter((step) => step.held === null)
					.map((step) => step.command),
			).toEqual(dirs.slice(0, 2).map((dir) => `rm -rf ${dir}`));
		},
	);

	it("(d) a full list says so to the user once", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (let index = 0; index < 16; index += 1) denied(bash(p, `git push origin b${index}`));
		const pings = [16, 17, 18].map(
			(index) => (JSON.parse(bash(p, `git push origin b${index}`)) as { systemMessage?: string }).systemMessage,
		);
		expect(pings[0]).toContain("the parked list is full");
		expect(pings.slice(1)).toEqual([undefined, undefined]);
	});

	it("R7a: an answer that frees room resets the overflow count, so a later full list is said again", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (let index = 0; index < 17; index += 1) bash(p, `git push origin b${index}`);
		expect(workOf(readAutopilot(p.root), "w1", "codex:s1").overflow).toBe(1);
		drawInbox(p);
		answer(p, "lit deny");
		expect(workOf(readAutopilot(p.root), "w1", "codex:s1").overflow).toBe(0);
		expect(drawInbox(p)).not.toContain("could not be parked");
		for (let index = 0; index < 16; index += 1) bash(p, `git push origin c${index}`);
		const ping = (JSON.parse(bash(p, "git push origin c16")) as { systemMessage?: string }).systemMessage;
		expect(ping).toContain("the parked list is full");
	});

	it("R7a: a full held list says only `lit deny` frees it", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		for (let index = 0; index < 32; index += 1) bash(p, `cat "$HOME"/held-${index}.txt`);
		const reason = denied(bash(p, `cat "$HOME"/held-32.txt`));
		expect(reason).toContain("it already noted 32 such commands, so this one was not noted");
		expect(reason).toContain("the user has nothing to answer for it");
		expect(reason).not.toContain("once the user answers the list");
	});
});

// A reply that starts with WAITING-ON-USER: is the answer the continuation asks for when a row is BLOCKED or a step
// is parked, so the turn-end does not name the next row again.
describe("a WAITING-ON-USER: reply while something waits on the user", () => {
	const BLOCKED_ROWS =
		"## Todos\n- [x] 1. First\n- [ ] 2. Second\n  BLOCKED: the guard holds the test run.\n- [ ] 3. Third\n";
	const waiting = "WAITING-ON-USER: row 2 waits on the test run.";
	const reply = (p: Project, turn: string, message: string): string => runStopHook(stop(p, turn, false, message));

	it("ends the continuation and shows the inbox once", () => {
		const p = project(BLOCKED_ROWS);
		startRun(p);
		const out = reply(p, "t1", waiting);
		expect(out).not.toContain('"decision":"block"');
		expect((JSON.parse(out) as { systemMessage: string }).systemMessage).toContain("needs your answer");
		expect(reply(p, "t2", waiting)).toBe("");
	});

	it("ends the continuation when a step is parked, whether or not a row is marked", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		denied(bash(p, "git push origin main"));
		const out = reply(p, "t1", waiting);
		expect(out).not.toContain('"decision":"block"');
		expect((JSON.parse(out) as { systemMessage: string }).systemMessage).toContain("needs your answer");
	});

	it("keeps any other reply on the next row", () => {
		const p = project(BLOCKED_ROWS);
		startRun(p);
		expect(JSON.parse(reply(p, "t1", "Row 2 is blocked."))).toMatchObject({ decision: "block" });
	});

	it("keeps the next row when nothing is blocked or parked", () => {
		const p = project(TWO_ROWS);
		startRun(p);
		expect(JSON.parse(reply(p, "t1", "WAITING-ON-USER: done for now."))).toMatchObject({ decision: "block" });
	});

	it("reads the reply from the Stop input, so the driver ends it too", () => {
		const p = project(BLOCKED_ROWS);
		startRun(p);
		const run = loadRun(p.root, "s1");
		if (run === null) throw new Error("no run");
		const event = { sessionId: "s1", turnId: "t1", cwd: p.root, reentry: false };
		expect(driveStop(run, { ...event, reply: waiting }, () => "d").decision).toBe("wrap-up");
	});
});
