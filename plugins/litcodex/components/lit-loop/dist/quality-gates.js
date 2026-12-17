// src/quality-gates.ts — the three turn-end checks on edited code: the receipt gate, the verify nudge and the
// interface-probe gate.
//
// The catch-all PostToolUse hook records, per session, when code or an interface file was last edited and when a
// check or an interface probe last ran, with the exit status Codex reported. The Stop hook then decides:
// - Receipt gate (`litcodex config receipt-gate off|shadow|enforce`, default shadow): in a lit-loop, litwork or
//   start-work session whose code changed after the last passing check, shadow adds one warning line and a log
//   entry; enforce holds the turn and asks for the check, at most twice per prompt, then lets the turn end with a
//   stop reason.
// - Verify nudge (`litcodex config verify-nudge on|off`, default off): in any session, a turn that ends after a code
//   edit with no check since (a failing check counts) is held once for that edit.
// - Interface-probe gate: a lit workflow turn (not start-work, whose rows name their own probe) that edited a file a
//   browser renders is held until a browser probe ran after the edit, or the reply carries one
//   `Interface limitation: <why>` line; at most twice per prompt, then it passes with a warning.
// A project with no check, a doc-only edit and an unreadable state file stay silent: the stop always goes through.
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { detectCheck } from "./goal-pipeline.js";
import { normalizeSessionId } from "./state-paths.js";
export const QUALITY_DIR = ".litcodex/quality";
const MAX_HOLDS = 2;
const RECEIPT_MODES = new Set(["lit-loop", "litwork", "start-work", "litgoal"]);
const PROBE_MODES = new Set(["lit-loop", "litwork", "litgoal", "frontend-ui-ux", "lit"]);
const EDIT_TOOL = /^(apply_patch|write|Write|edit|Edit|multi_edit|multiedit|MultiEdit|mcp__filesystem__write_file|mcp__filesystem__edit_file)$/u;
const CODE_EXT = new Set(".ts .tsx .js .jsx .mjs .cjs .mts .cts .py .rs .go .java .kt .rb .swift .c .cc .cpp .h .hpp .cs .php .vue .svelte .astro .sh .scala .lua .dart .zig".split(" "));
/** Files a browser renders as the interface; a folder name alone never makes a file one. */
const UI_EXT = new Set(".html .htm .css .scss .sass .less .vue .svelte .astro .jsx .tsx".split(" "));
const CHECK_COMMAND = /\b(?:(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|check|lint|typecheck|verify)\b|vitest|jest|mocha|pytest|unittest|tsc\b|cargo\s+(?:test|check|clippy)|go\s+(?:test|vet)|node\s+--test|make\s+(?:test|check)|ruff|mypy|eslint|biome)/u;
/** A browser probe: the frontend-ui-ux extension's probe scripts, or a common browser test runner. */
const PROBE_COMMAND = /(?:frontend-ui-ux\/scripts\/(?:probe|page-probe|lock-probe|hover-probe)\.mjs|\b(?:playwright|agent-browser|puppeteer|cypress\s+run|lighthouse|pa11y|backstop)\b)/u;
const EMPTY = {
    codeEditAt: null,
    uiEditAt: null,
    check: null,
    probe: null,
    nudgedEditAt: null,
    holds: null,
};
/** `<CODEX_HOME>/litcodex/quality-gates.json`, written by `litcodex config receipt-gate|verify-nudge`. */
export function qualitySettings(codexHome) {
    let stored = {};
    try {
        if (codexHome !== null) {
            const parsed = JSON.parse(readFileSync(join(codexHome, "litcodex", "quality-gates.json"), "utf8"));
            if (typeof parsed === "object" && parsed !== null)
                stored = parsed;
        }
    }
    catch {
        // No setting: the defaults apply.
    }
    const gate = stored["receipt_gate"];
    return {
        receiptGate: gate === "off" || gate === "enforce" ? gate : "shadow",
        verifyNudge: stored["verify_nudge"] === "on" ? "on" : "off",
    };
}
/** The exit status in a Codex tool response (`Exit code: N`, `Process exited with code N`, or a field); else null. */
export function toolExit(response) {
    if (typeof response === "object" && response !== null) {
        const record = response;
        for (const key of ["exit_code", "exitCode"])
            if (typeof record[key] === "number")
                return record[key];
        return null;
    }
    if (typeof response !== "string")
        return null;
    const match = /(?:^|\n)\s*(?:Exit code:|Process exited with code)\s*(-?\d+)/u.exec(response);
    return match === null ? null : Number(match[1]);
}
function statePath(cwd, sessionId) {
    const id = normalizeSessionId(sessionId);
    return id === null ? null : join(cwd, QUALITY_DIR, `${id}.json`);
}
/** The state, EMPTY when there is none yet, or null when it exists but cannot be read. */
function readState(path) {
    let text;
    try {
        text = readFileSync(path, "utf8");
    }
    catch (error) {
        return error.code === "ENOENT" ? { ...EMPTY } : null;
    }
    try {
        const parsed = JSON.parse(text);
        return typeof parsed === "object" && parsed !== null ? { ...EMPTY, ...parsed } : null;
    }
    catch {
        return null;
    }
}
function writeState(path, state) {
    try {
        mkdirSync(join(path, ".."), { recursive: true });
        const temp = `${path}.${process.pid}.tmp`;
        writeFileSync(temp, `${JSON.stringify(state)}\n`, "utf8");
        renameSync(temp, path);
        return true;
    }
    catch {
        return false;
    }
}
/** Paths an edit tool call names: apply_patch file headers, or the write/edit tool's path field. */
function editedPaths(input) {
    const text = typeof input === "string" ? input : null;
    const record = typeof input === "object" && input !== null ? input : {};
    const patch = text ??
        (typeof record["command"] === "string"
            ? record["command"]
            : typeof record["input"] === "string"
                ? record["input"]
                : null);
    if (patch !== null) {
        return [...patch.matchAll(/^\*\*\* (?:Add|Update) File: (.+)$/gmu)].map((m) => (m[1] ?? "").trim());
    }
    for (const key of ["file_path", "path"])
        if (typeof record[key] === "string")
            return [record[key]];
    return [];
}
/** PostToolUse: note a code or interface edit, or a check or probe run with its exit status. Never throws. */
export function recordQualityToolUse(event, now) {
    try {
        if (typeof event !== "object" || event === null)
            return;
        const record = event;
        const { session_id: sessionId, cwd, tool_name: tool } = record;
        if (typeof sessionId !== "string" || typeof cwd !== "string" || typeof tool !== "string")
            return;
        const path = statePath(cwd, sessionId);
        if (path === null)
            return;
        let change = null;
        if (EDIT_TOOL.test(tool)) {
            const exts = editedPaths(record["tool_input"]).map((p) => extname(p).toLowerCase());
            const code = exts.some((e) => CODE_EXT.has(e));
            const ui = exts.some((e) => UI_EXT.has(e));
            if (code || ui)
                change = { ...(code ? { codeEditAt: now } : {}), ...(ui ? { uiEditAt: now } : {}) };
        }
        else if (tool === "Bash" || tool === "shell" || tool === "exec_command") {
            const input = record["tool_input"];
            const command = typeof input === "object" &&
                input !== null &&
                typeof input["command"] === "string"
                ? input["command"]
                : null;
            if (command === null)
                return;
            const run = { at: now, command: command.slice(0, 200), exit: toolExit(record["tool_response"]) };
            if (PROBE_COMMAND.test(command))
                change = { probe: run };
            else if (CHECK_COMMAND.test(command))
                change = { check: run };
        }
        if (change === null)
            return;
        const state = readState(path);
        if (state !== null)
            writeState(path, { ...state, ...change });
    }
    catch {
        // The record only feeds the turn-end checks; a tool call never fails because of it.
    }
}
const NOTE_PATHS = 12;
/**
 * X22: the checks one edit earned, as one short note for the model, or null when it earned none. Code earns the code
 * check, a file a browser renders earns the interface probe; a doc edit earns nothing. Added comments are named by the
 * comment checker's own hook. A large edit gets a count instead of the file list.
 */
export function earnedChecksNote(event, cwd) {
    if (typeof event !== "object" || event === null)
        return null;
    const record = event;
    if (typeof record["tool_name"] !== "string" || !EDIT_TOOL.test(record["tool_name"]))
        return null;
    const paths = editedPaths(record["tool_input"]);
    const code = paths.filter((p) => CODE_EXT.has(extname(p).toLowerCase()));
    const ui = paths.filter((p) => UI_EXT.has(extname(p).toLowerCase()));
    if (code.length === 0 && ui.length === 0)
        return null;
    const list = (files) => (files.length > NOTE_PATHS ? `${files.length} files` : files.join(", "));
    const parts = [];
    if (code.length > 0) {
        const check = detectCheck(cwd);
        parts.push(`code check (${check === null ? "the project's check" : `\`${check}\``}): ${list(code)}`);
    }
    if (ui.length > 0)
        parts.push(`interface probe: ${list(ui)}`);
    return `This edit earned: ${parts.join("; ")}. Run them before you finish.`;
}
const PASS = { block: null, notes: [], stopReason: null };
const LIMITATION = /^\s*Interface limitation:\s*(\S.*)$/mu;
function log(cwd, sessionId, entry) {
    try {
        appendFileSync(join(cwd, QUALITY_DIR, `${normalizeSessionId(sessionId)}.log.jsonl`), `${JSON.stringify(entry)}\n`);
    }
    catch {
        // The shadow log is best effort.
    }
}
/** Stop: the receipt gate, the verify nudge and the interface-probe gate, in that order. Fails open. */
export function evaluateQualityStop(input) {
    try {
        const path = statePath(input.cwd, input.sessionId);
        if (path === null)
            return PASS;
        const state = readState(path);
        if (state === null)
            return PASS;
        const settings = qualitySettings(input.codexHome);
        const turn = input.turnId ?? "";
        const holds = state.holds?.turn === turn ? { ...state.holds } : { turn, receipt: 0, probe: 0 };
        const notes = [];
        const hold = (next, reason) => writeState(path, { ...state, ...next, holds })
            ? { block: reason, notes, stopReason: null }
            : { ...PASS, notes };
        const check = detectCheck(input.cwd);
        const edit = state.codeEditAt;
        // Q01: code changed after the last passing check (an unknown exit status is not held against the run).
        const passed = state.check !== null && (state.check.exit ?? 0) === 0;
        const unreceipted = edit !== null && check !== null && !(passed && (state.check?.at ?? 0) >= edit);
        if (settings.receiptGate !== "off" && unreceipted && input.mode !== null && RECEIPT_MODES.has(input.mode)) {
            if (settings.receiptGate === "shadow") {
                log(input.cwd, input.sessionId, { gate: "receipt", at: input.now, check, editAt: edit });
                notes.push(`Receipt gate (shadow): code changed after the last passing check; run \`${check}\`.`);
            }
            else if (holds.receipt < MAX_HOLDS) {
                holds.receipt += 1;
                return hold({}, `Code changed after the last passing check. Run \`${check}\` now, fix what fails, and report the result before you finish.`);
            }
            else {
                writeState(path, { ...state, holds });
                return {
                    block: null,
                    notes,
                    stopReason: `The receipt gate held this turn twice and \`${check}\` still has no passing run after the last edit.`,
                };
            }
        }
        // Q02: once per edit, a turn that ends with no check since the edit (a failing check counts).
        const checkedSince = state.check !== null && edit !== null && state.check.at >= edit;
        if (settings.verifyNudge === "on" && edit !== null && !checkedSince && state.nudgedEditAt !== edit) {
            const named = check === null ? "the project's check" : `\`${check}\``;
            return hold({ nudgedEditAt: edit }, `Code was edited and no check ran since. Run ${named} and report the result.`);
        }
        // Q03: a lit workflow turn that edited an interface file needs a clean probe after the edit.
        const ui = state.uiEditAt;
        const armed = ui !== null &&
            input.mode !== null &&
            PROBE_MODES.has(input.mode) &&
            input.turnStartedAt !== null &&
            ui >= input.turnStartedAt;
        const probed = state.probe !== null && ui !== null && state.probe.at >= ui && (state.probe.exit ?? 0) === 0;
        if (armed && !probed) {
            const limitation = LIMITATION.exec(input.lastMessage ?? "");
            if (limitation !== null) {
                notes.push(`Interface probe skipped: ${(limitation[1] ?? "").trim().slice(0, 200)}`);
            }
            else if (holds.probe < MAX_HOLDS) {
                holds.probe += 1;
                return hold({}, "An interface file changed in this turn and no browser probe ran cleanly after it. Run the interface probe (for example `npx playwright test` or agent-browser) and fix what it finds, or end your reply with one line `Interface limitation: <why>`.");
            }
            else {
                writeState(path, { ...state, holds });
                notes.push("Interface probe: still no clean run after the last interface edit; the turn ends unprobed.");
            }
        }
        return { ...PASS, notes };
    }
    catch {
        return PASS;
    }
}
