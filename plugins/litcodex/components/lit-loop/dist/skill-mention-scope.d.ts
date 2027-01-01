import type { LitTriggerToken } from "./trigger.js";
/**
 * The prompt without the slash a menu put before the skill it names; Codex loads the skill either way. `start-work`
 * keeps its slash: that form is no typed start, which is the user's consent to the run.
 */
export declare function withoutPickedSlash(prompt: string): string;
export declare function isCodexSkillMentionToken(prompt: string, tokenIndex: number): boolean;
/**
 * The text with every mention inside quotes or brackets blanked at the same length: talked about, not called. A link on
 * the name, `[$litcodex:lit-plan](path)`, stays a call.
 */
export declare function maskQuotedMentions(text: string): string;
/** One LitCodex skill called by name in text whose code, relayed and quoted parts are already blanked. */
export interface SkillMention {
    readonly name: string;
    readonly index: number;
}
export declare function litcodexSkillMentions(text: string): SkillMention[];
/** The skill named right after the `lit` at `tokenIndex`: `lit $litcodex:<skill> …`. */
export declare function skillNameRightAfterLit(text: string, tokenIndex: number): string | null;
export declare function scopedTokenForBareLit(prompt: string, tokenIndex: number): LitTriggerToken | null;
export declare function suppressesBareLitAfterCodexSkillMention(prompt: string, tokenIndex: number): boolean;
