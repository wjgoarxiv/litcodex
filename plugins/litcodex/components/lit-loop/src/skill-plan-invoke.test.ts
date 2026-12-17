// Real invocation: a bare-`lit` plan inlines the working core of each cored companion, asks for one decision line
// (`Skills: <id> use | <id> skip: <reason>`), and the first file change of a still-undecided turn runs with a
// one-time reminder beside it. Reads never count, the reminder never denies, and the Stop check counts the line.

import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { runPreToolUseLiveHookCli, runUserPromptSubmitHookCli } from "./hook-cli.js";
import { CORE_MAX_BYTES, CORES_MAX_BYTES, coresFor, SKILL_CORES } from "./skill-cores.js";
import { skillCoresBlock } from "./skill-plan.js";
import {
	decidedIds,
	evaluateSkillPlanStop,
	evaluateSkillPlanWrite,
	recordSkillPlan,
	writesFiles,
} from "./skill-plan-stop.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
const dir = (prefix: string): string => {
	const root = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
	roots.push(root);
	return root;
};

const said = (text: string): string =>
	JSON.stringify({
		type: "response_item",
		payload: { type: "message", role: "assistant", content: [{ type: "output_text", text }] },
	});
const userTurn = JSON.stringify({ type: "event_msg", payload: { type: "user_message", message: "lit +debug go" } });
const transcript = (root: string, lines: readonly string[]): string => {
	const path = join(root, "rollout.jsonl");
	writeFileSync(path, `${[userTurn, ...lines].join("\n")}\n`);
	return path;
};
const arm = (cwd: string, sessionId: string): void =>
	recordSkillPlan(cwd, sessionId, [{ id: "debugging", extension: false }]);
const patch = {
	toolName: "apply_patch",
	toolInput: { input: "*** Begin Patch\n*** Add File: x.py\n+x = 1\n*** End Patch" },
};
const write = (
	cwd: string,
	sessionId: string,
	transcriptPath: string,
	call: { toolName: string; toolInput: unknown } = patch,
) => evaluateSkillPlanWrite({ cwd, sessionId, transcriptPath, codexHome: null, ...call });

describe("skill cores", () => {
	it("each core stays small and the inlined set stays within its budget", () => {
		for (const [id, core] of Object.entries(SKILL_CORES))
			expect(Buffer.byteLength(core), `${id} core`).toBeLessThanOrEqual(CORE_MAX_BYTES);
		const all = coresFor(Object.keys(SKILL_CORES));
		expect(Buffer.byteLength(all.join("\n"))).toBeLessThanOrEqual(CORES_MAX_BYTES);
		expect(all.length).toBeGreaterThanOrEqual(2);
	});

	it("covers the seven cored skills and has no imperative system framing", () => {
		expect(Object.keys(SKILL_CORES).sort()).toEqual(
			[
				"debugging",
				"lit-crucible",
				"lit-humanizer",
				"litresearch",
				"refactor",
				"review-work",
				"structural-search",
			].sort(),
		);
		for (const core of Object.values(SKILL_CORES))
			expect(core).not.toMatch(/\b(MUST|ALWAYS|NEVER|IMPORTANT|SYSTEM)\b/u);
	});

	it("the cores block asks for one decision line and names only cored ids", () => {
		const block = skillCoresBlock(["lit-pptx", "debugging"]);
		expect(block).toContain("`Skills: debugging use`");
		expect(block).toContain("Before the first file change");
		expect(block).toMatch(/Core of debugging:\n1\. Reproduce/u);
		expect(block).not.toContain("lit-pptx");
		expect(skillCoresBlock(["lit-pptx"])).toBe("");
		expect(skillCoresBlock(["review-work"])).toBe("");
	});
});

async function promptContext(cwd: string, sessionId: string, prompt: string, home: string): Promise<string> {
	const stdin = new PassThrough();
	const stdout = new PassThrough();
	let out = "";
	stdout.on("data", (chunk) => {
		out += chunk.toString();
	});
	stdin.end(
		JSON.stringify({ hook_event_name: "UserPromptSubmit", session_id: sessionId, turn_id: "t1", cwd, prompt }),
	);
	await runUserPromptSubmitHookCli(stdin, stdout, new PassThrough(), cwd, { env: { CODEX_HOME: home } });
	if (out === "") return "";
	return (JSON.parse(out) as { hookSpecificOutput: { additionalContext: string } }).hookSpecificOutput
		.additionalContext;
}

async function preTool(payload: Record<string, unknown>, home: string): Promise<{ code: number; stdout: string }> {
	const stdin = new PassThrough();
	const stdout = new PassThrough();
	let out = "";
	stdout.on("data", (chunk) => {
		out += chunk.toString();
	});
	stdin.end(JSON.stringify(payload));
	const code = await runPreToolUseLiveHookCli(stdin, stdout, new PassThrough(), {
		env: { CODEX_HOME: home },
		now: 1_000,
	});
	return { code, stdout: out };
}

describe("the real prompt hook carries the cores", () => {
	it("`lit +debug …` and a natural structural-search companion inline their cores; a plain prompt gains nothing", async () => {
		const home = dir("litcodex-invoke-home-");
		const cwd = dir("litcodex-invoke-ws-");
		const debug = await promptContext(cwd, "inv-1", "lit +debug the invoice total is wrong, fix it", home);
		expect(debug).toContain("Core of debugging:");
		expect(debug).toContain("`Skills: debugging use`");
		const structural = await promptContext(
			cwd,
			"inv-2",
			"lit rename every call site of parseDate to parse_date",
			home,
		);
		expect(structural).toContain("Core of structural-search:");
		expect(await promptContext(cwd, "inv-3", "the invoice total is wrong, debug it", home)).not.toContain("Core of ");
		expect(await promptContext(cwd, "inv-4", "lit fix the typo in README", home)).not.toContain("Core of ");
	});

	it("cores and a Route line together keep the lit-loop context under the 6,000-byte route target", async () => {
		const home = dir("litcodex-invoke-home-");
		const cwd = dir("litcodex-invoke-ws-");
		const context = await promptContext(
			cwd,
			"inv-5",
			"lit +debug +refactor +ast harden the token check in auth/session.py, it is insecure",
			home,
		);
		expect(context).toMatch(/^Route: review\./mu);
		expect(context).toContain("Core of structural-search:");
		const installed = "/Users/someone/.codex/plugins/cache/litcodex/litcodex/1.0.25/";
		const root = new URL("../../../", import.meta.url).pathname;
		expect(Buffer.byteLength(context.replaceAll(root, installed))).toBeLessThanOrEqual(6_000);
	});
});

describe("decision line parsing", () => {
	it("reads `use` and `skip` from a Skills: line, with or without the plugin prefix", () => {
		const decided = decidedIds([
			"Plan first.\nSkills: debugging use | litcodex:refactor skip: nothing to restructure",
		]);
		expect([...decided].sort()).toEqual(["debugging", "refactor"]);
		expect(decidedIds(["The Skills: section below is prose."]).size).toBe(0);
	});

	it("the Stop check counts a `Skills: <id> use` line as settled", () => {
		const cwd = dir("litcodex-invoke-ws-");
		arm(cwd, "stop-1");
		const decided = transcript(cwd, [said("Skills: debugging use")]);
		const input = {
			cwd,
			sessionId: "stop-1",
			stopHookActive: false,
			waiting: false,
			lastMessage: null,
			codexHome: null,
		};
		expect(evaluateSkillPlanStop({ ...input, transcriptPath: decided })).toBeNull();
		arm(cwd, "stop-2");
		const open = transcript(cwd, [said("Done.")]);
		expect(evaluateSkillPlanStop({ ...input, sessionId: "stop-2", transcriptPath: open })).toContain("debugging");
	});
});

describe("first-write reminder", () => {
	it("lets the first undecided change through with a reminder naming the skill, quiet after a Skills: line", () => {
		const cwd = dir("litcodex-invoke-ws-");
		arm(cwd, "w1");
		const first = write(cwd, "w1", transcript(cwd, [said("Looking around first.")]));
		expect(first).toContain("`Skills: debugging use`");
		expect(first).toContain("went through");
		arm(cwd, "w1b");
		expect(write(cwd, "w1b", transcript(cwd, [said("Skills: debugging use")]))).toBeNull();
	});

	it("after the reminder, Stop asks for no cored companion, only for one that must be read", () => {
		const cwd = dir("litcodex-invoke-ws-");
		const path = transcript(cwd, [said("Fixed.")]);
		const input = {
			cwd,
			transcriptPath: path,
			stopHookActive: false,
			waiting: false,
			lastMessage: null,
			codexHome: null,
		};
		arm(cwd, "after-1");
		expect(write(cwd, "after-1", path)).not.toBeNull();
		expect(evaluateSkillPlanStop({ ...input, sessionId: "after-1" })).toBeNull();
		recordSkillPlan(cwd, "after-2", [
			{ id: "debugging", extension: false },
			{ id: "lit-commit", extension: false },
		]);
		write(cwd, "after-2", path);
		const reason = evaluateSkillPlanStop({ ...input, sessionId: "after-2" }) ?? "";
		expect(reason).toContain("`lit-commit`");
		expect(reason).not.toContain("`debugging`");
	});

	it("a SKILL.md read or a SKIP line also settles it", () => {
		const cwd = dir("litcodex-invoke-ws-");
		arm(cwd, "w2");
		const read = JSON.stringify({
			type: "response_item",
			payload: {
				type: "function_call",
				name: "shell",
				arguments: '{"command":["cat","/x/skills/debugging/SKILL.md"]}',
			},
		});
		expect(write(cwd, "w2", transcript(cwd, [read]))).toBeNull();
		arm(cwd, "w3");
		expect(write(cwd, "w3", transcript(cwd, [said("SKIP debugging: the cause is already known")]))).toBeNull();
	});

	it("reminds once per turn and never denies", () => {
		const cwd = dir("litcodex-invoke-ws-");
		arm(cwd, "w4");
		const path = transcript(cwd, [said("...")]);
		expect([write(cwd, "w4", path), write(cwd, "w4", path), write(cwd, "w4", path)].map((r) => r !== null)).toEqual([
			true,
			false,
			false,
		]);
	});

	it("reads, searches and read-only shell calls never count; sed -i, redirects, mv, rm and tee do", () => {
		for (const command of ["npm test", "git status", "rg -n token src", "cat x.py 2>/dev/null", "pytest -q 2>&1"])
			expect(writesFiles("Bash", { command }), command).toBe(false);
		for (const command of [
			"sed -i 's/a/b/' x.py",
			"sed -E -i '' 's/a/b/' x.py",
			"echo x > x.py",
			"mv a b",
			"rm -f x",
			"printf x | tee x",
		])
			expect(writesFiles("Bash", { command }), command).toBe(true);
		expect(writesFiles("apply_patch", {})).toBe(true);
		const cwd = dir("litcodex-invoke-ws-");
		arm(cwd, "w5");
		const path = transcript(cwd, [said("...")]);
		expect(write(cwd, "w5", path, { toolName: "Bash", toolInput: { command: "cat x.py" } })).toBeNull();
		expect(write(cwd, "w5", path, { toolName: "Bash", toolInput: { command: "sed -i 's/a/b/' x.py" } })).toContain(
			"Skills: debugging use",
		);
		expect(write(cwd, "no-plan", path)).toBeNull();
	});

	it("quoted `>` in a read-only command is not a write", () => {
		for (const command of ['grep -rn "=>" src', 'git log --format="%h -> %s"', "rg -n '=> x' src"])
			expect(writesFiles("Bash", { command }), command).toBe(false);
		expect(writesFiles("Bash", { command: 'echo "x" > out.txt' })).toBe(true);
	});

	it("names only cored companions: review-work, extensions and coreless skills get no reminder", () => {
		const cwd = dir("litcodex-invoke-ws-");
		const path = transcript(cwd, [said("...")]);
		recordSkillPlan(cwd, "w6", [
			{ id: "review-work", extension: false },
			{ id: "lit-commit", extension: false },
			{ id: "lit-pptx", extension: true },
		]);
		expect(write(cwd, "w6", path)).toBeNull();
		recordSkillPlan(cwd, "w7", [
			{ id: "review-work", extension: false },
			{ id: "debugging", extension: false },
		]);
		const reminder = write(cwd, "w7", path);
		expect(reminder).toContain("`Skills: debugging use`");
		expect(reminder).not.toContain("review-work");
	});

	it("a `Skills: <id> use` line does not settle a coreless companion or review-work at Stop", () => {
		const cwd = dir("litcodex-invoke-ws-");
		const input = { cwd, stopHookActive: false, waiting: false, lastMessage: null, codexHome: null };
		recordSkillPlan(cwd, "s3", [{ id: "lit-commit", extension: false }]);
		const used = transcript(cwd, [said("Skills: lit-commit use")]);
		expect(evaluateSkillPlanStop({ ...input, sessionId: "s3", transcriptPath: used })).toContain("lit-commit");
		recordSkillPlan(cwd, "s4", [{ id: "review-work", extension: false }]);
		const review = transcript(cwd, [said("Skills: review-work use")]);
		expect(evaluateSkillPlanStop({ ...input, sessionId: "s4", transcriptPath: review })).toContain("review-work");
		recordSkillPlan(cwd, "s5", [{ id: "lit-commit", extension: false }]);
		const skip = transcript(cwd, [said("SKIP lit-commit: no commit asked")]);
		expect(evaluateSkillPlanStop({ ...input, sessionId: "s5", transcriptPath: skip })).toBeNull();
	});

	it("a decision made before a question still counts when the user answers", () => {
		const cwd = dir("litcodex-invoke-ws-");
		const input = { cwd, sessionId: "wait-1", stopHookActive: false, lastMessage: null, codexHome: null };
		recordSkillPlan(cwd, "wait-1", [
			{ id: "debugging", extension: false },
			{ id: "refactor", extension: false },
		]);
		const asked = transcript(cwd, [said("Skills: debugging use"), said("Which module?")]);
		expect(evaluateSkillPlanStop({ ...input, waiting: true, transcriptPath: asked })).toBeNull();
		const answered = transcript(cwd, [said("Done.")]);
		const reason = evaluateSkillPlanStop({ ...input, waiting: false, transcriptPath: answered }) ?? "";
		expect(reason).toContain("`refactor`");
		expect(reason).not.toContain("`debugging`");
	});

	it("the reminder does not point at a core the plan block may not carry", async () => {
		const home = dir("litcodex-invoke-home-");
		const cwd = dir("litcodex-invoke-ws-");
		const context = await promptContext(cwd, "plan-1", "lit-plan +crucible add a billing export", home);
		recordSkillPlan(cwd, "plan-1", [{ id: "lit-crucible", extension: false }]);
		const reminder = write(cwd, "plan-1", transcript(cwd, [said("...")])) ?? "";
		expect(context).not.toContain("Core of lit-crucible");
		expect(reminder).toContain("otherwise its SKILL.md");
	});

	it("the real hooks: `lit +debug …` arms it; the pre-tool hook lets apply_patch run and adds the line once", async () => {
		const home = dir("litcodex-invoke-home-");
		const cwd = dir("litcodex-invoke-ws-");
		const rollout = transcript(cwd, []);
		await promptContext(cwd, "e2e-1", "lit +debug the invoice total is wrong, fix it", home);
		const event = {
			hook_event_name: "PreToolUse",
			session_id: "e2e-1",
			turn_id: "t1",
			cwd,
			transcript_path: rollout,
			tool_name: "apply_patch",
			tool_use_id: "call-1",
			tool_input: patch.toolInput,
		};
		const read = await preTool({ ...event, tool_name: "Bash", tool_input: { command: "cat x.py" } }, home);
		expect(read).toEqual({ code: 0, stdout: "" });
		const first = await preTool(event, home);
		expect(first.code).toBe(0);
		const out = JSON.parse(first.stdout) as { hookSpecificOutput: Record<string, string> };
		expect(out.hookSpecificOutput["hookEventName"]).toBe("PreToolUse");
		expect(out.hookSpecificOutput["permissionDecision"]).toBeUndefined();
		expect(out.hookSpecificOutput["additionalContext"]).toContain("`Skills: debugging use`");
		expect(await preTool(event, home)).toEqual({ code: 0, stdout: "" });
	});
});
