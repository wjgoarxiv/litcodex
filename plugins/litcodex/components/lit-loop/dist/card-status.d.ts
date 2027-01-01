import { type LaneState } from "./card-looks.js";
import { type AutoloopStatus } from "./loop-guards.js";
import { type ThreadView } from "./threads.js";
import { type TurnUsage } from "./turn-usage.js";
import { type ParkedWorkSummary, type WorkflowMap, type WorkflowSignals } from "./workflow-map.js";
export interface CardStatus {
    readonly version: 1;
    /** The normalized thread id, so the card can name its thread when the host does not. */
    readonly thread: string | null;
    readonly state: "ready" | "ignited" | "complete";
    readonly mode: string | null;
    /** The records say the plan or the goals are finished, whatever the session waits for. */
    readonly recorded?: boolean;
    /** The card's look: "rewind", "review", "turn" (waiting on the user), "done" (just finished), or null. */
    readonly look: string | null;
    readonly ignitedAt: number | null;
    readonly map: WorkflowMap | null;
    readonly step: {
        readonly tool: string;
        readonly startedAt: number;
    } | null;
    readonly lastStepAt: number | null;
    /** The tool that finished last in this turn, named the way the step is. */
    readonly lastTool: string | null;
    /** When the current turn began, so the card can count the turn's time while no tool runs. */
    readonly turnStartedAt: number | null;
    /** When the current turn ended, so a finished turn shows its own length. */
    readonly turnEndedAt: number | null;
    readonly working: boolean;
    /** Percent of the context window and of each quota window in use, from the thread's last token count. */
    readonly usage: Usage | null;
    /** Work paused under a side discipline, or null while the thread has a single line of work. */
    readonly stack?: CardStack | null;
    /** Frames, child agents and other live sessions as rows; null while the stack row says all there is to say. */
    readonly threads?: ThreadView | null;
    /** The five review-work lane states, in border-draw order; null when the mode is not review-work. */
    readonly reviewLanes?: readonly LaneState[] | null;
    /** The workspace's checked-out branch, or a short commit when detached. */
    readonly branch: string | null;
    /** Folder name of the workspace only; the full path stays out of the card. */
    readonly workspace: string | null;
    /** When the newest card of this thread opened; an older card that sees a later time folds itself. */
    readonly cardOpenedAt: number | null;
    /** `restart to <v>` while a newer LitCodex is installed than the one this process loaded, else null. */
    readonly restart?: string | null;
    /** Turn weight and cache hit percent summed over this turn's requests (`H03`). */
    readonly turnUsage?: TurnUsage | null;
    /** `handoff@60%` when automatic handoff is on, `handoff ⚠` when invalid, else null (`X31`). */
    readonly handoffBadge?: string | null;
    /** Clipped last user prompt for status surfaces (`H01`). */
    readonly lastPrompt?: string | null;
    /** True when an inviter is recorded and `club` setting is on (`C05`). */
    readonly club?: boolean;
    /** Parked steps vs open plan tasks (`H08`). */
    readonly parked?: ParkedWorkSummary | null;
    /** The lit-loop Stop brake: `n/8` holds and minutes left of its 30-minute window (`X08`). */
    readonly autoloop?: AutoloopStatus | null;
    /** App-card look and motion, from the saved screen settings. Absent means the drawn card's own defaults. */
    readonly screen?: {
        readonly look: "on" | "still" | "off";
        readonly motion: "full" | "subtle" | "off";
    };
    readonly now: number;
}
/**
 * One frame of the session's workflow stack as the card names it: the skill and its stage, and a gauge only when
 * both counts are real. A frame without a total carries a short `note` in words instead (`step 2`, or empty).
 */
export interface CardFrame {
    readonly name: string;
    readonly stage: string | null;
    readonly gauge: string | null;
    readonly note: string;
}
/** A side discipline running over paused work: what is paused, what runs, and the way back. */
export interface CardStack {
    readonly breadcrumb: string;
    readonly row: string;
    readonly paused: readonly CardFrame[];
    readonly running: CardFrame;
}
export interface Usage {
    readonly ctx: number | null;
    readonly contextWindow?: number | null;
    readonly fiveHour: number | null;
    readonly fiveHourRunOutMs?: number | null;
    readonly week: number | null;
    readonly weekRunOutMs?: number | null;
    /** What the longer limit is called (`1w`, `1mo`); `1w` when left out. */
    readonly weekLabel?: string;
    /** When the first of the quota windows shown resets (epoch ms); its figure is wrong from then on. */
    readonly until?: number;
    /** When each of them resets (epoch ms), where Codex says so. */
    readonly fiveHourResets?: number;
    readonly weekResets?: number;
}
/** A usage window by its length: `5h`, `3d`, `1w`, `1mo`. */
export declare function limitLabel(minutes: number): string;
/** The first line of a regular, non-symlinked file, read through one bounded buffer; null when longer. */
export declare function firstLine(path: string, maxBytes: number): string | null;
/** The workspace a thread runs in: the hook pointer, else (when `rollout` allows) the rollout header; null when unknown. */
export declare function resolveThreadCwd(threadId: string | null, env: NodeJS.ProcessEnv, rollout?: boolean): string | null;
/** When a quota window resets in epoch ms (Codex writes seconds), or null where it does not say. */
export declare function resetTime(window: Record<string, unknown> | null): number | null;
/** Context and quota use from the newest token count in a rollout tail, without the windows reset by `now`; null when there is none. */
export declare function usageFromRollout(text: string, now: number): Usage | null;
/** Context and quota use of the thread whose transcript a hook names; null when it has none yet. */
export declare function usageFromTranscript(path: unknown, now: number): Usage | null;
declare function readUsage(threadId: string, env: NodeJS.ProcessEnv, now: number): Usage | null;
/**
 * The newest usage of a thread for a caller that asks every second: the rollout is looked at once in five
 * seconds, and its tail read again only when its `lstat` identity changed or a quota window in it has reset.
 */
export declare function createUsageReader(env: NodeJS.ProcessEnv, read?: typeof readUsage): (threadId: string, now: number) => Usage | null;
/**
 * The checked-out branch, or a short commit when detached, else null. A worktree or submodule keeps a
 * `.git` file that names its git folder (`gitdir: <path>`); HEAD is read from there.
 */
export declare function readBranch(cwd: string): string | null;
/**
 * A tool name as the card shows it: an MCP tool reads `server · tool` rather than its joined id, and Codex's own tools for
 * helpers, which hooks get as `collaborationspawn_agent`, go without the name of their group.
 */
export declare function toolDisplayName(tool: string): string;
/** The map once the turn has ended with nothing left open: the running stage and the last stage are done. */
export declare function finishedMap(map: WorkflowMap): WorkflowMap;
/** The map of a run that ended with rows left: the run is at no stage any more, and its work is neither done nor at work. */
export declare function leftMap(map: WorkflowMap): WorkflowMap;
/** Whether a plan this thread works on has an open row. */
export declare function planLeftOpen(cwd: string, thread: string, mode: string | null): boolean;
/** Whether every open row of the plans this thread works on is blocked, so that only the user can move them. */
export declare function planWaits(cwd: string, thread: string, mode: string | null): boolean;
/**
 * Whether the records say the work is done, or a turn that ends now leaves no task, goal or plan row open (`planOpen`,
 * from `planLeftOpen`); null for neither.
 */
export declare function completion(map: WorkflowMap | null, signals: Pick<WorkflowSignals, "work" | "goals">, planOpen: boolean): "recorded" | "nothing open" | null;
/** The card for one thread. `rollout: false` keeps every Codex rollout file unread; the usage row then stays empty. */
export declare function readCardStatus(threadId: string | null, env: NodeJS.ProcessEnv, now?: number, options?: {
    readonly rollout?: boolean;
    readonly loadedVersion?: string | null;
}): CardStatus;
/** Minutes and seconds, `m:ss`. */
export declare function clock(ms: number): string;
/**
 * The stages as one line of words says them. Under "done ✓" none is at work: finished work and the last stage are ticked
 * and a stage that was skipped is left out. Work the records still count as open keeps its place.
 */
export declare function spokenMap(status: Pick<CardStatus, "map" | "state">): WorkflowMap | null;
/** The card as plain text, for hosts that cannot draw it (the terminal `codex`). */
export declare function cardStatusText(status: CardStatus): string;
export {};
