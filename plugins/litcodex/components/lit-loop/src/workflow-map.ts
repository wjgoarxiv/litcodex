// src/workflow-map.ts — the LIT workflow map and the checklist under it.
//
// The map is plain text: emoji and block cells. Codex 0.162.0 and later draw ANSI colour inside a hook
// `systemMessage` in the terminal UI, but other clients may show escape codes literally, so colour is
// added only by the card (screen-card.ts) and only when the user turns it on. Everything here is built
// from saved state only: the start-work record and its plan checkboxes, lit-loop goals, the lit-plan
// activation record and the litresearch journal. A stage with no saved signal is left out rather than
// guessed. Every read fails open.

import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { clipped, withoutCodes } from "./control-chars.js";
import { plainDirs, plainDirsOrMissing, writeFileAtomic } from "./live-step.js";
import { heldNote } from "./precompact-note.js";
import { LIT_LOOP_DIR, LIT_LOOP_GOALS, normalizeSessionId } from "./state-paths.js";
import { DISCIPLINE_ENTRY } from "./workflow-stack.js";

type Stage = "interview" | "plan" | "work" | "review" | "done";

const STAGES: readonly (readonly [Stage, string, string])[] = [
	["interview", "🧭", "INTERVIEW"],
	["plan", "📝", "PLAN"],
	["work", "🔨", "WORK"],
	["review", "🔍", "REVIEW"],
	["done", "🏁", "DONE"],
];

const MAX_STATE_BYTES = 1_000_000;
const MAX_TITLE = 48;
const BAR_CELLS = 10;
const TURN_DIR = ".litcodex/workflow-map";
const RESEARCH_DIR = `${LIT_LOOP_DIR}/litresearch`;
/** An unfinished journal older than this belongs to research the user has moved on from. */
const RESEARCH_STALE_MS = 24 * 60 * 60 * 1000;
/** The start-work continuation hook reads this much of a transcript's tail. */
const TRANSCRIPT_TAIL_BYTES = 2_000_000;
const CONTEXT_ERROR_CODES = new Set(["context_length_exceeded", "context_too_large"]);
const MIN_TITLE_WORDS = 3;

/** The count of a plan's rows or of goals. */
export interface Counts {
	readonly done: number;
	readonly total: number;
	/** Open plan rows with a `BLOCKED:` or `IMPOSSIBLE:` note; left out when there is none. */
	readonly blocked?: number;
}

interface Progress extends Counts {
	readonly next: string | null;
}

/** Where an unfinished research journal stands: the highest wave written and whether verification began. */
interface ResearchProgress {
	readonly wave: number | null;
	readonly verifying: boolean;
}

export interface ParkedWorkSummary {
	readonly parkedCount: number;
	readonly runnableCount: number;
	readonly openUnblocked: number;
	readonly state: "parked" | "approval" | "waiting" | null;
	readonly awaiting: string | null;
}

export interface WorkflowSignals {
	readonly work:
		| (Progress & {
				readonly status: "active" | "paused" | "completed";
				/** The run showed its inbox for this plan state and waits for an answer. */
				readonly waiting?: boolean;
				readonly parked?: ParkedWorkSummary | null;
		  })
		| null;
	readonly goals: Progress | null;
	readonly plan: "drafting" | "published" | null;
	readonly research: ResearchProgress | null;
}

/** The mark in a row's own title; `readRows` knows the one on the lines below it. */
const BLOCKED_ROW_RE = /\b(?:BLOCKED|IMPOSSIBLE)\s*:/iu;

/**
 * Summarize parked steps vs open plan tasks (`H08`).
 * Never marks waiting while an open unblocked task remains.
 */
export function summarizeParkedWork(
	planText: string,
	parked: readonly { readonly id?: unknown; readonly command?: unknown; readonly held?: unknown }[],
): ParkedWorkSummary {
	const openRows = readRows(planText).filter((row) => !row.done);
	const openUnblocked = openRows.filter((row) => !row.held && !BLOCKED_ROW_RE.test(row.label)).length;
	const openBlocked = openRows.length - openUnblocked;
	const runnable = parked.filter((step) => step.held == null);
	const parkedCount = parked.length;
	const runnableCount = runnable.length;
	const firstCmd = runnable[0]?.command;
	const awaiting = typeof firstCmd === "string" && firstCmd.trim() !== "" ? firstCmd.trim() : null;

	let state: ParkedWorkSummary["state"] = null;
	if (openUnblocked > 0) {
		state = parkedCount > 0 ? "parked" : null;
	} else if (openBlocked > 0) {
		state = runnableCount > 0 ? "approval" : "waiting";
	} else if (parkedCount > 0) {
		state = runnableCount > 0 ? "approval" : "waiting";
	}
	return { parkedCount, runnableCount, openUnblocked, state, awaiting };
}

/** What the Stop event says about the host's own continuation state. */
export interface StopContext {
	readonly stopHookActive: boolean;
	readonly transcriptPath: string | null;
	/** False leaves the next task out of the line: the card under it names it, or it belongs to other work. */
	readonly next?: boolean;
}

const NO_SIGNALS: WorkflowSignals = { work: null, goals: null, plan: null, research: null };
const NO_STOP_CONTEXT: StopContext = { stopHookActive: false, transcriptPath: null };

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * True when `path` sits inside `repoRoot` with no symlinked folder between them, so a state read never
 * leaves the workspace through a linked `.litcodex/plans` or similar.
 */
function ownedPath(repoRoot: string, path: string): boolean {
	const rel = relative(repoRoot, dirname(path));
	if (rel === "") return true;
	if (rel.startsWith("..") || isAbsolute(rel)) return false;
	return plainDirs(repoRoot, rel.split(sep).join("/"));
}

/** Parse a small regular file (never a symlink, never behind a symlinked folder); null on any failure. */
function readJson(repoRoot: string, path: string): unknown {
	const text = readText(repoRoot, path);
	if (text === null) return null;
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

function readText(repoRoot: string, path: string): string | null {
	try {
		if (!ownedPath(repoRoot, path)) return null;
		const stat = lstatSync(path);
		if (!stat.isFile() || stat.size > MAX_STATE_BYTES) return null;
		return readFileSync(path, "utf8");
	} catch {
		return null;
	}
}

/**
 * Checkbox rows the way start-work counts them: fenced blocks are skipped, and when the plan has a
 * `## Todos` or `## Final verification wave` section only rows inside those sections count.
 */
export function countPlanRows(markdown: string): Progress {
	const rows = readRows(markdown);
	const blocked = rows.filter((row) => !row.done && row.held).length;
	return {
		done: rows.filter((row) => row.done).length,
		total: rows.length,
		next: rows.find((row) => !row.done)?.label ?? null,
		...(blocked > 0 ? { blocked } : {}),
	};
}

/** The counts of a project-relative plan file; null when it cannot be read or holds no row. */
export function planProgress(repoRoot: string, rel: string): Counts | null {
	if (typeof repoRoot !== "string" || !isAbsolute(repoRoot) || rel.includes("..") || isAbsolute(rel)) return null;
	const text = readText(repoRoot, join(repoRoot, rel));
	if (text === null) return null;
	const { next: _, ...counts } = countPlanRows(text);
	return counts.total > 0 ? counts : null;
}

/** Whether a project-relative plan file has open rows and every one of them is marked as blocked. */
export function planBlocked(repoRoot: string, rel: string): boolean {
	if (!isAbsolute(repoRoot) || rel.includes("..") || isAbsolute(rel)) return false;
	const text = readText(repoRoot, join(repoRoot, rel));
	return text !== null && summarizeParkedWork(text, []).state === "waiting";
}

/** The counted checkbox rows in order, as start-work reads them. */
export function planRows(markdown: string): { readonly done: boolean; readonly label: string }[] {
	return readRows(markdown).map(({ done, label }) => ({ done, label }));
}

/** The rows with `held`, true where start-work reads a note that blocks the row in the lines indented under it. */
function readRows(markdown: string): { done: boolean; label: string; held: boolean }[] {
	const lines = markdown.split(/\r?\n/);
	const visible: string[] = [];
	let fence: { marker: string; length: number } | null = null;
	for (const line of lines) {
		if (fence !== null) {
			const closing = line.match(/^ {0,3}(`+|~+)[ \t]*$/);
			if (closing?.[1]?.[0] === fence.marker && closing[1].length >= fence.length) fence = null;
			continue;
		}
		const opening = line.match(/^ {0,3}(`{3,}|~{3,})/);
		if (opening?.[1] !== undefined) {
			fence = { marker: opening[1][0] ?? "`", length: opening[1].length };
			continue;
		}
		visible.push(line);
	}
	const section = (line: string): boolean | null => {
		if (!line.startsWith("## ") || line.startsWith("### ")) return null;
		const heading = line.slice(3).replace(/\s+/g, " ").trim().toLowerCase();
		return (
			heading === "todos" || heading === "final verification wave" || heading.startsWith("final verification wave ")
		);
	};
	const sectioned = visible.some((line) => section(line) === true);
	let inside = !sectioned;
	const rows: { done: boolean; label: string; held: boolean }[] = [];
	let above: { held: boolean } | null = null;
	for (const line of visible) {
		const heading = section(line);
		if (heading !== null) inside = heading;
		if (!inside) continue;
		const match = line.match(/^- \[([ xX])\] (.*)$/s);
		const label = (match?.[2] ?? "").replace(/\s+/g, " ").trim();
		if (match !== null && label.length > 0) {
			const row = { done: match[1] !== " ", label, held: false };
			rows.push(row);
			above = row;
		} else if (/^\S/u.test(line)) above = null;
		else if (above !== null && heldNote(line) && !/(?:BLOCKED|IMPOSSIBLE):$/u.test(line)) above.held = true;
	}
	return rows;
}

/** One cell per task, at most ten; a partly done plan never draws as full or empty. */
export function progressBar(done: number, total: number): string {
	const cells = Math.min(total, BAR_CELLS);
	let filled = total === 0 ? 0 : Math.round((done / total) * cells);
	if (done > 0 && filled === 0) filled = 1;
	if (done < total && filled === cells) filled = cells - 1;
	return "▰".repeat(filled) + "▱".repeat(cells - filled);
}

/** A path, code span, variable or flag: the first one ends a title, since nothing after it is shown. */
function isTechnical(word: string): boolean {
	return /[/\\`]/u.test(word) || /^--?[\p{L}\d]/u.test(word) || /^\$[\p{L}_{(]/u.test(word) || word.startsWith("~");
}

/**
 * A task title without its row number, cut at the first code span, path, variable or flag and marked
 * with `…`. Deleting those words mid-sentence reads oddly, so the title stops there instead; a title
 * with fewer than three words left before the cut is dropped.
 */
export function safeTitle(label: string): string | null {
	const words = withoutCodes(label)
		.replace(/[\u0000-\u001f\u007f-\u009f\ud800-\udfff]/gu, "")
		.replace(/^(?:F?\d+\.\s+)/iu, "")
		.split(/\s+/u)
		.filter((word) => word.length > 0);
	const cut = words.findIndex(isTechnical);
	if (cut === 0) return null;
	if (cut > 0 && cut < MIN_TITLE_WORDS) return null;
	const title = (cut < 0 ? words : words.slice(0, cut)).join(" ").replace(/[\s,:;(—–-]+$/u, "");
	if (title.length === 0) return null;
	if (title.length > MAX_TITLE) return `${clipped(title, MAX_TITLE - 1)}…`;
	return cut < 0 ? title : `${title} …`;
}

/** The start-work plan this session shows, with its status and text; null when there is none. */
function activeWorkPlan(
	repoRoot: string,
	sessionId: string | null,
): {
	readonly status: "active" | "paused" | "completed";
	readonly text: string;
	readonly waiting: boolean;
	readonly parked: ParkedWorkSummary | null;
} | null {
	const state = readJson(repoRoot, join(repoRoot, ".litcodex/start-work/state.json"));
	if (!isRecord(state) || !isRecord(state["works"])) return null;
	const works = Object.values(state["works"]).filter(isRecord);
	const activeId = state["active_work_id"];
	let work = works.find(
		(entry) => entry["work_id"] === activeId && (entry["status"] === "active" || entry["status"] === "paused"),
	);
	if (work === undefined && sessionId !== null) {
		// A finished plan belongs to the session that ran it, so an old one never shows in a new session.
		const mine = works.filter(
			(entry) =>
				entry["status"] === "completed" &&
				Array.isArray(entry["session_ids"]) &&
				entry["session_ids"].includes(`codex:${sessionId}`),
		);
		const at = (entry: Record<string, unknown>): string => {
			const last = entry["last_transition"];
			return isRecord(last) && typeof last["at"] === "string" ? last["at"] : "";
		};
		work = mine.sort((a, b) => at(b).localeCompare(at(a)))[0];
	}
	if (work === undefined || typeof work["active_plan"] !== "string") return null;
	const file = basename(work["active_plan"]);
	if (!file.endsWith(".md")) return null;
	const text = readText(repoRoot, join(repoRoot, ".litcodex/plans", file));
	if (text === null) return null;
	// An older version's pause at a boundary reads as a running work with that step parked, never as PAUSED.
	const status =
		work["status"] === "paused" && isRecord(work["pending_boundary"])
			? "active"
			: (work["status"] as "active" | "paused" | "completed");
	// The autopilot spends its inbox once per plan state; the plan digest stands in for that state, as in continuingWork.
	const autopilot = readJson(repoRoot, join(repoRoot, ".litcodex/start-work/autopilot.json"));
	const id = work["work_id"];
	const own =
		isRecord(autopilot) && isRecord(autopilot["works"]) && typeof id === "string" ? autopilot["works"][id] : null;
	const budget = isRecord(own) && own["paused"] !== true && isRecord(own["budget"]) ? own["budget"] : null;
	const waiting =
		status === "active" &&
		budget !== null &&
		budget["inbox"] === true &&
		budget["plan"] === createHash("sha256").update(text).digest("hex");
	// The autopilot store keeps a work's parked steps under `steps` (`parkStep` in start-work-continuation).
	const parkedItems = isRecord(own) && Array.isArray(own["steps"]) ? own["steps"].filter(isRecord) : [];
	const summary = status === "completed" ? null : summarizeParkedWork(text, parkedItems);
	const parked = summary !== null && summary.state !== null ? summary : null;
	return { status, text, waiting, parked };
}

/**
 * The plan of this session's newest start-work run when that run is abandoned (ended by itself or by `lit cancel`) and
 * no run is active or paused, else null: the run stage is over, so the card stops showing it on later turns (9.186 c).
 */
export function endedRunPlan(repoRoot: string, sessionId: string | null): string | null {
	if (sessionId === null) return null;
	const state = readJson(repoRoot, join(repoRoot, ".litcodex/start-work/state.json"));
	if (!isRecord(state) || !isRecord(state["works"])) return null;
	const works = Object.values(state["works"]).filter(isRecord);
	if (works.some((entry) => entry["status"] === "active" || entry["status"] === "paused")) return null;
	const at = (entry: Record<string, unknown>): string => {
		const last = entry["last_transition"];
		return isRecord(last) && typeof last["at"] === "string" ? last["at"] : "";
	};
	const newest = works
		.filter((entry) => Array.isArray(entry["session_ids"]) && entry["session_ids"].includes(`codex:${sessionId}`))
		.sort((a, b) => at(b).localeCompare(at(a)))[0];
	return newest?.["status"] === "abandoned" ? String(newest["active_plan"]) : null;
}

/** The plans this session's typed start-work was for, as start-work keeps them, whether or not a run was registered. */
export function typedPlans(repoRoot: string, sessionId: string): string[] {
	const autopilot = readJson(repoRoot, join(repoRoot, ".litcodex/start-work/autopilot.json"));
	const consents = isRecord(autopilot) && isRecord(autopilot["consents"]) ? autopilot["consents"] : {};
	const consent = consents[`codex:${sessionId}`];
	return isRecord(consent) && isRecord(consent["plans"]) ? Object.keys(consent["plans"]) : [];
}

function readWork(repoRoot: string, sessionId: string | null): WorkflowSignals["work"] {
	const plan = activeWorkPlan(repoRoot, sessionId);
	if (plan === null) return null;
	const rows = countPlanRows(plan.text);
	if (rows.total === 0) return null;
	return {
		...rows,
		status: plan.status,
		...(plan.waiting && rows.done < rows.total ? { waiting: true } : {}),
		...(plan.parked !== null ? { parked: plan.parked } : {}),
	};
}

/** The goal records of one lit-loop goals file; null when it has none. */
function goalList(repoRoot: string, path: string): Record<string, unknown>[] | null {
	const plan = readJson(repoRoot, path);
	if (!isRecord(plan) || !Array.isArray(plan["goals"])) return null;
	const goals = plan["goals"].filter(isRecord);
	return goals.length === 0 ? null : goals;
}

function goalProgress(repoRoot: string, path: string): Progress | null {
	const goals = goalList(repoRoot, path);
	if (goals === null) return null;
	const open =
		goals.find((goal) => goal["status"] === "in_progress") ?? goals.find((goal) => goal["status"] === "pending");
	return {
		done: goals.filter((goal) => goal["status"] === "complete").length,
		total: goals.length,
		next: typeof open?.["title"] === "string" ? open["title"] : null,
	};
}

/** For `litcodex sessions`: the plan of the active run this session owns, and its own open lit-loop goal. */
export function sessionWork(repoRoot: string, sessionId: string): { run: string | null; goal: string | null } {
	const id = normalizeSessionId(sessionId);
	if (id === null || !isAbsolute(repoRoot)) return { run: null, goal: null };
	const state = readJson(repoRoot, join(repoRoot, ".litcodex/start-work/state.json"));
	const activeId = isRecord(state) ? state["active_work_id"] : null;
	const work =
		isRecord(state) && isRecord(state["works"]) && typeof activeId === "string" ? state["works"][activeId] : null;
	const owns =
		isRecord(work) &&
		(work["status"] === "active" || work["status"] === "paused") &&
		Array.isArray(work["session_ids"]) &&
		work["session_ids"].includes(`codex:${id}`) &&
		typeof work["active_plan"] === "string";
	const goals = goalProgress(repoRoot, join(repoRoot, LIT_LOOP_DIR, id, LIT_LOOP_GOALS));
	return {
		run: owns ? basename(work["active_plan"] as string) : null,
		goal:
			goals === null || goals.done >= goals.total
				? null
				: `${goals.next ?? "open goal"} (${goals.done}/${goals.total})`,
	};
}

function readGoals(repoRoot: string, sessionId: string | null): Progress | null {
	if (sessionId !== null) {
		const scoped = goalProgress(repoRoot, join(repoRoot, LIT_LOOP_DIR, sessionId, LIT_LOOP_GOALS));
		if (scoped !== null) return scoped;
	}
	const shared = goalProgress(repoRoot, join(repoRoot, LIT_LOOP_DIR, LIT_LOOP_GOALS));
	return shared !== null && shared.done < shared.total ? shared : null;
}

/**
 * True while this session has work that is meant to go on by itself: the project's active start-work run, owned
 * by this session, with an open row, or an open goal in this session's own lit-loop ledger. A pause, a finished
 * plan or another session's run is not. Automatic handoff reads it to decide whether the handoff turn ends.
 */
export function runOrGoalActive(repoRoot: string, sessionId: string): boolean {
	if (typeof repoRoot !== "string" || !isAbsolute(repoRoot)) return false;
	const id = normalizeSessionId(sessionId);
	if (id === null) return false;
	const state = readJson(repoRoot, join(repoRoot, ".litcodex/start-work/state.json"));
	const activeId = isRecord(state) ? state["active_work_id"] : null;
	const work =
		isRecord(state) && isRecord(state["works"]) && typeof activeId === "string" ? state["works"][activeId] : null;
	if (
		isRecord(work) &&
		work["status"] === "active" &&
		Array.isArray(work["session_ids"]) &&
		work["session_ids"].includes(`codex:${id}`) &&
		typeof work["active_plan"] === "string" &&
		basename(work["active_plan"]).endsWith(".md")
	) {
		const text = readText(repoRoot, join(repoRoot, ".litcodex/plans", basename(work["active_plan"])));
		const rows = text === null ? null : countPlanRows(text);
		if (rows !== null && rows.done < rows.total) return true;
	}
	const goals = goalProgress(repoRoot, join(repoRoot, LIT_LOOP_DIR, id, LIT_LOOP_GOALS));
	return goals !== null && goals.done < goals.total;
}

/** One row of the card's checklist: a plan task or a lit-loop goal. */
export interface ChecklistRow {
	readonly state: "done" | "current" | "pending";
	readonly label: string;
}

const MAX_CHECKLIST = 3;

/**
 * At most three rows around the open one: the last finished row, the open row and the next one. With
 * nothing open, the last three finished rows. A label cut down to nothing by `safeTitle` reads `#<n>`.
 */
function checklistWindow(items: readonly { readonly done: boolean; readonly label: string }[], current: number) {
	const start =
		current < 0
			? Math.max(0, items.length - MAX_CHECKLIST)
			: Math.max(0, Math.min(current - 1, items.length - MAX_CHECKLIST));
	return items.slice(start, start + MAX_CHECKLIST).map(
		(item, offset): ChecklistRow => ({
			state: start + offset === current ? "current" : item.done ? "done" : "pending",
			label: safeTitle(item.label) ?? `#${start + offset + 1}`,
		}),
	);
}

/** The checklist under the map: the start-work plan rows, else this session's lit-loop goals; [] when neither. */
export function readChecklist(repoRoot: string, sessionId: string | null): ChecklistRow[] {
	if (typeof repoRoot !== "string" || !isAbsolute(repoRoot)) return [];
	const id = normalizeSessionId(sessionId);
	const plan = activeWorkPlan(repoRoot, id);
	const rows = plan === null ? [] : planRows(plan.text);
	if (rows.length > 0)
		return checklistWindow(
			rows,
			rows.findIndex((row) => !row.done),
		);
	const scoped = id === null ? null : goalList(repoRoot, join(repoRoot, LIT_LOOP_DIR, id, LIT_LOOP_GOALS));
	const goals = scoped ?? goalList(repoRoot, join(repoRoot, LIT_LOOP_DIR, LIT_LOOP_GOALS));
	if (goals === null) return [];
	const items = goals.map((goal) => ({
		done: goal["status"] === "complete",
		label: typeof goal["title"] === "string" ? goal["title"] : "",
	}));
	const running = goals.findIndex((goal) => goal["status"] === "in_progress");
	return checklistWindow(items, running >= 0 ? running : items.findIndex((item) => !item.done));
}

function readPlanRecord(repoRoot: string, sessionId: string | null): WorkflowSignals["plan"] {
	if (sessionId === null) return null;
	const record = readJson(repoRoot, join(repoRoot, ".litcodex/lit-plan", `${sessionId}.json`));
	if (!isRecord(record) || typeof record["satisfied"] !== "boolean") return null;
	return record["satisfied"] ? "published" : "drafting";
}

/** The newest research journal by its last write, with the names of the files in it. */
function newestJournal(repoRoot: string): { readonly files: readonly string[]; readonly mtime: number } | null {
	const root = join(repoRoot, RESEARCH_DIR);
	if (!plainDirs(repoRoot, RESEARCH_DIR)) return null;
	try {
		let newest: { files: string[]; mtime: number } | null = null;
		for (const name of readdirSync(root)) {
			if (name.startsWith(".")) continue;
			const dir = join(root, name);
			if (!lstatSync(dir).isDirectory()) continue;
			const files = readdirSync(dir);
			const mtime = Math.max(statSync(dir).mtimeMs, ...files.map((file) => lstatSync(join(dir, file)).mtimeMs));
			if (newest === null || mtime > newest.mtime) newest = { files, mtime };
		}
		return newest;
	} catch {
		return null;
	}
}

function highestWave(files: readonly string[]): number | null {
	const waves = files.map((name) => name.match(/^wave-(\d+)-/)?.[1]).filter((wave) => wave !== undefined);
	return waves.length === 0 ? null : Math.max(...waves.map(Number));
}

/**
 * Progress of research still under way: the newest journal, unless it already holds `SYNTHESIS.md` or
 * nothing was written to it for a day, in which case a new research starts at decomposition.
 */
function readResearch(repoRoot: string, now: number): ResearchProgress | null {
	const journal = newestJournal(repoRoot);
	if (journal === null || now - journal.mtime > RESEARCH_STALE_MS || journal.files.includes("SYNTHESIS.md")) {
		return null;
	}
	return {
		wave: highestWave(journal.files),
		verifying: journal.files.some((name) => /^verify-.+\.md$/u.test(name)),
	};
}

export function readWorkflowSignals(repoRoot: string, sessionId: string | null, now = Date.now()): WorkflowSignals {
	if (typeof repoRoot !== "string" || !isAbsolute(repoRoot)) return NO_SIGNALS;
	const id = normalizeSessionId(sessionId);
	return {
		work: readWork(repoRoot, id),
		goals: readGoals(repoRoot, id),
		plan: readPlanRecord(repoRoot, id),
		research: readResearch(repoRoot, now),
	};
}

function stageFromState(signals: WorkflowSignals): { index: number; active: boolean } | null {
	if (signals.work?.status === "completed") return { index: 4, active: true };
	if (signals.work !== null || signals.goals !== null) return { index: 2, active: true };
	if (signals.plan === "drafting") return { index: 1, active: true };
	if (signals.plan === "published") return { index: 2, active: false };
	return null;
}

/** One stage of the map, as the text line and the LIT card both draw it. */
export interface MapCell {
	readonly key: string;
	readonly icon: string;
	/** Lowercase stage word for the card. */
	readonly word: string;
	/** `done` ✓, `current` (named in capitals), `partial` (an earlier stage with an open bar) or `pending` ·. */
	readonly state: "done" | "current" | "partial" | "pending";
	/** What the current stage says in capitals; for a done research wave stage, how many waves ran. */
	readonly label: string | null;
	readonly progress: Counts | null;
}

export interface WorkflowMap {
	readonly family: "main" | "research";
	readonly cells: readonly MapCell[];
	/** The next open task or goal title, cut the way the Stop line cuts it. */
	readonly next: string | null;
	/** Set only while the start-work run waits for an answer to its inbox. */
	readonly waiting?: true;
}

function cell(
	key: string,
	icon: string,
	state: MapCell["state"],
	label: string | null = null,
	progress: MapCell["progress"] = null,
	word = key,
): MapCell {
	return { key, icon, word, state, label, progress };
}

/** The research family: decompose › waves (the first, then expansion) › verify › synthesis. */
function researchCells(research: ResearchProgress | null): MapCell[] {
	const pending = (key: string, icon: string): MapCell => cell(key, icon, "pending");
	if (research === null || (research.wave === null && !research.verifying)) {
		return [
			cell("decompose", "🔎", "current", "DECOMPOSE"),
			pending("wave", "🌊"),
			pending("verify", "🔬"),
			pending("synthesis", "🏁"),
		];
	}
	const { wave } = research;
	if (!research.verifying) {
		const label = `WAVE ${wave}${wave !== null && wave > 1 ? " EXPAND" : ""}`;
		return [
			cell("decompose", "🔎", "done"),
			cell("wave", "🌊", "current", label),
			pending("verify", "🔬"),
			pending("synthesis", "🏁"),
		];
	}
	const waves = wave === null ? [] : [cell("wave", "🌊", "done", `${wave} wave${wave === 1 ? "" : "s"}`)];
	return [
		cell("decompose", "🔎", "done"),
		...waves,
		cell("verify", "🔬", "current", "VERIFY"),
		pending("synthesis", "🏁"),
	];
}

/** A stage's count, with the blocked rows where the plan has some. */
function barOf({ done, total, blocked }: Counts): Counts {
	return { done, total, ...(blocked === undefined ? {} : { blocked }) };
}

/** The map as stages, or null when there is nothing true to draw. */
export function workflowMapCells(mode: string | null, signals: WorkflowSignals): WorkflowMap | null {
	const entry = mode === null ? undefined : DISCIPLINE_ENTRY[mode];
	const { work } = signals;
	const progress = work ?? signals.goals;
	const next = progress === null || progress.next === null ? null : safeTitle(progress.next);
	if (entry?.family === "research") return { family: "research", cells: researchCells(signals.research), next: null };
	const position =
		entry === undefined
			? stageFromState(signals)
			: { index: STAGES.findIndex(([stage]) => stage === entry.stage), active: true };
	if (position === null) return null;
	const planKnown = work !== null || signals.plan === "published";
	const workFinished = work !== null && (work.status === "completed" || work.done === work.total);
	const cells: MapCell[] = [];
	STAGES.forEach(([stage, icon, label], index) => {
		if (index > position.index || (index === position.index && !position.active)) {
			cells.push(cell(stage, icon, "pending"));
			return;
		}
		if (index === position.index) {
			const name = stage === "work" && work?.status === "paused" ? "PAUSED" : label;
			const bar = stage === "work" && progress !== null ? barOf(progress) : null;
			cells.push(cell(stage, icon, "current", name, bar));
			return;
		}
		if (stage === "interview" || stage === "plan") {
			if (planKnown) cells.push(cell(stage, icon, "done"));
		} else if (stage === "work") {
			const bar = work === null ? null : barOf(work);
			if (workFinished) cells.push(cell(stage, icon, "done", null, bar));
			else if (work !== null) cells.push(cell(stage, icon, "partial", null, bar));
		} else if (stage === "review" && work?.status === "completed") {
			cells.push(cell(stage, icon, "done"));
		}
	});
	return { family: "main", cells, next, ...(work?.waiting === true ? { waiting: true as const } : {}) };
}

export function mapCellText(item: MapCell): string {
	const name = stageName(item);
	const count = item.progress === null ? "" : ` ${item.progress.done}/${item.progress.total}`;
	switch (item.state) {
		case "pending":
			return `○ ${name}`;
		case "done":
			return `✓ ${name}`;
		case "partial":
			return `◐ ${name}${count}`;
		case "current":
			return `${item.key === "done" ? "✓" : "●"} ${name}${count}`;
	}
}

/** A stage in small words: its own word, and what its label adds (`work paused`, `wave 2 expand`, `2 waves`). */
export function stageName(item: MapCell): string {
	const label = (item.label ?? "").toLowerCase();
	if (label === "" || label === item.word) return item.word;
	return label === "paused" ? `${item.word} paused` : label;
}

/** What stands between two stages of the map line. */
export const MAP_JOIN = " ── ";

/** One map line, or null when there is nothing true to draw. Plain text: words and round marks only. */
export function renderWorkflowMap(mode: string | null, signals: WorkflowSignals): string | null {
	const map = workflowMapCells(mode, signals);
	return map === null ? null : workflowMapText(map);
}

/** The text line for a map already built. */
export function workflowMapText(map: WorkflowMap): string {
	return map.cells.map(mapCellText).join(MAP_JOIN);
}

export function workflowMapLine(repoRoot: string, sessionId: string | null, mode: string | null): string | null {
	return renderWorkflowMap(mode, readWorkflowSignals(repoRoot, sessionId));
}

// ── Turn record: lets the Stop hook tell a LIT turn apart and count what it finished ──

/** A LIT activation: its skill and when it started. */
interface Activation {
	readonly mode: string;
	readonly startedAt: number;
}

interface TurnRecord extends Activation {
	readonly version: 1;
	readonly turnId: string;
	readonly workDone: number | null;
	readonly goalsDone: number | null;
	/** What the last card of this turn showed, as a hash. */
	readonly shown?: string;
	/** Set for a skill called by name without a typed `lit`: the activation before it, which the checks still go by. */
	readonly checks?: Activation | null;
}

function turnPath(repoRoot: string, sessionId: string): string | null {
	const id = normalizeSessionId(sessionId);
	if (id === null || typeof repoRoot !== "string" || !isAbsolute(repoRoot)) return null;
	return join(repoRoot, TURN_DIR, `${id}.json`);
}

/**
 * Remember that this turn is a LIT activation and where its progress started. `unchecked` keeps the checks at the end of
 * the turn on the activation before this one. Never throws.
 */
export function recordWorkflowTurn(
	repoRoot: string,
	sessionId: string,
	turnId: string,
	mode: string,
	now = Date.now(),
	unchecked = false,
): void {
	const path = turnPath(repoRoot, sessionId);
	if (path === null || turnId.length === 0) return;
	const signals = readWorkflowSignals(repoRoot, sessionId);
	const record: TurnRecord = {
		version: 1,
		turnId,
		mode,
		startedAt: now,
		workDone: signals.work?.done ?? null,
		goalsDone: signals.goals?.done ?? null,
		...(unchecked ? { checks: checkedTurn(repoRoot, sessionId) } : {}),
	};
	try {
		if (!plainDirsOrMissing(repoRoot, TURN_DIR)) return;
		mkdirSync(join(repoRoot, TURN_DIR), { recursive: true });
		writeFileAtomic(path, `${JSON.stringify(record)}\n`);
	} catch {
		// Without the record the Stop hook simply stays quiet for this turn.
	}
}

function readActivation(value: unknown): Activation | null {
	if (!isRecord(value) || typeof value["mode"] !== "string" || typeof value["startedAt"] !== "number") return null;
	return { mode: value["mode"], startedAt: value["startedAt"] };
}

function readTurn(repoRoot: string, path: string): TurnRecord | null {
	const record = readJson(repoRoot, path);
	const activation = readActivation(record);
	if (!isRecord(record) || activation === null || record["version"] !== 1 || typeof record["turnId"] !== "string")
		return null;
	const count = (value: unknown): number | null => (typeof value === "number" ? value : null);
	return {
		version: 1,
		turnId: record["turnId"],
		...activation,
		workDone: count(record["workDone"]),
		goalsDone: count(record["goalsDone"]),
		...(typeof record["shown"] === "string" ? { shown: record["shown"] } : {}),
		...("checks" in record ? { checks: readActivation(record["checks"]) } : {}),
	};
}

/** Remember what a card of this turn shows; true when the card before it already showed the same. Never throws. */
export function rememberShown(repoRoot: string, sessionId: string, content: string): boolean {
	const path = turnPath(repoRoot, sessionId);
	const turn = path === null ? null : readTurn(repoRoot, path);
	if (path === null || turn === null) return false;
	const shown = createHash("sha256").update(content).digest("hex");
	if (turn.shown === shown) return true;
	try {
		writeFileAtomic(path, `${JSON.stringify({ ...turn, shown })}\n`);
	} catch {
		// Without the record the next card shows everything again.
	}
	return false;
}

/** The LIT activation this session last recorded: its skill and when it started; null when none. */
export function workflowTurn(repoRoot: string, sessionId: string): Activation | null {
	const path = turnPath(repoRoot, sessionId);
	const turn = path === null ? null : readTurn(repoRoot, path);
	return turn === null ? null : { mode: turn.mode, startedAt: turn.startedAt };
}

/** The activation the checks at the end of a turn go by: a skill called by name without a typed `lit` is passed over. */
export function checkedTurn(repoRoot: string, sessionId: string): Activation | null {
	const path = turnPath(repoRoot, sessionId);
	const turn = path === null ? null : readTurn(repoRoot, path);
	if (turn === null || turn.checks === null) return null;
	const { mode, startedAt } = turn.checks ?? turn;
	return { mode, startedAt };
}

/** Highest wave number in the newest research journal written since `since`, or null. */
function researchWave(repoRoot: string, since: number): number | null {
	const journal = newestJournal(repoRoot);
	return journal === null || journal.mtime < since ? null : highestWave(journal.files);
}

function isContextError(value: unknown): boolean {
	if (!isRecord(value)) return false;
	const error =
		value["type"] === "error"
			? value["error"]
			: value["type"] === "message" && isRecord(value["payload"]) && isRecord(value["payload"]["content"])
				? value["payload"]["content"]["error"]
				: null;
	return isRecord(error) && CONTEXT_ERROR_CODES.has(String(error["code"]));
}

/** A compaction or a later user message: the session went on after the context error. */
function recoversContext(value: unknown): boolean {
	if (!isRecord(value)) return false;
	if (value["type"] === "compacted") return true;
	return value["type"] === "event_msg" && isRecord(value["payload"]) && value["payload"]["type"] === "user_message";
}

/** The transcript check the continuation hook makes: a missing path is clear; an unparsable tail or full context is not. */
function transcriptClear(path: string | null): boolean {
	if (path === null || path.length === 0) return true;
	try {
		const stat = lstatSync(path);
		if (!stat.isFile()) return false;
		const buffer = readFileSync(path);
		const start = Math.max(0, buffer.byteLength - TRANSCRIPT_TAIL_BYTES);
		const lines = buffer.subarray(start).toString("utf8").split(/\r?\n/);
		// The tail starts inside a line.
		if (start > 0) lines.shift();
		let clear = true;
		for (const line of lines) {
			if (line.length === 0) continue;
			const record: unknown = JSON.parse(line);
			if (isContextError(record)) clear = false;
			else if (!clear && recoversContext(record)) clear = true;
		}
		return clear;
	} catch {
		return false;
	}
}

/**
 * The plan start-work will carry on with after this Stop, or null when its continuation hook stays
 * quiet. It repeats that hook's decision read-only (transcript, the one active work this session owns with
 * authority and open rows, a pause, and the autopilot's block budget), so the answer is the same whichever Stop
 * hook the host runs first.
 */
export function continuingWork(
	repoRoot: string,
	sessionId: string,
	turnId: string,
	stop: StopContext,
): Progress | null {
	if (!transcriptClear(stop.transcriptPath)) return null;
	const state = readJson(repoRoot, join(repoRoot, ".litcodex/start-work/state.json"));
	if (!isRecord(state) || !isRecord(state["works"]) || typeof state["active_work_id"] !== "string") return null;
	const owner = `codex:${sessionId}`;
	const owned = Object.entries(state["works"]).filter(
		([id, work]) =>
			isRecord(work) &&
			work["work_id"] === id &&
			work["status"] === "active" &&
			Array.isArray(work["session_ids"]) &&
			work["session_ids"].includes(owner),
	);
	const [entry] = owned;
	if (owned.length !== 1 || entry === undefined || entry[0] !== state["active_work_id"]) return null;
	const work = entry[1] as Record<string, unknown>;
	const plan = work["active_plan"];
	if (!isRecord(work["authority"]) || typeof plan !== "string" || !/^\.litcodex\/plans\/[^/\\]+\.md$/u.test(plan)) {
		return null;
	}
	const text = readText(repoRoot, join(repoRoot, plan));
	if (text === null) return null;
	const rows = planRows(text);
	const done = rows.filter((row) => row.done).length;
	if (rows.length === 0 || done === rows.length) return null;
	// The autopilot blocks at most twice per plan state, then shows its inbox; a repeat Stop in the same turn replays
	// the last answer. The plan digest stands in for its state digest here, which also counts parked steps and lanes.
	const autopilot = readJson(repoRoot, join(repoRoot, ".litcodex/start-work/autopilot.json"));
	const own = isRecord(autopilot) && isRecord(autopilot["works"]) ? autopilot["works"][entry[0]] : undefined;
	if (isRecord(own) && own["paused"] === true) return null;
	const budget = isRecord(own) && isRecord(own["budget"]) ? own["budget"] : null;
	if (budget !== null) {
		const last = budget["last"];
		const digest = createHash("sha256").update(text).digest("hex");
		if (!stop.stopHookActive && budget["turn"] === turnId && typeof last === "string" && last !== "") {
			if (!last.includes('"decision":"block"')) return null;
		} else if (budget["plan"] === digest && typeof budget["blocks"] === "number" && budget["blocks"] >= 2) {
			return null;
		}
	}
	return { done, total: rows.length, next: rows.find((row) => !row.done)?.label ?? null };
}

/** The Stop line of a turn that start-work keeps running starts with this mark; it is not the end of the run. */
export const CONTINUING_MARK = "⏳";

function counted(n: number, unit: string): string {
	return `${n} ${unit}${n === 1 ? "" : "s"} ✓`;
}

/**
 * The Stop line for a LIT turn, or null when this turn was not a LIT activation. At a start-work
 * checkpoint the continuation hook keeps the turn going, so the line says so instead of "turn done".
 * No commands or paths.
 */
export function workflowStopLine(
	repoRoot: string,
	sessionId: string,
	turnId: string,
	stop: StopContext = NO_STOP_CONTEXT,
): string | null {
	const path = turnPath(repoRoot, sessionId);
	if (path === null) return null;
	const turn = readTurn(repoRoot, path);
	if (turn === null || turn.turnId !== turnId) return null;
	const continuing = continuingWork(repoRoot, sessionId, turnId, stop);
	if (continuing !== null) {
		const next = continuing.next === null ? null : safeTitle(continuing.next);
		const status = `${CONTINUING_MARK} ${continuing.done}/${continuing.total} tasks ✓ · continuing`;
		return next === null ? status : `${status} ▸ ${next}`;
	}
	const signals = readWorkflowSignals(repoRoot, sessionId);
	const parts = ["✨ turn done"];
	const progress = signals.work ?? signals.goals;
	if (progress !== null) {
		const unit = signals.work !== null ? "task" : "goal";
		const before = signals.work !== null ? turn.workDone : turn.goalsDone;
		if (before !== null && progress.done > before) parts.push(counted(progress.done - before, unit));
		if (progress.done >= progress.total) parts.push(`all ${progress.total} ${unit}s ✓`);
		else if (stop.next !== false) {
			const next = progress.next === null ? null : safeTitle(progress.next);
			if (next !== null) parts.push(`next ▸ ${next}`);
		}
	}
	if (turn.mode === "litresearch") {
		const wave = researchWave(repoRoot, turn.startedAt);
		if (wave !== null) parts.push(`🌊 wave ${wave}`);
	}
	return parts.join(" · ");
}
