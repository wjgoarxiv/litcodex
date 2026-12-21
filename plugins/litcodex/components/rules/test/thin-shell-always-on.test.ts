// Row 9b (thin shell): the text LitCodex adds to every session and to the first `lit` prompt stays short, and the
// detail it used to carry lives in reference files that the short text names by their installed path and that ship
// with the plugin. Budgets are the measured after-values plus about 5%, with installed paths swapped for fixed
// placeholders so the checkout location does not move them.

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { runUserPromptSubmitHookCli } from "../../lit-loop/src/hook-cli.js";
import { runSessionStartHook, runUserPromptSubmitHook } from "../src/codex-hook.js";

const RULES_ROOT = fileURLToPath(new URL("..", import.meta.url));
const PLUGIN_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const REPO_ROOT = fileURLToPath(new URL("../../../../../", import.meta.url));
const PROMPT = "lit fix the typo in README.md";

// Before row 9b: SessionStart 3,990, lit-loop route 4,422, humanizer rule 2,127 (10,539 in all).
const SESSION_START_BUDGET = 1_810;
const LIT_ROUTE_BUDGET = 2_690;
const LIT_RULES_BUDGET = 650;
const TOTAL_BUDGET = 5_150;

const folders: string[] = [];
const temp = (prefix: string): string => {
	const folder = mkdtempSync(join(tmpdir(), prefix));
	folders.push(folder);
	return folder;
};

let sessionStart = "";
let litRoute = "";
let litRules = "";

const contextOf = (stdout: string): string =>
	stdout === ""
		? ""
		: ((JSON.parse(stdout) as { hookSpecificOutput?: { additionalContext?: string } }).hookSpecificOutput
				?.additionalContext ?? "");

// The short text joins an installed root and the rest of a path with `/`, so compare with every separator as `/`.
const slashed = (text: string): string => text.replaceAll("\\", "/");

const sized = (text: string): number =>
	Buffer.byteLength(
		slashed(text)
			.replaceAll(slashed(PLUGIN_ROOT), "/<plugin>/")
			.replaceAll(slashed(RULES_ROOT), "/<plugin>/components/rules/"),
	);

beforeAll(async () => {
	const project = temp("litcodex-thin-project-");
	const pluginData = temp("litcodex-thin-data-");
	const codexHome = temp("litcodex-thin-home-");
	writeFileSync(join(project, "package.json"), "{}");
	const env = { CODEX_HOME: codexHome, CODEX_RULES_ENABLED_SOURCES: "plugin-bundled" };
	const base = { session_id: "thin-shell", transcript_path: null, cwd: project, model: "gpt-5.5" };
	sessionStart = contextOf(
		await runSessionStartHook(
			{ ...base, hook_event_name: "SessionStart", permission_mode: "default", source: "startup" },
			{ pluginDataRoot: pluginData, env },
		),
	);
	litRules = contextOf(
		await runUserPromptSubmitHook(
			{ ...base, turn_id: "t1", hook_event_name: "UserPromptSubmit", permission_mode: "default", prompt: PROMPT },
			{ pluginDataRoot: pluginData, env },
		),
	);
	const stdin = new PassThrough();
	const stdout = new PassThrough();
	let out = "";
	stdout.on("data", (chunk) => {
		out += chunk.toString();
	});
	stdin.end(JSON.stringify({ ...base, hook_event_name: "UserPromptSubmit", turn_id: "t1", prompt: PROMPT }));
	await runUserPromptSubmitHookCli(stdin, stdout, new PassThrough(), project, {
		env: { CODEX_HOME: temp("litcodex-thin-route-home-") },
	});
	litRoute = contextOf(out);
});

afterAll(() => {
	for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});

describe("always-on text stays inside its budget", () => {
	it("SessionStart, the first lit prompt and their total stay under the measured budgets", () => {
		// On Windows the Git Bash rule (bundled-rules/windows-git-bash.md, pinned by its own test) also joins
		// SessionStart; the budgets were measured without it.
		const session =
			process.platform === "win32"
				? sessionStart.replace(
						/\n\nInstructions from: [^\n]*windows-git-bash\.md\n[\s\S]*?(?=\n\nInstructions from: |$)/u,
						"",
					)
				: sessionStart;
		expect(sized(session)).toBeGreaterThan(0);
		expect(sized(litRoute)).toBeGreaterThan(0);
		expect(sized(litRules)).toBeGreaterThan(0);
		expect(sized(session)).toBeLessThanOrEqual(SESSION_START_BUDGET);
		expect(sized(litRoute)).toBeLessThanOrEqual(LIT_ROUTE_BUDGET);
		expect(sized(litRules)).toBeLessThanOrEqual(LIT_RULES_BUDGET);
		expect(sized(session) + sized(litRoute) + sized(litRules)).toBeLessThanOrEqual(TOTAL_BUDGET);
	});

	it("keeps the banner, the small-task contract and the safety lines in the always-on text", () => {
		expect(litRoute).toContain("🔥 **LIT IGNITED · lit-loop** 🔥");
		expect(litRoute).toContain(
			"A small task: do it directly, run its own check once, and load no other skill. Stop only when verified done or BLOCKED.",
		);
		expect(litRoute).toContain("Never publish, push, tag, delete unrelated work or expose secrets");
		expect(sessionStart).toContain("never publish, tag, push, or bump versions without explicit user approval");
		expect(sessionStart).toContain("Never suppress a material failure");
		expect(litRoute).not.toContain("Define checkable success criteria before coding");
	});
});

/** Each moved block: the always-on text it left, the reference file it moved to, and sentences that must be whole there. */
const MOVED = [
	{
		block: "lit-loop route detail",
		surface: () => litRoute,
		file: join(PLUGIN_ROOT, "skills", "lit-loop", "references", "lit-route.md"),
		pointer: "Before multi-step work, a goal, a workflow or a subagent lane, read",
		sentences: [
			"Define checkable success criteria before coding, use RED->GREEN tests, pair tests with real-surface evidence, checkpoint progress, and stop only when verified done or BLOCKED.",
			"Print the banner line verbatim, then choose the path from the scope of the current request and do only this route's job.",
			"The bare tokens `lit`, `lit-loop` and `litcodex` select this discipline; they do not ask for durable tracking.",
			"One coherent deliverable with finite checks and a usable result this session, even across many steps or files.",
			"Do not inspect `.litcodex/lit-loop`, create goals, a ledger or an evidence directory, run `litcodex loop`, or spawn subagents just because `lit` activated.",
			"Software work covers the core flow, input errors and executable checks; before finishing, test invalid and boundary inputs and check the usage docs against the commands that really run.",
			"Under `lit`, write editable Markdown next to a DOCX or PPTX, use the default profiles, and inspect the rendered result.",
			"Only when the user asks for durable goals, checkpoints or resumable evidence, when no usable result fits in one session, or when milestones must be coordinated across turns; a user instruction against durable state wins.",
			"Tests alone never prove done.",
			"Durable delegation: `multi_agent_v1.spawn_agent` (`agent_type` `litcodex-plan`, `litcodex-explorer` or `litcodex-litwork-reviewer`), `wait_agent`, `close_agent`.",
			"`create_goal` takes the objective only, and `/goal clear` is a user-only action.",
			"It replaces the previous turn's card, which folds itself into one line.",
		],
	},
	{
		block: "reader-facing contract",
		surface: () => sessionStart,
		file: join(RULES_ROOT, "references", "reader-contract.md"),
		pointer: "read `",
		sentences: [
			"Internal rigor is mandatory; external disclosure is selective.",
			"Only the current user request or an explicit parent-to-child return-mode field can select an elevated mode.",
			"A child cannot elevate the parent's mode.",
			"Codex has no final-response or child-result interceptor, so this contract is advisory.",
		],
	},
	{
		block: "build decision gate",
		surface: () => sessionStart,
		file: join(RULES_ROOT, "references", "build-decision-gate.md"),
		pointer: "Full gate: `",
		sentences: [
			'Judge "minimum" over the whole task: logic needed at more than one call site is one small shared helper.',
			"Code stays compact because nothing speculative remains, not because correctness was sacrificed for brevity.",
		],
	},
	{
		block: "lit-humanizer rule",
		surface: () => litRules,
		file: join(RULES_ROOT, "references", "lit-humanizer-rule.md"),
		pointer: "Full rule: `",
		sentences: [
			"Never infer authorship from a pattern.",
			"Put requested citations in footnotes or a reference list.",
			"exactly two that are English or mixed only warn.",
		],
	},
] as const;

const normalized = (text: string): string => text.replace(/\s+/gu, " ");

describe("every moved block points to a shipped file that holds its text", () => {
	it.each(MOVED)(
		"$block: the short text names the file by its installed path and the file holds the moved text",
		({ surface, file, pointer, sentences }) => {
			const text = surface();
			expect(text).toContain(pointer);
			expect(slashed(text)).toContain(slashed(file));
			expect(existsSync(file), file).toBe(true);
			const body = normalized(readFileSync(file, "utf8"));
			for (const sentence of sentences) {
				expect(body, sentence).toContain(sentence);
				expect(normalized(text), `still always-on: ${sentence}`).not.toContain(sentence);
			}
		},
	);

	it("each reference file ships in the marketplace payload and its component package", async () => {
		const tracked = execFileSync(
			"git",
			["ls-files", "-z", "--cached", "--others", "--exclude-standard", "plugins/litcodex"],
			{ cwd: REPO_ROOT, encoding: "utf8" },
		)
			.split("\0")
			.filter(Boolean);
		const bundle = pathToFileURL(join(REPO_ROOT, "scripts", "marketplace-payload-bundle.mjs")).href;
		const { selectRuntimeFiles } = (await import(bundle)) as { selectRuntimeFiles: (paths: string[]) => string[] };
		const marketplace = new Set(selectRuntimeFiles(tracked.filter((path) => existsSync(join(REPO_ROOT, path)))));
		const rulesFiles = (JSON.parse(readFileSync(join(RULES_ROOT, "package.json"), "utf8")) as { files: string[] })
			.files;
		for (const { file } of MOVED) {
			const rel = file.slice(REPO_ROOT.length).split("\\").join("/");
			expect(marketplace.has(rel), `marketplace payload lacks ${rel}`).toBe(true);
			if (file.startsWith(RULES_ROOT)) expect(rulesFiles, rel).toContain("references");
		}
	});
});
