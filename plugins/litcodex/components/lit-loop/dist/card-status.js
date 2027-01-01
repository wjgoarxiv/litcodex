// src/card-status.ts — what the LIT card shows for one Codex thread.
//
// The desktop app names the thread in every card poll; the hooks recorded which workspace that thread
// runs in (live-step.ts). From there the card reads the same saved state the text map reads, plus the
// live step. The workspace comes from the owned pointer first; Codex's own rollout header is read only
// when no pointer exists yet, because its format is private. The rollout's last token count gives the
// context and quota use for the bottom row; when that format moves, the row simply stays empty. Thread ids are normalized before they
// touch a path, every file read is size-capped and refuses symlinks, and nothing here writes; the one
// write of the card server, the time a card opened, lives in live-step.ts.
import { closeSync, fstatSync, lstatSync, readdirSync, readSync } from "node:fs";
import { basename, isAbsolute, join } from "node:path";
import { lookOf, REVIEW_LANE_IDS } from "./card-looks.js";
import { clean, cleanDeep, cleanLines, clipped } from "./control-chars.js";
import { readInvite } from "./invite.js";
import { codexHomeFrom, openRegularFile, plainDirs, readLiveStep, readThreadPointer, } from "./live-step.js";
import { AUTOLOOP_MODES, autoloopStatus } from "./loop-guards.js";
import { installedPluginVersion, loadedPluginVersion, restartChip } from "./restart-chip.js";
import { readScreenSettings } from "./screen-settings.js";
import { litLoopRelativeDir, normalizeSessionId } from "./state-paths.js";
import { readThreads, threadLines } from "./threads.js";
import { clipLastPrompt, estimateRunOutMs, handoffBadge, turnUsageFromRollout } from "./turn-usage.js";
import { checkedTurn, endedRunPlan, planBlocked, planProgress, readWorkflowSignals, sessionWork, typedPlans, workflowMapCells, workflowMapText, workflowTurn, } from "./workflow-map.js";
import { breadcrumb, frameNote, readStack, stackGauge, stackRow } from "./workflow-stack.js";
/** The rollout header carries the base instructions, so it is read up to this many bytes. */
const MAX_ROLLOUT_HEADER_BYTES = 256 * 1024;
/** The newest token count sits near the end of the rollout; only this much of the tail is read. */
const MAX_ROLLOUT_TAIL_BYTES = 256 * 1024;
/** Day folders searched, newest first, for a rollout file when no pointer exists. */
const ROLLOUT_DAYS = 7;
/** A step that ended this recently still counts as work in progress, so the card keeps polling fast. */
const RECENT_STEP_MS = 20_000;
/** A step older than this never ended cleanly (a killed hook, a crash), so it is no longer shown. */
const STALE_STEP_MS = 30 * 60 * 1000;
/** An open turn with no tool and no step for this long lost its Stop (an interrupt, a crash); it is not working. */
const OPEN_TURN_IDLE_MS = 10 * 60 * 1000;
/** Stages a turn can finish the workflow from; a turn that stops while interviewing or planning waits for the user. */
const FINISHING_STAGES = new Set(["work", "review"]);
/** A usage window by its length: `5h`, `3d`, `1w`, `1mo`. */
export function limitLabel(minutes) {
    const days = Math.round(minutes / 1_440);
    if (minutes < 1_440)
        return `${Math.max(1, Math.round(minutes / 60))}h`;
    if (days >= 28 && days <= 31)
        return "1mo";
    return days === 7 ? "1w" : `${days}d`;
}
/** Rollout files resolved during this server's life, with the workspace each one names. */
const rolloutCache = new Map();
/** When a thread's rollout was last looked for and not found; the card polls often, the search waits. */
const rolloutMisses = new Map();
const ROLLOUT_RETRY_MS = 30_000;
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
/** Names in `dir` that match `pattern`, newest-looking first; [] on any failure. */
function listDesc(dir, pattern) {
    try {
        return readdirSync(dir)
            .filter((name) => pattern.test(name))
            .sort()
            .reverse();
    }
    catch {
        return [];
    }
}
/** The first line of a regular, non-symlinked file, read through one bounded buffer; null when longer. */
export function firstLine(path, maxBytes) {
    let fd = null;
    try {
        fd = openRegularFile(path);
        if (fd === null)
            return null;
        if (!fstatSync(fd).isFile())
            return null;
        const buffer = Buffer.alloc(maxBytes);
        const read = readSync(fd, buffer, 0, maxBytes, 0);
        const end = buffer.subarray(0, read).indexOf(0x0a);
        if (end < 0)
            return null;
        return buffer.subarray(0, end).toString("utf8");
    }
    catch {
        return null;
    }
    finally {
        if (fd !== null)
            closeSync(fd);
    }
}
/** This thread's rollout file in the last week of day folders and the `session_meta.cwd` it names, or null. */
function findRollout(home, id) {
    const key = `${home}\0${id}`;
    const cached = rolloutCache.get(key);
    if (cached !== undefined)
        return cached;
    const missed = rolloutMisses.get(key);
    if (missed !== undefined && Date.now() - missed < ROLLOUT_RETRY_MS)
        return null;
    rolloutMisses.set(key, Date.now());
    const sessions = join(home, "sessions");
    const days = [];
    for (const year of listDesc(sessions, /^\d{4}$/u)) {
        for (const month of listDesc(join(sessions, year), /^\d{2}$/u)) {
            for (const day of listDesc(join(sessions, year, month), /^\d{2}$/u)) {
                days.push(join(sessions, year, month, day));
                if (days.length >= ROLLOUT_DAYS)
                    break;
            }
            if (days.length >= ROLLOUT_DAYS)
                break;
        }
        if (days.length >= ROLLOUT_DAYS)
            break;
    }
    const suffix = `-${id}.jsonl`;
    for (const day of days) {
        const file = listDesc(day, /^rollout-/u).find((name) => name.endsWith(suffix));
        if (file === undefined)
            continue;
        const line = firstLine(join(day, file), MAX_ROLLOUT_HEADER_BYTES);
        try {
            const record = line === null ? null : JSON.parse(line);
            if (!isRecord(record) || record["type"] !== "session_meta" || !isRecord(record["payload"]))
                return null;
            const { id: metaId, session_id: sessionId, cwd } = record["payload"];
            if ((metaId !== id && sessionId !== id) || typeof cwd !== "string" || !isAbsolute(cwd))
                return null;
            const found = { path: join(day, file), cwd };
            rolloutCache.set(key, found);
            rolloutMisses.delete(key);
            return found;
        }
        catch {
            return null;
        }
    }
    return null;
}
/** The workspace a thread runs in: the hook pointer, else (when `rollout` allows) the rollout header; null when unknown. */
export function resolveThreadCwd(threadId, env, rollout = true) {
    const id = normalizeSessionId(threadId);
    // A thread id that needed cleaning is not one Codex issued; it gets no workspace.
    if (id === null || id !== threadId)
        return null;
    const pointer = readThreadPointer(env, id);
    if (pointer !== null)
        return pointer.cwd;
    if (!rollout)
        return null;
    const home = codexHomeFrom(env);
    return home === null ? null : (findRollout(home, id)?.cwd ?? null);
}
/** The last `bytes` of a regular, non-symlinked file; null on any failure. */
function tail(path, bytes) {
    let fd = null;
    try {
        fd = openRegularFile(path);
        if (fd === null)
            return null;
        const stat = fstatSync(fd);
        if (!stat.isFile())
            return null;
        const length = Math.min(stat.size, bytes);
        const buffer = Buffer.alloc(length);
        const read = readSync(fd, buffer, 0, length, stat.size - length);
        return buffer.subarray(0, read).toString("utf8");
    }
    catch {
        return null;
    }
    finally {
        if (fd !== null)
            closeSync(fd);
    }
}
function percent(value) {
    return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : null;
}
/** The tokens every thread starts with (prompts, tools); Codex leaves them out of both sides of its percent. */
const CONTEXT_BASELINE_TOKENS = 12_000;
/** Percent of the context in use, worked out as Codex's own footer does, so the card and the footer agree. */
function contextPercent(tokens, window) {
    if (typeof tokens !== "number" || typeof window !== "number" || !(window > CONTEXT_BASELINE_TOKENS))
        return null;
    const used = Math.max(0, tokens - CONTEXT_BASELINE_TOKENS) / (window - CONTEXT_BASELINE_TOKENS);
    return percent(100 - Math.round((1 - used) * 100));
}
/** When a quota window resets in epoch ms (Codex writes seconds), or null where it does not say. */
export function resetTime(window) {
    const at = window?.["resets_at"];
    return typeof at === "number" && Number.isFinite(at) ? at * 1000 : null;
}
/** Context and quota use from the newest token count in a rollout tail, without the windows reset by `now`; null when there is none. */
export function usageFromRollout(text, now) {
    const lines = text.split("\n");
    for (let index = lines.length - 1; index >= 0; index--) {
        const line = lines[index] ?? "";
        if (!line.includes('"token_count"'))
            continue;
        let record;
        try {
            record = JSON.parse(line);
        }
        catch {
            continue;
        }
        const payload = isRecord(record) && isRecord(record["payload"]) ? record["payload"] : null;
        if (payload === null || payload["type"] !== "token_count")
            continue;
        const info = isRecord(payload["info"]) ? payload["info"] : null;
        const last = info !== null && isRecord(info["last_token_usage"]) ? info["last_token_usage"] : null;
        const rawWindow = info?.["model_context_window"];
        const contextWindow = typeof rawWindow === "number" && Number.isFinite(rawWindow) && rawWindow > 0 ? rawWindow : null;
        const ctx = contextPercent(last?.["total_tokens"], rawWindow);
        let fiveHour = null;
        let fiveHourRunOutMs = null;
        let week = null;
        let weekRunOutMs = null;
        let weekLabel = null;
        let until = null;
        let fiveHourResets = null;
        let weekResets = null;
        let expired = false;
        const limits = isRecord(payload["rate_limits"]) ? payload["rate_limits"] : null;
        for (const key of ["primary", "secondary"]) {
            const limit = limits !== null && isRecord(limits[key]) ? limits[key] : null;
            const minutes = limit?.["window_minutes"];
            const used = percent(limit?.["used_percent"]);
            if (used === null || typeof minutes !== "number")
                continue;
            const reset = resetTime(limit);
            if (reset !== null && reset <= now) {
                expired = true;
                continue;
            }
            if (reset !== null)
                until = Math.min(until ?? reset, reset);
            const runOut = estimateRunOutMs(used, minutes, reset, now);
            if (minutes <= 24 * 60) {
                fiveHour = used;
                fiveHourRunOutMs = runOut;
                fiveHourResets = reset;
            }
            else {
                week = used;
                weekRunOutMs = runOut;
                weekResets = reset;
                weekLabel = limitLabel(minutes);
            }
        }
        if (ctx === null && fiveHour === null && week === null) {
            if (expired)
                return null;
            continue;
        }
        return {
            ctx,
            ...(contextWindow === null ? {} : { contextWindow }),
            fiveHour,
            ...(fiveHourRunOutMs === null ? {} : { fiveHourRunOutMs }),
            week,
            ...(weekRunOutMs === null ? {} : { weekRunOutMs }),
            ...(weekLabel === null || weekLabel === "1w" ? {} : { weekLabel }),
            ...(until === null ? {} : { until }),
            ...(fiveHourResets === null ? {} : { fiveHourResets }),
            ...(weekResets === null ? {} : { weekResets }),
        };
    }
    return null;
}
/** Context and quota use of the thread whose transcript a hook names; null when it has none yet. */
export function usageFromTranscript(path, now) {
    const text = typeof path === "string" && isAbsolute(path) ? tail(path, MAX_ROLLOUT_TAIL_BYTES) : null;
    return text === null ? null : usageFromRollout(text, now);
}
function lastPromptFromRollout(text) {
    const lines = text.split("\n");
    for (let index = lines.length - 1; index >= 0; index--) {
        const line = lines[index] ?? "";
        if (!line.includes('"user_message"'))
            continue;
        try {
            const record = JSON.parse(line);
            const payload = isRecord(record) && isRecord(record["payload"]) ? record["payload"] : null;
            if (payload?.["type"] === "user_message" && typeof payload["message"] === "string") {
                return clipLastPrompt(payload["message"]);
            }
        }
        catch {
            // skip malformed line
        }
    }
    return null;
}
function readRolloutData(threadId, env, now) {
    const home = codexHomeFrom(env);
    const rollout = home === null ? null : findRollout(home, threadId);
    const text = rollout === null ? null : tail(rollout.path, MAX_ROLLOUT_TAIL_BYTES);
    if (text === null)
        return { usage: null, turnUsage: null, lastPrompt: null };
    return {
        usage: usageFromRollout(text, now),
        turnUsage: turnUsageFromRollout(text),
        lastPrompt: lastPromptFromRollout(text),
    };
}
function readUsage(threadId, env, now) {
    return readRolloutData(threadId, env, now).usage;
}
/** How often the HUD looks at a thread's rollout, at most. */
const USAGE_EVERY_MS = 5_000;
/**
 * The newest usage of a thread for a caller that asks every second: the rollout is looked at once in five
 * seconds, and its tail read again only when its `lstat` identity changed or a quota window in it has reset.
 */
export function createUsageReader(env, read = readUsage) {
    let seen = null;
    return (threadId, now) => {
        if (seen !== null && seen.id === threadId && Math.abs(now - seen.at) < USAGE_EVERY_MS)
            return seen.usage;
        const last = seen !== null && seen.id === threadId ? seen : null;
        let key = "missing";
        try {
            const home = codexHomeFrom(env);
            const rollout = home === null ? null : findRollout(home, threadId);
            const stat = rollout === null ? undefined : lstatSync(rollout.path, { throwIfNoEntry: false });
            if (stat !== undefined)
                key = `${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
        }
        catch {
            key = "unreadable";
        }
        const fresh = last !== null && last.key === key && now < (last.usage?.until ?? Number.POSITIVE_INFINITY);
        const usage = fresh ? last.usage : read(threadId, env, now);
        seen = { id: threadId, at: now, key, usage };
        return usage;
    };
}
/** The count the lit-loop Stop brake wrote for this thread; null while it holds none or its window is over. */
function readAutoloop(cwd, thread, now) {
    const text = readSmallText(join(cwd, litLoopRelativeDir({ sessionId: thread }), "autoloop.json"), 4096);
    if (text === null)
        return null;
    try {
        const status = autoloopStatus(JSON.parse(text), now);
        return status !== null && status.blocks > 0 && status.minutesLeft !== 0 ? status : null;
    }
    catch {
        return null;
    }
}
/** A small regular file read without following a symlink at any moment; null on any failure. */
function readSmallText(path, maxBytes) {
    let fd = null;
    try {
        fd = openRegularFile(path);
        if (fd === null)
            return null;
        const stat = fstatSync(fd);
        if (!stat.isFile() || stat.size > maxBytes)
            return null;
        const buffer = Buffer.alloc(stat.size);
        const read = readSync(fd, buffer, 0, stat.size, 0);
        return buffer.subarray(0, read).toString("utf8");
    }
    catch {
        return null;
    }
    finally {
        if (fd !== null)
            closeSync(fd);
    }
}
const MAX_BRANCH = 200;
/**
 * The checked-out branch, or a short commit when detached, else null. A worktree or submodule keeps a
 * `.git` file that names its git folder (`gitdir: <path>`); HEAD is read from there.
 */
export function readBranch(cwd) {
    const pointer = readSmallText(join(cwd, ".git"), 1024)
        ?.trim()
        .match(/^gitdir: (.+)$/u)?.[1];
    const gitDir = pointer === undefined ? join(cwd, ".git") : isAbsolute(pointer) ? pointer : join(cwd, pointer);
    const text = readSmallText(join(gitDir, "HEAD"), 1024)?.trim();
    if (text === undefined)
        return null;
    const ref = text.match(/^ref: refs\/heads\/(.+)$/u)?.[1];
    if (ref !== undefined)
        return clipped(clean(ref), MAX_BRANCH) || null;
    return /^[0-9a-f]{40,64}$/u.test(text) ? text.slice(0, 7) : null;
}
/**
 * A tool name as the card shows it: an MCP tool reads `server · tool` rather than its joined id, and Codex's own tools for
 * helpers, which hooks get as `collaborationspawn_agent`, go without the name of their group.
 */
export function toolDisplayName(tool) {
    const parts = tool.split("__");
    if (parts[0] === "mcp" && parts.length >= 3 && parts[1] !== "")
        return `${parts[1]} · ${parts.slice(2).join("__")}`;
    return tool.replace(/^collaboration(?=[a-z])/u, "");
}
/** The thread rows between turns: the skill on top waits with its person instead of running. */
function restingThreads(view, working) {
    if (view === null || working)
        return view;
    const chain = view.chain.map((row) => row.active && row.state === "running" ? { ...row, state: "idle" } : row);
    return { ...view, chain };
}
/** The map once the turn has ended with nothing left open: the running stage and the last stage are done. */
export function finishedMap(map) {
    const lastKey = map.cells.at(-1)?.key;
    return {
        ...map,
        cells: map.cells.map((cell) => cell.state === "current" || cell.key === lastKey ? { ...cell, state: "done", label: null } : cell),
        next: null,
    };
}
/** The map of a run that ended with rows left: the run is at no stage any more, and its work is neither done nor at work. */
export function leftMap(map) {
    return {
        ...map,
        cells: map.cells.map((cell) => (cell.state === "current" ? { ...cell, state: "partial", label: null } : cell)),
    };
}
/**
 * The plans this thread works on that have an open row, also when no run counts them: the one start-work was typed for,
 * the one of the run that ended, and the one the thread's stack carries from lit-plan.
 */
function openPlans(cwd, thread, mode) {
    const ended = mode === "start-work" ? endedRunPlan(cwd, thread) : null;
    const plans = [
        ...(mode === "start-work" ? typedPlans(cwd, thread) : []),
        ...(ended === null ? [] : [ended]),
        readStack(cwd, thread).frames.at(-1)?.ref?.plan ?? "",
    ];
    return plans.filter((plan) => {
        const counts = plan === "" ? null : planProgress(cwd, plan);
        return counts !== null && counts.done < counts.total;
    });
}
/** Whether a plan this thread works on has an open row. */
export function planLeftOpen(cwd, thread, mode) {
    return openPlans(cwd, thread, mode).length > 0;
}
/** Whether every open row of the plans this thread works on is blocked, so that only the user can move them. */
export function planWaits(cwd, thread, mode) {
    const { run } = sessionWork(cwd, thread);
    const plans = [...openPlans(cwd, thread, mode), ...(run === null ? [] : [`.litcodex/plans/${run}`])];
    return plans.length > 0 && plans.every((plan) => planBlocked(cwd, plan));
}
function ready(thread, workspace, cardOpenedAt, now) {
    return {
        version: 1,
        thread,
        state: "ready",
        mode: null,
        look: null,
        ignitedAt: null,
        map: null,
        step: null,
        lastStepAt: null,
        lastTool: null,
        turnStartedAt: null,
        turnEndedAt: null,
        working: false,
        usage: null,
        stack: null,
        threads: null,
        reviewLanes: null,
        branch: null,
        workspace,
        cardOpenedAt,
        now,
    };
}
/** The paused frames under the running one, read from the thread's own stack; null when nothing is paused. */
function readCardStack(cwd, thread) {
    try {
        const stack = readStack(cwd, thread);
        const row = stackRow(stack);
        const crumb = breadcrumb(stack);
        const top = stack.frames.at(-1);
        if (row === null || crumb === null || top === undefined || !stack.frames.some((f) => f.status === "paused"))
            return null;
        const framed = (f) => ({
            name: f.skill ?? f.family ?? "work",
            stage: f.stage,
            gauge: stackGauge(f),
            note: frameNote(f),
        });
        return { breadcrumb: crumb, row, paused: stack.frames.slice(0, -1).map(framed), running: framed(top) };
    }
    catch {
        return null;
    }
}
/**
 * Whether the model is still on the turn while no tool runs. A record that knows its turn says so
 * directly (open until Stop, unless it has gone quiet for the stale window); an older record without
 * turn marks falls back to "a step ended a moment ago".
 */
function turnWorking(live, lastStepAt, now) {
    if (live !== null && (live.turnStartedAt !== null || live.turnEndedAt !== null)) {
        if (live.turnEndedAt !== null)
            return false;
        const last = Math.max(live.turnStartedAt ?? 0, live.startedAt ?? 0, live.endedAt ?? 0);
        return now - last < OPEN_TURN_IDLE_MS;
    }
    return lastStepAt !== null && now - lastStepAt < RECENT_STEP_MS;
}
/**
 * Whether the records say the work is done, or a turn that ends now leaves no task, goal or plan row open (`planOpen`,
 * from `planLeftOpen`); null for neither.
 */
export function completion(map, signals, planOpen) {
    const { work, goals } = signals;
    const stage = map?.cells.find((cell) => cell.state === "current")?.key;
    if (work?.status === "completed" || stage === "done")
        return "recorded";
    const open = planOpen || (work !== null && work.done < work.total) || (goals !== null && goals.done < goals.total);
    return !open && map?.family === "main" && stage !== undefined && FINISHING_STAGES.has(stage) ? "nothing open" : null;
}
/** The card for one thread. `rollout: false` keeps every Codex rollout file unread; the usage row then stays empty. */
export function readCardStatus(threadId, env, now = Date.now(), options = {}) {
    const rollout = options.rollout !== false;
    const cwd = resolveThreadCwd(threadId, env, rollout);
    const thread = cwd === null ? null : threadId;
    if (cwd === null || thread === null)
        return ready(null, null, null, now);
    const workspace = basename(cwd);
    const cardOpenedAt = readThreadPointer(env, thread)?.cardOpenedAt ?? null;
    // Every saved state lives under `.litcodex`; a symlink there would point the card at foreign files.
    if (!plainDirs(cwd, ".litcodex"))
        return ready(thread, workspace, cardOpenedAt, now);
    const turn = workflowTurn(cwd, thread);
    if (turn === null)
        return ready(thread, workspace, cardOpenedAt, now);
    const signals = readWorkflowSignals(cwd, thread, now);
    const drawn = workflowMapCells(turn.mode, signals);
    const live = readLiveStep(cwd, thread);
    const step = live !== null && live.tool !== null && live.startedAt !== null && now - live.startedAt < STALE_STEP_MS
        ? { tool: toolDisplayName(live.tool), startedAt: live.startedAt }
        : null;
    const lastStepAt = live?.endedAt ?? live?.startedAt ?? null;
    const planOpen = planLeftOpen(cwd, thread, turn.mode);
    const completed = completion(drawn, signals, planOpen);
    const recorded = completed === "recorded";
    // A LIT turn that has ended with no task or goal still open is done, even though no stage record says so.
    const turnOver = live !== null &&
        live.turnEndedAt !== null &&
        live.turnEndedAt >= turn.startedAt &&
        (live.turnStartedAt === null || live.turnEndedAt >= live.turnStartedAt);
    const waitReason = live?.waitReason ?? null;
    const working = step !== null || turnWorking(live, lastStepAt, now);
    // A turn that ended by asking the person something is their turn, as the Stop card says, even over finished work.
    const asked = !working && turnOver && waitReason !== null;
    // A start-work run that ended leaves its stage behind, on this turn and on the next ones (9.186 c).
    const runEnded = turn.mode === "start-work" && endedRunPlan(cwd, thread) !== null && !asked;
    const finished = (completed === "nothing open" && turnOver && waitReason === null) || (runEnded && !planOpen);
    const map = drawn === null ? null : finished ? finishedMap(drawn) : runEnded ? leftMap(drawn) : drawn;
    const state = (recorded && !asked) || finished ? "complete" : "ignited";
    const cardStack = readCardStack(cwd, thread);
    // The look: the session waiting on the user first, then a completion, then the skill's own look.
    // When the mode has no look (a scoped or implicit skill load that the hook never routed), the
    // stack's active top frame can carry it: family "main" + stage "review" → "review".
    // The "turn" look fires only when the last assistant message asked something (question mark,
    // approval phrase) or reported BLOCKED — not on every finished turn.
    let skillLook = lookOf(turn.mode);
    let reviewFrame;
    try {
        const stack = readStack(cwd, thread);
        reviewFrame = stack.frames.find((f) => f.family === "main" && f.stage === "review" && f.status === "active");
        if (skillLook === null && reviewFrame !== undefined) {
            skillLook = "review";
        }
    }
    catch {
        // The card shows what it can; a missing stack does not break the read.
    }
    // The done look fires only for an explicit plan/goal completion (recorded signal), not for a
    // routine turn that implicitly finishes at a finishing stage.
    const parked = signals.work?.parked ?? null;
    const parkedWaiting = parked?.state === "approval" || parked?.state === "waiting";
    const doneLook = state === "complete" && recorded;
    const looping = AUTOLOOP_MODES.has(checkedTurn(cwd, thread)?.mode ?? "");
    const autoloop = state !== "complete" && looping ? readAutoloop(cwd, thread, now) : null;
    const look = asked || parkedWaiting ? "turn" : doneLook ? "done" : skillLook;
    // Review lane states from the workflow stack's verdicts.
    let reviewLanes = null;
    if (skillLook === "review" && reviewFrame !== undefined) {
        reviewLanes = REVIEW_LANE_IDS.map((id) => {
            const v = reviewFrame.verdicts[id];
            if (v === "pass")
                return "pass";
            if (v === "fail")
                return "fail";
            if (v === "running")
                return "running";
            return "dim";
        });
    }
    const rolloutData = rollout ? readRolloutData(thread, env, now) : { usage: null, turnUsage: null, lastPrompt: null };
    const settings = readScreenSettings(env);
    const club = settings.club === "on" && readInvite(env) !== null;
    // Every string here came from a record; none of it may carry a terminal control.
    return cleanDeep({
        version: 1,
        thread,
        state,
        mode: turn.mode,
        recorded,
        look,
        ignitedAt: turn.startedAt,
        map,
        step,
        lastStepAt,
        lastTool: live?.lastTool ? toolDisplayName(live.lastTool) : null,
        turnStartedAt: live?.turnStartedAt ?? null,
        turnEndedAt: turnOver ? live.turnEndedAt : null,
        working,
        usage: rolloutData.usage,
        turnUsage: rolloutData.turnUsage,
        handoffBadge: handoffBadge(cwd, env),
        lastPrompt: rolloutData.lastPrompt,
        club,
        parked,
        autoloop,
        screen: { look: settings.look, motion: settings.motion },
        stack: cardStack,
        threads: restingThreads(readThreads(cwd, thread, now, signals, env), working),
        reviewLanes,
        branch: readBranch(cwd),
        workspace,
        cardOpenedAt,
        restart: restartChip(options.loadedVersion === undefined ? loadedPluginVersion() : options.loadedVersion, installedPluginVersion(env)),
        now,
    });
}
/** Minutes and seconds, `m:ss`. */
export function clock(ms) {
    const seconds = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
/** What the thread is doing, in words a first-time reader knows. */
function stateWords(status) {
    if (status.state === "complete")
        return "done ✓";
    if (status.look === "turn")
        return "your turn";
    if (status.look === "rewind")
        return "rewind";
    if (status.look === "review")
        return "review";
    return status.working ? "working" : "waiting for your next message";
}
/**
 * The stages as one line of words says them. Under "done ✓" none is at work: finished work and the last stage are ticked
 * and a stage that was skipped is left out. Work the records still count as open keeps its place.
 */
export function spokenMap(status) {
    const { map } = status;
    if (map === null || status.state !== "complete")
        return map;
    const current = map.cells.find((cell) => cell.state === "current");
    const full = current?.progress != null && current.progress.done >= current.progress.total;
    const lastKey = map.cells.at(-1)?.key;
    if (current !== undefined && !full && current.key !== lastKey)
        return map;
    return {
        ...map,
        cells: map.cells
            .filter((cell) => cell.state !== "pending" || cell.key === lastKey)
            .map((cell) => cell.state === "current" || cell.key === lastKey ? { ...cell, state: "done", label: null } : cell),
    };
}
/** The card as plain text, for hosts that cannot draw it (the terminal `codex`). */
export function cardStatusText(status) {
    if (status.state === "ready")
        return "🔥 LIT · ready — no LIT skill in this thread yet. Type `lit <task>` to start one, or `lit now` after a break.";
    const chip = status.restart ? ` · ${status.restart}` : "";
    const lines = [`🔥 LIT · ${status.mode ?? "lit"} · ${stateWords(status)}${chip}`];
    const map = spokenMap(status);
    if (map !== null) {
        lines.push(workflowMapText(map));
        if (map.next !== null)
            lines.push(`Next: ${map.next}`);
    }
    if (status.threads)
        lines.push(...threadLines(status.threads));
    else if (status.stack)
        lines.push(status.stack.row);
    if (status.step !== null)
        lines.push(`Running: ${status.step.tool}, ${clock(status.now - status.step.startedAt)}`);
    return cleanLines(lines.join("\n"));
}
