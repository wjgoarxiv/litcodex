// src/session-work.ts — what the session's own Codex record (the rollout file) says about a status question.
//
// `lit now` answers about this session once it has work, and shows the cross-session card while it is fresh. Codex's
// record decides, because it outlives anything the hook could remember: a resume, a fork and a compaction keep it, and
// /clear starts another. At Stop the same record says whether the turn before the question still waits on the user.
import { closeSync, fstatSync, lstatSync, readSync } from "node:fs";
import { StringDecoder } from "node:string_decoder";
import { closingQuestion, detectWaitReason, openRegularFile } from "./live-step.js";
import { isNowRoute, isStatusQuestion } from "./now-question.js";
import { INJECTED } from "./rewind-rollout.js";
import { matchLitTrigger } from "./trigger.js";
const CHUNK_BYTES = 256 * 1024;
/** The base instructions and AGENTS.md stand before the first prompt; past this the record settles nothing. */
const HEAD_BYTES = 4 * 1024 * 1024;
const TAIL_BYTES = 2 * 1024 * 1024;
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
/** What one line of the record says: a prompt the user typed, the agent's words, a compaction, or nothing of these. */
function turnOf(line) {
    let record;
    try {
        record = JSON.parse(line);
    }
    catch {
        return null;
    }
    if (!isRecord(record))
        return null;
    if (record["type"] === "compacted")
        return { who: "compacted" };
    const payload = record["payload"];
    if (!isRecord(payload))
        return null;
    let who;
    let text;
    if (record["type"] === "event_msg" && typeof payload["message"] === "string") {
        if (payload["type"] !== "user_message" && payload["type"] !== "agent_message")
            return null;
        who = payload["type"] === "user_message" ? "user" : "agent";
        text = payload["message"];
    }
    else if (record["type"] === "response_item" &&
        payload["type"] === "message" &&
        Array.isArray(payload["content"])) {
        if (payload["role"] !== "user" && payload["role"] !== "assistant")
            return null;
        who = payload["role"] === "user" ? "user" : "agent";
        text = payload["content"]
            .filter(isRecord)
            .map((part) => (typeof part["text"] === "string" ? part["text"] : ""))
            .join("\n");
    }
    else
        return null;
    // Codex writes its own notes as user messages, a Stop hook's reason among them.
    if (who === "user" && (INJECTED.test(text) || /^\s*<hook_prompt/u.test(text)))
        return null;
    return { who, text: text.trim() };
}
const asksStatus = (text) => isStatusQuestion(text) || isNowRoute(text);
/** Prompts that are no work: a status question, and the older words for the same card. */
const looksOnly = (text) => asksStatus(text) ||
    /^\$(?:litcodex:)?lit-(?:adhd|rewind)(?![\w-])/iu.test(text) ||
    matchLitTrigger(text)?.token === "lit-adhd";
/** Has this session been asked for anything but its status? True also when its record cannot settle it. */
export function sessionHasWork(transcriptPath) {
    if (transcriptPath === null || transcriptPath === "")
        return true;
    const fd = openRegularFile(transcriptPath);
    // Codex may not have written the file yet when the first prompt arrives.
    if (fd === null)
        return lstatSync(transcriptPath, { throwIfNoEntry: false }) !== undefined;
    const isWork = (line) => {
        const turn = turnOf(line);
        return turn?.who === "compacted" || (turn?.who === "user" && !looksOnly(turn.text));
    };
    try {
        const decoder = new StringDecoder("utf8");
        const chunk = Buffer.alloc(CHUNK_BYTES);
        let rest = "";
        for (let total = 0; total < HEAD_BYTES;) {
            const read = readSync(fd, chunk, 0, chunk.length, null);
            if (read === 0)
                return rest !== "" && isWork(rest);
            total += read;
            const lines = (rest + decoder.write(chunk.subarray(0, read))).split("\n");
            rest = lines.pop() ?? "";
            if (lines.some(isWork))
                return true;
        }
        return true;
    }
    catch {
        return true;
    }
    finally {
        closeSync(fd);
    }
}
/**
 * At the Stop of a turn that only asked where things stand: why the turn before it waits on the user, or null. That
 * wait is still open, so this turn may end the way that one did. Null for every other turn.
 */
export function standingWait(transcriptPath) {
    const fd = transcriptPath === null ? null : openRegularFile(transcriptPath);
    if (fd === null)
        return null;
    let lines;
    try {
        const size = fstatSync(fd).size;
        const buffer = Buffer.alloc(Math.min(size, TAIL_BYTES));
        const read = readSync(fd, buffer, 0, buffer.length, size - buffer.length);
        lines = buffer.subarray(0, read).toString("utf8").split("\n");
    }
    catch {
        return null;
    }
    finally {
        closeSync(fd);
    }
    let status = false;
    // The last words of the newest turn that was no status question.
    let words = "";
    for (const line of lines) {
        if (!/"(?:user|assistant|agent_message|user_message)"/u.test(line))
            continue;
        const turn = turnOf(line);
        if (turn === null || turn.who === "compacted")
            continue;
        if (turn.who === "user") {
            status = asksStatus(turn.text);
            if (!status)
                words = "";
        }
        else if (!status)
            words = turn.text;
    }
    if (!status)
        return null;
    return detectWaitReason(words) ?? (closingQuestion(words) === null ? null : "question");
}
