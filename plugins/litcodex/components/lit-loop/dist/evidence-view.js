// src/evidence-view.ts — a read-only view of criteria, lanes and gates.
//
// Prints the three sections from the files the card already reads. It never writes, spawns or calls a model.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { LANE_IDLE_MS, readLaneSet } from "./lane-state.js";
import { codexHomeFrom } from "./live-step.js";
import { autoloopStatus } from "./loop-guards.js";
import { resolveLoopScope } from "./state-paths.js";
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
function readJson(path) {
    try {
        return JSON.parse(readFileSync(path, "utf8"));
    }
    catch {
        return null;
    }
}
function plain(value) {
    return value
        .replace(/[\u0000-\u001f\u007f]/gu, "")
        .replace(/\s+/gu, " ")
        .trim()
        .slice(0, 240);
}
function textOf(value) {
    return typeof value === "string" ? plain(value) : "";
}
function criteriaOf(plan) {
    if (!isRecord(plan) || !Array.isArray(plan["goals"]))
        return [];
    const rows = [];
    for (const goal of plan["goals"]) {
        if (!isRecord(goal))
            continue;
        const list = Array.isArray(goal["criteria"])
            ? goal["criteria"]
            : Array.isArray(goal["successCriteria"])
                ? goal["successCriteria"]
                : [];
        for (const item of list) {
            if (!isRecord(item))
                continue;
            const text = textOf(item["text"]) || textOf(item["scenario"]);
            if (text === "")
                continue;
            rows.push({
                text,
                status: textOf(item["status"]) || "pending",
                evidence: textOf(item["evidence"]) || textOf(item["capturedEvidence"]),
            });
        }
    }
    return rows;
}
function firstPlan(cwd, sessionId) {
    const root = join(cwd, ".litcodex", "lit-loop");
    for (const path of [join(root, "goals.json"), join(root, sessionId, "goals.json")]) {
        if (existsSync(path))
            return readJson(path);
    }
    return null;
}
function gatesOf(cwd, sessionId, env, now) {
    const home = codexHomeFrom(env);
    const stored = home === null ? null : readJson(join(home, "litcodex", "quality-gates.json"));
    const receipt = isRecord(stored) ? stored["receipt_gate"] : null;
    const nudge = isRecord(stored) ? stored["verify_nudge"] : null;
    const loop = readJson(join(cwd, ".litcodex", "lit-loop", sessionId, "autoloop.json"));
    const flat = readJson(join(cwd, ".litcodex", "lit-loop", "autoloop.json"));
    return {
        receiptGate: receipt === "off" || receipt === "shadow" || receipt === "enforce" ? receipt : null,
        verifyNudge: nudge === "on" || nudge === "off" ? nudge : null,
        autoloop: autoloopStatus(isRecord(loop) ? loop : flat, now),
    };
}
/** The three sections. Reads only. */
export function readEvidenceView(cwd, sessionId, env, now = Date.now()) {
    const lanes = readLaneSet(cwd, sessionId, now).lanes.map((lane) => {
        const quietMs = now - lane.at;
        const quiet = quietMs >= LANE_IDLE_MS;
        const minutes = Math.max(10, Math.floor(quietMs / 60_000));
        return {
            name: plain(lane.name ?? lane.agentId),
            quiet,
            note: quiet ? `quiet for ${minutes}m` : lane.steps > 0 ? `${lane.steps} steps` : "starting",
        };
    });
    return { criteria: criteriaOf(firstPlan(cwd, sessionId)), lanes, gates: gatesOf(cwd, sessionId, env, now) };
}
/** The three sections as plain text. */
export function renderEvidenceView(view) {
    const criteria = view.criteria.length === 0
        ? ["No criteria recorded"]
        : view.criteria.map((row) => `- ${row.text} — ${row.status}${row.evidence === "" ? "" : ` — ${row.evidence}`}`);
    const lanes = view.lanes.length === 0
        ? ["No active lanes"]
        : view.lanes.map((row) => `- ${row.name}${row.note === "" ? "" : ` — ${row.note}`}`);
    const gates = [];
    if (view.gates.receiptGate !== null)
        gates.push(`receipt-gate: ${view.gates.receiptGate}`);
    if (view.gates.verifyNudge !== null)
        gates.push(`verify-nudge: ${view.gates.verifyNudge}`);
    const loop = view.gates.autoloop;
    if (loop !== null) {
        const left = loop.minutesLeft === null ? "" : ` · ${loop.minutesLeft} min left`;
        gates.push(`autoloop: ${loop.blocks}/${loop.max}${left}`);
    }
    if (gates.length === 0)
        gates.push("No gate records");
    return ["Criteria & Evidence", ...criteria, "", "Lanes", ...lanes, "", "Gates", ...gates, ""].join("\n");
}
/** `litcodex evidence`. Prints the view and writes nothing. */
export function evidenceCommand(args, io) {
    if (args.includes("--help") || args.includes("-h")) {
        io.stdout.write("Usage: litcodex evidence [--session <id>]\nPrints criteria, lanes and gates. Writes nothing.\n");
        return 0;
    }
    // No flag names the env's session (or the unscoped root); a flag names its own folder.
    const session = resolveLoopScope({ argv: args, env: io.env })?.sessionId ?? "";
    io.stdout.write(renderEvidenceView(readEvidenceView(io.cwd, session, io.env)));
    return 0;
}
