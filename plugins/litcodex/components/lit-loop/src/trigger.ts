// src/trigger.ts — M05 bounded lit trigger parser.
//
// Single source of truth for deciding whether a user prompt activates the LitCodex `lit-loop`
// workflow. Pure, side-effect-free, Unicode-aware. Accepts the bounded tokens `lit`, `lit-loop`,
// and `litcodex` (case-insensitive), plus sibling mode tokens that are safe to inject directly.
// Explicit leading `start-work ...` routes execute with the installed skill body, while ordinary
// discussion stays inert and scoped mentions such as `$litcodex:start-work ...` stay native.
// Recap aliases (`litrecap` / `recap` / `리캡` / the old `lit-recap`) normalize to the `lit-adhd` token: lit-recap moved
// into lit-adhd as its recap view (`lit adhd recap`), and the hook names that view from the raw text.
// The bare `comprehend` alias normalizes to the `lit-comprehend` token. `lit` followed by an ideation
// word (brainstorm, brainstorming, ideation, ideate, idea, ideas) routes to `lit-brainstorm`; those words
// never route without the `lit` in front. `lit schematic` and the glued `lit-schematic` route to the drawing
// skill; a bare `lit` with a P&ID, PFD or cutaway request reaches it through schematic-route.ts. `lit hijack`,
// `lit hijacking`, `lit 하이재킹`, `lit 하이잭` and the glued `lit-hijack` route to the porting skill; the route
// word has to sit directly after `lit`, so "lit debug the session hijack" stays elsewhere. `lit adhd`, `lit rewind`
// and the glued `lit-adhd` / `lit-rewind` route to the cross-session brief; the word has to end at a boundary, so
// "lit adhder" and "lit rewinding" keep their ordinary routes. Rejects
// every substring collision (`split`, `literal`, `litmus`, `lithium`, `glitter`, `flit`, `slit`,
// `litter`, `recapture`, …) while respecting Korean (Hangul) and English boundaries.
//
// This module imports NOTHING from `state-store`, `directive`, `guards`, `markers`, or
// `codex-hook` (one-way: hook → trigger, never the reverse). It reads no files, touches no state,
// emits no hook JSON, and never mutates the prompt. (A3 C9 flat layout; A2 §2.1 export surface.)

import { isAbsolute } from "node:path";
import {
	isCodexSkillMentionToken,
	scopedTokenForBareLit,
	suppressesBareLitAfterCodexSkillMention,
} from "./skill-mention-scope.js";
import { renamedSkillId } from "./skill-renames.js";

/** The accepted bounded lit-family tokens, longest-first (ordering is load-bearing — see below). */
export type LitTriggerToken =
	| "lit-comprehend"
	| "lit-brainstorm"
	| "lit-schematic"
	| "lit-hijack"
	| "lit-adhd"
	| "deep-interview"
	| "lit-crucible"
	| "lit-init"
	| "start-work"
	| "review-work"
	| "litresearch"
	| "lit-loop"
	| "lit-plan"
	| "litcodex"
	| "litgoal"
	| "litwork"
	| "lit";

/**
 * Frozen tuple of the accepted tokens in match-priority (longest-first) order.
 * Exported so tests and the mode router (modes.ts) can enumerate without re-deriving.
 */
export const LIT_TRIGGER_TOKENS: readonly LitTriggerToken[] = Object.freeze([
	"lit-comprehend",
	"lit-brainstorm",
	"lit-schematic",
	"lit-hijack",
	"lit-adhd",
	"deep-interview",
	"lit-crucible",
	"lit-init",
	"start-work",
	"review-work",
	"litresearch",
	"lit-loop",
	"lit-plan",
	"litcodex",
	"litgoal",
	"litwork",
	"lit",
] as const);

/**
 * Bounded token regex kept as a non-global/non-sticky contract fixture for tests and low-level
 * consumers. Hook activation semantics MUST go through `matchLitTrigger()`, which additionally masks
 * Markdown code, ignores slash-command/path tokens except `/litresearch`, and expands natural
 * phrases after bare `lit`.
 * Boundaries: a token must be preceded by start-of-string OR a non `[letter|number|_]` code point,
 * and must NOT be followed by `[letter|number|_|-]`.
 *
 * MUST NOT carry the /g or /y flag: a global regex retains `lastIndex` between calls and would
 * make `.test()` return alternating results for the same input. Longest-first alternation
 * (`lit-comprehend|lit-brainstorm|lit-crucible|lit-init|hyperplan|init-deep|start-work|review-plan|review-work|litresearch|comprehend|lit-recap|lit-loop|lit-plan|litcodex|litrecap|litgoal|litwork|recap|리캡|lit`)
 * guarantees a longer family token wins over a bare `lit` at the same start; the trailing-`-`
 * lookahead means `lit work` (space) is a bare `lit` while `litwork` (glued) is the work mode.
 * The `litrecap` / `recap` / `리캡` / `lit-recap` alternatives are ROUTING ALIASES normalized to the
 * `lit-adhd` token (its recap view), bare `comprehend` normalizes to `lit-comprehend`, and `review-plan`
 * normalizes to `review-work` with plan review forced, by `matchLitTrigger` (they are not members of the token union).
 * No nested quantifiers / no backreferences ⇒ ReDoS-free.
 */
export const LIT_TRIGGER_PATTERN =
	/(?:^|[^\p{L}\p{N}_])(lit-comprehend|lit-brainstorm|lit-schematic|lit-hijack|lit-rewind|lit-adhd|deep-interview|lit-crucible|lit-init|hyperplan|init-deep|start-work|review-plan|review-work|litresearch|comprehend|lit-recap|lit-loop|lit-plan|litcodex|litrecap|litgoal|litwork|recap|리캡|lit)(?![\p{L}\p{N}_-])/iu;

/** Structured result of a successful match. */
export interface LitTriggerMatch {
	/** The normalized accepted token (always lowercase canonical form). */
	token: LitTriggerToken;
	/** The exact source substring that matched, preserving the user's original casing. */
	raw: string;
	/**
	 * UTF-16 code-unit index of the first character of `raw` within the input prompt.
	 *
	 * INFORMATIONAL / DIAGNOSTIC ONLY. This is a UTF-16 code-unit offset (NOT a Unicode
	 * code-point offset). Consumers MUST NOT use it to slice, splice, or index into the
	 * prompt: an astral-plane character (e.g. an emoji) before the token makes the UTF-16
	 * offset diverge from the code-point offset, so slicing by `index` is unsafe by contract.
	 * Use it for logging / ordering ("which match came first") only. If a downstream module
	 * ever needs a surrogate-pair-safe offset, it MUST compute the conversion itself; this
	 * module will never emit a code-point offset.
	 */
	index: number;
	/**
	 * Set only when the user forced plan review: `review-plan`, `$review-plan`, `lit review plan`, `lit plan review`
	 * or `lit 계획 리뷰`. The token is then `review-work`, and the review stays read-only.
	 */
	reviewMode?: "plan";
}

const REVIEW_PLAN = { token: "review-work", reviewMode: "plan" } as const;

const NOT_A_STRING = "lit trigger: prompt must be a string";

/**
 * Returns true iff `prompt` contains at least one bounded lit trigger.
 *
 * @param prompt Arbitrary untrusted user text (may be empty, multi-line, mixed-script).
 * @throws TypeError if `prompt` is not a string (defensive guard for `unknown` callers).
 */
export function isLitTriggerPrompt(prompt: string): boolean {
	if (typeof prompt !== "string") {
		throw new TypeError(NOT_A_STRING);
	}
	return matchLitTrigger(prompt) !== null;
}

const START_WORK = "start-work" as const;

/**
 * Returns the FIRST bounded lit trigger match in document order, or null if none.
 * Deterministic: identical input always yields the identical result.
 *
 * @param prompt Arbitrary untrusted user text.
 * @returns LitTriggerMatch for the earliest match (lowest `index`), else null.
 * @throws TypeError if `prompt` is not a string.
 */
export function matchLitTrigger(prompt: string): LitTriggerMatch | null {
	if (typeof prompt !== "string") {
		throw new TypeError(NOT_A_STRING);
	}
	if (/^\/\$litcodex:[A-Za-z0-9_-]+(?:\s|$)/iu.test(prompt)) return null;
	const explicitStartWork = explicitStartWorkPrefix(prompt);
	if (explicitStartWork !== null && hasValidStartWorkGrammar(prompt)) {
		return { token: START_WORK, raw: explicitStartWork, index: 0 };
	}
	const searchable = maskProductMentions(maskRelayedText(prompt));
	// `recap` also takes a Korean verb or particle right after it (`recap해줘`), as the other Korean-friendly route words do.
	const scan =
		/(?:^|[^\p{L}\p{N}_])(?:(lit-comprehend|lit-brainstorm|lit-schematic|lit-hijack|lit-rewind|lit-adhd|deep-interview|lit-crucible|lit-init|hyperplan|init-deep|start-work|review-plan|review-work|litresearch|comprehend|lit-recap|lit-loop|lit-plan|litcodex|litrecap|litgoal|litwork|recap|리캡|lit)(?![\p{L}\p{N}_-])|(recap)(?=해|을|를|좀|보여))/giu;
	for (const m of searchable.matchAll(scan)) {
		const raw = m[1] ?? m[2];
		if (raw === undefined) {
			continue;
		}
		const index = (m.index ?? 0) + m[0].length - raw.length;
		// A route word inside a file name, URL or hyphen, underscore or dot-joined name is part of that name.
		if (isJoinedName(searchable, index, index + raw.length)) {
			continue;
		}
		const lowered = raw.toLowerCase();
		// Canonicalize routing aliases: litrecap / recap / 리캡 / lit-recap → lit-adhd; comprehend → lit-comprehend.
		const token: LitTriggerToken =
			lowered === "litrecap" || lowered === "recap" || lowered === "리캡" || lowered === "lit-recap"
				? "lit-adhd"
				: lowered === "comprehend"
					? "lit-comprehend"
					: lowered === "lit-rewind"
						? "lit-adhd"
						: lowered === "review-plan"
							? REVIEW_PLAN.token
							: ((renamedSkillId(lowered) ?? lowered) as LitTriggerToken);
		if (isSlashCommandOrPathToken(prompt, index, token)) {
			if (index === 1) {
				return null;
			}
			continue;
		}
		if (isCodexSkillMentionToken(prompt, index)) {
			continue;
		}
		const phrase = raw.toLowerCase() === "lit" ? naturalPhraseAfterLit(prompt, searchable, index, raw.length) : null;
		if (phrase !== null) {
			if (phrase.token === "start-work" && !hasExplicitStartWorkPrefix(prompt, index, false)) {
				continue;
			}
			if (phrase.token === "start-work" && !hasValidStartWorkGrammar(prompt)) continue;
			return phrase;
		}
		if (raw.toLowerCase() === "lit" && suppressesBareLitAfterCodexSkillMention(prompt, index)) {
			continue;
		}
		const scopedToken = raw.toLowerCase() === "lit" ? scopedTokenForBareLit(prompt, index) : null;
		if (scopedToken !== null) {
			return { token: scopedToken, raw: prompt.slice(index, index + raw.length), index };
		}
		if (token === "start-work" && !hasExplicitStartWorkPrefix(prompt, index, true)) {
			continue;
		}
		if (token === "start-work" && !hasValidStartWorkGrammar(prompt)) continue;
		const forced = lowered === "review-plan" ? { reviewMode: REVIEW_PLAN.reviewMode } : {};
		return { token, raw: prompt.slice(index, index + raw.length), index, ...forced };
	}
	return null;
}

const hasExplicitStartWorkPrefix = (prompt: string, tokenIndex: number, allowDollar: boolean): boolean =>
	(allowDollar ? /^\s*\$?$/u : /^\s*$/u).test(prompt.slice(0, tokenIndex));

function hasValidStartWorkGrammar(prompt: string): boolean {
	return startWorkSelector(prompt) !== null;
}

/** The plan a typed start-work names, "" where it names none, or null where the line is no start-work. */
export function startWorkSelector(prompt: string): string | null {
	if (/[^\S ]/u.test(prompt) || prompt.includes("  ")) return null;
	const route = prompt.match(/^(?:start-work|\$start-work|lit start work|\$litcodex:start-work)(?: (.+))?$/u);
	if (route === null) return null;
	let rest = route[1] ?? "";
	const worktreeMarkers = [...rest.matchAll(/(?:^| )--worktree /g)];
	if (worktreeMarkers.length > 1) return null;
	if (worktreeMarkers.length === 1) {
		const marker = worktreeMarkers[0];
		if (marker === undefined || marker.index === undefined) return null;
		const worktree = rest.slice(marker.index + marker[0].length);
		if (worktree.length === 0 || !isAbsolute(worktree) || / --\S/.test(worktree)) {
			return null;
		}
		rest = rest.slice(0, marker.index);
	}
	const flags =
		rest.match(/^--resume ([^ ]+) --grant ([^ ]+)$/u) ?? rest.match(/^(.*?) --resume ([^ ]+) --grant ([^ ]+)$/u);
	const selector = flags?.[1] === undefined ? rest : flags.length === 3 ? "" : flags[1];
	const resume = flags === null ? undefined : flags.length === 3 ? flags[1] : flags[2];
	const grant = flags === null ? undefined : flags.length === 3 ? flags[2] : flags[3];
	return !selector.includes("--") && (resume === undefined) === (grant === undefined) ? selector : null;
}

function explicitStartWorkPrefix(prompt: string): string | null {
	for (const prefix of ["$litcodex:start-work", "lit start work", "$start-work", "start-work"] as const) {
		if (prompt === prefix || prompt.startsWith(`${prefix} `)) return prefix;
	}
	return null;
}

function naturalPhraseAfterLit(
	prompt: string,
	searchable: string,
	index: number,
	rawLength: number,
): LitTriggerMatch | null {
	const start = index + rawLength;
	const rest = searchable.slice(start);
	// Korean route words take a particle ("하이재킹을"), so they use a boundary that only blocks Latin word characters.
	const hangul = /^(\s+)(하이재킹|하이잭|계획\s+리뷰)(?![A-Za-z0-9_-])/u.exec(rest);
	if (hangul?.[1] !== undefined && hangul[2] !== undefined) {
		const raw = prompt.slice(index, start + hangul[1].length + hangul[2].length);
		return hangul[2].startsWith("계획") ? { ...REVIEW_PLAN, raw, index } : { token: "lit-hijack", raw, index };
	}
	const forced = /^(\s+)(review\s+plan|plan\s+review)(?![\p{L}\p{N}_-])/iu.exec(rest);
	if (forced?.[1] !== undefined && forced[2] !== undefined) {
		return { ...REVIEW_PLAN, raw: prompt.slice(index, start + forced[1].length + forced[2].length), index };
	}
	const m =
		/^(\s+)((?:start\s+work|deep\s+interview|lit-brainstorm|lit-schematic|lit-hijack|lit-adhd|lit-rewind|lit-crucible|crucible|lit-init|hyperplan|init-deep|comprehend|brainstorming|brainstorm|ideation|ideate|ideas?|schematic|hijacking|hijack|adhd|rewind|plan|review|research|goal)(?![\p{L}\p{N}_-])|recap(?:(?![\p{L}\p{N}_-])|(?=해|을|를|좀|보여)))/iu.exec(
			rest,
		);
	if (m === null || m[1] === undefined || m[2] === undefined) {
		return null;
	}
	// `lit review.md`, `lit plan/` and the like name a file or folder, not a route. The one exception is a slash token
	// right after `lit` that begins with the route word (`lit review/fix this`): see `isSlashRoute`.
	const wordEnd = start + m[1].length + m[2].length;
	if (searchable[wordEnd] === "/" ? !isSlashRoute(searchable, wordEnd) : isJoinedName(searchable, wordEnd, wordEnd)) {
		return null;
	}
	// `crucible` is also a file or folder name (`crucible.test.ts`, `crucible/`); those stay plain `lit`.
	if (/^crucible$/iu.test(m[2]) && /^(?:\.[\p{L}\p{N}]|\/)/u.test(rest.slice(m[1].length + m[2].length))) {
		return null;
	}
	const normalized = m[2].toLowerCase().replace(/\s+/g, " ");
	const tokenByPhrase: Record<string, LitTriggerToken> = {
		"start work": "start-work",
		"deep interview": "deep-interview",
		"lit-brainstorm": "lit-brainstorm",
		"lit-schematic": "lit-schematic",
		schematic: "lit-schematic",
		"lit-hijack": "lit-hijack",
		hijacking: "lit-hijack",
		hijack: "lit-hijack",
		"lit-adhd": "lit-adhd",
		"lit-rewind": "lit-adhd",
		adhd: "lit-adhd",
		rewind: "lit-adhd",
		"lit-crucible": "lit-crucible",
		crucible: "lit-crucible",
		hyperplan: "lit-crucible",
		"lit-init": "lit-init",
		"init-deep": "lit-init",
		comprehend: "lit-comprehend",
		brainstorming: "lit-brainstorm",
		brainstorm: "lit-brainstorm",
		ideation: "lit-brainstorm",
		ideate: "lit-brainstorm",
		idea: "lit-brainstorm",
		ideas: "lit-brainstorm",
		plan: "lit-plan",
		review: "review-work",
		research: "litresearch",
		goal: "litgoal",
		recap: "lit-adhd",
	};
	const token = tokenByPhrase[normalized];
	if (token === undefined) {
		return null;
	}
	const rawLengthWithPhrase = rawLength + m[1].length + m[2].length;
	return { token, raw: prompt.slice(index, index + rawLengthWithPhrase), index };
}

/**
 * The token directly after `lit` starts with the route word and goes on after a `/` (`review/fix`, `plan/design`): the
 * route of that first word stands, unless the token is a path (an extension, `://`, a backslash or an empty part).
 */
function isSlashRoute(text: string, slash: number): boolean {
	let from = slash;
	while (from > 0 && !/\s/u.test(text[from - 1] ?? " ")) from -= 1;
	let to = slash;
	while (to < text.length && !/\s/u.test(text[to] ?? " ")) to += 1;
	const token = text.slice(from, to);
	if (token.includes("://") || token.includes("\\")) return false;
	const parts = token.split("/");
	return parts.every((part) => part !== "" && !/\.[A-Za-z0-9_-]/u.test(part));
}

const WORD_CHAR = /[\p{L}\p{N}_]/u;
const ROUTE_WORDS = new Set([
	"lit",
	"plan",
	"review",
	"research",
	"goal",
	"recap",
	"adhd",
	"rewind",
	"crucible",
	"hijack",
	"schematic",
	"brainstorm",
	"comprehend",
	"idea",
	"ideas",
]);

/** `plan/review`, `리뷰/수정`: running-text alternatives, not a path. No extension, and every part is a route word or Hangul. */
function isAlternatives(run: string): boolean {
	const parts = run.split("/");
	return (
		parts.length > 1 &&
		parts.every((part) => /^\p{Script=Hangul}+$/u.test(part) || ROUTE_WORDS.has(part.toLowerCase()))
	);
}

/** What a dot, hyphen or underscore must be followed by to join a name: an ASCII letter, digit, `_` or `-`. */
const JOINS = /[A-Za-z0-9_-]/u;

/** The whitespace-delimited token around `[start, end)`. */
function tokenAround(text: string, start: number, end: number): string {
	let from = start;
	while (from > 0 && !/\s/u.test(text[from - 1] ?? " ")) from -= 1;
	let to = end;
	while (to < text.length && !/\s/u.test(text[to] ?? " ")) to += 1;
	return text.slice(from, to);
}

/**
 * True when the route word at `[start, end)` is part of a name rather than a word of its own. Joined on the left by a
 * dot, backslash or `@` to a word (`foo.recap`), or by a hyphen: a hyphen alone makes an ordinary compound
 * (`post-merge-review-work`) that keeps its route, except for `recap`, and a token that also has an extension, a
 * slash or an underscore is a name. On the right: a path separator, or a dot that goes on with an ASCII letter, digit,
 * `_` or `-` (`recap/notes`, `recap.md`; `review.고쳐줘` and a sentence-final `recap.` stay words). Slash-joined
 * alternatives (`plan/review this`, see `isAlternatives`) stay words. For the phrase check `start === end` and only
 * the right side is read.
 */
function isJoinedName(text: string, start: number, end: number): boolean {
	const before = text[start - 1];
	if (start < end && before !== undefined && WORD_CHAR.test(text[start - 2] ?? "")) {
		if ((before === "." && JOINS.test(text[start] ?? "")) || before === "\\" || before === "@") return true;
		if (before === "-") {
			if (/^(?:recap|리캡)$/iu.test(text.slice(start, end))) return true;
			if (/[_\\@]|\/|\.[A-Za-z0-9_-]/u.test(tokenAround(text, start, end))) return true;
		}
	}
	const after = text[end];
	if (after === "/") return !isAlternatives(tokenAround(text, start, end));
	return after === "\\" || (after === "." && JOINS.test(text[end + 1] ?? ""));
}

function isSlashCommandOrPathToken(prompt: string, tokenIndex: number, token: LitTriggerToken): boolean {
	const prev = prompt[tokenIndex - 1];
	if (prev !== "/") {
		return false;
	}
	const slashRouteRest = prompt.slice(tokenIndex + token.length);
	return !(token === "litresearch" && tokenIndex === 1 && /^(?:\s|$)/u.test(slashRouteRest));
}

function maskRange(chars: string[], start: number, end: number): void {
	for (let i = start; i < end; i += 1) {
		if (chars[i] !== "\n" && chars[i] !== "\r") {
			chars[i] = " ";
		}
	}
}

function maskInlineCode(chars: string[], input: string, start: number, end: number): void {
	let i = start;
	while (i < end) {
		if (input[i] !== "`") {
			i += 1;
			continue;
		}
		let ticks = 1;
		while (i + ticks < end && input[i + ticks] === "`") {
			ticks += 1;
		}
		let close = -1;
		for (let j = i + ticks; j < end; j += 1) {
			let run = 0;
			while (run < ticks && input[j + run] === "`") {
				run += 1;
			}
			if (run === ticks) {
				close = j + ticks;
				break;
			}
		}
		if (close === -1) {
			maskRange(chars, i, end);
			return;
		}
		maskRange(chars, i, close);
		i = close;
	}
}

const blankSpan = (span: string): string => span.replace(/[^\r\n]/gu, " ");

/**
 * The product named in prose, not the route word: a quoted `"lit"` (`"lit" vs. vanilla`) and `lit` before a Korean
 * "with it applied / switched on" modifier (`lit 바른게 좋네`, the one with lit on). Only that narrow verb list counts,
 * so `lit 수정한거 다시 확인해줘` still routes. A prompt that is nothing but the quoted word (`"lit"`) still routes.
 */
const QUOTED_LIT = /["'“‘「『【《〈«‹]lit(?:work)?["'”’」』】》〉»›]/giu;
const MODIFIER_LIT =
	/(?<![\p{L}\p{N}_])lit(?=\s*(?:바른|발라진|켠|켜진|깐|깔린|입힌|적용한|적용된|설치한|설치된|넣은)\s?(?:게|거|것|건|쪽|버전)(?=$|[\s.,!?~ㅋㅎ가이는은를을도]))/giu;

export const maskProductMentions = (input: string): string => {
	const prose = /[\p{L}\p{N}]/u.test(input.replace(QUOTED_LIT, " "));
	return (prose ? input.replace(QUOTED_LIT, blankSpan) : input).replace(MODIFIER_LIT, blankSpan);
};

/**
 * A line that reports a `lit` prompt instead of typing one: a list item that starts with a lit word, or a line that
 * starts with one and carries a result arrow (`lit plan a trip -> [Image]`, as in a pasted list of test results).
 */
const LIT_ROUTE_WORD = String.raw`lit(?:work|goal|research|-[a-z][a-z-]*)?(?![\p{L}\p{N}_])`;
const REPORTED_LIT_LINE = new RegExp(
	String.raw`^[ \t]*(?:(?:[-*+]|\d{1,3}[.)])[ \t]+${LIT_ROUTE_WORD}|${LIT_ROUTE_WORD}[ \t].*?(?:->|→|=>|⇒))`,
	"iu",
);

/** Reported lines blanked at the same length. The first line with words is the user's own request and stays. */
function maskReportedLitLines(input: string): string {
	let seenFirst = false;
	return input.replace(/^.*$/gmu, (line) => {
		if (line.trim() === "") return line;
		if (!seenFirst) {
			seenFirst = true;
			return line;
		}
		return REPORTED_LIT_LINE.test(line) ? blankSpan(line) : line;
	});
}

/**
 * The prompt with every part the user did not write blanked at the same length, so a route word or a skill hatch in it
 * starts nothing: Markdown code, closed host or relay blocks (`<subagent_notification>…</subagent_notification>`,
 * `<teammate-message id="…">…</teammate-message>`), quoted lines (`> …`, how a pasted lane report or a teammate's
 * message is set off) and reported lines (a later list item or result line that starts with a lit word). A bare tag
 * named in prose and an unclosed block stay visible.
 */
export function maskRelayedText(input: string): string {
	return maskReportedLitLines(maskMarkdownCode(input))
		.replace(/<([a-z][a-z0-9_-]*)(?:\s[^<>]*)?>[\s\S]*?<\/\1\s*>/giu, blankSpan)
		.replace(/^[ \t]{0,3}>.*$/gmu, blankSpan);
}

export function maskMarkdownCode(input: string, inline = true): string {
	const chars = input.split("");
	let offset = 0;
	let fenceChar: "`" | "~" | null = null;
	let fenceLen = 0;
	for (const line of input.match(/.*(?:\r\n|\n|\r|$)/g) ?? []) {
		if (line === "" && offset >= input.length) {
			break;
		}
		const lineStart = offset;
		const lineEnd = offset + line.length;
		const withoutNewline = line.replace(/[\r\n]+$/, "");
		const fence = withoutNewline.match(/^ {0,3}(`{3,}|~{3,})/);
		if (fenceChar !== null) {
			maskRange(chars, lineStart, lineEnd);
			if (fence?.[1]?.startsWith(fenceChar) === true && fence[1].length >= fenceLen) {
				fenceChar = null;
				fenceLen = 0;
			}
		} else if (fence?.[1] !== undefined) {
			fenceChar = fence[1][0] as "`" | "~";
			fenceLen = fence[1].length;
			maskRange(chars, lineStart, lineEnd);
		} else {
			if (inline) maskInlineCode(chars, input, lineStart, lineEnd);
		}
		offset = lineEnd;
	}
	return chars.join("");
}
