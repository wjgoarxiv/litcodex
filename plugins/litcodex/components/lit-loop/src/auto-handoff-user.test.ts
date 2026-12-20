// src/auto-handoff-user.test.ts — the user-level default percent: precedence, safe file handling, readers that agree.

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { evaluateAutoHandoffStop } from "./auto-handoff.js";
import {
	applyAutoHandoffRoute,
	DEFAULT_AUTO_HANDOFF_PERCENT,
	loadAutoHandoffState,
	readUserAutoHandoff,
	removeUserAutoHandoff,
	userSettingsPath,
	writeUserAutoHandoff,
} from "./auto-handoff-settings.js";
import { handoffBadge } from "./turn-usage.js";

const roots: string[] = [];

afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function folder(): string {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-handoff-user-")));
	roots.push(root);
	return root;
}

/** A project folder and an environment whose Codex home is a second, empty folder. */
function setup(): { project: string; home: string; env: NodeJS.ProcessEnv } {
	const home = folder();
	return { project: folder(), home, env: { CODEX_HOME: home } };
}

function userFile(home: string, text: string): void {
	mkdirSync(join(home, "litcodex"), { recursive: true });
	writeFileSync(join(home, "litcodex", "auto-handoff.json"), text);
}

function projectFile(project: string, text: string): void {
	mkdirSync(join(project, ".litcodex", "auto-handoff"), { recursive: true });
	writeFileSync(join(project, ".litcodex", "auto-handoff", "settings.json"), text);
}

describe("the user default percent", () => {
	it("is read from <CODEX_HOME>/litcodex/auto-handoff.json and marked as the user's", () => {
		const { project, home, env } = setup();
		expect(writeUserAutoHandoff(env, { enabled: true, percent: 65 })).toBe(true);
		expect(userSettingsPath(env)).toBe(join(home, "litcodex", "auto-handoff.json"));
		expect(JSON.parse(readFileSync(userSettingsPath(env), "utf8"))).toEqual({
			version: 1,
			enabled: true,
			percent: 65,
		});
		expect(loadAutoHandoffState(project, env)).toEqual({ active: true, percent: 65, source: "user", warnings: [] });
	});

	it("an off default keeps every project off, and says so", () => {
		const { project, env } = setup();
		writeUserAutoHandoff(env, { enabled: false, percent: null });
		expect(loadAutoHandoffState(project, env)).toMatchObject({ active: false, source: "user", warnings: [] });
	});

	it("does nothing without the file: the product default stays", () => {
		const { project, env } = setup();
		expect(loadAutoHandoffState(project, env)).toEqual({
			active: true,
			percent: DEFAULT_AUTO_HANDOFF_PERCENT,
			source: "default",
			warnings: [],
		});
	});

	it("loses to a project setting typed with lit-handoff auto, even an explicit off", () => {
		const { project, env } = setup();
		writeUserAutoHandoff(env, { enabled: true, percent: 65 });
		applyAutoHandoffRoute(project, env, { action: "on", argument: "50" });
		expect(loadAutoHandoffState(project, env)).toMatchObject({ active: true, percent: 50, source: "command" });
		applyAutoHandoffRoute(project, env, { action: "off" });
		expect(loadAutoHandoffState(project, env)).toMatchObject({ active: false, source: "command" });
	});

	it("loses to the environment", () => {
		const { project, env } = setup();
		writeUserAutoHandoff(env, { enabled: true, percent: 65 });
		expect(loadAutoHandoffState(project, { ...env, LITCODEX_AUTO_HANDOFF_PERCENT: "40" })).toMatchObject({
			active: true,
			percent: 40,
			source: "environment",
		});
		expect(loadAutoHandoffState(project, { ...env, LITCODEX_AUTO_HANDOFF: "0" })).toMatchObject({ active: false });
		writeUserAutoHandoff(env, { enabled: false, percent: null });
		expect(loadAutoHandoffState(project, { ...env, LITCODEX_AUTO_HANDOFF: "1" })).toMatchObject({
			active: true,
			percent: DEFAULT_AUTO_HANDOFF_PERCENT,
			source: "environment",
		});
	});

	it("fills in the percent of a project file that is on without one", () => {
		const { project, env } = setup();
		writeUserAutoHandoff(env, { enabled: true, percent: 65 });
		projectFile(project, '{"version":1,"enabled":true,"percent":null}\n');
		expect(loadAutoHandoffState(project, env)).toMatchObject({ active: true, percent: 65, source: "user" });
	});

	it("is what `lit-handoff auto on` without a number reuses before the product default", () => {
		const { project, env } = setup();
		writeUserAutoHandoff(env, { enabled: true, percent: 65 });
		applyAutoHandoffRoute(project, env, { action: "off" });
		expect(applyAutoHandoffRoute(project, env, { action: "on", argument: null })).toContain("ON at 65%");
		expect(loadAutoHandoffState(project, env)).toMatchObject({ percent: 65, source: "command" });
	});

	it("status says where the value comes from and what it does without a compaction block", () => {
		const { project, env } = setup();
		writeUserAutoHandoff(env, { enabled: true, percent: 65 });
		const message = applyAutoHandoffRoute(project, env, { action: "status" });
		expect(message).toContain("ON at 65% (your default for every project)");
		expect(message).toContain("run /compact yourself");
		writeUserAutoHandoff(env, { enabled: false, percent: null });
		expect(applyAutoHandoffRoute(project, env, { action: "status" })).toContain(
			"OFF (your default for every project)",
		);
	});

	it("the HUD mark and the Stop hook follow it, and the Stop hook writes nothing below the percent", () => {
		const { project, env } = setup();
		writeUserAutoHandoff(env, { enabled: true, percent: 65 });
		expect(handoffBadge(project, env)).toBe("handoff@65%");
		expect(handoffBadge(project, {})).toBeNull();
		const transcript = join(project, "rollout.jsonl");
		const reading = (tokens: number): string => {
			const usage = { total_tokens: tokens, input_tokens: tokens, output_tokens: 0 };
			return `${JSON.stringify({ type: "event_msg", payload: { type: "token_count", info: { last_token_usage: usage, model_context_window: 100_000 } } })}\n`;
		};
		const stop = () =>
			evaluateAutoHandoffStop({
				repoRoot: project,
				sessionId: "s1",
				transcriptPath: transcript,
				stopHookActive: false,
				env,
			});
		writeFileSync(transcript, reading(60_000));
		expect(stop()).toEqual({ decision: "pass" });
		expect(existsSync(join(project, ".litcodex", "auto-handoff", "s1.json"))).toBe(false);
		writeFileSync(transcript, reading(66_000));
		const fired = stop();
		expect(fired.decision).toBe("block");
		expect(fired.decision === "block" ? fired.reason : "").toContain("past the 65% set");
	});
});

describe("a user file that cannot be trusted", () => {
	const bad: [string, string][] = [
		["not JSON", "{nope"],
		["an array", "[1]"],
		["a foreign version", '{"version":2,"enabled":true,"percent":50}'],
		["a percent outside 1 to 99", '{"version":1,"enabled":true,"percent":100}'],
		["a percent that is text", '{"version":1,"enabled":true,"percent":"50"}'],
		["an enabled flag that is not a boolean", '{"version":1,"enabled":"yes","percent":50}'],
		["too large", `{"version":1,"enabled":true,"percent":50,"pad":"${"x".repeat(300_000)}"}`],
	];

	it.each(bad)("is ignored with a warning when it is %s", (_name, text) => {
		const { project, home, env } = setup();
		userFile(home, text);
		const state = loadAutoHandoffState(project, env);
		expect(state).toMatchObject({ active: true, percent: DEFAULT_AUTO_HANDOFF_PERCENT, source: "default" });
		expect(state.warnings.join(" ")).toContain("litcodex/auto-handoff.json");
		expect(readUserAutoHandoff(env).user).toBeNull();
	});

	it("is ignored when the file is a symlink", () => {
		const { project, home, env } = setup();
		const elsewhere = folder();
		writeFileSync(join(elsewhere, "real.json"), '{"version":1,"enabled":false,"percent":null}');
		mkdirSync(join(home, "litcodex"));
		symlinkSync(join(elsewhere, "real.json"), join(home, "litcodex", "auto-handoff.json"));
		const state = loadAutoHandoffState(project, env);
		expect(state).toMatchObject({ active: true, source: "default" });
		expect(state.warnings).toHaveLength(1);
	});

	it("is ignored when the litcodex folder is a symlink", () => {
		const { project, home, env } = setup();
		const elsewhere = folder();
		writeFileSync(join(elsewhere, "auto-handoff.json"), '{"version":1,"enabled":false,"percent":null}');
		symlinkSync(elsewhere, join(home, "litcodex"));
		expect(loadAutoHandoffState(project, env)).toMatchObject({ active: true, source: "default" });
	});

	it("is never written through a link or over a folder", () => {
		const { home, env } = setup();
		const elsewhere = folder();
		symlinkSync(elsewhere, join(home, "litcodex"));
		expect(writeUserAutoHandoff(env, { enabled: true, percent: 50 })).toBe(false);
		expect(existsSync(join(elsewhere, "auto-handoff.json"))).toBe(false);
		rmSync(join(home, "litcodex"));
		mkdirSync(join(home, "litcodex", "auto-handoff.json"), { recursive: true });
		expect(writeUserAutoHandoff(env, { enabled: true, percent: 50 })).toBe(false);
	});
});

describe("removing the user default", () => {
	it("deletes only that file and leaves the other settings", () => {
		const { home, env } = setup();
		writeFileSync(join(home, "settings-neighbour"), "x");
		mkdirSync(join(home, "litcodex"), { recursive: true });
		writeFileSync(join(home, "litcodex", "glyphs.json"), "{}");
		writeUserAutoHandoff(env, { enabled: true, percent: 50 });
		removeUserAutoHandoff(env);
		expect(existsSync(userSettingsPath(env))).toBe(false);
		expect(existsSync(join(home, "litcodex", "glyphs.json"))).toBe(true);
		expect(() => removeUserAutoHandoff(env)).not.toThrow();
	});
});
