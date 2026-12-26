// `lit now` and the plain questions behind it: what fires, what stays silent, which range the hook picks, and that a
// question changes no run, no waiting question and no neighbouring route. Every phrase goes through the hook entry,
// because a matcher that is right on its own can still be shadowed there.

import { spawnSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { proposeGoal, proposeLoopGoal } from "./goal-pipeline.js";
import { runStopPlanPersistenceHookCli, runUserPromptSubmitHookCli } from "./hook-cli.js";
import { isNowRoute, isStatusQuestion } from "./now-question.js";
import { recordLitPlanActivation } from "./plan-persistence.js";
import { routeWhy } from "./route-why.js";
import { sessionHasWork, standingWait } from "./session-work.js";
import { recordSkillPlan } from "./skill-plan-stop.js";

const phrases = JSON.parse(readFileSync(new URL("../test/fixtures/now-phrases.json", import.meta.url), "utf8")) as {
	plain_fires: string[];
	plain_stays_silent: string[];
	route_fires: string[];
	route_does_not_fire: string[];
};
const PLUGIN = fileURLToPath(new URL("../../../", import.meta.url));
const ANSWER = join(PLUGIN, "skills/lit-adhd/references/lit-now.md");
const PUBLIC_BIN = fileURLToPath(new URL("../../../../../packages/litcodex-ai/bin/litcodex.js", import.meta.url));
const SESSION = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
const NOTE = /The user asks where this session stands or what they do now/u;
const CARD = /cli\.js" rewind --card --lang/u;

const base = realpathSync(mkdtempSync(join(tmpdir(), "lit-now-")));
afterAll(() => rmSync(base, { recursive: true, force: true }));
const env = { HOME: join(base, "home"), CODEX_HOME: join(base, "home/.codex") };
let count = 0;

function project(): string {
	count += 1;
	const cwd = join(base, `project-${count}`);
	mkdirSync(join(cwd, ".litcodex/plans"), { recursive: true });
	writeFileSync(join(cwd, "package.json"), JSON.stringify({ name: "p", scripts: { test: "exit 1" } }));
	writeFileSync(
		join(cwd, ".litcodex/plans/p.md"),
		"# P\n\n## Todos\n\n- [ ] 1. Make the test pass\n\n## Done when\n\n- check: `npm test`\n",
	);
	return cwd;
}

async function drive(run: typeof runUserPromptSubmitHookCli, event: Record<string, unknown>) {
	const stdin = new PassThrough();
	const out = new PassThrough();
	const err = new PassThrough();
	const code = run(stdin, out, err, base, { env });
	stdin.end(JSON.stringify(event));
	expect(await code).toBe(0);
	const text = (out.read() as Buffer | null)?.toString("utf8") ?? "";
	const output = (text === "" ? {} : JSON.parse(text)) as {
		systemMessage?: string;
		decision?: string;
		hookSpecificOutput?: { additionalContext?: string };
	};
	return {
		text,
		...output,
		banner: output.systemMessage ?? "",
		context: output.hookSpecificOutput?.additionalContext ?? "",
	};
}
const ask = (cwd: string, prompt: string, extra: Record<string, unknown> = {}) => {
	count += 1;
	return drive(runUserPromptSubmitHookCli, {
		hook_event_name: "UserPromptSubmit",
		session_id: SESSION,
		turn_id: `t-${count}`,
		cwd,
		prompt,
		...extra,
	});
};
const stop = (cwd: string, transcript: string, reply: string) =>
	drive(runStopPlanPersistenceHookCli, {
		hook_event_name: "Stop",
		session_id: SESSION,
		turn_id: `t-${count}`,
		cwd,
		transcript_path: transcript,
		stop_hook_active: false,
		last_assistant_message: reply,
	});

/** The state a question must leave alone. The turn clock (`live-step`) belongs to every prompt. */
function state(cwd: string): Record<string, string> {
	const files: Record<string, string> = {};
	const walk = (dir: string): void => {
		for (const entry of existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []) {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) walk(path);
			else if (!/live-step/u.test(path)) files[relative(cwd, path)] = readFileSync(path, "utf8");
		}
	};
	walk(join(cwd, ".litcodex"));
	return files;
}

// Records in the shape Codex writes them to a session's rollout file.
const item = (payload: Record<string, unknown>) => ({ type: "response_item", payload });
const typed = (text: string) => item({ type: "message", role: "user", content: [{ type: "input_text", text }] });
const reply = (text: string) => item({ type: "message", role: "assistant", content: [{ type: "output_text", text }] });
const START = [
	{ type: "session_meta", payload: { id: SESSION, base_instructions: { text: "fix the login ".repeat(9000) } } },
	{ type: "event_msg", payload: { type: "task_started" } },
	item({ type: "message", role: "developer", content: [{ type: "input_text", text: "<permissions instructions>" }] }),
	item({
		type: "message",
		role: "user",
		content: [
			{ type: "input_text", text: "# AGENTS.md instructions for /x" },
			{ type: "input_text", text: "<environment_context>\n</environment_context>" },
		],
	}),
	{ type: "turn_context", payload: {} },
];
function rollout(records: readonly unknown[] | null, tail = ""): string {
	count += 1;
	const path = join(base, `rollout-${count}.jsonl`);
	if (records !== null) writeFileSync(path, records.map((record) => `${JSON.stringify(record)}\n`).join("") + tail);
	return path;
}

// The note quotes the path as JSON, which doubles the backslashes of a Windows one.
const quoted = (path: string): string => JSON.stringify(path).slice(1, -1);
const INSTALLED = "/Users/someone/.codex/plugins/cache/litcodex/litcodex/99.99.99/";
const installed = (text: string): number =>
	Buffer.byteLength(text.replaceAll(quoted(PLUGIN), INSTALLED).replaceAll(PLUGIN, INSTALLED));

describe("plain questions, no lit", () => {
	const cwd = project();
	it.each(phrases.plain_fires)("fires: %s", async (prompt) => {
		const { context, banner } = await ask(cwd, prompt);
		expect(context).toMatch(NOTE);
		expect(context).toContain(quoted(ANSWER));
		expect(context).not.toMatch(/LIT IGNITED|SKILL\.md/u);
		expect(banner).toBe("");
		expect(installed(context)).toBeLessThan(700);
	});
	it.each(phrases.plain_stays_silent)("stays silent: %s", async (prompt) => {
		const { context } = await ask(cwd, prompt);
		expect(context).not.toMatch(NOTE);
		expect(isStatusQuestion(prompt)).toBe(false);
	});

	it.each([
		'"현재 상황은?"',
		"> 현재 상황은?",
		"```\n현재 상황은?\n```",
		"내가 뭐하면 돼? `npm test`",
		"<hook_prompt>ETA?</hook_prompt>",
		"기다려",
		"기다려.",
		"기다리면 돼",
		"지금은",
		"내가 해야하는 것은",
		"알려줘",
		"한글로",
		"ELI5",
		"",
		"???",
		"현재 상황은? 그리고 README 고쳐줘",
		"etage?",
		"status codes",
		"progress bar",
		"현재 상황판",
		"현재 상황 ".repeat(60),
	])("a statement, a quote or a leftover word is silent: %j", (prompt) => {
		expect(isStatusQuestion(prompt)).toBe(false);
	});

	it.each([
		"지금 상황이 어때?",
		"이제 내가 뭘 해야 돼?",
		"제가 뭘 하면 될까요?",
		"언제쯤 끝나요?",
		"얼마나 더 걸려?",
		"남은 일은 뭐야?",
		"진행률은?",
		"what do I need to do now?",
		"how much longer?",
		"Where are we now?",
		"What’s left?",
		"should I wait?",
	])("covers a wording the list does not name: %s", (prompt) => {
		expect(isStatusQuestion(prompt)).toBe(true);
	});

	it("reads a long repetitive prompt in no time", () => {
		const started = performance.now();
		isStatusQuestion("지금 내가 ".repeat(5000));
		isStatusQuestion(`${"지금 내가 ".repeat(25)}x`);
		expect(performance.now() - started).toBeLessThan(200);
	});
});

describe("lit now", () => {
	const cwd = project();
	it.each(phrases.route_fires)("fires: %s", async (prompt) => {
		const { context, banner } = await ask(cwd, prompt);
		expect(banner.match(/LIT IGNITED · lit-now/gu)).toHaveLength(1);
		expect(context.match(/LIT IGNITED/gu)).toHaveLength(1);
		expect(context).toContain(readFileSync(ANSWER, "utf8").trim());
		expect(context).not.toMatch(/SKILL\.md|<lit-loop-mode>|lit_card/u);
		expect(Buffer.byteLength(context)).toBeLessThan(9_000);
		expect(routeWhy(prompt)).toContain("Route: lit-now");
	});
	it.each(phrases.route_does_not_fire)("does not fire: %s", async (prompt) => {
		const { context } = await ask(project(), prompt);
		expect(isNowRoute(prompt)).toBe(false);
		expect(context).not.toMatch(NOTE);
		expect(context).toContain("LIT IGNITED · lit-loop");
	});
	it.each([
		"lit status",
		"lit nowhere",
		"lit adhder",
		"lit 지금 고쳐줘",
		"lit now `x`",
		"lit-adhd.md 고쳐줘",
		"/lit-adhd",
		"`lit adhd`",
		"please lit-adhd",
	])("leaves %s where it was", (prompt) => {
		expect(isNowRoute(prompt)).toBe(false);
	});
	it("`why` names the plain question too", () => {
		expect(routeWhy("내가 뭐하면 돼?")).toContain("Route: lit-now");
	});
	it("works from the packaged command", () => {
		const event = { hook_event_name: "UserPromptSubmit", session_id: SESSION, turn_id: "t", cwd, prompt: "lit 지금" };
		const result = spawnSync(process.execPath, [PUBLIC_BIN, "hook", "user-prompt-submit"], {
			input: JSON.stringify(event),
			encoding: "utf8",
		});
		expect(result.status).toBe(0);
		expect(result.stdout).toContain("LIT IGNITED · lit-now");
	});
});

describe("fresh session or a session with work", () => {
	const FRESH: Record<string, readonly unknown[] | null> = {
		"no file yet": null,
		"only what Codex wrote at the start": START,
		"only this question": [...START, typed("내가 뭐하면 돼?")],
		"asked twice": [...START, typed("lit now"), reply("card"), typed("What's next?")],
		"after the card's own words": [
			...START,
			typed("lit adhd"),
			reply("card"),
			typed("$litcodex:lit-adhd"),
			reply("card"),
		],
	};
	const WORK: Record<string, readonly unknown[]> = {
		"a task and its answer": [...START, typed("fix the login"), reply("fixed")],
		"a task cut off before any answer": [...START, typed("fix the login"), typed("<turn_aborted>\n</turn_aborted>")],
		"a picture alone": [
			...START,
			item({ type: "message", role: "user", content: [{ type: "input_image", image_url: "x" }] }),
		],
		"an older Codex record": [...START, { type: "event_msg", payload: { type: "user_message", message: "fix it" } }],
		"`go` after the card": [...START, typed("lit now"), reply("card"), typed("go")],
		"right after a compaction": [...START, { type: "compacted", payload: { message: "" } }],
	};
	const cwd = project();
	it.each(Object.keys(FRESH))("fresh: %s", async (name) => {
		for (const prompt of ["lit now", "내가 뭐하면 돼?"]) {
			const { context, banner } = await ask(cwd, prompt, { transcript_path: rollout(FRESH[name] ?? null) });
			expect(context).toMatch(CARD);
			expect(context).not.toMatch(NOTE);
			expect(context).not.toContain("SKILL.md");
			expect(banner.includes("LIT IGNITED · lit-now")).toBe(prompt === "lit now");
			if (prompt !== "lit now") expect(installed(context)).toBeLessThan(700);
		}
	});
	it.each(Object.keys(WORK))("has work: %s", async (name) => {
		for (const prompt of ["lit now", "내가 뭐하면 돼?"]) {
			const { context } = await ask(cwd, prompt, { transcript_path: rollout(WORK[name] ?? []) });
			expect(context).toMatch(NOTE);
			expect(context).not.toMatch(CARD);
		}
	});
	it("answers from the conversation when the record cannot settle it", () => {
		expect(sessionHasWork(null)).toBe(true);
		expect(sessionHasWork(base)).toBe(true);
		expect(sessionHasWork(rollout([], "x".repeat(5 * 1024 * 1024)))).toBe(true);
		expect(sessionHasWork(rollout([], "{broken\n"))).toBe(false);
		expect(sessionHasWork(rollout([typed("고쳐줘 ".repeat(40_000))]))).toBe(true);
	});
	it("draws the card in the asker's language", async () => {
		const card = async (prompt: string) => (await ask(cwd, prompt, { transcript_path: rollout([]) })).context;
		for (const prompt of ["What should I do now?", "lit now in English", "ETA? 영어로"])
			expect(await card(prompt), prompt).toContain("--lang en`");
		for (const prompt of ["lit 지금", "Current status? ko-KR", "lit now in korean"])
			expect(await card(prompt), prompt).toContain("--lang ko`");
		expect(await card("lit now")).toContain("--lang <ko if you answer this user in Korean, else en>`");
	});
	const SAME = [
		"lit now",
		"lit 지금",
		"lit 현황",
		"lit 어디까지",
		"lit adhd",
		"lit rewind",
		"$lit-adhd",
		"$litcodex:lit-adhd",
	];
	it.each(SAME)("%s gives the one answer: five parts with work, the card without", async (prompt) => {
		const working = await ask(cwd, prompt, { transcript_path: rollout(WORK["a task and its answer"] ?? []) });
		const lit = await ask(cwd, "lit now", { transcript_path: rollout(WORK["a task and its answer"] ?? []) });
		expect(working.text).toBe(lit.text);
		const fresh = await ask(cwd, prompt, { transcript_path: rollout(START) });
		expect(fresh.context).toMatch(CARD);
		expect(fresh.banner).toContain("LIT IGNITED · lit-now");
		expect(fresh.context).not.toMatch(/SKILL\.md|LIT IGNITED · lit-adhd/u);
	});
	it("a detail word opens the board and an option the card, from any session", async () => {
		for (const records of [START, WORK["a task and its answer"] ?? []]) {
			const command = async (prompt: string) => {
				const { context, banner } = await ask(cwd, prompt, { transcript_path: rollout(records) });
				expect(banner, prompt).toContain("LIT IGNITED · lit-now");
				expect(context, prompt).not.toMatch(NOTE);
				return /cli\.js" rewind ([^`]*)`/u.exec(context)?.[1];
			};
			const either = "<ko if you answer this user in Korean, else en>";
			for (const word of ["now", "adhd", "rewind"]) {
				expect(await command(`lit ${word} 자세히`)).toBe("--detail --lang ko");
				expect(await command(`lit ${word} detail`)).toBe(`--detail --lang ${either}`);
				expect(await command(`lit ${word} --here`)).toBe(`--card --lang ${either} --here`);
			}
			expect(await command("$litcodex:lit-adhd now --here")).toBe(`--card --lang ${either} --here`);
			expect(await command("lit 어디까지 세션별로 보여줘")).toBe("--detail --lang ko");
			expect(await command("lit now in detail, in English")).toBe("--detail --lang en");
			expect(await command("lit now --since 7d --max=5 --en")).toBe("--card --lang en --since 7d --max 5");
			expect(await command("lit adhd 자세히 --here")).toBe("--detail --lang ko --here");
		}
	});
	it("a plain question with 자세히 in it stays about this session", async () => {
		expect((await ask(cwd, "현재 상황 자세히 알려줘")).context).toMatch(NOTE);
	});
});

describe("a question changes nothing", () => {
	const QUESTIONS = ["내가 뭐하면 돼?", "기다려?", "What's next?", "lit now", "lit adhd"];

	it.each(QUESTIONS)("%s leaves a waiting plan question open, and yes still answers it", async (question) => {
		const cwd = project();
		const offer = proposeGoal({ cwd, planArg: ".litcodex/plans/p.md", sessionId: SESSION });
		expect(offer.consent ?? offer.asked, offer.line).toBeDefined();
		const before = state(cwd);
		expect((await ask(cwd, question)).context).toMatch(NOTE);
		expect(state(cwd)).toEqual(before);
		expect((await ask(cwd, "yes")).context).toContain("start-work");
	});

	it.each(QUESTIONS)("%s leaves a waiting lit-loop goal question open", async (question) => {
		const cwd = project();
		const offer = proposeLoopGoal({ cwd, check: "npm test", objective: "make it pass", sessionId: SESSION });
		expect(offer.consent, offer.line).toBeDefined();
		const before = state(cwd);
		await ask(cwd, question);
		expect(state(cwd)).toEqual(before);
		expect((await ask(cwd, "yes")).context).toContain("create_goal");
	});

	it("leaves a lit-loop where it was, so lit continue finds it", async () => {
		const cwd = project();
		await ask(cwd, "lit-loop fix the typo in README.md");
		const before = state(cwd);
		for (const question of QUESTIONS) await ask(cwd, question);
		expect(state(cwd)).toEqual(before);
		expect((await ask(cwd, "lit continue")).context).toContain("lit-loop");
	});

	it("stays out of a subagent, whose prompt the user did not type", async () => {
		expect((await ask(project(), "What's next?", { agent_id: "agent-1" })).context).not.toMatch(NOTE);
	});

	it("neighbouring words keep their routes", async () => {
		const cwd = project();
		for (const prompt of ["recap", "리캡", "litrecap", "$lit-recap", "/recap"])
			expect((await ask(cwd, prompt)).text, prompt).toBe("");
		expect((await ask(cwd, "handoff")).banner).toContain("LIT IGNITED · lit-handoff");
		for (const prompt of ["go", "계속", "continue", "lit approve"])
			expect((await ask(cwd, prompt)).context, prompt).not.toMatch(NOTE);
	});
});

// A turn that waited on the user may end. When the user answers it with "what do I do?", that turn may end as well:
// the real answer is still to come.
describe("the end of a status turn", () => {
	const asked = [...START, typed("lit plan a login page"), reply("Which database should it use?")];
	const status = [...asked, typed("내가 뭐하면 돼?"), reply("데이터베이스를 골라 주세요.")];

	it("reads whether the turn before still waits", () => {
		expect(standingWait(rollout(status))).toBe("question");
		expect(standingWait(rollout([...status, typed("lit now"), reply("같아요.")]))).toBe("question");
		expect(standingWait(rollout(asked))).toBeNull();
		expect(standingWait(rollout([...status, typed("Postgres"), reply("ok")]))).toBeNull();
		expect(standingWait(rollout([...START, typed("fix it"), reply("Working."), typed("ETA?")]))).toBeNull();
		expect(standingWait(null)).toBeNull();
	});
	it("does not ask lit-plan for its file while the interview waits", async () => {
		const cwd = project();
		rmSync(join(cwd, ".litcodex/plans/p.md"));
		recordLitPlanActivation(cwd, SESSION);
		const before = state(cwd);
		expect((await stop(cwd, rollout(status), "데이터베이스를 골라 주세요.")).decision).toBeUndefined();
		expect(state(cwd)).toEqual(before);
		const answered = rollout([...status, typed("Postgres"), reply("Done.")]);
		expect((await stop(cwd, answered, "Done.")).decision).toBe("block");
	});
	it("does not spend the skill plan's one reminder", async () => {
		const cwd = project();
		recordSkillPlan(cwd, SESSION, [{ id: "debugging", extension: false }]);
		expect((await stop(cwd, rollout(status), "데이터베이스를 골라 주세요.")).decision).toBeUndefined();
		const answered = rollout([...status, typed("Postgres"), reply("Done.")]);
		expect((await stop(cwd, answered, "Done.")).decision).toBe("block");
	});
});

describe("the answer text", () => {
	const text = readFileSync(ANSWER, "utf8");
	it("is short and holds the parts and both examples", () => {
		expect(Buffer.byteLength(text)).toBeLessThan(5_000);
		for (const part of [
			/ten cells/u,
			/<<</u,
			/What you do now/u,
			/지금 할 일/u,
			/nothing, you can wait/u,
			/read-only/iu,
			/commit ids/u,
			/go on/u,
			/`lit now detail`/u,
		])
			expect(text).toMatch(part);
		for (const bar of text.match(/[█░]+/gu) ?? []) expect([...bar]).toHaveLength(10);
	});
});
