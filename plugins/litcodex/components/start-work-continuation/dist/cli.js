#!/usr/bin/env node
import { resolve } from "node:path";
import { stdin as processStdin, stdout as processStdout } from "node:process";
import { finalizeLane, loadRun } from "./autopilot.js";
import { readAutopilot } from "./autopilot-store.js";
import { recordPlanApproval, runStopHook, runUserPromptSubmitHook, settleFinishedForStart } from "./codex-hook.js";
import { findLifecycleRoot } from "./lifecycle-root.js";
import { initializeWork, isBoundedLifecycleText, LifecycleStoreError, repairLedger, START_WORK_MAX_DISPLAY_BYTES, START_WORK_MAX_STDIN_BYTES, transitionWork, } from "./lifecycle-store.js";
import { analyzePlanProgress } from "./plan-progress.js";
import { PlanPublisherError, publishPlan } from "./plan-publisher.js";
import { runPreToolUseFallback, runPreToolUseHook, uncheckedDecision } from "./pre-tool-hook.js";
import { restoreSnapshot } from "./snapshot.js";
import { diagnoseLifecycle } from "./work-state-reader.js";
import { beginZeroTouch } from "./zero-touch.js";
const USAGE = "Usage: litcodex-start-work-continuation init | analyze-plan | publish-plan --cwd <path> --slug <slug> | hook <stop|user-prompt-submit|pre-tool-use> | transition <pause|cancel|complete> | restore <work-id> [--exact] [--cwd <path>] | record-start | doctor --cwd <path> --json | repair-ledger --cwd <path> | lane-finalize --cwd <path> --session-id <id> --lane <lane>\n";
// Declared before the dispatch below: its top-level awaits run before any later `const` is initialised.
const STDIN_HEAD_BYTES = 65_536;
const command = process.argv[2];
const subcommand = process.argv[3];
const publishPlanArgs = command === "publish-plan" ? parsePublishPlanArgs(process.argv.slice(3)) : null;
if (command === "init" && subcommand === undefined) {
    await runInitCli();
}
else if (command === "analyze-plan" && subcommand === undefined) {
    await runAnalyzePlanCli();
}
else if (publishPlanArgs !== null) {
    await runPublishPlanCli(publishPlanArgs);
}
else if (command === "hook" &&
    (subcommand === "stop" || subcommand === "user-prompt-submit" || subcommand === "pre-tool-use")) {
    await runHookCli(subcommand);
}
else if (command === "record-start" && subcommand === undefined) {
    await runRecordStartCli();
}
else if (command === "restore" && subcommand !== undefined) {
    runRestoreCli(process.argv.slice(3));
}
else if (command === "hook" && subcommand === "subagent-stop") {
    process.exitCode = 0;
}
else if (command === "transition" && isCliTransitionAction(subcommand)) {
    await runTransitionCli(subcommand);
}
else if (command === "doctor" &&
    process.argv[3] === "--cwd" &&
    process.argv[5] === "--json" &&
    process.argv.length === 6) {
    runDoctorCli(process.argv[4]);
}
else if (command === "repair-ledger" && process.argv[3] === "--cwd" && process.argv.length === 5) {
    runRepairLedgerCli(process.argv[4]);
}
else if (command === "lane-finalize" &&
    process.argv.length === 9 &&
    process.argv[3] === "--cwd" &&
    process.argv[5] === "--session-id" &&
    process.argv[7] === "--lane") {
    runLaneFinalizeCli(process.argv[4] ?? "", process.argv[6] ?? "", process.argv[8] ?? "");
}
else {
    process.stderr.write(USAGE);
    process.exitCode = 1;
}
function runLaneFinalizeCli(cwd, sessionId, lane) {
    const result = finalizeLane(resolve(cwd), sessionId, lane);
    if (result.ok) {
        processStdout.write(`Closed lane ${result.lane}; the run no longer waits for it.\n`);
        return;
    }
    process.stderr.write(`lane-finalize refused: ${result.reason}.\n`);
    process.exitCode = 1;
}
async function runHookCli(kind) {
    const { text: raw, head } = await readStdinParts();
    if (raw !== null && raw.trim().length === 0)
        return;
    const parsed = raw === null ? undefined : parseJson(raw);
    let output = "";
    if (kind === "pre-tool-use") {
        // Input the guard cannot check is denied for a session that owns a run, or when it names no session.
        if (parsed === undefined) {
            output = runPreToolUseFallback(head);
        }
        else {
            try {
                output = runPreToolUseHook(parsed);
            }
            catch {
                const record = typeof parsed === "object" && parsed !== null ? parsed : {};
                output = uncheckedDecision(record["session_id"], record["cwd"]);
            }
        }
    }
    else if (parsed === undefined) {
        return;
    }
    else {
        output = kind === "stop" ? runStopHook(parsed) : runUserPromptSubmitHook(parsed);
    }
    if (output.length > 0)
        processStdout.write(output);
}
async function runTransitionCli(action) {
    const raw = await readStdin();
    if (raw === null)
        return fail("INPUT_TOO_LARGE", "transition stdin exceeded its byte limit");
    const parsed = parseJson(raw);
    if (!isTransitionCliInput(parsed, action))
        return fail("INPUT_INVALID", invalidInput("transition", transitionProblems(parsed, action)));
    try {
        const result = transitionWork(parsed.cwd, {
            action,
            expectedRevision: parsed.expected_revision,
            sessionId: parsed.session_id,
            transitionId: parsed.transition_id,
            workId: parsed.work_id,
            reasonCode: parsed.reason_code,
            ...(parsed.boundary === undefined ? {} : { boundary: parsed.boundary }),
            ...(parsed.grant === undefined ? {} : { grant: parsed.grant }),
            ...(parsed.authority === undefined
                ? {}
                : {
                    authority: {
                        authorityId: parsed.authority.authority_id,
                        allowedRoots: parsed.authority.allowed_roots,
                        allowedActions: parsed.authority.allowed_actions,
                        forbiddenActions: parsed.authority.forbidden_actions,
                    },
                }),
        });
        const work = result.state.works[result.event.workId];
        if (work === undefined)
            return fail("STATE_INVALID", "active work disappeared");
        processStdout.write(`${JSON.stringify({
            ok: true,
            changed: result.changed,
            revision: result.state.revision,
            status: work.status,
            kind: result.event.kind,
            ...(result.outcome === undefined ? {} : { outcome: result.outcome }),
            parked: work.parked_boundaries?.length ?? 0,
        })}\n`);
    }
    catch (error) {
        // The store's own code reaches the model, so a protected, denied or full queue stays distinguishable.
        if (error instanceof LifecycleStoreError)
            return fail(error.code, error.message);
        return fail("TRANSITION_FAILED", error instanceof Error ? error.message : "transition failed");
    }
}
async function runInitCli() {
    const raw = await readStdin();
    if (raw === null)
        return fail("INPUT_TOO_LARGE", "init stdin exceeded its byte limit");
    const parsed = parseJson(raw);
    if (!isInitCliInput(parsed))
        return fail("INPUT_INVALID", invalidInput("init", initProblems(parsed)));
    try {
        const result = initializeWork(parsed.cwd, {
            initId: parsed.init_id,
            expectedRevision: parsed.expected_revision,
            workId: parsed.work_id,
            plan: parsed.plan,
            planName: parsed.plan_name,
            sessionId: parsed.session_id,
            worktreePath: parsed.worktree_path,
            authority: {
                authorityId: parsed.authority.authority_id,
                allowedRoots: parsed.authority.allowed_roots,
                allowedActions: parsed.authority.allowed_actions,
                forbiddenActions: parsed.authority.forbidden_actions,
            },
        });
        const work = result.state.works[result.event.workId];
        if (work === undefined)
            return fail("STATE_INVALID", "initialized work disappeared");
        // The mode and the snapshot are settled once, when the run is created; a replay of the same init takes none.
        const run = result.changed ? loadRun(parsed.cwd, parsed.session_id) : null;
        const begun = run === null ? null : beginZeroTouch(run);
        processStdout.write(`${JSON.stringify({ ok: true, changed: result.changed, revision: result.state.revision, status: work.status, kind: result.event.kind, ...(begun === null ? {} : { autonomy: begun.autonomy, ...(begun.note === null ? {} : { autonomy_note: begun.note }) }) })}\n`);
    }
    catch (error) {
        return fail("INIT_FAILED", error instanceof Error ? error.message : "init failed");
    }
}
/**
 * `record-start` (stdin: `{cwd, session_id, selector, turn_id?, settle_only?}`): lit-loop's hand-over of a plan question's `yes` or
 * `go`; records the typed-start consent and, like a typed start, records a run whose rows are all ticked as finished
 * (`settled` is the sentence to show, else null).
 */
async function runRecordStartCli() {
    const raw = await readStdin();
    const parsed = raw === null ? undefined : parseJson(raw);
    const record = typeof parsed === "object" && parsed !== null ? parsed : {};
    const { cwd, session_id: sessionId, selector } = record;
    if (typeof cwd !== "string" || typeof sessionId !== "string" || typeof selector !== "string") {
        fail("INPUT_INVALID", "record-start takes {cwd, session_id, selector}");
        return;
    }
    const turnId = typeof record["turn_id"] === "string" && record["turn_id"] !== "" ? record["turn_id"] : "record-start";
    const settled = settleFinishedForStart(findLifecycleRoot(cwd, { wantSession: sessionId }), { sessionId, turnId, cwd }, selector);
    // `settle_only`: a `go` after a brief starts the plan as if typed, but records no consent of its own.
    const plan = record["settle_only"] === true ? null : recordPlanApproval(cwd, sessionId, selector);
    processStdout.write(`${JSON.stringify({ ok: true, settled, plan })}\n`);
}
/** `restore <work-id> [--exact] [--cwd <path>]`: puts a zero-touch run's project back as it was when the run started. */
function runRestoreCli(args) {
    const id = args[0] ?? "";
    let cwd = process.cwd();
    let exact = false;
    for (let index = 1; index < args.length; index += 1) {
        const word = args[index];
        if (word === "--exact")
            exact = true;
        else if (word === "--cwd" && args[index + 1] !== undefined)
            cwd = args[++index] ?? cwd;
        else {
            fail("INPUT_INVALID", "restore takes <work-id> [--exact] [--cwd <path>]");
            return;
        }
    }
    const root = resolve(cwd);
    const point = readAutopilot(root).works[id]?.restore_point;
    const project = point?.ok === true && point.project !== undefined ? point.project : root;
    try {
        processStdout.write(`${JSON.stringify(restoreSnapshot(project, root, id, { exact }))}\n`);
    }
    catch (error) {
        fail("RESTORE_FAILED", error instanceof Error ? error.message : "restore failed");
    }
}
async function runAnalyzePlanCli() {
    const markdown = await readStdin();
    if (markdown === null)
        return fail("INPUT_TOO_LARGE", "plan stdin exceeded its byte limit");
    const progress = analyzePlanProgress(markdown);
    if (!progress.contractValid)
        return fail("PLAN_EMPTY", "start-work plan requires real Todos and final verification checkbox rows");
    processStdout.write(`${JSON.stringify({ ok: true, progress })}\n`);
}
async function runPublishPlanCli(args) {
    const markdown = await readStdin();
    if (markdown === null)
        return fail("INPUT_TOO_LARGE", "plan stdin exceeded its byte limit");
    try {
        const result = publishPlan(args.cwd, args.slug, markdown);
        processStdout.write(`${JSON.stringify({ ok: true, path: result.path, progress: result.progress })}\n`);
    }
    catch (error) {
        if (error instanceof PlanPublisherError)
            return fail(error.code, error.message);
        return fail("PLAN_WRITE_FAILED", "atomic plan write failed");
    }
}
function runDoctorCli(cwd) {
    if (!isBoundedLifecycleText(cwd)) {
        fail("INPUT_INVALID", "doctor cwd is invalid");
        return;
    }
    const diagnostic = diagnoseLifecycle(cwd);
    processStdout.write(`${JSON.stringify(diagnostic)}\n`);
    if (!diagnostic.ok)
        process.exitCode = 2;
}
/** Settle a ledger split by parallel writers; the losing lines go to `ledger.quarantine.jsonl`. */
function runRepairLedgerCli(cwd) {
    if (!isBoundedLifecycleText(cwd)) {
        fail("INPUT_INVALID", "repair-ledger cwd is invalid");
        return;
    }
    try {
        processStdout.write(`${JSON.stringify({ ok: true, ...repairLedger(resolve(cwd)) })}\n`);
    }
    catch (error) {
        if (error instanceof LifecycleStoreError)
            fail(error.code, error.message);
        else
            throw error;
    }
}
function fail(code, message) {
    process.stderr.write(`${JSON.stringify({ ok: false, error: { code, message } })}\n`);
    process.exitCode = 2;
}
function isTransitionCliInput(value, action) {
    if (!isRecord(value))
        return false;
    const allowed = new Set([
        "cwd",
        "session_id",
        "expected_revision",
        "transition_id",
        "work_id",
        "reason_code",
        "boundary",
        "grant",
        "authority",
    ]);
    if (Object.keys(value).some((key) => !allowed.has(key)))
        return false;
    const basic = isBoundedLifecycleText(value["cwd"]) &&
        isBoundedLifecycleText(value["session_id"]) &&
        Number.isSafeInteger(value["expected_revision"]) &&
        value["expected_revision"] >= 0 &&
        isBoundedLifecycleText(value["transition_id"]) &&
        isBoundedLifecycleText(value["work_id"]) &&
        isReasonCode(value["reason_code"]);
    if (!basic)
        return false;
    const boundary = value["boundary"] === undefined ? undefined : parseBoundary(value["boundary"]);
    const grant = value["grant"] === undefined ? undefined : parseGrant(value["grant"]);
    const authority = value["authority"] === undefined ? undefined : parseAuthority(value["authority"]);
    if ((value["boundary"] !== undefined && boundary === undefined) ||
        (value["grant"] !== undefined && grant === undefined)) {
        return false;
    }
    if (value["authority"] !== undefined && authority === undefined)
        return false;
    if (action === "pause")
        return boundary !== undefined && grant === undefined && isPauseReason(value["reason_code"]);
    if (action === "resume")
        return boundary !== undefined && grant !== undefined && value["reason_code"] === "explicit_user_resume";
    return boundary === undefined && grant === undefined;
}
function isInitCliInput(value) {
    if (!isRecord(value))
        return false;
    const allowed = new Set([
        "cwd",
        "init_id",
        "expected_revision",
        "work_id",
        "plan",
        "plan_name",
        "session_id",
        "worktree_path",
        "authority",
    ]);
    if (Object.keys(value).some((key) => !allowed.has(key)) || !isRecord(value["authority"]))
        return false;
    const authority = value["authority"];
    const authorityKeys = new Set(["authority_id", "allowed_roots", "allowed_actions", "forbidden_actions"]);
    if (Object.keys(authority).some((key) => !authorityKeys.has(key)))
        return false;
    return (isBoundedLifecycleText(value["cwd"]) &&
        isBoundedLifecycleText(value["init_id"]) &&
        Number.isSafeInteger(value["expected_revision"]) &&
        value["expected_revision"] >= 0 &&
        isBoundedLifecycleText(value["work_id"]) &&
        isBoundedLifecycleText(value["plan"]) &&
        isBoundedLifecycleText(value["plan_name"], START_WORK_MAX_DISPLAY_BYTES) &&
        isBoundedLifecycleText(value["session_id"]) &&
        (value["worktree_path"] === null || isBoundedLifecycleText(value["worktree_path"])) &&
        parseAuthority(authority) !== undefined);
}
function isCliTransitionAction(value) {
    return value === "pause" || value === "cancel" || value === "complete";
}
function parsePublishPlanArgs(args) {
    if (args.length !== 4 || args[0] !== "--cwd" || args[2] !== "--slug")
        return null;
    const cwd = args[1];
    const slug = args[3];
    return typeof cwd === "string" && cwd.length > 0 && typeof slug === "string" && slug.length > 0
        ? { cwd, slug }
        : null;
}
function parseJson(raw) {
    try {
        return JSON.parse(raw);
    }
    catch (error) {
        if (error instanceof SyntaxError)
            return undefined;
        throw error;
    }
}
async function readStdin() {
    return (await readStdinParts()).text;
}
/** Standard input up to its byte limit (`text` null past it), plus its first 64 KiB kept either way. */
function readStdinParts() {
    return new Promise((resolve) => {
        const chunks = [];
        let headBuffer = Buffer.alloc(0);
        let bytes = 0;
        let oversized = false;
        processStdin.on("data", (chunk) => {
            const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
            if (headBuffer.byteLength < STDIN_HEAD_BYTES)
                headBuffer = Buffer.concat([headBuffer, buffer]).subarray(0, STDIN_HEAD_BYTES);
            bytes += buffer.byteLength;
            if (bytes > START_WORK_MAX_STDIN_BYTES) {
                oversized = true;
                chunks.length = 0;
                return;
            }
            if (!oversized)
                chunks.push(buffer);
        });
        const finish = () => resolve({
            text: oversized ? null : Buffer.concat(chunks).toString("utf8"),
            head: headBuffer.toString("utf8"),
        });
        processStdin.once("error", finish);
        processStdin.once("end", finish);
    });
}
function isBoundedStringArray(value) {
    return (Array.isArray(value) &&
        value.length > 0 &&
        value.length <= 64 &&
        value.every((item) => isBoundedLifecycleText(item)));
}
function isReasonCode(value) {
    return (value === "authorization_required" ||
        value === "credential_required" ||
        value === "host_capability_required" ||
        value === "explicit_user_resume" ||
        value === "user_cancelled" ||
        value === "completed");
}
function parseAuthority(value) {
    if (!isRecord(value))
        return undefined;
    const keys = new Set(["authority_id", "allowed_roots", "allowed_actions", "forbidden_actions"]);
    if (Object.keys(value).some((key) => !keys.has(key)))
        return undefined;
    return isBoundedLifecycleText(value["authority_id"]) &&
        isBoundedStringArray(value["allowed_roots"]) &&
        isBoundedStringArray(value["allowed_actions"]) &&
        isBoundedStringArray(value["forbidden_actions"])
        ? {
            authority_id: value["authority_id"],
            allowed_roots: value["allowed_roots"],
            allowed_actions: value["allowed_actions"],
            forbidden_actions: value["forbidden_actions"],
        }
        : undefined;
}
function parseBoundary(value) {
    if (!isRecord(value))
        return undefined;
    const keys = new Set(["boundary_id", "authority_id", "action", "root"]);
    if (Object.keys(value).some((key) => !keys.has(key)))
        return undefined;
    return isBoundedLifecycleText(value["boundary_id"]) &&
        isBoundedLifecycleText(value["authority_id"]) &&
        isBoundedLifecycleText(value["action"]) &&
        isBoundedLifecycleText(value["root"])
        ? {
            boundary_id: value["boundary_id"],
            authority_id: value["authority_id"],
            action: value["action"],
            root: value["root"],
        }
        : undefined;
}
function parseGrant(value) {
    if (!isRecord(value))
        return undefined;
    const keys = new Set(["grant_id", "authority_id", "boundary_id", "action", "root"]);
    if (Object.keys(value).some((key) => !keys.has(key)))
        return undefined;
    return isBoundedLifecycleText(value["grant_id"]) &&
        isBoundedLifecycleText(value["authority_id"]) &&
        isBoundedLifecycleText(value["boundary_id"]) &&
        isBoundedLifecycleText(value["action"]) &&
        isBoundedLifecycleText(value["root"])
        ? {
            grant_id: value["grant_id"],
            authority_id: value["authority_id"],
            boundary_id: value["boundary_id"],
            action: value["action"],
            root: value["root"],
        }
        : undefined;
}
function isPauseReason(value) {
    return value === "authorization_required" || value === "credential_required" || value === "host_capability_required";
}
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
/** The one stdin error the model sees: the fields to fix, named, after the old schema sentence. */
function invalidInput(what, problems) {
    return `${what} stdin must match the strict JSON schema; missing or invalid: ${problems.join(", ")}`;
}
/** Unknown keys as one entry, `prefix` naming the object they sit in. */
function unknownKeys(value, allowed, prefix = "") {
    const extra = Object.keys(value).filter((key) => !allowed.includes(key));
    return extra.length === 0
        ? []
        : [`unknown field${extra.length === 1 ? "" : "s"} ${extra.map((key) => `${prefix}${key}`).join(", ")}`];
}
/** The fields `isTransitionCliInput` would refuse, by name; only read after it said no. */
function transitionProblems(value, action) {
    if (!isRecord(value))
        return ["stdin is not one JSON object"];
    const problems = unknownKeys(value, [
        "cwd",
        "session_id",
        "expected_revision",
        "transition_id",
        "work_id",
        "reason_code",
        "boundary",
        "grant",
        "authority",
    ]);
    for (const field of ["cwd", "session_id", "transition_id", "work_id"]) {
        if (!isBoundedLifecycleText(value[field]))
            problems.push(field);
    }
    if (!Number.isSafeInteger(value["expected_revision"]) || value["expected_revision"] < 0)
        problems.push("expected_revision");
    if (!isReasonCode(value["reason_code"]))
        problems.push("reason_code");
    const boundary = value["boundary"];
    const grant = value["grant"];
    if (boundary !== undefined && parseBoundary(boundary) === undefined)
        problems.push("boundary");
    if (grant !== undefined && parseGrant(grant) === undefined)
        problems.push("grant");
    if (value["authority"] !== undefined && parseAuthority(value["authority"]) === undefined)
        problems.push("authority");
    if (action === "pause") {
        if (boundary === undefined)
            problems.push("boundary (pause needs one)");
        if (grant !== undefined)
            problems.push("grant (pause takes none)");
        if (isReasonCode(value["reason_code"]) && !isPauseReason(value["reason_code"]))
            problems.push("reason_code (pause needs authorization_required, credential_required or host_capability_required)");
    }
    else if (action === "resume") {
        if (boundary === undefined)
            problems.push("boundary (resume needs one)");
        if (grant === undefined)
            problems.push("grant (resume needs one)");
        if (isReasonCode(value["reason_code"]) && value["reason_code"] !== "explicit_user_resume")
            problems.push("reason_code (resume needs explicit_user_resume)");
    }
    else {
        if (boundary !== undefined && parseBoundary(boundary) !== undefined)
            problems.push(`boundary (${action} takes none)`);
        if (grant !== undefined && parseGrant(grant) !== undefined)
            problems.push(`grant (${action} takes none)`);
    }
    return problems;
}
/** The fields `isInitCliInput` would refuse, by name; only read after it said no. */
function initProblems(value) {
    if (!isRecord(value))
        return ["stdin is not one JSON object"];
    const problems = unknownKeys(value, [
        "cwd",
        "init_id",
        "expected_revision",
        "work_id",
        "plan",
        "plan_name",
        "session_id",
        "worktree_path",
        "authority",
    ]);
    for (const field of ["cwd", "init_id", "work_id", "plan", "session_id"]) {
        if (!isBoundedLifecycleText(value[field]))
            problems.push(field);
    }
    if (!Number.isSafeInteger(value["expected_revision"]) || value["expected_revision"] < 0)
        problems.push("expected_revision");
    if (!isBoundedLifecycleText(value["plan_name"], START_WORK_MAX_DISPLAY_BYTES))
        problems.push("plan_name");
    if (value["worktree_path"] !== null && !isBoundedLifecycleText(value["worktree_path"]))
        problems.push("worktree_path");
    const authority = value["authority"];
    if (!isRecord(authority)) {
        problems.push("authority");
        return problems;
    }
    problems.push(...unknownKeys(authority, ["authority_id", "allowed_roots", "allowed_actions", "forbidden_actions"], "authority."));
    if (!isBoundedLifecycleText(authority["authority_id"]))
        problems.push("authority.authority_id");
    for (const field of ["allowed_roots", "allowed_actions", "forbidden_actions"]) {
        if (!isBoundedStringArray(authority[field]))
            problems.push(`authority.${field}`);
    }
    return problems;
}
