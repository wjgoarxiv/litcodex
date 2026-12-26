// src/now-question.ts — is the whole prompt a question about where this session stands or what the user does now?
//
// "현재 상황은?", "내가 뭐하면 돼?", "What's next?". The prompt is cut into sentences, and every sentence has to be
// covered from its first letter to its last by the wordings below, with at least one question among them. A single word
// left over ("현재 상황 표를 README에 넣어줘") makes it a task, and the hook stays silent. The prompt is read raw on
// purpose: a quote mark, a backtick or a host tag is a leftover too, so quoted and host-written text never fires. The
// typed status words (`lit now`, `lit adhd`, `lit 어디까지`, ...) are read here as well, by one matcher for all of them.

const MAX_LENGTH = 160;

/** `ask`: a question by itself. `maybe`: also a statement ("기다려"), so it needs `?` or a "tell me". `form`: how to answer. */
type Kind = "ask" | "maybe" | "form";

const NOW = "(?:지금|현재|이제)(?:은|는)?";
const LEAD = `(?:(?:${NOW}|(?:그\\s*)?다음(?:에는|은|에|엔)?|내가|나는|난|제가|저는|전|그러면|그럼)\\s*)*`;
// The first alternative that fits is taken, so a longer ending stands before a shorter one.
const TO_DO = "(?:하면\\s*(?:돼|되|될|됩|됨)|해야\\s*(?:돼|되|될|됩|됨|해|하|할|함|합))";
const ASKING = "(?:는\\s*(?:거야|거니|건가요?|지)|는가|려나|니까|까요?|나요?|요|니|냐|닝|지|죠)?";
const IS_WHAT = "(?:\\s*(?:뭐야|뭐지|뭐니|뭐예요|뭔가요|무엇인가요|있나요?|있어|있지|없나요?|없어|없지))?";
const STATE = "(?:(?:진행\\s*중인\\s*)?(?:(?:진행|작업|진척)\\s*)?(?:상황|현황|상태)|진행\\s*(?:률|율|도)|진척도)";
const TELL =
	"(?:좀\\s*)?(?:알려|보여|말해|설명해|요약해|정리해)\\s*(?:주세요|줄래요?|줘요?|봐)|(?:inform|tell|show)\\s+me";

const WORDINGS: readonly (readonly [Kind, string])[] = [
	// Where it stands.
	["ask", `(?:${NOW}\\s*|현\\s*)?(?:전체(?:적인)?\\s*)?${STATE}(?:은|는|이|을|를)?(?:\\s*(?:어때|어떤가요?|뭐야))?`],
	["ask", `(?:${NOW}\\s*)?(?:어떤|무슨)\\s*(?:상황|상태)(?:이야|이지|이에요|인가요?|이니)?`],
	[
		"ask",
		"(?:(?:how|what)(?:'s|\\s+is)\\s+|(?:show|give|tell|check)\\s+(?:me\\s+)?)?(?:the\\s+|our\\s+)?(?:(?:current|overall|latest)\\s+)?(?:progress\\s+status|status|progress)(?:\\s+(?:update|so\\s+far|now))?",
	],
	["ask", "how(?:'s|\\s+is)\\s+it\\s+(?:going|looking|now)(?:\\s+now)?"],
	["ask", "where\\s+(?:are\\s+we|do\\s+we\\s+stand)(?:\\s+now)?"],
	["maybe", "지금은|현재는"],
	["maybe", `(?:${NOW}\\s*)?어디까지\\s*(?:진행\\s*)?(?:됐|되었|왔)(?:습니까|어요?|나요?|니|지)`],
	["maybe", "아직(?:도)?\\s*(?:작업|진행|실행)\\s*중(?:이야|이에요|이니|인가요?)?"],
	// How long it takes.
	["ask", "eta"],
	["maybe", "(?:앞으로\\s*)?얼마나\\s*(?:더\\s*)?(?:남았|걸려|걸릴까|걸리)(?:어요?|나요?|니|지|요|죠)?"],
	["maybe", "언제\\s*(?:쯤\\s*)?(?:다\\s*)?끝(?:날까|나)(?:나요|요|니)?"],
	["maybe", "how\\s+(?:much|long)\\s+(?:more|longer|(?:more\\s+)?time\\s+(?:is\\s+)?left|is\\s+left)"],
	["maybe", "when\\s+(?:will|does)\\s+(?:it|this)\\s+(?:be\\s+(?:done|finished)|finish|end)"],
	// What the user does.
	["ask", `${LEAD}(?:무엇을|무얼|뭐를?|뭘|머)\\s*${TO_DO}${ASKING}(?:\\s*${LEAD})?`],
	["maybe", `${LEAD}(?:해야\\s*(?:할|하는|될|되는)|할)\\s*(?:것|거|게|일)(?:은|이|는)?${IS_WHAT}`],
	[
		"maybe",
		`${LEAD}(?:그냥\\s*)?(?:기다리면\\s*(?:돼|되|될|됩)${ASKING}|기다릴까요?|기다려(?:야\\s*(?:해|돼|하나|되나)요?)?)`,
	],
	["maybe", `${LEAD}남은\\s*(?:할\\s*일|작업|단계|일|것|거|건|게)(?:은|이|는)?${IS_WHAT}`],
	["ask", "what\\s+(?:should|can|must)\\s+i\\s+do(?:\\s+(?:now|next))?"],
	["ask", "what\\s+do\\s+i\\s+(?:need|have)\\s+to\\s+do(?:\\s+(?:now|next))?"],
	["ask", "what(?:'s|\\s+is)\\s+(?:next|left|remaining)(?:\\s+(?:to\\s+do|now))?"],
	["maybe", "(?:should|do)\\s+i\\s+(?:just\\s+)?(?:(?:need|have)\\s+to\\s+)?wait"],
	// How to answer: language, shape, length.
	["form", TELL],
	[
		"form",
		"(?:아주\\s*|더\\s*|좀\\s*)?(?:(?:알기|이해하기|보기)\\s*쉽게|쉽게|간단히|간단하게|간략히|간략하게|짧게|자세히|자세하게|한눈에)",
	],
	["form", "(?:한국말|한국어|한글|우리말|영어)(?:로)?"],
	["form", "(?:in\\s+)?(?:ko-kr|en-us|korean|english)(?:\\s*(?:으로|로))?"],
	["form", "eli5(?:\\s*(?:으로|로))?"],
	["form", "(?:in\\s+)?(?:an?\\s+)?ascii(?:\\s*(?:형태|형식|그림|도표|format|art|chart))?(?:\\s*(?:으로|로))?"],
	["form", "(?:표|그림|도표)로"],
	["form", "(?:with\\s+)?(?:progress|gauge)\\s*bar(?:\\s*(?:로|expression))?"],
	["form", "please|plz|briefly|simply|좀|그럼|혹시|다시"],
];

const GRAMMAR = WORDINGS.map(([kind, words]) => ({ kind, at: new RegExp(`(?:${words})`, "uy") }));
const TELLS = new RegExp(TELL, "u");
const LATIN = /[a-z0-9]/u;

/** The kinds of wording that cover the sentence, taking the longest one at each place; null when a word is left over. */
function cover(sentence: string): Kind[] | null {
	const kinds: Kind[] = [];
	let from = 0;
	while (from < sentence.length) {
		if (sentence[from] === " ") {
			from += 1;
			continue;
		}
		let end = from;
		let kind: Kind | null = null;
		for (const wording of GRAMMAR) {
			wording.at.lastIndex = from;
			const to = from + (wording.at.exec(sentence)?.[0].trimEnd().length ?? 0);
			// `eta` does not cover the start of `etage`.
			if (to <= end || (LATIN.test(sentence[to - 1] ?? "") && LATIN.test(sentence[to] ?? ""))) continue;
			end = to;
			kind = wording.kind;
		}
		if (kind === null) return null;
		kinds.push(kind);
		from = end;
	}
	return kinds;
}

interface Sentence {
	readonly words: string;
	readonly marked: boolean;
}

function sentencesOf(text: string): Sentence[] {
	const plain = text
		.toLowerCase()
		.normalize("NFC")
		.replaceAll("’", "'")
		.replace(/[ \t]+/gu, " ");
	return [...plain.matchAll(/([^?？!.,…~\r\n]+)([?？!.,…~\r\n ]*)/gu)]
		.map((match) => ({ words: (match[1] ?? "").trim(), marked: /[?？]/u.test(match[2] ?? "") }))
		.filter(({ words }) => words !== "");
}

/** True when the whole prompt, typed without `lit`, asks where things stand or what the user does now. */
export function isStatusQuestion(prompt: string): boolean {
	if (prompt.length > MAX_LENGTH) return false;
	let asks = false;
	for (const { words, marked } of sentencesOf(prompt)) {
		const kinds = cover(words);
		if (kinds === null) return false;
		if (kinds.includes("maybe") && !marked && !TELLS.test(words)) return false;
		asks ||= kinds.some((kind) => kind !== "form");
	}
	return asks;
}

/** What a typed status word asks for beyond the word itself. */
export interface StatusWord {
	/** A detail word stands in it: the board over the recent sessions, with one entry per session. */
	readonly board: boolean;
	/** The collector's own options, written out in full. */
	readonly options: readonly string[];
	/** What is left of the prompt to tell its language from; "" when nothing shows one. */
	readonly words: string;
}

/** Every status word means the same. A named skill (`$lit-adhd …`) keeps its route whatever follows it. */
const STATUS_WORD =
	/^\s*lit\s+(now|지금|현황|어디까지|(?:lit-)?(?:adhd|rewind)|lit-now)(?:은|는)?(?![a-z0-9_-])(.*)$/isu;
const NAMED_STATUS = /^\s*(?:\$litcodex:lit-adhd|\$?lit-(?:now|adhd|rewind))(?:\s+now)?(?=[?!.]*(?:\s|$))(.*)$/isu;
const OPTION =
	/(?<!\S)--(?:here|detail|en(?:glish)?|ko(?:rean)?|lang[ =](?:en|ko)|since[ =]\d{1,4}[dhm]|max[ =]\d{1,4})(?!\S)|여기만|(?<!\S)this folder only(?![\p{L}\p{N}_-])/giu;
const DETAIL =
	/자세히|자세하게|상세(?:히|하게)?|세션별(?:로)?|(?<![\p{L}\p{N}_-])(?:(?:in\s+|with\s+)?details?|per\s+session)(?![\p{L}\p{N}_-])/giu;
/** `lit 어디까지 했지?`: the end of that question, which is none without its first word. */
const SO_FAR = /^\s*(?:진행\s*)?했(?:습니까|어요?|나요?|니|지|더라)[\s?？!.]*$/u;

/**
 * The status word a prompt is made of, or null. After `lit now`, `lit adhd` and the like only a status question, words
 * about language or form, a detail word or the collector's options may follow; any other word makes it a task.
 */
export function matchStatusWord(prompt: string): StatusWord | null {
	if (prompt.length > MAX_LENGTH) return null;
	const typed = STATUS_WORD.exec(prompt);
	const tail = typed?.[2] ?? NAMED_STATUS.exec(prompt)?.[1];
	if (tail === undefined) return null;
	const options = tail.match(OPTION)?.map((option) => option.toLowerCase()) ?? [];
	const plain = tail.replace(OPTION, " ");
	const rest = plain.replace(DETAIL, " ");
	const word = typed?.[1] ?? "";
	const covered = sentencesOf(rest).every(({ words }) => cover(words) !== null);
	const soFar = word === "어디까지" && (SO_FAR.test(rest) || isStatusQuestion(`${word}${rest}`));
	if (typed !== null && !covered && !soFar) return null;
	const flag = (name: string): string[] => {
		const value = options
			.filter((option) => option.startsWith(name))
			.at(-1)
			?.slice(name.length + 1);
		return value === undefined ? [] : [name, value];
	};
	const here = options.some((option) => option === "--here" || !option.startsWith("--"));
	const language = options.filter((option) => /^--(?:en|ko|lang)/u.test(option)).join(" ");
	const korean = /\p{Script=Hangul}/u.exec(prompt)?.[0] ?? "";
	return {
		board: rest !== plain || options.includes("--detail"),
		options: [...(here ? ["--here"] : []), ...flag("--since"), ...flag("--max")],
		words: `${language}${rest}${korean}`.replace(/^[\s?？!.,]+$/u, ""),
	};
}

export const isNowRoute = (prompt: string): boolean => matchStatusWord(prompt) !== null;
