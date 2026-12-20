// src/rewind-go.ts — `go` after a lit-adhd brief runs the one step the brief named.
//
// The whole prompt `go`, `lit go`, `ㄱㄱ`, `고` or `진행` is read only when this session has a next-step note
// (`.litcodex/adhd/next-<session>.json`, written by the brief) and it is at most 2 hours old. The note is
// bound to the session by its file name and claimed by an exclusive create and a rename the moment it is taken, so one
// brief buys one `go`. The step is checked again against the saved state before it runs, and a boundary waiting for an answer is
// never started this way. A `go` that fits becomes the ordinary prompt of that step (`lit continue` or
// `start-work <plan>`), so it goes through the same routes, stack and contracts as if the user had typed it.
import { randomUUID } from "node:crypto";
import { lstatSync, renameSync, rmSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { lockReload } from "./auto-handoff.js";
import { clean } from "./control-chars.js";
import { plainDirsOrMissing, readSmallJson } from "./live-step.js";
import { ADHD_DIR, chooseNext, GO_WINDOW_MS, newestOpenPlan, openPlanNamed } from "./rewind.js";
import { normalizeSessionId } from "./state-paths.js";
const GO_PROMPT = /^\s*(?:(?:lit\s+)?go|ㄱㄱ|고|진행)[\s.!?]*$/iu;
const MAX_NOTE_BYTES = 8 * 1024;
/** True for the whole prompt being a go word; `go ahead and fix it` is an ordinary request. */
export function isGoPrompt(prompt) {
    return GO_PROMPT.test(prompt);
}
const KINDS = [
    "resume-frame",
    "approve-boundary",
    "continue-work",
    "start-plan",
    "other-session",
    "wait-lanes",
];
function readNote(cwd, sessionId) {
    const id = normalizeSessionId(sessionId);
    if (id === null || !isAbsolute(cwd) || !plainDirsOrMissing(cwd, ADHD_DIR))
        return null;
    const path = join(cwd, ADHD_DIR, `next-${id}.json`);
    try {
        if (!lstatSync(path).isFile())
            return null;
    }
    catch {
        return null;
    }
    // Take once: one exclusive create decides which of several hooks that find the note at the same moment takes it,
    // so one brief buys one `go`. A rename alone does not decide it on Windows, where a second process that already
    // opened the note can rename it again, and both then read it.
    const unlock = lockReload(path, ".claim");
    if (unlock === null)
        return null;
    let record;
    try {
        // The note moves to a name only this call has before it is read.
        const taken = `${path}.taken-${process.pid}-${randomUUID()}`;
        try {
            renameSync(path, taken);
        }
        catch {
            return null;
        }
        record = readSmallJson(taken, MAX_NOTE_BYTES);
        try {
            rmSync(taken, { force: true });
        }
        catch {
            // A note that cannot be removed is never read again, since its name is no longer the note's.
        }
    }
    finally {
        unlock();
    }
    if (record === null)
        return null;
    if (typeof record !== "object" || Array.isArray(record))
        return null;
    const fields = record;
    if (fields["sessionId"] !== sessionId && normalizeSessionId(String(fields["sessionId"])) !== id)
        return null;
    const kind = fields["kind"];
    const at = fields["at"];
    if (typeof kind !== "string" || !KINDS.includes(kind) || typeof at !== "number")
        return null;
    return {
        kind: kind,
        at,
        plan: typeof fields["plan"] === "string" ? fields["plan"] : null,
        work: typeof fields["work"] === "string" ? fields["work"] : null,
        text: typeof fields["text"] === "string" ? clean(fields["text"]) : "",
    };
}
const EXPIRED = "The user said `go`, but the briefed next step is older than 2 hours, so nothing was started. Tell the user that in one sentence and offer `lit adhd` for a fresh brief; start no other work.";
const STALE = "The user said `go`, but the briefed next step no longer holds, so nothing was started. Tell the user that in one sentence and offer `lit adhd` for a fresh brief; start no other work.";
// Kept so a note an older version wrote inside its go window still answers.
const BOUNDARY = "The user said `go`, but the briefed step was a start-work waiting on parked steps, and `go` never approves them. Tell the user in one sentence that `lit approve` (optional) allows the parked steps and `lit cancel` ends the run; start nothing.";
const LANES = "The user said `go`, but the brief offered no step for `go`: other lanes in this repository were still working, so nothing was started. Tell the user that in one sentence: wait for those lanes (or answer the one that waits on them), then ask for a fresh `lit adhd`; start no other work.";
const ELSEWHERE = "The user said `go`, but the briefed run belongs to another session, so nothing was started. Tell the user in one sentence to continue it in that session; start no other work.";
/**
 * What a go-word prompt means in this session. Null when the session has no note (the prompt is then an
 * ordinary one); a hint when a note existed but cannot run; otherwise the prompt to route in its place.
 */
export function takeGo(cwd, sessionId, now) {
    const note = readNote(cwd, sessionId);
    if (note === null)
        return null;
    if (now - note.at > GO_WINDOW_MS || note.at > now + 60_000)
        return { kind: "hint", text: EXPIRED };
    if (note.kind === "approve-boundary")
        return { kind: "hint", text: BOUNDARY };
    if (note.kind === "wait-lanes")
        return { kind: "hint", text: LANES };
    if (note.kind === "other-session")
        return { kind: "hint", text: ELSEWHERE };
    const fresh = chooseNext(cwd, sessionId);
    // A note naming its plan (a saved lit-plan, or a brief) holds while that plan is open and nothing outranks it,
    // even when a second open plan means the brief alone would name none.
    const named = note.kind === "start-plan" && note.plan !== null ? openPlanNamed(cwd, note.plan) : null;
    if (named !== null && (fresh.kind === "none" || fresh.kind === "handoff" || fresh.kind === "start-plan")) {
        return {
            kind: "run",
            prompt: `start-work ${named.name.replace(/\.md$/u, "")}`,
            note: `go: start work on ${named.name}, ${named.done} of ${named.total} tasks done`,
        };
    }
    // The run the note named must still be the active one, still owned by this session.
    if (fresh.kind !== note.kind ||
        (note.kind === "start-plan" && fresh.plan !== note.plan) ||
        (note.kind === "continue-work" && note.work !== null && fresh.work !== note.work)) {
        return { kind: "hint", text: STALE };
    }
    if (note.kind === "start-plan" && fresh.plan !== undefined) {
        return { kind: "run", prompt: `start-work ${fresh.plan.replace(/\.md$/u, "")}`, note: `go: ${fresh.text}` };
    }
    return { kind: "run", prompt: "lit continue", note: `go: ${fresh.text}` };
}
/**
 * `go` with nothing waiting for it (no plan question of this session, no brief): the model shows one line naming what
 * to type, and starts nothing. The plan named is the newest open plan of the nearest project folder at or above `cwd`;
 * work this session already has under way is named as `lit continue` instead.
 */
export function goWithNothingWaiting(cwd, sessionId) {
    let root = cwd;
    for (let dir = cwd, level = 0; level < 64; level += 1) {
        if (plainDirsOrMissing(dir, ".litcodex/plans") && isDir(join(dir, ".litcodex", "plans"))) {
            root = dir;
            break;
        }
        const parent = dirname(dir);
        if (parent === dir)
            break;
        dir = parent;
    }
    const next = chooseNext(root, sessionId);
    const plan = newestOpenPlan(root);
    const line = next.kind === "resume-frame" || next.kind === "continue-work"
        ? "LitCodex go: no plan is waiting for approval in this session; type `lit continue` to carry on with the work under way."
        : plan === null
            ? "LitCodex go: no plan is waiting for approval in this session; write one with `lit plan <task>`, then answer its question with `go` or `yes`."
            : `LitCodex go: no plan is waiting for approval in this session; type \`start-work ${clean(plan.replace(/\.md$/u, ""))}\` to start it.`;
    return `The user typed \`go\`, but nothing was waiting for it, so LitCodex started nothing. Show the user this one line exactly as written and start no work: ${line}`;
}
function isDir(path) {
    try {
        return lstatSync(path).isDirectory();
    }
    catch {
        return false;
    }
}
const BOUNDARY_ANSWER = /^lit[ \t]+(?:(?:approve|승인)(?:[ \t]+x)?|deny|거절|clear|비우기|cancel|취소|pause|멈춤|일시정지|resume|재개|skip-row(?:[ \t]+F?\d+)?|check-back)$/u;
/**
 * True for the whole prompt `lit approve`, `lit approve x`, `lit deny`, `lit clear`, `lit cancel`, `lit skip-row [N]`,
 * `lit pause`, `lit resume`, `lit check-back` or a Korean form of one. The start-work lifecycle hook owns these words; this hook
 * stays silent for them so a bare `lit` never starts a loop on top of an answer or a cancel.
 */
export function isBoundaryAnswer(prompt) {
    return prompt.length <= 512 && BOUNDARY_ANSWER.test(prompt.trim());
}
