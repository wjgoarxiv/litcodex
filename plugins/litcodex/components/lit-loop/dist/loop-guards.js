// src/loop-guards.ts — what keeps a lit-loop goal honest about being done: stale evidence (X10), the unknown register
// (X09) and the Stop autoloop (X08).
//
// - `record-evidence --inputs a.md,b.ts` binds a criterion's evidence to each file's SHA-256. When a file changes or
//   goes away, `status` shows the criterion as stale and `checkpoint --status complete` reopens it (pending) and
//   refuses, naming the file.
// - `unknown add --kind KK|KU|UK|UU [--critical] [--user] [--probe "<cmd>"] --text "<question>"` records an open
//   question; every kind but KK needs a probe that would answer it. `unknown resolve <id> --evidence "<what showed
//   it>"` closes one, `unknown list` prints them. An open critical unknown refuses completion.
// - At Stop, a lit-loop or litgoal session whose loop goal still has open (or stale) criteria is sent back to the next
//   one, at most 8 times or for 30 minutes from the first block, whichever comes first. The count is written before
//   the block, so a count that cannot be written lets the stop through. A whole-prompt pause word lets that turn end,
//   and so does an open critical unknown only the user can answer.
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { LitLoopError } from "./loop-errors.js";
import { redactSecrets } from "./redaction.js";
import { litLoopDir } from "./state-paths.js";
export const AUTOLOOP_MAX_BLOCKS = 8;
export const AUTOLOOP_MAX_MS = 30 * 60 * 1000;
export const AUTOLOOP_MODES = new Set(["lit-loop", "litgoal", "litwork"]);
const PAUSE_WORD = /^(?:lit\s+)?(?:pause|stop here|멈춰|멈춰줘|잠깐 멈춰)[.!]?$/iu;
const KINDS = new Set(["KK", "KU", "UK", "UU"]);
const digest = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
/** `--inputs a.md,b.ts`: each file inside the project, hashed now. Throws a usage error for a missing or outside one. */
export function bindInputs(repoRoot, list) {
    const inputs = [];
    for (const raw of list
        .split(",")
        .map((part) => part.trim())
        .filter((part) => part !== "")) {
        const absolute = resolve(repoRoot, raw);
        const rel = relative(repoRoot, absolute);
        if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) {
            throw new LitLoopError(`--inputs ${raw} is outside the project.`, "LIT_LOOP_ARGUMENT_INVALID", { input: raw });
        }
        try {
            inputs.push({ path: rel.split(sep).join("/"), sha256: digest(absolute) });
        }
        catch {
            throw new LitLoopError(`--inputs ${raw} cannot be read.`, "LIT_LOOP_ARGUMENT_INVALID", { input: raw });
        }
    }
    return inputs;
}
/** The bound inputs of a passed criterion that changed or went away since its evidence was recorded. */
export function staleInputs(repoRoot, criterion) {
    const inputs = criterion.inputs;
    if (criterion.status !== "pass" || !Array.isArray(inputs))
        return [];
    return inputs
        .filter((input) => {
        try {
            return digest(join(repoRoot, input.path)) !== input.sha256;
        }
        catch {
            return true;
        }
    })
        .map((input) => input.path);
}
/** Reopen every stale criterion of the goal (pending, note names the files); returns `C001: a.md` lines. */
export function reopenStale(repoRoot, goal, now) {
    const reopened = [];
    for (const criterion of goal.successCriteria) {
        const stale = staleInputs(repoRoot, criterion);
        if (stale.length === 0)
            continue;
        criterion.status = "pending";
        criterion.capturedEvidence = null;
        criterion.notes = `stale: ${stale.join(", ")} changed after the evidence was recorded (${now})`;
        reopened.push(`${criterion.id}: ${stale.join(", ")}`);
    }
    return reopened;
}
const unknownsPath = (repoRoot, scope) => join(litLoopDir(repoRoot, scope), "unknowns.json");
export function readUnknowns(repoRoot, scope) {
    try {
        const parsed = JSON.parse(readFileSync(unknownsPath(repoRoot, scope), "utf8"));
        return Array.isArray(parsed.items) ? parsed.items : [];
    }
    catch {
        return [];
    }
}
function writeJson(path, value) {
    mkdirSync(join(path, ".."), { recursive: true });
    const temp = `${path}.${process.pid}.tmp`;
    writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, "utf8");
    renameSync(temp, path);
}
export function openCriticalUnknowns(repoRoot, scope) {
    return readUnknowns(repoRoot, scope).filter((item) => item.status === "open" && item.critical);
}
function flagValue(argv, flag) {
    const index = argv.indexOf(flag);
    return index === -1 ? undefined : argv[index + 1];
}
const STEER_DECISIONS = new Set(["continue", "narrow", "widen", "pivot", "stop"]);
const steeringPath = (repoRoot, scope) => join(litLoopDir(repoRoot, scope), "steering.jsonl");
/** The newest steering decision, or null. */
export function lastSteering(repoRoot, scope) {
    try {
        const last = readFileSync(steeringPath(repoRoot, scope), "utf8").trim().split("\n").at(-1);
        return last === undefined || last === "" ? null : JSON.parse(last);
    }
    catch {
        return null;
    }
}
/**
 * `loop steer --decision continue|narrow|widen|pivot|stop --reason "<why>" [--goal-id <id>]`. A steering note is a
 * named decision with its reason, appended to `steering.jsonl` and shown by `status`; free text alone is refused.
 */
export function handleSteer(argv, ctx) {
    const decision = flagValue(argv, "--decision") ?? "";
    const reason = redactSecrets(flagValue(argv, "--reason") ?? "").trim();
    if (!STEER_DECISIONS.has(decision)) {
        throw new LitLoopError(`steer needs --decision ${[...STEER_DECISIONS].join("|")} and --reason "<why>"; free text alone is not a decision.`, "LIT_LOOP_ARGUMENT_INVALID", { decision });
    }
    if (reason === "")
        throw new LitLoopError("Missing --reason.", "LIT_LOOP_ARGUMENT_MISSING", { flag: "--reason" });
    const goalId = flagValue(argv, "--goal-id");
    const entry = { decision, reason, ...(goalId === undefined ? {} : { goalId }), at: ctx.now() };
    const path = steeringPath(ctx.repoRoot, ctx.scope);
    mkdirSync(join(path, ".."), { recursive: true });
    appendFileSync(path, `${JSON.stringify(entry)}\n`, "utf8");
    return { exitCode: 0, text: `lit-loop steering: ${decision} (${reason})\n`, json: { ok: true, steering: entry } };
}
/** `loop unknown add|resolve|list`. */
export function handleUnknown(argv, ctx) {
    const [verb, ...rest] = argv;
    const items = readUnknowns(ctx.repoRoot, ctx.scope);
    const path = unknownsPath(ctx.repoRoot, ctx.scope);
    if (verb === "list") {
        const lines = items.map((item) => `- ${item.id} [${item.status}] ${item.kind}${item.critical ? " critical" : ""}${item.user ? " user" : ""}: ${item.text}`);
        return {
            exitCode: 0,
            text: `${lines.length === 0 ? "lit-loop unknowns: none" : lines.join("\n")}\n`,
            json: { ok: true, unknowns: items },
        };
    }
    if (verb === "add") {
        const kind = flagValue(rest, "--kind") ?? "";
        const text = redactSecrets(flagValue(rest, "--text") ?? "").trim();
        const probe = flagValue(rest, "--probe")?.trim() ?? "";
        if (!KINDS.has(kind))
            throw new LitLoopError("--kind must be KK, KU, UK or UU.", "LIT_LOOP_ARGUMENT_INVALID", { kind });
        if (text === "")
            throw new LitLoopError("Missing --text.", "LIT_LOOP_ARGUMENT_MISSING", { flag: "--text" });
        if (kind !== "KK" && probe === "") {
            throw new LitLoopError(`An open ${kind} unknown needs --probe "<command that would answer it>".`, "LIT_LOOP_ARGUMENT_MISSING", { flag: "--probe" });
        }
        const unknown = {
            id: `U${String(items.length + 1).padStart(3, "0")}`,
            kind: kind,
            text,
            probe: probe === "" ? null : redactSecrets(probe),
            critical: rest.includes("--critical"),
            user: rest.includes("--user"),
            status: kind === "KK" ? "resolved" : "open",
            addedAt: ctx.now(),
        };
        writeJson(path, { version: 1, items: [...items, unknown] });
        return {
            exitCode: 0,
            text: `lit-loop unknown ${unknown.id} recorded (${unknown.status})\n`,
            json: { ok: true, unknown },
        };
    }
    if (verb === "resolve") {
        const id = rest.find((arg) => /^U\d{3}$/u.test(arg));
        const item = items.find((candidate) => candidate.id === id);
        if (item === undefined)
            throw new LitLoopError(`Unknown register has no ${id ?? "<id>"}.`, "LIT_LOOP_ARGUMENT_INVALID", { id });
        const evidence = redactSecrets(flagValue(rest, "--evidence") ?? "").trim();
        if (evidence === "")
            throw new LitLoopError("Closing an unknown needs --evidence.", "LIT_LOOP_ARGUMENT_MISSING", {
                flag: "--evidence",
            });
        item.status = "resolved";
        item.evidence = evidence;
        item.resolvedAt = ctx.now();
        writeJson(path, { version: 1, items });
        return { exitCode: 0, text: `lit-loop unknown ${item.id} resolved\n`, json: { ok: true, unknown: item } };
    }
    throw new LitLoopError("Usage: litcodex loop unknown add|resolve|list", "LIT_LOOP_ARGUMENT_INVALID", { verb });
}
function readPlanSync(cwd, sessionId) {
    try {
        const parsed = JSON.parse(readFileSync(join(litLoopDir(cwd, { sessionId }), "goals.json"), "utf8"));
        return Array.isArray(parsed?.goals) ? parsed : null;
    }
    catch {
        return null;
    }
}
/** UserPromptSubmit: remember a whole-prompt pause word, so the Stop of that turn is not sent back. Never throws. */
export function notePause(cwd, sessionId, turnId, prompt) {
    try {
        if (!PAUSE_WORD.test(prompt.trim()))
            return;
        const dir = litLoopDir(cwd, { sessionId });
        if (!existsSync(join(dir, "goals.json")))
            return;
        writeJson(join(dir, "autoloop-pause.json"), { turn: turnId });
    }
    catch {
        // A pause that cannot be saved only means the next stop may be sent back once more.
    }
}
/** The brake's count and time left from a parsed `autoloop.json`, for the card and `evidence`; null when it holds none. */
export function autoloopStatus(state, now) {
    if (typeof state !== "object" || state === null || Array.isArray(state))
        return null;
    const { blocks, firstAt } = state;
    if (typeof blocks !== "number" || !Number.isInteger(blocks) || blocks < 0)
        return null;
    const minutesLeft = typeof firstAt === "number" && Number.isFinite(firstAt)
        ? Math.max(0, Math.ceil((firstAt + AUTOLOOP_MAX_MS - now) / 60_000))
        : null;
    return { blocks, max: AUTOLOOP_MAX_BLOCKS, minutesLeft };
}
/** Stop: the reason to send the model back to the next open criterion, or null. Fails open. */
export function evaluateAutoloopStop(input) {
    try {
        if (input.mode === null || !AUTOLOOP_MODES.has(input.mode))
            return null;
        const plan = readPlanSync(input.cwd, input.sessionId);
        if (plan === null)
            return null;
        const goal = plan.goals.find((candidate) => candidate.id === plan.activeGoalId) ??
            plan.goals.find((candidate) => candidate.status === "in_progress");
        if (goal === undefined || goal.status === "complete" || goal.status === "failed" || goal.status === "blocked")
            return null;
        const dir = litLoopDir(input.cwd, { sessionId: input.sessionId });
        try {
            const pause = JSON.parse(readFileSync(join(dir, "autoloop-pause.json"), "utf8"));
            if (input.turnId !== null && pause.turn === input.turnId)
                return null;
        }
        catch {
            // No pause.
        }
        const scope = { sessionId: input.sessionId };
        const critical = openCriticalUnknowns(input.cwd, scope);
        if (critical.length > 0 && critical.every((item) => item.user))
            return null;
        const open = goal.successCriteria
            .map((criterion) => {
            const stale = staleInputs(input.cwd, criterion);
            if (stale.length > 0)
                return `${criterion.id} (stale: ${stale.join(", ")})`;
            return criterion.status === "pass" ? null : `${criterion.id} ${criterion.scenario}`;
        })
            .filter((line) => line !== null);
        if (open.length === 0 && critical.length === 0)
            return null;
        const path = join(dir, "autoloop.json");
        let state = null;
        try {
            state = JSON.parse(readFileSync(path, "utf8"));
        }
        catch (error) {
            if (error.code !== "ENOENT")
                return null;
        }
        const fresh = state === null || state.goalId !== goal.id;
        const next = fresh
            ? { goalId: goal.id, blocks: 1, firstAt: input.now }
            : { ...state, blocks: state.blocks + 1 };
        if (next.blocks > AUTOLOOP_MAX_BLOCKS || input.now - next.firstAt > AUTOLOOP_MAX_MS)
            return null;
        // The count is the brake: it is written before the block, and a count that cannot be written blocks nothing.
        writeJson(path, next);
        const left = Math.max(0, Math.ceil((next.firstAt + AUTOLOOP_MAX_MS - input.now) / 60_000));
        const target = open[0] ?? `the critical unknown ${critical[0]?.id}: ${critical[0]?.text}`;
        return `lit-loop goal ${goal.id} still has open criteria. Work on ${target} next, record its evidence with \`litcodex loop record-evidence\`, then continue (autoloop ${next.blocks}/${AUTOLOOP_MAX_BLOCKS}, ${left} min left; the user can type \`pause\` to stop).`;
    }
    catch {
        return null;
    }
}
