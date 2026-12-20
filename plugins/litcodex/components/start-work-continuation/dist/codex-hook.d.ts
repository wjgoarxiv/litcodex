import type { CancelNotice, StoreOptions } from "./lifecycle-store.js";
import type { ReadonlyFileSystem } from "./types.js";
export declare function runStopHook(input: unknown, _legacyFs?: ReadonlyFileSystem): string;
/**
 * The user's `yes`, `yes goal` or `go` to lit-plan's approval question starts the plan's run exactly as a typed
 * `start-work <slug>` does, but only lit-loop sees that answer. It hands the plan over here, and the same typed-start
 * consent is recorded (sealed outside the workspace), so the run is user-started. Returns the consented plan, or null.
 */
export declare function recordPlanApproval(cwd: string, sessionId: string, selector: string): string | null;
export type TypedRunCommand = "approve" | "deny" | "cancel";
/**
 * The whole prompt `lit approve` / `lit 승인`, `lit deny` / `lit 거절` or `lit cancel` / `lit 취소`, case-sensitive,
 * at most 512 characters. Anything around it (a quote, a code fence, a leading word) is ordinary text.
 */
export declare function parseTypedRunCommand(prompt: string): TypedRunCommand | null;
export declare function cancelNoticeText(notice: CancelNotice): string;
export declare function runUserPromptSubmitHook(input: unknown, options?: StoreOptions): string;
/**
 * The user starts another plan (typed start-work, or `yes` / `go` to the plan question, which lit-loop hands over
 * through `record-start`) while the project's run has every row ticked (the host stopped before the closing Stop): the
 * run is recorded as finished here, before the takeover check and before the model runs `init`. Its Done-when check is
 * not run at that moment, and the sentence says so. This is the one place that rule is applied; null when nothing was
 * closed. It is safe to call from two hooks in either order: the second call finds no open run.
 */
export declare function settleFinishedForStart(root: string, start: {
    readonly sessionId: string;
    readonly turnId: string;
    readonly cwd: string;
}, selector: string | null, options?: StoreOptions): string | null;
interface StartWorkRoute {
    readonly selector: string | null;
    readonly resumeBoundaryId: string | null;
    readonly grantId: string | null;
    readonly worktreePath: string | null;
}
export declare function parseExplicitStartWorkPrompt(prompt: string): StartWorkRoute | null;
export {};
