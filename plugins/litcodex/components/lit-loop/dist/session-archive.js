// src/session-archive.ts — X44 session archive and X45 self-ignoring project state.
//
// Each session already keeps its own folder under `.litcodex/lit-loop/<session>/`. A folder whose
// newest file is 7 days old or older moves to `.litcodex/lit-loop/archive/<session>/` at the next
// session start; the current session never moves and nothing is deleted. The project state folder
// `.litcodex/` carries its own `.gitignore` holding `*`, so Git ignores it without the user's
// `.gitignore` ever being edited. Both steps fail silent: a hook that cannot sweep still answers.
import { existsSync, lstatSync, mkdirSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LIT_LOOP_DIR } from "./state-paths.js";
export const SESSION_ARCHIVE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const ARCHIVE_DIR = "archive";
/** Bound the newest-file walk so a huge old folder cannot stall a session start. */
const MAX_WALK_ENTRIES = 2000;
function latestMtimeMs(dir) {
    let latest = 0;
    let seen = 0;
    const walk = (at) => {
        if (seen > MAX_WALK_ENTRIES)
            return;
        let names;
        try {
            names = readdirSync(at);
        }
        catch {
            return;
        }
        for (const name of names) {
            if (seen > MAX_WALK_ENTRIES)
                return;
            seen += 1;
            const path = join(at, name);
            let stat;
            try {
                stat = lstatSync(path);
            }
            catch {
                continue;
            }
            if (stat.isSymbolicLink())
                continue;
            if (stat.mtimeMs > latest)
                latest = stat.mtimeMs;
            if (stat.isDirectory())
                walk(path);
        }
    };
    walk(dir);
    try {
        const own = statSync(dir).mtimeMs;
        if (own > latest)
            latest = own;
    }
    catch {
        // walked value stands
    }
    return latest;
}
/**
 * Move session folders unused for 7 days into `archive/`. The current session and the archive
 * folder itself stay; symlinks are never followed. Returns the ids moved, oldest name first.
 */
export function archiveStaleSessions(repoRoot, currentSessionId, now) {
    const root = join(repoRoot, ...LIT_LOOP_DIR.split("/"));
    let entries;
    try {
        if (!lstatSync(root).isDirectory())
            return [];
        entries = readdirSync(root);
    }
    catch {
        return [];
    }
    const moved = [];
    for (const name of entries.sort()) {
        if (name === ARCHIVE_DIR || name === currentSessionId)
            continue;
        const dir = join(root, name);
        let stat;
        try {
            stat = lstatSync(dir);
        }
        catch {
            continue;
        }
        if (stat.isSymbolicLink() || !stat.isDirectory())
            continue;
        if (now - latestMtimeMs(dir) < SESSION_ARCHIVE_AFTER_MS)
            continue;
        const archiveRoot = join(root, ARCHIVE_DIR);
        try {
            const existing = lstatSync(archiveRoot, { throwIfNoEntry: false });
            if (existing !== undefined && (existing.isSymbolicLink() || !existing.isDirectory()))
                continue;
            mkdirSync(archiveRoot, { recursive: true });
            const made = lstatSync(archiveRoot);
            if (made.isSymbolicLink() || !made.isDirectory())
                continue;
            let target = join(archiveRoot, name);
            if (existsSync(target))
                target = join(archiveRoot, `${name}-${now}`);
            if (existsSync(target))
                continue;
            renameSync(dir, target);
            moved.push(name);
        }
        catch {
            // unmoved stays put
        }
    }
    return moved;
}
/**
 * Write `*` into `.litcodex/.gitignore` when the state folder exists and has none yet. An existing
 * file (symlink included) and a symlinked state folder are left alone; the user's own `.gitignore`
 * is never touched. Returns true only when the file was written.
 */
export function ensureStateGitignore(repoRoot) {
    const stateDir = join(repoRoot, ".litcodex");
    try {
        const stat = lstatSync(stateDir);
        if (stat.isSymbolicLink() || !stat.isDirectory())
            return false;
    }
    catch {
        return false;
    }
    const path = join(stateDir, ".gitignore");
    try {
        lstatSync(path);
        return false;
    }
    catch {
        // absent: write once below
    }
    try {
        writeFileSync(path, "*\n", { flag: "wx" });
        return true;
    }
    catch {
        return false;
    }
}
/** Session-start housekeeping: archive stale sessions, then mark the state folder ignored. Never throws. */
export function sweepSessionState(repoRoot, currentSessionId, now) {
    try {
        archiveStaleSessions(repoRoot, currentSessionId, now);
    }
    catch {
        // the archive is housekeeping, never a reason to fail the hook
    }
    try {
        ensureStateGitignore(repoRoot);
    }
    catch {
        // housekeeping only
    }
}
