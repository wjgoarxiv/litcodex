/** The count of a plan's rows or of goals. */
export interface Counts {
    readonly done: number;
    readonly total: number;
    /** Open plan rows with a `BLOCKED:` or `IMPOSSIBLE:` note; left out when there is none. */
    readonly blocked?: number;
}
interface Progress extends Counts {
    readonly next: string | null;
}
/** Where an unfinished research journal stands: the highest wave written and whether verification began. */
interface ResearchProgress {
    readonly wave: number | null;
    readonly verifying: boolean;
}
export interface ParkedWorkSummary {
    readonly parkedCount: number;
    readonly runnableCount: number;
    readonly openUnblocked: number;
    readonly state: "parked" | "approval" | "waiting" | null;
    readonly awaiting: string | null;
}
export interface WorkflowSignals {
    readonly work: (Progress & {
        readonly status: "active" | "paused" | "completed";
        /** The run showed its inbox for this plan state and waits for an answer. */
        readonly waiting?: boolean;
        readonly parked?: ParkedWorkSummary | null;
    }) | null;
    readonly goals: Progress | null;
    readonly plan: "drafting" | "published" | null;
    readonly research: ResearchProgress | null;
}
/**
 * Summarize parked steps vs open plan tasks (`H08`).
 * Never marks waiting while an open unblocked task remains.
 */
export declare function summarizeParkedWork(planText: string, parked: readonly {
    readonly id?: unknown;
    readonly command?: unknown;
    readonly held?: unknown;
}[]): ParkedWorkSummary;
/** What the Stop event says about the host's own continuation state. */
export interface StopContext {
    readonly stopHookActive: boolean;
    readonly transcriptPath: string | null;
    /** False leaves the next task out of the line: the card under it names it, or it belongs to other work. */
    readonly next?: boolean;
}
/**
 * Checkbox rows the way start-work counts them: fenced blocks are skipped, and when the plan has a
 * `## Todos` or `## Final verification wave` section only rows inside those sections count.
 */
export declare function countPlanRows(markdown: string): Progress;
/** The counts of a project-relative plan file; null when it cannot be read or holds no row. */
export declare function planProgress(repoRoot: string, rel: string): Counts | null;
/** Whether a project-relative plan file has open rows and every one of them is marked as blocked. */
export declare function planBlocked(repoRoot: string, rel: string): boolean;
/** The counted checkbox rows in order, as start-work reads them. */
export declare function planRows(markdown: string): {
    readonly done: boolean;
    readonly label: string;
}[];
/** One cell per task, at most ten; a partly done plan never draws as full or empty. */
export declare function progressBar(done: number, total: number): string;
/**
 * A task title without its row number, cut at the first code span, path, variable or flag and marked
 * with `…`. Deleting those words mid-sentence reads oddly, so the title stops there instead; a title
 * with fewer than three words left before the cut is dropped.
 */
export declare function safeTitle(label: string): string | null;
/**
 * The plan of this session's newest start-work run when that run is abandoned (ended by itself or by `lit cancel`) and
 * no run is active or paused, else null: the run stage is over, so the card stops showing it on later turns (9.186 c).
 */
export declare function endedRunPlan(repoRoot: string, sessionId: string | null): string | null;
/** The plans this session's typed start-work was for, as start-work keeps them, whether or not a run was registered. */
export declare function typedPlans(repoRoot: string, sessionId: string): string[];
/** For `litcodex sessions`: the plan of the active run this session owns, and its own open lit-loop goal. */
export declare function sessionWork(repoRoot: string, sessionId: string): {
    run: string | null;
    goal: string | null;
};
/**
 * True while this session has work that is meant to go on by itself: the project's active start-work run, owned
 * by this session, with an open row, or an open goal in this session's own lit-loop ledger. A pause, a finished
 * plan or another session's run is not. Automatic handoff reads it to decide whether the handoff turn ends.
 */
export declare function runOrGoalActive(repoRoot: string, sessionId: string): boolean;
/** One row of the card's checklist: a plan task or a lit-loop goal. */
export interface ChecklistRow {
    readonly state: "done" | "current" | "pending";
    readonly label: string;
}
/** The checklist under the map: the start-work plan rows, else this session's lit-loop goals; [] when neither. */
export declare function readChecklist(repoRoot: string, sessionId: string | null): ChecklistRow[];
export declare function readWorkflowSignals(repoRoot: string, sessionId: string | null, now?: number): WorkflowSignals;
/** One stage of the map, as the text line and the LIT card both draw it. */
export interface MapCell {
    readonly key: string;
    readonly icon: string;
    /** Lowercase stage word for the card. */
    readonly word: string;
    /** `done` ✓, `current` (named in capitals), `partial` (an earlier stage with an open bar) or `pending` ·. */
    readonly state: "done" | "current" | "partial" | "pending";
    /** What the current stage says in capitals; for a done research wave stage, how many waves ran. */
    readonly label: string | null;
    readonly progress: Counts | null;
}
export interface WorkflowMap {
    readonly family: "main" | "research";
    readonly cells: readonly MapCell[];
    /** The next open task or goal title, cut the way the Stop line cuts it. */
    readonly next: string | null;
    /** Set only while the start-work run waits for an answer to its inbox. */
    readonly waiting?: true;
}
/** The map as stages, or null when there is nothing true to draw. */
export declare function workflowMapCells(mode: string | null, signals: WorkflowSignals): WorkflowMap | null;
export declare function mapCellText(item: MapCell): string;
/** A stage in small words: its own word, and what its label adds (`work paused`, `wave 2 expand`, `2 waves`). */
export declare function stageName(item: MapCell): string;
/** What stands between two stages of the map line. */
export declare const MAP_JOIN = " \u2500\u2500 ";
/** One map line, or null when there is nothing true to draw. Plain text: words and round marks only. */
export declare function renderWorkflowMap(mode: string | null, signals: WorkflowSignals): string | null;
/** The text line for a map already built. */
export declare function workflowMapText(map: WorkflowMap): string;
export declare function workflowMapLine(repoRoot: string, sessionId: string | null, mode: string | null): string | null;
/** A LIT activation: its skill and when it started. */
interface Activation {
    readonly mode: string;
    readonly startedAt: number;
}
/**
 * Remember that this turn is a LIT activation and where its progress started. `unchecked` keeps the checks at the end of
 * the turn on the activation before this one. Never throws.
 */
export declare function recordWorkflowTurn(repoRoot: string, sessionId: string, turnId: string, mode: string, now?: number, unchecked?: boolean): void;
/** Remember what a card of this turn shows; true when the card before it already showed the same. Never throws. */
export declare function rememberShown(repoRoot: string, sessionId: string, content: string): boolean;
/** The LIT activation this session last recorded: its skill and when it started; null when none. */
export declare function workflowTurn(repoRoot: string, sessionId: string): Activation | null;
/** The activation the checks at the end of a turn go by: a skill called by name without a typed `lit` is passed over. */
export declare function checkedTurn(repoRoot: string, sessionId: string): Activation | null;
/**
 * The plan start-work will carry on with after this Stop, or null when its continuation hook stays
 * quiet. It repeats that hook's decision read-only (transcript, the one active work this session owns with
 * authority and open rows, a pause, and the autopilot's block budget), so the answer is the same whichever Stop
 * hook the host runs first.
 */
export declare function continuingWork(repoRoot: string, sessionId: string, turnId: string, stop: StopContext): Progress | null;
/** The Stop line of a turn that start-work keeps running starts with this mark; it is not the end of the run. */
export declare const CONTINUING_MARK = "\u23F3";
/**
 * The Stop line for a LIT turn, or null when this turn was not a LIT activation. At a start-work
 * checkpoint the continuation hook keeps the turn going, so the line says so instead of "turn done".
 * No commands or paths.
 */
export declare function workflowStopLine(repoRoot: string, sessionId: string, turnId: string, stop?: StopContext): string | null;
export {};
