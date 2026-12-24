import { type AutonomyMode } from "./autonomy.js";
import type { RunView } from "./autopilot.js";
import { type AutopilotFile, type RestorePoint, type WorkAutopilot } from "./autopilot-store.js";
import { type ShellContext } from "./shell-tier.js";
import { type SnapshotLimits } from "./snapshot.js";
export declare const zeroTouchActive: (work: WorkAutopilot) => boolean;
/** True when the typed start-work consent the hook sealed outside the workspace covers this run's plan. */
export declare function consentedFor(run: RunView, file: AutopilotFile): boolean;
/**
 * Called once at run start (`init`): picks the mode (a stored setting, else zero-touch for a user-started run and ask
 * for one the model started), takes the snapshot a zero-touch run needs, and stores both. Never throws.
 */
export declare function beginZeroTouch(run: RunView, options?: {
    readonly env?: NodeJS.ProcessEnv;
    readonly limits?: SnapshotLimits;
}): {
    readonly autonomy: AutonomyMode;
    readonly note: string | null;
};
/** Record one refusal (one entry per command and folder) and return the deny text. Never throws. */
export declare function refuse(run: RunView, rule: string, raw: string, cwd: string, tool: string, now?: () => string): {
    readonly reason: string;
    readonly ping: null;
};
/**
 * PreToolUse for a shell call of a zero-touch run: null to let it run, or the deny text. The typed command is judged
 * in each of its plain forms (text that is only data removed, plain names filled in). A program a script the run
 * wrote starts is judged the same way, breadth first through scripts that start scripts, with a cap on count and
 * time; a start that cannot be read is refused. The refusal still lists the typed command.
 */
export declare function zeroTouchShell(run: RunView, command: string, cwd: string, context: ShellContext, env: NodeJS.ProcessEnv, point?: RestorePoint): {
    readonly reason: string;
    readonly ping: null;
} | null;
/** PreToolUse for a direct file tool (`apply_patch` and the like) of a zero-touch run: the deny text, or null. */
export declare function zeroTouchTarget(run: RunView, path: string, tool: string, env: NodeJS.ProcessEnv): {
    readonly reason: string;
    readonly ping: null;
} | null;
/** The skipped steps as commands to run; a multi-line one reads as its first line and a count. */
export declare function skippedText(work: WorkAutopilot, project: string): string;
export declare function restoreLine(run: RunView, work: WorkAutopilot): string;
/** What a zero-touch run says when it closes as complete: its skipped steps and the restore command. */
export declare function completionTail(run: RunView, work: WorkAutopilot): string;
/** The end report of a run with nothing more it can do. It asks nothing; the next prompt is an ordinary one. */
export declare function endReport(run: RunView, work: WorkAutopilot, checkNote: string | null): string;
