// src/check-back.ts — the typed `lit check-back` report.
//
// Codex hooks cannot send a prompt, so nothing schedules a check-back (S17 is a host limit). The user may type the
// whole prompt `lit check-back`; the UserPromptSubmit hook answers it from saved state and blocks the prompt, so no
// model turn runs and nothing can be written or run. The words hold no clock values, so the same state gives the
// same words; the last words per session are kept beside the run state, and a repeat says only that nothing changed.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { loadRun } from "./autopilot.js";
import { readAutopilot, workOf } from "./autopilot-store.js";
export const UNCHANGED = "LIT check-back: nothing changed since the last report.";
export function isCheckBackPrompt(prompt) {
    return prompt.length <= 64 && /^lit[ \t]+check-back$/u.test(prompt.trim());
}
function reportOf(root, sessionId) {
    const run = loadRun(root, sessionId, ["active", "paused"]);
    if (run === null)
        return "LIT check-back: no start-work run is open for this session.";
    const rows = run.facts.rows;
    const done = rows.filter((row) => row.done).length;
    const blocked = rows.filter((row) => !row.done && (row.blocked !== null || row.impossible !== null)).length;
    const work = workOf(readAutopilot(run.root), run.work.work_id, `codex:${sessionId}`);
    const parked = work?.steps.length ?? 0;
    const parts = [
        `${done} of ${rows.length} rows done`,
        ...(blocked > 0 ? [`${blocked} blocked`] : []),
        parked === 1 ? "1 step parked" : `${parked} steps parked`,
        ...(run.work.status === "paused" ? ["paused"] : []),
    ];
    const name = run.work.plan_name.replace(/[\u0000-\u001f\u007f]/gu, " ").slice(0, 80);
    return `LIT check-back: ${name}: ${parts.join(", ")}.${parked > 0 ? " Answer with `lit approve` or `lit deny` when you are ready." : ""}`;
}
/** The report for this session, or UNCHANGED when it matches the last one. Never throws. */
export function checkBackReport(root, sessionId) {
    let report;
    try {
        report = reportOf(root, sessionId);
    }
    catch {
        return "LIT check-back: the run state could not be read.";
    }
    const file = join(root, ".litcodex", "start-work", "check-back.json");
    const key = createHash("sha256").update(sessionId).digest("hex").slice(0, 16);
    const digest = createHash("sha256").update(report).digest("hex");
    let seen = {};
    try {
        const parsed = JSON.parse(readFileSync(file, "utf8"));
        if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed))
            seen = parsed;
    }
    catch {
        // First report for this project.
    }
    if (seen[key] === digest)
        return UNCHANGED;
    try {
        const next = Object.fromEntries([...Object.entries(seen).filter(([id]) => id !== key), [key, digest]].slice(-32));
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(`${file}.tmp`, `${JSON.stringify(next)}\n`, "utf8");
        renameSync(`${file}.tmp`, file);
    }
    catch {
        // An unwritable record only means the next identical report is shown again.
    }
    return report;
}
