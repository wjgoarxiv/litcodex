// QUIET-NO-LIT S3: the bundled humanizer rule is a lit rule. A session where `lit` has not fired gets the other
// bundled rules and the user's own rules, never the humanizer one; the first `lit` prompt brings it, and after a
// compaction the next `lit` prompt brings it again.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
	runPostCompactHook,
	runPostToolUseHook,
	runSessionStartHook,
	runUserPromptSubmitHook,
} from "../src/codex-hook.js";

const ENV = {
	CODEX_RULES_ENABLED_SOURCES: ".litcodex/rules,plugin-bundled",
	CODEX_RULES_MAX_RESULT_CHARS: "40000",
};
const BASELINE = "Fixture baseline body.";
const HUMANIZER = "Fixture humanizer body.";
const PROJECT = "Fixture project rule body.";
const SESSION = "session-quiet";

const folders: string[] = [];
let savedPluginRoot: string | undefined;

beforeEach(() => {
	savedPluginRoot = process.env["PLUGIN_ROOT"];
});

afterEach(() => {
	if (savedPluginRoot === undefined) delete process.env["PLUGIN_ROOT"];
	else process.env["PLUGIN_ROOT"] = savedPluginRoot;
	for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

const rule = (body: string): string => ["---", `description: ${body}`, "alwaysApply: true", "---", "", body].join("\n");

function fixture(): { root: string; pluginData: string } {
	const root = mkdtempSync(join(tmpdir(), "codex-rules-quiet-project-"));
	const pluginRoot = mkdtempSync(join(tmpdir(), "codex-rules-quiet-plugin-"));
	const pluginData = mkdtempSync(join(tmpdir(), "codex-rules-quiet-data-"));
	folders.push(root, pluginRoot, pluginData);
	writeFileSync(join(root, "package.json"), "{}");
	mkdirSync(join(root, ".litcodex", "rules"), { recursive: true });
	writeFileSync(join(root, ".litcodex", "rules", "project.md"), rule(PROJECT));
	mkdirSync(join(root, "src"), { recursive: true });
	writeFileSync(join(root, "src", "a.ts"), "export const a = 1;\n");
	mkdirSync(join(pluginRoot, "bundled-rules"), { recursive: true });
	writeFileSync(join(pluginRoot, "bundled-rules", "baseline-discipline.md"), rule(BASELINE));
	writeFileSync(join(pluginRoot, "bundled-rules", "lit-humanizer.md"), rule(HUMANIZER));
	process.env["PLUGIN_ROOT"] = pluginRoot;
	return { root, pluginData };
}

const start = (root: string, pluginData: string) =>
	runSessionStartHook(
		{
			session_id: SESSION,
			transcript_path: null,
			cwd: root,
			hook_event_name: "SessionStart",
			model: "gpt-5.5",
			permission_mode: "default",
			source: "startup",
		},
		{ pluginDataRoot: pluginData, env: ENV },
	);

const prompt = (root: string, pluginData: string, text: string) =>
	runUserPromptSubmitHook(
		{
			session_id: SESSION,
			turn_id: "turn-1",
			transcript_path: null,
			cwd: root,
			hook_event_name: "UserPromptSubmit",
			model: "gpt-5.5",
			permission_mode: "default",
			prompt: text,
		},
		{ pluginDataRoot: pluginData, env: ENV },
	);

const edit = (root: string, pluginData: string) =>
	runPostToolUseHook(
		{
			session_id: SESSION,
			turn_id: "turn-tool",
			transcript_path: null,
			cwd: root,
			hook_event_name: "PostToolUse",
			model: "gpt-5.5",
			permission_mode: "default",
			tool_name: "apply_patch",
			tool_input: { path: join(root, "src", "a.ts") },
			tool_response: {},
			tool_use_id: "tool-use-1",
		},
		{ pluginDataRoot: pluginData, env: ENV },
	);

const compact = (root: string, pluginData: string) =>
	runPostCompactHook(
		{
			session_id: SESSION,
			turn_id: "turn-compact",
			transcript_path: null,
			cwd: root,
			hook_event_name: "PostCompact",
			model: "gpt-5.5",
			trigger: "manual",
		},
		{ pluginDataRoot: pluginData },
	);

describe("QUIET-NO-LIT S3: the humanizer rule joins only once lit has fired", () => {
	it("a session without lit gets the other bundled rules and the project rule, never the humanizer rule", async () => {
		const { root, pluginData } = fixture();
		const opening = await start(root, pluginData);
		expect(opening).toContain(BASELINE);
		expect(opening).toContain(PROJECT);
		expect(opening).not.toContain(HUMANIZER);
		expect(await prompt(root, pluginData, "fix the failing test in src")).not.toContain(HUMANIZER);
		expect(await edit(root, pluginData)).not.toContain(HUMANIZER);
	});

	it("the first lit prompt brings the humanizer rule once", async () => {
		const { root, pluginData } = fixture();
		await start(root, pluginData);
		const lit = await prompt(root, pluginData, "lit plan the release notes");
		expect(lit).toContain(HUMANIZER);
		expect(lit).not.toContain(BASELINE);
		expect(await prompt(root, pluginData, "continue")).not.toContain(HUMANIZER);
	});

	it("after a compaction the next lit prompt brings it again, and a prompt without lit does not", async () => {
		const { root, pluginData } = fixture();
		await start(root, pluginData);
		expect(await prompt(root, pluginData, "lit plan the release notes")).toContain(HUMANIZER);
		await compact(root, pluginData);
		const recovered = await prompt(root, pluginData, "continue");
		expect(recovered).toContain(BASELINE);
		expect(recovered).not.toContain(HUMANIZER);
		expect(await prompt(root, pluginData, "lit go on")).toContain(HUMANIZER);
	});
});
