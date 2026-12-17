// src/goal-pipeline.ts — a lit-plan's `## Done when` block becomes one Codex `/goal` objective (S4).
//
// lit-plan runs `cli.js goal propose .litcodex/plans/<slug>.md` once, after it published the plan. That
// compiles the block into a condition, lints it, runs its check once to prove the condition is false now,
// writes the question into `.litcodex/goal/consent.json` and prints one line: the consent question, or
// `No goal set: <reason>`. Only the user's next prompt, exactly `yes`, arms it: the prompt hook then
// records `.litcodex/goal/owner.json` and tells the model to call Codex's `create_goal` with this
// objective alone (the existing PreToolUse guard still rejects any other key). Codex lets only the user
// run `/goal clear`, so LitCodex never clears a goal: on done the model marks the owned goal complete
// with `update_goal`, and on `lit cancel` it hands the user the `/goal clear` line, in both cases only
// when `get_goal` reports exactly the owned objective. A goal the user set by hand is never touched.
//
// A lit-loop or litwork run with no plan gets one question too (`kind: "loop"`): its condition is the project's
// test command exiting 0 with the objective done. The prompt hook records it at the run's first activation
// (`offerLoopGoal`, no test run), or `goal propose --loop --check "<cmd>" <objective>` records it after a failing
// check; only the user's exact `yes` arms it, and it starts no start-work run.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { clipped } from "./control-chars.js";
import { answerChoice, type GoalQuestion, markdownGuide } from "./goal-guide.js";
import { plainDirsOrMissing, writeFileAtomic } from "./live-step.js";
import { redactSecrets } from "./redaction.js";
import { chooseNext, openPlanNamed } from "./rewind.js";
import { isGoPrompt } from "./rewind-go.js";
import { normalizeSessionId, resolveLoopScope } from "./state-paths.js";
import { startWorkSelector } from "./trigger.js";

export const GOAL_DIR = ".litcodex/goal";
export const GOAL_MAX_CHARS = 500;
export const CONSENT_TTL_MS = 2 * 60 * 60 * 1000;
export const FALSIFY_TIMEOUT_MS = 120_000;

/** Fixed status lines, one per outcome. The CLI and the hook print these and nothing else. */
export const GOAL_STATUS = Object.freeze({
	asked: (condition: string) =>
		`Approve plan and start work? ${answerChoice("plan")}\nGoal for \`yes goal\`: /goal ${condition}`,
	askStart: `Approve plan and start work? ${answerChoice("start")}`,
	notStarted: (reason: string) => `Work not started and no goal set: ${reason}`,
	loopAsked: (condition: string) => `Set goal for this lit-loop: /goal ${condition}? ${answerChoice("loop")}`,
	skipped: (reason: string) => `No goal set: ${reason}`,
	set: (id: string) => `LitCodex goal set [lit:${id}]`,
	yours: "Your own goal is active; LitCodex left it alone.",
	notConfirmed: (condition: string) => `Goal not confirmed. Paste: /goal ${condition}`,
	met: (id: string) => `Goal met and marked complete [lit:${id}]`,
	clearByUser: (id: string) => `LitCodex goal stopped [lit:${id}]; Codex lets only you clear it: /goal clear`,
});

const JUDGMENT_WORDS: readonly RegExp[] = [
	/\bworks?\b/iu,
	/\bworking\b/iu,
	/\blooks? (?:good|fine|right|nice|great)\b/iu,
	/\bseems?\b/iu,
	/\bproperly\b/iu,
	/\bcorrectly\b/iu,
	/\bnicely\b/iu,
	/\bshould (?:work|pass)\b/iu,
	/\bas expected\b/iu,
	/\bgood enough\b/iu,
	/잘\s*(?:동작|작동|돌아|돼|된다|되면)/u,
	/괜찮/u,
	/깔끔/u,
	/제대로/u,
	/문제\s*없/u,
];
/** A success that is only an outward action proves nothing about the work and cannot be undone. */
const OUTWARD_ONLY =
	/^\s*(?:git\s+push|git\s+tag|npm\s+publish|pnpm\s+publish|yarn\s+publish|gh\s+(?:release|pr\s+merge))\b/iu;
/** Check commands the dry run may execute. Anything else is refused before it runs. */
const CHECK_ALLOWLIST: readonly RegExp[] = [
	/^npm (?:test|run [\w:.-]+)(?: --[\w-]+)*$/u,
	/^npx vitest run(?: [\w./-]+)*$/u,
	/^node --test(?: [\w./-]+)*$/u,
	/^node [\w./-]+\.m?js(?: [\w./=-]+)*$/u,
	/^(?:pnpm|yarn) (?:test|run [\w:.-]+)$/u,
	/^(?:pytest|python3? -m (?:pytest|unittest))(?: [\w./:-]+)*$/u,
	/^cargo test(?: [\w-]+)*$/u,
	/^go test(?: [\w./-]+)*$/u,
	/^make (?:test|check|verify)$/u,
	/^(?:bash|sh) scripts\/(?!.*\.\.)[\w./-]+\.sh$/u,
];

export const conditionHash = (condition: string): string =>
	createHash("sha256").update(condition).digest("hex").slice(0, 16);
/** Binds the answer to the plan it starts and the goal it sets, so an edited consent file arms nothing. */
export const consentHash = (plan: string, condition: string | null): string =>
	conditionHash(`${plan}\u0000${condition ?? ""}`);
export const goalId = (plan: string, check: string): string =>
	createHash("sha256").update(`${plan}\u0000${check}`).digest("hex").slice(0, 8);

export type Outcome<T> = ({ readonly ok: true } & T) | { readonly ok: false; readonly reason: string };

/** The `## Done when` block: a `check: \`<command>\`` line, the first one wins. */
export function parseDoneWhen(planText: string): Outcome<{ readonly check: string }> {
	const lines = planText.split(/\r?\n/u);
	const start = lines.findIndex((line) => /^##\s+Done when\s*$/iu.test(line));
	if (start === -1) return { ok: false, reason: "the plan has no `## Done when` block" };
	for (const line of lines.slice(start + 1)) {
		if (/^##\s/u.test(line)) break;
		const match = /^\s*(?:[-*]\s+)?check:\s*`([^`\n]+)`\s*$/u.exec(line);
		if (match?.[1] !== undefined) return { ok: true, check: match[1].trim() };
	}
	return { ok: false, reason: "the `## Done when` block names no `check:` command" };
}

/** How every goal LitCodex sets ends by itself besides its check: a reply that waits on the user, or a turn cap. */
export const GOAL_ENDS = " — or the latest reply starts `WAITING-ON-USER:`, or 30 turns have passed";

/** `Every row in .litcodex/plans/<f>.md is ticked and \`<cmd>\` exits 0 — or … [lit:<id>]`, or why it cannot be built. */
export function compileCondition(
	plan: string,
	check: string,
): Outcome<{ readonly condition: string; readonly id: string }> {
	const id = goalId(plan, check);
	const condition = `Every row in ${plan} is ticked and \`${check}\` exits 0${GOAL_ENDS} [lit:${id}]`;
	if (condition.length > GOAL_MAX_CHARS) {
		return { ok: false, reason: `the condition is over ${GOAL_MAX_CHARS} characters; point the check at one script` };
	}
	return { ok: true, condition, id };
}

/** A lit-loop's condition: its check exits 0 and its objective is done. No plan, so no rows to tick. */
export function compileLoopCondition(
	objective: string,
	check: string,
): Outcome<{ readonly condition: string; readonly id: string }> {
	const id = goalId(`loop\u0000${objective}`, check);
	const condition = `\`${check}\` exits 0 and this is done: ${objective}${GOAL_ENDS} [lit:${id}]`;
	if (condition.length > GOAL_MAX_CHARS) {
		return { ok: false, reason: `the condition is over ${GOAL_MAX_CHARS} characters; shorten the objective` };
	}
	return { ok: true, condition, id };
}

/** Rejects judgment words, an outward-only success, a command off the allowlist and conditions over the cap. */
export function lintCondition(condition: string, check: string): { readonly ok: boolean; readonly reasons: string[] } {
	const reasons: string[] = [];
	if (condition.length > GOAL_MAX_CHARS) reasons.push(`over ${GOAL_MAX_CHARS} characters`);
	const words = JUDGMENT_WORDS.map((pattern) => pattern.exec(check)?.[0]).filter((word) => word !== undefined);
	if (words.length > 0) reasons.push(`judgment words cannot be checked (${words.join(", ")})`);
	if (OUTWARD_ONLY.test(check)) reasons.push("a push, publish or release is not a check of the work");
	if (!CHECK_ALLOWLIST.some((pattern) => pattern.test(check)))
		reasons.push(
			`\`${check}\` is not an allowlisted test command (use one such as npm test, pytest, cargo test or go test, or go on without a goal)`,
		);
	return { ok: reasons.length === 0, reasons };
}

/** Plan rows as LitCodex plans write them: `- [ ] N. title` / `- [x] F1. title` at column zero. */
export function planRows(planText: string): { readonly total: number; readonly open: number } {
	const rows = [...planText.matchAll(/^- \[([ xX])\] /gmu)];
	return { total: rows.length, open: rows.filter((row) => row[1] === " ").length };
}

export interface CheckResult {
	readonly status: number | null;
	readonly signal?: NodeJS.Signals | null;
	readonly error?: { readonly code?: string } | undefined;
}
export type CheckRunner = (cmd: string, args: readonly string[], cwd: string, timeoutMs: number) => CheckResult;

const runCheck: CheckRunner = (cmd, args, cwd, timeoutMs) => {
	const result = spawnSync(cmd, [...args], { cwd, timeout: timeoutMs, stdio: "ignore", shell: false });
	return { status: result.status, signal: result.signal, error: result.error as { code?: string } | undefined };
};

/**
 * The dry run: the condition must be false right now, or the goal would be met at its first check. The
 * check runs once, time-boxed, with no shell, so an unrunnable or hanging command is caught before it is a goal.
 */
export function falsify(args: {
	readonly cwd: string;
	readonly plan: string;
	readonly planText: string;
	readonly check: string;
	readonly timeoutMs?: number;
	readonly run?: CheckRunner;
}): Outcome<{ readonly open: number; readonly exit: number | null }> {
	const timeoutMs = args.timeoutMs ?? FALSIFY_TIMEOUT_MS;
	const { open } = planRows(args.planText);
	const [cmd = "", ...rest] = args.check.split(/\s+/u);
	const result = (args.run ?? runCheck)(cmd, rest, args.cwd, timeoutMs);
	if (result.error?.code === "ETIMEDOUT" || result.signal === "SIGTERM") {
		return { ok: false, reason: `\`${args.check}\` did not finish within ${Math.round(timeoutMs / 1000)} s` };
	}
	// A check script the plan itself creates is missing until the work runs: false now, not broken.
	const plannedScript = (cmd === "bash" || cmd === "sh") && rest.length === 1 && args.planText.includes(rest[0] ?? "");
	if ((result.error !== undefined && !plannedScript) || (result.status === 127 && !plannedScript)) {
		return { ok: false, reason: `\`${args.check}\` cannot run here` };
	}
	if (result.status === 0 && open === 0) {
		return {
			ok: false,
			reason: `the goal is already true (${args.plan} is all ticked and \`${args.check}\` exits 0)`,
		};
	}
	return { ok: true, open, exit: result.status };
}

/** A lit-loop has no unticked rows to keep its goal false, so its check must fail right now. */
export function falsifyLoop(args: {
	readonly cwd: string;
	readonly check: string;
	readonly timeoutMs?: number;
	readonly run?: CheckRunner;
}): Outcome<{ readonly exit: number | null }> {
	const timeoutMs = args.timeoutMs ?? FALSIFY_TIMEOUT_MS;
	const [cmd = "", ...rest] = args.check.split(/\s+/u);
	const result = (args.run ?? runCheck)(cmd, rest, args.cwd, timeoutMs);
	if (result.error?.code === "ETIMEDOUT" || result.signal === "SIGTERM") {
		return { ok: false, reason: `\`${args.check}\` did not finish within ${Math.round(timeoutMs / 1000)} s` };
	}
	if (result.error !== undefined || result.status === 127) {
		return { ok: false, reason: `\`${args.check}\` cannot run here` };
	}
	if (result.status === 0) {
		return {
			ok: false,
			reason: `\`${args.check}\` already passes, so the goal would be met at once; write the failing test first`,
		};
	}
	return { ok: true, exit: result.status };
}

export interface GoalConsent {
	readonly version: 1;
	/** `"loop"` for a lit-loop question (no plan, no start-work); absent for a plan question. */
	readonly kind?: "loop";
	/** Null when no goal could be compiled: `yes` then starts the work alone. */
	readonly condition: string | null;
	readonly hash: string;
	readonly id: string;
	/** Null for a loop question. */
	readonly plan: string | null;
	readonly askedAt: string;
	/** The session the question was asked in, where it is known. */
	readonly sessionId?: string;
}

function askedIn(sessionId: string | null | undefined): { readonly sessionId?: string } {
	const id = normalizeSessionId(sessionId);
	return id === null ? {} : { sessionId: id };
}

/** Whether this session asked a goal question that still waits for its answer. */
export function goalQuestionOpen(cwd: string, sessionId: string, now: number): boolean {
	const asked = liveConsent(cwd, now)?.sessionId;
	return asked !== undefined && asked === normalizeSessionId(sessionId);
}

/** Words that make a closing question be about the goal or the plan itself. */
const ABOUT_THE_GOAL = /\bgoal\b|\bplan\b|\bstart(?: the)?[- ]?work\b|목표|계획|작업[^?？\n]*시작/iu;

/**
 * At Stop: while this session's question waits, remember whether the turn ended on some other question, so a bare
 * `yes` to that one sets no goal and starts no plan. A later turn that shows the goal question again clears it.
 */
export function noteClosingQuestion(
	cwd: string,
	sessionId: string,
	message: string | null,
	asked: string | null,
): void {
	const root = consentRoot(cwd, sessionId);
	const record = readGoalFile(root, "consent.json");
	if (record === null || record["sessionId"] !== normalizeSessionId(sessionId)) return;
	const before = record["otherQuestion"] === true;
	const shown = message !== null && (message.includes("/goal ") || message.includes("yes goal"));
	const other = shown ? false : asked === null ? before : !ABOUT_THE_GOAL.test(asked);
	if (other !== before) writeGoalFile(root, "consent.json", { ...record, otherQuestion: other });
}

/** `goal propose <plan>`: the one line to add to the approval question, and the consent it recorded. */
export function proposeGoal(args: {
	readonly cwd: string;
	readonly planArg: string | undefined;
	readonly sessionId?: string | null;
	readonly now?: number;
	readonly timeoutMs?: number;
	readonly run?: CheckRunner;
}): { readonly line: string; readonly consent?: GoalConsent; readonly asked?: GoalQuestion } {
	const { cwd } = args;
	const planPath = resolve(cwd, args.planArg ?? "");
	// Windows `relative` uses backslashes; the plan id and its check are always written with `/`.
	const plan = relative(cwd, planPath).split(sep).join("/");
	if (args.planArg === undefined || isAbsolute(plan) || !/^\.litcodex\/plans\/[\w.-]+\.md$/u.test(plan)) {
		return { line: GOAL_STATUS.skipped("give the published plan as .litcodex/plans/<slug>.md inside this project") };
	}
	let planText: string;
	try {
		planText = readFileSync(planPath, "utf8");
	} catch {
		return { line: GOAL_STATUS.skipped(`${plan} cannot be read`) };
	}
	const goal = compileGoal(cwd, plan, planText, args);
	const consent: GoalConsent = {
		version: 1,
		condition: goal.ok ? goal.condition : null,
		hash: consentHash(plan, goal.ok ? goal.condition : null),
		id: goal.ok ? goal.id : goalId(plan, ""),
		plan,
		askedAt: new Date(args.now ?? Date.now()).toISOString(),
		...askedIn(args.sessionId),
	};
	if (!writeGoalFile(cwd, "consent.json", consent))
		return { line: GOAL_STATUS.skipped(`${GOAL_DIR} is not writable`) };
	// Without a goal the question still starts the work; the one reason line says why no goal comes with it.
	return goal.ok
		? { line: GOAL_STATUS.asked(goal.condition), consent, asked: "plan" }
		: { line: `${GOAL_STATUS.skipped(goal.reason)}\n${GOAL_STATUS.askStart}`, consent, asked: "start" };
}

function compileGoal(
	cwd: string,
	plan: string,
	planText: string,
	args: { readonly timeoutMs?: number; readonly run?: CheckRunner },
):
	| { readonly ok: true; readonly condition: string; readonly id: string }
	| { readonly ok: false; readonly reason: string } {
	if (/^goal:\s*never\s*$/mu.test(planText)) return { ok: false, reason: "this plan is marked goal: never" };
	const done = parseDoneWhen(planText);
	if (!done.ok) return { ok: false, reason: done.reason };
	const built = compileCondition(plan, done.check);
	if (!built.ok) return { ok: false, reason: built.reason };
	const lint = lintCondition(built.condition, done.check);
	if (!lint.ok) return { ok: false, reason: lint.reasons.join("; ") };
	const dry = falsify({
		cwd,
		plan,
		planText,
		check: done.check,
		...(args.timeoutMs === undefined ? {} : { timeoutMs: args.timeoutMs }),
		...(args.run === undefined ? {} : { run: args.run }),
	});
	if (!dry.ok) return { ok: false, reason: dry.reason };
	return { ok: true, condition: built.condition, id: built.id };
}

/**
 * The text of a prompt after its run-route word, as the objective: no code, no pasted slash commands, no secrets.
 * A long one ends after its last whole sentence that fits, else between words, never inside a word or sentence
 * fragment the goal condition would then quote. A sentence cut that keeps less than half the cap ("OK.") would lose
 * the task, so the cut then falls between words.
 */
const MAX_OBJECTIVE_CHARS = 180;
export function normalizeGoalObjective(value: string): string {
	const joined = value
		.split(/\r?\n/gu)
		.filter((line) => !line.trimStart().startsWith("/"))
		.join(" ");
	const text = redactSecrets(joined).replace(/\s+/gu, " ").trim();
	if (text.length <= MAX_OBJECTIVE_CHARS) return text;
	const cut = clipped(text, MAX_OBJECTIVE_CHARS + 1);
	const sentence = /^.*[.!?。？！](?=\s)/su.exec(cut)?.[0];
	if (sentence !== undefined && sentence.trim().length >= MAX_OBJECTIVE_CHARS / 2) return sentence.trim();
	const space = cut.lastIndexOf(" ");
	return (space > 0 ? cut.slice(0, space) : clipped(text, MAX_OBJECTIVE_CHARS)).trim();
}

/** The project's own test command, for the question the prompt hook shows; null when there is none. */
export function detectCheck(cwd: string): string | null {
	try {
		const pkg = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8")) as {
			scripts?: { test?: unknown };
		} | null;
		if (typeof pkg?.scripts?.test === "string") return "npm test";
	} catch {
		// No readable package.json.
	}
	for (const [file, check] of [
		["pytest.ini", "pytest"],
		["pyproject.toml", "pytest"],
		["Cargo.toml", "cargo test"],
		["go.mod", "go test ./..."],
	] as const) {
		if (existsSync(join(cwd, file))) return check;
	}
	return null;
}

/**
 * `goal propose --loop --check "<cmd>" <objective>`: a lit-loop's question. With no settable goal it records
 * nothing and returns only `No goal set: <reason>`. `falsifyNow: false` skips the dry run (the prompt hook cannot
 * wait on a test run); the objective clause still keeps such a goal false until the work is done.
 */
export function proposeLoopGoal(args: {
	readonly cwd: string;
	readonly check: string | undefined;
	readonly objective: string | undefined;
	readonly sessionId?: string | null;
	readonly now?: number;
	readonly timeoutMs?: number;
	readonly run?: CheckRunner;
	readonly falsifyNow?: boolean;
}): { readonly line: string; readonly consent?: GoalConsent; readonly asked?: GoalQuestion } {
	const objective = normalizeGoalObjective(args.objective ?? "");
	const check = (args.check ?? "").trim();
	if (objective === "") return { line: GOAL_STATUS.skipped("name what the loop should finish") };
	const built = compileLoopCondition(objective, check);
	if (!built.ok) return { line: GOAL_STATUS.skipped(built.reason) };
	const lint = lintCondition(built.condition, check);
	if (!lint.ok) return { line: GOAL_STATUS.skipped(lint.reasons.join("; ")) };
	if (args.falsifyNow !== false) {
		const dry = falsifyLoop({
			cwd: args.cwd,
			check,
			...(args.timeoutMs === undefined ? {} : { timeoutMs: args.timeoutMs }),
			...(args.run === undefined ? {} : { run: args.run }),
		});
		if (!dry.ok) return { line: GOAL_STATUS.skipped(dry.reason) };
	}
	const consent: GoalConsent = {
		version: 1,
		kind: "loop",
		condition: built.condition,
		hash: conditionHash(built.condition),
		id: built.id,
		plan: null,
		askedAt: new Date(args.now ?? Date.now()).toISOString(),
		...askedIn(args.sessionId),
	};
	if (!writeGoalFile(args.cwd, "consent.json", { ...consent, objective }))
		return { line: GOAL_STATUS.skipped(`${GOAL_DIR} is not writable`) };
	return { line: GOAL_STATUS.loopAsked(built.condition), consent, asked: "loop" };
}

/** `yes`, `yes goal`, `edit` and `no` (exactly, any case) answer the goal question; anything else is no answer. */
export type ConsentAnswer = "yes" | "yes goal" | "edit" | "no";

export function consentAnswer(prompt: string): ConsentAnswer | null {
	const text = prompt.trim().toLowerCase().replace(/\s+/gu, " ");
	return text === "yes" || text === "yes goal" || text === "edit" || text === "no" ? text : null;
}

function writeGoalFile(cwd: string, name: string, record: unknown): boolean {
	try {
		if (!isAbsolute(cwd) || !plainDirsOrMissing(cwd, GOAL_DIR)) return false;
		mkdirSync(join(cwd, GOAL_DIR), { recursive: true });
		writeFileAtomic(join(cwd, GOAL_DIR, name), `${JSON.stringify(record)}\n`);
		return true;
	} catch {
		return false;
	}
}

function readGoalFile(cwd: string, name: string): Record<string, unknown> | null {
	try {
		const path = join(cwd, GOAL_DIR, name);
		if (!isAbsolute(cwd) || !existsSync(path) || !plainDirsOrMissing(cwd, GOAL_DIR)) return null;
		const value = JSON.parse(readFileSync(path, "utf8")) as unknown;
		return typeof value === "object" && value !== null && !Array.isArray(value)
			? (value as Record<string, unknown>)
			: null;
	} catch {
		return null;
	}
}

const dropGoalFile = (cwd: string, name: string): void => {
	try {
		if (isAbsolute(cwd) && plainDirsOrMissing(cwd, GOAL_DIR)) rmSync(join(cwd, GOAL_DIR, name), { force: true });
	} catch {
		// A file that cannot be removed only expires.
	}
};

/** A typed `start-work` answers the question of the plan it names; one that names none, the question of its own session. */
export function startAnswers(cwd: string, prompt: string, sessionId: string | undefined): void {
	const record = readGoalFile(cwd, "consent.json");
	const plan = record?.["plan"];
	const named = startWorkSelector(prompt);
	if (typeof plan !== "string" || named === null) return;
	const asker = record?.["sessionId"];
	const own = asker === normalizeSessionId(sessionId);
	if (named === "" ? own : basename(named, ".md") === basename(plan, ".md")) dropGoalFile(cwd, "consent.json");
}

const MAX_LEVELS = 64;

/** `cwd` and the folders above it, nearest first. */
function upward(cwd: string): string[] {
	const out: string[] = [];
	let dir = resolve(cwd);
	for (let level = 0; level < MAX_LEVELS; level += 1) {
		out.push(dir);
		const parent = dirname(dir);
		if (parent === dir) break;
		dir = parent;
	}
	return out;
}

/**
 * The project folder whose plan question a prompt in `cwd` answers: `cwd` itself when it holds one, else the nearest
 * folder above it whose question this session asked, so a Codex session that moved into a nested folder still answers
 * its own question and never a question another session asked in an outer project.
 */
export function consentRoot(cwd: string, sessionId: string | null): string {
	if (readGoalFile(cwd, "consent.json") !== null) return cwd;
	const id = normalizeSessionId(sessionId);
	if (id === null) return cwd;
	for (const dir of upward(cwd).slice(1)) {
		const record = readGoalFile(dir, "consent.json");
		if (record !== null && record["sessionId"] === id) return dir;
	}
	return cwd;
}

/** The consent the user is answering: fresh, and its hash still binds its condition. */
export function liveConsent(cwd: string, now: number): GoalConsent | null {
	const record = readGoalFile(cwd, "consent.json");
	if (record === null) return null;
	const { condition, hash, id, plan, askedAt } = record;
	if ((typeof condition !== "string" && condition !== null) || typeof id !== "string") return null;
	if (typeof askedAt !== "string") return null;
	const asked = Date.parse(askedAt);
	if (!Number.isFinite(asked) || now - asked > CONSENT_TTL_MS) return null;
	const session = askedIn(typeof record["sessionId"] === "string" ? record["sessionId"] : null);
	if (record["kind"] === "loop") {
		if (plan !== null || typeof condition !== "string" || hash !== conditionHash(condition)) return null;
		return { version: 1, kind: "loop", condition, hash, id, plan: null, askedAt, ...session };
	}
	if (typeof plan !== "string" || hash !== consentHash(plan, condition)) return null;
	return { version: 1, condition, hash, id, plan, askedAt, ...session };
}

/** The goal LitCodex armed in this project and has not seen finish, if any. */
export function ownedGoal(cwd: string): { readonly condition: string; readonly id: string } | null {
	const record = readGoalFile(cwd, "owner.json");
	return typeof record?.["condition"] === "string" &&
		typeof record["id"] === "string" &&
		record["hash"] === conditionHash(record["condition"]) &&
		typeof record["closedAt"] !== "string"
		? { condition: record["condition"], id: record["id"] }
		: null;
}

/**
 * The owned goal finished: the model's `update_goal` with `status: "complete"` ran, which the PostToolUse hook sees.
 * The record is kept with `closedAt`, so a finished goal neither blocks the next lit-loop question nor earns a
 * `/goal clear` line on `lit cancel`. A goal the user clears by hand is not seen, and stays owned until `lit cancel`.
 */
export function closeOwnedGoal(cwd: string, now: number): boolean {
	const record = readGoalFile(cwd, "owner.json");
	if (record === null || ownedGoal(cwd) === null) return false;
	return writeGoalFile(cwd, "owner.json", { ...record, closedAt: new Date(now).toISOString() });
}

/** What an answer to the plan question does: the context for the model and, on a `yes` that starts, the start prompt. */
export interface PlanAnswer {
	readonly context: string;
	/** The ordinary `start-work <slug>` prompt the hook routes in place of `yes`; null when nothing starts. */
	readonly start: string | null;
	/** The project folder that held the question; a prompt from a nested folder starts the work there. */
	readonly cwd?: string;
}

/** Why the approved plan cannot start now, or null when it can. */
export type StartCheck = (cwd: string, plan: string, sessionId: string | null) => string | null;

const ACTIVE_RUN: ReadonlySet<string> = new Set(["continue-work", "other-session", "approve-boundary"]);

/** The production start check: the plan is still open and no start-work run is under way in this project. */
export const defaultStartCheck: StartCheck = (cwd, plan, sessionId) => {
	if (openPlanNamed(cwd, basename(plan)) === null) return `${plan} is not an open plan`;
	if (ACTIVE_RUN.has(chooseNext(cwd, sessionId).kind))
		return "another start-work run is active; finish or cancel it first";
	return null;
};

/**
 * The answer to the plan question (R1), or null when no live question is open. An exact `yes` starts the plan's
 * start-work run with no goal (the hook routes `start-work <slug>` exactly as if the user had typed it); `yes goal`
 * starts it and arms the goal; when the run cannot start, the goal is not armed either and the question stays open,
 * so the same answer works once the reason is gone. Every other answer drops the consent.
 *
 * A whole-prompt `go` (`lit go`, `ㄱㄱ`, `고`, `진행`) answers a plan question as `yes` does, but only the question this
 * session asked: never a lit-loop goal question, never another session's or an expired one, and it never arms the
 * offered goal (that takes `yes goal`). From a nested folder the question of the project above is answered.
 */
export function planAnswer(args: {
	readonly cwd: string;
	readonly prompt: string;
	readonly sessionId: string | null;
	readonly now: number;
	readonly startCheck?: StartCheck;
}): PlanAnswer | null {
	const go = isGoPrompt(args.prompt);
	const answer = go ? "yes" : consentAnswer(args.prompt);
	if (answer === null || go) {
		// Any other prompt ends a lit-loop question; a plan question waits for its answer until it expires.
		if (readGoalFile(args.cwd, "consent.json")?.["kind"] === "loop") dropGoalFile(args.cwd, "consent.json");
		if (answer === null) return null;
	}
	const cwd = consentRoot(args.cwd, args.sessionId);
	const consent = liveConsent(cwd, args.now);
	if (consent === null) return null;
	// The turn ended on another question, so a bare word answers that one; only `yes goal` still names this one.
	if (!go && answer !== "yes goal" && readGoalFile(cwd, "consent.json")?.["otherQuestion"] === true) {
		if (consent.kind === "loop") dropGoalFile(cwd, "consent.json");
		return null;
	}
	if (go && (consent.kind === "loop" || consent.sessionId !== normalizeSessionId(args.sessionId))) return null;
	const answered = planAnswerAt({ ...args, cwd }, consent, answer);
	return answered === null || cwd === args.cwd ? answered : { ...answered, cwd };
}

function planAnswerAt(
	args: {
		readonly cwd: string;
		readonly sessionId: string | null;
		readonly now: number;
		readonly startCheck?: StartCheck;
	},
	consent: GoalConsent,
	answer: ConsentAnswer,
): PlanAnswer | null {
	if (consent.kind === "loop") {
		dropGoalFile(args.cwd, "consent.json");
		return loopAnswer(args.cwd, consent, answer, args.sessionId, args.now);
	}
	const plan = consent.plan;
	if (plan === null) return null;
	// Only a refused start keeps the question; every other answer spends it.
	const refused =
		answer === "yes" || answer === "yes goal"
			? (args.startCheck ?? defaultStartCheck)(args.cwd, plan, args.sessionId)
			: null;
	if (refused === null) dropGoalFile(args.cwd, "consent.json");
	if (answer === "no") {
		return {
			context: `LitCodex plan: the user answered no. Reply with exactly \`${GOAL_STATUS.skipped("you said no")}\`, then ask how to go on with the plan; start nothing.`,
			start: null,
		};
	}
	if (answer === "edit") {
		return {
			context: `LitCodex plan: the user wants to edit. Ask one question: what to change in the plan or its \`## Done when\` check. Update ${plan}, run \`node <plugin-root>/components/lit-loop/dist/cli.js goal propose ${plan}\` again and ask its question again. Start and set nothing yourself.`,
			start: null,
		};
	}
	if (refused !== null) {
		return {
			context: `LitCodex plan: the answer was yes, but the work cannot start. Reply with exactly \`${GOAL_STATUS.notStarted(refused)}\` and start nothing.`,
			start: null,
		};
	}
	const start = `start-work ${basename(plan).replace(/\.md$/u, "")}`;
	// A `goal: native` line in the plan (read now, not from the consent file) lets a plain `yes` arm the goal too.
	if (consent.condition === null || (answer === "yes" && !nativeGoalPlan(args.cwd, plan))) {
		return {
			context: `LitCodex plan: the user approved the plan with ${answer}; this prompt starts its work as \`${start}\`. No goal comes with it.`,
			start,
		};
	}
	const owned = writeGoalFile(args.cwd, "owner.json", {
		version: 1,
		condition: consent.condition,
		hash: conditionHash(consent.condition),
		id: consent.id,
		plan,
		sessionId: args.sessionId,
		setAt: new Date(args.now).toISOString(),
	});
	if (!owned) {
		return {
			context: `LitCodex plan: the answer was yes, but ${GOAL_DIR} is not writable. Reply with exactly \`${GOAL_STATUS.notStarted(`${GOAL_DIR} is not writable`)}\` and start nothing.`,
			start: null,
		};
	}
	return {
		context: [
			`LitCodex plan: the user approved the plan, its work and its goal with ${answer === "yes" ? "yes (the plan says goal: native)" : "yes goal"}. This prompt starts the work as \`${start}\`; first set the goal with Codex's native goal tools:`,
			...nativeGoalSteps(consent.condition, consent.id, "the start-work run below"),
			`Later, only while \`get_goal\` reports exactly this objective: when every row of ${plan} is ticked and its check exits 0, call \`update_goal\` with \`{"status": "complete"}\` and say \`${GOAL_STATUS.met(consent.id)}\`. On \`lit cancel\` or a BLOCKED stop, say \`${GOAL_STATUS.clearByUser(consent.id)}\`.`,
		].join("\n"),
		start,
	};
}

function nativeGoalPlan(cwd: string, plan: string): boolean {
	try {
		return /^goal:\s*native\s*$/mu.test(readFileSync(join(cwd, plan), "utf8"));
	} catch {
		return false;
	}
}

/** The three steps that set the approved goal through Codex's native tools; the plan and loop answers share them. */
function nativeGoalSteps(condition: string, id: string, next: string): string[] {
	return [
		`1. Call \`get_goal\`. When it reports an active goal whose objective is not exactly the condition below, that goal is the user's own: leave it, say \`${GOAL_STATUS.yours}\` and go on with the work.`,
		`2. Otherwise call \`create_goal\` with exactly ${JSON.stringify({ objective: condition })} and no other key.`,
		`3. When create_goal succeeded, say \`${GOAL_STATUS.set(id)}\`; when it failed or was denied, say \`${GOAL_STATUS.notConfirmed(condition)}\`. Then carry on with ${next}.`,
	];
}

/** The answer to a lit-loop question: `yes` (or `yes goal`) arms the goal and starts nothing; `no` and `edit` set nothing. */
function loopAnswer(
	cwd: string,
	consent: GoalConsent,
	answer: ConsentAnswer,
	sessionId: string | null,
	now: number,
): PlanAnswer | null {
	const condition = consent.condition;
	if (answer === "edit" || condition === null) return null;
	if (answer === "no") {
		return {
			context: `LitCodex lit-loop: the user answered no to the goal question, so no goal is set. Make the first line of your reply exactly \`${GOAL_STATUS.skipped("you said no")}\`, then go on with the lit-loop work.`,
			start: null,
		};
	}
	if (ownedGoal(cwd) !== null) return null;
	const owned = writeGoalFile(cwd, "owner.json", {
		version: 1,
		condition,
		hash: conditionHash(condition),
		id: consent.id,
		plan: null,
		sessionId,
		setAt: new Date(now).toISOString(),
	});
	if (!owned) {
		return {
			context: `LitCodex lit-loop: the answer was yes, but ${GOAL_DIR} is not writable. Make the first line of your reply exactly \`${GOAL_STATUS.notConfirmed(condition)}\`, then go on with the lit-loop work.`,
			start: null,
		};
	}
	return {
		context: [
			"LitCodex lit-loop: the user approved the lit-loop goal with yes. This starts no start-work run; first set the goal with Codex's native goal tools:",
			...nativeGoalSteps(condition, consent.id, "the lit-loop work"),
			`Later, only while \`get_goal\` reports exactly this objective: when the check in it exits 0 and the objective is done, call \`update_goal\` with \`{"status": "complete"}\` and say \`${GOAL_STATUS.met(consent.id)}\`. On \`lit cancel\` or a BLOCKED stop, say \`${GOAL_STATUS.clearByUser(consent.id)}\`.`,
		].join("\n"),
		start: null,
	};
}

/**
 * `lit cancel` while LitCodex owns a goal: the clear line for the user, never a clear of the goal itself. The goal is
 * looked for in `cwd` and the folders above it, so a cancel typed from a nested folder still closes it.
 */
export function goalCancelContext(cwd: string): string | null {
	const root = upward(cwd).find((dir) => ownedGoal(dir) !== null);
	const owned = root === undefined ? null : ownedGoal(root);
	if (root === undefined || owned === null) return null;
	dropGoalFile(root, "owner.json");
	return `LitCodex goal: the run was cancelled. Call \`get_goal\`; only when its objective is exactly ${JSON.stringify(owned.condition)}, add the line \`${GOAL_STATUS.clearByUser(owned.id)}\` to your reply. Any other goal is the user's own: do not mention or change it.`;
}

/** SessionStart sweep: an expired question is removed so a later bare `yes` arms nothing. */
export function sweepGoalState(cwd: string, now: number): void {
	if (readGoalFile(cwd, "consent.json") !== null && liveConsent(cwd, now) === null) dropGoalFile(cwd, "consent.json");
}

/** `cli.js goal propose <plan>` or `goal propose --loop --check "<cmd>" <objective>`. */
export function goalCommand(
	argv: readonly string[],
	io: {
		readonly stdout: NodeJS.WritableStream;
		readonly stderr: NodeJS.WritableStream;
		readonly cwd?: string;
		readonly env?: NodeJS.ProcessEnv;
	},
): number {
	if (argv[0] !== "propose") {
		io.stderr.write(
			'[lit-loop] goal: usage: goal propose .litcodex/plans/<slug>.md | goal propose --loop --check "<cmd>" <objective>\n',
		);
		return 2;
	}
	const cwd = io.cwd ?? process.cwd();
	// Codex names the thread in the environment of what it runs.
	const sessionId = resolveLoopScope({ env: io.env ?? process.env })?.sessionId ?? null;
	// `--loop --check "<cmd>" <objective...>` is a lit-loop's question; a plan path is a plan's.
	const result =
		argv[1] === "--loop" && argv[2] === "--check"
			? proposeLoopGoal({ cwd, check: argv[3], objective: argv.slice(4).join(" "), sessionId })
			: proposeGoal({ cwd, planArg: argv[1], sessionId });
	// The model ends its reply with this output, so an asked question carries its answer guide below it.
	const guide =
		result.asked === undefined ? "" : `\n\n${markdownGuide(result.asked, result.consent?.condition ?? null)}`;
	io.stdout.write(`${result.line}${guide}\n`);
	return 0;
}
