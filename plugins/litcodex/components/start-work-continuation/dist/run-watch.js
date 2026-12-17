// src/run-watch.ts — another Codex session may watch a start-work run, not change it.
//
// The owner's last activity is the later of the run's last lifecycle transition and the last tool step lit-loop
// recorded for an owner session (`.litcodex/live-step/<session>.json`). Codex has no session-end hook, so a run
// limits other sessions until its owner has been idle for START_WORK_STALE_MS; then a typed start-work there takes
// it over (lifecycle-store `takeOverStaleWork`).
import { lstatSync } from "node:fs";
import { join } from "node:path";
import { START_WORK_STALE_MS } from "./lifecycle-store.js";
/** The live-step file name lit-loop gives a session; null for an id with nothing usable. */
function liveStepName(sessionId) {
    const parts = sessionId
        .trim()
        .split(/[\\/]+/u)
        .filter((part) => part !== "" && part !== "." && part !== "..");
    const cleaned = (parts.length > 0 ? parts.join("-") : sessionId.trim())
        .replace(/[^A-Za-z0-9._-]+/gu, "-")
        .replace(/-+/gu, "-")
        .replace(/^[.-]+/u, "")
        .replace(/[.-]+$/u, "");
    return cleaned.length === 0 ? null : `${cleaned}.json`;
}
/** When an owner of `work` last did something, in epoch ms (0 when nothing says). Never throws. */
export function ownerActiveMs(root, work) {
    let latest = Date.parse(work.last_transition?.at ?? "");
    if (!Number.isFinite(latest))
        latest = 0;
    for (const owner of work.session_ids) {
        const name = liveStepName(owner.replace(/^codex:/u, ""));
        if (name === null)
            continue;
        try {
            const stat = lstatSync(join(root, ".litcodex", "live-step", name));
            if (stat.isFile())
                latest = Math.max(latest, stat.mtimeMs);
        }
        catch {
            // No step recorded for that session.
        }
    }
    return latest;
}
/** The owner's idle time when the run still limits other sessions, else null. */
export function liveIdleMs(root, work, nowMs) {
    const idle = Math.max(0, nowMs - ownerActiveMs(root, work));
    return idle < START_WORK_STALE_MS ? idle : null;
}
export function idleText(ms) {
    const minutes = Math.floor(ms / 60_000);
    return minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ${minutes % 60} min ago`;
}
/** The refusal a second session sees for a write or run step. */
export function watchRefusal(idleMs) {
    return `LitCodex start-work refused this call: the project's run belongs to another Codex session (last activity ${idleText(idleMs)}). This session may read files but not change them or run steps. Once that session has been idle for 2 hours it no longer limits this one, and the user can take the work over by typing \`start-work\` here. Do not retry this another way; tell the user.`;
}
