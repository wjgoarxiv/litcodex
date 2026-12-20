export declare const PLAN_PERSISTENCE_DIR = ".litcodex/lit-plan";
export declare const PLAN_PERSISTENCE_PLANS_DIR = ".litcodex/plans";
export declare const PLAN_PERSISTENCE_MAX_BLOCKS = 2;
export declare const PLAN_PUBLISHER_COMMAND = "node <plugin-root>/components/start-work-continuation/dist/cli.js publish-plan --cwd <path> --slug <slug>";
export type PlanPersistenceDecision = {
    readonly decision: "pass";
} | {
    readonly decision: "block";
    readonly reason: string;
};
/** Record (or re-record) a lit-plan activation for `sessionId`. Fail-open: never throws. */
export declare function recordLitPlanActivation(repoRoot: string, sessionId: string, now?: number): void;
/** A new plan after a saved one needs its own persistence check: re-arm the gate when the last one was satisfied. */
export declare function rearmLitPlanIfSatisfied(repoRoot: string, sessionId: string, now?: number): void;
/**
 * A lit-crucible judging turn writes no plan, so an older unsaved lit-plan must not block its Stop: `held` true sets the
 * gate aside, `held` false (a later `lit` prompt that judges nothing) puts it back. A no-op when no gate exists.
 */
export declare function holdLitPlanGate(repoRoot: string, sessionId: string, held: boolean): void;
/**
 * Decide whether the Stop for `sessionId` may end. Pass when no activation exists, when the guard is
 * already satisfied, or when the block cap is spent; otherwise block until a checkbox plan newer than
 * the activation exists. Fail-open on any fs error.
 */
export declare function evaluatePlanPersistence(repoRoot: string, sessionId: string, now?: number, 
/** The turn ends on a question or a blocker: an unsaved plan is not due yet, and no block is spent. */
waiting?: boolean): PlanPersistenceDecision;
/** Codex Stop hook output for a block decision (single line + newline). */
export declare function formatStopBlockOutput(reason: string): string;
