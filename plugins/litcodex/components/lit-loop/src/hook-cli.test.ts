// src/hook-cli.test.ts — M06/T11 process-adapter suite.
//
// Drives runUserPromptSubmitHookCli with in-memory streams (PassThrough stdin, capturing writable
// stdout/stderr). Asserts the exit map: activation/no-op → 0 (no-op writes zero bytes); unparseable
// stdin → exit 2 + LIT_HOOK_STDIN_INVALID_JSON; oversized stdin → exit 2 + LIT_HOOK_STDIN_TOO_LARGE;
// empty/whitespace/BOM-only → exit 0 silent; BOM-prefixed valid event activates.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough, Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { routeOutput } from "../test/route-output.js";
import {
	MAX_STDIN_BYTES,
	runPreToolUseCreateGoalGuardCli,
	runStopPlanPersistenceHookCli,
	runUserPromptSubmitHookCli,
} from "./hook-cli.js";

interface Capture {
	stdout: () => string;
	stderr: () => string;
	stdoutBytes: () => number;
}

function captureStreams(): { out: Writable; err: Writable } & Capture {
	const outChunks: Buffer[] = [];
	const errChunks: Buffer[] = [];
	const out = new Writable({
		write(chunk, _enc, cb) {
			outChunks.push(Buffer.from(chunk));
			cb();
		},
	});
	const err = new Writable({
		write(chunk, _enc, cb) {
			errChunks.push(Buffer.from(chunk));
			cb();
		},
	});
	return {
		out,
		err,
		stdout: () => Buffer.concat(outChunks).toString("utf8"),
		stderr: () => Buffer.concat(errChunks).toString("utf8"),
		stdoutBytes: () => Buffer.concat(outChunks).byteLength,
	};
}

async function run(stdinPayload: Buffer | string): Promise<{ code: number } & Capture> {
	const stdin = new PassThrough();
	const cap = captureStreams();
	const codePromise = runUserPromptSubmitHookCli(stdin, cap.out, cap.err);
	stdin.end(typeof stdinPayload === "string" ? Buffer.from(stdinPayload, "utf8") : stdinPayload);
	const code = await codePromise;
	return { code, stdout: cap.stdout, stderr: cap.stderr, stdoutBytes: cap.stdoutBytes };
}

async function runPreToolUse(stdinPayload: Buffer | string): Promise<{ code: number } & Capture> {
	const stdin = new PassThrough();
	const cap = captureStreams();
	const codePromise = runPreToolUseCreateGoalGuardCli(stdin, cap.out, cap.err);
	stdin.end(typeof stdinPayload === "string" ? Buffer.from(stdinPayload, "utf8") : stdinPayload);
	const code = await codePromise;
	return { code, stdout: cap.stdout, stderr: cap.stderr, stdoutBytes: cap.stdoutBytes };
}

const SNAKE_LIT = '{"hook_event_name":"UserPromptSubmit","prompt":"lit"}';
const CAMEL_LIT = '{"hookEventName":"UserPromptSubmit","prompt":"lit"}';
const PUBLIC_BIN = fileURLToPath(new URL("../../../../../packages/litcodex-ai/bin/litcodex.js", import.meta.url));

function runPublicHook(payload: unknown): { status: number | null; stdout: string; stderr: string } {
	const result = spawnSync(process.execPath, [PUBLIC_BIN, "hook", "user-prompt-submit"], {
		input: JSON.stringify(payload),
		encoding: "utf8",
	});
	return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

const LITRESEARCH_ACTIVATE_PROMPTS = [
	"/litresearch",
	"/litresearch current dir",
	"/litresearch 현재 디렉터리",
	"litresearch current dir",
	"lit research current dir",
] as const;
const LITRESEARCH_NOOP_PROMPTS = [
	"/litresearch/current",
	"/litresearcher",
	"/lit research",
	"/tmp/litresearch",
	"https://example.com/litresearch",
	"file:///tmp/litresearch",
	"/litresearch-current",
	"/litresearch?scope=current",
	"/litresearch#current",
] as const;
const LITRESEARCH_INERT_PAYLOADS = [
	{
		hook_event_name: "UserPromptSubmit",
		prompt: "inspect this payload",
		tool_input: { prompt: "/litresearch" },
	},
	{
		hook_event_name: "PreToolUse",
		prompt: "inspect this payload",
		tool_input: { prompt: "/litresearch" },
	},
	{
		hook_event_name: "UserPromptSubmit",
		prompt: JSON.stringify({ prompt: "/litresearch" }),
	},
	{
		hook_event_name: "UserPromptSubmit",
		prompt: "inspect this transcript",
		transcript: [{ role: "user", content: "/litresearch" }],
	},
	{
		hook_event_name: "UserPromptSubmit",
		prompt: "inspect this transcript",
		transcript_path: "/tmp/litresearch.jsonl",
	},
] as const;

describe("runUserPromptSubmitHookCli activation #given/#when/#then", () => {
	it("activates on a snake_case lit event → exit 0, one camelCase JSON line + newline", async () => {
		const r = await run(SNAKE_LIT);
		expect(r.code).toBe(0);
		expect(r.stderr()).toBe("");
		const text = r.stdout();
		expect(text.endsWith("\n")).toBe(true);
		expect(text.trimEnd().split("\n")).toHaveLength(1);
		const parsed = JSON.parse(text) as { hookSpecificOutput: { hookEventName: string; additionalContext: string } };
		expect(parsed.hookSpecificOutput.hookEventName).toBe("UserPromptSubmit");
		expect(parsed.hookSpecificOutput.additionalContext).toContain("<lit-loop-mode>");
	});

	it("activates on a camelCase INPUT event (dual-accept) and emits camelCase output", async () => {
		const r = await run(CAMEL_LIT);
		expect(r.code).toBe(0);
		const text = r.stdout();
		expect(text).toContain('"hookEventName"');
		expect(text).not.toContain('"hook_event_name"');
		expect(JSON.parse(text).hookSpecificOutput.additionalContext).toContain("<lit-loop-mode>");
	});

	it.each(LITRESEARCH_ACTIVATE_PROMPTS)("activates the exact research route form: %s", async (prompt) => {
		const r = await run(JSON.stringify({ hook_event_name: "UserPromptSubmit", prompt }));
		expect(r.code).toBe(0);
		expect(r.stderr()).toBe("");
		expect(JSON.parse(r.stdout()).hookSpecificOutput.additionalContext).toContain("<litresearch-mode>");
	});
});

describe("runUserPromptSubmitHookCli no-op branches #given/#when/#then", () => {
	it("no-op on a split substring collision → exit 0, no route on stdout", async () => {
		const r = await run('{"hook_event_name":"UserPromptSubmit","prompt":"please split this"}');
		expect(r.code).toBe(0);
		expect(routeOutput(r.stdout())).toBe("");
		expect(r.stderr()).toBe("");
	});

	it("no-op on a valid-JSON wrong-shape array → exit 0, empty stdout (NOT an error)", async () => {
		const r = await run("[1,2,3]");
		expect(r.code).toBe(0);
		expect(r.stdoutBytes()).toBe(0);
	});

	it("no-op on json null → exit 0", async () => {
		const r = await run("null");
		expect(r.code).toBe(0);
		expect(r.stdoutBytes()).toBe(0);
	});

	it("no-op on empty stdin → exit 0, empty stdout AND stderr", async () => {
		const r = await run("");
		expect(r.code).toBe(0);
		expect(r.stdoutBytes()).toBe(0);
		expect(r.stderr()).toBe("");
	});

	it("no-op on whitespace-only stdin → exit 0", async () => {
		const r = await run("   \n\t ");
		expect(r.code).toBe(0);
		expect(r.stdoutBytes()).toBe(0);
	});

	it.each(LITRESEARCH_NOOP_PROMPTS)("no-op on a slash research near miss or path: %s", async (prompt) => {
		const r = await run(JSON.stringify({ hook_event_name: "UserPromptSubmit", prompt }));
		expect(r).toMatchObject({ code: 0 });
		expect(routeOutput(r.stdout())).toBe("");
		expect(r.stderr()).toBe("");
	});

	it.each(LITRESEARCH_INERT_PAYLOADS)(
		"does not activate on research text in inert JSON or transcript fields: %#",
		async (payload) => {
			const r = await run(JSON.stringify(payload));
			expect(r).toMatchObject({ code: 0 });
			expect(routeOutput(r.stdout())).toBe("");
			expect(r.stderr()).toBe("");
		},
	);
});

describe("public litcodex hook user-prompt-submit litresearch route", () => {
	it("emits the exact research output only for slash exact-token forms and preserves bare forms", () => {
		const expected = runPublicHook({ hook_event_name: "UserPromptSubmit", prompt: LITRESEARCH_ACTIVATE_PROMPTS[0] });
		expect(expected.status).toBe(0);
		expect(expected.stderr).toBe("");
		expect(expected.stdout).toContain("<litresearch-mode>");

		for (const prompt of LITRESEARCH_ACTIVATE_PROMPTS) {
			expect(runPublicHook({ hook_event_name: "UserPromptSubmit", prompt })).toEqual(expected);
		}
	});

	it.each(LITRESEARCH_NOOP_PROMPTS)("writes no route for slash near misses and path occurrences: %s", (prompt) => {
		const r = runPublicHook({ hook_event_name: "UserPromptSubmit", prompt });
		expect({ ...r, stdout: routeOutput(r.stdout) }).toEqual({
			status: 0,
			stdout: "",
			stderr: "",
		});
	});

	it.each(LITRESEARCH_INERT_PAYLOADS)("writes no route for inert payload occurrences: %#", (payload) => {
		const r = runPublicHook(payload);
		expect({ ...r, stdout: routeOutput(r.stdout) }).toEqual({ status: 0, stdout: "", stderr: "" });
	});
});

describe("runUserPromptSubmitHookCli malformed input #given/#when/#then", () => {
	it("exit 2 + LIT_HOOK_STDIN_INVALID_JSON on unparseable stdin; stdout empty", async () => {
		const r = await run("{not valid json");
		expect(r.code).toBe(2);
		expect(r.stdoutBytes()).toBe(0);
		const err = JSON.parse(r.stderr()) as { ok: boolean; error: { code: string; message: string } };
		expect(err.ok).toBe(false);
		expect(err.error.code).toBe("LIT_HOOK_STDIN_INVALID_JSON");
		expect(typeof err.error.message).toBe("string");
	});

	it("exit 2 + LIT_HOOK_STDIN_TOO_LARGE on a single over-cap chunk; stdout empty", async () => {
		const oversized = Buffer.alloc(MAX_STDIN_BYTES + 1, 0x20); // spaces
		const r = await run(oversized);
		expect(r.code).toBe(2);
		expect(r.stdoutBytes()).toBe(0);
		const err = JSON.parse(r.stderr()) as { ok: boolean; error: { code: string; message: string } };
		expect(err.error.code).toBe("LIT_HOOK_STDIN_TOO_LARGE");
		expect(err.error.message).toContain(String(MAX_STDIN_BYTES));
	});

	it("accepts a payload exactly at the cap (boundary is inclusive-accept at ===)", async () => {
		const pad = " ".repeat(MAX_STDIN_BYTES - Buffer.byteLength(SNAKE_LIT));
		const payload = SNAKE_LIT + pad;
		expect(Buffer.byteLength(payload)).toBe(MAX_STDIN_BYTES);
		const r = await run(payload);
		expect(r.code).toBe(0);
		expect(r.stdout()).toContain("<lit-loop-mode>");
	});
});

describe("runUserPromptSubmitHookCli BOM ordering (A3 A4) #given/#when/#then", () => {
	it("strips a leading BOM before parse → BOM-prefixed valid event activates", async () => {
		const r = await run(`﻿${SNAKE_LIT}`);
		expect(r.code).toBe(0);
		expect(r.stdout()).toContain("<lit-loop-mode>");
	});

	it("BOM-only stdin is a no-op (strip → trim → empty), not invalid JSON", async () => {
		const r = await run("﻿");
		expect(r.code).toBe(0);
		expect(r.stdoutBytes()).toBe(0);
		expect(r.stderr()).toBe("");
	});

	it("double BOM is invalid JSON → exit 2 (only one BOM stripped)", async () => {
		const r = await run(`﻿﻿${SNAKE_LIT}`);
		expect(r.code).toBe(2);
		const err = JSON.parse(r.stderr()) as { error: { code: string } };
		expect(err.error.code).toBe("LIT_HOOK_STDIN_INVALID_JSON");
	});
});

describe("runUserPromptSubmitHookCli determinism #given/#when/#then", () => {
	it("yields the identical exit code + stdout bytes across repeated invocations", async () => {
		const first = await run(SNAKE_LIT);
		const second = await run(SNAKE_LIT);
		expect(first.code).toBe(second.code);
		expect(first.stdout()).toBe(second.stdout());
	});
});

describe("runPreToolUseCreateGoalGuardCli #given/#when/#then", () => {
	it("denies malformed create_goal payloads through the marketplace hook subcommand", async () => {
		const r = await runPreToolUse(
			JSON.stringify({
				hook_event_name: "PreToolUse",
				tool_name: "create_goal",
				tool_input: { objective: "ship it", token_budget: 1000 },
			}),
		);
		expect(r.code).toBe(0);
		expect(r.stderr()).toBe("");
		const parsed = JSON.parse(r.stdout()) as {
			hookSpecificOutput: { hookEventName: string; permissionDecision: string; permissionDecisionReason: string };
		};
		expect(parsed.hookSpecificOutput.hookEventName).toBe("PreToolUse");
		expect(parsed.hookSpecificOutput.permissionDecision).toBe("deny");
		expect(parsed.hookSpecificOutput.permissionDecisionReason).toContain("objective only");
	});

	it("allows objective-only create_goal payloads with zero stdout bytes", async () => {
		const r = await runPreToolUse(
			JSON.stringify({
				hook_event_name: "PreToolUse",
				tool_name: "create_goal",
				tool_input: { objective: "ship it" },
			}),
		);
		expect(r.code).toBe(0);
		expect(r.stderr()).toBe("");
		expect(r.stdoutBytes()).toBe(0);
	});

	it("reports invalid JSON with the shared malformed-stdin exit map", async () => {
		const r = await runPreToolUse("{not json");
		expect(r.code).toBe(2);
		expect(r.stdoutBytes()).toBe(0);
		expect(JSON.parse(r.stderr()).error.code).toBe("LIT_HOOK_STDIN_INVALID_JSON");
	});
});

describe("A3 / B5: Stop checks that each planned skill was loaded or skipped", () => {
	const SESSION = "s-plan";
	const PROMPT = "lit make a slide deck of the quarterly results";
	const roots: string[] = [];
	afterEach(() => {
		for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
	});

	/** A project and a Codex home where the deck extension is installed; process HOME/CODEX_HOME point there. */
	const setup = (): { project: string; codexHome: string; env: NodeJS.ProcessEnv } => {
		const base = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-plan-stop-")));
		roots.push(base);
		const project = join(base, "project");
		const codexHome = join(base, "home", ".codex");
		mkdirSync(join(project, ".git"), { recursive: true });
		mkdirSync(join(codexHome, "skills", "lit-pptx"), { recursive: true });
		writeFileSync(join(codexHome, "skills", "lit-pptx", "SKILL.md"), "---\nname: lit-pptx\n---\n");
		return { project, codexHome, env: { HOME: join(base, "home"), CODEX_HOME: codexHome } };
	};

	const withEnv = async <T>(env: NodeJS.ProcessEnv, body: () => Promise<T>): Promise<T> => {
		const saved = { HOME: process.env["HOME"], CODEX_HOME: process.env["CODEX_HOME"] };
		process.env["HOME"] = env["HOME"];
		process.env["CODEX_HOME"] = env["CODEX_HOME"];
		try {
			return await body();
		} finally {
			for (const [key, value] of Object.entries(saved)) {
				if (value === undefined) delete process.env[key];
				else process.env[key] = value;
			}
		}
	};

	const prompt = (project: string, env: NodeJS.ProcessEnv, text = PROMPT): Promise<string> =>
		withEnv(env, async () => {
			const stdin = new PassThrough();
			const cap = captureStreams();
			const code = runUserPromptSubmitHookCli(stdin, cap.out, cap.err, project, { env });
			stdin.end(
				JSON.stringify({ hook_event_name: "UserPromptSubmit", session_id: SESSION, cwd: project, prompt: text }),
			);
			await code;
			return cap.stdout();
		});

	/** One turn of a Codex transcript: the user's prompt, then the given tool calls and assistant words. */
	const transcript = (project: string, turn: { reads?: readonly string[]; says?: readonly string[] } = {}): string => {
		const lines: unknown[] = [
			{ type: "event_msg", payload: { type: "user_message", message: PROMPT } },
			...(turn.reads ?? []).map((path) => ({
				type: "response_item",
				payload: {
					type: "function_call",
					name: "exec_command",
					arguments: JSON.stringify({ cmd: `sed -n 1,200p ${path}` }),
				},
			})),
			...(turn.says ?? []).map((text) => ({
				type: "response_item",
				payload: { type: "message", role: "assistant", content: [{ type: "output_text", text }] },
			})),
		];
		const file = join(project, "..", `t-${roots.length}-${Math.random().toString(36).slice(2)}.jsonl`);
		writeFileSync(file, `${lines.map((line) => JSON.stringify(line)).join("\n")}\n`);
		return file;
	};

	const stop = (
		project: string,
		env: NodeJS.ProcessEnv,
		transcriptPath: string,
		extra: Record<string, unknown> = {},
	): Promise<string> =>
		withEnv(env, async () => {
			const stdin = new PassThrough();
			const cap = captureStreams();
			const code = runStopPlanPersistenceHookCli(stdin, cap.out, cap.err, project, { env });
			stdin.end(
				JSON.stringify({
					hook_event_name: "Stop",
					session_id: SESSION,
					turn_id: "t1",
					cwd: project,
					transcript_path: transcriptPath,
					stop_hook_active: false,
					last_assistant_message: "Done.",
					...extra,
				}),
			);
			await code;
			return cap.stdout();
		});

	const blocked = (out: string): boolean => out.includes('"decision":"block"') && out.includes("lit-pptx");
	const record = (project: string): string => join(project, ".litcodex", "lit-loop", SESSION, "skill-plan.json");

	it("the prompt hook stores the session's plan; a turn that read nothing is stopped once, naming the skill", async () => {
		const { project, env } = setup();
		await prompt(project, env);
		expect(JSON.parse(readFileSync(record(project), "utf8")).skills).toEqual([{ id: "lit-pptx", extension: true }]);
		const t = transcript(project);
		const first = await stop(project, env, t);
		expect(blocked(first)).toBe(true);
		expect(first).toContain("SKIP <skill>: <reason>");
		expect(blocked(await stop(project, env, t))).toBe(false);
	});

	it("R4: an extension copy only in the prompt's project counts as installed", async () => {
		const { project, codexHome, env } = setup();
		rmSync(join(codexHome, "skills", "lit-pptx"), { recursive: true, force: true });
		mkdirSync(join(project, ".agents", "skills", "lit-pptx"), { recursive: true });
		writeFileSync(join(project, ".agents", "skills", "lit-pptx", "SKILL.md"), "---\nname: lit-pptx\n---\n");
		await prompt(project, env);
		expect(JSON.parse(readFileSync(record(project), "utf8")).skills).toEqual([{ id: "lit-pptx", extension: true }]);
	});

	it("a read of the installed extension copy, or a SKIP line, lets the turn end", async () => {
		const { project, codexHome, env } = setup();
		await prompt(project, env);
		expect(
			blocked(await stop(project, env, transcript(project, { reads: [`${codexHome}/skills/lit-pptx/SKILL.md`] }))),
		).toBe(false);
		await prompt(project, env);
		const says = ["Plan: lit-loop only.\nSKIP lit-pptx: the user asked for the numbers, not slides."];
		expect(blocked(await stop(project, env, transcript(project, { says })))).toBe(false);
	});

	it("B5: a read of the litcodex stub does not count for an extension", async () => {
		const { project, env } = setup();
		await prompt(project, env);
		const stub = "/opt/codex/plugins/cache/litfamily/litcodex/1.0.0/plugins/litcodex/skills/lit-pptx/SKILL.md";
		expect(blocked(await stop(project, env, transcript(project, { reads: [stub] })))).toBe(true);
	});

	it("passes on a re-entry Stop, a subagent Stop and during an active start-work run", async () => {
		const { project, env } = setup();
		await prompt(project, env);
		expect(blocked(await stop(project, env, transcript(project), { stop_hook_active: true }))).toBe(false);
		await prompt(project, env);
		expect(blocked(await stop(project, env, transcript(project), { agent_id: "lane-1" }))).toBe(false);
		mkdirSync(join(project, ".litcodex", "start-work"), { recursive: true });
		writeFileSync(
			join(project, ".litcodex", "start-work", "state.json"),
			JSON.stringify({
				active_work_id: "w1",
				works: { w1: { work_id: "w1", status: "active", session_ids: [`codex:${SESSION}`] } },
			}),
		);
		expect(blocked(await stop(project, env, transcript(project)))).toBe(false);
	});

	it("R5: the project's active start-work run is found from a sub folder, so its Stop decides the turn", async () => {
		const inSub = (): { project: string; sub: string; env: NodeJS.ProcessEnv } => {
			const { project, env } = setup();
			const sub = join(project, "src", "deep");
			mkdirSync(sub, { recursive: true });
			return { project, sub, env };
		};
		const control = inSub();
		await prompt(control.sub, control.env);
		expect(blocked(await stop(control.sub, control.env, transcript(control.project)))).toBe(true);
		const { project, sub, env } = inSub();
		await prompt(sub, env);
		mkdirSync(join(project, ".litcodex", "start-work"), { recursive: true });
		writeFileSync(
			join(project, ".litcodex", "start-work", "state.json"),
			JSON.stringify({
				active_work_id: "w1",
				works: { w1: { work_id: "w1", status: "active", session_ids: [`codex:${SESSION}`] } },
			}),
		);
		expect(blocked(await stop(sub, env, transcript(project)))).toBe(false);
	});

	it("a turn that ends on a question passes, and the plan carries to the next prompt", async () => {
		const { project, env } = setup();
		await prompt(project, env);
		const asking = { last_assistant_message: "Which template should the deck use?" };
		expect(blocked(await stop(project, env, transcript(project), asking))).toBe(false);
		await prompt(project, env, "use the plain one");
		expect(blocked(await stop(project, env, transcript(project)))).toBe(true);
	});
});

describe("the suggestion tier leaves one record a test can read #given/#when/#then", () => {
	const SESSION_ID = "01a22b0f-6be0-7851-a389-ee1b91a55235";
	const folders: string[] = [];
	afterEach(() => {
		for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
	});
	const OPTIONS_PROMPT = "what are my options for caching this API";
	const PLOT_PROMPT = "plot this csv of loss values";
	const PLOT = ["lit-scientific-visualization"];
	/** `installed` lists the extensions whose SKILL.md sits in this run's own Codex home. */
	const promptOf = async (
		prompt: string,
		sessionId: string | null = SESSION_ID,
		repository = true,
		installed: readonly string[] = [],
	) => {
		const cwd = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-suggest-record-")));
		const home = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-suggest-home-")));
		folders.push(cwd, home);
		if (repository) mkdirSync(join(cwd, ".git"));
		for (const id of installed) {
			mkdirSync(join(home, ".codex", "skills", id), { recursive: true });
			writeFileSync(join(home, ".codex", "skills", id, "SKILL.md"), `---\nname: ${id}\n---\n`);
		}
		const payload = {
			hook_event_name: "UserPromptSubmit",
			prompt,
			cwd,
			...(sessionId === null ? {} : { session_id: sessionId }),
		};
		const stdin = new PassThrough();
		const cap = captureStreams();
		const code = runUserPromptSubmitHookCli(stdin, cap.out, cap.err, cwd, {
			env: { HOME: home, CODEX_HOME: join(home, ".codex") },
		});
		stdin.end(JSON.stringify(payload));
		const result = { code: await code, stdout: cap.stdout };
		const recordPath = join(cwd, ".litcodex", "lit-suggest", `${SESSION_ID}.json`);
		const record = existsSync(recordPath)
			? (JSON.parse(readFileSync(recordPath, "utf8")) as Record<string, unknown>)
			: null;
		return { result, record, stateFolder: existsSync(join(cwd, ".litcodex")) };
	};

	it("R05: a rule that fires on a core skill offers nothing, since core skills are reached through `lit`", async () => {
		const { result, record, stateFolder } = await promptOf(OPTIONS_PROMPT);
		expect(result.stdout()).toBe("");
		expect(record).toBeNull();
		expect(stateFolder).toBe(false);
	});

	it("QUIET-NO-LIT S1: an extension that is not installed is never offered, so the hook says nothing", async () => {
		const { result, record, stateFolder } = await promptOf("plot this csv of loss values");
		expect(result.stdout()).toBe("");
		expect(record).toBeNull();
		expect(stateFolder).toBe(false);
		const tidy = await promptOf("please tidy the wording of this Korean paragraph");
		expect(tidy.result.stdout()).toBe("");
	});

	it("QUIET-NO-LIT S1: an installed extension is still offered", async () => {
		const { result, record } = await promptOf("plot this csv of loss values", SESSION_ID, true, [
			"lit-scientific-visualization",
		]);
		expect(result.stdout()).toContain("`lit-scientific-visualization`, or none");
		expect(record).toMatchObject({ version: 1, kind: "suggestion", skills: ["lit-scientific-visualization"] });
		expect(typeof record?.["at"]).toBe("number");
	});

	it("R04: a prompt no rule fires on gets nothing added and leaves no state folder", async () => {
		const { result, record, stateFolder } = await promptOf("please tidy the wording of this Korean paragraph");
		expect(result.stdout()).toBe("");
		expect(record).toBeNull();
		expect(stateFolder, "no .litcodex folder at all").toBe(false);
	});

	it("writes nothing when the hook says nothing, or when the event names no session", async () => {
		const silent = await promptOf("go");
		expect(silent.record).toBeNull();
		expect(silent.stateFolder).toBe(false);
		const unnamed = await promptOf(PLOT_PROMPT, null, true, PLOT);
		expect(unnamed.result.stdout()).toContain("LitCodex suggestion");
		expect(unnamed.record).toBeNull();
		expect(unnamed.stateFolder, "no folder under any name").toBe(false);
	});

	it("writes nothing in a folder that is not a repository root, such as a bare home folder", async () => {
		const bare = await promptOf(PLOT_PROMPT, SESSION_ID, false, PLOT);
		expect(bare.result.stdout()).toContain("LitCodex suggestion");
		expect(bare.record).toBeNull();
		expect(bare.stateFolder).toBe(false);
	});
});
