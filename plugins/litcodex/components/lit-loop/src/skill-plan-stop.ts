// src/skill-plan-stop.ts — the Stop check for a bare-`lit` skill plan (A3, B5).
//
// The prompt hook stores the companions a plan holds the turn to (installed ones only) in the session's lit-loop
// folder. At Stop the turn is read back from the Codex transcript: a companion counts as loaded when a tool call read
// its SKILL.md (an extension only from an installed copy under `.codex/skills`, `.agents/skills` or
// `$CODEX_HOME/skills`, never from the `litcodex` stub), and as skipped when the model wrote `SKIP <skill>: <reason>`.
// One block per plan names whatever is still neither; a re-entry Stop, a turn that ends on a question, a subagent's
// Stop and an active start-work run pass. Every fs failure passes.

import {
	closeSync,
	fstatSync,
	mkdirSync,
	openSync,
	readFileSync,
	readSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { SKILL_CORES } from "./skill-cores.js";
import type { PlannedSkill } from "./skill-plan.js";
import { litLoopDir, resolveLoopScope } from "./state-paths.js";

const VERSION = 1;
const TAIL_BYTES = 4 * 1024 * 1024;

interface SkillPlanRecord {
	readonly version: typeof VERSION;
	readonly skills: readonly PlannedSkill[];
	readonly blocked: boolean;
	/** The first file change of this plan already carried its one reminder. */
	readonly reminded?: boolean;
}

function recordPath(cwd: string, sessionId: string): string | null {
	const scope = resolveLoopScope({ argv: ["--session", sessionId] });
	if (scope === undefined || !isAbsolute(cwd)) return null;
	return join(litLoopDir(cwd, scope), "skill-plan.json");
}

function readRecord(path: string): SkillPlanRecord | null {
	try {
		const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
		if (typeof parsed !== "object" || parsed === null) return null;
		const record = parsed as Record<string, unknown>;
		if (record["version"] !== VERSION || !Array.isArray(record["skills"])) return null;
		const skills = record["skills"].filter(
			(skill): skill is PlannedSkill =>
				typeof skill === "object" &&
				skill !== null &&
				typeof (skill as Record<string, unknown>)["id"] === "string" &&
				/^[a-z][a-z0-9-]{0,63}$/u.test((skill as Record<string, unknown>)["id"] as string) &&
				typeof (skill as Record<string, unknown>)["extension"] === "boolean",
		);
		return { version: VERSION, skills, blocked: record["blocked"] === true, reminded: record["reminded"] === true };
	} catch {
		return null;
	}
}

function writeRecord(path: string, record: SkillPlanRecord): void {
	mkdirSync(join(path, ".."), { recursive: true });
	const tmp = `${path}.${process.pid}.tmp`;
	writeFileSync(tmp, `${JSON.stringify(record)}\n`);
	renameSync(tmp, path);
}

function clearRecord(path: string): void {
	try {
		rmSync(path, { force: true });
	} catch {
		// A record that cannot be removed is checked again; it blocks no more than once.
	}
}

/** Store (or clear, when `skills` is empty) the companions this session's turn must load or skip. Never throws. */
export function recordSkillPlan(cwd: string, sessionId: string, skills: readonly PlannedSkill[]): void {
	const path = recordPath(cwd, sessionId);
	if (path === null) return;
	try {
		if (skills.length === 0) clearRecord(path);
		else writeRecord(path, { version: VERSION, skills, blocked: false });
	} catch {
		// A failed write only turns the check off for this plan.
	}
}

function isRecordValue(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textOf(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.filter(isRecordValue)
		.map((item) => (typeof item["text"] === "string" ? item["text"] : ""))
		.join("\n");
}

/** The tool calls and the assistant's words since the last user message, from the transcript's tail. */
function readTurn(transcriptPath: string | null): { calls: string[]; words: string[] } {
	const turn = { calls: [] as string[], words: [] as string[] };
	if (transcriptPath === null || !isAbsolute(transcriptPath)) return turn;
	let text: string;
	let fd: number | null = null;
	try {
		fd = openSync(transcriptPath, "r");
		const size = fstatSync(fd).size;
		const length = Math.min(size, TAIL_BYTES);
		const buffer = Buffer.alloc(length);
		readSync(fd, buffer, 0, length, size - length);
		text = buffer.toString("utf8");
		if (length < size) text = text.slice(text.indexOf("\n") + 1);
	} catch {
		return turn;
	} finally {
		if (fd !== null) closeSync(fd);
	}
	for (const line of text.split("\n")) {
		let record: unknown;
		try {
			record = JSON.parse(line);
		} catch {
			continue;
		}
		if (!isRecordValue(record) || !isRecordValue(record["payload"])) continue;
		const payload = record["payload"];
		if (record["type"] === "event_msg" && payload["type"] === "user_message") {
			turn.calls = [];
			turn.words = [];
		} else if (record["type"] === "event_msg" && payload["type"] === "agent_message") {
			if (typeof payload["message"] === "string") turn.words.push(payload["message"]);
		} else if (record["type"] === "response_item") {
			if (payload["type"] === "message" && payload["role"] === "assistant")
				turn.words.push(textOf(payload["content"]));
			else if (
				payload["type"] === "function_call" ||
				payload["type"] === "custom_tool_call" ||
				payload["type"] === "local_shell_call"
			) {
				turn.calls.push(JSON.stringify(payload).replaceAll("\\\\", "/"));
			}
		}
	}
	return turn;
}

const literal = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/** A core skill counts from any copy; an extension only from an installed copy, never the `litcodex` stub. */
function loaded(skill: PlannedSkill, calls: readonly string[], codexHome: string | null): boolean {
	const id = literal(skill.id);
	const any = new RegExp(`(?:^|[^A-Za-z0-9_-])${id}/SKILL\\.md`, "u");
	const installed = new RegExp(
		`(?:\\.codex|\\.agents${codexHome === null ? "" : `|${literal(codexHome.replaceAll("\\", "/"))}`})/skills/${id}/SKILL\\.md`,
		"u",
	);
	return calls.some((call) => (skill.extension ? installed.test(call) : any.test(call)));
}

/**
 * True when the plan inlines this skill's core, so one `Skills: <id> use|skip` line can settle it. review-work keeps
 * its own route and an extension or coreless companion still needs its SKILL.md read or a SKIP line.
 */
export function hasCore(skill: PlannedSkill): boolean {
	return !skill.extension && skill.id !== "review-work" && Object.hasOwn(SKILL_CORES, skill.id);
}

function skipped(skill: PlannedSkill, words: readonly string[]): boolean {
	const line = new RegExp(`^\\s*SKIP\\s+(?:litcodex:)?${literal(skill.id)}\\s*:\\s*\\S`, "mu");
	return words.some((text) => line.test(text)) || (hasCore(skill) && decidedIds(words).has(skill.id));
}

// The decision line: `Skills: debugging use | refactor skip: <reason>`, one entry per planned companion.
const DECISION_LINE = /^[ \t]*[`*_]{0,3}Skills:[`*_]{0,3}[ \t]*([^\n]+)/gmu;
const DECISION_ENTRY = /^[`*_]{0,3}(?:[a-z][a-z0-9-]{0,40}:)?([a-z][a-z0-9-]{0,63})[`*_]{0,3}[ \t]+(?:use|skip)\b/u;

/** Every skill id a `Skills: <id> use|skip` line in the assistant's words settles, with or without a plugin prefix. */
export function decidedIds(words: readonly string[]): Set<string> {
	const decided = new Set<string>();
	for (const text of words) {
		for (const line of text.matchAll(DECISION_LINE)) {
			for (const entry of (line[1] ?? "").split("|")) {
				const found = DECISION_ENTRY.exec(entry.trim());
				if (found?.[1] !== undefined) decided.add(found[1]);
			}
		}
	}
	return decided;
}

/**
 * True while this session owns an active start-work run in `cwd` or a folder above it, as start-work finds its
 * run from a sub folder; that run's own Stop decides the turn.
 */
function startWorkActive(cwd: string, sessionId: string): boolean {
	for (let dir = resolve(cwd), level = 0; level < 64; dir = dirname(dir), level += 1) {
		if (ownsActiveRun(dir, sessionId)) return true;
		if (dirname(dir) === dir) break;
	}
	return false;
}

function ownsActiveRun(dir: string, sessionId: string): boolean {
	try {
		const state: unknown = JSON.parse(readFileSync(join(dir, ".litcodex", "start-work", "state.json"), "utf8"));
		if (!isRecordValue(state) || !isRecordValue(state["works"])) return false;
		const id = state["active_work_id"];
		const work = typeof id === "string" ? state["works"][id] : undefined;
		return (
			isRecordValue(work) &&
			work["status"] === "active" &&
			Array.isArray(work["session_ids"]) &&
			work["session_ids"].includes(`codex:${sessionId}`)
		);
	} catch {
		return false;
	}
}

export interface SkillPlanStopInput {
	readonly cwd: string;
	readonly sessionId: string;
	readonly transcriptPath: string | null;
	readonly stopHookActive: boolean;
	/** The turn ends on a question or a blocker: the plan carries to the next prompt. */
	readonly waiting: boolean;
	readonly lastMessage: string | null;
	readonly codexHome: string | null;
}

/** The block reason when a planned skill was neither loaded nor skipped this turn, else null (the turn may end). */
export function evaluateSkillPlanStop(input: SkillPlanStopInput): string | null {
	const path = recordPath(input.cwd, input.sessionId);
	if (path === null) return null;
	const record = readRecord(path);
	if (record === null) return null;
	if (startWorkActive(input.cwd, input.sessionId)) return null;
	if (!input.waiting && (input.stopHookActive || record.blocked)) {
		clearRecord(path);
		return null;
	}
	const turn = readTurn(input.transcriptPath);
	const words = input.lastMessage === null ? turn.words : [...turn.words, input.lastMessage];
	// A cored skill the first-write reminder named is not asked for again: reading the whole skill after the work is
	// done only costs a turn.
	const missing = record.skills.filter(
		(skill) =>
			!(record.reminded === true && hasCore(skill)) &&
			!loaded(skill, turn.calls, input.codexHome) &&
			!skipped(skill, words),
	);
	if (missing.length === 0) {
		clearRecord(path);
		return null;
	}
	try {
		// The next prompt starts a new turn to read: keep only what this one left open.
		writeRecord(path, input.waiting ? { ...record, skills: missing } : { ...record, blocked: true });
	} catch {
		return null;
	}
	if (input.waiting) return null;
	const names = missing.map((skill) => `\`${skill.id}\``).join(", ");
	return `LitCodex skill plan: ${names} ${missing.length === 1 ? "was" : "were"} planned for this turn but neither loaded nor skipped. Read each one's SKILL.md now (an extension from its installed copy under \`$CODEX_HOME/skills\` or \`.agents/skills\`, never the litcodex stub) and do its part, or write one line \`SKIP <skill>: <reason>\` for each. This check stops the turn once.`;
}

// The first-write reminder. The Stop check fires only after the work is done, so a skill it names arrives too late
// to shape the work. At the first file change of a planned turn whose companions are still undecided (no SKILL.md
// read, `Skills: <id> use|skip` line or SKIP line), the change runs and the model gets one reminder beside it. It
// never denies: a refused edit reads as a stall to the user, and the line still lands before the rest of the work.
const WRITE_TOOLS: ReadonlySet<string> = new Set([
	"apply_patch",
	"write",
	"Write",
	"edit",
	"Edit",
	"multi_edit",
	"multiedit",
	"MultiEdit",
	"mcp__filesystem__write_file",
	"mcp__filesystem__edit_file",
]);
const EDITING_SHELL =
	/(?:^|[\s;&|(])(?:sed\s+(?:-[a-zA-Z]*\s+)*-[a-zA-Z]*i|perl\s+-[a-z]*i|tee\b|mv\b|cp\b|rm\b|patch\b|apply_patch\b|git\s+(?:apply|checkout\s+--|restore)\b)|>{1,2}\s*[^\s&>]/u;

function shellCommand(toolInput: unknown): string | null {
	if (!isRecordValue(toolInput)) return null;
	const command = toolInput["command"] ?? toolInput["cmd"];
	if (typeof command === "string") return command;
	if (Array.isArray(command) && command.every((part) => typeof part === "string")) return command.join(" ");
	return null;
}

/** True when a tool call may change files: a file tool, or a shell call that edits, moves, removes or redirects into a file. */
export function writesFiles(toolName: string, toolInput: unknown): boolean {
	if (WRITE_TOOLS.has(toolName)) return true;
	if (toolName !== "Bash" && toolName !== "shell" && toolName !== "exec_command") return false;
	const command = shellCommand(toolInput);
	if (command === null) return false;
	// Quoted text is data: `grep "=>"` or `--format="%h -> %s"` writes nothing.
	const unquoted = command.replace(/'[^']*'|"(?:\\.|[^"\\])*"/gu, "''");
	return EDITING_SHELL.test(unquoted.replace(/[12]?>\s*\/dev\/null|2>&1/gu, ""));
}

export interface SkillPlanWriteInput {
	readonly cwd: string;
	readonly sessionId: string;
	readonly transcriptPath: string | null;
	readonly toolName: string;
	readonly toolInput: unknown;
	readonly codexHome: string | null;
}

/** The one-time reminder for the first file change of a planned turn whose companions are still open, else null. Never denies. */
export function evaluateSkillPlanWrite(input: SkillPlanWriteInput): string | null {
	if (!writesFiles(input.toolName, input.toolInput)) return null;
	const path = recordPath(input.cwd, input.sessionId);
	if (path === null) return null;
	const record = readRecord(path);
	if (record === null || record.reminded === true || record.blocked) return null;
	const turn = readTurn(input.transcriptPath);
	// Only a cored skill can be settled by the one line this reminder asks for.
	const open = record.skills.filter(
		(skill) => hasCore(skill) && !loaded(skill, turn.calls, input.codexHome) && !skipped(skill, turn.words),
	);
	if (open.length === 0) return null;
	try {
		writeRecord(path, { ...record, reminded: true });
	} catch {
		return null;
	}
	const ids = open.map(({ id }) => id);
	return `LitCodex skill plan: this first file change went through, but ${ids.join(", ")} ${ids.length === 1 ? "is" : "are"} not decided yet. Before the next change, write one line \`Skills: ${ids.map((id) => `${id} use`).join(" | ")}\` (or \`<id> skip: <reason>\`) and follow the skill: its core if the plan block shows one, otherwise its SKILL.md.`;
}
