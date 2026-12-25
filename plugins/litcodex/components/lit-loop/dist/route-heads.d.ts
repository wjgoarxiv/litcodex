import type { LitMode } from "./modes.js";
export type DirectiveMode = Exclude<LitMode, "lit-commit" | "lit-team" | "lit-burnoff" | "lit-burnoff-file" | "lit-humanizer" | "lit-fetch" | "lit-code" | "ultra-brainstorm" | "autoconference" | "autoresearch" | "wikify">;
export declare const banner: (route: string) => string[];
/** lit-crucible on a plan or a run that exists (crucible-mode.ts picks it); the detail is in `references/premortem.md`. */
export declare const LIT_CRUCIBLE_JUDGING: string[];
/** Added under the review-work head when the user forced plan review (`review-plan`, `lit plan review`, `lit 계획 리뷰`). */
export declare const REVIEW_PLAN_FORCED = "The user forced plan review with the `review-plan` route, read-only: the first report line is `Mode: plan review`; do not switch to work review. Review the named plan (or ask which one in one question), edit nothing (not the plan, product files or state), and return PASS, ITERATE or NEEDS-CONTEXT with each fix written out for the plan's author.";
/** Head text per directive-backed route, in the order the model should read it. */
export declare const ROUTE_HEADS: Readonly<Record<DirectiveMode, string>>;
/** Opening lines for an explicit skill invocation that has no route directive of its own. */
export declare function skillInvocationHead(skillName: string, probeLine: string | null, description: string): string;
