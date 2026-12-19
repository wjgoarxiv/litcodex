import { type HerdrRunner } from "./herdr-agents.js";
import { type RewindBoard } from "./rewind-board.js";
import { type NorthStar } from "./rewind-journey-read.js";
export declare const ADHD_DIR = ".litcodex/adhd";
/** A session written to in the last quarter hour is still running. */
export declare const ACTIVE_MS: number;
/** How long a briefed next step stays runnable by `go`. */
export declare const GO_WINDOW_MS: number;
export declare const DEFAULT_SINCE_MS: number;
export declare const DEFAULT_MAX = 12;
/** A folder of plans; a `loose` one holds plans of any project, whose rows count wherever they stand. */
export interface PlanDir {
    readonly dir: string;
    readonly loose: boolean;
}
export type SessionStatus = "waiting-on-user" | "active" | "idle" | "done" | "ended" | "unknown";
/**
 * `handoff` is shown, never run: a `go` over it starts nothing. `other-session` is a start-work run another
 * session owns, and `wait-lanes` holds a step back while other lanes of this repo still work; `go` runs neither.
 */
export type NextKind = "resume-frame" | "approve-boundary" | "continue-work" | "start-plan" | "handoff" | "other-session" | "wait-lanes" | "none";
export interface NextStep {
    readonly kind: NextKind;
    readonly text: string;
    readonly skill?: string;
    readonly stage?: string | null;
    readonly n?: number;
    readonly total?: number;
    readonly plan?: string;
    /** The start-work run a `continue-work` step continues, so `go` can check it is still this one. */
    readonly work?: string;
    /** How many lanes a `wait-lanes` step waits for. */
    readonly lanes?: number;
}
/** Other live sessions of this repo and, under herdr, its working or blocked agents, each counted once. */
export interface RewindLanes {
    readonly count: number;
    /** Lanes that wait on the user: a session asking something, or a blocked agent. */
    readonly waiting: number;
    readonly labels: readonly string[];
    /** The folder each labelled lane works in, in the same order, for words that name no session id. */
    readonly places: readonly string[];
    /** The herdr agents among the counted lanes that no session record names, as `agent · title`. */
    readonly agents: readonly string[];
    readonly herdr: "off" | "ok" | "unknown";
}
export interface RewindSession {
    readonly id: string;
    readonly shortId: string;
    readonly current: boolean;
    readonly cwd: string | null;
    readonly status: SessionStatus;
    readonly lastAt: number | null;
    /** The worktree folder this session runs in (redacted), so the brief can group by it. */
    readonly tree: string | null;
    /** The session's own stage gauge from its workflow stack; null unless both counts are real. */
    readonly gauge: string | null;
    /** What is known when there is no gauge, in words: `12 steps · 4m · last: apply_patch`. */
    readonly facts: string;
    readonly title: string | null;
    readonly lastUser: string | null;
    readonly lastAgent: string | null;
    /** What the session last reported, in plain words, for the card's "done" line. */
    readonly done: string | null;
    /** What this session needs from the person, in plain words, for the card's "next" line. */
    readonly needs: string;
    /** The tools it used most, most used first (at most three); names only, never counted. */
    readonly tools: readonly string[];
    /** Files `apply_patch` touched in the part of the record that was read (a floor when the record was cut). */
    readonly edited: number;
    /** What its last tool call was about, as `apply_patch “card.ts”`; a program or file base name, never a command line. */
    readonly doing: string | null;
}
/** One line of a worktree's timeline: finished (with its date), under way now, or still ahead. */
export interface RewindMilestone {
    readonly state: "done" | "now" | "later";
    readonly label: string;
    readonly date: string | null;
}
export interface RewindWorktree {
    readonly path: string;
    readonly branch: string | null;
    readonly lastCommit: string | null;
    /** The worktree's roadmap gauge: its start-work plan, else its lit-loop goals, else null. */
    readonly gauge: string | null;
    readonly work: {
        readonly status: string;
        readonly done: number;
        readonly total: number;
        readonly gauge: string | null;
    } | null;
    readonly goals: {
        readonly done: number;
        readonly total: number;
        readonly gauge: string | null;
    } | null;
    readonly openPlans: readonly OpenPlan[];
    /** Plans in the window with every row ticked; they count as done. */
    readonly finishedPlans: readonly string[];
    /** Plan files too large to read, counted so the brief can say it left them out. */
    readonly skippedPlans: number;
    /** Recent commits (done, dated), the step under way, and the next open plan rows. */
    readonly milestones: readonly RewindMilestone[];
    readonly paused: readonly {
        readonly session: string;
        readonly label: string;
    }[];
    readonly handoff: string | null;
}
export type SourceState = "ok" | "unknown";
export interface RewindResult {
    readonly generatedAt: string;
    readonly codexHome: string | null;
    readonly sessions: readonly RewindSession[];
    readonly worktrees: readonly RewindWorktree[];
    readonly next: NextStep;
    readonly lanes: RewindLanes;
    /**
     * A step to recommend when `next.kind` is `none`, chosen from the records: a session that waits on the user, a
     * paused workflow, an open plan item, the latest active session, the latest ended one. Shown, never recorded.
     */
    readonly suggestion: string;
    /** The KPI board's buckets, counts, bars, milestones and reminders; `renderBoard` writes it in words. */
    readonly kpi: RewindBoard;
    /** The window read, so the brief can say how far back it looked. */
    readonly scope: {
        readonly sinceMs: number;
        readonly worktrees: number;
    };
    readonly sources: {
        readonly sessions: SourceState;
        readonly git: SourceState;
        readonly state: SourceState;
    };
    readonly budget: {
        readonly limit: number;
        readonly used: number;
        readonly exhausted: boolean;
    };
    /** Session records in the window that were not read, by reason, for the verdict card's coverage line. */
    readonly coverage: {
        readonly budget: number;
        readonly limit: number;
        readonly unreadable: number;
    };
}
/** Runs git in a folder and returns its stdout, or null when it fails. Injectable for tests. */
export type GitRunner = (cwd: string, args: readonly string[]) => string | null;
export declare const runGit: GitRunner;
export interface RewindOptions {
    readonly env: NodeJS.ProcessEnv;
    readonly cwd: string;
    readonly here?: boolean;
    readonly sinceMs?: number;
    readonly max?: number;
    /** The session asking; its next-step note is written for `go`. */
    readonly sessionId?: string | null;
    readonly now?: number;
    readonly git?: GitRunner;
    /** Overrides the Codex home (a test seam; the command reads `CODEX_HOME` or `~/.codex`). */
    readonly codexHome?: string | null;
    /** Overrides the whole-run read allowance in bytes (a test seam). */
    readonly budgetBytes?: number;
    /** Overrides the `herdr agent list` call (a test seam); it runs only under `HERDR_ENV=1`. */
    readonly herdr?: HerdrRunner;
}
/** `7d`, `36h`, `90m` as milliseconds; null for anything else. */
export declare function parseSince(text: string): number | null;
export declare function insideDir(path: string, dir: string): boolean;
export declare function snippet(redact: (text: string) => string, text: string | null, width: number): string | null;
export interface Tree {
    readonly path: string;
    readonly branch: string | null;
}
/** UUIDv7 ids open with a timestamp, so sessions started minutes apart share the first 8 characters; use the random tail then. */
export declare function shortIdOf(id: string): string;
export declare function worktreesOf(folders: readonly string[], git: GitRunner): {
    trees: Tree[];
    gitState: SourceState;
};
export interface OpenPlan {
    readonly name: string;
    readonly done: number;
    readonly total: number;
    readonly gauge: string | null;
    /** When the plan file last changed; null when that cannot be read. */
    readonly changedMs: number | null;
}
/** A plan with its rows and title, for the board; the JSON's `openPlans` keeps only the `OpenPlan` fields. */
export interface ScannedPlan extends OpenPlan {
    readonly rows: readonly {
        readonly done: boolean;
        readonly label: string;
    }[];
    readonly title: string;
    /** The plan's `Summary-ko:` line, which the Korean journey map shows in place of its title. */
    readonly summaryKo: string | null;
    /** True when rows are open and every one of them carries an `IMPOSSIBLE:` note; `impossible` is the first reason. */
    readonly impossibleOnly: boolean;
    readonly impossible: string | null;
    /** The plan's north-star table, when it has one. */
    readonly northStar: NorthStar | null;
    /** Set when the plan's `Status:` line says dropped, abandoned, superseded or cancelled, even if every row is ticked. */
    readonly status?: string;
}
/** A plan's first `#` heading, else its file name without the date prefix and extension, in words. */
export declare function planTitle(text: string, file: string): string;
export interface PlanScan {
    readonly open: ScannedPlan[];
    /** Plans whose `Status:` line says dropped, abandoned, superseded or cancelled: history, not open work. */
    readonly dropped: (ScannedPlan & {
        readonly status: string;
    })[];
    /** Every row ticked; `changedMs` says whether it finished inside the window. */
    readonly finished: ScannedPlan[];
    /** Files over the read cap, left unread. */
    readonly skipped: OpenPlan[];
}
export declare function plansOf(path: string, dirs?: readonly PlanDir[], limit?: number): PlanScan;
/** The most recently changed open plan's file name, or null when no plan is open. */
export declare function newestOpenPlan(cwd: string): string | null;
/** The open plan `name` (a file under `.litcodex/plans`), or null when it is finished, a scaffold or missing. */
export declare function openPlanNamed(cwd: string, name: string): OpenPlan | null;
/** The first `max` bytes (16 KiB by default) of this folder's newest HANDOFF note (by change time, then name), or null. */
export declare function handoffText(path: string, max?: number): string | null;
/** A paused start-work record waiting on a boundary answer, read from the workspace state file. */
/**
 * Steps the start-work run here parked: the active work's `parked_boundaries`, or 1 for a run an older version left
 * paused at one boundary (read as one parked step). The run keeps going either way.
 */
export declare function parkedCount(cwd: string): number;
/**
 * The one step worth taking next, in priority order: the paused frame of this session's stack, then work already
 * under way (with its parked steps counted, never waited on), then the single open plan.
 */
export declare function chooseNext(cwd: string, sessionId: string | null): NextStep;
/** Save the briefed step for `go`, or remove a stale one when there is nothing to run. Never throws. */
export declare function writeNext(cwd: string, sessionId: string, next: NextStep, now: number): void;
export declare function collectRewind(options: RewindOptions): RewindResult;
/** A count git prints on its own line, or null when git could not say. */
export declare function gitCount(git: GitRunner, cwd: string, args: readonly string[], lines: boolean): number | null;
/** The last sentence of a session's final words that ends in a question mark, clipped. */
export declare function lastQuestion(text: string | null): string | null;
/**
 * The step to recommend when nothing can run on `go`, so the brief never ends on "nothing". In order: a session
 * that waits on the user, a paused workflow, the open plan item of a worktree where a session is live, any
 * open plan item, the latest other active session, the latest other ended one. It is shown, never recorded.
 */
export declare function suggestionOf(sessions: readonly RewindSession[], worktrees: readonly RewindWorktree[]): string;
/** The three-line opener in plain words: done so far, doing now, next. */
export declare function briefHeadline(result: RewindResult): string;
/** Ended sessions, one table row each, newest first: they are history, so no card. One line per row at 120 columns. */
export declare function endedTable(sessions: readonly RewindSession[], now: number, width?: number): string[];
/**
 * The brief as Markdown limited to what the Codex terminal draws: bold, emoji, lists, a table and a fenced box.
 * Never `#` headings or `>` quotes, which it prints as raw marks. A three-line opener, a card for every session
 * that has not ended, grouped by worktree with each worktree's roadmap (done ✓ with its date, now ▶, later ○), one table
 * row for every ended session, and the one recommended next step in a box. A progress gauge appears only when
 * both counts are real; otherwise the known facts are written out in words.
 */
export declare function renderBrief(result: RewindResult, width?: number): string;
