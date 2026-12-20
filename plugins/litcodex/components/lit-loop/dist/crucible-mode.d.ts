export type CrucibleJudgement = {
    readonly mode: "premortem" | "mid-run";
    /** The plan, relative to the project folder. */
    readonly plan: string;
    readonly ticked: number;
    readonly open: number;
    /** True when it is the plan of the start-work run this session owns. */
    readonly running: boolean;
} | {
    readonly mode: "ask";
    readonly plans: readonly string[];
    readonly more: number;
}
/** The prompt named a plan path that is not a readable plan inside the project. */
 | {
    readonly mode: "missing";
    readonly plan: string;
};
/** True for a prompt that adds nothing to the route words except a pointer at the plan or the run. */
export declare function pointsAtPlan(prompt: string): boolean;
/**
 * What a lit-crucible prompt is for, or null when the planning packet should run. `now` is the clock the plan
 * question's two-hour life is measured against.
 */
export declare function crucibleJudgement(input: {
    readonly prompt: string;
    readonly cwd: string;
    readonly sessionId: string | null;
    readonly now: number;
}): CrucibleJudgement | null;
/** The line added to the route context; the plan it names is the one to judge. */
export declare function crucibleModeLine(judgement: CrucibleJudgement): string;
