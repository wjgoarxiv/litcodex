// The whole prompts `lit prune` and `lit invite …` reach the UserPromptSubmit hook before any run state is touched.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough, Writable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { runUserPromptSubmitHookCli } from "./hook-cli.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function world() {
	const root = mkdtempSync(join(tmpdir(), "litcodex-prompt-routes-"));
	roots.push(root);
	const project = join(root, "project");
	const codexHome = join(root, ".codex");
	mkdirSync(join(project, ".git"), { recursive: true });
	mkdirSync(codexHome);
	writeFileSync(join(project, "AGENTS.md"), "# Guide\n\nBe brief.\n");
	return { project, codexHome, env: { CODEX_HOME: codexHome } };
}

async function prompt(w: ReturnType<typeof world>, text: string): Promise<string> {
	const stdin = new PassThrough();
	let out = "";
	const sink = new Writable({
		write(chunk, _enc, cb) {
			out += String(chunk);
			cb();
		},
	});
	const done = runUserPromptSubmitHookCli(stdin, sink, new Writable({ write: (_c, _e, cb) => cb() }), w.project, {
		env: w.env,
	});
	stdin.end(JSON.stringify({ hook_event_name: "UserPromptSubmit", prompt: text, cwd: w.project, session_id: "s1" }));
	await done;
	return out;
}

describe("C01 and C05 prompt routes", () => {
	it("`lit prune` hands the model the report with the instruction to edit nothing, and writes nothing", async () => {
		const w = world();
		const before = readdirSync(w.project);
		const out = JSON.parse(await prompt(w, "lit prune")) as {
			hookSpecificOutput: { additionalContext: string };
		};
		expect(out.hookSpecificOutput.additionalContext).toContain("<lit-prune>");
		expect(out.hookSpecificOutput.additionalContext).toContain("edit nothing");
		expect(readdirSync(w.project)).toEqual(before);
	});

	it("`lit invite @alice` records the inviter and answers without reaching the model", async () => {
		const w = world();
		const out = JSON.parse(await prompt(w, "lit invite @alice")) as { decision: string; reason: string };
		expect(out.decision).toBe("block");
		expect(out.reason).toContain("@alice");
		expect(JSON.parse(readFileSync(join(w.codexHome, "litcodex", "invite.json"), "utf8"))).toMatchObject({
			invitedBy: "alice",
		});
	});

	it("a sentence that only mentions the words keeps its ordinary route and records nothing", async () => {
		const w = world();
		const out = await prompt(w, 'my friend said "lit invite @carol" and lit prune');
		expect(out).not.toContain("<lit-prune>");
		expect(existsSync(join(w.codexHome, "litcodex", "invite.json"))).toBe(false);
	});
});
