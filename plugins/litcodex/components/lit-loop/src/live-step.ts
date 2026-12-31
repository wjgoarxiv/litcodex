// src/live-step.ts — the live step and the per-thread pointer the LIT card reads.
//
// Two small owned records. The live step lives in the workspace (`.litcodex/live-step/<session>.json`)
// and names the tool that is running now; the catch-all PreToolUse hook writes it and PostToolUse
// clears it. It also says whether the turn is still open: a LIT prompt opens it and Stop closes it, so
// the card can tell a model that is thinking between tools from one that has answered and waits. The pointer lives in the Codex home the hook sees (`litcodex/lit-loop/threads/<session>.json`)
// and maps a session id, which the desktop app also sends as its thread id, to the hook's `cwd`, because
// the card server is started in the plugin folder and learns nothing else about the thread. The pointer
// also keeps when the newest card of the thread opened, so an older card can fold itself away. Every write
// is atomic, skips symlinked folders and never throws; every read is size-capped and refuses symlinks.

import { randomBytes } from "node:crypto";
import {
	closeSync,
	constants,
	fstatSync,
	lstatSync,
	mkdirSync,
	openSync,
	readdirSync,
	readSync,
	realpathSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { basename, isAbsolute, join } from "node:path";
import { clipped } from "./control-chars.js";
import { normalizeSessionId } from "./state-paths.js";

const LIVE_STEP_DIR = ".litcodex/live-step";
const POINTER_DIR = "litcodex/lit-loop/threads";
const MAX_RECORD_BYTES = 4_096;
const MAX_TOOL_LABEL = 64;

export interface LiveStep {
	readonly tool: string | null;
	readonly toolUseId: string | null;
	readonly startedAt: number | null;
	readonly endedAt: number | null;
	readonly turnStartedAt: number | null;
	readonly turnEndedAt: number | null;
	/** The tool that finished last in this turn; most steps end between two card polls. */
	readonly lastTool: string | null;
	/** Why the session waits on the user: "question", "blocked", or null (no reason detected). */
	readonly waitReason?: string | null;
}

export interface ThreadPointer {
	readonly cwd: string;
	readonly updatedAt: number;
	readonly cardOfferedAt: number | null;
	/** When the `lit_card` tool last opened a card in this thread; the newest card is the live one. */
	readonly cardOpenedAt: number | null;
}

export interface ToolRef {
	readonly tool: string;
	readonly toolUseId: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

const NO_FOLLOW = constants.O_NOFOLLOW ?? 0;
const NON_BLOCK = constants.O_NONBLOCK ?? 0;

/**
 * Open a regular file for reading, or return null. The type is checked before the open, so a symlink,
 * a named pipe or a device is never opened (opening a pipe would wait for a writer and freeze a hook);
 * the open itself refuses a symlink swapped in since, and callers check the type again with `fstat`.
 */
export function openRegularFile(path: string): number | null {
	try {
		const stat = lstatSync(path, { throwIfNoEntry: false });
		if (stat === undefined || !stat.isFile()) return null;
		return openSync(path, constants.O_RDONLY | NO_FOLLOW | NON_BLOCK);
	} catch {
		return null;
	}
}

/** Parse a small regular file opened without following a symlink; null on any failure. */
export function readSmallJson(path: string, maxBytes = MAX_RECORD_BYTES): unknown {
	let fd: number | null = null;
	try {
		fd = openRegularFile(path);
		if (fd === null) return null;
		const stat = fstatSync(fd);
		if (!stat.isFile() || stat.size > maxBytes) return null;
		const buffer = Buffer.alloc(stat.size);
		const read = readSync(fd, buffer, 0, stat.size, 0);
		return JSON.parse(buffer.subarray(0, read).toString("utf8"));
	} catch {
		return null;
	} finally {
		if (fd !== null) closeSync(fd);
	}
}

/** True when `path` is missing or a real directory; a symlink or a file in its place is refused. */
function plainDirOrMissing(path: string): boolean {
	try {
		return lstatSync(path).isDirectory();
	} catch (error) {
		return (error as NodeJS.ErrnoException).code === "ENOENT";
	}
}

/** True when every folder of `rel` under `base` is missing or a real directory (no symlink on the way). */
export function plainDirsOrMissing(base: string, rel: string): boolean {
	let dir = base;
	for (const part of rel.split("/")) {
		dir = join(dir, part);
		if (!plainDirOrMissing(dir)) return false;
	}
	return true;
}

/**
 * `<CODEX_HOME>/litcodex` as the real folder it is: itself, or the target when it is a link to a folder of the same
 * user, as when a second Codex home shares the first one's. Null when it is anything else; nothing below may be a link.
 */
function homeRoot(home: string): string | null {
	const root = join(home, "litcodex");
	try {
		if (lstatSync(root, { throwIfNoEntry: false })?.isSymbolicLink() !== true) return root;
		const target = realpathSync(root);
		const stat = lstatSync(target);
		return process.getuid === undefined || stat.uid === process.getuid() ? target : null;
	} catch {
		return null;
	}
}

/** `plainDirsOrMissing` for a path that starts with `litcodex/` under a Codex home (see `homeRoot`). */
export function homeDirsOrMissing(home: string, rel: string): boolean {
	const root = homeRoot(home);
	return root !== null && plainDirOrMissing(root) && plainDirsOrMissing(root, rel.slice("litcodex/".length));
}

/** Write `value` as JSON through a temp file and a rename, inside `dir` under `base`; false when it was not written. Never throws. */
function writeRecord(
	base: string,
	rel: string,
	name: string,
	value: unknown,
	allowed = plainDirsOrMissing,
	mode?: number,
): boolean {
	try {
		if (!allowed(base, rel)) return false;
		const dir = join(base, rel);
		mkdirSync(dir, { recursive: true });
		writeFileAtomic(join(dir, name), `${JSON.stringify(value)}\n`, mode);
		return true;
	} catch {
		// The card shows the last good record; a hook never fails because of it.
		return false;
	}
}

/** A record only its owner may read, in the `litcodex/…` folder `rel` of a Codex home; false when it was not written. */
export function writeHomeRecord(home: string, rel: string, name: string, value: unknown): boolean {
	return writeRecord(home, rel, name, value, homeDirsOrMissing, 0o600);
}

const LOCK_WAIT_MS = 300;
const LOCK_STALE_MS = 2_000;

/** Hold `<path>.lock` for `work`; one that a killed hook left is taken over. Throws when it stays taken. */
function withLock(path: string, work: () => void): void {
	const lock = `${path}.lock`;
	const until = Date.now() + LOCK_WAIT_MS;
	for (;;) {
		try {
			closeSync(openSync(lock, "wx", 0o600));
			break;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "EEXIST" || Date.now() > until) throw error;
			const held = lstatSync(lock, { throwIfNoEntry: false });
			if (held !== undefined && Date.now() - held.mtimeMs > LOCK_STALE_MS) rmSync(lock, { force: true });
			else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
		}
	}
	try {
		work();
	} finally {
		rmSync(lock, { force: true });
	}
}

/**
 * Replace a record only its owner may read by `change(what it holds)`, one hook at a time: hooks of a chat and its helpers
 * run side by side. A null answer leaves the file alone. Throws when it cannot.
 */
export function changeHomeRecord(
	home: string,
	rel: string,
	name: string,
	maxBytes: number,
	change: (record: unknown) => unknown,
): void {
	if (!homeDirsOrMissing(home, rel)) return;
	const path = join(home, rel, name);
	mkdirSync(join(home, rel), { recursive: true });
	withLock(path, () => {
		const next = change(readSmallJson(path, maxBytes));
		if (next !== null) writeHomeRecord(home, rel, name, next);
	});
}

/** Remove the plain `.json` files in the `litcodex/…` folder `rel` that nobody wrote for `maxAgeMs`. Never throws. */
export function sweepHomeRecords(home: string, rel: string, maxAgeMs: number, now = Date.now()): void {
	try {
		if (!homeDirsOrMissing(home, rel)) return;
		const dir = join(home, rel);
		for (const name of readdirSync(dir)) {
			if (!name.endsWith(".json")) continue;
			const stat = lstatSync(join(dir, name), { throwIfNoEntry: false });
			if (stat?.isFile() === true && now - stat.mtimeMs > maxAgeMs) rmSync(join(dir, name), { force: true });
		}
	} catch {
		// No folder yet, or not ours to read.
	}
}

/**
 * Write `text` to `path` through a new temp file beside it and a rename. The temp name is random and
 * opened exclusively, so a file or symlink planted at a guessable name is never written through.
 */
export function writeFileAtomic(path: string, text: string, mode = 0o666): void {
	const tmp = `${path}.${process.pid}.${randomBytes(8).toString("hex")}.tmp`;
	try {
		writeFileSync(tmp, text, { flag: "wx", mode });
		renameSync(tmp, path);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "EEXIST") rmSync(tmp, { force: true });
		throw error;
	}
}

/** A printable tool label of at most 64 characters. */
function toolLabel(tool: string): string {
	const clean = tool.replace(/[\u0000-\u001f\u007f-\u009f]/gu, "").trim();
	return clean.length > MAX_TOOL_LABEL ? `${clipped(clean, MAX_TOOL_LABEL - 1)}…` : clean;
}

export function liveStepPath(repoRoot: string, sessionId: string): string | null {
	const id = normalizeSessionId(sessionId);
	if (id === null || typeof repoRoot !== "string" || !isAbsolute(repoRoot)) return null;
	return join(repoRoot, LIVE_STEP_DIR, `${id}.json`);
}

/** True when every folder of `rel` under `base` is a real directory (no symlink on the way). */
export function plainDirs(base: string, rel: string): boolean {
	let dir = base;
	for (const part of rel.split("/")) {
		dir = join(dir, part);
		try {
			if (!lstatSync(dir).isDirectory()) return false;
		} catch {
			return false;
		}
	}
	return true;
}

export function readLiveStep(repoRoot: string, sessionId: string): LiveStep | null {
	const path = liveStepPath(repoRoot, sessionId);
	if (path === null || !plainDirs(repoRoot, LIVE_STEP_DIR)) return null;
	const record = readSmallJson(path);
	if (!isRecord(record) || record["version"] !== 1) return null;
	const text = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);
	const time = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
	const waitReason = text(record["waitReason"]);
	return {
		tool: text(record["tool"]),
		toolUseId: text(record["toolUseId"]),
		startedAt: time(record["startedAt"]),
		endedAt: time(record["endedAt"]),
		turnStartedAt: time(record["turnStartedAt"]),
		turnEndedAt: time(record["turnEndedAt"]),
		lastTool: text(record["lastTool"]),
		...(waitReason !== null ? { waitReason } : {}),
	};
}

function writeLiveStep(repoRoot: string, path: string, step: LiveStep): void {
	writeRecord(repoRoot, LIVE_STEP_DIR, basename(path), { version: 1, ...step });
}

/** A tool step older than this never ended cleanly, so it no longer counts as running. */
const STALE_STEP_MS = 30 * 60 * 1000;

/**
 * Open a turn: a LIT prompt arrived, so the model is working until Stop says otherwise. A tool that is
 * still running (a message typed while it runs) keeps its step.
 */
export function recordTurnStart(repoRoot: string, sessionId: string, now = Date.now()): void {
	const path = liveStepPath(repoRoot, sessionId);
	if (path === null) return;
	const current = readLiveStep(repoRoot, sessionId);
	const running =
		current !== null && current.tool !== null && current.startedAt !== null && now - current.startedAt < STALE_STEP_MS
			? current
			: null;
	writeLiveStep(repoRoot, path, {
		tool: running?.tool ?? null,
		toolUseId: running?.toolUseId ?? null,
		startedAt: running?.startedAt ?? null,
		endedAt: null,
		turnStartedAt: now,
		turnEndedAt: null,
		lastTool: null,
	});
}

export function recordLiveStepStart(repoRoot: string, sessionId: string, ref: ToolRef, now = Date.now()): void {
	const path = liveStepPath(repoRoot, sessionId);
	const tool = toolLabel(ref.tool);
	if (path === null || tool === "") return;
	const current = readLiveStep(repoRoot, sessionId);
	writeLiveStep(repoRoot, path, {
		tool,
		toolUseId: ref.toolUseId,
		startedAt: now,
		endedAt: null,
		turnStartedAt: current?.turnStartedAt ?? null,
		turnEndedAt: null,
		lastTool: current?.lastTool ?? null,
	});
}

/** Clear the step when this call is the one shown; a newer parallel call keeps its record. */
export function recordLiveStepEnd(repoRoot: string, sessionId: string, ref: ToolRef, now = Date.now()): void {
	const path = liveStepPath(repoRoot, sessionId);
	if (path === null) return;
	const current = readLiveStep(repoRoot, sessionId);
	if (current === null) return;
	if (current.tool !== null) {
		const same =
			current.toolUseId !== null && ref.toolUseId !== null
				? current.toolUseId === ref.toolUseId
				: current.tool === toolLabel(ref.tool);
		if (!same) return;
	}
	writeLiveStep(repoRoot, path, {
		tool: null,
		toolUseId: null,
		startedAt: null,
		endedAt: now,
		turnStartedAt: current.turnStartedAt,
		turnEndedAt: current.turnEndedAt,
		lastTool: toolLabel(ref.tool) || current.lastTool,
	});
}

/**
 * End whatever step this session still shows, since no tool runs once Stop fires, and close the turn
 * unless a Stop guard is sending the model back to work (`closeTurn` false).
 */
export function endLiveStep(
	repoRoot: string,
	sessionId: string,
	now = Date.now(),
	closeTurn = true,
	waitReason?: string | null,
): void {
	const path = liveStepPath(repoRoot, sessionId);
	const current = path === null ? null : readLiveStep(repoRoot, sessionId);
	if (path === null || current === null) return;
	if (current.tool === null && (!closeTurn || current.turnEndedAt !== null)) return;
	writeLiveStep(repoRoot, path, {
		tool: null,
		toolUseId: null,
		startedAt: null,
		endedAt: current.tool === null ? current.endedAt : now,
		turnStartedAt: current.turnStartedAt,
		turnEndedAt: closeTurn ? now : current.turnEndedAt,
		lastTool: current.tool ?? current.lastTool,
		...(closeTurn && waitReason != null ? { waitReason } : {}),
	});
}

/** The last words ask the person something: a closing question, or a request to approve, confirm or deny. */
const ASKS = /[?？][\s*_]*$|`?lit approve`?|`?lit deny`?|승인해\s*주|확인해\s*주|괜찮을까요|할까요/iu;
const BLOCKED_RE = /^BLOCKED:/mu;
const WAITING_ON_USER_RE = /^WAITING-ON-USER:/mu;

/** Detect why the session waits on the user from the last assistant message, or null. */
export function detectWaitReason(lastMessage: string | null): string | null {
	if (lastMessage === null || lastMessage === "") return null;
	if (WAITING_ON_USER_RE.test(lastMessage)) return "waiting-on-user";
	if (BLOCKED_RE.test(lastMessage)) return "blocked";
	if (ASKS.test(lastMessage)) return "question";
	return null;
}

/**
 * The question lines among the last words of a reply, or null: a question may be followed by its option list. A
 * Markdown heading that ends in a question mark asks nothing.
 */
export function closingQuestion(lastMessage: string | null): string | null {
	const lines = (lastMessage ?? "").split(/\r?\n/u).filter((line) => line.trim() !== "");
	const asked = lines.slice(-12).filter((line) => /[?？][\s*_`"')\]]*$/u.test(line) && !/^\s*#/u.test(line));
	return asked.length === 0 ? null : asked.join("\n");
}

/** `$CODEX_HOME`, else `$HOME/.codex`, read from the given environment only; null when neither is set. */
export function codexHomeFrom(env: NodeJS.ProcessEnv): string | null {
	const fromEnv = env["CODEX_HOME"]?.trim() ?? "";
	if (fromEnv !== "" && isAbsolute(fromEnv)) return fromEnv;
	const home = env["HOME"]?.trim() ?? "";
	return home !== "" && isAbsolute(home) ? join(home, ".codex") : null;
}

export function threadPointerPath(env: NodeJS.ProcessEnv, threadId: string): string | null {
	const id = normalizeSessionId(threadId);
	const home = codexHomeFrom(env);
	if (id === null || home === null) return null;
	return join(home, POINTER_DIR, `${id}.json`);
}

export function readThreadPointer(env: NodeJS.ProcessEnv, threadId: string): ThreadPointer | null {
	const path = threadPointerPath(env, threadId);
	const home = codexHomeFrom(env);
	if (path === null || home === null || !homeDirsOrMissing(home, POINTER_DIR)) return null;
	const record = readSmallJson(path);
	if (!isRecord(record) || record["version"] !== 1) return null;
	const { cwd, updatedAt, cardOfferedAt, cardOpenedAt } = record;
	if (typeof cwd !== "string" || !isAbsolute(cwd) || typeof updatedAt !== "number") return null;
	const time = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
	return { cwd, updatedAt, cardOfferedAt: time(cardOfferedAt), cardOpenedAt: time(cardOpenedAt) };
}

/** Point the thread at `cwd`, keeping the card times it already holds; skips the write when nothing changes. */
export function writeThreadPointer(
	env: NodeJS.ProcessEnv,
	threadId: string,
	cwd: string,
	now = Date.now(),
	options: { readonly cardOffered?: boolean; readonly cardOpened?: boolean } = {},
): void {
	const path = threadPointerPath(env, threadId);
	const home = codexHomeFrom(env);
	if (path === null || home === null || typeof cwd !== "string" || !isAbsolute(cwd)) return;
	const current = readThreadPointer(env, threadId);
	const cardOfferedAt = options.cardOffered === true ? now : (current?.cardOfferedAt ?? null);
	const cardOpenedAt = options.cardOpened === true ? now : (current?.cardOpenedAt ?? null);
	if (
		current !== null &&
		current.cwd === cwd &&
		current.cardOfferedAt === cardOfferedAt &&
		current.cardOpenedAt === cardOpenedAt
	)
		return;
	const pointer = { version: 1, cwd, updatedAt: now, cardOfferedAt, cardOpenedAt };
	writeRecord(home, POINTER_DIR, basename(path), pointer, homeDirsOrMissing);
}

/**
 * Remember that a card opened in this thread now, so every poll can tell the older cards to fold. Only a
 * thread the hooks already pointed at a workspace is recorded; returns the time recorded, or null.
 */
export function recordCardOpened(env: NodeJS.ProcessEnv, threadId: string, now = Date.now()): number | null {
	const current = readThreadPointer(env, threadId);
	if (current === null) return null;
	writeThreadPointer(env, threadId, current.cwd, now, { cardOpened: true });
	return readThreadPointer(env, threadId)?.cardOpenedAt === now ? now : null;
}
