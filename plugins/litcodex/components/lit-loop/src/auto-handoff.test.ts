// src/auto-handoff.test.ts — automatic handoff (on by default): switch, crossing, reload, hook wiring.

import {
	appendFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { routeOutput } from "../test/route-output.js";
import {
	AUTO_ON_COMMAND,
	HANDOFF_MARKER_LABEL,
	readContextPercent,
	resumeLine,
	SAVED_LINE_HOST_COMPACTS,
	SAVED_LINE_RUN_COMPACT,
	SAVED_LINE_RUN_COMPACT_OFFER,
	SAVED_LINE_RUN_CONTINUES,
} from "./auto-handoff.js";
import {
	applyAutoHandoffRoute,
	DEFAULT_AUTO_HANDOFF_PERCENT,
	HOST_COMPACT_BEGIN,
	HOST_COMPACT_KEY,
	hostCompactsAt,
	loadAutoHandoffState,
	parseAutoHandoffRoute,
	projectTrusted,
	RUN_RESUME_NOTE,
	readProjectCompaction,
	resolveAutoHandoff,
} from "./auto-handoff-settings.js";
import {
	type AutoHandoffHookOptions,
	runPostCompactHookCli,
	runSessionStartHookCli,
	runStopPlanPersistenceHookCli,
	runUserPromptSubmitHookCli,
} from "./hook-cli.js";

const roots: string[] = [];

afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function workspace(): string {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-auto-handoff-")));
	roots.push(root);
	return root;
}

const NO_ENV: NodeJS.ProcessEnv = {};
const OFF_ENV: NodeJS.ProcessEnv = { LITCODEX_AUTO_HANDOFF: "0" };

/** An isolated CODEX_HOME whose config marks `project` as `level` (nothing when level is null). */
function codexHomeFor(project: string, level: "trusted" | "untrusted" | null): NodeJS.ProcessEnv {
	const home = workspace();
	if (level !== null) writeFileSync(join(home, "config.toml"), `[projects."${project}"]\ntrust_level = "${level}"\n`);
	return { CODEX_HOME: home };
}

/** A rollout-shaped transcript whose last usage record is `tokens` of `window`. */
function transcript(root: string, tokens: number, window = 100_000, name = "rollout.jsonl"): string {
	const path = join(root, name);
	const usage = {
		total_tokens: tokens,
		input_tokens: tokens,
		output_tokens: 0,
		cached_input_tokens: 0,
		reasoning_output_tokens: 0,
	};
	const event = {
		type: "event_msg",
		payload: {
			type: "token_count",
			info: { total_token_usage: usage, last_token_usage: usage, model_context_window: window },
		},
	};
	writeFileSync(path, `${JSON.stringify({ type: "session_meta", payload: {} })}\n${JSON.stringify(event)}\n`);
	return path;
}

function setTranscriptTokens(path: string, tokens: number, window = 100_000): void {
	const usage = { total_tokens: tokens, input_tokens: tokens, output_tokens: 0 };
	appendFileSync(
		path,
		`${JSON.stringify({ type: "event_msg", payload: { type: "token_count", info: { last_token_usage: usage, model_context_window: window } } })}\n`,
	);
}

interface Result {
	code: number;
	stdout: string;
}

async function drive(
	entry: typeof runStopPlanPersistenceHookCli,
	payload: Record<string, unknown>,
	root: string,
	options: AutoHandoffHookOptions = {},
): Promise<Result> {
	const stdin = new PassThrough();
	const stdout = new PassThrough();
	const stderr = new PassThrough();
	let out = "";
	stdout.on("data", (chunk) => {
		out += chunk.toString();
	});
	stdin.end(JSON.stringify(payload));
	const code = await entry(stdin, stdout, stderr, root, options);
	return { code, stdout: out };
}

function stop(
	root: string,
	transcriptPath: string,
	extra: Record<string, unknown> = {},
	sessionId = "sess-a",
	env: NodeJS.ProcessEnv = ON_60,
) {
	return drive(
		runStopPlanPersistenceHookCli,
		{
			hook_event_name: "Stop",
			session_id: sessionId,
			turn_id: "t1",
			transcript_path: transcriptPath,
			cwd: root,
			model: "gpt-5.6-luna",
			permission_mode: "default",
			stop_hook_active: false,
			last_assistant_message: "done",
			...extra,
		},
		root,
		{ env, now: 1_000_000 },
	);
}

const ON_60: NodeJS.ProcessEnv = { LITCODEX_AUTO_HANDOFF: "1", LITCODEX_AUTO_HANDOFF_PERCENT: "60" };

/** Drive UserPromptSubmit directly with the auto-handoff options. */
async function submit(root: string, text: string, env: NodeJS.ProcessEnv, sessionId = "sess-a"): Promise<Result> {
	const stdin = new PassThrough();
	const stdout = new PassThrough();
	const stderr = new PassThrough();
	let out = "";
	stdout.on("data", (chunk) => {
		out += chunk.toString();
	});
	stdin.end(
		JSON.stringify({
			hook_event_name: "UserPromptSubmit",
			session_id: sessionId,
			turn_id: "t2",
			transcript_path: null,
			cwd: root,
			model: "gpt-5.6-luna",
			permission_mode: "default",
			prompt: text,
		}),
	);
	const code = await runUserPromptSubmitHookCli(stdin, stdout, stderr, root, { env });
	return { code, stdout: out };
}

function postCompact(root: string, sessionId = "sess-a") {
	return drive(
		runPostCompactHookCli as unknown as typeof runStopPlanPersistenceHookCli,
		{
			hook_event_name: "PostCompact",
			session_id: sessionId,
			turn_id: "t1",
			transcript_path: null,
			cwd: root,
			trigger: "auto",
		},
		root,
	);
}

function sessionStart(root: string, source: string, env: NodeJS.ProcessEnv = ON_60, sessionId = "sess-a") {
	return drive(
		runSessionStartHookCli,
		{ hook_event_name: "SessionStart", session_id: sessionId, transcript_path: null, cwd: root, source },
		root,
		{ env },
	);
}

function writeHandoff(root: string, body: string, mtimeMs: number, relative = "HANDOFF.md"): string {
	const path = join(root, relative);
	mkdirSync(join(path, ".."), { recursive: true });
	writeFileSync(path, body);
	utimesSync(path, mtimeMs / 1000, mtimeMs / 1000);
	return path;
}

function context(result: Result): string {
	const parsed = JSON.parse(result.stdout) as { hookSpecificOutput?: { additionalContext?: string } };
	return parsed.hookSpecificOutput?.additionalContext ?? "";
}

describe("the switch: on by default, one command or variable turns it off", () => {
	it("is on at the default percent with no environment and no stored choice", () => {
		const root = workspace();
		expect(DEFAULT_AUTO_HANDOFF_PERCENT).toBe(40);
		expect(loadAutoHandoffState(root, NO_ENV)).toEqual({
			active: true,
			percent: DEFAULT_AUTO_HANDOFF_PERCENT,
			source: "default",
			warnings: [],
		});
	});

	it("is turned off by the stored choice, by the environment, and by a settings file it cannot read", () => {
		const root = workspace();
		applyAutoHandoffRoute(root, NO_ENV, { action: "off" });
		expect(loadAutoHandoffState(root, NO_ENV)).toMatchObject({ active: false });
		const other = workspace();
		expect(loadAutoHandoffState(other, OFF_ENV)).toMatchObject({ active: false });
		mkdirSync(join(other, ".litcodex", "auto-handoff"), { recursive: true });
		writeFileSync(join(other, ".litcodex", "auto-handoff", "settings.json"), "{not json");
		const unreadable = loadAutoHandoffState(other, NO_ENV);
		expect(unreadable.active).toBe(false);
		expect(unreadable.warnings.join(" ")).toContain("could not be read");
	});

	it("turns on from the two environment variables", () => {
		const state = resolveAutoHandoff(ON_60, { enabled: false, percent: null });
		expect(state).toMatchObject({ active: true, percent: 60, source: "environment", warnings: [] });
	});

	it("takes the default percent when the flag is on and none is given", () => {
		const state = resolveAutoHandoff({ LITCODEX_AUTO_HANDOFF: "1" }, { enabled: false, percent: null });
		expect(state).toMatchObject({ active: true, percent: DEFAULT_AUTO_HANDOFF_PERCENT, warnings: [] });
	});

	it.each(["0", "100", "abc", "5.5", "-3", "60%", "1e1", "007"])(
		"treats percent %j as invalid: off, with a warning",
		(raw) => {
			const state = resolveAutoHandoff(
				{ LITCODEX_AUTO_HANDOFF: "1", LITCODEX_AUTO_HANDOFF_PERCENT: raw },
				{ enabled: true, percent: 40 },
			);
			expect(state.active).toBe(false);
			expect(state.warnings.join(" ")).toContain("LITCODEX_AUTO_HANDOFF_PERCENT");
		},
	);

	it("lets the environment switch it off over a stored on", () => {
		const state = resolveAutoHandoff({ LITCODEX_AUTO_HANDOFF: "0" }, { enabled: true, percent: 50 });
		expect(state).toMatchObject({ active: false, percent: 50 });
	});

	it("accepts only the complete route prompt", () => {
		expect(parseAutoHandoffRoute("lit-handoff auto on 60")).toEqual({ action: "on", argument: "60" });
		expect(parseAutoHandoffRoute("  LIT-HANDOFF   Auto   OFF  ")).toEqual({ action: "off" });
		expect(parseAutoHandoffRoute("lit-handoff auto status")).toEqual({ action: "status" });
		expect(parseAutoHandoffRoute("lit-handoff auto on")).toEqual({ action: "on", argument: null });
		expect(parseAutoHandoffRoute("lit-handoff auto on 60 compact")).toEqual({
			action: "on",
			argument: "60",
			compact: true,
		});
		expect(parseAutoHandoffRoute("lit-handoff auto on compact")).toEqual({
			action: "on",
			argument: null,
			compact: true,
		});
		expect(parseAutoHandoffRoute("lit-handoff auto")).toEqual({ action: "usage" });
		expect(parseAutoHandoffRoute("lit-handoff auto maybe")).toEqual({ action: "usage" });
		expect(parseAutoHandoffRoute("please lit-handoff auto on 60")).toBeNull();
		expect(parseAutoHandoffRoute("lit-handoff automatic")).toBeNull();
		expect(parseAutoHandoffRoute("handoff")).toBeNull();
	});
});

describe("the route: on, off, status, and the project compaction setting", () => {
	it("M03: plain on <percent> saves the handoff and reminds; it never writes the Codex compaction key", () => {
		const root = workspace();
		const message = applyAutoHandoffRoute(root, NO_ENV, { action: "on", argument: "60" });
		expect(message).toContain("ON at 60%");
		expect(message).toContain("run /compact yourself");
		expect(message).toContain("lit-handoff auto on 60 compact");
		expect(readProjectCompaction(root)).toEqual({ kind: "absent" });
	});

	it("M03: plain on after `on compact` removes the managed compaction key", () => {
		const root = workspace();
		applyAutoHandoffRoute(root, NO_ENV, { action: "on", argument: "60", compact: true });
		expect(readProjectCompaction(root)).toEqual({ kind: "managed", percent: 60 });
		applyAutoHandoffRoute(root, NO_ENV, { action: "on", argument: "60" });
		expect(readProjectCompaction(root)).toEqual({ kind: "absent" });
	});

	it("on <percent> compact stores the choice and asks Codex to compact after the handoff turn", () => {
		const root = workspace();
		const env = codexHomeFor(root, "trusted");
		const message = applyAutoHandoffRoute(root, env, { action: "on", argument: "60", compact: true });
		expect(message).toContain("ON at 60%");
		expect(loadAutoHandoffState(root, env)).toMatchObject({ active: true, percent: 60, source: "command" });
		expect(readProjectCompaction(root)).toEqual({ kind: "managed", percent: 60 });
		expect(readFileSync(join(root, ".codex", "config.toml"), "utf8")).toContain(`${HOST_COMPACT_KEY} = 60`);
		expect(hostCompactsAt(root, 60, env)).toBe(true);
		expect(message).toContain("Codex compacts the conversation");
		expect(message).not.toContain("/compact yourself");
	});

	it("does not claim Codex compacts in a project Codex has not been told to trust", () => {
		const root = workspace();
		for (const level of [null, "untrusted"] as const) {
			const env = codexHomeFor(root, level);
			const message = applyAutoHandoffRoute(root, env, { action: "on", argument: "60", compact: true });
			expect(readProjectCompaction(root)).toEqual({ kind: "managed", percent: 60 });
			expect(hostCompactsAt(root, 60, env)).toBe(false);
			expect(message).not.toContain("Codex compacts the conversation");
			expect(message).toContain("asked to run /compact yourself");
			expect(message).toContain("trust this project");
			expect(applyAutoHandoffRoute(root, env, { action: "status" })).toContain("run /compact yourself");
		}
	});

	it("reads trust from the exact project table and ignores other projects and comments", () => {
		const root = workspace();
		const home = workspace();
		const config = join(home, "config.toml");
		const env = { CODEX_HOME: home };
		writeFileSync(config, `[projects."${root}-other"]\ntrust_level = "trusted"\n`);
		expect(projectTrusted(root, env)).toBe(false);
		writeFileSync(config, `[projects."${root}"]\n# trust_level = "trusted"\ntrust_level = "untrusted"\n`);
		expect(projectTrusted(root, env)).toBe(false);
		writeFileSync(
			config,
			`model = "x"\n[projects."${root}"]\ntrust_level = "trusted" # yes\n\n[features]\nhooks = true\n`,
		);
		expect(projectTrusted(root, env)).toBe(true);
		writeFileSync(config, `[projects.'${root}']\ntrust_level = 'trusted'\n`);
		expect(projectTrusted(root, env)).toBe(true);
		rmSync(config);
		expect(projectTrusted(root, env)).toBe(false);
	});

	it("off keeps the last percent and removes only the managed block", () => {
		const root = workspace();
		mkdirSync(join(root, ".codex"));
		writeFileSync(join(root, ".codex", "config.toml"), 'model = "x"\n\n[features]\nhooks = true\n');
		applyAutoHandoffRoute(root, NO_ENV, { action: "on", argument: "55", compact: true });
		expect(readFileSync(join(root, ".codex", "config.toml"), "utf8")).toContain("hooks = true");
		const message = applyAutoHandoffRoute(root, NO_ENV, { action: "off" });
		expect(message).toContain("OFF");
		expect(message).toContain("55%");
		expect(readFileSync(join(root, ".codex", "config.toml"), "utf8")).toBe(
			'model = "x"\n\n[features]\nhooks = true\n',
		);
		expect(loadAutoHandoffState(root, NO_ENV)).toMatchObject({ active: false, percent: 55 });
	});

	it("off deletes a config file it created itself", () => {
		const root = workspace();
		applyAutoHandoffRoute(root, NO_ENV, { action: "on", argument: "70", compact: true });
		applyAutoHandoffRoute(root, NO_ENV, { action: "off" });
		expect(existsSync(join(root, ".codex", "config.toml"))).toBe(false);
	});

	it("on without a number reuses the last value, and takes the default when there is none", () => {
		const root = workspace();
		applyAutoHandoffRoute(root, NO_ENV, { action: "off" });
		expect(loadAutoHandoffState(root, NO_ENV).active).toBe(false);
		expect(applyAutoHandoffRoute(root, NO_ENV, { action: "on", argument: null, compact: true })).toContain(
			"ON at 40%",
		);
		expect(loadAutoHandoffState(root, NO_ENV)).toMatchObject({ active: true, percent: 40, source: "command" });
		applyAutoHandoffRoute(root, NO_ENV, { action: "on", argument: "45", compact: true });
		applyAutoHandoffRoute(root, NO_ENV, { action: "off" });
		expect(applyAutoHandoffRoute(root, NO_ENV, { action: "on", argument: null, compact: true })).toContain(
			"ON at 45%",
		);
		expect(loadAutoHandoffState(root, NO_ENV)).toMatchObject({ active: true, percent: 45 });
	});

	it("rejects an invalid number without changing anything", () => {
		const root = workspace();
		const message = applyAutoHandoffRoute(root, NO_ENV, { action: "on", argument: "150", compact: true });
		expect(message).toContain("Nothing changed");
		expect(existsSync(join(root, ".litcodex"))).toBe(false);
		expect(existsSync(join(root, ".codex"))).toBe(false);
	});

	it("leaves a compaction key the user wrote by hand alone and tells them", () => {
		const root = workspace();
		mkdirSync(join(root, ".codex"));
		writeFileSync(join(root, ".codex", "config.toml"), `${HOST_COMPACT_KEY} = 80\n`);
		const message = applyAutoHandoffRoute(root, NO_ENV, { action: "on", argument: "60", compact: true });
		expect(message).toContain("left as it is");
		expect(readFileSync(join(root, ".codex", "config.toml"), "utf8")).toBe(`${HOST_COMPACT_KEY} = 80\n`);
		expect(readProjectCompaction(root)).toEqual({ kind: "user-set", percent: 80 });
		expect(hostCompactsAt(root, 60, codexHomeFor(root, "trusted"))).toBe(false);
		applyAutoHandoffRoute(root, NO_ENV, { action: "off" });
		expect(readFileSync(join(root, ".codex", "config.toml"), "utf8")).toBe(`${HOST_COMPACT_KEY} = 80\n`);
	});

	it("status reports the state and any warning; the environment note appears when it overrides", () => {
		const root = workspace();
		const first = applyAutoHandoffRoute(root, NO_ENV, { action: "status" });
		expect(first).toContain("ON at 40% (default)");
		expect(first).toContain("lit-handoff auto off");
		applyAutoHandoffRoute(root, NO_ENV, { action: "on", argument: "60", compact: true });
		const env = { LITCODEX_AUTO_HANDOFF_PERCENT: "banana" };
		const status = applyAutoHandoffRoute(root, env, { action: "status" });
		expect(status).toContain("OFF");
		expect(status).toContain("LITCODEX_AUTO_HANDOFF_PERCENT");
		expect(
			applyAutoHandoffRoute(root, { LITCODEX_AUTO_HANDOFF: "0" }, { action: "on", argument: "60", compact: true }),
		).toContain("takes priority");
	});
});

describe("the UserPromptSubmit route keeps the model out of a settings change", () => {
	it("blocks the prompt with one plain reply and writes the setting", async () => {
		const root = workspace();
		const result = await submit(root, "lit-handoff auto on 62", NO_ENV);
		expect(result.code).toBe(0);
		const output = JSON.parse(result.stdout) as { decision: string; reason: string };
		expect(output.decision).toBe("block");
		expect(output.reason).toContain("ON at 62%");
		expect(loadAutoHandoffState(root, NO_ENV)).toMatchObject({ active: true, percent: 62 });
	});

	it("leaves every other prompt alone", async () => {
		const root = workspace();
		const result = await submit(root, "fix the failing test", NO_ENV);
		expect(routeOutput(result.stdout)).toBe("");
	});
});

describe("Stop: one handoff instruction per crossing", () => {
	it("reads the percent Codex itself reports, from the tail of a large transcript", () => {
		const root = workspace();
		const path = transcript(root, 30_000);
		for (let index = 0; index < 4000; index += 1)
			appendFileSync(path, `${JSON.stringify({ type: "response_item", n: index, pad: "x".repeat(200) })}\n`);
		const reading = readContextPercent(path);
		expect(reading?.percent).toBeCloseTo(30, 5);
		setTranscriptTokens(path, 61_000, 95_000);
		expect(readContextPercent(path)?.percent).toBeCloseTo((61_000 / 95_000) * 100, 5);
		expect(readContextPercent(join(root, "missing.jsonl"))).toBeNull();
		expect(readContextPercent(null)).toBeNull();
	});

	it("widens the tail for a multi-byte transcript instead of mistaking the tail for the whole file", () => {
		const root = workspace();
		const path = transcript(root, 30_000);
		const line = `${JSON.stringify({ type: "response_item", text: "한국어로 적은 긴 대화 기록입니다. ".repeat(10) })}\n`;
		for (let index = 0; index < 1200; index += 1) appendFileSync(path, line);
		const bytes = readFileSync(path).length;
		expect(bytes).toBeGreaterThan(512 * 1024);
		expect(bytes).toBeLessThan(2 * 1024 * 1024);
		expect(readContextPercent(path)?.percent).toBeCloseTo(30, 5);
	});

	it("does nothing while the switch is off, and writes no state", async () => {
		const root = workspace();
		const path = transcript(root, 90_000);
		const result = await drive(
			runStopPlanPersistenceHookCli,
			{ hook_event_name: "Stop", session_id: "sess-a", transcript_path: path, cwd: root, stop_hook_active: false },
			root,
			{ env: OFF_ENV },
		);
		expect(result.stdout).toBe("");
		expect(existsSync(join(root, ".litcodex", "auto-handoff"))).toBe(false);
	});

	it("saves at the default percent with no setting and no environment", async () => {
		const root = workspace();
		const path = transcript(root, 81_000);
		const result = await stop(root, path, {}, "sess-a", NO_ENV);
		const output = JSON.parse(result.stdout) as { decision: string; reason: string };
		expect(output.decision).toBe("block");
		expect(output.reason).toContain("40%");
		expect(output.reason).toContain(`${HANDOFF_MARKER_LABEL} sess-a`);
		expect((await stop(root, path, {}, "sess-a", NO_ENV)).stdout).toBe("");
	});

	it("leaves a project that never gets near the default percent untouched", async () => {
		const root = workspace();
		const result = await stop(root, transcript(root, 30_000), {}, "sess-a", NO_ENV);
		expect(result.stdout).toBe("");
		expect(existsSync(join(root, ".litcodex"))).toBe(false);
	});

	it("stays silent at the default percent after `lit-handoff auto off`", async () => {
		const root = workspace();
		applyAutoHandoffRoute(root, NO_ENV, { action: "off" });
		const result = await stop(root, transcript(root, 90_000), {}, "sess-a", NO_ENV);
		expect(result.stdout).toBe("");
	});

	it("does nothing below the percent", async () => {
		const root = workspace();
		const result = await stop(root, transcript(root, 59_000));
		expect(result.stdout).toBe("");
	});

	it("blocks once when the percent is reached and never again for the same crossing", async () => {
		const root = workspace();
		const path = transcript(root, 61_000);
		const first = await stop(root, path);
		const output = JSON.parse(first.stdout) as { decision: string; reason: string };
		expect(output.decision).toBe("block");
		expect(output.reason).toContain("61%");
		expect(output.reason).toContain("60%");
		expect(output.reason).toContain(`${HANDOFF_MARKER_LABEL} sess-a`);
		expect(output.reason).toContain("lit-handoff");
		expect(output.reason).toContain(SAVED_LINE_RUN_COMPACT);
		expect((await stop(root, path)).stdout).toBe("");
		setTranscriptTokens(path, 70_000);
		expect((await stop(root, path)).stdout).toBe("");
	});

	it("names the compaction Codex will do when the project config asks for it", async () => {
		const root = workspace();
		const env = { ...ON_60, ...codexHomeFor(root, "trusted") };
		applyAutoHandoffRoute(root, NO_ENV, { action: "on", argument: "60", compact: true });
		const result = await stop(root, transcript(root, 62_000), {}, "sess-a", env);
		const reason = (JSON.parse(result.stdout) as { reason: string }).reason;
		expect(reason).toContain(SAVED_LINE_HOST_COMPACTS);
		expect(reason).not.toContain(SAVED_LINE_RUN_COMPACT);
		expect(reason).not.toContain(AUTO_ON_COMMAND);
	});

	it("on the default path the saved line names `lit-handoff auto on` and no config file is written", async () => {
		const root = workspace();
		const result = await stop(root, transcript(root, 81_000), {}, "sess-a", NO_ENV);
		const reason = (JSON.parse(result.stdout) as { reason: string }).reason;
		expect(reason).toContain(SAVED_LINE_RUN_COMPACT_OFFER);
		expect(SAVED_LINE_RUN_COMPACT_OFFER).toContain(`\`${AUTO_ON_COMMAND}\``);
		expect(existsSync(join(root, ".codex"))).toBe(false);
	});

	it("leaves a project config byte for byte as it was while the saved line offers `lit-handoff auto on`", async () => {
		const root = workspace();
		const config = join(root, ".codex", "config.toml");
		mkdirSync(join(root, ".codex"), { recursive: true });
		writeFileSync(config, '# mine\nmodel = "x"\n');
		const result = await stop(root, transcript(root, 81_000), {}, "sess-a", NO_ENV);
		expect((JSON.parse(result.stdout) as { reason: string }).reason).toContain(SAVED_LINE_RUN_COMPACT_OFFER);
		expect(readFileSync(config, "utf8")).toBe('# mine\nmodel = "x"\n');
	});

	it("does not offer `lit-handoff auto on` to a user who already typed it and has not trusted the project", async () => {
		const root = workspace();
		const env = { ...ON_60, ...codexHomeFor(root, "untrusted") };
		applyAutoHandoffRoute(root, NO_ENV, { action: "on", argument: "60", compact: true });
		const result = await stop(root, transcript(root, 62_000), {}, "sess-a", env);
		const reason = (JSON.parse(result.stdout) as { reason: string }).reason;
		expect(reason).toContain(SAVED_LINE_RUN_COMPACT);
		expect(reason).not.toContain(AUTO_ON_COMMAND);
	});

	it("`lit-handoff auto on` with no number, sent after a default session, makes the next saved line the host's", async () => {
		const root = workspace();
		const trusted = codexHomeFor(root, "trusted");
		expect((await stop(root, transcript(root, 81_000), {}, "sess-a", { ...NO_ENV, ...trusted })).stdout).toContain(
			AUTO_ON_COMMAND,
		);
		const answer = applyAutoHandoffRoute(root, trusted, { action: "on", argument: null, compact: true });
		expect(answer).toContain("ON at 40%");
		expect(readProjectCompaction(root)).toEqual({ kind: "managed", percent: 40 });
		expect(hostCompactsAt(root, 40, trusted)).toBe(true);
		const next = await stop(root, transcript(root, 82_000), {}, "sess-b", { ...NO_ENV, ...trusted });
		const reason = (JSON.parse(next.stdout) as { reason: string }).reason;
		expect(reason).toContain(SAVED_LINE_HOST_COMPACTS);
		expect(reason).not.toContain(AUTO_ON_COMMAND);
	});

	it("asks for /compact when the project config holds the key but the project is not trusted", async () => {
		const root = workspace();
		const env = { ...ON_60, ...codexHomeFor(root, null) };
		applyAutoHandoffRoute(root, NO_ENV, { action: "on", argument: "60", compact: true });
		const result = await stop(root, transcript(root, 62_000), {}, "sess-a", env);
		const reason = (JSON.parse(result.stdout) as { reason: string }).reason;
		expect(reason).toContain(SAVED_LINE_RUN_COMPACT);
		expect(reason).not.toContain(SAVED_LINE_HOST_COMPACTS);
		expect(reason).not.toContain(AUTO_ON_COMMAND);
	});

	it("never blocks while the stop hook is already active", async () => {
		const root = workspace();
		const path = transcript(root, 80_000);
		expect((await stop(root, path, { stop_hook_active: true })).stdout).toBe("");
		expect((await stop(root, path)).stdout).toContain("block");
	});

	it("fires again only after the context has been seen back under the percent", async () => {
		const root = workspace();
		const path = transcript(root, 65_000);
		expect((await stop(root, path)).stdout).toContain("block");
		expect((await stop(root, path)).stdout).toBe("");
		setTranscriptTokens(path, 8_000);
		expect((await stop(root, path)).stdout).toBe("");
		setTranscriptTokens(path, 64_000);
		expect((await stop(root, path)).stdout).toContain("block");
	});

	it("keeps sessions apart", async () => {
		const root = workspace();
		const path = transcript(root, 65_000);
		expect((await stop(root, path, {}, "sess-a")).stdout).toContain("block");
		expect((await stop(root, path, {}, "sess-b")).stdout).toContain("block");
	});

	it("does nothing when the transcript has no usage yet", async () => {
		const root = workspace();
		const path = join(root, "empty.jsonl");
		writeFileSync(path, `${JSON.stringify({ type: "session_meta", payload: {} })}\n`);
		expect((await stop(root, path)).stdout).toBe("");
	});
});

describe("the project compaction setting follows the effective switch", () => {
	const OFF_BY_ENV = OFF_ENV;
	const configPath = (root: string): string => join(root, ".codex", "config.toml");

	function turnedOn(root: string): void {
		applyAutoHandoffRoute(root, NO_ENV, { action: "on", argument: "60", compact: true });
		expect(readProjectCompaction(root)).toEqual({ kind: "managed", percent: 60 });
	}

	const hooks: [string, (root: string, env: NodeJS.ProcessEnv) => Promise<unknown>][] = [
		["Stop", (root, env) => stop(root, transcript(root, 10_000), {}, "sess-a", env)],
		["UserPromptSubmit", (root, env) => submit(root, "continue please", env)],
		["SessionStart", (root, env) => sessionStart(root, "startup", env)],
		[
			"PostCompact",
			(root, env) =>
				drive(
					runPostCompactHookCli as unknown as typeof runStopPlanPersistenceHookCli,
					{
						hook_event_name: "PostCompact",
						session_id: "sess-a",
						transcript_path: null,
						cwd: root,
						trigger: "auto",
					},
					root,
					{ env },
				),
		],
	];

	it.each(hooks)("%s removes the managed block once the environment turns the feature off", async (_name, run) => {
		const root = workspace();
		turnedOn(root);
		await run(root, OFF_BY_ENV);
		expect(readProjectCompaction(root)).toEqual({ kind: "absent" });
		expect(existsSync(configPath(root))).toBe(false);
	});

	it.each(hooks)("%s removes the managed block once the settings file is gone", async (_name, run) => {
		const root = workspace();
		turnedOn(root);
		rmSync(join(root, ".litcodex", "auto-handoff", "settings.json"));
		await run(root, NO_ENV);
		expect(readProjectCompaction(root)).toEqual({ kind: "absent" });
	});

	it("the status route clears a stale managed block too", () => {
		const root = workspace();
		turnedOn(root);
		expect(applyAutoHandoffRoute(root, OFF_BY_ENV, { action: "status" })).toContain("OFF");
		expect(readProjectCompaction(root)).toEqual({ kind: "absent" });
	});

	it("keeps the block while the feature is on, and removes only the marked block when it is off", async () => {
		const root = workspace();
		mkdirSync(join(root, ".codex"));
		const other = 'model = "x"\n\n[features]\nhooks = true\n';
		writeFileSync(configPath(root), other);
		turnedOn(root);
		await submit(root, "continue please", NO_ENV);
		expect(readProjectCompaction(root)).toEqual({ kind: "managed", percent: 60 });
		await submit(root, "continue please", OFF_BY_ENV);
		expect(readFileSync(configPath(root), "utf8")).toBe(other);
	});

	it("never touches a key the user wrote by hand", async () => {
		const root = workspace();
		mkdirSync(join(root, ".codex"));
		const mine = `# mine\n${HOST_COMPACT_KEY} = 80\n`;
		writeFileSync(configPath(root), mine);
		for (const run of hooks) await run[1](root, OFF_BY_ENV);
		expect(readFileSync(configPath(root), "utf8")).toBe(mine);
	});

	it("does not delete a config reached through a symlinked .codex folder", async () => {
		const root = workspace();
		const elsewhere = workspace();
		writeFileSync(join(elsewhere, "config.toml"), `${HOST_COMPACT_BEGIN}\n${HOST_COMPACT_KEY} = 60\n`);
		symlinkSync(elsewhere, join(root, ".codex"));
		await submit(root, "continue please", OFF_BY_ENV);
		expect(existsSync(join(elsewhere, "config.toml"))).toBe(true);
	});

	it("does not write settings through a symlinked parent folder", () => {
		const root = workspace();
		const elsewhere = workspace();
		mkdirSync(join(elsewhere, "auto-handoff"));
		symlinkSync(elsewhere, join(root, ".litcodex"));
		const message = applyAutoHandoffRoute(root, NO_ENV, { action: "on", argument: "60", compact: true });
		expect(message).toContain("could not save");
		expect(existsSync(join(elsewhere, "auto-handoff", "settings.json"))).toBe(false);
	});
});

describe("reload after compaction", () => {
	async function fire(root: string): Promise<void> {
		expect((await stop(root, transcript(root, 65_000))).stdout).toContain("block");
	}
	const good = (id = "sess-a") =>
		`# Handoff\n\nCurrent state: halfway through the parser.\n\n${HANDOFF_MARKER_LABEL} ${id}\n`;

	it("brings this session's fresh handoff back once, on the next prompt after PostCompact", async () => {
		const root = workspace();
		await fire(root);
		writeHandoff(root, good(), 2_000_000);
		await postCompact(root);
		const first = await submit(root, "continue please", ON_60);
		expect(context(first)).toContain("halfway through the parser");
		expect(context(first)).toContain("HANDOFF.md");
		expect(context(first)).not.toContain(HANDOFF_MARKER_LABEL);
		expect(routeOutput((await submit(root, "and again", ON_60)).stdout)).toBe("");
	});

	it("reloads at SessionStart(compact) when the compaction happened inside the turn", async () => {
		const root = workspace();
		await fire(root);
		writeHandoff(root, good(), 2_000_000, ".handoff/HANDOFF.md");
		await postCompact(root);
		const result = await sessionStart(root, "compact");
		const output = JSON.parse(result.stdout) as {
			hookSpecificOutput: { hookEventName: string; additionalContext: string };
		};
		expect(output.hookSpecificOutput.hookEventName).toBe("SessionStart");
		expect(output.hookSpecificOutput.additionalContext).toContain("halfway through the parser");
		expect((await sessionStart(root, "compact")).stdout).toBe("");
		expect((await submit(root, "next", ON_60)).stdout).toBe("");
	});

	it("M05: a helper's compaction (agent_id) is not recorded or reloaded as the main session's", async () => {
		const root = workspace();
		await fire(root);
		writeHandoff(root, good(), 2_000_000);
		const helper = { agent_id: "agent-lane-1" };
		await drive(
			runPostCompactHookCli as unknown as typeof runStopPlanPersistenceHookCli,
			{
				hook_event_name: "PostCompact",
				session_id: "sess-a",
				turn_id: "t1",
				transcript_path: null,
				cwd: root,
				trigger: "auto",
				...helper,
			},
			root,
		);
		const inHelper = await drive(
			runSessionStartHookCli,
			{
				hook_event_name: "SessionStart",
				session_id: "sess-a",
				transcript_path: null,
				cwd: root,
				source: "compact",
				...helper,
			},
			root,
			{ env: ON_60 },
		);
		expect(inHelper.stdout).toBe("");
		// The main session was not compacted, so its next prompt reloads nothing.
		expect(routeOutput((await submit(root, "continue please", ON_60)).stdout)).toBe("");
	});

	it("ignores SessionStart sources other than compact", async () => {
		const root = workspace();
		await fire(root);
		writeHandoff(root, good(), 2_000_000);
		expect((await sessionStart(root, "startup")).stdout).toBe("");
		expect((await sessionStart(root, "resume")).stdout).toBe("");
	});

	it("refuses a handoff written before the trigger", async () => {
		const root = workspace();
		await fire(root);
		writeHandoff(root, good(), 500_000);
		await postCompact(root);
		const text = context(await submit(root, "go", ON_60));
		expect(text).toContain("no handoff written by this session");
		expect(text).not.toContain("halfway through the parser");
	});

	it("refuses a handoff that names another session or none", async () => {
		const root = workspace();
		await fire(root);
		writeHandoff(root, good("sess-other"), 2_000_000);
		writeHandoff(root, "# Handoff\n\nNo marker here.\n", 2_000_000, ".handoff/HANDOFF.md");
		await postCompact(root);
		const text = context(await submit(root, "go", ON_60));
		expect(text).toContain("no handoff written by this session");
		expect(text).not.toContain("No marker here");
	});

	it("reloads nothing for a session that never fired, and nothing when the switch is off", async () => {
		const root = workspace();
		writeHandoff(root, good(), 2_000_000);
		await postCompact(root);
		// A one-word prompt that is not a go word: the hook has nothing of its own to say.
		expect((await submit(root, "ok", ON_60)).stdout).toBe("");
		await fire(root);
		await postCompact(root);
		expect((await submit(root, "ok", OFF_ENV)).stdout).toBe("");
	});

	it("bounds the excerpt", async () => {
		const root = workspace();
		await fire(root);
		writeHandoff(root, `${"line of handoff text\n".repeat(2000)}${good()}`, 2_000_000);
		await postCompact(root);
		const text = context(await submit(root, "go", ON_60));
		expect(text.length).toBeLessThan(4000);
	});

	it("delivers the excerpt once on a turn that has no output of its own", async () => {
		const root = workspace();
		await fire(root);
		writeHandoff(root, good(), 2_000_000);
		await postCompact(root);
		const first = await submit(root, "/status", ON_60);
		expect((JSON.parse(first.stdout) as { systemMessage?: string }).systemMessage).toBeUndefined();
		expect(context(first)).toContain("halfway through the parser");
		expect((await submit(root, "/status", ON_60)).stdout).toBe("");
	});

	it("adds the excerpt to a directive the router injects for the same prompt", async () => {
		const root = workspace();
		await fire(root);
		writeHandoff(root, good(), 2_000_000);
		await postCompact(root);
		const text = context(await submit(root, "handoff", ON_60));
		expect(text).toContain("<lit-handoff-mode>");
		expect(text).toContain("halfway through the parser");
	});
});

describe("reload after compaction: a formatted marker line", () => {
	const LABEL = HANDOFF_MARKER_LABEL;
	const body = (markerLine: string) =>
		`# Handoff\n\n## Current State\n\nCurrent state: halfway through the parser.\n${markerLine}\n\n## Next Steps\n\n1. Keep going.\n`;

	/** Fire at the crossing, write `text` as the handoff, compact, and return the reload context of the next prompt. */
	async function reload(text: string, sessionId = "sess-a", mtimeMs = 2_000_000): Promise<string> {
		const root = workspace();
		expect((await stop(root, transcript(root, 65_000), {}, sessionId)).stdout).toContain("block");
		writeHandoff(root, text, mtimeMs);
		await postCompact(root, sessionId);
		return context(await submit(root, "continue", ON_60, sessionId));
	}

	it("reloads the handoff the live test wrote: the marker as a bullet with backticks", async () => {
		const id = "01a0f731-3b9b-7551-946b-44701e667722";
		const live = [
			"# HANDOFF: Finish full-content display for `ref/a.md`",
			"",
			"## What Was Done",
			"",
			"### Successful Approaches",
			"",
			"- Created [notes.md](../notes.md) with 5 bullets for each source, then read it back.",
			"- Checked the workspace: git root is the current directory, branch `master`.",
			`- Auto-handoff marker: \`${LABEL} ${id}\``,
			"",
			"### Dead Ends",
			"",
			"- A direct `cat ref/a.md` response exceeded the tool's output limit and was truncated.",
		].join("\n");
		const text = await reload(live, id);
		expect(text).toContain("Created [notes.md]");
		expect(text).not.toContain("no handoff written by this session");
		expect(text).not.toContain(LABEL);
		expect(text).not.toContain("Auto-handoff marker");
	});

	const decorated: ReadonlyArray<string> = [
		`- ${LABEL} sess-a`,
		`* ${LABEL} sess-a`,
		`+ ${LABEL} sess-a`,
		`1. ${LABEL} sess-a`,
		`12) ${LABEL} sess-a`,
		`> ${LABEL} sess-a`,
		`> - ${LABEL} sess-a`,
		`  - ${LABEL} sess-a`,
		`**${LABEL}** sess-a`,
		`__${LABEL}__ sess-a`,
		`*${LABEL}* sess-a`,
		`_${LABEL}_ sess-a`,
		`${LABEL} **sess-a**`,
		`${LABEL} _sess-a_`,
		`${LABEL} *sess-a*`,
		`${LABEL} \`sess-a\``,
		`\`${LABEL}\` sess-a`,
		`\`${LABEL} sess-a\``,
		`**${LABEL} sess-a**`,
		`- **${LABEL}** \`sess-a\``,
		`- Auto-handoff marker: \`${LABEL} sess-a\``,
		`**Auto-handoff marker:** ${LABEL} sess-a`,
		`Marker: ${LABEL} sess-a`,
		`- <!-- ${LABEL} sess-a -->`,
		`> <!-- ${LABEL} sess-a -->`,
		`-   Auto-handoff   session:    sess-a   `,
		`${LABEL} sess-a.`,
		`${LABEL}\tsess-a\r`,
		"**Auto-handoff session**: sess-a",
		"- **Auto-handoff session**: `sess-a`",
		"*Auto-handoff session*: sess-a",
		"__Auto-handoff session__: sess-a",
		"## Auto-handoff session: sess-a",
		"### **Auto-handoff session**: `sess-a`",
		"> ## Auto-handoff session: sess-a",
		`${LABEL} sess-a (written at 10%)`,
		`- **Auto-handoff session**: \`sess-a\` (written at 10%)`,
		`${LABEL} sess-a, written at 10% context`,
		"| Auto-handoff session | sess-a |",
		"| **Auto-handoff session** | `sess-a` |",
	];
	it.each(decorated)("reloads when the marker line reads %j", async (markerLine) => {
		const text = await reload(body(markerLine));
		expect(text).toContain("halfway through the parser");
		expect(text).not.toContain("no handoff written by this session");
		expect(text).not.toContain("Auto-handoff");
	});

	it("still reloads the plain, comment-wrapped and fenced forms accepted before", async () => {
		for (const markerLine of [`${LABEL} sess-a`, `<!-- ${LABEL} sess-a -->`, `\`\`\`\n${LABEL} sess-a\n\`\`\``]) {
			expect(await reload(body(markerLine))).toContain("halfway through the parser");
		}
	});

	it("keeps underscores and dots that belong to the id", async () => {
		for (const markerLine of [`- ${LABEL} \`sess_a.1\``, `${LABEL} _sess_a.1_`, `${LABEL} sess_a.1.`]) {
			expect(await reload(body(markerLine), "sess_a.1")).toContain("halfway through the parser");
		}
	});

	it("reloads when a refreshed handoff keeps an older marker next to this session's", async () => {
		const text = await reload(body(`- ${LABEL} sess-old\n- ${LABEL} \`sess-a\``));
		expect(text).toContain("halfway through the parser");
	});

	const refused: ReadonlyArray<[string, string]> = [
		["another session", `- ${LABEL} \`sess-other\``],
		["an id this one is a prefix of", `- **${LABEL}** \`sess-ab\``],
		["an id this one is a prefix of, plain", `${LABEL} sess-a2`],
		["an id extended by a dash", `${LABEL} sess-a-2`],
		["an id extended by a dot and a digit", `${LABEL} \`sess-a.2\``],
		["an id extended by an underscore", `${LABEL} sess-a_x`],
		["an id that only ends the same", `${LABEL} xsess-a`],
		["no label, only the id", "- sess-a"],
		["the id in prose after the label", `The ${LABEL.toLowerCase()} of sess-a is pending`],
		["the marker mid-sentence", `I will write ${LABEL} sess-a later`],
		["a different label", "- Auto-handoff id: `sess-a`"],
		["a bold label with another session", "**Auto-handoff session**: sess-other"],
		[
			"a bold label, id extended by a dash, with trailing text",
			"- **Auto-handoff session**: `sess-a-2` (written at 10%)",
		],
		["a headed label, prefix id with trailing text", "## Auto-handoff session: sess-ab (written at 10%)"],
		["an id extended by hex characters, with trailing text", `${LABEL} sess-a1f (written at 10%)`],
		["an id extended by an underscore, with trailing text", `${LABEL} sess-a_x (written at 10%)`],
		["another session first, this one in the trailing text", `${LABEL} sess-other (see sess-a)`],
		["a table row naming another session", "| Auto-handoff session | sess-other |"],
		["a table row with an extended id", "| Auto-handoff session | sess-a2 |"],
		["a bold label mid-sentence", "I will write **Auto-handoff session**: sess-a later"],
		["a bold label without an id", "**Auto-handoff session**: pending"],
	];
	it.each(refused)("refuses a handoff naming %s", async (_name, markerLine) => {
		const text = await reload(body(markerLine));
		expect(text).toContain("no handoff written by this session");
		expect(text).not.toContain("halfway through the parser");
	});

	it("refuses a decorated marker when the file is older than the trigger", async () => {
		const text = await reload(body(`- ${LABEL} \`sess-a\``), "sess-a", 500_000);
		expect(text).toContain("no handoff written by this session");
		expect(text).not.toContain("halfway through the parser");
	});
});

describe("during a start-work run or lit-loop goal: the handoff turn goes on and the run resumes", () => {
	/** An active start-work run owned by `sessionId`, with one ticked and one open row (or none open). */
	function activeRun(root: string, sessionId = "sess-a", open = true): void {
		mkdirSync(join(root, ".litcodex/plans"), { recursive: true });
		mkdirSync(join(root, ".litcodex/start-work"), { recursive: true });
		writeFileSync(
			join(root, ".litcodex/plans/boost.md"),
			`# boost\n\n## Todos\n\n- [x] 1. first row\n- [${open ? " " : "x"}] 2. second row\n`,
		);
		writeFileSync(
			join(root, ".litcodex/start-work/state.json"),
			JSON.stringify({
				schema_version: 3,
				revision: 1,
				active_work_id: "w1",
				works: {
					w1: {
						work_id: "w1",
						active_plan: ".litcodex/plans/boost.md",
						plan_name: "boost",
						status: "active",
						session_ids: [`codex:${sessionId}`],
						worktree_path: root,
					},
				},
			}),
		);
	}
	function openGoal(root: string, sessionId = "sess-a"): void {
		mkdirSync(join(root, ".litcodex/lit-loop", sessionId), { recursive: true });
		writeFileSync(
			join(root, ".litcodex/lit-loop", sessionId, "goals.json"),
			JSON.stringify({ version: 1, goals: [{ id: "G001", title: "Goal 1", status: "in_progress" }] }),
		);
	}
	const reasonOf = (result: Result): string => (JSON.parse(result.stdout) as { reason: string }).reason;
	const good = `# Handoff\n\nCurrent state: row 2 half done.\n\n${HANDOFF_MARKER_LABEL} sess-a\n`;

	it("tells the model to continue the current row instead of ending the turn, with the honest line", async () => {
		const root = workspace();
		activeRun(root);
		const reason = reasonOf(await stop(root, transcript(root, 65_000)));
		expect(reason).toContain(`${HANDOFF_MARKER_LABEL} sess-a`);
		expect(reason).toContain(SAVED_LINE_RUN_CONTINUES);
		expect(reason).toContain("continue the current row");
		expect(reason).not.toContain("Start no other work");
		expect(reason).not.toContain(SAVED_LINE_RUN_COMPACT);
		expect(reason).not.toContain(SAVED_LINE_HOST_COMPACTS);
		expect(SAVED_LINE_RUN_CONTINUES).toContain("Codex hooks cannot send a prompt");
	});

	it("does the same for an open lit-loop goal of this session", async () => {
		const root = workspace();
		openGoal(root);
		const reason = reasonOf(await stop(root, transcript(root, 65_000)));
		expect(reason).toContain(SAVED_LINE_RUN_CONTINUES);
		expect(reason).not.toContain("Start no other work");
	});

	it("keeps the old wording without a run, for a finished plan, and for another session's run", async () => {
		for (const setup of [
			(_root: string) => {},
			(root: string) => activeRun(root, "sess-a", false),
			(root: string) => activeRun(root, "sess-other"),
		]) {
			const root = workspace();
			setup(root);
			const reason = reasonOf(await stop(root, transcript(root, 65_000)));
			expect(reason).toContain("Start no other work in this turn.");
			expect(reason).not.toContain(SAVED_LINE_RUN_CONTINUES);
		}
	});

	it("fires on a Stop that start-work already continued, and still only once per crossing", async () => {
		const root = workspace();
		activeRun(root);
		const path = transcript(root, 65_000);
		expect((await stop(root, path, { stop_hook_active: true })).stdout).toContain("block");
		expect((await stop(root, path, { stop_hook_active: true })).stdout).toBe("");
		expect((await stop(root, path)).stdout).toBe("");
	});

	it("resumes once after a compaction inside the turn: read the handoff and continue the current row", async () => {
		const root = workspace();
		activeRun(root);
		expect((await stop(root, transcript(root, 65_000))).stdout).toContain("block");
		writeHandoff(root, good, 2_000_000);
		const first = context(await sessionStart(root, "compact"));
		expect(first).toContain(resumeLine("HANDOFF.md"));
		expect(first).toContain("read HANDOFF.md and continue the current row");
		expect(first).toContain("row 2 half done");
		expect((await sessionStart(root, "compact")).stdout).toBe("");
		expect((await submit(root, "next", ON_60)).stdout).toBe("");
	});

	it("puts the resume line into the next prompt after a compaction between turns, once", async () => {
		const root = workspace();
		activeRun(root);
		expect((await stop(root, transcript(root, 65_000))).stdout).toContain("block");
		writeHandoff(root, good, 2_000_000);
		await postCompact(root);
		expect(context(await submit(root, "continue please", ON_60))).toContain(resumeLine("HANDOFF.md"));
		expect(routeOutput((await submit(root, "and again", ON_60)).stdout)).toBe("");
	});

	it("adds no resume line when no run or goal is active", async () => {
		const root = workspace();
		expect((await stop(root, transcript(root, 65_000))).stdout).toContain("block");
		writeHandoff(root, good, 2_000_000);
		const text = context(await sessionStart(root, "compact"));
		expect(text).toContain("row 2 half done");
		expect(text).not.toContain("continue the current row");
	});

	it("names the host limit in the status reply", () => {
		const root = workspace();
		const reply = applyAutoHandoffRoute(root, NO_ENV, { action: "status" });
		expect(reply).toContain(RUN_RESUME_NOTE);
		expect(applyAutoHandoffRoute(root, OFF_ENV, { action: "status" })).not.toContain(RUN_RESUME_NOTE);
	});
});

describe("a session that goes on in another folder", () => {
	const good = `# Handoff\n${HANDOFF_MARKER_LABEL} sess-a\n\nNext step: row 2 half done.\n`;
	const foreign = `# Handoff\n${HANDOFF_MARKER_LABEL} sess-b\n\nB-ONLY words\n`;

	/** A asked for its handoff and got it; B is another project that holds another conversation's handoff. */
	async function movedWorld(lit: boolean) {
		const [a, b] = [workspace(), workspace()];
		const env = { ...ON_60, CODEX_HOME: workspace() };
		if (lit) await submit(a, "lit fix the parser", env);
		const rollout = transcript(workspace(), 65_000);
		expect((await stop(a, rollout, {}, "sess-a", env)).stdout).toContain("block");
		writeHandoff(a, good, 2_000_000);
		writeHandoff(b, foreign, 2_000_000);
		return { a, b, env, rollout };
	}

	const tree = (root: string): string =>
		readdirSync(root, { recursive: true, withFileTypes: true })
			.filter((entry) => entry.isFile())
			.map((entry) => join(entry.parentPath, entry.name))
			.sort()
			.map((path) => `${path}\n${readFileSync(path, "utf8")}`)
			.join("\n");

	it.each([
		["never used lit", false],
		["used lit", true],
	])(
		"brings the old folder's handoff once on resume and does not ask again, in a session that %s",
		async (_n, lit) => {
			const { a, b, env, rollout } = await movedWorld(lit);
			const before = tree(a);
			const opened = context(await sessionStart(b, "resume", env));
			expect(opened).toContain(join(a, "HANDOFF.md"));
			expect(opened).toContain("row 2 half done");
			expect(opened).not.toContain("B-ONLY");
			expect(opened).not.toContain("just compacted");
			expect((await sessionStart(b, "resume", env)).stdout).not.toContain("row 2 half done");
			expect((await submit(b, "go on please", env)).stdout).not.toContain("row 2 half done");
			expect((await stop(b, rollout, {}, "sess-a", env)).stdout).not.toContain("block");
			expect(tree(a)).toBe(before);
			expect(readFileSync(join(b, "HANDOFF.md"), "utf8")).toBe(foreign);
		},
	);

	it("does the same at the next prompt when the folder changed with no session start", async () => {
		const { a, b, env, rollout } = await movedWorld(false);
		const text = context(await submit(b, "go on please", env));
		expect(text).toContain(join(a, "HANDOFF.md"));
		expect(text).toContain("row 2 half done");
		expect((await submit(b, "and again", env)).stdout).not.toContain("row 2 half done");
		expect((await stop(b, rollout, {}, "sess-a", env)).stdout).not.toContain("block");
	});

	it("keeps the handoff waiting when the first prompt in the new folder is answered by the hook itself", async () => {
		const { b, env, rollout } = await movedWorld(false);
		expect((await submit(b, "lit approve", env)).stdout).not.toContain("row 2 half done");
		expect((await stop(b, rollout, {}, "sess-a", env)).stdout).not.toContain("block");
		expect(context(await submit(b, "go on please", env))).toContain("row 2 half done");
	});

	it("tells the user nothing new when the session comes back before the handoff was brought along", async () => {
		const { a, b, env, rollout } = await movedWorld(false);
		await stop(b, rollout, {}, "sess-a", env);
		expect((await submit(a, "go on please", env)).stdout).not.toContain("row 2 half done");
		expect((await stop(a, rollout, {}, "sess-a", env)).stdout).not.toContain("block");
		await postCompact(a);
		expect(context(await submit(a, "go on please", env))).toContain("just compacted");
	});

	it("asks again in the new folder once the context has been under the percent there", async () => {
		const { b, env, rollout } = await movedWorld(false);
		await sessionStart(b, "resume", env);
		setTranscriptTokens(rollout, 20_000);
		await stop(b, rollout, {}, "sess-a", env);
		setTranscriptTokens(rollout, 70_000);
		expect((await stop(b, rollout, {}, "sess-a", env)).stdout).toContain("block");
	});

	it("leaves a helper's hooks, another session and a switched-off feature alone", async () => {
		const { b, env } = await movedWorld(false);
		const before = tree(b);
		const helper = {
			hook_event_name: "SessionStart",
			session_id: "sess-a",
			agent_id: "h1",
			cwd: b,
			source: "resume",
		};
		expect((await drive(runSessionStartHookCli, helper, b, { env })).stdout).not.toContain("row 2 half done");
		expect((await sessionStart(b, "resume", env, "sess-c")).stdout).not.toContain("row 2 half done");
		const off = { ...env, LITCODEX_AUTO_HANDOFF: "0" };
		expect((await sessionStart(b, "resume", off)).stdout).not.toContain("row 2 half done");
		expect(tree(b)).toBe(before);
	});

	it("forgets a session's folder after 30 days", async () => {
		const { env } = await movedWorld(false);
		const dir = join(env.CODEX_HOME, "litcodex", "auto-handoff-roots");
		const old = join(dir, "old.json");
		writeFileSync(old, "{}");
		utimesSync(old, Date.now() / 1000 - 31 * 86_400, Date.now() / 1000 - 31 * 86_400);
		const other = workspace();
		await stop(other, transcript(workspace(), 65_000), {}, "sess-b", env);
		expect(readdirSync(dir).sort()).toEqual(["sess-a.json", "sess-b.json"]);
	});
});

describe("registration", () => {
	it("wires SessionStart and PostCompact for the lit-loop component next to Stop", () => {
		const manifest = JSON.parse(readFileSync(new URL("../../../hooks/hooks.json", import.meta.url), "utf8")) as {
			hooks: Record<string, { hooks: { command: string }[] }[]>;
		};
		const commands = (event: string): string[] =>
			(manifest.hooks[event] ?? []).flatMap((group) => group.hooks.map((hook) => hook.command));
		expect(
			commands("SessionStart").some(
				(command) => command.includes("components/lit-loop/dist/cli.js") && command.endsWith("hook session-start"),
			),
		).toBe(true);
		expect(
			commands("PostCompact").some(
				(command) => command.includes("components/lit-loop/dist/cli.js") && command.endsWith("hook post-compact"),
			),
		).toBe(true);
		expect(
			commands("Stop").some(
				(command) => command.includes("components/lit-loop/dist/cli.js") && command.endsWith("hook stop"),
			),
		).toBe(true);
	});
});
