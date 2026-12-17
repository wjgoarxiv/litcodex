import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough, Writable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readCardStatus } from "./card-status.js";
import { readEvidenceView, renderEvidenceView } from "./evidence-view.js";
import { runStopPlanPersistenceHookCli } from "./hook-cli.js";
import type { HudView } from "./hud.js";
import { composeCard } from "./hud-card.js";
import { writeThreadPointer } from "./live-step.js";
import { loopCommand } from "./loop-cli.js";
import { evaluateAutoloopStop, notePause } from "./loop-guards.js";
import { statuslineText } from "./statusline.js";
import { recordWorkflowTurn } from "./workflow-map.js";

const CLOCK = () => "2026-12-16T12:00:00.000Z";
let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "lit-loop-guards-"));
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

function sink() {
	let text = "";
	return {
		stream: {
			write: (chunk: string): boolean => {
				text += chunk;
				return true;
			},
		} as unknown as NodeJS.WritableStream,
		get text() {
			return text;
		},
	};
}

async function run(argv: string[], session = ""): Promise<{ code: number; out: string; err: string }> {
	const out = sink();
	const err = sink();
	const stdin = { on: () => undefined } as unknown as NodeJS.ReadableStream;
	const code = await loopCommand(
		[...argv, "--session", session],
		{ stdout: out.stream, stderr: err.stream, stdin, cwd: root },
		CLOCK,
	);
	return { code, out: out.text, err: err.text };
}

async function goalWithCriteria(session = ""): Promise<string> {
	await run(["create", "--brief", "- Ship the report"], session);
	const started = await run(["run", "--json"], session);
	return JSON.parse(started.out).goal.id as string;
}

const pass = (goal: string, criterion: string, extra: string[] = [], session = "") =>
	run(
		[
			"record-evidence",
			"--goal-id",
			goal,
			"--criterion-id",
			criterion,
			"--status",
			"pass",
			"--evidence",
			"ok",
			...extra,
		],
		session,
	);

describe("X10: stale evidence reopens a passed criterion before completion", () => {
	it("--inputs binds a pass to each file's hash; an edited input reopens it as stale and completion is refused", async () => {
		const goal = await goalWithCriteria();
		writeFileSync(join(root, "report.md"), "v1");
		await pass(goal, "C001", ["--inputs", "report.md"]);
		await pass(goal, "C002");
		await pass(goal, "C003");
		writeFileSync(join(root, "report.md"), "v2");
		const status = await run(["status"]);
		expect(status.out).toMatch(/stale.*report\.md/u);
		const done = await run(["checkpoint", "--goal-id", goal, "--status", "complete", "--evidence", "done", "--json"]);
		expect(done.code).toBe(3);
		expect(done.out).toContain("report.md");
		const plan = JSON.parse(readFileSync(join(root, ".litcodex", "lit-loop", "goals.json"), "utf8"));
		expect(plan.goals[0].successCriteria[0].status).toBe("pending");
		expect(plan.goals[0].status).not.toBe("complete");
	});

	it("a vanished input is stale too; an input that does not exist at record time is refused", async () => {
		const goal = await goalWithCriteria();
		expect((await pass(goal, "C001", ["--inputs", "missing.md"])).code).toBe(2);
		writeFileSync(join(root, "a.md"), "x");
		await pass(goal, "C001", ["--inputs", "a.md"]);
		rmSync(join(root, "a.md"));
		expect((await run(["status"])).out).toMatch(/stale.*a\.md/u);
	});

	it("an input outside the project is refused", async () => {
		const goal = await goalWithCriteria();
		expect((await pass(goal, "C001", ["--inputs", "../outside.md"])).code).toBe(2);
	});
});

describe("C16: steering is a structured decision, shown in status", () => {
	it("free text alone is refused; a named decision with a reason is recorded and shown", async () => {
		await goalWithCriteria();
		const free = await run(["steer", "maybe try another approach"]);
		expect(free.code).toBe(2);
		expect(free.err).toContain("--decision");
		expect((await run(["steer", "--decision", "wander", "--reason", "x"])).code).toBe(2);
		expect((await run(["steer", "--decision", "narrow"])).code).toBe(2);
		const ok = await run(["steer", "--decision", "narrow", "--reason", "Only the CSV path matters"]);
		expect(ok.code, ok.err).toBe(0);
		const status = await run(["status"]);
		expect(status.out).toContain("last steering: narrow (Only the CSV path matters)");
		const ledger = readFileSync(join(root, ".litcodex", "lit-loop", "steering.jsonl"), "utf8")
			.trim()
			.split("\n");
		expect(JSON.parse(ledger.at(-1) as string)).toMatchObject({ decision: "narrow", at: CLOCK() });
	});
});

describe("X09: the unknown register", () => {
	it("an open KU/UK/UU needs a probe; KK does not", async () => {
		await goalWithCriteria();
		const refused = await run(["unknown", "add", "--kind", "KU", "--critical", "--text", "Which API version?"]);
		expect(refused.code).toBe(2);
		expect(refused.err).toContain("--probe");
		expect((await run(["unknown", "add", "--kind", "KK", "--text", "Node 22 is required"])).code).toBe(0);
		expect((await run(["unknown", "add", "--kind", "XX", "--text", "x"])).code).toBe(2);
	});

	it("must never: an open critical unknown refuses completion; resolving it with evidence allows it", async () => {
		const goal = await goalWithCriteria();
		const added = await run([
			"unknown",
			"add",
			"--kind",
			"KU",
			"--critical",
			"--probe",
			"curl -sI localhost:3000/v2",
			"--text",
			"Which API version?",
			"--json",
		]);
		const id = JSON.parse(added.out).unknown.id as string;
		for (const c of ["C001", "C002", "C003"]) await pass(goal, c);
		const refused = await run(["checkpoint", "--goal-id", goal, "--status", "complete", "--evidence", "done"]);
		expect(refused.code).toBe(3);
		expect(refused.err).toContain("Which API version?");
		expect((await run(["unknown", "resolve", id])).code).toBe(2);
		expect((await run(["unknown", "resolve", id, "--evidence", "v2 answers 200"])).code).toBe(0);
		expect((await run(["unknown", "list"])).out).toContain("resolved");
		expect((await run(["checkpoint", "--goal-id", goal, "--status", "complete", "--evidence", "done"])).code).toBe(0);
	});
});

describe("X08: the lit-loop autoloop at Stop", () => {
	const SESSION = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
	const NOW = Date.parse("2026-12-16T12:00:00.000Z");
	const stop = (now = NOW, turnId = "t1", extra: Partial<Parameters<typeof evaluateAutoloopStop>[0]> = {}) =>
		evaluateAutoloopStop({ cwd: root, sessionId: SESSION, turnId, mode: "lit-loop", now, ...extra });

	it("1. open criteria: the stop is blocked naming the next open criterion; the count is 1", async () => {
		await goalWithCriteria(SESSION);
		const result = stop();
		expect(result).toMatch(/C001/u);
		expect(result).toMatch(/1\/8/u);
	});

	it("2. the ninth stop is allowed with a cap note", async () => {
		await goalWithCriteria(SESSION);
		for (let i = 1; i <= 8; i += 1) expect(stop(NOW + i)).not.toBeNull();
		expect(stop(NOW + 9)).toBeNull();
	});

	it("3. must never: a counter that cannot be written lets the stop through", async () => {
		await goalWithCriteria(SESSION);
		mkdirSync(join(root, ".litcodex", "lit-loop", SESSION, "autoloop.json"), { recursive: true });
		expect(stop()).toBeNull();
	});

	it("4. thirty minutes after the first block the stop is allowed", async () => {
		await goalWithCriteria(SESSION);
		expect(stop()).not.toBeNull();
		expect(stop(NOW + 31 * 60_000)).toBeNull();
	});

	it("5. a pause word lets that turn end; the next turn blocks again", async () => {
		await goalWithCriteria(SESSION);
		notePause(root, SESSION, "t1", "pause");
		expect(stop(NOW, "t1")).toBeNull();
		expect(stop(NOW + 1, "t2")).not.toBeNull();
		notePause(root, SESSION, "t3", "keep going and fix the pause button");
		expect(stop(NOW + 2, "t3")).not.toBeNull();
	});

	it("the Stop hook sends a lit-loop turn back with the reason", async () => {
		await goalWithCriteria(SESSION);
		recordWorkflowTurn(root, SESSION, "t1", "lit-loop", NOW - 1000);
		const stdin = new PassThrough();
		let text = "";
		const out = new Writable({
			write(chunk, _enc, cb) {
				text += String(chunk);
				cb();
			},
		});
		const sinkErr = new Writable({ write: (_c, _e, cb) => cb() });
		const done = runStopPlanPersistenceHookCli(stdin, out, sinkErr, root, { env: {}, now: NOW });
		stdin.end(
			JSON.stringify({
				hook_event_name: "Stop",
				session_id: SESSION,
				turn_id: "t1",
				cwd: root,
				stop_hook_active: false,
				last_assistant_message: "Working.",
			}),
		);
		await done;
		expect(JSON.parse(text)).toMatchObject({ decision: "block" });
		expect(text).toContain("autoloop 1/8");
	});

	it("6. the card, the status line and `evidence` show n/8 and the minutes left from the brake's own file", async () => {
		await goalWithCriteria(SESSION);
		expect(stop()).not.toBeNull();
		expect(stop(NOW + 60_000)).not.toBeNull();
		const env = { HOME: root, CODEX_HOME: join(root, ".codex-home") };
		writeThreadPointer(env, SESSION, root, NOW);
		recordWorkflowTurn(root, SESSION, "t1", "lit-loop", NOW);
		const later = NOW + 5 * 60_000;
		const status = readCardStatus(SESSION, env, later, { rollout: false, loadedVersion: null });
		expect(status.autoloop).toEqual({ blocks: 2, max: 8, minutesLeft: 25 });
		expect(statuslineText(status, { width: 300, color: false })).toContain("autoloop 2/8 · 25m left");
		const view: HudView = {
			session: { id: SESSION, folder: root, lastSeen: later },
			wanted: null,
			status,
			unreadable: [],
		};
		const hud = composeCard(view, { width: 110, rows: 12, caps: false, now: later })
			.paint(0)
			.map((row) => row.map((cell) => cell.text).join(""))
			.join("\n");
		expect(hud).toContain("autoloop 2/8 · 25m left");
		expect(renderEvidenceView(readEvidenceView(root, SESSION, env, later))).toContain("autoloop: 2/8 · 25 min left");
	});

	it("no loop plan, all criteria passed, or another mode: nothing", async () => {
		expect(stop()).toBeNull();
		const goal = await goalWithCriteria(SESSION);
		expect(stop(NOW, "t1", { mode: "start-work" })).toBeNull();
		for (const c of ["C001", "C002", "C003"]) await pass(goal, c, [], SESSION);
		expect(stop()).toBeNull();
	});
});
