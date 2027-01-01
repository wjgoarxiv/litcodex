// src/tern-pane.test.ts — the per-pane state file the LIT card and the status line in Tern read.

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	statSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { recordStartConsent } from "../../start-work-continuation/src/autopilot.js";
import { emptyWork, parkStep, updateAutopilot, withWork } from "../../start-work-continuation/src/autopilot-store.js";
import { readCardStatus } from "./card-status.js";
import {
	runPostToolUseLiveHookCli,
	runPreToolUseLiveHookCli,
	runSessionStartHookCli,
	runStopPlanPersistenceHookCli,
	runSubagentHookCli,
	runUserPromptSubmitHookCli,
} from "./hook-cli.js";
import { recordLaneEvent } from "./lane-state.js";
import { recordStackEvent } from "./workflow-stack.js";

const roots: string[] = [];

afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function workspace(): string {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-tern-")));
	roots.push(root);
	return root;
}

const HOOKS = {
	SessionStart: runSessionStartHookCli,
	UserPromptSubmit: runUserPromptSubmitHookCli,
	PreToolUse: runPreToolUseLiveHookCli,
	PostToolUse: runPostToolUseLiveHookCli,
	Stop: runStopPlanPersistenceHookCli,
};

/** Run one hook the way Codex does and return what it printed. */
async function hook(
	event: keyof typeof HOOKS,
	cwd: string,
	env: NodeJS.ProcessEnv,
	extra: Record<string, unknown> = {},
): Promise<string> {
	const stdin = new PassThrough();
	const stdout = new PassThrough();
	let out = "";
	stdout.on("data", (chunk) => {
		out += chunk.toString();
	});
	stdin.end(
		JSON.stringify({
			hook_event_name: event,
			session_id: "sess-a",
			turn_id: "t1",
			transcript_path: null,
			cwd,
			...extra,
		}),
	);
	if (event === "PreToolUse" || event === "PostToolUse") await HOOKS[event](stdin, stdout, new PassThrough(), { env });
	else await HOOKS[event](stdin, stdout, new PassThrough(), cwd, { env });
	return out;
}

const paneDir = (env: NodeJS.ProcessEnv): string => join(env["CODEX_HOME"] ?? "", "litcodex", "tern");
const paneFile = (env: NodeJS.ProcessEnv, pane = env["TERN_PANE"]): string => join(paneDir(env), `${pane}.json`);
const read = (env: NodeJS.ProcessEnv, pane?: string): Record<string, unknown> =>
	JSON.parse(readFileSync(paneFile(env, pane), "utf8"));
const inPane = (pane: string, home = workspace()): NodeJS.ProcessEnv => ({ CODEX_HOME: home, TERN_PANE: pane });

/** A start-work run of this session: `done` of `total` rows ticked. */
function run(root: string, done: number, total: number): void {
	mkdirSync(join(root, ".litcodex", "plans"), { recursive: true });
	mkdirSync(join(root, ".litcodex", "start-work"), { recursive: true });
	const rows = Array.from({ length: total }, (_, n) => `- [${n < done ? "x" : " "}] ${n + 1}. Do part ${n + 1}`);
	writeFileSync(join(root, ".litcodex", "plans", "tern-hud.md"), `# Plan\n${rows.join("\n")}\n`);
	const work = {
		work_id: "w1",
		status: "active",
		session_ids: ["codex:sess-a"],
		active_plan: ".litcodex/plans/tern-hud.md",
	};
	const state = { active_work_id: "w1", works: { w1: work } };
	writeFileSync(join(root, ".litcodex", "start-work", "state.json"), JSON.stringify(state));
}

describe("the pane file", () => {
	it("follows a chat from its start through work to a question for the user", async () => {
		const root = workspace();
		const env = inPane("7");
		await hook("SessionStart", root, env, { source: "startup" });
		expect(read(env)).toMatchObject({
			version: 1,
			session: "sess-a",
			look: "idle",
			state: "idle",
			title: "ready",
			stages: [],
			lit: null,
		});
		await hook("UserPromptSubmit", root, env, { prompt: "lit-loop fix the secret parser" });
		expect(read(env)).toMatchObject({
			look: "work",
			state: "WORK",
			title: "lit-loop",
			skills: [{ id: "lit-loop", now: true }],
			tool: { name: expect.stringMatching(/^[A-Z]{1,8}$/u) },
			waiting: null,
			last: "lit-loop fix the secret parser",
			lit: { name: "lit-loop", at: expect.any(Number) },
		});
		const { name: word } = read(env)["tool"] as { name: string };
		run(root, 2, 5);
		const tool = { tool_name: "Bash", tool_use_id: "u1", tool_input: { command: "ls" } };
		await hook("PreToolUse", root, env, tool);
		expect(read(env)).toMatchObject({ look: "work", title: "lit-loop", tool: { name: "Bash" } });
		await hook("PostToolUse", root, env, tool);
		expect(read(env)).toMatchObject({ title: "tern-hud", done: 2, total: 5, tool: { name: word } });
		expect(read(env)["next"]).toBe("Do part 3");
		expect(read(env)["stages"]).toContainEqual({ name: "work 2/5", state: "now" });
		await hook("Stop", root, env, {
			stop_hook_active: false,
			last_assistant_message: "Shall I delete the old file?",
		});
		expect(read(env)).toMatchObject({ look: "turn", state: "YOUR TURN", done: 2, total: 5, tool: null });
		expect(read(env)["waiting"]).toEqual(expect.stringMatching(/\S/u));
		expect(read(env)["last"]).toBe("lit-loop fix the secret parser");
		expect(readFileSync(paneFile(env), "utf8")).not.toContain(root);
	});

	it("counts the plan's blocked rows beside done and total, without their reasons", async () => {
		const root = workspace();
		const env = inPane("7");
		await hook("UserPromptSubmit", root, env, { prompt: "lit-loop go on" });
		const tool = { tool_name: "Bash", tool_use_id: "u1", tool_input: { command: "ls" } };
		run(root, 1, 3);
		await hook("PostToolUse", root, env, tool);
		expect(read(env)).toMatchObject({ done: 1, total: 3, blocked: null });
		const plan = join(root, ".litcodex", "plans", "tern-hud.md");
		writeFileSync(plan, `${readFileSync(plan, "utf8")}  BLOCKED: waits on a private key\n`);
		await hook("PostToolUse", root, env, tool);
		expect(read(env)).toMatchObject({ done: 1, total: 3, blocked: 1 });
		expect(read(env)["stages"]).toContainEqual({ name: "work 1/3", state: "now" });
		expect(readFileSync(paneFile(env), "utf8")).not.toContain("private key");
	});

	it("is your turn once every open row carries its note on the line below, and not before", async () => {
		const root = workspace();
		const env = inPane("7");
		await hook("UserPromptSubmit", root, env, { prompt: "$start-work tern-hud" });
		const plan = join(root, ".litcodex", "plans", "tern-hud.md");
		const stop = { stop_hook_active: true, last_assistant_message: "Row 2 cannot go on." };
		run(root, 1, 3);
		writeFileSync(plan, "- [x] 1. One\n- [ ] 2. Two\n  BLOCKED: no key\n- [ ] 3. Three\n");
		await hook("Stop", root, env, stop);
		expect(read(env)).toMatchObject({ look: "idle", state: "READY", waiting: null, blocked: 1 });
		writeFileSync(plan, "- [x] 1. One\n- [ ] 2. Two\n  BLOCKED: no key\n- [ ] 3. Three\n  BLOCKED: after row 2\n");
		await hook("Stop", root, env, stop);
		expect(read(env)).toMatchObject({
			look: "turn",
			state: "YOUR TURN",
			waiting: "a step waits for you",
			blocked: 2,
		});
	});

	it.each(["typed", "carried", "abandoned"])(
		"without a running run a %s plan is your turn once every open row is blocked, on the card and in the Stop card",
		async (how) => {
			const root = workspace();
			const env = inPane("7");
			run(root, 1, 3);
			const state = join(root, ".litcodex", "start-work", "state.json");
			if (how === "abandoned") {
				const ended = JSON.parse(readFileSync(state, "utf8"));
				ended.active_work_id = null;
				ended.works.w1.status = "abandoned";
				writeFileSync(state, JSON.stringify(ended));
			} else rmSync(state);
			const plan = ".litcodex/plans/tern-hud.md";
			if (how === "carried") recordStackEvent(root, "sess-a", { type: "start", skill: "start-work", ref: { plan } });
			await hook("UserPromptSubmit", root, env, { prompt: "$start-work tern-hud" });
			if (how === "typed") recordStartConsent(root, "sess-a", new Date().toISOString(), "tern-hud");
			const stop = { stop_hook_active: false, last_assistant_message: "Nothing more can be done." };
			writeFileSync(join(root, plan), "- [x] 1. One\n- [ ] 2. Two\n  BLOCKED: no key\n- [ ] 3. Three\n");
			expect(await hook("Stop", root, env, stop)).toContain("turn done");
			expect(read(env)).toMatchObject({ look: "idle", state: "READY", waiting: null });
			writeFileSync(join(root, plan), "- [x] 1. One\n- [ ] 2. Two\n  BLOCKED: no key\n- [ ] 3. BLOCKED: Three\n");
			await hook("UserPromptSubmit", root, env, { prompt: "go on" });
			const shown = await hook("Stop", root, env, stop);
			expect(shown).toContain("your turn · every row left is blocked");
			expect(shown).not.toContain("turn done");
			expect(read(env)).toMatchObject({ look: "turn", state: "YOUR TURN", waiting: "a step waits for you" });
			await hook("UserPromptSubmit", root, env, { prompt: "here is the key" });
			expect(read(env)).toMatchObject({ waiting: null });
		},
	);

	it.each(["typed", "carried", "abandoned"])(
		"without a running run a %s plan is done only once no row of it is open",
		async (how) => {
			const root = workspace();
			const env = inPane("7");
			run(root, 1, 2);
			const state = join(root, ".litcodex", "start-work", "state.json");
			if (how === "abandoned") writeFileSync(state, readFileSync(state, "utf8").replace('"active"', '"abandoned"'));
			else rmSync(state);
			const plan = ".litcodex/plans/tern-hud.md";
			if (how === "carried") recordStackEvent(root, "sess-a", { type: "start", skill: "start-work", ref: { plan } });
			await hook("UserPromptSubmit", root, env, { prompt: "$start-work tern-hud" });
			if (how === "typed") recordStartConsent(root, "sess-a", new Date().toISOString(), "tern-hud");
			const stop = { stop_hook_active: false, last_assistant_message: "Row 1 is done." };
			const shown = await hook("Stop", root, env, stop);
			expect(read(env)).toMatchObject({ look: "idle", state: "READY" });
			expect(read(env)["stages"]).not.toContainEqual({ name: "done", state: "done" });
			expect(shown).not.toContain("✓ done");
			expect(readCardStatus("sess-a", env).state).toBe("ignited");
			writeFileSync(join(root, plan), "- [x] 1. One\n- [x] 2. Two\n");
			await hook("Stop", root, env, stop);
			expect(read(env)).toMatchObject({ look: "done", state: "DONE" });
		},
	);

	it("says `thinking` once the fire words are switched off", async () => {
		const env = inPane("7");
		mkdirSync(join(env["CODEX_HOME"] ?? "", "litcodex"), { recursive: true });
		writeFileSync(join(env["CODEX_HOME"] ?? "", "litcodex", "settings.json"), '{"spinner":"off"}');
		await hook("UserPromptSubmit", workspace(), env, { prompt: "lit-loop fix the parser" });
		expect(read(env)["tool"]).toMatchObject({ name: "thinking" });
	});

	it("tells a parked step apart from the question of the last answer, so the sidebar can put it first", async () => {
		const root = workspace();
		const env = inPane("7");
		await hook("UserPromptSubmit", root, env, { prompt: "lit-loop push it" });
		const stop = { stop_hook_active: true, last_assistant_message: "Shall I go on with the rest?" };
		run(root, 1, 2);
		await hook("Stop", root, env, stop);
		expect(read(env)["parked"]).toBeNull();
		run(root, 2, 2);
		updateAutopilot(root, (file) => {
			const { work } = parkStep(
				emptyWork("codex:sess-a"),
				{ command: "git push origin main", cwd: root, tier: "X", held: null, outward: true, row: "2" },
				"2026-12-31T00:00:00.000Z",
			);
			return { next: withWork(file, "w1", work), result: null };
		});
		await hook("Stop", root, env, stop);
		expect(read(env)).toMatchObject({
			look: "turn",
			parked: "`lit approve` runs 1 step · `lit deny` drops it",
			waiting: "answer the question above",
			asks: "answer its question",
		});
	});

	it("keeps only the start of the last request, on one line, and forgets it with the session", async () => {
		const root = workspace();
		const env = inPane("7");
		await hook("UserPromptSubmit", root, env, { prompt: `make\n\tit \u0007red ${"가".repeat(200)} the end` });
		const last = String(read(env)["last"]);
		expect(last).toMatch(/^make it red 가+…$/u);
		expect(last.length).toBeLessThanOrEqual(120);
		await hook("SessionStart", root, env, { source: "startup", session_id: "sess-b" });
		expect(read(env)["last"]).toBeNull();
	});

	it.each([
		["TOKEN=abcdef123456", "abcdef123456"],
		["PASSWORD=hunter22", "hunter22"],
		["SECRET='two words'", "two words"],
		["the key npm_abcdefghijkl", "npm_abcdefghijkl"],
	])("keeps no secret of the last request: %s", async (said, secret) => {
		const env = inPane("7");
		await hook("UserPromptSubmit", workspace(), env, { prompt: `use ${said} for it` });
		expect(read(env)["last"]).toMatch(/^use .* for it$/u);
		expect(readFileSync(paneFile(env), "utf8")).not.toContain(secret);
	});

	it.each([
		[{}, false],
		[{ LITCODEX_HUD_MOTION: "subtle" }, true],
		[{ LITCODEX_HUD_MOTION: "off" }, true],
		[{ LITCODEX_HUD_LOOK: "still" }, true],
	])("with the screen settings %o the card stands still: %s", async (settings, still) => {
		const env = { ...inPane("7"), ...settings };
		await hook("SessionStart", workspace(), env, { source: "startup" });
		expect(read(env)["still"]).toBe(still);
	});

	it("tells the percent of the automatic handoff once the user set one", async () => {
		const root = workspace();
		const env = inPane("7");
		await hook("SessionStart", root, env, { source: "startup" });
		expect(read(env)["handoff"]).toBeNull();
		await hook(
			"SessionStart",
			root,
			{ ...env, LITCODEX_AUTO_HANDOFF: "1", LITCODEX_AUTO_HANDOFF_PERCENT: "35" },
			{ source: "startup" },
		);
		expect(read(env)["handoff"]).toBe(35);
	});

	it("carries the context and quota figures, the branch and the model, and nothing it does not know", async () => {
		const root = workspace();
		const env = inPane("7");
		await hook("SessionStart", root, env, { source: "startup" });
		expect(read(env)["foot"]).toEqual([]);
		mkdirSync(join(root, ".git"));
		writeFileSync(join(root, ".git", "HEAD"), "ref: refs/heads/main\n");
		const [soon, later] = [2, 60].map((hours) => Math.floor(Date.now() / 1000) + hours * 3600) as [number, number];
		const window = (used_percent: number, window_minutes: number, resets_at: number) => ({
			used_percent,
			window_minutes,
			resets_at,
		});
		const info = { last_token_usage: { total_tokens: 135_000 }, model_context_window: 258_000 };
		const payload = {
			type: "token_count",
			info,
			rate_limits: { primary: window(20, 300, soon), secondary: window(53, 10_080, later) },
		};
		writeFileSync(join(root, "rollout.jsonl"), `${JSON.stringify({ type: "event_msg", payload })}\n`);
		await hook("Stop", root, env, { transcript_path: join(root, "rollout.jsonl"), model: "gpt-6-luna" });
		expect(read(env)["foot"]).toEqual([
			{ kind: "ctx", percent: 50, size: "258k" },
			{ kind: "limit", name: "5h", percent: 20, until: soon * 1000, resets: soon * 1000 },
			{ kind: "limit", name: "1w", percent: 53, until: soon * 1000, resets: later * 1000 },
			{ kind: "git", text: "main" },
			{ kind: "model", text: "gpt-6-luna" },
		]);
	});

	it("shows three helpers at most and counts the rest", async () => {
		const root = workspace();
		const env = inPane("7");
		await hook("UserPromptSubmit", root, env, { prompt: "lit-loop fix it" });
		for (const id of ["a1", "a2", "a3", "a4"])
			recordLaneEvent(root, "sess-a", { type: "started", agentId: id, kind: "explorer" }, Date.now());
		await hook("PostToolUse", root, env, { tool_name: "Bash", tool_use_id: "u1" });
		expect(read(env)["helpers"]).toHaveLength(3);
		expect(read(env)).toMatchObject({ more: 1, helpers: [{ state: "running" }, {}, {}] });
		// One comes back while the main chat only waits: the rows follow, the rest of the card stays.
		const stdin = new PassThrough();
		stdin.end(JSON.stringify({ hook_event_name: "SubagentStop", session_id: "sess-a", agent_id: "a4", cwd: root }));
		await runSubagentHookCli("stop", stdin, { env });
		expect(read(env)).toMatchObject({ more: 0, title: "lit-loop", look: "work" });
	});

	it("is private to the user and left alone while nothing changes", async () => {
		const root = workspace();
		const env = inPane("7");
		await hook("UserPromptSubmit", root, env, { prompt: "hello there" });
		expect(statSync(paneFile(env)).mode & 0o777).toBe(0o600);
		const before = statSync(paneFile(env)).ino;
		await hook("UserPromptSubmit", root, env, { prompt: "hello there" });
		expect(statSync(paneFile(env)).ino).toBe(before);
	});

	it("counts a tool that begins as news of the chat", async () => {
		const root = workspace();
		const env = inPane("7");
		await hook("UserPromptSubmit", root, env, { prompt: "lit-loop fix it" });
		writeFileSync(paneFile(env), JSON.stringify({ ...read(env), at: 1 }));
		const before = Date.now();
		await hook("PreToolUse", root, env, { tool_name: "Bash", tool_use_id: "u1", tool_input: { command: "ls" } });
		expect(read(env)["at"]).toBeGreaterThanOrEqual(before);
	});

	it("keeps two chats in one folder apart", async () => {
		const root = workspace();
		const home = workspace();
		await hook("UserPromptSubmit", root, inPane("7", home), { prompt: "lit-loop fix it", session_id: "sess-a" });
		await hook("UserPromptSubmit", root, inPane("8", home), { prompt: "review-work", session_id: "sess-b" });
		expect(read(inPane("7", home))).toMatchObject({ session: "sess-a", state: "WORK" });
		expect(read(inPane("8", home))).toMatchObject({ session: "sess-b", look: "review" });
	});

	it("is written nowhere without a pane number, for a helper, or for a codex started inside another chat", async () => {
		const root = workspace();
		const cases: [NodeJS.ProcessEnv, Record<string, unknown>][] = [
			[{ CODEX_HOME: workspace() }, {}],
			[inPane("../x"), {}],
			[inPane("7"), { agent_id: "helper-1" }],
			[{ ...inPane("7"), CODEX_THREAD_ID: "sess-outer" }, {}],
		];
		for (const [env, extra] of cases) {
			await hook("SessionStart", root, env, { source: "startup", ...extra });
			expect(existsSync(paneDir(env))).toBe(false);
			expect(existsSync(join(paneDir(env), "..", "x.json"))).toBe(false);
		}
		const own = { ...inPane("7"), CODEX_THREAD_ID: "sess-a" };
		await hook("SessionStart", root, own, { source: "startup" });
		expect(read(own)).toMatchObject({ session: "sess-a" });
	});

	it("does not follow a linked folder, and the hook answers the same as outside Tern", async () => {
		const root = workspace();
		const env = inPane("7");
		const elsewhere = workspace();
		mkdirSync(join(env["CODEX_HOME"] ?? "", "litcodex"));
		symlinkSync(elsewhere, paneDir(env));
		const inside = await hook("UserPromptSubmit", root, env, { prompt: "lit-loop fix it" });
		const outside = await hook(
			"UserPromptSubmit",
			workspace(),
			{ CODEX_HOME: workspace() },
			{ prompt: "lit-loop fix it" },
		);
		expect(readdirSync(elsewhere)).toEqual([]);
		expect(inside).toBe(outside);
		expect(inside).toContain("lit-loop");
	});

	it("a new session clears files a day old and keeps the others", async () => {
		const root = workspace();
		const env = inPane("7");
		await hook("SessionStart", root, env, { source: "startup" });
		for (const [pane, hours] of [
			["3", 25],
			["4", 1],
		] as const) {
			writeFileSync(paneFile(env, pane), "{}");
			const at = Date.now() / 1000 - hours * 3600;
			utimesSync(paneFile(env, pane), at, at);
		}
		await hook("SessionStart", root, env, { source: "startup", session_id: "sess-b" });
		expect(readdirSync(paneDir(env)).sort()).toEqual(["4.json", "7.json"]);
		expect(read(env)).toMatchObject({ session: "sess-b" });
	});
});

/** The first line of a helper's session file, as Codex 0.180 writes it. */
function rollout(root: string, id: string, meta: Record<string, unknown>): string {
	const path = join(root, `rollout-${id}.jsonl`);
	const payload = { id, session_id: "sess-a", cwd: root, base_instructions: { text: "secret-word" }, ...meta };
	writeFileSync(path, `${JSON.stringify({ type: "session_meta", payload })}\n`);
	return path;
}

/** Codex tells a helper's start and end with the chat's own session id, and names the helper beside it. */
async function helper(
	kind: "start" | "stop",
	cwd: string,
	env: NodeJS.ProcessEnv,
	extra: Record<string, unknown>,
): Promise<void> {
	const stdin = new PassThrough();
	stdin.end(JSON.stringify({ session_id: "sess-a", turn_id: "h", cwd, agent_type: "default", ...extra }));
	await runSubagentHookCli(kind, stdin, { env });
}

/** Put moments of the pane file back by so many seconds, as if the chat had worked that long. */
function age(env: NodeJS.ProcessEnv, field: "asked" | "row", seconds: number): void {
	const record = read(env);
	const moment = record[field] as { at: number };
	writeFileSync(paneFile(env), JSON.stringify({ ...record, [field]: { ...moment, at: moment.at - seconds * 1000 } }));
}

const timesFile = (env: NodeJS.ProcessEnv): string =>
	join(env["CODEX_HOME"] ?? "", "litcodex/lit-loop/tern-times.json");
const minutes = (span: unknown): number[] => (span as number[]).map((seconds) => Math.round(seconds / 60));

describe("the helpers of a chat", () => {
	it("tells each one's task, name, kind and tool, in a chat without lit too, and nothing it was told to do", async () => {
		const root = workspace();
		const env = inPane("7");
		await hook("UserPromptSubmit", root, env, { prompt: "check the form" });
		const meta = { agent_path: "/root/check_the_form", agent_nickname: "Popper" };
		const own = { agent_id: "h1", agent_type: "litcodex-momus", transcript_path: rollout(root, "h1", meta) };
		await helper("start", root, env, own);
		expect(read(env)["crew"]).toEqual([
			{
				id: "h1",
				name: "Popper",
				kind: "momus",
				task: "check the form",
				state: "running",
				at: expect.any(Number),
				seen: expect.any(Number),
				tool: null,
			},
		]);
		const tool = { ...own, tool_name: "Bash", tool_use_id: "u1", tool_input: { command: "secret-command" } };
		await hook("PreToolUse", root, env, tool);
		expect(read(env)).toMatchObject({ tool: null, crew: [{ state: "running", tool: "Bash" }] });
		await hook("PreToolUse", root, env, { ...tool, tool_name: "collaborationsend_message" });
		expect(read(env)).toMatchObject({ crew: [{ tool: "send_message" }] });
		await helper("stop", root, env, { ...own, last_assistant_message: "secret-answer" });
		expect(read(env)["crew"]).toMatchObject([{ state: "back", tool: null }]);
		expect(readFileSync(paneFile(env), "utf8")).not.toMatch(/secret|rollout|\/root/u);
		await hook("UserPromptSubmit", root, env, { prompt: "and now the page", turn_id: "t2" });
		expect(read(env)["crew"]).toEqual([]);
	});

	it("names a helper of the older kind without a task, and one whose file says nothing by its kind", async () => {
		const root = workspace();
		const env = inPane("7");
		await hook("UserPromptSubmit", root, env, { prompt: "lit-loop fix it" });
		const start = (id: string, path: string) =>
			helper("start", root, env, { agent_id: id, agent_type: "explorer", transcript_path: path });
		await start("h1", rollout(root, "h1", { agent_nickname: "Gauss" }));
		await start("h2", rollout(root, "other", { agent_nickname: "Wrong", agent_path: "/root/wrong" }));
		await start("h3", join(root, "missing.jsonl"));
		await start("h4", rollout(root, "h4", { agent_nickname: "a\u001b[31m", agent_path: "/root/no spaces, please" }));
		expect(read(env)["crew"]).toMatchObject([
			{ name: "Gauss", kind: "explorer", task: null },
			{ name: "helper", kind: "explorer", task: null },
			{ name: "helper", kind: "explorer", task: null },
			{ name: "helper", kind: "explorer", task: null },
		]);
		expect((read(env)["helpers"] as { name: string }[])[0]?.name).toBe("Gauss");
	});

	it("keeps a helper that goes on into the next request", async () => {
		const root = workspace();
		const env = inPane("7");
		await hook("UserPromptSubmit", root, env, { prompt: "hello" });
		await helper("start", root, env, { agent_id: "h1" });
		await helper("start", root, env, { agent_id: "h2" });
		await helper("stop", root, env, { agent_id: "h2" });
		await hook("UserPromptSubmit", root, env, { prompt: "go on", turn_id: "t2" });
		expect(read(env)["crew"]).toMatchObject([{ id: "h1", state: "running" }]);
	});
});

describe("whose turn it is", () => {
	it("knows from the last answer whether anything is asked, and never says what runs in the background", async () => {
		const root = workspace();
		const env = inPane("7");
		const stop = async (last_assistant_message: string | null) => {
			await hook("UserPromptSubmit", root, env, { prompt: "hello" });
			expect(read(env)).toMatchObject({ turn: expect.any(Number), asks: null });
			await hook("Stop", root, env, { last_assistant_message });
			expect(read(env)["turn"]).toBeNull();
			return read(env)["asks"];
		};
		expect(await stop("Done.")).toBe(false);
		expect(await stop("Shall I go on?")).toBe("answer its question");
		expect(await stop("BLOCKED: no key")).toBe("blocked, needs your help");
		expect(await stop("Which one?\n- the first\n- the second")).toBeNull();
		expect(await stop(null)).toBeNull();
		expect(Object.keys(read(env))).not.toContain("runs");
	});

	it("learns how long a workflow usually takes and tells it from the fifth time on", async () => {
		const root = workspace();
		const env = inPane("7");
		let turn = 0;
		const ask = async (prompt: string, seconds: number) => {
			turn += 1;
			await hook("UserPromptSubmit", root, env, { prompt, turn_id: `t${turn}` });
			const { usual } = read(env);
			age(env, "asked", seconds);
			await hook("Stop", root, env, { last_assistant_message: "Done.", turn_id: `t${turn}` });
			return usual;
		};
		expect(await ask("lit-loop fix it", 3)).toBeNull();
		await ask("lit-loop fix it", 7 * 3600);
		expect(existsSync(timesFile(env))).toBe(false);
		for (const each of [2, 4, 6, 8, 30]) expect(await ask("lit-loop fix it", each * 60)).toBeNull();
		expect(minutes(await ask("lit-loop fix it", 60))).toEqual([4, 8]);
		expect(await ask("thank you", 60)).toBeNull();
		const told = JSON.parse(readFileSync(timesFile(env), "utf8"));
		expect(Object.keys(told.kinds)).toEqual(["lit-loop", "chat"]);
		expect(statSync(timesFile(env)).mode & 0o777).toBe(0o600);
		for (let k = 0; k < 25; k += 1) await ask("thank you", 60);
		expect(JSON.parse(readFileSync(timesFile(env), "utf8")).kinds.chat).toHaveLength(20);
		writeFileSync(timesFile(env), "{ broken");
		expect(await ask("lit-loop fix it", 60)).toBeNull();
	});

	it("counts from the request, not from a word typed while Codex works, and not while a helper goes on", async () => {
		const root = workspace();
		const env = inPane("7");
		await hook("UserPromptSubmit", root, env, { prompt: "lit-loop fix it" });
		age(env, "asked", 300);
		const { asked } = read(env);
		await hook("UserPromptSubmit", root, env, { prompt: "the small one first" });
		expect(read(env)["asked"]).toEqual(asked);
		await helper("start", root, env, { agent_id: "h1" });
		await hook("Stop", root, env, { last_assistant_message: "It runs." });
		expect(existsSync(timesFile(env))).toBe(false);
		expect(read(env)["asked"]).toEqual(asked);
	});

	it("stays the user's while a helper works on after the answer", async () => {
		const root = workspace();
		const env = inPane("7");
		await hook("UserPromptSubmit", root, env, { prompt: "lit-loop fix it" });
		await helper("start", root, env, { agent_id: "h1" });
		await hook("Stop", root, env, { last_assistant_message: "Shall I go on?" });
		await hook("PreToolUse", root, env, { agent_id: "h1", tool_name: "Bash", tool_use_id: "u1", tool_input: {} });
		expect(readCardStatus("sess-a", env, Date.now(), { rollout: false })).toMatchObject({
			look: "turn",
			working: false,
		});
		expect(read(env)).toMatchObject({ state: "YOUR TURN", turn: null, crew: [{ tool: "Bash" }] });
	});

	it("tells how long the rest of a plan may take", async () => {
		const root = workspace();
		const env = inPane("7");
		run(root, 0, 9);
		await hook("UserPromptSubmit", root, env, { prompt: "lit-loop go on with the plan" });
		for (let done = 1; done <= 5; done += 1) {
			expect(read(env)["left"]).toBeNull();
			run(root, done, 9);
			age(env, "row", done * 60);
			await hook("PostToolUse", root, env, { tool_name: "Bash", tool_use_id: "u1" });
		}
		expect(read(env)["usual"]).toBeNull();
		expect(minutes(read(env)["left"])).toEqual([8, 16]);
		// Two of the four rows left are blocked and take no time.
		const plan = join(root, ".litcodex", "plans", "tern-hud.md");
		const text = readFileSync(plan, "utf8").replace(/^(- \[ \] [67]\..*)$/gmu, "$1\n  BLOCKED: no key");
		writeFileSync(plan, text);
		await hook("PostToolUse", root, env, { tool_name: "Bash", tool_use_id: "u1" });
		expect(minutes(read(env)["left"])).toEqual([4, 8]);
	});

	it("leaves no lock behind and takes over one a killed hook left", async () => {
		const root = workspace();
		const env = inPane("7");
		await hook("SessionStart", root, env, { source: "startup" });
		writeFileSync(`${paneFile(env)}.lock`, "");
		const old = Date.now() / 1000 - 60;
		utimesSync(`${paneFile(env)}.lock`, old, old);
		await hook("UserPromptSubmit", root, env, { prompt: "hello" });
		expect(read(env)["last"]).toBe("hello");
		expect(readdirSync(paneDir(env))).toEqual(["7.json"]);
	});
});
