// src/route-ladder.ts — the orchestration ladder of a bare-`lit` work prompt.
//
// Helpers pay off in a few shapes only: reading across many files (one read-only explorer keeps the main context
// small), separate units of work (one helper per unit, a worktree for each writer), many similar items (a batch of
// helpers, asked first because it costs several times the tokens) and risky changes (one fresh-context reviewer
// before the end). Everything else stays single: coupled edits and small tasks lose time and tokens when split.
// The rung is read from the prompt words alone; each rule is held to recall >= 0.85 and near-miss false positives
// <= 0.10 on fixtures/route-ladder (the dev half and the sealed held-out half).

export const RUNGS = Object.freeze(["single", "explore", "parallel", "fan-out", "review"] as const);
export type Rung = (typeof RUNGS)[number];

const KNOWLEDGE_ASK =
	/^\s*lit\s+(?:what\s+(?:is|are|does)|explain|describe|why\b)|\bwhat\s+is\s+an?\b|설명해|뭐야|뭔지/iu;
// Strong risk (a security hole, a migration, data loss) gets a reviewer whatever else the prompt touches; a weak risk
// word (auth, password, token checks, login, release, deploy) only when the change is not a surface one.
const STRONG_RISK =
	/\bmigrat\w*|\bsecurity\b|\bsecure\b|\binsecure\b|\bbypass\w*|\bvulnerab\w*|\binjection\b|\bcredential|\bencrypt\w*|\bwithout\s+losing\b|\bkeep\s+all\s+rows\b|\bdata\s+loss\b|마이그레이션|보안|우회|취약|암호화|데이터\s?손실/iu;
const WEAK_RISK =
	/\bauth(?:n|z|entication|enticat\w*|ori[sz]ation|ori[sz]e[sd]?)?\b|\bpassword|\bexpir\w*\s+tokens?\b|\btoken\s+(?:check|comparison|expiry)|\breleases?\b(?!\s+(?:the|a|an|its|their|our|my|this|that|it|them)\b)|\bdeploy\w*|\blogin\b|\bsession\s+handling\b|인증|결제|배포/iu;
// A year or an HTTP status before pages or errors is not a count of items.
const COUNT = String.raw`(?!(?:19|20)\d\d\b)(?![45]\d\d\s+(?:pages?|errors?|responses?|status\w*|handlers?)\b)[1-9]\d{1,3}`;
const MANY_ITEMS = new RegExp(
	String.raw`\b(?:all\s+)?(?:${COUNT}|dozens\s+of|hundreds\s+of)\s+(?:\w+\s+){0,2}(?:files|pages|records|items|endpoints|tests|fixtures|modules|components)\b|\bdozens\s+of\b|\bhundreds\s+of\b|수십\s?개|수백\s?개`,
	"iu",
);
const UNITS = `(?:packages?|services?|modules?|apps?|repos(?:itories)?|crates?|components|workspaces?)`;
// "when every app starts" or "where all imported modules reload" describes a bug, not units of work.
const NOT_CONDITION = String.raw`(?<!\b(?:when|whenever|where|if|while|after|before|once)\s+(?:\w+\s+){0,2})`;
const SEPARATE_UNITS = new RegExp(
	String.raw`${NOT_CONDITION}\b(?:each|every|all)\s+(?:of\s+the\s+)?(?:\w+\s+){0,2}${UNITS}\b|\bin\s+parallel\b|\b(?:one|a)\s+(?:package|service|module)\s+at\s+a\s+time\b|\b[\w-]+,\s*[\w-]+,?\s+(?:and|&)\s+[\w-]+\s+${UNITS}\b|(?:각|모든)\s?(?:패키지|서비스|모듈)|병렬`,
	"iu",
);
const ACROSS_REPO =
	/\bfind\s+(?:all|every)\b|\blist\s+every\b|\bmap\s+(?:out\s+)?(?:how|which|where)\b|\btrace\s+how\b[^.?!]*\b(?:across|through)\b|\baudit\s+(?:the\s+)?(?:whole\s+)?(?:repo|repository|codebase|project)\b|\bacross\s+the\s+(?:repo|repository|codebase)\b|\bwhole\s+(?:repo|repository|codebase)\b|(?:코드베이스|저장소|레포)\s?전체/iu;
// A risky word on a surface or text change (a release note, a login button, a typo on the password page) is not a
// risky change, so it gets no reviewer.
const SURFACE_CHANGE =
	/\b(?:notes?|docs?|documentation|readme|changelog|typos?|comments?|colou?rs?|buttons?|styles?|css|labels?|wording|icons?|rename)\b|오타|문서|주석|(?<![가-힣])색(?!인)|버튼|문구/iu;
const CHANGE_VERB =
	/\b(?:fix|harden|migrate|encrypt|change|update|upgrade|split|rename|add|remove|delete|replace|rewrite|refactor|convert|implement)\b|고쳐|바꿔|수정|추가|삭제/iu;

/** The rung for one prompt, "single" unless a ladder signal fires. Precedence: review, fan-out, parallel, explore. */
export function routeRung(prompt: string): Rung {
	if (typeof prompt !== "string") return "single";
	const text = prompt.replace(/`[^`]*`/gu, " ");
	if (KNOWLEDGE_ASK.test(text)) return "single";
	// Reading across the repo with no change asked ("trace how the auth token travels") is exploring, even when the
	// subject is a risky one.
	if (ACROSS_REPO.test(text) && !CHANGE_VERB.test(text)) return "explore";
	if (STRONG_RISK.test(text) || (WEAK_RISK.test(text) && !SURFACE_CHANGE.test(text))) return "review";
	if (MANY_ITEMS.test(text)) return "fan-out";
	if (SEPARATE_UNITS.test(text)) return "parallel";
	if (ACROSS_REPO.test(text)) return "explore";
	return "single";
}

const REQUEST = "Typing `lit` is the user's request for this routing, subagents included.";
const LINES: Readonly<Record<Exclude<Rung, "single">, string>> = Object.freeze({
	explore: `Route: explore. The task reads across many files. One read-only explorer (\`spawn_agent\`, agent_type \`litcodex-explorer\` when offered) does the reading and returns a short list with file:line; the edits and the answer stay with you. ${REQUEST}`,
	parallel: `Route: parallel. The task names separate units. Shared pieces (a common module the units need) come first, done by you; then each independent unit goes to its own helper (\`spawn_agent\`, one per unit, each with a self-contained brief, a \`git worktree add\` checkout when units write files); then you merge and run every unit's tests yourself. Units that edit the same files stay with you. ${REQUEST}`,
	"fan-out": `Route: fan-out. Many similar items. Ask the user once, in one line: \`Route: fan-out, ~<n> helpers, about <k>x the tokens of doing it alone. yes?\`, and start the \`spawn_agent\` batches only on yes; until then, and on no, work through the items yourself. ${REQUEST}`,
	review: `Route: review. The change is risky (data, security, auth or release). Before finishing, one fresh-context reviewer (\`spawn_agent\`, agent_type \`litcodex-litwork-reviewer\` when offered) gets the task, the diff and the check commands, and reports only concrete failures with the input that shows them. Its brief sets a limit: about five minutes, the likeliest failures first, no exhaustive sweeps, then report what it has. Fix what it confirms, rerun the checks, then finish. ${REQUEST}`,
});

/** The Route line for a rung, or null for single. */
export function routeLadderLine(rung: Rung): string | null {
	return rung === "single" ? null : LINES[rung];
}

/** The ladder applies to the work route only: review, research, plan and deliverable routes have their own shape. */
export const LADDER_ROUTES: ReadonlySet<string> = new Set(["lit-loop"]);
