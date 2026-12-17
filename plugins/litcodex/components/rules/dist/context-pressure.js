import { readFileSync } from "node:fs";
const CONTEXT_PRESSURE_MARKERS = [
    "context compacted",
    "context_length_exceeded",
    "skill descriptions were shortened",
    "context_too_large",
    "codex ran out of room in the model's context window",
    "your input exceeds the context window",
    "long threads and multiple compactions",
];
export function hasContextPressureMarker(text) {
    const normalizedText = text.toLowerCase();
    return CONTEXT_PRESSURE_MARKERS.some((marker) => normalizedText.includes(marker));
}
const NOTICE_LEAD = /^[^\p{L}]*(?:(?:error|warning|heads up)\b[^\p{L}]*)?/u;
/** The prompt is itself a context-pressure notice, because it opens with a marker; one that only names it is not. */
export function isContextPressurePrompt(prompt) {
    const opening = prompt.toLowerCase().replace(NOTICE_LEAD, "");
    return CONTEXT_PRESSURE_MARKERS.some((marker) => opening.startsWith(marker));
}
// What Codex records from the user, the model and its tools. A phrase in there was only read or written.
const CONTENT_RECORDS = new Set(["response_item", "session_meta", "turn_context"]);
const HOST_EVENTS = new Set(["error", "warning", "stream_error"]);
/**
 * True when the host itself reported context pressure since the last compaction. Read from the end, so a pressure
 * that a compaction already relieved no longer counts.
 */
export function hostReportedContextPressure(transcript) {
    if (!hasContextPressureMarker(transcript))
        return false;
    for (const line of transcript.split(/\r?\n/).reverse()) {
        const marked = hasContextPressureMarker(line);
        if (!marked && !line.includes('"compacted"'))
            continue;
        let record;
        try {
            record = JSON.parse(line);
        }
        catch {
            if (marked)
                return true;
            continue;
        }
        if (!isRecord(record)) {
            if (marked)
                return true;
            continue;
        }
        if (record["type"] === "compacted")
            return false;
        if (!marked || CONTENT_RECORDS.has(record["type"]))
            continue;
        const payload = record["payload"];
        if (record["type"] === "event_msg" && !(isRecord(payload) && HOST_EVENTS.has(payload["type"])))
            continue;
        return true;
    }
    return false;
}
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
export function transcriptHasContextPressureMarker(transcriptPath) {
    if (transcriptPath === undefined || transcriptPath === null)
        return false;
    try {
        return hostReportedContextPressure(readFileSync(transcriptPath, "utf8"));
    }
    catch (error) {
        if (error instanceof Error)
            return false;
        throw error;
    }
}
