// src/plan-notice.ts — at session start, name the newest plan that still has open rows (X23).
//
// From the session's folder, walk up to the project that holds `.litcodex/plans`, then pick the newest plan file with a
// plain name, a regular file (never a symlink), under 1 MB, with numbered rows of which at least one is open. A session
// that already runs a start-work plan is never pointed at another one. Any read failure means no notice, never an error.
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
const MAX_PLAN_BYTES = 1024 * 1024;
const SLUG = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.md$/u;
const ROW = /^- \[([ xX])\] (?:\d+|F\d+)\. /gmu;
function projectRoot(cwd) {
    let dir = cwd;
    for (let depth = 0; depth < 32; depth += 1) {
        try {
            if (lstatSync(join(dir, ".litcodex", "plans")).isDirectory())
                return dir;
        }
        catch {
            // Not here; look one folder up.
        }
        const up = dirname(dir);
        if (up === dir)
            return null;
        dir = up;
    }
    return null;
}
function runningPlan(root, sessionId) {
    try {
        const state = JSON.parse(readFileSync(join(root, ".litcodex", "start-work", "state.json"), "utf8"));
        for (const work of Object.values(state.works ?? {})) {
            const mine = Array.isArray(work.session_ids) && work.session_ids.includes(`codex:${sessionId}`);
            if (mine && (work.status === "active" || work.status === "paused") && typeof work.active_plan === "string")
                return work.active_plan;
        }
    }
    catch {
        // No run state: nothing runs here.
    }
    return null;
}
export function newestPlanNotice(cwd, sessionId) {
    try {
        const root = projectRoot(cwd);
        if (root === null)
            return null;
        const folder = join(root, ".litcodex", "plans");
        let best = null;
        for (const name of readdirSync(folder)) {
            if (!SLUG.test(name))
                continue;
            try {
                const stat = lstatSync(join(folder, name));
                if (!stat.isFile() || stat.size > MAX_PLAN_BYTES)
                    continue;
                const rows = [...readFileSync(join(folder, name), "utf8").matchAll(ROW)];
                const open = rows.filter((row) => row[1] === " ").length;
                if (open === 0)
                    continue;
                if (best === null || stat.mtimeMs > best.mtime)
                    best = { name, mtime: stat.mtimeMs, open };
            }
            catch {
                // An unreadable plan is skipped.
            }
        }
        if (best === null)
            return null;
        const relative = `.litcodex/plans/${best.name}`;
        // A session running a plan is never pointed at another one.
        if (runningPlan(root, sessionId) !== null)
            return null;
        const stem = best.name.replace(/\.md$/u, "");
        return `Newest open plan in this project: ${relative} (${best.open} open rows). When the user asks to go on with it, it starts with \`lit start work ${stem}\`.`;
    }
    catch {
        return null;
    }
}
