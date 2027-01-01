// src/skill-call.ts — the LitCodex skill a prompt calls by name, as the Codex picker inserts it (`$litcodex:<skill>`).
//
// Codex loads that skill by itself, so the hook only shows it: the picture and the card, and no context. A call counts
// at the start of the prompt, or beside a typed `lit`. Code, relayed text and quoted or bracketed names call nothing, and
// neither does a name no installed LitCodex skill has.

import { existsSync } from "node:fs";
import { resolveSkillPath } from "./modes.js";
import { litcodexSkillMentions, maskQuotedMentions, skillNameRightAfterLit } from "./skill-mention-scope.js";
import { type LitTriggerMatch, maskRelayedText } from "./trigger.js";

/** True when the prompt's `match` is the word `lit` itself. */
export function isTypedLit(match: LitTriggerMatch | null): boolean {
	return match !== null && /^lit(?![\p{L}\p{N}_-])/iu.test(match.raw);
}

/** The skill to show for `prompt`, or null when its `match` keeps its own route. */
export function calledSkill(prompt: string, match: LitTriggerMatch | null): string | null {
	const text = maskQuotedMentions(maskRelayedText(prompt));
	const calls = litcodexSkillMentions(text).filter(({ name }) => existsSync(resolveSkillPath(name)));
	const first = calls[0];
	if (first !== undefined && first.index === prompt.search(/\S/u) && !isTypedLit(match)) {
		// start-work has a grammar of its own: a command that breaks it starts no run and shows none.
		return first.name === "start-work" ? null : first.name;
	}
	// A skill with a route of its own already gave the bare `lit` its token (`scopedTokenForBareLit`).
	if (match === null || match.token !== "lit") return null;
	const before = calls.filter(({ index }) => index < match.index).at(-1)?.name;
	const named = before ?? skillNameRightAfterLit(text, match.index);
	return calls.some(({ name }) => name === named && name !== "start-work") ? (named ?? null) : null;
}
