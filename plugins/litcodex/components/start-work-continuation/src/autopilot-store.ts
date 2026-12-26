import { createHash, randomUUID } from "node:crypto";
import {
	closeSync,
	constants,
	fstatSync,
	lstatSync,
	mkdirSync,
	openSync,
	readFileSync,
	readSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";

import { removeJudgedLock } from "./lifecycle-store.js";
import type { Tier } from "./shell-tier.js";

/**
 * The autopilot's own small state beside the lifecycle state: parked commands, the inbox snapshot, the block budget
 * per plan state, the paused flag, a stored check timeout and the typed start-work consents that bind a
 * `Run charter:`. The lifecycle store stays the authority for a run's status; this file only remembers what the
 * guard parked and what the user was shown. Only the hooks write it, under its own lock, by atomic rename.
 */
export const MAX_B_STEPS = 32;
export const MAX_X_STEPS = 16;
export const MAX_HELD_STEPS = 32;
export const MAX_REFUSED = 64;
export const MAX_OFFERED = 64;
const MAX_FILE_BYTES = 512_000;
const LOCK_STALE_MS = 10_000;
const LOCK_ATTEMPTS = 40;
/** How often a change is made again because another caller took this one's lock over in between. */
const LOST_LOCK_ATTEMPTS = 5;
/** A parked step nobody asked for again in this long belongs to work that moved on: it expires on load. */
export const PARKED_STEP_TTL_MS = 12 * 60 * 60 * 1000;

export interface ParkedStep {
	readonly id: string;
	readonly command: string;
	readonly cwd: string;
	readonly tier: Tier;
	readonly held: string | null;
	readonly outward: boolean;
	/** The next open row when it was parked, or null when every row was ticked. */
	readonly row: string | null;
	readonly parked_at: string;
	/** When the model last ran the same command again and the guard counted one more ask. */
	readonly last_seen?: string;
	/** The Codex turn that parked it; a failed replay holds back only the later steps of the same turn. */
	readonly turn?: string;
	readonly asked: number;
	readonly last_result?: string;
	/** The files the step names as they were when it parked; an answer drops the step when one changed since. */
	readonly targets?: readonly ParkedTarget[];
	/** When it was parked again because one of `targets` had changed: only a list drawn after that shows this step. */
	readonly renewed_at?: string;
}

/** A file a parked step names: its size and change time then, or `absent` for a destination not there yet. */
export interface ParkedTarget {
	readonly path: string;
	readonly size?: number;
	readonly mtime_ms?: number;
	readonly absent?: true;
}

export interface SnapshotStep {
	readonly id: string;
	readonly command: string;
	readonly cwd: string;
	readonly tier: Tier;
	/** For a `git push` or `git tag`: a digest of the refs and remote settings it would use, when the list was drawn. */
	readonly refs?: string;
}

export interface Snapshot {
	readonly list_id: string;
	readonly steps: readonly SnapshotStep[];
	/** Every step parked when the list was drawn, so an answer can tell a step parked after it. */
	readonly parked_ids?: readonly string[];
	/** When the list was drawn; an answer to an older list than 30 minutes shows it again, unless it is unchanged. */
	readonly shown_at?: string;
}

export interface Budget {
	readonly state: string;
	readonly blocks: number;
	readonly inbox: boolean;
	readonly turn: string | null;
	readonly last: string;
	/** sha256 of the plan text at the last spend, so the LIT card line can tell an unchanged plan without the state digest. */
	readonly plan?: string;
}

export interface WorkAutopilot {
	readonly session: string;
	readonly steps: readonly ParkedStep[];
	readonly refused: readonly { readonly command: string; readonly cwd: string }[];
	readonly snapshot: Snapshot | null;
	readonly budget: Budget | null;
	readonly paused: boolean;
	/** The last Done-when check that did not pass: it timed out (`timeout`) or exited non-zero (`fail`). */
	readonly check: { readonly state: string; readonly turn: string; readonly outcome: "timeout" | "fail" } | null;
	readonly overflow: number;
	/** How many parked steps expired unanswered after `PARKED_STEP_TTL_MS`. */
	readonly expired?: number;
	/** Rows whose parked step an approved replay ran; the Stop driver tells the model to clear their BLOCKED line. */
	readonly released?: readonly { readonly row: string; readonly command: string }[];
	/** Local file steps (`touch`, `mkdir`, `cp`, `mv` inside the grants) the guard let run without asking, newest last. */
	readonly unasked?: readonly UnaskedStep[];
	/** The mode the run started in; absent means `ask`. Only `zero-touch` with a good `restore_point` skips the parking. */
	readonly autonomy?: "zero-touch" | "ask";
	/** Said once when zero-touch was asked for but the run fell back to `ask`. */
	readonly autonomy_note?: string;
	/** The snapshot taken at the start of a zero-touch run, or why none could be taken. */
	readonly restore_point?: RestorePoint;
	/** The clock was seen before the run's start, so it was set back: no file counts as older than the run any more. */
	readonly clock_back?: true;
	/** Calls the zero-touch denylist refused, newest last. They are listed in the end report, never parked. */
	readonly skipped_steps?: readonly SkippedStep[];
	/** Rows already offered lit-crucible's mid-run check by the second nudge, so each row is offered it once. */
	readonly crucible_offered?: readonly string[];
	/** Set when the run closed by itself with rows left. */
	readonly ended?: { readonly at: string; readonly done: number; readonly total: number };
}

export type RestorePoint =
	| {
			readonly ok: true;
			readonly ref: string;
			readonly commit: string;
			readonly files: number;
			readonly bytes: number;
			readonly taken_at: string;
			/** The folder that was recorded; `restore` writes back into it. */
			readonly project?: string;
			/** Folders of a project over the limits that the snapshot does not hold; absent in a run an older version began. */
			readonly left_out?: readonly string[];
			/** Folders of files over 5 MB, when only leaving those files out made the project fit. */
			readonly large_in?: readonly string[];
	  }
	| { readonly ok: false; readonly reason: string };

export interface SkippedStep {
	readonly command: string;
	readonly cwd: string;
	readonly rule: string;
	readonly tool: string;
	readonly row: string | null;
	readonly at: string;
	readonly hits: number;
	readonly last_seen?: string;
}

export const MAX_SKIPPED_STEPS = 64;

export interface UnaskedStep {
	readonly command: string;
	readonly cwd: string;
	readonly at: string;
}

export const MAX_UNASKED = 32;

/** Log a step that ran without asking; the oldest entries go once the log holds `MAX_UNASKED`. */
export function logUnasked(work: WorkAutopilot, step: UnaskedStep): WorkAutopilot {
	return { ...work, unasked: [...(work.unasked ?? []), step].slice(-MAX_UNASKED) };
}

export interface Consent {
	readonly plans: Readonly<Record<string, string>>;
	readonly at: string;
}

export interface AutopilotFile {
	readonly version: 1;
	readonly works: Readonly<Record<string, WorkAutopilot>>;
	readonly consents: Readonly<Record<string, Consent>>;
}

const EMPTY: AutopilotFile = { version: 1, works: {}, consents: {} };

export function autopilotPathFor(root: string): string {
	return join(root, ".litcodex", "start-work", "autopilot.json");
}

export function emptyWork(session: string): WorkAutopilot {
	return { session, steps: [], refused: [], snapshot: null, budget: null, paused: false, check: null, overflow: 0 };
}

/** The file as stored, or an empty one when it is missing, too large, a link or unreadable. */
export function readAutopilot(root: string): AutopilotFile {
	const path = autopilotPathFor(root);
	const noFollow = typeof constants.O_NOFOLLOW === "number" ? constants.O_NOFOLLOW : 0;
	let fd: number | undefined;
	try {
		if (lstatSync(path).isSymbolicLink()) return EMPTY;
		fd = openSync(path, constants.O_RDONLY | noFollow);
		const stat = fstatSync(fd);
		if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return EMPTY;
		const buffer = Buffer.alloc(stat.size);
		const read = readSync(fd, buffer, 0, stat.size, 0);
		return normalize(JSON.parse(buffer.subarray(0, read).toString("utf8")));
	} catch {
		return EMPTY;
	} finally {
		if (fd !== undefined) closeSync(fd);
	}
}

export function workOf(file: AutopilotFile, workId: string, session: string): WorkAutopilot {
	return file.works[workId] ?? emptyWork(session);
}

/**
 * Read, change and write the file under its lock. `change` returns the next file, or null to write nothing. It must not
 * act outside the file: when this caller was so slow that another one took its lock over, nothing is written and
 * `change` runs again on the newest file.
 */
export function updateAutopilot<T>(
	root: string,
	change: (file: AutopilotFile) => { readonly next: AutopilotFile | null; readonly result: T },
): T {
	const dir = join(root, ".litcodex", "start-work");
	mkdirSync(dir, { recursive: true, mode: 0o700 });
	const lock = `${autopilotPathFor(root)}.lock`;
	for (let attempt = 0; attempt < LOST_LOCK_ATTEMPTS; attempt += 1) {
		const token = acquire(lock);
		try {
			const { next, result } = change(readAutopilot(root));
			if (next === null) return result;
			const body = `${JSON.stringify(next)}\n`;
			if (Buffer.byteLength(body) > MAX_FILE_BYTES) throw new Error("autopilot state would exceed its size cap");
			const temp = `${autopilotPathFor(root)}.${randomUUID()}.tmp`;
			writeFileSync(temp, body, { mode: 0o600, flag: "wx" });
			if (holds(lock, token)) {
				renameSync(temp, autopilotPathFor(root));
				return result;
			}
			rmSync(temp, { force: true });
		} finally {
			if (holds(lock, token)) rmSync(lock, { force: true });
		}
	}
	throw new Error("autopilot state lock is busy");
}

export function withWork(file: AutopilotFile, workId: string, work: WorkAutopilot): AutopilotFile {
	return { ...file, works: { ...file.works, [workId]: work } };
}

/**
 * Park `step`, or count one more ask when the same command in the same folder is already parked. When a file it names
 * changed since, the parked step takes the file as it is now, and the next answer shows it before anything runs.
 */
export function parkStep(
	work: WorkAutopilot,
	step: Omit<ParkedStep, "id" | "asked" | "parked_at">,
	at: string,
): { readonly work: WorkAutopilot; readonly outcome: "parked" | "again" | "full"; readonly asked: number } {
	const same = work.steps.find((item) => item.command === step.command && item.cwd === step.cwd);
	if (same !== undefined) {
		const asked = same.asked + 1;
		const { last_result: _, ...rest } = same;
		const again: ParkedStep =
			step.targets === undefined || JSON.stringify(step.targets) === JSON.stringify(same.targets)
				? { ...same, asked, last_seen: at }
				: { ...rest, asked, last_seen: at, targets: step.targets, renewed_at: new Date().toISOString() };
		return {
			work: { ...work, steps: work.steps.map((item) => (item === same ? again : item)) },
			outcome: "again",
			asked,
		};
	}
	// A held step never runs from the list, so it has its own ceiling and never takes a runnable step's place.
	const count =
		step.held === null
			? work.steps.filter((item) => item.held === null && item.tier === step.tier).length
			: work.steps.filter((item) => item.held !== null).length;
	const cap = step.held !== null ? MAX_HELD_STEPS : step.tier === "B" ? MAX_B_STEPS : MAX_X_STEPS;
	if (count >= cap) {
		return { work: { ...work, overflow: work.overflow + 1 }, outcome: "full", asked: 1 };
	}
	const id = `p-${createHash("sha256").update(`${step.cwd}\0${step.command}\0${at}`).digest("hex").slice(0, 12)}`;
	return {
		work: { ...work, steps: [...work.steps, { ...step, id, asked: 1, parked_at: at }] },
		outcome: "parked",
		asked: 1,
	};
}

/** Takes the lock and returns the token written into it. */
function acquire(lock: string): string {
	const token = `${process.pid} ${randomUUID()}`;
	for (let attempt = 0; attempt < LOCK_ATTEMPTS; attempt += 1) {
		try {
			writeFileSync(lock, token, { mode: 0o600, flag: "wx" });
			return token;
		} catch (error) {
			if (!(error instanceof Error) || (error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
			try {
				const seen = lstatSync(lock, { bigint: true });
				if (seen.isFile() && Date.now() - Number(seen.mtimeMs) > LOCK_STALE_MS)
					removeJudgedLock(lock, (now) => now.ino === seen.ino && now.mtimeNs === seen.mtimeNs);
			} catch {
				// The holder just released it, or another caller is taking it over.
			}
			Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
		}
	}
	throw new Error("autopilot state lock is busy");
}

/** Whether the lock still carries this caller's token. */
function holds(lock: string, token: string): boolean {
	try {
		return readFileSync(lock, "utf8") === token;
	} catch {
		return false;
	}
}

function normalize(value: unknown): AutopilotFile {
	if (!isRecord(value) || value["version"] !== 1) return EMPTY;
	const works: Record<string, WorkAutopilot> = {};
	if (isRecord(value["works"])) {
		for (const [id, raw] of Object.entries(value["works"])) {
			const work = normalizeWork(raw);
			if (work !== null) works[id] = work;
		}
	}
	const consents: Record<string, Consent> = {};
	if (isRecord(value["consents"])) {
		for (const [session, raw] of Object.entries(value["consents"])) {
			if (!isRecord(raw) || !isRecord(raw["plans"]) || typeof raw["at"] !== "string") continue;
			const plans: Record<string, string> = {};
			for (const [plan, digest] of Object.entries(raw["plans"]))
				if (typeof digest === "string") plans[plan] = digest;
			consents[session] = { plans, at: raw["at"] };
		}
	}
	return { version: 1, works, consents };
}

function normalizeWork(value: unknown): WorkAutopilot | null {
	if (!isRecord(value) || typeof value["session"] !== "string") return null;
	const stored = Array.isArray(value["steps"]) ? value["steps"].filter(isStep) : [];
	// Answered days later, an old step would run against a changed tree; it expires and frees its slot instead.
	const cutoff = Date.now() - PARKED_STEP_TTL_MS;
	const steps = stored.filter((step) => !(Date.parse(step.last_seen ?? step.parked_at) < cutoff));
	const expired = (typeof value["expired"] === "number" ? value["expired"] : 0) + stored.length - steps.length;
	const refused = Array.isArray(value["refused"])
		? value["refused"].filter(
				(item): item is { command: string; cwd: string } =>
					isRecord(item) && typeof item["command"] === "string" && typeof item["cwd"] === "string",
			)
		: [];
	const snapshot = isSnapshot(value["snapshot"]) ? value["snapshot"] : null;
	const budget = isBudget(value["budget"]) ? value["budget"] : null;
	const check =
		isRecord(value["check"]) &&
		typeof value["check"]["state"] === "string" &&
		typeof value["check"]["turn"] === "string" &&
		(value["check"]["outcome"] === "timeout" || value["check"]["outcome"] === "fail")
			? {
					state: value["check"]["state"],
					turn: value["check"]["turn"],
					outcome: value["check"]["outcome"] === "fail" ? ("fail" as const) : ("timeout" as const),
				}
			: null;
	return {
		session: value["session"],
		steps,
		refused,
		snapshot,
		budget,
		paused: value["paused"] === true,
		check,
		overflow: typeof value["overflow"] === "number" ? value["overflow"] : 0,
		...(expired > 0 ? { expired } : {}),
		released: Array.isArray(value["released"])
			? value["released"]
					.filter(
						(item): item is { row: string; command: string } =>
							isRecord(item) && typeof item["row"] === "string" && typeof item["command"] === "string",
					)
					.slice(0, 32)
			: [],
		unasked: Array.isArray(value["unasked"])
			? value["unasked"]
					.filter(
						(item): item is UnaskedStep =>
							isRecord(item) &&
							typeof item["command"] === "string" &&
							typeof item["cwd"] === "string" &&
							typeof item["at"] === "string",
					)
					.slice(-MAX_UNASKED)
			: [],
		...(value["autonomy"] === "zero-touch" || value["autonomy"] === "ask" ? { autonomy: value["autonomy"] } : {}),
		...(typeof value["autonomy_note"] === "string" ? { autonomy_note: value["autonomy_note"] } : {}),
		...(isRestorePoint(value["restore_point"]) ? { restore_point: value["restore_point"] } : {}),
		...(value["clock_back"] === true ? { clock_back: true as const } : {}),
		...(Array.isArray(value["skipped_steps"])
			? { skipped_steps: value["skipped_steps"].filter(isSkipped).slice(-MAX_SKIPPED_STEPS) }
			: {}),
		...(Array.isArray(value["crucible_offered"])
			? {
					crucible_offered: value["crucible_offered"]
						.filter((row): row is string => typeof row === "string")
						.slice(-MAX_OFFERED),
				}
			: {}),
		...(isEnded(value["ended"]) ? { ended: value["ended"] } : {}),
	};
}

function isRestorePoint(value: unknown): value is RestorePoint {
	if (!isRecord(value)) return false;
	if (value["ok"] === false) return typeof value["reason"] === "string";
	return (
		value["ok"] === true &&
		typeof value["ref"] === "string" &&
		typeof value["commit"] === "string" &&
		typeof value["files"] === "number" &&
		typeof value["bytes"] === "number" &&
		typeof value["taken_at"] === "string" &&
		[value["left_out"], value["large_in"]].every(
			(dirs) => dirs === undefined || (Array.isArray(dirs) && dirs.every((dir) => typeof dir === "string")),
		)
	);
}

function isSkipped(value: unknown): value is SkippedStep {
	return (
		isRecord(value) &&
		typeof value["command"] === "string" &&
		typeof value["cwd"] === "string" &&
		typeof value["rule"] === "string" &&
		typeof value["tool"] === "string" &&
		(value["row"] === null || typeof value["row"] === "string") &&
		typeof value["at"] === "string" &&
		typeof value["hits"] === "number"
	);
}

function isEnded(value: unknown): value is { at: string; done: number; total: number } {
	return (
		isRecord(value) &&
		typeof value["at"] === "string" &&
		typeof value["done"] === "number" &&
		typeof value["total"] === "number"
	);
}

function isStep(value: unknown): value is ParkedStep {
	return (
		isRecord(value) &&
		typeof value["id"] === "string" &&
		typeof value["command"] === "string" &&
		typeof value["cwd"] === "string" &&
		(value["tier"] === "B" || value["tier"] === "X") &&
		(value["held"] === null || typeof value["held"] === "string") &&
		typeof value["outward"] === "boolean" &&
		(value["row"] === null || typeof value["row"] === "string") &&
		typeof value["parked_at"] === "string" &&
		typeof value["asked"] === "number" &&
		(value["last_seen"] === undefined || typeof value["last_seen"] === "string") &&
		(value["turn"] === undefined || typeof value["turn"] === "string") &&
		(value["renewed_at"] === undefined || typeof value["renewed_at"] === "string") &&
		(value["targets"] === undefined || (Array.isArray(value["targets"]) && value["targets"].every(isTarget)))
	);
}

function isTarget(value: unknown): value is ParkedTarget {
	return (
		isRecord(value) &&
		typeof value["path"] === "string" &&
		(value["absent"] === true ||
			(typeof value["size"] === "number" && typeof value["mtime_ms"] === "number" && value["absent"] === undefined))
	);
}

function isSnapshot(value: unknown): value is Snapshot {
	return (
		isRecord(value) &&
		typeof value["list_id"] === "string" &&
		Array.isArray(value["steps"]) &&
		value["steps"].every(
			(step) =>
				isRecord(step) &&
				typeof step["id"] === "string" &&
				typeof step["command"] === "string" &&
				typeof step["cwd"] === "string" &&
				(step["tier"] === "B" || step["tier"] === "X") &&
				(step["refs"] === undefined || typeof step["refs"] === "string"),
		) &&
		(value["parked_ids"] === undefined ||
			(Array.isArray(value["parked_ids"]) && value["parked_ids"].every((id) => typeof id === "string"))) &&
		(value["shown_at"] === undefined || typeof value["shown_at"] === "string")
	);
}

function isBudget(value: unknown): value is Budget {
	return (
		isRecord(value) &&
		typeof value["state"] === "string" &&
		typeof value["blocks"] === "number" &&
		typeof value["inbox"] === "boolean" &&
		(value["turn"] === null || typeof value["turn"] === "string") &&
		typeof value["last"] === "string"
	);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
