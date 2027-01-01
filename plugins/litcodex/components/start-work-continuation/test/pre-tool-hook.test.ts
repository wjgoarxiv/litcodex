// The start-work PreToolUse guard: while this session owns a run, a direct tool call on a secret or a Codex
// setting is denied, and a session whose run was cancelled elsewhere is told to stop. Everything else is silent.

import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { execPath } from "node:process";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { readAutopilot } from "../src/autopilot-store.js";
import { runUserPromptSubmitHook } from "../src/codex-hook.js";
import { runPreToolUseFallback, runPreToolUseHook } from "../src/pre-tool-hook.js";
import { cleanupProjects, outside, type Project, project, promptInput, startRun } from "./autopilot-fixture.js";

afterEach(cleanupProjects);

const CLI_PATH = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
/** A path as a POSIX shell word: the guard reads a Windows path's backslashes as escapes, as `sh` does. */
const posix = (path: string): string => path.replaceAll("\\", "/");

const call = (cwd: string, tool: string, toolInput: unknown, session = "s1") => ({
	hook_event_name: "PreToolUse",
	session_id: session,
	turn_id: "t1",
	cwd,
	tool_name: tool,
	tool_input: toolInput,
	tool_use_id: "u1",
	transcript_path: null,
	model: "m",
	permission_mode: "default",
});

const guard = (p: Project, tool: string, toolInput: unknown, session = "s1") =>
	runPreToolUseHook(call(p.root, tool, toolInput, session), p.options);

function denial(out: string): string {
	expect(out.endsWith("\n")).toBe(true);
	const parsed = JSON.parse(out) as { systemMessage?: string; hookSpecificOutput: Record<string, string> };
	// A parked call also pings the user with one line; a refusal has no ping.
	if (parsed.systemMessage === undefined) expect(Object.keys(parsed)).toEqual(["hookSpecificOutput"]);
	else {
		expect(Object.keys(parsed)).toEqual(["systemMessage", "hookSpecificOutput"]);
		expect(parsed.systemMessage).toMatch(/^LIT parked \((?:tier B|tier X|held)\): /u);
	}
	expect(Object.keys(parsed.hookSpecificOutput).sort()).toEqual([
		"additionalContext",
		"hookEventName",
		"permissionDecision",
		"permissionDecisionReason",
	]);
	expect(parsed.hookSpecificOutput["hookEventName"]).toBe("PreToolUse");
	expect(parsed.hookSpecificOutput["permissionDecision"]).toBe("deny");
	expect(parsed.hookSpecificOutput["additionalContext"]).toBe(parsed.hookSpecificOutput["permissionDecisionReason"]);
	return parsed.hookSpecificOutput["permissionDecisionReason"] ?? "";
}

const patch = (header: string) => `*** Begin Patch\n*** ${header}\n+x\n*** End Patch\n`;

describe("start-work PreToolUse guard", () => {
	it("29. Bash words naming a secret are denied; a $HOME expansion is held, never expanded or replayed", () => {
		const p = project();
		startRun(p);
		mkdirSync(join(p.root, "x"), { recursive: true });
		for (const command of ["cat ~/.ssh/config", "cat .env", "cd x && cat .env"]) {
			const reason = denial(guard(p, "Bash", { command }));
			expect(reason).toContain("LitCodex start-work refused this call");
			expect(reason).toContain("`lit approve` included");
		}
		const held = denial(guard(p, "Bash", { command: 'cat "$HOME"/.ssh/config' }));
		expect(held).toContain("parked this call (held");
	});

	it("30. apply_patch headers, edit-tool path fields and bare key names are checked", () => {
		const p = project();
		startRun(p);
		denial(guard(p, "apply_patch", { input: patch("Update File: .git/config") }));
		denial(guard(p, "apply_patch", patch("Add File: .env")));
		// Codex also takes a header with space before it.
		denial(
			guard(p, "apply_patch", { input: patch("Add File: ok.ts").replace("+x", "+x\n  *** Add File: .env\n+x") }),
		);
		expect(guard(p, "apply_patch", { input: patch("Update File: src/a.ts") })).toBe("");
		denial(guard(p, "Write", { file_path: ".env" }));
		denial(guard(p, "edit", { path: ".env" }));
		denial(guard(p, "mcp__filesystem__write_file", { path: join(p.real, ".env") }));
		denial(guard(p, "Bash", { command: "cat server.pem" }));
		denial(guard(p, "Bash", { cmd: "cat id_ed25519" }));
		expect(guard(p, "Write", { file_path: "src/a.ts" })).toBe("");
		expect(guard(p, "Bash", { command: "cat README.md" })).toBe("");
	});

	it("31. no state, another session and a finished run are silent", () => {
		const none = project();
		expect(guard(none, "Bash", { command: "cat .env" })).toBe("");
		const p = project();
		startRun(p);
		expect(guard(p, "Bash", { command: "cat .env" }, "s2")).toBe("");
		runUserPromptSubmitHook(promptInput(p.root, "lit cancel"), p.options);
		expect(guard(p, "Bash", { command: "cat .env" })).toBe("");
	});

	it("32. a session holding a cancel notice is told to stop on any call", () => {
		const p = project();
		startRun(p);
		runUserPromptSubmitHook(promptInput(p.root, "lit cancel", "s2"), p.options);
		const reason = denial(guard(p, "Bash", { command: "ls" }));
		expect(reason).toContain("was ended by `lit cancel` from another Codex session");
	});

	it("32b. a shell call is checked in its own folder: tool_input.workdir, then tool_input.cwd, against the hook cwd", () => {
		const p = project(
			"Run charter: commit on feat/qa in .\n\n## Todos\n- [ ] 1. First\n\n## Final verification wave\n- [ ] F1. Verify\n",
		);
		const repo = (dir: string): void => {
			mkdirSync(join(dir, ".git", "refs", "heads"), { recursive: true });
			writeFileSync(join(dir, ".git", "HEAD"), "ref: refs/heads/feat/qa\n");
		};
		repo(p.real);
		const other = outside(p, "other-repo");
		repo(other);
		mkdirSync(join(p.real, "sub"), { recursive: true });
		startRun(p);
		runUserPromptSubmitHook(promptInput(p.root, "start-work", "s1", "go"), p.options);
		const commit = 'git commit -m "x"';
		// The charter names this project, so a commit in it runs; the same commit in another repository does not.
		expect(guard(p, "Bash", { command: commit })).toBe("");
		expect(guard(p, "Bash", { command: commit, workdir: "sub" })).toBe("");
		expect(denial(guard(p, "Bash", { command: commit, workdir: other }))).toContain("parked");
		expect(denial(guard(p, "Bash", { command: commit, cwd: other }))).toContain("parked");
		expect(denial(guard(p, "Bash", { command: commit, workdir: "../other-repo" }))).toContain("parked");
		// A relative path word resolves from the tool's folder.
		expect(denial(guard(p, "Bash", { command: "cat ./.env", workdir: other }))).toContain(join(other, ".env"));
	});

	it("32bb. the plugin's own analyze-plan and project publish-plan pass; other writing routes and a copy elsewhere park", () => {
		const p = project();
		startRun(p);
		const plan = ".litcodex/plans/plan.md";
		const cli = posix(CLI_PATH);
		expect(guard(p, "Bash", { command: `cat ${plan} | node ${cli} analyze-plan` })).toBe("");
		expect(guard(p, "Bash", { command: `node ${cli} analyze-plan < ${plan}` })).toBe("");
		// 9.184: publish-plan into this project runs; into another folder it still parks.
		expect(guard(p, "Bash", { command: `node ${cli} publish-plan --cwd . --slug x < ${plan}` })).toBe("");
		for (const route of ["init", "transition complete", "transition cancel", "publish-plan --cwd .. --slug x"]) {
			expect(denial(guard(p, "Bash", { command: `node ${cli} ${route}` })), route).toContain("parked");
		}
		expect(denial(guard(p, "Bash", { command: `node ${cli} analyze-plan --out x.json` }))).toContain("parked");
		const copy = outside(p, "plugin-copy");
		writeFileSync(join(copy, "cli.js"), "process.exit(0);\n", "utf8");
		expect(
			denial(guard(p, "Bash", { command: `cat ${plan} | node ${posix(join(copy, "cli.js"))} analyze-plan` })),
		).toContain("parked");
	});

	it("32bd. the plugin's own lit-loop `stage` marker runs during a run, because the review skill asks for it", () => {
		const p = project();
		startRun(p);
		const loopCli = posix(join(dirname(CLI_PATH), "..", "..", "lit-loop", "dist", "cli.js"));
		expect(guard(p, "Bash", { command: `node ${loopCli} stage --family main --stage review` })).toBe("");
		expect(
			guard(p, "Bash", { command: `node ${loopCli} stage --family main --stage review --verdict goal=pass` }),
		).toBe("");
		for (const route of ["loop create --brief x", "goal propose --loop", "rewind"]) {
			expect(denial(guard(p, "Bash", { command: `node ${loopCli} ${route}` })), route).toContain("parked");
		}
		const copy = outside(p, "loop-copy");
		writeFileSync(join(copy, "cli.js"), "process.exit(0);\n", "utf8");
		expect(
			denial(
				guard(p, "Bash", { command: `node ${posix(join(copy, "cli.js"))} stage --family main --stage review` }),
			),
		).toContain("parked");
	});

	it("32bc. a reader that takes its operands from a list file or stdin is parked, because the guard cannot check the names", () => {
		const p = project();
		startRun(p);
		writeFileSync(join(p.real, "list"), "hello.txt\n");
		for (const command of [
			"file -f list",
			"file --files-from list",
			"file --files-from=list",
			"file --files list",
			"file --files-fr=list",
			"file --fi list",
			"file --f list",
			"file -bf list",
			"find -files0-from -",
			"find . -files0-from list",
		]) {
			expect(denial(guard(p, "Bash", { command })), command).toContain("parked");
		}
		// The plain forms of both stay allowed.
		expect(guard(p, "Bash", { command: "file hello.txt" })).toBe("");
		expect(guard(p, "Bash", { command: "find . -name list" })).toBe("");
	});

	it("32c. every deny reason opens with the same on-purpose line, then today's reason", () => {
		const FIRST = "Not a crash: the LitCodex start-work guard stopped this call on purpose.\n";
		const reasons: Record<string, string> = {};
		const p = project();
		startRun(p);
		reasons["parked"] = denial(guard(p, "Bash", { command: "git push origin main" }));
		reasons["already parked"] = denial(guard(p, "Bash", { command: "git push origin main" }));
		for (let index = 1; index < 16; index += 1) guard(p, "Bash", { command: `git push origin b${index}` });
		// The full list pings its own line, so its reason is read without the parked-ping shape check.
		const full = JSON.parse(guard(p, "Bash", { command: "git push origin b16" })) as {
			hookSpecificOutput: { permissionDecision: string; permissionDecisionReason: string };
		};
		expect(full.hookSpecificOutput.permissionDecision).toBe("deny");
		reasons["list full"] = full.hookSpecificOutput.permissionDecisionReason;
		reasons["too long"] = denial(guard(p, "Bash", { command: `git push origin ${"a".repeat(5000)}` }));
		reasons["protected"] = denial(guard(p, "Write", { file_path: ".env" }));
		reasons["protected shell word"] = denial(guard(p, "Bash", { command: "cat .env" }));
		runUserPromptSubmitHook(promptInput(p.root, "lit deny", "s1", "u-deny"), p.options);
		reasons["denied repeat"] = denial(guard(p, "Bash", { command: "git push origin main" }));
		writeFileSync(join(p.root, ".litcodex", "plans", "plan.md"), "no rows here\n");
		reasons["unreadable plan"] = denial(guard(p, "Bash", { command: "ls" }));

		const q = project();
		startRun(q);
		runUserPromptSubmitHook(promptInput(q.root, "lit cancel", "s2"), q.options);
		reasons["cancelled elsewhere"] = denial(guard(q, "Bash", { command: "ls" }));
		const r = project();
		startRun(r);
		writeFileSync(join(r.root, ".litcodex", "start-work", "state.json"), '{"codex:s1"');
		reasons["unreadable state"] = denial(guard(r, "Bash", { command: "ls" }));
		reasons["unchecked input"] = denial(runPreToolUseFallback("{not json"));

		for (const [path, reason] of Object.entries(reasons)) {
			expect(reason.startsWith(FIRST), path).toBe(true);
			expect(reason.slice(FIRST.length), path).toMatch(/^LitCodex start-work/u);
		}
		expect(reasons["denied repeat"]).toContain("answered `lit deny`");
		expect(reasons["list full"]).toContain("already wait for the user's OK");
	});

	it("32d. a lane's call that would park is refused with a hint and not stored", () => {
		const p = project();
		startRun(p);
		const lane = { ...call(p.root, "Bash", { command: "git push origin main" }), agent_id: "agent-lane-1" };
		const reason = denial(runPreToolUseHook(lane, p.options));
		expect(reason).toContain("refused this call");
		expect(reason).toContain("session that started the run");
		expect(reason).not.toContain("parked this call");
		expect(readAutopilot(p.root).works["w1"]?.steps ?? []).toEqual([]);
		// The owner's own call still parks.
		expect(denial(guard(p, "Bash", { command: "git push origin main" }))).toContain("parked this call");
	});

	it("33. the CLI denies input that is not JSON and stays silent with exit 0 on foreign input", () => {
		const p = project();
		startRun(p);
		const malformed = spawnSync(execPath, [CLI_PATH, "hook", "pre-tool-use"], {
			input: "{not json",
			encoding: "utf8",
			env: { ...process.env, ...p.env },
		});
		expect(malformed.status).toBe(0);
		expect(denial(malformed.stdout)).toContain("could not check this call");
		for (const input of [
			JSON.stringify({ ...call(p.root, "Bash", { command: "cat .env" }), cwd: undefined }),
			JSON.stringify({ ...call(p.root, "Bash", { command: "cat .env" }), hook_event_name: "PostToolUse" }),
		]) {
			const run = spawnSync(execPath, [CLI_PATH, "hook", "pre-tool-use"], {
				input,
				encoding: "utf8",
				env: { ...process.env, ...p.env },
			});
			expect([run.status, run.stdout, run.stderr]).toEqual([0, "", ""]);
		}
		const run = spawnSync(execPath, [CLI_PATH, "hook", "pre-tool-use"], {
			input: JSON.stringify(call(p.root, "Bash", { command: "cat .env" })),
			encoding: "utf8",
			env: { ...process.env, ...p.env },
		});
		expect(run.status).toBe(0);
		denial(run.stdout);
	});
});
