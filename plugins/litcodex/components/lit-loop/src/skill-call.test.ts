// A skill called by its `$litcodex:` name, the way the Codex picker inserts it. Codex loads that skill itself, so the
// hook adds the picture and the card and gives the model nothing: its instructions would arrive twice.

import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { readCardStatus } from "./card-status.js";
import { type HookDecision, runUserPromptSubmitHook } from "./codex-hook.js";
import { runPostToolUseLiveHookCli, runStopPlanPersistenceHookCli, runUserPromptSubmitHookCli } from "./hook-cli.js";
import { readHud, renderHud } from "./hud.js";
import { loopCommand } from "./loop-cli.js";
import { readActiveRoute } from "./reentry.js";
import { routeWhy } from "./route-why.js";
import { FOOTER_STATE_KEY, readFooter } from "./sunset-footer.js";

const SESSION = "call-session";
const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const decide = (prompt: string): HookDecision =>
	runUserPromptSubmitHook({ hook_event_name: "UserPromptSubmit", prompt });

/** `<kind> <mode>`, or `noop`. */
function route(prompt: string): string {
	const decision = decide(prompt);
	return decision.kind === "noop" ? "noop" : `${decision.kind} ${decision.mode}`;
}

interface Chat {
	readonly cwd: string;
	readonly env: NodeJS.ProcessEnv;
}

function chat(): Chat {
	const base = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-skill-call-")));
	roots.push(base);
	const cwd = join(base, "work");
	mkdirSync(cwd);
	const home = join(base, "home");
	return { cwd, env: { HOME: home, CODEX_HOME: join(home, ".codex"), TERN_PANE: "7", LANG: "en_US.UTF-8" } };
}

/** A hook's streams, and what it has written so far. */
function pipes() {
	const stdin = new PassThrough();
	const stdout = new PassThrough();
	let out = "";
	stdout.on("data", (chunk) => {
		out += chunk.toString();
	});
	return { stdin, stdout, text: () => out };
}

async function submit({ cwd, env }: Chat, prompt: string, turn = "t1"): Promise<Record<string, unknown>> {
	const { stdin, stdout, text } = pipes();
	stdin.end(
		JSON.stringify({
			hook_event_name: "UserPromptSubmit",
			session_id: SESSION,
			turn_id: turn,
			transcript_path: null,
			cwd,
			prompt,
		}),
	);
	await runUserPromptSubmitHookCli(stdin, stdout, new PassThrough(), cwd, { env });
	return text() === "" ? {} : (JSON.parse(text()) as Record<string, unknown>);
}

/** The skill each surface names: the saved state, the second window, the terminal footer and the Tern pane. */
function surfaces({ cwd, env }: Chat): Record<string, unknown> {
	const now = Date.now();
	const mode = readCardStatus(SESSION, env, now, { rollout: false }).mode;
	const shows = (text: string): string | null => (mode !== null && text.includes(mode) ? mode : null);
	const thread = { id: SESSION, agent: { state: "working" }, workspace: { cwd } };
	// The footer joins the letters of a name so that it never breaks across rows.
	const footer = JSON.stringify(readFooter({ _meta: { [FOOTER_STATE_KEY]: { thread } } }, env, now))
		.replaceAll("\u2060", "")
		.replaceAll("\u2011", "-");
	const pane = JSON.parse(readFileSync(join(env["CODEX_HOME"] ?? "", "litcodex/tern/7.json"), "utf8")) as {
		lit: { name: string } | null;
	};
	return {
		state: mode,
		window: shows(renderHud(readHud(env, SESSION, now), { width: 100, color: false, now })),
		footer: shows(footer),
		tern: pane.lit?.name ?? null,
	};
}

const showing = (name: string | null) => ({ state: name, window: name, footer: name, tern: name });

describe("a leading $litcodex: call shows the skill and adds no context", () => {
	it.each([
		["$litcodex:lit-loop", "lit-loop"],
		["$litcodex:lit-plan build a plan", "lit-plan"],
		["  $litcodex:lit-team fix it", "lit-team"],
		["$litcodex:lit-team으로 고쳐줘", "lit-team"],
		["$litcodex:debugging\nthe login test hangs", "debugging"],
		["$litcodex:lit-handoff", "lit-handoff"],
		// A route word or the product's name later in the text belongs to the request.
		["$litcodex:lit-plan plan the fix, review-work comes after", "lit-plan"],
		["$litcodex:debugging litcodex fails at start", "debugging"],
	])("%j", (prompt, skill) => {
		const decision = decide(prompt);
		expect(decision).toMatchObject({ kind: "show", mode: skill });
		const output = JSON.parse(decision.kind === "noop" ? "{}" : decision.stdout) as Record<string, unknown>;
		expect(Object.keys(output)).toEqual(["systemMessage"]);
		expect(output["systemMessage"]).toContain(`🔥 LIT IGNITED · ${skill} 🔥`);
	});
});

describe("a typed `lit` beside a call keeps the named skill", () => {
	it.each([
		["$litcodex:lit-team fix it lit", "show lit-team"],
		["$litcodex:lit-team fix it\n\nlit", "show lit-team"],
		["고치자. $litcodex:lit-team 이용해서 해줘 lit", "show lit-team"],
		["lit $litcodex:lit-team fix it", "show lit-team"],
		["$litcodex:lit-plan build a plan\n\nlit", "inject lit-plan"],
		["조사하자 $litcodex:litresearch 하고 lit", "inject litresearch"],
		["lit $litcodex:litresearch READMEs", "inject litresearch"],
		// A link on the name is a call, not a name in brackets.
		["[$litcodex:lit-plan](/x/SKILL.md) build a plan lit", "inject lit-plan"],
		["[$litcodex:lit-team](/x/skills/lit-team/SKILL.md) fix it lit", "show lit-team"],
		["lit [$litcodex:lit-team](/x/SKILL.md) fix it", "show lit-team"],
		// The skill with a route of its own keeps winning, as before.
		["$litcodex:lit-plan plan it with $litcodex:debugging lit", "inject lit-plan"],
		// A workflow phrase and a `lit` task of its own stay what they say.
		["$litcodex:lit-team split it. lit plan", "inject lit-plan"],
		["lit fix the bug, later maybe $litcodex:lit-team", "inject lit-loop"],
	])("%j is %s", (prompt, expected) => {
		expect(route(prompt)).toBe(expected);
	});
});

describe("a name that calls nothing", () => {
	it.each([
		"고치자. $litcodex:lit-team 이용해서 해줘",
		"조사하자 $litcodex:litresearch 하고 정리해",
		'why does "$litcodex:lit-team" not work?',
		"“$litcodex:lit-team” 이 왜 안 돼",
		'"$litcodex:lit-team fix it"',
		"use ($litcodex:lit-team) for it",
		"use ($litcodex:teammode) for it",
		"why does `$litcodex:lit-team` not work?",
		"`$litcodex:lit-team fix it`",
		"`x` $litcodex:lit-team does what?",
		"```\n$litcodex:lit-team fix it\n```",
		"> $litcodex:lit-team fix it",
		"$something-else:lit-team fix it",
		"$something-else fix it",
		"$litcodex:no-such-skill fix it",
		"context compacted, go on with $litcodex:lit-team lit",
	])("%j lights nothing", (prompt) => {
		expect(route(prompt)).toBe("noop");
	});

	it.each([
		"why does `$litcodex:lit-team` not work? lit",
		"why does `$litcodex:lit-plan` not work? lit",
		'why does "$litcodex:lit-plan" not work? lit',
		"why does '$litcodex:lit-team' not work? lit",
		"use ($litcodex:lit-team) for it lit",
		"use ($litcodex:lit-plan) for it lit",
		"use [$litcodex:lit-team] for it lit",
		"use [$litcodex:lit-plan] for it lit",
		"use (the skill $litcodex:lit-plan) for it lit",
		"use (see [$litcodex:lit-plan](/x/SKILL.md)) for it lit",
		"use ($litcodex:lit-team (the fan-out one)) for it lit",
		"use ($litcodex:start-work) for it lit",
		"use ($litcodex:teammode) for it lit",
		"($litcodex:lit-plan) fix it\n\nlit",
		"lit ($litcodex:lit-team) what does it do",
		"lit [$litcodex:lit-plan] what does it do",
		'lit "$litcodex:lit-team" what does it do',
		"lit `$litcodex:lit-team` what does it do",
	])("%j is an ordinary lit prompt", (prompt) => {
		expect(route(prompt)).toBe("inject lit-loop");
	});
});

describe("every surface reads the same saved skill", () => {
	it.each([
		["$litcodex:lit-team fix it", "lit-team"],
		["$litcodex:lit-team fix it lit", "lit-team"],
		["$litcodex:review-work", "review-work"],
		["$litcodex:debugging the login test", "debugging"],
	])("%j lights them", async (prompt, skill) => {
		const s = chat();
		const output = await submit(s, prompt);
		expect(output["systemMessage"]).toContain(`🔥 LIT IGNITED · ${skill} 🔥`);
		expect(output).not.toHaveProperty("hookSpecificOutput");
		expect(surfaces(s)).toEqual(showing(skill));
	});

	it.each(["why does `$litcodex:lit-team` not work?", "고치자. $litcodex:lit-team 이용해서 해줘"])(
		"%j lights none",
		async (prompt) => {
			const s = chat();
			expect(await submit(s, prompt)).not.toHaveProperty("systemMessage");
			expect(surfaces(s)).toEqual(showing(null));
		},
	);

	it("takes over the card of an earlier skill and leaves what the next `lit` sends as it was", async () => {
		const s = chat();
		await submit(s, "lit plan the export");
		await submit(s, "$litcodex:lit-team fix it", "t2");
		expect(surfaces(s)).toEqual(showing("lit-team"));
		expect(readActiveRoute(s.cwd, SESSION)).toBe("lit-plan");
	});
});

describe("a skill picked from a menu that writes a slash before its name", () => {
	it.each([
		"$litcodex:lit-plan a small page",
		"$litcodex:lit-team",
		"$litcodex:lit-team fix it\nand test it",
		"$litcodex:lit-team fix it lit",
		"$litcodex:lit-plan fix it lit",
		"$litcodex:browser-drive",
		"$litcodex:autoresearch the cache",
		"$litcodex:teammode fix it",
		"$litcodex:lit-adhd",
		"$litcodex:no-such-skill fix it",
	])("/%s does what it does without the slash", async (prompt) => {
		const [plain, picked] = [chat(), chat()];
		const output = JSON.stringify(await submit(plain, prompt));
		expect(JSON.stringify(await submit(picked, `/${prompt}`)).replaceAll(picked.cwd, plain.cwd)).toBe(output);
		expect(surfaces(picked)).toEqual(surfaces(plain));
	});

	it("lights the card and the picture", async () => {
		const s = chat();
		const output = await submit(s, "/$litcodex:lit-plan a small page");
		expect(output["systemMessage"]).toContain("🔥 LIT IGNITED · lit-plan 🔥");
		expect(output).not.toHaveProperty("hookSpecificOutput");
		expect(surfaces(s)).toEqual(showing("lit-plan"));
	});

	it.each([
		"/$litcodex:start-work plan",
		"/$litcodex:start-work",
		"/$litcodex:start-work plan --resume boundary-1 --grant grant-1",
		"/$LITCODEX:lit-team fix it",
		" /$litcodex:lit-team fix it",
		"//$litcodex:lit-team fix it",
		"path/$litcodex:lit-team fix it",
		"/$litcodex:lit-team/SKILL.md says what",
		"/$something-else:lit-team fix it",
		"look at this /$litcodex:lit-team please",
		"`/$litcodex:lit-team fix it`",
		'"/$litcodex:lit-team fix it"',
	])("%j still lights nothing", async (prompt) => {
		const s = chat();
		expect(await submit(s, prompt)).not.toHaveProperty("systemMessage");
		expect(surfaces(s)).toEqual(showing(null));
	});
});

/** The Stop hook's answer to a turn that ends with finished work. */
async function endTurn({ cwd, env }: Chat, turn = "t1"): Promise<{ decision?: string; systemMessage?: string }> {
	const { stdin, stdout, text } = pipes();
	stdin.end(
		JSON.stringify({
			hook_event_name: "Stop",
			session_id: SESSION,
			turn_id: turn,
			transcript_path: null,
			cwd,
			stop_hook_active: false,
			last_assistant_message: "Done.",
		}),
	);
	await runStopPlanPersistenceHookCli(stdin, stdout, new PassThrough(), cwd, { env });
	return text() === "" ? {} : JSON.parse(text());
}

/** One file edit as Codex reports it; the hook's text for the model. */
async function edit({ cwd, env }: Chat, file: string): Promise<string> {
	const { stdin, stdout, text } = pipes();
	stdin.end(
		JSON.stringify({
			session_id: SESSION,
			cwd,
			tool_name: "apply_patch",
			tool_input: { command: `*** Begin Patch\n*** Update File: ${file}\n@@\n-a\n+b\n*** End Patch` },
			tool_response: "Success. Updated files.",
		}),
	);
	await runPostToolUseLiveHookCli(stdin, stdout, new PassThrough(), { env });
	return text();
}

/** A chat whose lit-loop goal still has open criteria. */
async function chatWithOpenGoal(): Promise<Chat> {
	const s = chat();
	for (const argv of [["create", "--brief", "- Ship the report"], ["run"]]) {
		const { stdin, stdout } = pipes();
		const code = await loopCommand([...argv, "--session", SESSION], {
			stdin,
			stdout,
			stderr: new PassThrough(),
			cwd: s.cwd,
		});
		expect(code).toBe(0);
	}
	return s;
}

describe("the checks at the end of a turn pass a call by name over", () => {
	it("does not hold the turn for an open goal, and the card still names the skill", async () => {
		const s = await chatWithOpenGoal();
		await submit(s, "$litcodex:lit-loop fix it");
		const end = await endTurn(s);
		expect(end.decision).toBeUndefined();
		expect(end.systemMessage).toContain("lit-loop");
		expect(surfaces(s)).toEqual(showing("lit-loop"));
	});

	it.each(["lit fix it", "$litcodex:lit-loop fix it lit"])(
		"still holds it after a typed `lit`: %j",
		async (prompt) => {
			const s = await chatWithOpenGoal();
			await submit(s, prompt);
			expect((await endTurn(s)).decision).toBe("block");
		},
	);

	it.each([
		["$litcodex:frontend-ui-ux fix the page", undefined],
		["$litcodex:frontend-ui-ux fix the page lit", "block"],
	])("an edited page after %j: %s", async (prompt, decision) => {
		const s = chat();
		await submit(s, prompt);
		await edit(s, "index.html");
		expect((await endTurn(s)).decision).toBe(decision);
		expect(surfaces(s)).toEqual(showing("frontend-ui-ux"));
	});

	it("asks for no check after an edit, in that turn or for the next `lit`", async () => {
		const s = chat();
		writeFileSync(join(s.cwd, "package.json"), JSON.stringify({ scripts: { test: "vitest run" } }));
		await submit(s, "$litcodex:lit-team fix it");
		expect(await edit(s, "src/a.ts")).toBe("");
		await submit(s, "lit explain the change", "t2");
		expect((await endTurn(s, "t2")).systemMessage).not.toContain("Receipt gate");
	});

	it("keeps them on the `lit` work the call came after, through a second call too", async () => {
		const s = await chatWithOpenGoal();
		await submit(s, "lit fix it");
		await submit(s, "$litcodex:lit-team split it", "t2");
		await submit(s, "$litcodex:debugging the split", "t3");
		// The card remembers what it showed in the same record.
		expect((await endTurn(s, "t3")).decision).toBe("block");
		expect((await endTurn(s, "t3")).decision).toBe("block");
		expect(surfaces(s)).toEqual(showing("debugging"));
		// The card counts what the checks do, whatever skill it names.
		expect(readCardStatus(SESSION, s.env, Date.now(), { rollout: false }).autoloop?.blocks).toBe(2);
	});
});

describe("why", () => {
	it.each(["$litcodex:lit-team fix it", "$litcodex:lit-team fix it lit", "/$litcodex:lit-team fix it"])(
		"names the skill %j calls and who loads it",
		(prompt) => {
			const text = routeWhy(prompt);
			expect(text).toContain("Route: lit-team (Codex loads the skill; LitCodex shows the picture and the card)");
			expect(text).toContain("Rule: the skill called by name, `$litcodex:lit-team`");
		},
	);

	it("names no route for start-work after a slash, because that is no typed start", () => {
		expect(routeWhy("/$litcodex:start-work plan")).toContain("Route: none (a plain Codex turn)");
	});
});
