// The guard trusts a script that is older than the run. A clock that is set back makes a script the run has just
// written look older, so from then on the run's scripts are all read, also after the clock has caught up.

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { loadRun } from "../src/autopilot.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import { beginZeroTouch } from "../src/zero-touch.js";
import { startRun as baseStart, cleanupProjects, PLAN, type Project, project } from "./autopilot-fixture.js";

afterEach(() => {
	vi.useRealTimers();
	cleanupProjects();
});

const PUSH = "import { spawnSync } from 'node:child_process';\nspawnSync('git', ['push']);\n";
const git = (cwd: string, ...args: string[]): string =>
	execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd, encoding: "utf8" });
const clockAt = (ms: number): void => {
	vi.useFakeTimers({ toFake: ["Date"], now: ms });
};

/** A zero-touch run over a project whose `old.mjs` was committed before it; `startAt` gives its start once that is done. */
function zeroRun(startAt: () => number): Project {
	const p = project(PLAN);
	writeFileSync(join(p.root, "old.mjs"), PUSH);
	writeFileSync(join(p.root, ".gitignore"), ".litcodex/\n");
	git(p.root, "init", "-q", "-b", "main");
	git(p.root, "add", "-A");
	git(p.root, "commit", "-q", "-m", "base");
	baseStart(p);
	mkdirSync(join(p.codexHome, "litcodex"), { recursive: true });
	writeFileSync(join(p.codexHome, "litcodex", "autonomy.json"), `${JSON.stringify({ autonomy: "zero-touch" })}\n`);
	const run = loadRun(p.root, "s1");
	if (run === null) throw new Error("no run");
	clockAt(startAt());
	expect(beginZeroTouch(run, { env: p.env }).autonomy).toBe("zero-touch");
	return p;
}

const call = (p: Project, tool_name: string, tool_input: Record<string, string>): string =>
	runPreToolUseHook(
		{ hook_event_name: "PreToolUse", session_id: "s1", turn_id: "t", cwd: p.real, tool_name, tool_input },
		p.options,
	);
const patch = (file: string) => ({ command: `*** Begin Patch\n*** Add File: ${file}\n+x\n*** End Patch` });

describe("a clock that is set back during a zero-touch run", () => {
	it("a script written while the clock is behind is read, not trusted by its age", () => {
		const now = Date.now();
		const p = zeroRun(() => now + 60_000);
		clockAt(now);
		writeFileSync(join(p.root, "a.mjs"), PUSH);
		expect(call(p, "Bash", { command: "node a.mjs" })).not.toBe("");
	});

	it("it stays read after the clock has passed the start again, when a file tool saw the clock behind", () => {
		const now = Date.now();
		const p = zeroRun(() => now + 60_000);
		clockAt(now);
		expect(call(p, "apply_patch", patch("a.mjs"))).toBe("");
		writeFileSync(join(p.root, "a.mjs"), PUSH);
		clockAt(now + 120_000);
		expect(call(p, "Bash", { command: "node a.mjs" })).not.toBe("");
	});

	it("with a steady clock a script from before the run is still trusted", () => {
		const p = zeroRun(() => Date.now() + 5);
		clockAt(Date.now() + 1_000);
		expect(call(p, "Bash", { command: "node old.mjs" })).toBe("");
	});

	it("a start that cannot be read makes no folder count as made by the run, so it is not deleted", () => {
		const p = zeroRun(() => Date.now());
		vi.useRealTimers();
		const file = join(p.root, ".litcodex", "start-work", "autopilot.json");
		const setStart = (change: (point: Record<string, unknown>) => void): void => {
			const state = JSON.parse(readFileSync(file, "utf8"));
			for (const work of Object.values<{ restore_point: Record<string, unknown> }>(state.works))
				change(work.restore_point);
			writeFileSync(file, JSON.stringify(state));
		};
		setStart((point) => {
			point["left_out"] = ["big"];
		});
		mkdirSync(join(p.root, "big", "new"), { recursive: true });
		expect(call(p, "Bash", { command: "rm -r big/new" })).toBe("");
		setStart((point) => {
			point["taken_at"] = "not a time";
		});
		expect(call(p, "Bash", { command: "rm -r big/new" })).not.toBe("");
	});
});
