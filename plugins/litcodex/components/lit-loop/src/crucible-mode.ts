// src/crucible-mode.ts — decides what a lit-crucible prompt is for, from the files the project already holds.
//
// Five outcomes: the planning packet (null here), a premortem of a plan nobody has started, a mid-run check of work
// that has begun, a question when several plans are open and the prompt does not say which one it means, or a report
// that the plan the prompt named cannot be read. The project is the repository the session is in: the search for
// `.litcodex/plans` stops at the first folder that holds `.git`.
// Candidates are tried in a fixed order: a plan path typed in the prompt, the run this session owns, the plan this
// session put a `yes` question about, and last the single plan that still has an open row. That last lookup is the one
// start-work lists from, so a short hand-written checklist is a plan too. Nothing is written, and any read that
// fails leaves the packet in charge.

import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { consentRoot, liveConsent } from "./goal-pipeline.js";
import { normalizeSessionId } from "./state-paths.js";
import { maskMarkdownCode } from "./trigger.js";
import { countPlanRows, sessionWork } from "./workflow-map.js";

export type CrucibleJudgement =
	| {
			readonly mode: "premortem" | "mid-run";
			/** The plan, relative to the project folder. */
			readonly plan: string;
			readonly ticked: number;
			readonly open: number;
			/** True when it is the plan of the start-work run this session owns. */
			readonly running: boolean;
	  }
	| { readonly mode: "ask"; readonly plans: readonly string[]; readonly more: number }
	/** The prompt named a plan path that is not a readable plan inside the project. */
	| { readonly mode: "missing"; readonly plan: string };

const PLANS_DIR = join(".litcodex", "plans");
const MAX_PLAN_BYTES = 1024 * 1024;
const MAX_PLANS = 256;
const MAX_LEVELS = 32;
const SHOWN_PLANS = 3;
// A path ending in `plans/<name>.md`, however the user wrapped it (quotes, backticks, brackets, `**`, `@`) and with a
// Korean particle right after it. It may be relative, `../`-relative or absolute; `namedPlan` decides where it points.
// On Windows the path may start with a drive letter and use backslashes, alone or mixed with `/` (`C:\Users\me\app/.litcodex/plans/a.md`).
const PLAN_FILE =
	/(?<![\w./~\\-])@?((?:[A-Za-z]:[\\/])?(?:[\w.~-]*[\\/])*plans[\\/][A-Za-z0-9][\w.-]*\.md)(?![\w-]|\.\w)/u;

// Words that only name the route. Once they are gone, what is left says whether the user brought a brief.
const ROUTE_NAMES = [
	String.raw`\$?\/?(?:litcodex:)?lit-crucible\b`,
	String.raw`\bhyperplan\b`,
	String.raw`\blit(?:work)?\b`,
	String.raw`\bcrucible\b`,
	String.raw`\b(?:pressure|stress)[\s-]?test\b`,
	String.raw`\bred[\s-]?team\b`,
	"압박\\s?테스트",
	"허점",
];
const ROUTE_WORDS = new RegExp(ROUTE_NAMES.join("|"), "giu");

// What the user may still say and mean "look at the plan": a pointer at the plan or the run, a filler word, or a
// question or check word. Every word left after the route words must be one of these, so `premortem for a new
// export` or `a daily check-in feature` is a brief of its own. A Korean word is a listed noun with its particle or a listed verb ending,
// so `상태관리` and `문제은행` stay a brief.
const POINTING_WORDS = new Set(
	`a an any is are was were be been how what does do did going go good ok okay fine ready sound safe still right
	review look looks judge inspect verify risk risks risky problem problems issue issues hole holes weakness weaknesses
	with in to of about and or me can could you its it it's continue on track status progress there wrong will might
	fail before start starting should would we i so far if yet check checking running active approved current our my
	that this the please for on again now plan plans run work premortem pre-mortem mid-run midrun`.split(/\s+/u),
);
const KOREAN_NOUNS =
	"진행|작업|플랜|계획|상황|상태|현재|지금|이번|우리|이대로|검토|리뷰|점검|확인|위험|리스크|문제|문제점|허점|계속|시작|실행|한번|다시|사전|부검|중간|프리|모템|이|내|그|저";
const KOREAN_PARTICLES = "을|를|은|는|이|가|에|의|도|만|중|서|에서";
const KOREAN_VERBS = [
	"(?:진행|작업|검토|리뷰|점검|확인|계속|시작|실행)?(?:해|해도|해줘|해주세요|해봐|할까|하자|하면|부탁해)",
	"괜찮(?:아|은지|은가|을까|나)",
	"(?:문제|위험)?(?:있|없)(?:어|는지|나|을까)",
	"맞(?:아|는지|나|을까)",
	"어때|어떤지|어떤가|어떻게|잘|좀|돼|되고|될까|되나",
	"(?:봐|알려|찾아)(?:줘|주세요)?",
].join("|");
const KOREAN = new RegExp(`^(?:(?:${KOREAN_NOUNS})(?:${KOREAN_PARTICLES})?|(?:${KOREAN_VERBS})요?)$`, "u");
const LONGEST_POINTING = 80;

/** True for a prompt that adds nothing to the route words except a pointer at the plan or the run. */
export function pointsAtPlan(prompt: string): boolean {
	const remainder = prompt
		.replace(ROUTE_WORDS, " ")
		.replace(/[\s.!?…,:]+/gu, " ")
		.trim();
	if (remainder === "") return true;
	if (remainder.length > LONGEST_POINTING) return false;
	return remainder.split(" ").every((word) => POINTING_WORDS.has(word.toLowerCase()) || KOREAN.test(word));
}

/**
 * The closest folder, starting at `cwd`, that holds `.litcodex/plans`; `cwd` when none does. The search ends at the
 * first folder with a `.git` (a folder, or a file in a linked worktree), after that folder itself was looked at, so a
 * plan above the repository is never taken for this project's.
 */
function projectRoot(cwd: string): string {
	let dir = cwd;
	for (let step = 0; step < MAX_LEVELS; step += 1) {
		try {
			if (lstatSync(join(dir, PLANS_DIR)).isDirectory()) return dir;
		} catch {
			// Nothing here, so try the parent.
		}
		if (existsSync(join(dir, ".git"))) break;
		const parent = dirname(dir);
		if (parent === dir) break;
		dir = parent;
	}
	return cwd;
}

interface Found {
	readonly plan: string;
	readonly mtimeMs: number;
	readonly ticked: number;
	readonly open: number;
}

/** True when `path` lies outside `root` once both are written as plain relative or real paths. */
function leaves(root: string, path: string): boolean {
	const rel = relative(root, path);
	return rel === "" || rel.startsWith("..") || isAbsolute(rel);
}

/** One plan file under `root`, counted the way start-work counts rows; null for a link, an oversized file or no rows. */
function readPlan(root: string, name: string, from = root): Found | null {
	const file = resolve(from, name);
	if (leaves(root, file)) return null;
	try {
		const stat = lstatSync(file);
		if (!stat.isFile() || stat.size > MAX_PLAN_BYTES || leaves(realpathSync(root), realpathSync(file))) return null;
		const { done, total } = countPlanRows(readFileSync(file, "utf8"));
		if (total === 0) return null;
		return {
			plan: relative(root, file).replaceAll("\\", "/"),
			mtimeMs: stat.mtimeMs,
			ticked: done,
			open: total - done,
		};
	} catch {
		return null;
	}
}

const classify = (found: Found, running = false): CrucibleJudgement => ({
	mode: running || found.ticked > 0 ? "mid-run" : "premortem",
	plan: found.plan,
	ticked: found.ticked,
	open: found.open,
	running,
});

/** Every plan in `.litcodex/plans/` with an unticked row, newest first. */
function plansWithOpenRows(root: string): Found[] {
	let files: string[];
	try {
		files = readdirSync(join(root, PLANS_DIR))
			.filter((file) => file.endsWith(".md"))
			.slice(0, MAX_PLANS);
	} catch {
		return [];
	}
	return files
		.map((file) => readPlan(root, join(PLANS_DIR, file)))
		.filter((found): found is Found => found !== null && found.open > 0)
		.sort((a, b) => b.mtimeMs - a.mtimeMs || a.plan.localeCompare(b.plan));
}

/**
 * A path from the prompt, resolved from the folder the session is in and then from the project root, and only a plan
 * inside the project counts (`readPlan` checks). A path typed exactly as `plans/<name>.md` also names that file of
 * `.litcodex/plans/`; no other spelling gets that shortcut.
 */
function namedPlan(root: string, cwd: string, written: string): Found | null {
	const found = isAbsolute(written)
		? readPlan(root, written)
		: (readPlan(root, written, cwd) ?? readPlan(root, written, root));
	if (found !== null || !/^plans\/[^/]+\.md$/u.test(written)) return found;
	return readPlan(root, join(PLANS_DIR, basename(written)));
}

/** The prompt with the path it names, the marks around it and the Korean particle behind it read as the word `plan`. */
function pathAsWord(prompt: string, path: string): string {
	const at = prompt.indexOf(path);
	const after = prompt
		.slice(at + path.length)
		.replace(/^[`*\])"'>]*(?:에|이|가|는|은|를|을|서|도)?(?=[\s`*\])"'>.,]|$)/u, "");
	return `${prompt.slice(0, at)} plan ${after}`
		.replace(/[`*[\]()"'<>@]+/gu, " ")
		.replace(/(?:\bplan|계획|플랜)\s+plan\b/iu, "plan");
}

/**
 * What a lit-crucible prompt is for, or null when the planning packet should run. `now` is the clock the plan
 * question's two-hour life is measured against.
 */
export function crucibleJudgement(input: {
	readonly prompt: string;
	readonly cwd: string;
	readonly sessionId: string | null;
	readonly now: number;
}): CrucibleJudgement | null {
	try {
		const prompt = maskMarkdownCode(input.prompt);
		// A path in inline code still counts as written; only a fenced block is left out.
		const typed = maskMarkdownCode(input.prompt, false);
		const root = projectRoot(input.cwd);
		const id = normalizeSessionId(input.sessionId);
		const runFile = id === null ? null : sessionWork(root, id).run;
		const written = PLAN_FILE.exec(typed)?.[1];
		if (written !== undefined) {
			const found = namedPlan(root, input.cwd, written);
			if (found === null) {
				// A brief of its own may name the file its plan should go to; that is still the packet.
				return pointsAtPlan(pathAsWord(typed, written)) ? { mode: "missing", plan: written } : null;
			}
			return classify(found, runFile !== null && found.plan === join(PLANS_DIR, runFile).replaceAll("\\", "/"));
		}
		if (!pointsAtPlan(prompt)) return null;
		const owned = runFile === null ? null : readPlan(root, join(PLANS_DIR, runFile));
		if (owned !== null) return classify(owned, true);
		if (id !== null) {
			const home = consentRoot(input.cwd, id);
			const question = liveConsent(home, input.now);
			const awaiting = question?.sessionId === id && question.plan !== null ? readPlan(home, question.plan) : null;
			if (awaiting !== null && awaiting.open > 0) return classify(awaiting);
		}
		const candidates = plansWithOpenRows(root);
		const [only] = candidates;
		if (only === undefined) return null;
		if (candidates.length === 1) return classify(only);
		return {
			mode: "ask",
			plans: candidates.slice(0, SHOWN_PLANS).map(({ plan }) => plan),
			more: Math.max(0, candidates.length - SHOWN_PLANS),
		};
	} catch {
		return null;
	}
}

/** The line added to the route context; the plan it names is the one to judge. */
export function crucibleModeLine(judgement: CrucibleJudgement): string {
	if (judgement.mode === "missing") {
		return `Crucible mode: plan not found: ${judgement.plan}. Tell the user that plan was not found (or is outside this project) and stop; judge no other plan and write no new one.`;
	}
	if (judgement.mode === "ask") {
		const rest = judgement.more > 0 ? ` and ${judgement.more} others` : "";
		return `Crucible mode: not yet chosen. These plans have open rows: ${judgement.plans.join(", ")}${rest}. Put one question to the user, which of them, and stop there.`;
	}
	const name = { "mid-run": "mid-run check", premortem: "plan premortem" }[judgement.mode];
	const owner = judgement.running ? "; this session's own run" : "";
	return `Crucible mode: ${name} of ${judgement.plan} (ticked ${judgement.ticked}, open ${judgement.open}${owner}).`;
}
