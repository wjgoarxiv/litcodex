// src/precompact-note.ts — the note written just before Codex compacts a session (Codex `PreCompact`, manual or auto).
//
// It records what the session needs to carry on: the session's running start-work plan (from the lifecycle state, not
// the newest plan file), its progress, the current row (the first open row without a `BLOCKED:` or `IMPOSSIBLE:`
// note, the way the run picks it) and the working tree (`git status --short`, bounded). A part it cannot read is left
// out and the note says so. The compact SessionStart, or the next prompt, brings the note back once and names a
// fresh root HANDOFF.md first. Every step is bounded and fails open: compaction is never blocked.
import { spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { AUTO_HANDOFF_DIR } from "./auto-handoff-settings.js";
import { normalizeSessionId } from "./state-paths.js";
const MAX_PLAN_BYTES = 1_000_000;
const MAX_TREE_LINES = 20;
/** A root HANDOFF.md written this recently is named first in the reload. */
const FRESH_HANDOFF_MS = 2 * 60 * 60 * 1000;
/** A note older than this is from another compaction and is not brought back. */
const NOTE_TTL_MS = 6 * 60 * 60 * 1000;
const FLAT = (text) => text.replace(/[\u0000-\u001f\u007f]/gu, " ").slice(0, 200);
export function notePath(root, sessionId) {
    const id = normalizeSessionId(sessionId);
    return id === null ? null : join(root, AUTO_HANDOFF_DIR, `precompact-${id}.md`);
}
function readJson(path) {
    try {
        if (lstatSync(path).size > MAX_PLAN_BYTES)
            return null;
        return JSON.parse(readFileSync(path, "utf8"));
    }
    catch {
        return null;
    }
}
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
/** The session's active or paused start-work plan, as a project-relative path, or null. */
function runningPlan(root, sessionId) {
    const state = readJson(join(root, ".litcodex", "start-work", "state.json"));
    if (!isRecord(state) || !isRecord(state["works"]))
        return null;
    for (const work of Object.values(state["works"])) {
        if (!isRecord(work) || (work["status"] !== "active" && work["status"] !== "paused"))
            continue;
        if (!Array.isArray(work["session_ids"]) || !work["session_ids"].includes(`codex:${sessionId}`))
            continue;
        const plan = work["active_plan"];
        if (typeof plan === "string" && plan.endsWith(".md"))
            return `.litcodex/plans/${basename(plan)}`;
    }
    return null;
}
function planLines(root, plan) {
    let text;
    try {
        const path = join(root, plan);
        if (!lstatSync(path).isFile() || lstatSync(path).size > MAX_PLAN_BYTES)
            return ["Plan: no plan part (the plan file could not be read)."];
        text = readFileSync(path, "utf8");
    }
    catch {
        return ["Plan: no plan part (the plan file could not be read)."];
    }
    const rows = [];
    let fenced = false;
    for (const line of text.split(/\r?\n/u)) {
        if (/^\s*(?:```|~~~)/u.test(line))
            fenced = !fenced;
        if (fenced)
            continue;
        const box = /^- \[([ xX])\] (.+)$/u.exec(line);
        if (box !== null)
            rows.push({ label: FLAT(box[2] ?? ""), done: (box[1] ?? " ") !== " ", held: false });
        else if (heldNote(line) && rows.length > 0) {
            const last = rows[rows.length - 1];
            if (last !== undefined)
                last.held = true;
        }
    }
    const done = rows.filter((row) => row.done).length;
    const current = rows.find((row) => !row.done && !row.held);
    const held = rows.filter((row) => !row.done && row.held).map((row) => row.label);
    return [
        `Plan: ${plan} (${done} of ${rows.length} rows done).`,
        current === undefined
            ? "Current row: none open that does not wait on the user."
            : `Current row: ${current.label}`,
        ...(held.length > 0 ? [`Waiting on the user (BLOCKED): ${held.slice(0, 5).join("; ")}`] : []),
    ];
}
/**
 * A body note that holds its row, read as the start-work Stop reader reads it: with inline code removed, the line
 * starts with `BLOCKED:`/`IMPOSSIBLE:` (after an optional bullet) or has it right after a finished sentence.
 */
export function heldNote(line) {
    const visible = line.replace(/`[^`]*`/gu, "");
    return (/^[ \t]+(?:[-*][ \t]+)?(?:BLOCKED|IMPOSSIBLE):/u.test(visible) ||
        /^[ \t]+\S.*?(?<!\b(?:e\.g|i\.e|etc|cf|vs))(?:[.;!?]|\.\))[ \t]+(?:BLOCKED|IMPOSSIBLE):/u.test(visible));
}
function treeLines(root) {
    const result = spawnSync("git", ["status", "--short"], {
        cwd: root,
        encoding: "utf8",
        timeout: 1500,
        maxBuffer: 64 * 1024,
    });
    if (result.status !== 0 || typeof result.stdout !== "string")
        return ["Working tree: no working-tree part (not a git repository, or git did not answer)."];
    const lines = result.stdout.split("\n").filter(Boolean);
    if (lines.length === 0)
        return ["Working tree: clean."];
    return [
        `Working tree (${lines.length} changed):`,
        ...lines.slice(0, MAX_TREE_LINES).map((line) => `  ${FLAT(line)}`),
        ...(lines.length > MAX_TREE_LINES ? [`  (${lines.length - MAX_TREE_LINES} more)`] : []),
    ];
}
/** Write the note for `sessionId`. Never throws; a failure only leaves no note. */
export function writePrecompactNote(root, sessionId, now = Date.now()) {
    const path = notePath(root, sessionId);
    if (path === null)
        return;
    try {
        const plan = runningPlan(root, sessionId);
        const body = [
            `LitCodex pre-compaction note · written ${new Date(now).toISOString()}`,
            ...(plan === null
                ? ["Plan: no plan part (no start-work run is open for this session)."]
                : planLines(root, plan)),
            ...treeLines(root),
        ].join("\n");
        mkdirSync(join(root, AUTO_HANDOFF_DIR), { recursive: true });
        writeFileSync(`${path}.tmp`, `${body}\n`, "utf8");
        renameSync(`${path}.tmp`, path);
    }
    catch {
        // Compaction goes on without a note.
    }
}
function freshHandoff(root, now) {
    for (const name of ["HANDOFF.md", ".handoff/HANDOFF.md"]) {
        try {
            const stat = lstatSync(join(root, name));
            if (stat.isFile() && now - stat.mtimeMs <= FRESH_HANDOFF_MS)
                return name;
        }
        catch {
            // Not there.
        }
    }
    return null;
}
/** The reload text once (the note is removed as it is taken), or null when there is none or it is stale. */
export function takePrecompactNote(root, sessionId, now = Date.now()) {
    const path = notePath(root, sessionId);
    if (path === null)
        return null;
    const taken = `${path}.taken`;
    try {
        renameSync(path, taken);
    }
    catch {
        return null;
    }
    try {
        if (now - lstatSync(taken).mtimeMs > NOTE_TTL_MS)
            return null;
        const note = readFileSync(taken, "utf8").slice(0, 8_000).trim();
        const handoff = freshHandoff(root, now);
        return [
            "Context was compacted. Carry on from where the session was:",
            ...(handoff === null ? [] : [`First reread ${handoff}: it was written recently and is the user's handoff.`]),
            note,
            "Continue with the current row; a row that waits on the user is not yours to do.",
        ].join("\n");
    }
    catch {
        return null;
    }
    finally {
        rmSync(taken, { force: true });
    }
}
