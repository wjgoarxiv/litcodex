import type { LoopCriterion, LoopGoal } from "./loop-types.js";
import { type LitLoopScope } from "./state-paths.js";
export declare const AUTOLOOP_MAX_BLOCKS = 8;
export declare const AUTOLOOP_MAX_MS: number;
export declare const AUTOLOOP_MODES: ReadonlySet<string>;
interface BoundInput {
    readonly path: string;
    readonly sha256: string;
}
/** `--inputs a.md,b.ts`: each file inside the project, hashed now. Throws a usage error for a missing or outside one. */
export declare function bindInputs(repoRoot: string, list: string): BoundInput[];
/** The bound inputs of a passed criterion that changed or went away since its evidence was recorded. */
export declare function staleInputs(repoRoot: string, criterion: LoopCriterion): string[];
/** Reopen every stale criterion of the goal (pending, note names the files); returns `C001: a.md` lines. */
export declare function reopenStale(repoRoot: string, goal: LoopGoal, now: string): string[];
export interface Unknown {
    readonly id: string;
    readonly kind: "KK" | "KU" | "UK" | "UU";
    readonly text: string;
    readonly probe: string | null;
    readonly critical: boolean;
    /** Only the user can answer it. */
    readonly user: boolean;
    status: "open" | "resolved";
    evidence?: string;
    readonly addedAt: string;
    resolvedAt?: string;
}
export declare function readUnknowns(repoRoot: string, scope: LitLoopScope | undefined): Unknown[];
export declare function openCriticalUnknowns(repoRoot: string, scope: LitLoopScope | undefined): Unknown[];
export interface SteeringEntry {
    readonly decision: string;
    readonly reason: string;
    readonly goalId?: string;
    readonly at: string;
}
/** The newest steering decision, or null. */
export declare function lastSteering(repoRoot: string, scope: LitLoopScope | undefined): SteeringEntry | null;
/**
 * `loop steer --decision continue|narrow|widen|pivot|stop --reason "<why>" [--goal-id <id>]`. A steering note is a
 * named decision with its reason, appended to `steering.jsonl` and shown by `status`; free text alone is refused.
 */
export declare function handleSteer(argv: readonly string[], ctx: {
    readonly repoRoot: string;
    readonly scope: LitLoopScope | undefined;
    readonly now: () => string;
}): {
    exitCode: number;
    text: string;
    json: Record<string, unknown>;
};
/** `loop unknown add|resolve|list`. */
export declare function handleUnknown(argv: readonly string[], ctx: {
    readonly repoRoot: string;
    readonly scope: LitLoopScope | undefined;
    readonly now: () => string;
}): {
    exitCode: number;
    text: string;
    json: Record<string, unknown>;
};
/** UserPromptSubmit: remember a whole-prompt pause word, so the Stop of that turn is not sent back. Never throws. */
export declare function notePause(cwd: string, sessionId: string, turnId: string, prompt: string): void;
export interface AutoloopStatus {
    readonly blocks: number;
    readonly max: number;
    /** Minutes left of the 30-minute window, or null when the file names no start. */
    readonly minutesLeft: number | null;
}
/** The brake's count and time left from a parsed `autoloop.json`, for the card and `evidence`; null when it holds none. */
export declare function autoloopStatus(state: unknown, now: number): AutoloopStatus | null;
/** Stop: the reason to send the model back to the next open criterion, or null. Fails open. */
export declare function evaluateAutoloopStop(input: {
    readonly cwd: string;
    readonly sessionId: string;
    readonly turnId: string | null;
    readonly mode: string | null;
    readonly now: number;
}): string | null;
export {};
