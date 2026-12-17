export declare const RUNGS: readonly ["single", "explore", "parallel", "fan-out", "review"];
export type Rung = (typeof RUNGS)[number];
/** The rung for one prompt, "single" unless a ladder signal fires. Precedence: review, fan-out, parallel, explore. */
export declare function routeRung(prompt: string): Rung;
/** The Route line for a rung, or null for single. */
export declare function routeLadderLine(rung: Rung): string | null;
/** The ladder applies to the work route only: review, research, plan and deliverable routes have their own shape. */
export declare const LADDER_ROUTES: ReadonlySet<string>;
