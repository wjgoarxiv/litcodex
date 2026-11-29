import type { PlannedSkill } from "./skill-plan.js";
/** Store (or clear, when `skills` is empty) the companions this session's turn must load or skip. Never throws. */
export declare function recordSkillPlan(cwd: string, sessionId: string, skills: readonly PlannedSkill[]): void;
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
