/**
 * The suggestion tier for prompts without `lit`. A few gated detectors offer a skill (plus "none") and let the model
 * decide; nothing loads by itself. When no rule fires, nothing is added. A rule ships only after it passed the eval
 * gate in `test/fixtures/suggest-eval` (recall >= 0.85 and near-miss false positives <= 0.10 on the dev half, then
 * once on the sealed held-out half); a rule that failed stays a candidate. Only an installed extension skill is
 * offered: a core skill is reached through `lit`, never suggested. Everything here is local text matching: no network. The hook keeps
 * one small local record of the last note it gave a session (`recordSuggestion`), so a test can see that it fired.
 */
export interface SuggestionRule {
    readonly skill: string;
    readonly fires: (text: string) => boolean;
}
/** Every detector written for this repo, shipped or not; the eval gate test scores all of them. */
export declare const CANDIDATE_RULES: readonly SuggestionRule[];
/** The skills whose detectors passed the eval gate; the gate test fails if one of them stops passing. */
export declare const SHIPPED_SKILLS: readonly string[];
/** Bytes a suggestion note may add to one prompt. */
export declare const SUGGESTION_BYTE_BUDGET = 512;
/**
 * Code fences, inline code, host blocks such as `<environment_context>…</environment_context>` and the quoted or
 * relayed text `maskRelayedText` blanks are not the user's words.
 */
export declare function strippedPrompt(prompt: string): string;
/** True when the prompt names a route itself: the word `lit`, a slash command, a `$skill` mention or `review-plan`. */
export declare function namesRoute(prompt: string): boolean;
/** The skills the shipped rules offer for this prompt, in table order. */
export declare function firedSkills(prompt: string, rules?: readonly SuggestionRule[]): readonly string[];
/**
 * The context for a prompt without `lit`: a suggestion note, or "" when no installed extension fits or the prompt
 * names a route.
 * A one-word prompt (`go`, `next`, `yes`) answers something already on screen, so it gets nothing either.
 * `installed` holds the extensions found on disk (`installedExtensions`); the others are never named here.
 */
export declare function suggestionContext(prompt: string, installed?: ReadonlySet<string>): string;
/**
 * What the suggestion tier says for a prompt, with the skills it named; null when it says nothing. The user asked
 * for no skill, so only an installed extension is offered; a core skill or a missing extension is left out, and a rule
 * whose skills are all left out stays silent. Install lines belong to the `lit` skill plan only.
 */
export declare function suggestionDecision(prompt: string, installed?: ReadonlySet<string>): SuggestionDecision | null;
export interface SuggestionDecision {
    readonly kind: "suggestion";
    readonly skills: readonly string[];
    readonly context: string;
}
export declare const SUGGEST_DIR = ".litcodex/lit-suggest";
/**
 * Keep the last skill offer this session was given (the hook calls it only when a rule fired, so a plain session leaves
 * no state folder) in `.litcodex/lit-suggest/<session>.json`: `{version, at, kind, skills}`,
 * never the prompt itself. It is a local file for tests and QA scripts; nothing reads it back at run time. Never throws.
 */
export declare function recordSuggestion(cwd: string, sessionId: string, decision: SuggestionDecision, now?: number): void;
