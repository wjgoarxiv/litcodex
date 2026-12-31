import { type LitTriggerMatch } from "./trigger.js";
/** The skill to show for `prompt`, or null when its `match` keeps its own route. */
export declare function calledSkill(prompt: string, match: LitTriggerMatch | null): string | null;
