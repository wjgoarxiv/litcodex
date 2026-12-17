// QUIET-NO-LIT: a session where the user never typed `lit` gets no lit-only context. The bundled humanizer rule is
// such context, so it joins only once a `lit` prompt was seen in the session. The rules hook remembers that prompt as
// one key in the session's static marks, which a compaction clears with the rest; the next `lit` prompt sets it again.

/** Kept in `staticDedup` next to the rule keys, like the shell-awareness key. */
export const LIT_SESSION_DEDUP_KEY = "__litcodex_lit_session__";

/** Bundled rules that belong to a lit session, by their path under the rules root. */
export const LIT_GATED_BUNDLED_RULES: ReadonlySet<string> = new Set(["bundled-rules/lit-humanizer.md"]);

// The bounded token list of the lit-loop prompt trigger. Matching a little more than lit-loop does (for example a
// token inside quoted text) only lets the rule arrive as it did before this gate.
const LIT_TOKEN =
	/(?:^|[^\p{L}\p{N}_])(?:lit-comprehend|lit-brainstorm|lit-schematic|lit-hijack|lit-rewind|lit-adhd|deep-interview|lit-crucible|lit-init|hyperplan|init-deep|start-work|review-plan|review-work|litresearch|comprehend|lit-recap|lit-loop|lit-plan|litcodex|litrecap|litgoal|litwork|recap|리캡|lit)(?![\p{L}\p{N}_-])/iu;

/** True when the prompt carries a lit trigger token. */
export function promptNamesLit(prompt: string): boolean {
	return LIT_TOKEN.test(prompt);
}
