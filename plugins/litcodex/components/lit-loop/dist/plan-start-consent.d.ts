/**
 * The user's `yes`, `yes goal` or `go` to lit-plan's approval question starts the plan's run through the same route as a
 * typed `start-work <slug>`, but the start-work hook only ever sees the literal answer. This hands the plan over so the
 * same typed-start consent is recorded for it, which makes the run user-started (zero-touch unless a stored setting says
 * otherwise), and so a run whose rows are all ticked is recorded as finished first, by the start-work component's own
 * rule. `settleOnly` (a `go` after a brief) does the second and records no consent. Returns the sentence saying an
 * earlier run was recorded as finished, else null. Never throws and never blocks the answer: without the consent the run
 * is `ask`.
 */
export declare function recordPlanApproval(start: string, cwd: string, sessionId: string | null, env: NodeJS.ProcessEnv, options?: {
    readonly turnId?: string | undefined;
    readonly settleOnly?: boolean;
}): string | null;
