// R08: the prompt hook asks the lit-loop goal question only for work that changes something. A read-only request
// (explain, review, research, plan) gets no goal question and no goal line; `lit fix the bug` still gets one.

import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { GOAL_DIR } from "./goal-pipeline.js";
import { runUserPromptSubmitHookCli } from "./hook-cli.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function project(): string {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-goal-readonly-")));
	roots.push(root);
	mkdirSync(join(root, ".git"));
	mkdirSync(join(root, ".home"), { recursive: true });
	writeFileSync(join(root, "package.json"), JSON.stringify({ scripts: { test: "node --test" } }));
	return root;
}

async function fire(root: string, prompt: string): Promise<string> {
	const stdin = new PassThrough();
	const stdout = new PassThrough();
	let out = "";
	stdout.on("data", (chunk) => {
		out += chunk.toString();
	});
	stdin.end(
		JSON.stringify({ hook_event_name: "UserPromptSubmit", session_id: "s1", turn_id: "t1", cwd: root, prompt }),
	);
	await runUserPromptSubmitHookCli(stdin, stdout, new PassThrough(), root, {
		env: { HOME: join(root, ".home"), CODEX_HOME: join(root, ".home") },
		now: Date.parse("2026-12-16T10:00:00Z"),
	});
	return out;
}

/** The lit-loop goal question, or the goal line the hook adds when it cannot ask it yet. */
const asksGoal = (out: string): boolean =>
	/Set goal for this lit-loop|Goal: after the project's own check fails/u.test(out);

describe("R08: no goal question for a read-only request", () => {
	it("`lit fix the bug` still gets the goal question", async () => {
		const root = project();
		expect(asksGoal(await fire(root, "lit fix the retry bug in parser.ts"))).toBe(true);
		expect(asksGoal(await fire(project(), "lit 이 버그가 왜 생기는지 찾아서 고쳐줘"))).toBe(true);
	});

	it.each([
		"lit explain how the retry loop works",
		"lit review the parser module",
		"lit research caching strategies for the API",
		"lit plan the migration to the new store",
		"lit why does the retry loop stop early?",
		"lit 재시도 루프가 어떻게 동작하는지 설명해줘",
	])("%s gets no goal question", async (prompt) => {
		const root = project();
		const out = await fire(root, prompt);
		expect(asksGoal(out), out).toBe(false);
		expect(existsSync(join(root, GOAL_DIR, "consent.json"))).toBe(false);
	});
});
