// src/skill-plan-stop.ts — the Stop check for a bare-`lit` skill plan (A3, B5).
//
// The prompt hook stores the companions a plan holds the turn to (installed ones only) in the session's lit-loop
// folder. At Stop the turn is read back from the Codex transcript: a companion counts as loaded when a tool call read
// its SKILL.md (an extension only from an installed copy under `.codex/skills`, `.agents/skills` or
// `$CODEX_HOME/skills`, never from the `litcodex` stub), and as skipped when the model wrote `SKIP <skill>: <reason>`.
// One block per plan names whatever is still neither; a re-entry Stop, a turn that ends on a question, a subagent's
// Stop and an active start-work run pass. Every fs failure passes.
import { closeSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, renameSync, rmSync, writeFileSync, } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { litLoopDir, resolveLoopScope } from "./state-paths.js";
const VERSION = 1;
const TAIL_BYTES = 4 * 1024 * 1024;
function recordPath(cwd, sessionId) {
    const scope = resolveLoopScope({ argv: ["--session", sessionId] });
    if (scope === undefined || !isAbsolute(cwd))
        return null;
    return join(litLoopDir(cwd, scope), "skill-plan.json");
}
function readRecord(path) {
    try {
        const parsed = JSON.parse(readFileSync(path, "utf8"));
        if (typeof parsed !== "object" || parsed === null)
            return null;
        const record = parsed;
        if (record["version"] !== VERSION || !Array.isArray(record["skills"]))
            return null;
        const skills = record["skills"].filter((skill) => typeof skill === "object" &&
            skill !== null &&
            typeof skill["id"] === "string" &&
            /^[a-z][a-z0-9-]{0,63}$/u.test(skill["id"]) &&
            typeof skill["extension"] === "boolean");
        return { version: VERSION, skills, blocked: record["blocked"] === true };
    }
    catch {
        return null;
    }
}
function writeRecord(path, record) {
    mkdirSync(join(path, ".."), { recursive: true });
    const tmp = `${path}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(record)}\n`);
    renameSync(tmp, path);
}
function clearRecord(path) {
    try {
        rmSync(path, { force: true });
    }
    catch {
        // A record that cannot be removed is checked again; it blocks no more than once.
    }
}
/** Store (or clear, when `skills` is empty) the companions this session's turn must load or skip. Never throws. */
export function recordSkillPlan(cwd, sessionId, skills) {
    const path = recordPath(cwd, sessionId);
    if (path === null)
        return;
    try {
        if (skills.length === 0)
            clearRecord(path);
        else
            writeRecord(path, { version: VERSION, skills, blocked: false });
    }
    catch {
        // A failed write only turns the check off for this plan.
    }
}
function isRecordValue(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
function textOf(content) {
    if (typeof content === "string")
        return content;
    if (!Array.isArray(content))
        return "";
    return content
        .filter(isRecordValue)
        .map((item) => (typeof item["text"] === "string" ? item["text"] : ""))
        .join("\n");
}
/** The tool calls and the assistant's words since the last user message, from the transcript's tail. */
function readTurn(transcriptPath) {
    const turn = { calls: [], words: [] };
    if (transcriptPath === null || !isAbsolute(transcriptPath))
        return turn;
    let text;
    let fd = null;
    try {
        fd = openSync(transcriptPath, "r");
        const size = fstatSync(fd).size;
        const length = Math.min(size, TAIL_BYTES);
        const buffer = Buffer.alloc(length);
        readSync(fd, buffer, 0, length, size - length);
        text = buffer.toString("utf8");
        if (length < size)
            text = text.slice(text.indexOf("\n") + 1);
    }
    catch {
        return turn;
    }
    finally {
        if (fd !== null)
            closeSync(fd);
    }
    for (const line of text.split("\n")) {
        let record;
        try {
            record = JSON.parse(line);
        }
        catch {
            continue;
        }
        if (!isRecordValue(record) || !isRecordValue(record["payload"]))
            continue;
        const payload = record["payload"];
        if (record["type"] === "event_msg" && payload["type"] === "user_message") {
            turn.calls = [];
            turn.words = [];
        }
        else if (record["type"] === "event_msg" && payload["type"] === "agent_message") {
            if (typeof payload["message"] === "string")
                turn.words.push(payload["message"]);
        }
        else if (record["type"] === "response_item") {
            if (payload["type"] === "message" && payload["role"] === "assistant")
                turn.words.push(textOf(payload["content"]));
            else if (payload["type"] === "function_call" ||
                payload["type"] === "custom_tool_call" ||
                payload["type"] === "local_shell_call") {
                turn.calls.push(JSON.stringify(payload).replaceAll("\\\\", "/"));
            }
        }
    }
    return turn;
}
const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
/** A core skill counts from any copy; an extension only from an installed copy, never the `litcodex` stub. */
function loaded(skill, calls, codexHome) {
    const id = literal(skill.id);
    const any = new RegExp(`(?:^|[^A-Za-z0-9_-])${id}/SKILL\\.md`, "u");
    const installed = new RegExp(`(?:\\.codex|\\.agents${codexHome === null ? "" : `|${literal(codexHome.replaceAll("\\", "/"))}`})/skills/${id}/SKILL\\.md`, "u");
    return calls.some((call) => (skill.extension ? installed.test(call) : any.test(call)));
}
function skipped(skill, words) {
    const line = new RegExp(`^\\s*SKIP\\s+(?:litcodex:)?${literal(skill.id)}\\s*:\\s*\\S`, "mu");
    return words.some((text) => line.test(text));
}
/**
 * True while this session owns an active start-work run in `cwd` or a folder above it, as start-work finds its
 * run from a sub folder; that run's own Stop decides the turn.
 */
function startWorkActive(cwd, sessionId) {
    for (let dir = resolve(cwd), level = 0; level < 64; dir = dirname(dir), level += 1) {
        if (ownsActiveRun(dir, sessionId))
            return true;
        if (dirname(dir) === dir)
            break;
    }
    return false;
}
function ownsActiveRun(dir, sessionId) {
    try {
        const state = JSON.parse(readFileSync(join(dir, ".litcodex", "start-work", "state.json"), "utf8"));
        if (!isRecordValue(state) || !isRecordValue(state["works"]))
            return false;
        const id = state["active_work_id"];
        const work = typeof id === "string" ? state["works"][id] : undefined;
        return (isRecordValue(work) &&
            work["status"] === "active" &&
            Array.isArray(work["session_ids"]) &&
            work["session_ids"].includes(`codex:${sessionId}`));
    }
    catch {
        return false;
    }
}
/** The block reason when a planned skill was neither loaded nor skipped this turn, else null (the turn may end). */
export function evaluateSkillPlanStop(input) {
    const path = recordPath(input.cwd, input.sessionId);
    if (path === null)
        return null;
    const record = readRecord(path);
    if (record === null)
        return null;
    if (input.waiting || startWorkActive(input.cwd, input.sessionId))
        return null;
    if (input.stopHookActive || record.blocked) {
        clearRecord(path);
        return null;
    }
    const turn = readTurn(input.transcriptPath);
    const words = input.lastMessage === null ? turn.words : [...turn.words, input.lastMessage];
    const missing = record.skills.filter((skill) => !loaded(skill, turn.calls, input.codexHome) && !skipped(skill, words));
    if (missing.length === 0) {
        clearRecord(path);
        return null;
    }
    try {
        writeRecord(path, { ...record, blocked: true });
    }
    catch {
        return null;
    }
    const names = missing.map((skill) => `\`${skill.id}\``).join(", ");
    return `LitCodex skill plan: ${names} ${missing.length === 1 ? "was" : "were"} planned for this turn but neither loaded nor skipped. Read each one's SKILL.md now (an extension from its installed copy under \`$CODEX_HOME/skills\` or \`.agents/skills\`, never the litcodex stub) and do its part, or write one line \`SKIP <skill>: <reason>\` for each. This check stops the turn once.`;
}
