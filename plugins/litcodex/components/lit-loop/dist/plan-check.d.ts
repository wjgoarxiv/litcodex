export declare const SINGLE_LANE_LINE = "Orchestration: single lane";
export declare const MATRIX_COLUMNS: readonly string[];
export declare const EXECUTOR_COLUMNS: readonly string[];
export declare const COURIER_COLUMNS: readonly string[];
export declare const ORCHESTRATION_PARTS: readonly string[];
export interface PlanCheck {
    readonly ok: boolean;
    readonly problems: readonly string[];
    readonly delegates: boolean;
}
/** Whether someone besides the main session runs a row: the plan has the section, or a Parallelization line names a delegate. */
export declare function planDelegates(text: string): boolean;
/** Whether a plan that delegates carries the dependency matrix and the orchestration section, and what is missing. */
export declare function checkPlanOrchestration(text: string): PlanCheck;
/** `plan check <plan>`: 0 when the plan passes, 1 with one line per problem, 2 for a usage or read error. */
export declare function planCommand(argv: readonly string[], io: {
    readonly stdout: NodeJS.WritableStream;
    readonly stderr: NodeJS.WritableStream;
    readonly cwd?: string;
}): number;
