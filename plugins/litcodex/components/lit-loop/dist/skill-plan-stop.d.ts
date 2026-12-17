import type { PlannedSkill } from "./skill-plan.js";
/** Store (or clear, when `skills` is empty) the companions this session's turn must load or skip. Never throws. */
export declare function recordSkillPlan(cwd: string, sessionId: string, skills: readonly PlannedSkill[]): void;
/**
 * True when the plan inlines this skill's core, so one `Skills: <id> use|skip` line can settle it. review-work keeps
 * its own route and an extension or coreless companion still needs its SKILL.md read or a SKIP line.
 */
export declare function hasCore(skill: PlannedSkill): boolean;
/** Every skill id a `Skills: <id> use|skip` line in the assistant's words settles, with or without a plugin prefix. */
export declare function decidedIds(words: readonly string[]): Set<string>;
export interface SkillPlanStopInput {
    readonly cwd: string;
    readonly sessionId: string;
    readonly transcriptPath: string | null;
    readonly stopHookActive: boolean;
    /** The turn ends on a question or a blocker: the plan carries to the next prompt. */
    readonly waiting: boolean;
    readonly lastMessage: string | null;
    readonly codexHome: string | null;
}
/** The block reason when a planned skill was neither loaded nor skipped this turn, else null (the turn may end). */
export declare function evaluateSkillPlanStop(input: SkillPlanStopInput): string | null;
/** True when a tool call may change files: a file tool, or a shell call that edits, moves, removes or redirects into a file. */
export declare function writesFiles(toolName: string, toolInput: unknown): boolean;
export interface SkillPlanWriteInput {
    readonly cwd: string;
    readonly sessionId: string;
    readonly transcriptPath: string | null;
    readonly toolName: string;
    readonly toolInput: unknown;
    readonly codexHome: string | null;
}
/** The one-time reminder for the first file change of a planned turn whose companions are still open, else null. Never denies. */
export declare function evaluateSkillPlanWrite(input: SkillPlanWriteInput): string | null;
