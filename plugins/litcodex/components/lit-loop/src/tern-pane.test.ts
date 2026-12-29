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
import {
	runPostToolUseLiveHookCli,
	runPreToolUseLiveHookCli,
	runSessionStartHookCli,
	runStopPlanPersistenceHookCli,
	runSubagentHookCli,
	runUserPromptSubmitHookCli,
} from "./hook-cli.js";
import { recordLaneEvent } from "./lane-state.js";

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
			tool: { name: "thinking" },
			waiting: null,
			last: "lit-loop fix the secret parser",
			lit: { name: "lit-loop", at: expect.any(Number) },
		});
		run(root, 2, 5);
		const tool = { tool_name: "Bash", tool_use_id: "u1", tool_input: { command: "ls" } };
		await hook("PreToolUse", root, env, tool);
		expect(read(env)).toMatchObject({ look: "work", title: "lit-loop", tool: { name: "Bash" } });
		await hook("PostToolUse", root, env, tool);
		expect(read(env)).toMatchObject({ title: "tern-hud", done: 2, total: 5, tool: { name: "thinking" } });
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
