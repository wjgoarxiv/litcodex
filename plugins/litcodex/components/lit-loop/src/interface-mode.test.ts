import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough, Writable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { runPreToolUseLiveHookCli, runUserPromptSubmitHookCli } from "./hook-cli.js";
import { auditEditRefusal, interfaceMode, recordInterfaceMode } from "./interface-mode.js";
import { naturalCompanions } from "./skill-plan.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
const SESSION = "11111111-2222-4333-8444-555555555555";

describe("X16: interface requests get a mode from their wording", () => {
	it("audit, an audit with a fix, polish, polish with a new layout, harden and its negation", () => {
		expect(interfaceMode("lit audit the settings page")).toBe("audit");
		expect(interfaceMode("lit audit and fix the settings page")).toBe("polish");
		expect(interfaceMode("lit polish the header")).toBe("polish");
		expect(interfaceMode("lit polish the header with a new layout")).toBe("build");
		expect(interfaceMode("lit harden the signup form")).toBe("harden");
		expect(interfaceMode("lit don't harden it, just style the signup form")).not.toBe("harden");
		expect(interfaceMode("lit build a landing page")).toBe("build");
		expect(interfaceMode("lit 설정 화면 점검해줘")).toBe("audit");
	});

	it("4. mode words say nothing about the object: no interface noun, no mode and no interface skill", () => {
		expect(interfaceMode("lit 이 문단 다듬어줘")).toBeNull();
		expect(interfaceMode("lit 서버 상태 점검해줘")).toBeNull();
		expect(naturalCompanions("lit 이 문단 다듬어줘")).not.toContain("frontend-ui-ux");
		expect(naturalCompanions("lit audit the settings page")).toContain("frontend-ui-ux");
	});

	it("1. must never: an audit turn's file edits are refused; reads and other turns are not", () => {
		const cwd = mkdtempSync(join(tmpdir(), "lc-ui-mode-"));
		roots.push(cwd);
		recordInterfaceMode(cwd, SESSION, "lit audit the settings page");
		expect(auditEditRefusal(cwd, SESSION, "apply_patch")).toMatch(/audit/u);
		expect(auditEditRefusal(cwd, SESSION, "Write")).not.toBeNull();
		expect(auditEditRefusal(cwd, SESSION, "Bash")).toBeNull();
		recordInterfaceMode(cwd, SESSION, "lit audit and fix the settings page");
		expect(auditEditRefusal(cwd, SESSION, "apply_patch")).toBeNull();
		recordInterfaceMode(cwd, SESSION, "lit audit the settings page");
		recordInterfaceMode(cwd, SESSION, "thanks, now go ahead");
		expect(auditEditRefusal(cwd, SESSION, "apply_patch")).toBeNull();
	});
});

describe("X16 hook wiring", () => {
	async function drive(
		run: (stdin: PassThrough, out: Writable) => Promise<number>,
		payload: unknown,
	): Promise<string> {
		const stdin = new PassThrough();
		let text = "";
		const out = new Writable({
			write(chunk, _enc, cb) {
				text += String(chunk);
				cb();
			},
		});
		const done = run(stdin, out);
		stdin.end(JSON.stringify(payload));
		await done;
		return text;
	}

	it("a lit audit prompt makes the PreToolUse hook deny an apply_patch in that session", async () => {
		const cwd = mkdtempSync(join(tmpdir(), "lc-ui-hook-"));
		roots.push(cwd);
		const sink = new Writable({ write: (_c, _e, cb) => cb() });
		const env = { CODEX_HOME: join(cwd, "codex-home") };
		await drive((stdin, out) => runUserPromptSubmitHookCli(stdin, out, sink, cwd, { env }), {
			hook_event_name: "UserPromptSubmit",
			session_id: SESSION,
			turn_id: "t1",
			cwd,
			transcript_path: null,
			prompt: "lit audit the settings page",
		});
		const denied = await drive((stdin, out) => runPreToolUseLiveHookCli(stdin, out, sink, { env }), {
			hook_event_name: "PreToolUse",
			session_id: SESSION,
			cwd,
			tool_name: "apply_patch",
			tool_input: { command: "*** Begin Patch\n*** Update File: index.html\n*** End Patch" },
		});
		expect(JSON.parse(denied)).toMatchObject({ hookSpecificOutput: { permissionDecision: "deny" } });
	});
});
