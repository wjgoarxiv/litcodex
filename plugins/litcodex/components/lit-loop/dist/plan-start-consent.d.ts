/**
 * The user's `yes`, `yes goal` or `go` to lit-plan's approval question starts the plan's run through the same route as a
 * typed `start-work <slug>`, but the start-work hook only ever sees the literal answer. This hands the plan over so the
 * same typed-start consent is recorded for it, which makes the run user-started (zero-touch unless a stored setting says
 * otherwise). It records nothing else, never throws and never blocks the answer: without the consent the run is `ask`.
 */
export declare function recordPlanApproval(start: string, cwd: string, sessionId: string | null, env: NodeJS.ProcessEnv): void;
