import { createHash, randomUUID } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, renameSync, rmSync, writeFileSync, } from "node:fs";
import { join } from "node:path";
import { removeJudgedLock } from "./lifecycle-store.js";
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
export const MAX_SKIPPED_STEPS = 64;
export const MAX_UNASKED = 32;
/** Log a step that ran without asking; the oldest entries go once the log holds `MAX_UNASKED`. */
export function logUnasked(work, step) {
    return { ...work, unasked: [...(work.unasked ?? []), step].slice(-MAX_UNASKED) };
}
const EMPTY = { version: 1, works: {}, consents: {} };
export function autopilotPathFor(root) {
    return join(root, ".litcodex", "start-work", "autopilot.json");
}
export function emptyWork(session) {
    return { session, steps: [], refused: [], snapshot: null, budget: null, paused: false, check: null, overflow: 0 };
}
/** The file as stored, or an empty one when it is missing, too large, a link or unreadable. */
export function readAutopilot(root) {
    const path = autopilotPathFor(root);
    const noFollow = typeof constants.O_NOFOLLOW === "number" ? constants.O_NOFOLLOW : 0;
    let fd;
    try {
        if (lstatSync(path).isSymbolicLink())
            return EMPTY;
        fd = openSync(path, constants.O_RDONLY | noFollow);
        const stat = fstatSync(fd);
        if (!stat.isFile() || stat.size > MAX_FILE_BYTES)
            return EMPTY;
        const buffer = Buffer.alloc(stat.size);
        const read = readSync(fd, buffer, 0, stat.size, 0);
        return normalize(JSON.parse(buffer.subarray(0, read).toString("utf8")));
    }
    catch {
        return EMPTY;
    }
    finally {
        if (fd !== undefined)
            closeSync(fd);
    }
}
export function workOf(file, workId, session) {
    return file.works[workId] ?? emptyWork(session);
}
/**
 * Read, change and write the file under its lock. `change` returns the next file, or null to write nothing. It must not
 * act outside the file: when this caller was so slow that another one took its lock over, nothing is written and
 * `change` runs again on the newest file.
 */
export function updateAutopilot(root, change) {
    const dir = join(root, ".litcodex", "start-work");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const lock = `${autopilotPathFor(root)}.lock`;
    for (let attempt = 0; attempt < LOST_LOCK_ATTEMPTS; attempt += 1) {
        const token = acquire(lock);
        try {
            const { next, result } = change(readAutopilot(root));
            if (next === null)
                return result;
            const body = `${JSON.stringify(next)}\n`;
            if (Buffer.byteLength(body) > MAX_FILE_BYTES)
                throw new Error("autopilot state would exceed its size cap");
            const temp = `${autopilotPathFor(root)}.${randomUUID()}.tmp`;
            writeFileSync(temp, body, { mode: 0o600, flag: "wx" });
            if (holds(lock, token)) {
                renameSync(temp, autopilotPathFor(root));
                return result;
            }
            rmSync(temp, { force: true });
        }
        finally {
            if (holds(lock, token))
                rmSync(lock, { force: true });
        }
    }
    throw new Error("autopilot state lock is busy");
}
export function withWork(file, workId, work) {
    return { ...file, works: { ...file.works, [workId]: work } };
}
/**
 * Park `step`, or count one more ask when the same command in the same folder is already parked. When a file it names
 * changed since, the parked step takes the file as it is now, and the next answer shows it before anything runs.
 */
export function parkStep(work, step, at) {
    const same = work.steps.find((item) => item.command === step.command && item.cwd === step.cwd);
    if (same !== undefined) {
        const asked = same.asked + 1;
        const { last_result: _, ...rest } = same;
        const again = step.targets === undefined || JSON.stringify(step.targets) === JSON.stringify(same.targets)
            ? { ...same, asked, last_seen: at }
            : { ...rest, asked, last_seen: at, targets: step.targets, renewed_at: new Date().toISOString() };
        return {
            work: { ...work, steps: work.steps.map((item) => (item === same ? again : item)) },
            outcome: "again",
            asked,
        };
    }
    // A held step never runs from the list, so it has its own ceiling and never takes a runnable step's place.
    const count = step.held === null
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
function acquire(lock) {
    const token = `${process.pid} ${randomUUID()}`;
    for (let attempt = 0; attempt < LOCK_ATTEMPTS; attempt += 1) {
        try {
            writeFileSync(lock, token, { mode: 0o600, flag: "wx" });
            return token;
        }
        catch (error) {
            if (!(error instanceof Error) || error.code !== "EEXIST")
                throw error;
            try {
                const seen = lstatSync(lock, { bigint: true });
                if (seen.isFile() && Date.now() - Number(seen.mtimeMs) > LOCK_STALE_MS)
                    removeJudgedLock(lock, (now) => now.ino === seen.ino && now.mtimeNs === seen.mtimeNs);
            }
            catch {
                // The holder just released it, or another caller is taking it over.
            }
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
        }
    }
    throw new Error("autopilot state lock is busy");
}
/** Whether the lock still carries this caller's token. */
function holds(lock, token) {
    try {
        return readFileSync(lock, "utf8") === token;
    }
    catch {
        return false;
    }
}
function normalize(value) {
    if (!isRecord(value) || value["version"] !== 1)
        return EMPTY;
    const works = {};
    if (isRecord(value["works"])) {
        for (const [id, raw] of Object.entries(value["works"])) {
            const work = normalizeWork(raw);
            if (work !== null)
                works[id] = work;
        }
    }
    const consents = {};
    if (isRecord(value["consents"])) {
        for (const [session, raw] of Object.entries(value["consents"])) {
            if (!isRecord(raw) || !isRecord(raw["plans"]) || typeof raw["at"] !== "string")
                continue;
            const plans = {};
            for (const [plan, digest] of Object.entries(raw["plans"]))
                if (typeof digest === "string")
                    plans[plan] = digest;
            consents[session] = { plans, at: raw["at"] };
        }
    }
    return { version: 1, works, consents };
}
function normalizeWork(value) {
    if (!isRecord(value) || typeof value["session"] !== "string")
        return null;
    const stored = Array.isArray(value["steps"]) ? value["steps"].filter(isStep) : [];
    // Answered days later, an old step would run against a changed tree; it expires and frees its slot instead.
    const cutoff = Date.now() - PARKED_STEP_TTL_MS;
    const steps = stored.filter((step) => !(Date.parse(step.last_seen ?? step.parked_at) < cutoff));
    const expired = (typeof value["expired"] === "number" ? value["expired"] : 0) + stored.length - steps.length;
    const refused = Array.isArray(value["refused"])
        ? value["refused"].filter((item) => isRecord(item) && typeof item["command"] === "string" && typeof item["cwd"] === "string")
        : [];
    const snapshot = isSnapshot(value["snapshot"]) ? value["snapshot"] : null;
    const budget = isBudget(value["budget"]) ? value["budget"] : null;
    const check = isRecord(value["check"]) &&
        typeof value["check"]["state"] === "string" &&
        typeof value["check"]["turn"] === "string" &&
        (value["check"]["outcome"] === "timeout" || value["check"]["outcome"] === "fail")
        ? {
            state: value["check"]["state"],
            turn: value["check"]["turn"],
            outcome: value["check"]["outcome"] === "fail" ? "fail" : "timeout",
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
                .filter((item) => isRecord(item) && typeof item["row"] === "string" && typeof item["command"] === "string")
                .slice(0, 32)
            : [],
        unasked: Array.isArray(value["unasked"])
            ? value["unasked"]
                .filter((item) => isRecord(item) &&
                typeof item["command"] === "string" &&
                typeof item["cwd"] === "string" &&
                typeof item["at"] === "string")
                .slice(-MAX_UNASKED)
            : [],
        ...(value["autonomy"] === "zero-touch" || value["autonomy"] === "ask" ? { autonomy: value["autonomy"] } : {}),
        ...(typeof value["autonomy_note"] === "string" ? { autonomy_note: value["autonomy_note"] } : {}),
        ...(isRestorePoint(value["restore_point"]) ? { restore_point: value["restore_point"] } : {}),
        ...(value["clock_back"] === true ? { clock_back: true } : {}),
        ...(Array.isArray(value["skipped_steps"])
            ? { skipped_steps: value["skipped_steps"].filter(isSkipped).slice(-MAX_SKIPPED_STEPS) }
            : {}),
        ...(Array.isArray(value["crucible_offered"])
            ? {
                crucible_offered: value["crucible_offered"]
                    .filter((row) => typeof row === "string")
                    .slice(-MAX_OFFERED),
            }
            : {}),
        ...(isEnded(value["ended"]) ? { ended: value["ended"] } : {}),
    };
}
function isRestorePoint(value) {
    if (!isRecord(value))
        return false;
    if (value["ok"] === false)
        return typeof value["reason"] === "string";
    return (value["ok"] === true &&
        typeof value["ref"] === "string" &&
        typeof value["commit"] === "string" &&
        typeof value["files"] === "number" &&
        typeof value["bytes"] === "number" &&
        typeof value["taken_at"] === "string" &&
        [value["left_out"], value["large_in"]].every((dirs) => dirs === undefined || (Array.isArray(dirs) && dirs.every((dir) => typeof dir === "string"))));
}
function isSkipped(value) {
    return (isRecord(value) &&
        typeof value["command"] === "string" &&
        typeof value["cwd"] === "string" &&
        typeof value["rule"] === "string" &&
        typeof value["tool"] === "string" &&
        (value["row"] === null || typeof value["row"] === "string") &&
        typeof value["at"] === "string" &&
        typeof value["hits"] === "number");
}
function isEnded(value) {
    return (isRecord(value) &&
        typeof value["at"] === "string" &&
        typeof value["done"] === "number" &&
        typeof value["total"] === "number");
}
function isStep(value) {
    return (isRecord(value) &&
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
        (value["targets"] === undefined || (Array.isArray(value["targets"]) && value["targets"].every(isTarget))));
}
function isTarget(value) {
    return (isRecord(value) &&
        typeof value["path"] === "string" &&
        (value["absent"] === true ||
            (typeof value["size"] === "number" && typeof value["mtime_ms"] === "number" && value["absent"] === undefined)));
}
function isSnapshot(value) {
    return (isRecord(value) &&
        typeof value["list_id"] === "string" &&
        Array.isArray(value["steps"]) &&
        value["steps"].every((step) => isRecord(step) &&
            typeof step["id"] === "string" &&
            typeof step["command"] === "string" &&
            typeof step["cwd"] === "string" &&
            (step["tier"] === "B" || step["tier"] === "X") &&
            (step["refs"] === undefined || typeof step["refs"] === "string")) &&
        (value["parked_ids"] === undefined ||
            (Array.isArray(value["parked_ids"]) && value["parked_ids"].every((id) => typeof id === "string"))) &&
        (value["shown_at"] === undefined || typeof value["shown_at"] === "string"));
}
function isBudget(value) {
    return (isRecord(value) &&
        typeof value["state"] === "string" &&
        typeof value["blocks"] === "number" &&
        typeof value["inbox"] === "boolean" &&
        (value["turn"] === null || typeof value["turn"] === "string") &&
        typeof value["last"] === "string");
}
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
