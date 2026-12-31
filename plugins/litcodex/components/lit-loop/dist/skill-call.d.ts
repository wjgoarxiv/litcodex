import { type LitTriggerMatch } from "./trigger.js";
/** True when the prompt's `match` is the word `lit` itself. */
export declare function isTypedLit(match: LitTriggerMatch | null): boolean;
/** The skill to show for `prompt`, or null when its `match` keeps its own route. */
export declare function calledSkill(prompt: string, match: LitTriggerMatch | null): string | null;
