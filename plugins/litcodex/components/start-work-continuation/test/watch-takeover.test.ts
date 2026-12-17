// S15: another session may watch a run, not change it. While the owner was active in the last 2 hours, a write or
// run step from a second session is refused with the owner's last activity and the 2-hour rule; reads still run.
// Once the owner sat idle for 2 hours the run limits nobody else, and a typed start-work in the second session takes
// the run over (recorded in the ledger). A takeover of a live run is refused with one sentence.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { runUserPromptSubmitHook } from "../src/codex-hook.js";
import { readLifecycleState, type StoreOptions } from "../src/lifecycle-store.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import { cleanupProjects, type Project, project, promptInput, startRun } from "./autopilot-fixture.js";

afterEach(cleanupProjects);

const MINUTE = 60 * 1000;
const later = (p: Project, minutes: number): StoreOptions => ({
	...p.options,
	now: () => new Date(Date.now() + minutes * MINUTE).toISOString(),
	nowMs: () => Date.now() + minutes * MINUTE,
});

const bash = (p: Project, command: string, session: string, options: StoreOptions = p.options): string =>
	runPreToolUseHook(
		{
			hook_event_name: "PreToolUse",
			session_id: session,
			turn_id: "t",
			cwd: p.real,
			tool_name: "Bash",
			tool_input: { command },
		},
		options,
	);

const DENY = '"permissionDecision":"deny"';

function owned(): Project {
	const p = project();
	startRun(p, "s1");
	writeFileSync(join(p.real, "notes.txt"), "x\n", "utf8");
	return p;
}

const systemMessage = (out: string): string => (JSON.parse(out) as { systemMessage?: string }).systemMessage ?? "";

describe("S15: watch, not change", () => {
	it("a second session's write is refused, naming the owner's last activity and the 2-hour rule", () => {
		const p = owned();
		const out = bash(p, "touch made.txt", "s2", later(p, 30));
		expect(out).toContain(DENY);
		expect(out).toContain("belongs to another Codex session");
		expect(out).toContain("last activity 30 min ago");
		expect(out).toContain("2 hours");
	});

	it("a second session's read still runs", () => {
		const p = owned();
		expect(bash(p, "cat notes.txt", "s2")).toBe("");
		expect(bash(p, "ls", "s2")).toBe("");
	});

	it("a takeover of a run active 30 minutes ago is refused in one sentence; the owner stays", () => {
		const p = owned();
		const out = runUserPromptSubmitHook(promptInput(p.root, "start-work", "s2", "u1"), later(p, 30));
		expect(systemMessage(out)).toMatch(/^LIT start-work did not take over [^.]*2 hours[^.]*\.$/u);
		expect(readLifecycleState(p.root)?.works["w1"]?.session_ids).toEqual(["codex:s1"]);
	});

	it("after 2 hours idle the run limits nobody, and a typed start-work takes it over", () => {
		const p = owned();
		const options = later(p, 125);
		expect(bash(p, "touch made.txt", "s2", options)).not.toContain("belongs to another Codex session");
		const out = runUserPromptSubmitHook(promptInput(p.root, "start-work", "s2", "u1"), options);
		expect(systemMessage(out)).toContain("took over");
		expect(readLifecycleState(p.root)?.works["w1"]?.session_ids).toEqual(["codex:s2"]);
		expect(readFileSync(join(p.root, ".litcodex", "lit-loop", "ledger.jsonl"), "utf8")).toContain(
			"start_work_taken_over",
		);
		// The old owner no longer owns it.
		expect(readLifecycleState(p.root)?.works["w1"]?.session_ids).not.toContain("codex:s1");
	});
});
