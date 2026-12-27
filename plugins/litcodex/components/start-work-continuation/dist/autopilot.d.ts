import { type SpawnSyncReturns } from "node:child_process";
import { type AutopilotFile, type ParkedStep, type ParkedTarget, type WorkAutopilot } from "./autopilot-store.js";
import { type CanonicalPlan, type WorkStateEntry } from "./lifecycle-store.js";
import { type PlanFacts } from "./plan-rows.js";
import { type ShellContext } from "./shell-tier.js";
/** hooks.json gives the start-work Stop hook 60 s; the Done-when check gets 50 s of it. */
export declare const CHECK_CAP_MS = 50000;
/** hooks.json gives the start-work UserPromptSubmit hook 60 s; a replay gets 50 s of it at most. */
export declare const REPLAY_BUDGET_MS = 50000;
export declare const INBOX_SHOWN = 8;
/** The longest command the guard stores in the parked list. */
export declare const MAX_PARKED_COMMAND = 4096;
/**
 * Size ceilings for what the hooks hand Codex. The rules component already caps hook context at 32 000 characters;
 * the inbox stays under 12 000 and a replay answer, redrawn inbox included, under 16 000.
 */
export declare const INBOX_MAX_CHARS = 12000;
export declare const ANSWER_MAX_CHARS = 16000;
export interface RunView {
    readonly root: string;
    readonly sessionId: string;
    readonly work: WorkStateEntry;
    readonly plan: CanonicalPlan;
    readonly facts: PlanFacts;
    readonly project: string;
    readonly roots: readonly string[];
    /** The plan's consented `Scope roots:` write grants (also in `roots`), outside the project. */
    readonly scopeRoots?: readonly string[];
}
export interface AutopilotOptions {
    readonly env?: NodeJS.ProcessEnv;
    readonly now?: () => number;
    /** The call came from a subagent lane (its hook input names an `agent_id`): it may run, never park. */
    readonly lane?: boolean;
    /** The Codex turn the call came from, stored with a step it parks. */
    readonly turn?: string;
}
/** An answer to a list drawn longer ago than this shows it again as it is now, unless it is `stillTheList`. */
export declare const LIST_FRESH_MS: number;
/** This session's active run with its plan read fresh, or null. Never throws. */
export declare function loadRun(cwd: string, sessionId: string, statuses?: readonly ("active" | "paused")[]): RunView | null;
/** For a file tool of a zero-touch run: the clock is looked at here too, before the file it writes gets its time. */
export declare function noteClock(run: RunView, file: AutopilotFile): void;
/** The shell context the guard and the replay check a command against. */
export declare function shellContextFor(run: RunView, cwd: string, file: AutopilotFile, env: NodeJS.ProcessEnv): ShellContext;
/** PreToolUse for a shell call inside an active run: null to let it run, or the deny text (and the user's ping). */
export declare function guardShellCall(run: RunView, command: string, cwd: string, options?: AutopilotOptions): {
    readonly reason: string;
    readonly ping: string | null;
} | null;
/**
 * The files a parked step names, as they are now: every plain word after a step's verb and every output redirect that
 * is an existing file (a `cd` moves the folder for the steps after it), plus the destination of a `cp` or `mv`, or a
 * redirect, that does not exist yet. Words the parser cannot resolve (quoting tricks, globs, `~`, `$`) are left out.
 * An answer that finds one of them changed drops the step: the user would otherwise approve a different step.
 */
export declare function parkedTargets(command: string, cwd: string): readonly ParkedTarget[];
/**
 * The row a parked step served. It is filed under the first open row when it parks, but the model may have been on a
 * later one; a `BLOCKED: step #<id>: <reason>` line under that row names the step, and the named row wins. Without
 * such a line the stored row stands.
 */
export declare function stepRow(step: Pick<ParkedStep, "id" | "row">, facts: PlanFacts): string | null;
export type StopDecision = "continue" | "wrap-up" | "done" | "impossible" | "ended" | "silent";
export interface StopResult {
    readonly decision: StopDecision;
    /** Exact hook stdout: a block, a user-facing message, or "". */
    readonly stdout: string;
}
export interface StopEvent {
    readonly sessionId: string;
    readonly turnId: string;
    readonly cwd: string;
    readonly reentry: boolean;
    /** The assistant's last reply of the turn, when the host sends it. */
    readonly reply?: string;
}
/**
 * Decide what one turn-end does for this session's run. Runs on the re-entry turn-end too (Codex 0.172 honours a
 * block while `stop_hook_active` is true), so a row ticked during a continuation can close the run right there.
 * At most two blocks per plan state, then one inbox, then silence.
 */
export declare function driveStop(run: RunView, event: StopEvent, directive: () => string, options?: AutopilotOptions): StopResult;
/** The native goal's objective: it always ends itself. */
export declare function nativeGoalObjective(run: Pick<RunView, "work">): string;
/**
 * `lit cancel` closed this run: empty its inbox (the parked steps of the work, never another work's) and return how
 * many steps it held, plus the native-goal objective the run's plan opted into (`goal: native`), or null. A state file
 * that cannot be written is left as it is; its steps belong to a closed run and never run.
 */
export declare function clearForCancel(root: string, work: {
    readonly workId: string;
    readonly planName: string;
    readonly activePlan: string;
}): {
    readonly cleared: number;
    readonly goal: string | null;
};
export declare function inboxText(run: RunView, file: AutopilotFile, stuck?: readonly string[]): string;
export type RunWord = {
    readonly kind: "approve";
} | {
    readonly kind: "approve-x";
} | {
    readonly kind: "approve-x-inexact";
} | {
    readonly kind: "deny";
} | {
    readonly kind: "clear";
} | {
    readonly kind: "cancel";
} | {
    readonly kind: "skip-row";
    readonly row: string | null;
} | {
    readonly kind: "pause";
} | {
    readonly kind: "resume";
};
/** The whole typed prompt as a run answer, or null. Only a typed prompt event may carry one. */
export declare function parseRunWord(prompt: string): RunWord | null;
/**
 * A whole prompt that is only a pause or resume word, without `lit`. It steers an active run: a pause word one that is
 * running, a resume word one that is paused. Anywhere else it is ordinary text.
 */
export declare function plainRunWord(prompt: string, run: RunView): RunWord | null;
export interface ReplayReport {
    readonly ran: readonly {
        readonly step: ParkedStep;
        readonly ok: boolean;
        readonly tail: string;
        readonly note: string;
    }[];
    readonly skipped: readonly {
        readonly step: ParkedStep;
        readonly reason: string;
    }[];
    /** Steps of the answered tier on the list the user saw. */
    readonly listed: number;
    readonly drew: boolean;
    /** The stored list no longer matched the digest the hook sealed when it showed it; nothing ran. */
    readonly tampered: boolean;
    /** Runnable steps of the answered tier parked, or parked again changed, after the list was drawn; when there are any, nothing ran. */
    readonly newer: readonly ParkedStep[];
    /** The list was drawn more than `LIST_FRESH_MS` ago (or carries no time) and may have changed: nothing ran and it was drawn again. */
    readonly old: boolean;
    /** Listed steps dropped unrun because a file they name changed after they parked, with those files. */
    readonly dropped: readonly {
        readonly step: ParkedStep;
        readonly files: readonly string[];
    }[];
    /** The run record could not be saved: before any step ran (so nothing ran), or after the steps ran. */
    readonly unsaved: "before" | "after" | null;
    /** The run was ended while its steps ran, for example from another session: no later step started, none is parked. */
    readonly ended: boolean;
}
/**
 * Replay the snapshot's steps of one tier, in the order they were parked, each in its stored folder, within the
 * budget. A runnable step of that tier parked after the list was drawn stops the answer: nothing runs and the list is
 * drawn again. Every listed step is then judged before any runs: one whose named file changed since it parked is
 * dropped unrun, so a file an earlier step of the same list changes never makes a later one stale. Each step is
 * checked again first (protected paths, its tier, its folder); a held, changed or moved step stays parked. A list drawn
 * more than `LIST_FRESH_MS` ago runs nothing and is drawn again, unless it is `stillTheList`. A failure stops only the later steps parked in the same
 * Codex turn (a sequence such as `git add` then `git commit`), which stay parked; steps of other turns still run.
 * The listed steps leave the saved record before any of them runs, and nothing runs when that save fails, so a step runs
 * once at most; the ones that did not run or failed are put back afterwards, when the list is drawn again and becomes the
 * next snapshot.
 */
export declare function replaySnapshot(run: RunView, tier: "B" | "X", options?: AutopilotOptions): ReplayReport;
interface RunLimits {
    readonly cwd: string;
    readonly env: NodeJS.ProcessEnv;
    readonly timeout: number;
    readonly maxBuffer: number;
}
/** Run a program to its end or its limit, as spawnSync does, and at the limit end everything it started as well. */
export declare function runWithLimit(file: string, args: readonly string[], limits: RunLimits, platform?: NodeJS.Platform): SpawnSyncReturns<string>;
/** `lit deny`: drop every parked step and refuse those exact commands for the rest of the run. */
export declare function denySteps(run: RunView): readonly ParkedStep[];
/**
 * `lit clear`: drop every parked step, held ones too, and refuse none of them, so the same command may be parked again.
 * The run's path boundaries stay for `lit approve` or `lit deny`.
 */
export declare function clearSteps(run: RunView): readonly ParkedStep[];
/** `lit skip-row [N]`: tick BLOCKED/IMPOSSIBLE rows as skipped and drop the steps parked under them only. */
export declare function skipRowsOf(run: RunView, only: string | null): {
    readonly ids: readonly string[];
    readonly dropped: number;
};
export declare function setPaused(run: RunView, paused: boolean): void;
/**
 * Remember that the user typed start-work, for the one plan it selects: the plan the prompt names, else this
 * session's run, else the only plan in `.litcodex/plans/`. It binds that plan's `Run charter:` lines and its Done-when
 * line as they stand; a charter added later is not consented. Returns the consented plan and its charters (shown to
 * the user), or null when no single plan was selected, in which case nothing is consented.
 */
export declare function recordStartConsent(root: string, sessionId: string, at: string, selector?: string | null): {
    readonly plan: string;
    readonly charters: readonly {
        branch: string;
        repo: string;
    }[];
    readonly scopeRoots: readonly PlanFacts["scopeRoots"][number][];
} | null;
/** Plan files in `.litcodex/plans/` with at least one unticked row, sorted by name; [] when there is no folder. */
export declare function openPlanNames(root: string): string[];
/** The plan file (`.litcodex/plans/<name>.md`) a typed start-work selects, or null when none exists or none is chosen. */
export declare function selectedPlan(root: string, sessionId: string, selector: string | null): string | null;
/** How a check starts here: npm and its like are `.cmd` files on Windows, which only cmd.exe starts. */
export declare function checkStart(argv: readonly string[], platform?: NodeJS.Platform): readonly string[];
/** One program from the allowlist with plain arguments, or null. Only `checkStart` puts a shell before it. */
export declare function checkArgv(command: string): string[] | null;
/** What counts as progress: row ticks and notes, parked steps, parked path boundaries and stuck lanes. */
export declare function planState(facts: PlanFacts, work: WorkAutopilot, stuck: readonly string[], boundaries?: readonly string[]): string;
/**
 * Why a run whose rows are all ticked is still live: a lane of its session is at work (or has not reported for a
 * while), or its last Done-when check failed or timed out. Null when nothing says so.
 */
export declare function finishedRunBlocker(root: string, cwd: string, work: WorkStateEntry, now?: number): string | null;
/**
 * Close one helper lane that lost its stop event: only for the session that owns the active run in `cwd`, and only a
 * lane recorded for that session (by its file id or its display name). The lane record is removed, as its stop would.
 */
export declare function finalizeLane(cwd: string, sessionId: string, lane: string): {
    readonly ok: true;
    readonly lane: string;
} | {
    readonly ok: false;
    readonly reason: string;
};
/** A code span long enough for any backticks inside, with control characters written as escapes. */
export declare function codeSpan(command: string): string;
export {};
