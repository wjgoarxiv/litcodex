import { type CrucibleJudgement } from "./crucible-mode.js";
import { type LitMode } from "./modes.js";
import { type ReentryContext } from "./reentry.js";
import { type PlannedSkill } from "./skill-plan.js";
/**
 * Accepted stdin event shape AFTER JSON.parse. The declared canonical wire form is snake_case;
 * `isLitUserPromptSubmitInput` additionally accepts the camelCase event-name/transcript keys at
 * runtime (A3 C12). Extra fields (cwd, model, session_id, …) are tolerated and ignored.
 */
export interface LitUserPromptSubmitInput {
    readonly hook_event_name: "UserPromptSubmit";
    readonly prompt: string;
    readonly transcript_path?: string | null;
}
export interface LitPreToolUseCreateGoalInput {
    readonly hook_event_name: "PreToolUse";
    readonly tool_name: "create_goal";
    readonly tool_input: unknown;
}
/** Structured engine result. The CLI maps this to stdout / exit. */
export type HookDecision = {
    readonly kind: "inject";
    readonly stdout: string;
    readonly mode: LitMode;
    readonly entry?: "continue";
    /** Set when lit-crucible judges a plan or a run that exists: no plan turn, and the running work keeps its place. */
    readonly judged?: true;
    /** Set when this prompt's skill plan was worked out: the companions its Stop check holds the turn to. */
    readonly planned?: readonly PlannedSkill[];
}
/** A skill called by its `$litcodex:` name: the picture and the card, no context, since Codex loads the skill itself. */
 | {
    readonly kind: "show";
    readonly stdout: string;
    readonly mode: string;
    /** Set when no `lit` was typed: the checks at the end of the turn pass this skill over. */
    readonly unchecked?: true;
} | {
    readonly kind: "noop";
};
export type PreToolUseCreateGoalDecision = {
    readonly kind: "deny";
    readonly stdout: string;
} | {
    readonly kind: "noop";
};
/**
 * Skills a leading route phrase names directly, checked before the bounded tokens: `ultra-brainstorm`,
 * `lit ultra-brainstorm` (hyphen or space) and `$litcodex:ultra-brainstorm` name the fan-out brainstorm, so
 * `lit … brainstorm` never takes it; `lit team <goal>` and `lit team mode <goal>` name the team orchestrator.
 */
export declare const EXPLICIT_SKILL_ROUTES: readonly {
    readonly skill: "ultra-brainstorm" | "lit-team" | "autoconference" | "autoresearch" | "wikify";
    readonly route: RegExp;
}[];
/**
 * Type-guard. True iff `value` is a record whose accepted event-name key (snake `hook_event_name`
 * primary, camel `hookEventName` fallback) === "UserPromptSubmit", `prompt` is a string, and the
 * transcript-path key (either casing) is undefined | null | string (A3 C12). This is a runtime
 * accept-set, not a structural type assert, so a camelCase-keyed record also returns true.
 */
export declare function isLitUserPromptSubmitInput(value: unknown): value is LitUserPromptSubmitInput;
export declare function isLitPreToolUseCreateGoalInput(value: unknown): value is LitPreToolUseCreateGoalInput;
/**
 * Wraps directive text and the active mode in the Codex output envelope. Returns "" if the
 * normalized context is empty (caller treats "" as noop). Output is a single-line JSON + trailing
 * "\n" with the per-invocation user-visible systemMessage at the top level.
 */
export declare function formatAdditionalContextOutput(additionalContext: string, mode: LitMode | "lit-now", env?: NodeJS.ProcessEnv): string;
export declare function applyPreToolUseCreateGoalGuard(input: unknown): PreToolUseCreateGoalDecision;
/**
 * Pure decision function (multi-mode router). Takes an already-parsed value (NOT a raw string).
 * Total over `unknown`; NEVER throws. Flow: validate shape → match the lit-family trigger token
 * (guard 0) → resolve the mode → run guards 1-3 against the MATCHED mode's marker (RC1) → load that
 * mode's directive fail-silent. Returns { kind:"noop" } for a wrong-shape value, no trigger, a guard
 * veto, or a fail-silent empty directive; { kind:"show", stdout } for a skill called by its `$litcodex:`
 * name; { kind:"inject", stdout } only on a real activation.
 *
 * `reentry` is read only once a lit-family route has matched. A route whose contract this session
 * already holds gets the short continue context (`entry: "continue"`) instead of the full activation.
 */
export declare function runUserPromptSubmitHook(input: unknown, reentry?: () => ReentryContext, crucible?: (prompt: string) => CrucibleJudgement | null): HookDecision;
