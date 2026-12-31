// src/fire-words.ts — words for "it works" on LitCodex's own card in Tern and in its footer.
//
// Codex has no setting for the word on its own status line, so that one stays as it is. Nothing is stored and nothing runs
// for these words: each is worked out where the plain one was drawn anyway. `litcodex config spinner off` brings those back.

/** At most as long as `thinking`, whose place they take. */
const CARD_WORDS = [
	"IGNITING",
	"KINDLING",
	"SPARKING",
	"BLAZING",
	"BURNING",
	"FLARING",
	"FLAMING",
	"STOKING",
	"GLOWING",
	"SEARING",
	"CHARRING",
	"TORCHING",
	"ROASTING",
] as const;
/** As long as `working`, so nothing beside them in the footer moves. */
const FOOTER_WORDS = ["blazing", "burning", "flaring", "flaming", "stoking", "glowing", "searing"] as const;
const FOOTER_WORD_MS = 10_000;

/** The word of a turn on the card: the same one until the turn ends, and another one in the pane beside it. */
export function cardWord(turnStartedAt: number, pane: string): string {
	const at = (Math.floor(turnStartedAt / 1000) + Number(pane)) % CARD_WORDS.length;
	return CARD_WORDS[at] ?? CARD_WORDS[0];
}

/** The word in the footer at this moment. */
export function footerWord(now: number): string {
	return FOOTER_WORDS[Math.floor(now / FOOTER_WORD_MS) % FOOTER_WORDS.length] ?? FOOTER_WORDS[0];
}
