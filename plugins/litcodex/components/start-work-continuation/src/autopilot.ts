import { type SpawnSyncOptionsWithStringEncoding, type SpawnSyncReturns, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { lstatSync, readdirSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parkNoticeOn } from "./autonomy.js";
import {
	checkKey,
	consentDigest,
	pinCheck,
	pinnedCheck,
	refusalSealed,
	sealRefusals,
	sealSnapshot,
	snapshotSealed,
	writeSeal,
} from "./autopilot-seal.js";
import {
	type AutopilotFile,
	autopilotPathFor,
	emptyWork,
	logUnasked,
	MAX_B_STEPS,
	MAX_HELD_STEPS,
	MAX_OFFERED,
	MAX_X_STEPS,
	type ParkedStep,
	type ParkedTarget,
	parkStep,
	readAutopilot,
	type Snapshot,
	type SnapshotStep,
	updateAutopilot,
	type WorkAutopilot,
	withWork,
	workOf,
} from "./autopilot-store.js";
import { findLifecycleRoot } from "./lifecycle-root.js";
import {
	type CanonicalPlan,
	inspectLifecycleState,
	resolveCanonicalPlan,
	selectWorkForSession,
	transitionWork,
	type WorkStateEntry,
} from "./lifecycle-store.js";
import { openRows, type PlanFacts, type PlanRow, readPlanFacts, skipRows } from "./plan-rows.js";
import { canonical as foldedCanonical } from "./protected-paths.js";
import { assessCommand, parkedTier, parse, REMOTE_READ_WHY, type ShellContext } from "./shell-tier.js";
import { completionTail, consentedFor, endReport, zeroTouchActive, zeroTouchShell } from "./zero-touch.js";

/** hooks.json gives the start-work Stop hook 60 s; the Done-when check gets 50 s of it. */
export const CHECK_CAP_MS = 50_000;
/** hooks.json gives the start-work UserPromptSubmit hook 60 s; a replay gets 50 s of it at most. */
export const REPLAY_BUDGET_MS = 50_000;
export const INBOX_SHOWN = 8;
/** The longest command the guard stores in the parked list. */
export const MAX_PARKED_COMMAND = 4096;
/**
 * Size ceilings for what the hooks hand Codex. The rules component already caps hook context at 32 000 characters;
 * the inbox stays under 12 000 and a replay answer, redrawn inbox included, under 16 000.
 */
export const INBOX_MAX_CHARS = 12_000;
export const ANSWER_MAX_CHARS = 16_000;
/** The parked-step lines of one inbox; a step that would pass it is counted as not shown and is not on the list. */
const INBOX_STEP_CHARS = 6_000;
/** Plan rows listed in one inbox; the rest are counted. */
const INBOX_ROWS = 30;
const LANE_RUNNING_MS = 30 * 60 * 1000;
const OUTPUT_TAIL = 600;
const NAMED_STEP = /\bstep\s+#(p-[0-9a-f]{12})\b/giu;
const CHECK_PROGRAMS = new Set([
	"node",
	"npm",
	"pnpm",
	"yarn",
	"bun",
	"deno",
	"python",
	"python3",
	"pytest",
	"make",
	"cargo",
	"go",
	"uv",
	"true",
]);
/** The two other check shapes lit-plan's approval question accepts (`goal-pipeline.ts` in lit-loop). */
const CHECK_SHAPES = [/^npx vitest run(?: [\w./-]+)*$/u, /^(?:bash|sh) scripts\/(?!.*\.\.)[\w./-]+\.sh$/u];

export interface RunView {
	readonly root: string;
	readonly sessionId: string;
	readonly work: WorkStateEntry;
	readonly plan: CanonicalPlan;
	readonly facts: PlanFacts;
	readonly project: string;
	readonly roots: readonly string[];
	/** The plan's consented `Scope roots:` write grants (also in `roots`), outside the project. */
	readonly scopeRoots?: readonly string[];
}

export interface AutopilotOptions {
	readonly env?: NodeJS.ProcessEnv;
	readonly now?: () => number;
	/** The call came from a subagent lane (its hook input names an `agent_id`): it may run, never park. */
	readonly lane?: boolean;
	/** The Codex turn the call came from, stored with a step it parks. */
	readonly turn?: string;
}

/** An answer to a list drawn longer ago than this shows it again as it is now, unless it is `stillTheList`. */
export const LIST_FRESH_MS = 30 * 60 * 1000;

/** This session's active run with its plan read fresh, or null. Never throws. */
export function loadRun(
	cwd: string,
	sessionId: string,
	statuses: readonly ("active" | "paused")[] = ["active"],
): RunView | null {
	try {
		const root = findLifecycleRoot(cwd, { wantSession: sessionId });
		const inspected = inspectLifecycleState(root);
		if (!inspected.ok) return null;
		const work = selectWorkForSession(inspected.state, sessionId, statuses);
		if (work === null || work.authority === undefined) return null;
		const plan = resolveCanonicalPlan(root, work.active_plan, inspected.sourceSchema === 2);
		const project = canonical(work.worktree_path ?? root);
		const roots = [...work.authority.allowed_roots, ...(work.authority_grants ?? []).map((grant) => grant.root)].map(
			canonical,
		);
		const facts = readPlanFacts(plan.text);
		if (facts.rows.length === 0) return null;
		const view = { root, sessionId, work, plan, facts, project, roots };
		// A `Scope roots:` write grant counts only while the user's consent still covers the plan's lines as written.
		const granted = consentedFor(view, readAutopilot(root)) ? scopeWriteRoots(facts, project) : [];
		return granted.length === 0 ? view : { ...view, roots: [...roots, ...granted], scopeRoots: granted };
	} catch {
		return null;
	}
}

/**
 * When the run began: the zero-touch snapshot's time, else the first start-work event of this work in the lifecycle
 * history. 0 (everything counts as written by the run) when neither can be read or the clock was set back since, so a
 * script is never trusted by default.
 */
function runStartedMs(run: RunView, file: AutopilotFile): number {
	try {
		const work = workOf(file, run.work.work_id, `codex:${run.sessionId}`);
		if (work.clock_back === true) return 0;
		const started = recordedStartMs(run, work);
		if (Date.now() >= started) return started;
		updateAutopilot(run.root, (now) => {
			const before = workOf(now, run.work.work_id, `codex:${run.sessionId}`);
			return { next: withWork(now, run.work.work_id, { ...before, clock_back: true }), result: undefined };
		});
		return 0;
	} catch {
		// Also when the set-back clock could not be recorded: the next call that sees it tries again.
		return 0;
	}
}

/** For a file tool of a zero-touch run: the clock is looked at here too, before the file it writes gets its time. */
export function noteClock(run: RunView, file: AutopilotFile): void {
	runStartedMs(run, file);
}

function recordedStartMs(run: RunView, work: WorkAutopilot): number {
	const restore = work.restore_point;
	const taken = restore?.ok === true ? Date.parse(restore.taken_at) : Number.NaN;
	if (Number.isFinite(taken)) return taken;
	const inspected = inspectLifecycleState(run.root);
	if (!inspected.ok) return 0;
	const times = Object.values(inspected.state.transition_history ?? {})
		.filter((event) => event.workId === run.work.work_id)
		.map((event) => Date.parse(event.at))
		.filter(Number.isFinite);
	return times.length === 0 ? 0 : Math.min(...times);
}

/** The shell context the guard and the replay check a command against. */
export function shellContextFor(run: RunView, cwd: string, file: AutopilotFile, env: NodeJS.ProcessEnv): ShellContext {
	// The consent in the run state counts only when it matches the digest the hook sealed outside the workspace.
	const consented = consentedFor(run, file);
	return {
		cwd,
		project: run.project,
		roots: run.roots,
		scratch: [...scratchRoots(run.project), ...(run.scopeRoots ?? [])],
		env,
		sinceMs: runStartedMs(run, file),
		commitAllowed: (repoRoot, branch) =>
			consented &&
			run.facts.charters.some(
				(charter) =>
					charter.branch === branch &&
					foldedCanonical(resolve(run.project, charter.repo)) === foldedCanonical(repoRoot),
			),
	};
}

/** The plan's `Scope roots:` paths with a write or edit action, resolved from the project; never one holding the project. */
function scopeWriteRoots(facts: PlanFacts, project: string): string[] {
	const roots: string[] = [];
	for (const scope of facts.scopeRoots) {
		if (!scope.write) continue;
		const path = canonical(resolve(project, scope.path));
		// A grant that holds the project (`..`, `../..`) would reach its .git and state folder: never granted.
		if (path === dirname(path) || within(path, canonical(project))) continue;
		if (!roots.includes(path)) roots.push(path);
	}
	return roots;
}

/**
 * The host scratch folders (the system temp folder, `/tmp`, `/var/tmp`) a run may write without parking, as zero-touch
 * does. A temp folder that holds the project is left out, so a project made there does not grant its siblings.
 */
function scratchRoots(project: string): string[] {
	const inProject = foldedCanonical(project);
	const roots: string[] = [];
	for (const folder of [tmpdir(), "/tmp", "/var/tmp"]) {
		let real: string;
		try {
			real = realpathSync(folder);
		} catch {
			continue;
		}
		const folded = foldedCanonical(real);
		if (inProject === folded || inProject.startsWith(`${folded}${sep}`)) continue;
		if (!roots.includes(real)) roots.push(real);
	}
	return roots;
}

// ── the guard: park instead of stop ─────────────────────────────────────────

/**
 * Said in every park reply: a wrapped check chain parks as one step and hides the row's own command, and a step the
 * model can run as a project script must not be handed to the user to type.
 */
const OWN_COMMAND_LINE =
	"Run the row's own command; do not wrap it in extra check chains. To run code, write a script inside the project and run it with `node <script>`; never ask the user to type a step you can run that way.";
/** Said when the parked call was an inline read of the run's plan: the run's start already checked it. */
const PLAN_CHECKED_LINE = "The plan was checked when the run started; go on with the row.";
const INLINE_INTERPRETER = /(?:^|[\s;&|])(?:node|nodejs|python3?|py)\b[^\n]*?\s-(?:e|p|c)\b/u;

/** True for an inline `node -e`, `node -p` or `python -c` call that names the run's plan file. */
function checksThePlan(run: RunView, command: string): boolean {
	const name = basename(run.plan.relativePath);
	if (name === "" || !INLINE_INTERPRETER.test(command)) return false;
	const escaped = name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
	return new RegExp(`(?<![\\w.-])${escaped}(?![\\w.-])`, "u").test(command);
}

/** PreToolUse for a shell call inside an active run: null to let it run, or the deny text (and the user's ping). */
export function guardShellCall(
	run: RunView,
	command: string,
	cwd: string,
	options: AutopilotOptions = {},
): { readonly reason: string; readonly ping: string | null } | null {
	const env = options.env ?? process.env;
	const file = readAutopilot(run.root);
	const context = shellContextFor(run, cwd, file, env);
	// The charter is the owner's consent: a subagent lane never commits under it.
	const laneContext = options.lane === true ? { ...context, commitAllowed: () => false } : context;
	// A zero-touch run takes the denylist instead of the parking guard: nothing is parked, nothing is logged per call.
	const state = workOf(file, run.work.work_id, `codex:${run.sessionId}`);
	if (zeroTouchActive(state)) return zeroTouchShell(run, command, cwd, laneContext, env, state.restore_point);
	const assessment = assessCommand(command, laneContext);
	if (assessment.kind === "pass") {
		if (assessment.local === true) logLocalStep(run, command, cwd, options);
		return null;
	}
	if (assessment.kind === "refused") {
		return {
			reason: `LitCodex start-work refused this call: ${inert(assessment.reason)}. A start-work run never reads or edits secrets, settings or another account's files, and this call is not stored, so there is nothing to approve later. Do not retry it another way; if a row needs it, write \`BLOCKED: <reason>\` under that row and continue with the next row.`,
			ping: null,
		};
	}
	if (command.length > MAX_PARKED_COMMAND) {
		// Not stored: a long command would grow the run state toward its size cap, where the guard can no longer park.
		return {
			reason: `LitCodex start-work refused this call: it is too long to park (${command.length} characters; the limit is ${MAX_PARKED_COMMAND}). It is not stored. Split it into shorter commands, or put the long part in a script inside the project and run that.`,
			ping: null,
		};
	}
	const work = workOf(file, run.work.work_id, `codex:${run.sessionId}`);
	if (
		work.refused.some((item) => item.command === command && item.cwd === canonical(cwd)) ||
		refusalSealed(run.root, run.work.work_id, command, canonical(cwd))
	) {
		return {
			reason: `LitCodex start-work refused this call: the user answered \`lit deny\` for exactly this command in this run. Do not retry it; continue with the next row, or write \`BLOCKED: <reason>\` under a row that cannot finish without it.`,
			ping: null,
		};
	}
	if (options.lane === true) {
		return {
			reason:
				"LitCodex start-work refused this call: it came from a subagent lane, and a lane's steps are not parked, so it did not run and is not stored. Do not retry it here. Report the exact command and its folder back to the session that started the run, which can park it for the user.",
			ping: null,
		};
	}
	const at = new Date(options.now?.() ?? Date.now()).toISOString();
	const nextRow = openRows(run.facts).find((row) => row.blocked === null && row.impossible === null)?.id ?? null;
	const outcome = updateAutopilot(run.root, (current) => {
		const before = workOf(current, run.work.work_id, `codex:${run.sessionId}`);
		const parked = parkStep(
			before,
			{
				command,
				cwd: canonical(cwd),
				tier: assessment.tier,
				held: assessment.held,
				outward: assessment.outward,
				row: nextRow,
				...(options.turn === undefined ? {} : { turn: options.turn }),
				...(assessment.held === null ? { targets: parkedTargets(command, canonical(cwd)) } : {}),
			},
			at,
		);
		return { next: withWork(current, run.work.work_id, parked.work), result: parked };
	});
	const tier = assessment.held === null ? `tier ${assessment.tier}` : "held";
	if (outcome.outcome === "again") {
		return {
			reason: `LitCodex start-work: this exact command is already parked (asked ${outcome.asked} times). Do not retry it; continue with the next row. The user answers the parked list once, at the end.`,
			ping: null,
		};
	}
	if (outcome.outcome === "full") {
		if (assessment.held !== null) {
			return {
				reason: `LitCodex start-work did not run \`${clip(command, 80)}\`: the guard cannot check a command of this shape (${inert(assessment.held)}), and it already noted ${MAX_HELD_STEPS} such commands, so this one was not noted. This is a safety stop, not an error, and the user has nothing to answer for it. Do not retry it as written. Run the same work in a simpler shape (one command per call, no \`;\`, \`$\` or backticks) if one does the job; otherwise add a \`BLOCKED: <reason>\` line under the row that needs it and continue.`,
				ping: null,
			};
		}
		const count = assessment.tier === "B" ? MAX_B_STEPS : MAX_X_STEPS;
		const approve = `lit approve${assessment.tier === "X" ? " x" : ""}`;
		return {
			reason: `LitCodex start-work did not run \`${clip(command, 80)}\` (${inert(assessment.why)}): ${count} ${assessment.tier === "X" ? "irreversible " : ""}commands already wait for the user's OK, the most one run keeps, so this one was not added. This is a safety stop, not an error. Do not retry it now; carry on with other rows and add a \`BLOCKED: <reason>\` line under a row that needs it. In your next reply tell the user, in plain words: ${count} commands are waiting for their OK; typing \`${approve}\` runs them, \`lit deny\` drops them and refuses them for this run, and \`lit clear\` empties the list without refusing anything; after that this command can be tried again.`,
			// The user hears about a full list once; later refusals are counted in the inbox.
			ping:
				outcome.work.overflow === 1
					? "LIT: the parked list is full; one more step was refused and not stored."
					: null,
		};
	}
	const parkedId = outcome.work.steps.find((step) => step.command === command && step.cwd === canonical(cwd))?.id;
	const naming =
		parkedId === undefined
			? ""
			: ` It is step #${parkedId}: if it belongs to another row, write \`BLOCKED: step #${parkedId}: <reason>\` under that row.`;
	// A parked remote read does not hold up its row: the model goes on with the row's next step, the push for one.
	const next =
		assessment.why === REMOTE_READ_WHY
			? "do not retry it, do not wait for its output and do not stop."
			: "do not retry it and do not stop. Continue with the next row now. If a row cannot finish without this step, write `BLOCKED: <reason>` under that row and move on.";
	const checked = checksThePlan(run, command) ? ` ${PLAN_CHECKED_LINE}` : "";
	return {
		reason: `LitCodex start-work parked this call (${tier}: ${inert(assessment.why)}). It is stored with its exact text and folder and waits for the user's one answer at the end of the run; ${next}${naming} ${OWN_COMMAND_LINE}${checked}`,
		ping: parkNoticeOn(env)
			? `LIT parked (${tier}): ${clip(command, 160)} · type \`lit approve${assessment.tier === "X" && assessment.held === null ? " x" : ""}\` or \`lit deny\` when the run asks`
			: null,
	};
}

/**
 * Record a local file step that ran without asking (`touch`, `mkdir`, `cp`, `mv` inside the grants), so the run keeps a
 * trace of it. A busy or unwritable state file only loses the entry; the call still runs.
 */
function logLocalStep(run: RunView, command: string, cwd: string, options: AutopilotOptions): void {
	try {
		const at = new Date(options.now?.() ?? Date.now()).toISOString();
		const entry = { command: clip(command, MAX_PARKED_COMMAND), cwd: canonical(cwd), at };
		updateAutopilot(run.root, (current) => {
			const work = workOf(current, run.work.work_id, `codex:${run.sessionId}`);
			return { next: withWork(current, run.work.work_id, logUnasked(work, entry)), result: undefined };
		});
	} catch {
		// The log is a trace, not a gate.
	}
}

const MAX_TARGETS = 8;

function fileStamp(path: string): { readonly size: number; readonly mtime_ms: number } | null {
	try {
		const stat = lstatSync(path);
		return stat.isFile() ? { size: stat.size, mtime_ms: stat.mtimeMs } : null;
	} catch {
		return null;
	}
}

function missing(path: string): boolean {
	try {
		lstatSync(path);
		return false;
	} catch {
		return true;
	}
}

/**
 * The files a parked step names, as they are now: every plain word after a step's verb and every output redirect that
 * is an existing file (a `cd` moves the folder for the steps after it), plus the destination of a `cp` or `mv`, or a
 * redirect, that does not exist yet. Words the parser cannot resolve (quoting tricks, globs, `~`, `$`) are left out.
 * An answer that finds one of them changed drops the step: the user would otherwise approve a different step.
 */
export function parkedTargets(command: string, cwd: string): readonly ParkedTarget[] {
	const parsed = parse(command);
	if (parsed.held !== null) return [];
	const targets: ParkedTarget[] = [];
	let folder = cwd;
	const add = (word: string, mayBeNew: boolean): void => {
		const path = resolve(folder, word);
		if (targets.some((target) => target.path === path)) return;
		const stamp = fileStamp(path);
		if (stamp !== null) targets.push({ path, ...stamp });
		else if (mayBeNew && missing(path)) targets.push({ path, absent: true });
	};
	for (const segment of parsed.segments) {
		const words = segment.words.filter((word) => word.flag === null).map((word) => word.value);
		const [verb, ...rest] = words;
		const args = rest.filter((word) => word !== "" && !word.startsWith("-"));
		if (verb === "cd") {
			if (args[0] !== undefined) folder = resolve(folder, args[0]);
			continue;
		}
		args.forEach((word, index) => {
			add(word, (verb === "cp" || verb === "mv") && args.length > 1 && index === args.length - 1);
		});
		for (const target of segment.writes)
			if (target.flag === null && target.value !== "/dev/null") add(target.value, true);
	}
	return targets.slice(0, MAX_TARGETS);
}

/** The files of `step` that changed, appeared or went away since it parked. */
function changedTargets(step: ParkedStep): readonly ParkedTarget[] {
	return (step.targets ?? []).filter((target) => {
		if (target.absent === true) return !missing(target.path);
		const now = fileStamp(target.path);
		return now === null || now.size !== target.size || now.mtime_ms !== target.mtime_ms;
	});
}

/**
 * The row a parked step served. It is filed under the first open row when it parks, but the model may have been on a
 * later one; a `BLOCKED: step #<id>: <reason>` line under that row names the step, and the named row wins. Without
 * such a line the stored row stands.
 */
export function stepRow(step: Pick<ParkedStep, "id" | "row">, facts: PlanFacts): string | null {
	const named = facts.rows.find(
		(row) =>
			!row.done &&
			row.blockedNotes.some((note) =>
				[...note.matchAll(NAMED_STEP)].some((match) => match[1]?.toLowerCase() === step.id),
			),
	);
	return named?.id ?? step.row;
}

// ── turn-end driver ─────────────────────────────────────────────────────────

export type StopDecision = "continue" | "wrap-up" | "done" | "impossible" | "ended" | "silent";

export interface StopResult {
	readonly decision: StopDecision;
	/** Exact hook stdout: a block, a user-facing message, or "". */
	readonly stdout: string;
}

export interface StopEvent {
	readonly sessionId: string;
	readonly turnId: string;
	readonly cwd: string;
	readonly reentry: boolean;
	/** The assistant's last reply of the turn, when the host sends it. */
	readonly reply?: string;
}

const CRUCIBLE_OFFER =
	" If this row keeps failing for the same reason, load the `$litcodex:lit-crucible` skill and do its mid-run check (its `references/premortem.md`: CONTINUE, FIX or STOP) before another try.";
const WAITING_REPLY = /^\s*WAITING-ON-USER:/u;
const parkedBoundaries = (run: RunView): number => (run.work.parked_boundaries ?? []).length;

/**
 * Decide what one turn-end does for this session's run. Runs on the re-entry turn-end too (Codex 0.172 honours a
 * block while `stop_hook_active` is true), so a row ticked during a continuation can close the run right there.
 * At most two blocks per plan state, then one inbox, then silence.
 */
export function driveStop(
	run: RunView,
	event: StopEvent,
	directive: () => string,
	options: AutopilotOptions = {},
): StopResult {
	const env = options.env ?? process.env;
	const now = options.now?.() ?? Date.now();
	const file = readAutopilot(run.root);
	const work = workOf(file, run.work.work_id, `codex:${run.sessionId}`);
	if (work.paused) return { decision: "silent", stdout: "" };
	const lanes = readLaneStates(run.root, event.cwd, run.sessionId, now);
	const state = planState(
		run.facts,
		work,
		lanes.stuck,
		(run.work.parked_boundaries ?? []).map((entry) => entry.boundary_id),
	);
	const budget = work.budget?.state === state ? work.budget : { state, blocks: 0, inbox: false, turn: null, last: "" };
	if (!event.reentry && budget.turn === event.turnId && budget.last !== "") {
		return { decision: budget.blocks > 0 ? "continue" : "wrap-up", stdout: budget.last };
	}
	const open = openRows(run.facts);
	const title = inert(run.work.plan_name);
	const zero = zeroTouchActive(work);
	let checkNote: string | null = null;
	/** A zero-touch run with nothing more it can do closes by itself and says so once; nothing waits for an answer. */
	const endRun = (): StopResult => {
		const fresh = workOf(readAutopilot(run.root), run.work.work_id, `codex:${run.sessionId}`);
		const report = endReport(run, fresh, checkNote);
		if (!closeEnded(run, event)) return { decision: "silent", stdout: "" };
		const done = run.facts.rows.filter((row) => row.done).length;
		save(run, (current) => ({
			...current,
			snapshot: null,
			budget: null,
			check: null,
			ended: { at: new Date(now).toISOString(), done, total: run.facts.rows.length },
		}));
		return { decision: "ended", stdout: message(report) };
	};

	const spend = (
		decision: StopDecision,
		stdout: string,
		kind: "block" | "inbox" | "once",
		snapshot?: Snapshot,
		offered?: string,
	): StopResult => {
		save(run, (current) => ({
			...current,
			...(offered === undefined
				? {}
				: { crucible_offered: [...(current.crucible_offered ?? []), offered].slice(-MAX_OFFERED) }),
			budget: {
				state,
				blocks: budget.blocks + (kind === "block" ? 1 : 0),
				inbox: budget.inbox || kind === "inbox",
				turn: event.turnId,
				last: stdout,
				plan: createHash("sha256").update(run.plan.text).digest("hex"),
			},
			...(kind === "inbox" ? { snapshot: snapshot ?? snapshotOf(current) } : {}),
		}));
		return { decision, stdout };
	};
	const budgeted = (reason: string, note?: string): StopResult => {
		if (note !== undefined) checkNote = note;
		if (budget.blocks < 2) return spend("continue", block(reason), "block");
		return inbox();
	};
	const inbox = (): StopResult => {
		if (zero) return endRun();
		if (budget.inbox) return { decision: "silent", stdout: "" };
		const fresh = readAutopilot(run.root);
		const snapshot = snapshotOf(workOf(fresh, run.work.work_id, `codex:${run.sessionId}`));
		sealSnapshot(run.root, run.work.work_id, snapshot);
		const text = inboxText(run, fresh, lanes.stuck);
		return spend("wrap-up", message(text), "inbox", snapshot);
	};
	const pinned = pinnedCheck(run.root, checkKey(run.sessionId, run.plan.relativePath), run.facts.check);

	if (open.length === 0) {
		if (lanes.running.length > 0) {
			return budgeted(
				`Every row of ${title} is ticked, but its lanes are still running (${lanes.running.join(", ")}). Wait for them with the host's wait_agent tool and check their work; the run closes once they end and the Done-when check passes.`,
			);
		}
		// No seal means the line cannot be proven unchanged, so it is treated as changed and not run.
		if (pinned === undefined ? run.facts.check !== null : pinned !== run.facts.check) {
			return budgeted(
				`Every row of ${title} is ticked, but its Done-when line changed after the run started (${pinned === undefined ? "LitCodex could not keep its record of the line, so it cannot prove the line is unchanged" : pinned === null ? "it was absent" : `it was \`${inert(pinned)}\``}), so the changed line was not run and the run cannot close by itself. Put the original line back; a different check needs a new start-work typed by the user.`,
				"The Done-when line changed after the run started, so it was not run.",
			);
		}
		const timedOutBefore = work.check?.outcome === "timeout" && work.check.state === state;
		const check = runCheck(run, state, event.turnId, work, env);
		if (check.outcome === "fail") {
			return budgeted(
				`Every row of ${title} is ticked, but its Done-when check \`${inert(check.command)}\` ${check.detail}. Make it pass, or untick the row that is not really done, then continue.`,
				`The Done-when check \`${inert(check.command)}\` ${check.detail}.`,
			);
		}
		// A check that keeps timing out in the same plan state is handed to the user: the run closes and says so.
		if (check.outcome === "timeout" && !timedOutBefore) {
			return budgeted(
				`Every row of ${title} is ticked, but its Done-when check \`${inert(check.command)}\` timed out, so the run is not proven done. Make the check faster or fix what hangs; it runs again on the next turn.`,
				`The Done-when check \`${inert(check.command)}\` timed out.`,
			);
		}
		// A check LitCodex cannot run is handed to the model once; on the next stop the run closes and says so.
		if (check.outcome === "refused" && budget.blocks === 0) {
			return spend(
				"continue",
				block(
					`Every row of ${title} is ticked, but LitCodex cannot run its Done-when line \`${inert(check.command)}\` itself (it runs only one program from ${[...CHECK_PROGRAMS].join(", ")} with plain arguments, \`npx vitest run …\` or \`bash scripts/<name>.sh\`, no shell syntax). Run \`${inert(check.command)}\` yourself once and report its result in one line; if it fails, fix the work or untick the row. The run then closes and says the check was not run by LitCodex.`,
				),
				"block",
			);
		}
		// No answer runs a held step, and a read of a remote changes nothing there: neither keeps a finished run open.
		if (work.steps.some((step) => step.outward && step.held === null && !isRemoteRead(step))) return inbox();
		return complete(
			run,
			work,
			check.command,
			event,
			check.outcome === "refused" ? "refused" : check.outcome === "timeout" ? "timeout" : "ran",
		);
	}
	const released = open.filter(
		(row) => row.blocked !== null && (work.released ?? []).some((entry) => entry.row === row.id),
	);
	if (released.length > 0) {
		const lines = released.map((row) => {
			const ran = (work.released ?? [])
				.filter((entry) => entry.row === row.id)
				.map((entry) => codeSpan(clip(entry.command, 200)));
			return `row ${row.id}. ${clip(inert(row.label.replace(/^F?\d+\.\s*/iu, "")), 120)} (ran ${ran.join(", ")})`;
		});
		return budgeted(
			`The user approved the parked steps and LitCodex ran them for ${lines.join("; ")} of ${title}. For each of these rows, remove its \`BLOCKED:\` line, finish the row and tick it if the step completed it, then go on with the next open row.`,
		);
	}
	const actionable = open.filter((row) => row.blocked === null && row.impossible === null);
	if (actionable.length === 0) {
		if (
			work.steps.length === 0 &&
			(run.work.parked_boundaries ?? []).length === 0 &&
			open.every((row) => row.impossible !== null)
		) {
			if (zero) return endRun();
			if (budget.inbox) return { decision: "silent", stdout: "" };
			const lines = open.map(
				(row) => `- ${row.id}. ${clip(inert(row.label), 120)}: IMPOSSIBLE: ${inert(row.impossible ?? "")}`,
			);
			const text = `LitCodex start-work ${title} cannot go further: every open row is marked impossible.\n${lines.join("\n")}\nType \`lit skip-row\` to tick them as skipped (or \`lit skip-row N\` for one row); the run then closes by itself when its check passes.`;
			const result = spend("impossible", message(text), "inbox");
			return { ...result, decision: "impossible" };
		}
		return inbox();
	}
	// A reply that starts with WAITING-ON-USER: is the answer the continuation asks for, so while a row is BLOCKED or a
	// step is parked it is not asked again; rows nobody marked show in the wrap-up or the end report.
	const waitsOnUser = open.some((row) => row.blocked !== null) || work.steps.length > 0 || parkedBoundaries(run) > 0;
	if (waitsOnUser && event.reply !== undefined && WAITING_REPLY.test(event.reply)) return inbox();
	if (budget.blocks === 0) {
		const extra = autopilotNotes(run, work);
		return spend("continue", block(`${directive()}${extra === "" ? "" : `\n\n${extra}`}`), "block");
	}
	if (budget.blocks === 1) {
		const next = actionable[0];
		// The second nudge for an unchanged row is the last one the budget allows: it offers the mid-run check, once per row.
		const offer = next !== undefined && !(work.crucible_offered ?? []).includes(next.id);
		return spend(
			"continue",
			block(
				`No row changed since the last stop in ${title}. Work the next open row now (${next === undefined ? "" : `${next.id}. ${clip(inert(next.label), 120)}`}). If it waits on something only the user can give, write \`BLOCKED: <reason>\` under it; if no answer can unblock it, write \`IMPOSSIBLE: <reason>\`; then move on to the row after it instead of ending the turn to ask. A reply that must wait on the user starts with \`WAITING-ON-USER:\`.${offer ? CRUCIBLE_OFFER : ""}`,
			),
			"block",
			undefined,
			offer ? next.id : undefined,
		);
	}
	return inbox();
}

function complete(
	run: RunView,
	work: WorkAutopilot,
	command: string | null,
	event: StopEvent,
	unrun: "ran" | "refused" | "timeout" = "ran",
): StopResult {
	const inspected = inspectLifecycleState(run.root);
	if (!inspected.ok) return { decision: "silent", stdout: "" };
	try {
		transitionWork(run.root, {
			action: "complete",
			expectedRevision: inspected.state.revision,
			sessionId: run.sessionId,
			transitionId: `autopilot-complete:${digest(`${run.work.work_id}\0${event.turnId}`)}`,
			workId: run.work.work_id,
			reasonCode: "completed",
			turnId: event.turnId,
		});
	} catch {
		return { decision: "silent", stdout: "" };
	}
	const aside = work.steps;
	// The set-aside steps stay in the run's store, so a closing line that only counts them still points at their text.
	save(run, (current) => ({ ...current, snapshot: null, budget: null, check: null }));
	const checkText =
		command === null
			? "the plan has no Done-when check"
			: unrun === "refused"
				? `its Done-when check \`${inert(command)}\` was not run by LitCodex (it cannot run that line; it was handed to the model once)`
				: unrun === "timeout"
					? "its Done-when check was handed to the user"
					: `\`${inert(command)}\` passed`;
	const timeoutText =
		command !== null && unrun === "timeout"
			? ` The plan's check \`${inert(command)}\` timed out in the stop, so it is not proven here; run it yourself.`
			: "";
	const asideText =
		aside.length === 0
			? ""
			: aside.length <= 3
				? `, and ${aside.length} set-aside step${aside.length === 1 ? "" : "s"} did not run: ${aside.map((step) => codeSpan(step.command)).join(", ")}`
				: `, and ${aside.length} set-aside steps did not run; they are listed in ${inert(autopilotPathFor(run.root))}`;
	const tail = zeroTouchActive(work) ? completionTail(run, work) : "";
	return {
		decision: "done",
		stdout: message(
			`${inert(run.work.plan_name)} is complete: every row is ticked and ${checkText}${asideText}.${timeoutText}${tail}`,
		),
	};
}

/** Closes a zero-touch run that ended by itself. The lifecycle store has no `ended` status, so it records the close as `abandoned`. */
function closeEnded(run: RunView, event: StopEvent): boolean {
	const inspected = inspectLifecycleState(run.root);
	if (!inspected.ok) return false;
	try {
		transitionWork(run.root, {
			action: "cancel",
			expectedRevision: inspected.state.revision,
			sessionId: run.sessionId,
			transitionId: `autopilot-ended:${digest(`${run.work.work_id}\0${event.turnId}`)}`,
			workId: run.work.work_id,
			reasonCode: "user_cancelled",
			turnId: event.turnId,
		});
		return true;
	} catch {
		return false;
	}
}

/** Notes appended to the first continuation of a state: what is parked, the charter, the native goal. */
function autopilotNotes(run: RunView, work: WorkAutopilot): string {
	const notes: string[] = [];
	if (zeroTouchActive(work)) {
		notes.push(
			"This run is zero-touch: LitCodex saved a snapshot of the project first, so any other local call runs. It refuses only forbidden actions (push, publish, tag, version bump, reset, a commit outside the run charter), git history changes, secrets and settings, writes into .git, the state folder or outside the project and temp folders, downloads piped into a shell, and sudo. A refused call is not parked and nobody is asked; it is listed in the end report. Do not stop to ask: when a row cannot be done without a refused call, write `BLOCKED: <reason>` under it and carry on. When nothing more can be done the run ends by itself with that report.",
		);
	}
	if (work.autonomy_note !== undefined) {
		notes.push(`${work.autonomy_note} Tell the user that in one sentence, once.`);
	}
	if (work.steps.length > 0) {
		notes.push(
			`Parked so far (do not run or retry them): ${work.steps
				.slice(0, INBOX_SHOWN)
				.map((step) => codeSpan(clip(step.command, 200)))
				.join("; ")}.`,
		);
	}
	for (const charter of run.facts.charters) {
		notes.push(
			`Run charter: commits on \`${inert(charter.branch)}\` in ${inert(charter.repo)} are allowed once the user consented to this plan by typing start-work; never push.`,
		);
	}
	if (run.facts.nativeGoal) {
		notes.push(
			`The plan opts into the Codex goal (\`goal: native\`). If no goal is active, call create_goal with objective only: ${JSON.stringify(nativeGoalObjective(run))}.`,
		);
	}
	return notes.join("\n\n");
}

/** The native goal's objective: it always ends itself. */
export function nativeGoalObjective(run: Pick<RunView, "work">): string {
	return nativeGoalObjectiveFor(run.work.plan_name);
}

function nativeGoalObjectiveFor(planName: string): string {
	return `Finish the start-work plan ${planName} until every row is ticked and its Done-when check passes, or the latest reply starts with WAITING-ON-USER:, or after 30 turns`;
}

/**
 * `lit cancel` closed this run: empty its inbox (the parked steps of the work, never another work's) and return how
 * many steps it held, plus the native-goal objective the run's plan opted into (`goal: native`), or null. A state file
 * that cannot be written is left as it is; its steps belong to a closed run and never run.
 */
export function clearForCancel(
	root: string,
	work: { readonly workId: string; readonly planName: string; readonly activePlan: string },
): { readonly cleared: number; readonly goal: string | null } {
	let cleared = 0;
	try {
		cleared = updateAutopilot(root, (file) => {
			const current = file.works[work.workId];
			if (current === undefined || current.steps.length === 0) return { next: null, result: 0 };
			return {
				next: withWork(file, work.workId, { ...current, steps: [], snapshot: null, overflow: 0 }),
				result: current.steps.length,
			};
		});
	} catch {
		// A busy or unwritable state file keeps its steps; the closed run never replays them.
	}
	let goal: string | null = null;
	try {
		const plan = resolveCanonicalPlan(root, work.activePlan, false);
		if (readPlanFacts(plan.text).nativeGoal) goal = nativeGoalObjectiveFor(work.planName);
	} catch {
		// A deleted or unreadable plan names no goal; the user can still clear one by hand.
	}
	return { cleared, goal };
}

// ── inbox ───────────────────────────────────────────────────────────────────

export function inboxText(run: RunView, file: AutopilotFile, stuck: readonly string[] = []): string {
	const work = workOf(file, run.work.work_id, `codex:${run.sessionId}`);
	const open = openRows(run.facts);
	const lines: string[] = [`LitCodex start-work ${inert(run.work.plan_name)} needs your answer.`];
	const waiting = open.filter((row) => row.impossible === null);
	const impossible = open.filter((row) => row.impossible !== null);
	let rowsLeft = INBOX_ROWS;
	const rowLines = (rows: readonly PlanRow[], render: (row: PlanRow) => string): void => {
		const listed = rows.slice(0, Math.max(0, rowsLeft));
		rowsLeft -= listed.length;
		for (const row of listed) lines.push(`- ${render(row)}`);
		if (rows.length > listed.length) lines.push(`(${rows.length - listed.length} more rows like these)`);
	};
	if (waiting.length > 0) {
		lines.push("Waiting rows:");
		rowLines(
			waiting,
			(row) => `${rowLine(row)}${row.blocked === null ? "" : `: BLOCKED: ${clip(row.blocked, 200)}`}`,
		);
	}
	if (impossible.length > 0) {
		lines.push("Impossible rows:");
		rowLines(impossible, (row) => `${rowLine(row)}: IMPOSSIBLE: ${clip(row.impossible ?? "", 200)}`);
	}
	const boundaries = run.work.parked_boundaries ?? [];
	if (boundaries.length > 0) {
		lines.push("Path boundaries:");
		for (const entry of boundaries.slice(0, 16)) lines.push(`- ${inert(entry.action)} ${clip(entry.root, 240)}`);
		if (boundaries.length > 16) lines.push(`(${boundaries.length - 16} more path boundaries)`);
	}
	for (const lane of stuck.slice(0, 8))
		lines.push(
			`Lane ${clip(lane, 80)} has sent nothing for 30+ minutes; close it with the host's close_agent or interrupt_agent tool, or, when it is already gone, run \`node ${OWN_CLI} lane-finalize --cwd ${run.root} --session-id ${inert(run.sessionId)} --lane ${clip(lane, 80)}\`.`,
		);
	const split = lines.length;
	const shown = shownSteps(work);
	if (shown.length > 0) {
		lines.push("Parked steps, newest first (an answer runs them in the order they were parked):");
		[...shown].reverse().forEach((step, index) => {
			lines.push(stepLine(step, run.project, index + 1));
		});
	}
	const more = work.steps.filter((step) => step.held === null).length - shown.length;
	if (more > 0) lines.push(`(${more} more parked, not shown here; they are not part of this list)`);
	const held = heldLine(work.steps);
	if (held !== null) lines.push(held);
	if (work.overflow > 0) {
		const n = work.overflow;
		lines.push(
			`The list of commands waiting for your OK was full, so ${n === 1 ? "one more command" : `${n} more commands`} could not be added and did not run; answer this list, then Codex can try ${n === 1 ? "it" : "them"} again.`,
		);
	}
	const answers: string[] = [];
	const hasB = shown.some((step) => step.tier === "B");
	const hasX = shown.some((step) => step.tier === "X");
	if (hasB || boundaries.length > 0)
		answers.push("`lit approve` runs the [B] steps above and grants the path boundaries");
	if (hasX) answers.push("`lit approve x`, typed exactly, runs the [X] steps above");
	if (work.steps.length > 0 || boundaries.length > 0) answers.push("`lit deny` drops every parked step");
	if (work.steps.length > 0)
		answers.push("`lit clear` empties the parked list without refusing anything, so a step can be parked again");
	if (open.some((row) => row.blocked !== null || row.impossible !== null))
		answers.push("`lit skip-row` (or `lit skip-row N`) ticks waiting rows as skipped");
	answers.push("`lit pause` stops this autopilot and `lit resume` restarts it");
	lines.push("Answer with one of:", ...answers.map((item) => `- ${item}`));
	// The parked list and the answers are never cut; only the rows and notes above them give way to the ceiling.
	const head = lines.slice(0, split).join("\n");
	const tail = lines.slice(split).join("\n");
	const room = INBOX_MAX_CHARS - tail.length - 1;
	return `${head.length <= room ? head : `${head.slice(0, Math.max(0, room - 1))}…`}\n${tail}`;
}

function rowLine(row: PlanRow): string {
	return `${row.id}. ${clip(inert(row.label.replace(/^F?\d+\.\s*/iu, "")), 120)}`;
}

/** One numbered list entry; the folder is named only when the step was parked outside the project root. */
function stepLine(step: ParkedStep, project: string, number: number): string {
	const result = step.last_result === undefined ? "" : ` (last try: ${clip(step.last_result, 200)})`;
	return `${number}. [${step.tier}] ${codeSpan(step.command)}${folderNote(step.cwd, project)}${result}`;
}

function folderNote(cwd: string, project: string): string {
	if (cwd === project) return "";
	const rel = relative(project, cwd);
	const inside = rel !== "" && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
	return ` (in ${clip(inside ? rel : cwd, 400)})`;
}

/**
 * Held steps never run from the list, so they are only counted, by reason, on one line; the operand a reason quotes
 * is left out, and every held step's full text stays in the run's store.
 */
function heldLine(steps: readonly ParkedStep[]): string | null {
	const held = steps.filter((step) => step.held !== null);
	if (held.length === 0) return null;
	const counts = new Map<string, number>();
	for (const step of held) {
		const reason = clip((step.held ?? "").replace(/\s*\([^)]*\)/gu, ""), 120);
		counts.set(reason, (counts.get(reason) ?? 0) + 1);
	}
	const reasons = [...counts].slice(0, 3).map(([reason, count]) => `${reason} (${count})`);
	const extra = counts.size > 3 ? `; ${counts.size - 3} more reasons` : "";
	return `${held.length} held step${held.length === 1 ? " is" : "s are"} not on this list and never run from it: ${reasons.join("; ")}${extra}.`;
}

/**
 * The steps one inbox numbers: the newest runnable ones, at most eight per tier, as long as they fit the step budget
 * (measured on the command and the full folder, so it never depends on how the folder is shown), returned in parked
 * order. The list an answer replays is exactly these, so a step that did not fit is never replayed unseen.
 */
function shownSteps(work: WorkAutopilot): readonly ParkedStep[] {
	const shown: ParkedStep[] = [];
	const perTier = { B: 0, X: 0 };
	let used = 0;
	for (const step of [...work.steps].reverse()) {
		if (step.held !== null || perTier[step.tier] >= INBOX_SHOWN) continue;
		const size = codeSpan(step.command).length + clip(step.cwd, 400).length + 24;
		if (used + size > INBOX_STEP_CHARS) break;
		used += size;
		perTier[step.tier] += 1;
		shown.unshift(step);
	}
	return shown;
}

const REF_READS = [
	["for-each-ref", "refs/heads", "refs/tags"],
	["config", "--get-regexp", "^(remote|url|branch|push)\\."],
	["rev-parse", "HEAD"],
	["rev-parse", "--symbolic-full-name", "HEAD"],
];

/** The plain steps of a command, each with the folder it runs in (`cd`, `git -C`), or null when it is more than that. */
function plainSteps(step: Pick<ParkedStep, "command" | "cwd">): { words: readonly string[]; dir: string }[] | null {
	const parsed = parse(step.command);
	if (parsed.held !== null) return null;
	const steps: { words: readonly string[]; dir: string }[] = [];
	let dir = step.cwd;
	for (const segment of parsed.segments) {
		if (segment.writes.length > 0 || segment.reads.length > 0 || segment.words.some((word) => word.flag !== null))
			return null;
		const words = segment.words.map((word) => word.value);
		if (words[0] === "cd" && words.length === 2) dir = resolve(dir, words[1] ?? "");
		else if (words[0] === "git" && words[1] === "-C")
			steps.push({ words: ["git", ...words.slice(3)], dir: resolve(dir, words[2] ?? "") });
		else steps.push({ words, dir });
	}
	return steps;
}

/**
 * What a parked `git push` or `git tag` would send or mark, as a digest of the branches, tags, HEAD and remote settings
 * it uses; null for any other step, whose code or files may have changed since it was shown.
 */
function refsOf(step: Pick<ParkedStep, "command" | "cwd">): string | null {
	const steps = plainSteps(step);
	if (steps === null || steps.length === 0) return null;
	const read: string[] = [];
	for (const { words, dir } of steps) {
		if (words[0] !== "git" || (words[1] !== "push" && words[1] !== "tag")) return null;
		for (const args of REF_READS) {
			const out = spawnSync("git", args, { cwd: dir, encoding: "utf8", timeout: 5_000, windowsHide: true });
			// `git config` ends with 1 when nothing is set.
			if (out.status !== 0 && !(args[0] === "config" && out.status === 1)) return null;
			read.push(out.stdout);
		}
	}
	return digest(read.join("\0"));
}

/** True when the listed steps of a tier are the whole queue and each is a push or a tag that would do what it did then. */
function stillTheList(work: WorkAutopilot, wanted: readonly SnapshotStep[], tier: "B" | "X"): boolean {
	const queue = work.steps.filter((step) => step.tier === tier && step.held === null);
	return (
		queue.length === wanted.length &&
		queue.every((step) => {
			const refs = wanted.find((item) => item.id === step.id)?.refs;
			return refs !== undefined && changedTargets(step).length === 0 && refs === refsOf(step);
		})
	);
}

const FETCH_FLAG = /^(?:--all|--prune|-p|--tags|-t|--no-tags|--quiet|-q|--verbose|-v|--depth=\d+)$/u;

/** True for a command that only reads a remote or a registry: `git fetch` into the tracking branches, `npm view`. */
function isRemoteRead(step: ParkedStep): boolean {
	const steps = plainSteps(step);
	return (
		steps !== null &&
		steps.length > 0 &&
		steps.every(({ words: [program = "", sub = "", ...args] }) =>
			program === "git"
				? sub === "fetch" && args.every((arg) => FETCH_FLAG.test(arg) || /^[\w.][\w./@~^-]*$/u.test(arg))
				: /^(?:npm|pnpm|yarn)$/u.test(program) && /^(?:view|info|show)$/u.test(sub),
		)
	);
}

function snapshotOf(work: WorkAutopilot): Snapshot {
	return {
		list_id: randomUUID(),
		steps: shownSteps(work).map((step) => {
			const refs = refsOf(step);
			return {
				id: step.id,
				command: step.command,
				cwd: step.cwd,
				tier: step.tier,
				...(refs === null ? {} : { refs }),
			};
		}),
		parked_ids: work.steps.map((step) => step.id),
		shown_at: new Date().toISOString(),
	};
}

// ── typed answers ───────────────────────────────────────────────────────────

export type RunWord =
	| { readonly kind: "approve" }
	| { readonly kind: "approve-x" }
	| { readonly kind: "approve-x-inexact" }
	| { readonly kind: "deny" }
	| { readonly kind: "clear" }
	| { readonly kind: "cancel" }
	| { readonly kind: "skip-row"; readonly row: string | null }
	| { readonly kind: "pause" }
	| { readonly kind: "resume" };

/** The whole typed prompt as a run answer, or null. Only a typed prompt event may carry one. */
export function parseRunWord(prompt: string): RunWord | null {
	if (prompt.length > 512) return null;
	if (/^lit (?:approve|승인) [xX]$/u.test(prompt)) return { kind: "approve-x" };
	const trimmed = prompt.trim();
	if (/^lit\s+(?:approve|승인)\s+x$/iu.test(trimmed) || /\blit\s+(?:approve|승인)\s+x\b/iu.test(prompt)) {
		return { kind: "approve-x-inexact" };
	}
	const match = trimmed.match(
		/^lit[ \t]+(approve|승인|deny|거절|clear|비우기|cancel|취소|pause|멈춤|일시정지|resume|재개|skip-row)(?:[ \t]+(F?\d+))?$/u,
	);
	if (match === null) return null;
	const word = match[1] ?? "";
	const row = match[2] ?? null;
	if (word === "skip-row") return { kind: "skip-row", row };
	if (row !== null) return null;
	if (word === "approve" || word === "승인") return { kind: "approve" };
	if (word === "deny" || word === "거절") return { kind: "deny" };
	if (word === "clear" || word === "비우기") return { kind: "clear" };
	if (word === "cancel" || word === "취소") return { kind: "cancel" };
	if (word === "pause" || word === "멈춤" || word === "일시정지") return { kind: "pause" };
	return { kind: "resume" };
}

const PLAIN_PAUSE =
	/^(?:pause|stop|stop here|hold on|wait|잠깐(?:만(?:요)?)?|멈춰(?:줘|요)?|그만(?:해)?|일시정지)[\s.!~]*$/iu;
const PLAIN_RESUME = /^(?:resume|continue|계속(?:해|해줘)?|재개)[\s.!~]*$/iu;

/**
 * A whole prompt that is only a pause or resume word, without `lit`. It steers an active run: a pause word one that is
 * running, a resume word one that is paused. Anywhere else it is ordinary text.
 */
export function plainRunWord(prompt: string, run: RunView): RunWord | null {
	const text = prompt.trim();
	const paused = workOf(readAutopilot(run.root), run.work.work_id, `codex:${run.sessionId}`).paused;
	if (!paused && PLAIN_PAUSE.test(text)) return { kind: "pause" };
	return paused && PLAIN_RESUME.test(text) ? { kind: "resume" } : null;
}

export interface ReplayReport {
	readonly ran: readonly {
		readonly step: ParkedStep;
		readonly ok: boolean;
		readonly tail: string;
		readonly note: string;
	}[];
	readonly skipped: readonly { readonly step: ParkedStep; readonly reason: string }[];
	/** Steps of the answered tier on the list the user saw. */
	readonly listed: number;
	readonly drew: boolean;
	/** The stored list no longer matched the digest the hook sealed when it showed it; nothing ran. */
	readonly tampered: boolean;
	/** Runnable steps of the answered tier parked, or parked again changed, after the list was drawn; when there are any, nothing ran. */
	readonly newer: readonly ParkedStep[];
	/** The list was drawn more than `LIST_FRESH_MS` ago (or carries no time) and may have changed: nothing ran and it was drawn again. */
	readonly old: boolean;
	/** Listed steps dropped unrun because a file they name changed after they parked, with those files. */
	readonly dropped: readonly { readonly step: ParkedStep; readonly files: readonly string[] }[];
	/** The run record could not be saved: before any step ran (so nothing ran), or after the steps ran. */
	readonly unsaved: "before" | "after" | null;
	/** The run was ended while its steps ran, for example from another session: no later step started, none is parked. */
	readonly ended: boolean;
}

/** True once this run is closed, or its lifecycle record can no longer be read. */
function runEnded(run: RunView): boolean {
	const inspected = inspectLifecycleState(run.root);
	if (!inspected.ok) return true;
	const status = inspected.state.works[run.work.work_id]?.status;
	return status !== "active" && status !== "paused";
}

/**
 * Replay the snapshot's steps of one tier, in the order they were parked, each in its stored folder, within the
 * budget. A runnable step of that tier parked after the list was drawn stops the answer: nothing runs and the list is
 * drawn again. Every listed step is then judged before any runs: one whose named file changed since it parked is
 * dropped unrun, so a file an earlier step of the same list changes never makes a later one stale. Each step is
 * checked again first (protected paths, its tier, its folder); a held, changed or moved step stays parked. A list drawn
 * more than `LIST_FRESH_MS` ago runs nothing and is drawn again, unless it is `stillTheList`. A failure stops only the later steps parked in the same
 * Codex turn (a sequence such as `git add` then `git commit`), which stay parked; steps of other turns still run.
 * The listed steps leave the saved record before any of them runs, and nothing runs when that save fails, so a step runs
 * once at most; the ones that did not run or failed are put back afterwards, when the list is drawn again and becomes the
 * next snapshot.
 */
export function replaySnapshot(run: RunView, tier: "B" | "X", options: AutopilotOptions = {}): ReplayReport {
	const env = options.env ?? process.env;
	const file = readAutopilot(run.root);
	const work = workOf(file, run.work.work_id, `codex:${run.sessionId}`);
	const snapshot = work.snapshot;
	const order = new Map(work.steps.map((step, index) => [step.id, index]));
	const wanted = (snapshot?.steps.filter((item) => item.tier === tier) ?? []).sort(
		(a, b) => (order.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.id) ?? Number.MAX_SAFE_INTEGER),
	);
	const empty = { ran: [], skipped: [], newer: [], dropped: [], old: false, unsaved: null, ended: false };
	if (snapshot === null || wanted.length === 0) {
		redraw(run);
		return { ...empty, listed: 0, drew: true, tampered: false };
	}
	if (!snapshotSealed(run.root, run.work.work_id, snapshot)) {
		// The list in the run state is not the one the hook showed the user: run nothing, show a fresh list instead.
		redraw(run);
		return { ...empty, listed: wanted.length, drew: true, tampered: true };
	}
	// A list shown long ago is shown again, not run, unless every step in it would still do what it did then.
	const now = options.now?.() ?? Date.now();
	if (!(now - Date.parse(snapshot.shown_at ?? "") <= LIST_FRESH_MS) && !stillTheList(work, wanted, tier)) {
		redraw(run);
		return { ...empty, old: true, listed: wanted.length, drew: true, tampered: false };
	}
	if (snapshot.parked_ids !== undefined) {
		const known = new Set(snapshot.parked_ids);
		const newer = work.steps.filter(
			(step) =>
				step.tier === tier &&
				step.held === null &&
				(!known.has(step.id) || (step.renewed_at ?? "") >= (snapshot.shown_at ?? "~")),
		);
		if (newer.length > 0) {
			redraw(run);
			return { ...empty, newer, listed: wanted.length, drew: true, tampered: false };
		}
	}
	const stale = new Map<string, readonly string[]>();
	for (const shown of wanted) {
		const step = work.steps.find((item) => item.id === shown.id);
		const changed = step === undefined ? [] : changedTargets(step);
		if (changed.length > 0)
			stale.set(
				shown.id,
				changed.map((target) => target.path),
			);
	}
	const wantedIds = new Set(wanted.map((step) => step.id));
	let mine = false;
	const taken = save(run, (current) => {
		// Another answer to the same list may have taken its steps first.
		mine = current.snapshot?.list_id === snapshot.list_id;
		if (!mine) return current;
		return { ...current, steps: current.steps.filter((step) => !wantedIds.has(step.id)), snapshot: null };
	});
	if (!taken || !mine) return { ...empty, listed: wanted.length, drew: false, tampered: false, unsaved: "before" };
	const dropped: Array<{ step: ParkedStep; files: readonly string[] }> = [];
	const budgetMs = Math.min(
		REPLAY_BUDGET_MS,
		positive(env["LITCODEX_START_WORK_REPLAY_BUDGET_MS"]) ?? REPLAY_BUDGET_MS,
	);
	const deadline = Date.now() + budgetMs;
	const ran: Array<{ step: ParkedStep; ok: boolean; tail: string; note: string }> = [];
	const skipped: Array<{ step: ParkedStep; reason: string }> = [];
	const results = new Map<string, string | null>();
	const failedTurns = new Set<string | null>();
	let ended = false;
	for (const shown of wanted) {
		// A cancel typed in another session does not wait for this answer, so the run is read again before each step.
		if (runEnded(run)) break;
		const step = work.steps.find((item) => item.id === shown.id);
		if (step === undefined || step.command !== shown.command || step.cwd !== shown.cwd || step.tier !== shown.tier)
			continue;
		const files = stale.get(step.id);
		if (files !== undefined) {
			// Dropped from the list: the step the user approved is not the one that parked.
			dropped.push({ step, files });
			results.set(step.id, null);
			continue;
		}
		if (failedTurns.has(step.turn ?? null)) {
			skipped.push({ step, reason: "an earlier step parked in the same turn failed" });
			continue;
		}
		const recheck = recheckStep(run, step, file, env);
		if (recheck !== null) {
			skipped.push({ step, reason: recheck });
			results.set(step.id, `not run: ${recheck}`);
			continue;
		}
		// A step that timed out on an earlier answer would take the whole budget again and starve the steps behind it.
		if (step.last_result === "timed out") {
			skipped.push({ step, reason: "it timed out on an earlier answer; run it yourself" });
			continue;
		}
		const left = deadline - Date.now();
		if (left <= 0) {
			skipped.push({ step, reason: "the replay budget ran out" });
			continue;
		}
		const shell = posixShell(env);
		if (shell === null) {
			ran.push({ step, ok: false, tail: "", note: "no POSIX sh found (install Git for Windows)" });
			results.set(step.id, "no POSIX sh found");
			failedTurns.add(step.turn ?? null);
			continue;
		}
		const limits = { cwd: step.cwd, env, timeout: left, maxBuffer: 1_000_000 };
		const child = runWithLimit(shell, ["-c", step.command], limits);
		const tail = `${child.stdout ?? ""}${child.stderr ?? ""}`.slice(-OUTPUT_TAIL);
		const timedOut = child.error !== undefined && (child.error as NodeJS.ErrnoException).code === "ETIMEDOUT";
		if (timedOut || (child.signal !== null && child.status === null)) {
			ran.push({ step, ok: false, tail, note: "timed out" });
			results.set(step.id, "timed out");
			failedTurns.add(step.turn ?? null);
			continue;
		}
		const ok = child.status === 0;
		ran.push({ step, ok, tail, note: ok ? "ran" : `exited ${child.status ?? "?"}` });
		results.set(step.id, ok ? null : `exited ${child.status ?? "?"}`);
		if (!ok) failedTurns.add(step.turn ?? null);
	}
	let drawn: Snapshot | null = null;
	const kept = work.steps
		.filter((step) => wantedIds.has(step.id) && results.get(step.id) !== null)
		.map((step) => {
			const result = results.get(step.id);
			return result === undefined || result === null ? step : { ...step, last_result: result };
		});
	const stored = save(run, (current) => {
		// A closed run takes no step back.
		ended = runEnded(run);
		if (ended) return current;
		// What did not run goes back to its place, unless the same call was parked again meanwhile.
		const back = kept.filter(
			(step) => !current.steps.some((item) => item.command === step.command && item.cwd === step.cwd),
		);
		const place = (step: ParkedStep): number => order.get(step.id) ?? Number.MAX_SAFE_INTEGER;
		const steps = [...back, ...current.steps].sort((a, b) => place(a) - place(b));
		const freed = ran
			.filter((item) => item.ok)
			.map((item) => ({ row: stepRow(item.step, run.facts), command: item.step.command }))
			.filter((item): item is { row: string; command: string } => item.row !== null);
		const released = [...(current.released ?? []), ...freed].slice(-32);
		// Steps that ran leave the list; once there is room again, the overflow count starts over.
		const overflow = kept.length < wanted.length ? 0 : current.overflow;
		const next = { ...current, steps, released, overflow };
		drawn = snapshotOf(next);
		return { ...next, snapshot: drawn };
	});
	if (stored && drawn !== null) sealSnapshot(run.root, run.work.work_id, drawn);
	return {
		...empty,
		ran,
		skipped,
		dropped,
		listed: wanted.length,
		drew: stored,
		tampered: false,
		unsaved: stored ? null : "after",
		ended: ended || runEnded(run),
	};
}

/** Draw the next list from what is parked now, store it and seal its digest. */
function redraw(run: RunView): void {
	let drawn: Snapshot | null = null;
	save(run, (current) => {
		drawn = snapshotOf(current);
		return { ...current, snapshot: drawn };
	});
	if (drawn !== null) sealSnapshot(run.root, run.work.work_id, drawn);
}

interface RunLimits {
	readonly cwd: string;
	readonly env: NodeJS.ProcessEnv;
	readonly timeout: number;
	readonly maxBuffer: number;
}

/** What the Windows runner may take past the limit to end the tree; the hooks' 60 s still hold it. */
const RUNNER_GRACE_MS = 5_000;

/**
 * `node -e` code that runs a program on Windows and ends its whole tree at the limit. It has to happen while the
 * program still runs, since Windows finds children only through a living parent. Git's sh breaks that chain when it
 * starts another program of its own, so those are found by a mark in their environment. The runner exits as the program
 * did; when there is no exit code to pass on, file 3 gets the error code.
 */
const WINDOWS_RUNNER = `
const { spawn, spawnSync } = require("node:child_process");
const [, limit, shell, file, ...args] = process.argv;
const hidden = { windowsHide: true, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] };
const mark = "litcodex-" + process.pid + "-" + Date.now();
const end = (code) => {
	require("node:fs").writeSync(3, code);
	process.exit(1);
};
const marked = () => {
	const list = "for f in $(/usr/bin/grep -lsF " + mark + " /proc/[0-9]*/environ); do read -r pid < \\"\${f%environ}winpid\\" && echo $pid; done";
	return shell === "" ? [] : (spawnSync(shell, ["-c", list], hidden).stdout ?? "").split(/\\s+/).filter(Boolean);
};
try {
	const env = { ...process.env, LITCODEX_RUN_MARK: mark };
	const child = spawn(file, args, { env, windowsHide: true, stdio: ["ignore", "inherit", "inherit"] });
	child.on("error", (error) => end(error.code));
	child.on("exit", (status) => process.exit(status ?? 1));
	setTimeout(() => {
		let pids = [String(child.pid), ...marked()];
		for (let round = 0; round < 3 && pids.length > 0; round += 1) {
			const named = pids.flatMap((pid) => ["/pid", pid]);
			spawnSync(process.env.SystemRoot + "\\\\System32\\\\taskkill.exe", [...named, "/t", "/f"], hidden);
			pids = marked();
		}
		end("ETIMEDOUT");
	}, Number(limit));
} catch (error) {
	end(error.code);
}
`;

/** Run a program to its end or its limit, as spawnSync does, and at the limit end everything it started as well. */
export function runWithLimit(
	file: string,
	args: readonly string[],
	limits: RunLimits,
	platform: NodeJS.Platform = process.platform,
): SpawnSyncReturns<string> {
	// Node's spawnSync honours `detached` (the child leads a new process group) though its types leave the option out.
	const options: SpawnSyncOptionsWithStringEncoding & { readonly detached: boolean } = {
		...limits,
		killSignal: "SIGKILL",
		// On Windows a detached child opens a console window of its own, and there is no process group to kill.
		detached: platform !== "win32",
		windowsHide: true,
		stdio: ["ignore", "pipe", "pipe"],
		encoding: "utf8",
	};
	if (platform !== "win32") {
		const child = spawnSync(file, args, options);
		if ((child.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT") killGroup(child.pid);
		return child;
	}
	const runner = ["-e", WINDOWS_RUNNER, "--", String(limits.timeout), posixShell(limits.env) ?? "", file, ...args];
	const child = spawnSync(process.execPath, runner, {
		...options,
		timeout: limits.timeout + RUNNER_GRACE_MS,
		stdio: ["ignore", "pipe", "pipe", "pipe"],
	});
	const code = (child.error as NodeJS.ErrnoException | undefined)?.code ?? child.output?.[3];
	if (!code) return child;
	return { ...child, status: null, error: Object.assign(new Error(`spawnSync ${file} ${code}`), { code }) };
}

/**
 * The POSIX shell an approved step replays in, since the guard read it as one: `/bin/sh`, or on Windows the `sh.exe`
 * on PATH or the one Git for Windows ships beside `git.exe` (never WSL's `bash.exe`, which runs in another file
 * system). Null when Windows has none.
 */
function posixShell(env: NodeJS.ProcessEnv): string | null {
	if (process.platform !== "win32") return "/bin/sh";
	const isFile = (path: string): boolean => {
		try {
			return lstatSync(path).isFile();
		} catch {
			return false;
		}
	};
	const path = Object.entries(env).find(([key]) => key.toUpperCase() === "PATH")?.[1] ?? "";
	for (const dir of path.split(";").filter(Boolean)) {
		if (isFile(join(dir, "sh.exe"))) return join(dir, "sh.exe");
		if (!isFile(join(dir, "git.exe"))) continue;
		const found = [join(dir, "..", "bin", "sh.exe"), join(dir, "..", "usr", "bin", "sh.exe")].find(isFile);
		if (found !== undefined) return found;
	}
	return null;
}

/** After a timeout, kill what the step left running in its own process group. */
function killGroup(pid: number | undefined): void {
	if (pid === undefined || pid <= 0) return;
	try {
		process.kill(-pid, "SIGKILL");
	} catch {
		// The group is already gone.
	}
}

function recheckStep(run: RunView, step: ParkedStep, file: AutopilotFile, env: NodeJS.ProcessEnv): string | null {
	if (step.held !== null) return `held: ${step.held}`;
	let real: string;
	try {
		if (!lstatSync(step.cwd).isDirectory()) return "its folder is gone";
		real = realpathSync(step.cwd);
	} catch {
		return "its folder is gone";
	}
	if (real !== step.cwd) return "its folder now resolves somewhere else";
	if (!within(run.project, real) && !run.roots.some((root) => within(root, real)))
		return "its folder left the run's grants";
	const tier = parkedTier(step.command, shellContextFor(run, step.cwd, file, env));
	if (tier.kind === "refused") return `it is now refused (${tier.reason})`;
	if (tier.held !== null) return `it cannot be checked now (${tier.held})`;
	if (tier.tier !== step.tier) return `its tier is now ${tier.tier}, not ${step.tier}`;
	return null;
}

/** `lit deny`: drop every parked step and refuse those exact commands for the rest of the run. */
export function denySteps(run: RunView): readonly ParkedStep[] {
	let dropped: readonly ParkedStep[] = [];
	save(run, (current) => {
		dropped = current.steps;
		const refused = [
			...current.refused,
			...current.steps.map((step) => ({ command: step.command, cwd: step.cwd })),
		].slice(-64);
		return { ...current, steps: [], snapshot: null, refused, overflow: 0 };
	});
	sealRefusals(run.root, run.work.work_id, dropped);
	return dropped;
}

/**
 * `lit clear`: drop every parked step, held ones too, and refuse none of them, so the same command may be parked again.
 * The run's path boundaries stay for `lit approve` or `lit deny`.
 */
export function clearSteps(run: RunView): readonly ParkedStep[] {
	let dropped: readonly ParkedStep[] = [];
	save(run, (current) => {
		dropped = current.steps;
		return { ...current, steps: [], snapshot: null, overflow: 0 };
	});
	return dropped;
}

/** `lit skip-row [N]`: tick BLOCKED/IMPOSSIBLE rows as skipped and drop the steps parked under them only. */
export function skipRowsOf(
	run: RunView,
	only: string | null,
): { readonly ids: readonly string[]; readonly dropped: number } {
	const { text, ids } = skipRows(run.plan.text, only);
	if (ids.length === 0) return { ids, dropped: 0 };
	const temp = join(dirname(run.plan.absolutePath), `.${randomUUID()}.tmp`);
	writeFileSync(temp, text, { flag: "wx", mode: 0o600 });
	renameSync(temp, run.plan.absolutePath);
	let dropped = 0;
	const skipped = new Set(ids.map((id) => id.toLowerCase()));
	save(run, (current) => {
		const steps = current.steps.filter((step) => {
			const row = stepRow(step, run.facts);
			return row === null || !skipped.has(row.toLowerCase());
		});
		dropped = current.steps.length - steps.length;
		return { ...current, steps, snapshot: null, overflow: dropped > 0 ? 0 : current.overflow };
	});
	return { ids, dropped };
}

export function setPaused(run: RunView, paused: boolean): void {
	save(run, (current) => ({ ...current, paused, budget: null }));
}

/**
 * Remember that the user typed start-work, for the one plan it selects: the plan the prompt names, else this
 * session's run, else the only plan in `.litcodex/plans/`. It binds that plan's `Run charter:` lines and its Done-when
 * line as they stand; a charter added later is not consented. Returns the consented plan and its charters (shown to
 * the user), or null when no single plan was selected, in which case nothing is consented.
 */
export function recordStartConsent(
	root: string,
	sessionId: string,
	at: string,
	selector: string | null = null,
): {
	readonly plan: string;
	readonly charters: readonly { branch: string; repo: string }[];
	readonly scopeRoots: readonly PlanFacts["scopeRoots"][number][];
} | null {
	const plan = selectedPlan(root, sessionId, selector);
	if (plan === null) return null;
	let facts: PlanFacts;
	try {
		const path = join(root, plan);
		if (!lstatSync(path).isFile()) return null;
		facts = readPlanFacts(readFileSync(path, "utf8"));
	} catch {
		return null;
	}
	const plans = { [plan]: facts.charterDigest };
	const key = `codex:${sessionId}`;
	if (!writeSeal(root, `consent:${key}`, (record) => ({ ...record, consent: consentDigest(plans, at) }))) return null;
	pinCheck(root, checkKey(sessionId, plan), facts.check);
	updateAutopilot(root, (file) => ({
		next: { ...file, consents: { ...file.consents, [key]: { plans, at } } },
		result: undefined,
	}));
	return { plan, charters: facts.charters, scopeRoots: facts.scopeRoots };
}

/** Plan files in `.litcodex/plans/` with at least one unticked row, sorted by name; [] when there is no folder. */
export function openPlanNames(root: string): string[] {
	let names: string[];
	try {
		names = readdirSync(join(root, ".litcodex", "plans"))
			.filter((name) => name.endsWith(".md"))
			.slice(0, 256);
	} catch {
		return [];
	}
	return names
		.filter((name) => {
			try {
				const path = join(root, ".litcodex", "plans", name);
				return lstatSync(path).isFile() && /^- \[ \] /mu.test(readFileSync(path, "utf8"));
			} catch {
				return false;
			}
		})
		.sort();
}

/** The plan file (`.litcodex/plans/<name>.md`) a typed start-work selects, or null when none exists or none is chosen. */
export function selectedPlan(root: string, sessionId: string, selector: string | null): string | null {
	let names: string[];
	try {
		names = readdirSync(join(root, ".litcodex", "plans"))
			.filter((name) => name.endsWith(".md"))
			.slice(0, 256);
	} catch {
		return null;
	}
	if (selector !== null) {
		const wanted = basename(selector.trim()).replace(/\.md$/u, "");
		const match = names.find((name) => name.replace(/\.md$/u, "") === wanted);
		return match === undefined ? null : `.litcodex/plans/${match}`;
	}
	const run = loadRun(root, sessionId, ["active", "paused"]);
	if (run !== null) return run.plan.relativePath;
	// With no plan named, only the one open plan is the plan; several open plans are never guessed between.
	const open = openPlanNames(root);
	return open.length === 1 ? `.litcodex/plans/${open[0]}` : null;
}

// ── Done-when check ─────────────────────────────────────────────────────────

type CheckOutcome =
	| { readonly outcome: "pass"; readonly command: string | null }
	| { readonly outcome: "fail" | "timeout" | "refused"; readonly command: string; readonly detail: string };

function runCheck(
	run: RunView,
	state: string,
	turn: string,
	work: WorkAutopilot,
	env: NodeJS.ProcessEnv,
): CheckOutcome {
	const command = run.facts.check;
	if (command === null) return { outcome: "pass", command: null };
	const argv = checkArgv(command);
	if (argv === null) {
		// A line LitCodex will not run is a check that did not pass: the run stays open for a later typed start.
		save(run, (current) => ({ ...current, check: { state, turn, outcome: "fail" } }));
		return { outcome: "refused", command, detail: "is not an allowlisted check" };
	}
	if (work.check?.outcome === "timeout" && work.check.state === state && work.check.turn === turn) {
		return { outcome: "timeout", command, detail: "timed out" };
	}
	const cap = Math.min(CHECK_CAP_MS, positive(env["LITCODEX_START_WORK_CHECK_TIMEOUT_MS"]) ?? CHECK_CAP_MS);
	const start = checkStart(argv);
	const limits = { cwd: run.project, env, timeout: cap, maxBuffer: 4_000_000 };
	const child = runWithLimit(start[0] ?? "", start.slice(1), limits);
	const timedOut = child.error !== undefined && (child.error as NodeJS.ErrnoException).code === "ETIMEDOUT";
	if (timedOut) {
		save(run, (current) => ({ ...current, check: { state, turn, outcome: "timeout" } }));
		return { outcome: "timeout", command, detail: "timed out" };
	}
	const failed = (detail: string): CheckOutcome => {
		// A check that did not pass stays on record, so a later typed start knows the run is not finished.
		save(run, (current) => ({ ...current, check: { state, turn, outcome: "fail" } }));
		return { outcome: "fail", command, detail };
	};
	if (child.error !== undefined) return failed(`could not start (${child.error.message})`);
	if (child.status === 0) {
		if (work.check !== null) save(run, (current) => ({ ...current, check: null }));
		return { outcome: "pass", command };
	}
	return failed(`exited ${child.status ?? `on ${child.signal ?? "a signal"}`}`);
}

/** How a check starts here: npm and its like are `.cmd` files on Windows, which only cmd.exe starts. */
export function checkStart(argv: readonly string[], platform: NodeJS.Platform = process.platform): readonly string[] {
	const plain = argv.slice(1).every((word) => /^[\w./:=@,+-]+$/u.test(word));
	if (platform !== "win32" || !plain || !/^(?:npm|npx|pnpm|yarn)$/u.test(argv[0] ?? "")) return argv;
	return ["cmd.exe", "/d", "/s", "/c", argv.join(" ")];
}

/** One program from the allowlist with plain arguments, or null. Only `checkStart` puts a shell before it. */
export function checkArgv(command: string): string[] | null {
	if (/[;|&$`<>(){}\\'"*?[\]~\n\r\t]/u.test(command)) return null;
	const argv = command.trim().split(/ +/u);
	const program = argv[0];
	if (program === undefined) return null;
	if (inlineCode(argv)) return null;
	return CHECK_PROGRAMS.has(program) || CHECK_SHAPES.some((shape) => shape.test(command.trim())) ? argv : null;
}

const INTERPRETER_CHECKS = new Set(["node", "python", "python3", "deno", "bun"]);

/** Inline code (`-c`, `-e`, `--eval`, `deno eval`) or a module other than a test runner (`-m http.server`). */
function inlineCode(argv: readonly string[]): boolean {
	if (!INTERPRETER_CHECKS.has(argv[0] ?? "")) return false;
	if (argv[0] === "deno" && argv[1] === "eval") return true;
	return argv.some(
		(word, index) =>
			/^-(?:c|e|p|-eval|-print)$/u.test(word) ||
			(word === "-m" && !["pytest", "unittest"].includes(argv[index + 1] ?? "")),
	);
}

// ── plan state, lanes ───────────────────────────────────────────────────────

/** What counts as progress: row ticks and notes, parked steps, parked path boundaries and stuck lanes. */
export function planState(
	facts: PlanFacts,
	work: WorkAutopilot,
	stuck: readonly string[],
	boundaries: readonly string[] = [],
): string {
	const rows = facts.rows.map((row) => [
		row.id,
		row.done ? 1 : 0,
		row.blocked === null ? 0 : 1,
		row.impossible === null ? 0 : 1,
	]);
	const steps = work.steps.map((step) => step.id).sort();
	return digest(JSON.stringify({ rows, steps, stuck: [...stuck].sort(), boundaries: [...boundaries].sort() }));
}

/**
 * Why a run whose rows are all ticked is still live: a lane of its session is at work (or has not reported for a
 * while), or its last Done-when check failed or timed out. Null when nothing says so.
 */
export function finishedRunBlocker(root: string, cwd: string, work: WorkStateEntry, now = Date.now()): string | null {
	const owner = work.session_ids.find((id) => id.startsWith("codex:"));
	if (owner === undefined) return "no owner";
	const sessionId = owner.slice("codex:".length);
	const lanes = readLaneStates(root, cwd, sessionId, now);
	if (lanes.running.length > 0 || lanes.stuck.length > 0) return "a lane is still at work";
	if (workOf(readAutopilot(root), work.work_id, owner).check !== null) return "its Done-when check did not pass";
	return null;
}

function readLaneStates(
	root: string,
	cwd: string,
	sessionId: string,
	now: number,
): { readonly running: readonly string[]; readonly stuck: readonly string[] } {
	const running: string[] = [];
	const stuck: string[] = [];
	const id = laneSessionDir(sessionId);
	if (id === null) return { running, stuck };
	for (const base of new Set([root, cwd])) {
		const dir = join(base, ".litcodex", "lane-state", id);
		let names: string[] = [];
		try {
			if (!lstatSync(dir).isDirectory()) continue;
			names = readdirSync(dir);
		} catch {
			continue;
		}
		for (const name of names) {
			const match = /^lane-(.+)\.json$/u.exec(name);
			if (match?.[1] === undefined) continue;
			try {
				const record = JSON.parse(readFileSync(join(dir, name), "utf8")) as Record<string, unknown>;
				if (record["started"] !== true || typeof record["at"] !== "number") continue;
				const label = typeof record["name"] === "string" ? record["name"] : match[1];
				if (now - record["at"] <= LANE_RUNNING_MS) running.push(label);
				else if (now - record["at"] <= 24 * 60 * 60 * 1000) stuck.push(label);
			} catch {
				// A lane file being rewritten is read on the next turn-end.
			}
		}
	}
	return { running, stuck };
}

/** This package's CLI, named in the inbox's close command for a stale lane. */
const OWN_CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");

/**
 * Close one helper lane that lost its stop event: only for the session that owns the active run in `cwd`, and only a
 * lane recorded for that session (by its file id or its display name). The lane record is removed, as its stop would.
 */
export function finalizeLane(
	cwd: string,
	sessionId: string,
	lane: string,
): { readonly ok: true; readonly lane: string } | { readonly ok: false; readonly reason: string } {
	const run = loadRun(cwd, sessionId);
	if (run === null) return { ok: false, reason: "this session owns no active start-work run here" };
	const id = laneSessionDir(run.sessionId);
	if (id === null) return { ok: false, reason: "the run's session has no lane folder" };
	for (const base of new Set([run.root, run.project])) {
		const dir = join(base, ".litcodex", "lane-state", id);
		let names: string[];
		try {
			if (!lstatSync(dir).isDirectory()) continue;
			names = readdirSync(dir);
		} catch {
			continue;
		}
		for (const name of names) {
			const match = /^lane-(.+)\.json$/u.exec(name);
			if (match?.[1] === undefined) continue;
			const file = join(dir, name);
			let label = match[1];
			try {
				if (!lstatSync(file).isFile()) continue;
				const record = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
				if (typeof record["name"] === "string") label = record["name"];
			} catch {
				// An unreadable record still closes by its file id.
			}
			if (lane !== match[1] && lane !== label) continue;
			unlinkSync(file);
			return { ok: true, lane: label };
		}
	}
	return { ok: false, reason: `no lane named ${clip(lane, 80)} is recorded for this run` };
}

/** The folder name lit-loop gives a session's lane records. */
function laneSessionDir(sessionId: string): string | null {
	const trimmed = sessionId.trim();
	if (trimmed.length === 0) return null;
	const parts = trimmed.split(/[\\/]+/u).filter((part) => part !== "" && part !== "." && part !== "..");
	const joined = parts.length > 0 ? parts.join("-") : trimmed;
	const cleaned = joined
		.replace(/[^A-Za-z0-9._-]+/gu, "-")
		.replace(/-+/gu, "-")
		.replace(/^\.+/u, "")
		.replace(/^[.-]+/u, "")
		.replace(/[.-]+$/u, "");
	return cleaned.length === 0 ? null : cleaned;
}

// ── helpers ─────────────────────────────────────────────────────────────────

/** Whether the change was stored. */
function save(run: RunView, change: (work: WorkAutopilot) => WorkAutopilot): boolean {
	try {
		updateAutopilot(run.root, (file) => {
			const before = file.works[run.work.work_id] ?? emptyWork(`codex:${run.sessionId}`);
			return { next: withWork(file, run.work.work_id, change(before)), result: undefined };
		});
		return true;
	} catch {
		// A busy or unwritable state file never breaks the host turn; the next turn-end reads it again.
		return false;
	}
}

function block(reason: string): string {
	return JSON.stringify({ decision: "block", reason });
}

function message(text: string): string {
	return JSON.stringify({ systemMessage: text });
}

/** A code span long enough for any backticks inside, with control characters written as escapes. */
export function codeSpan(command: string): string {
	const text = command.replace(/[\u0000-\u001f\u007f\p{Zl}\p{Zp}]/gu, (character) => {
		if (character === "\n") return "\\n";
		if (character === "\t") return "\\t";
		if (character === "\r") return "\\r";
		return `\\u{${(character.codePointAt(0) ?? 0).toString(16)}}`;
	});
	const longest = Math.max(0, ...[...text.matchAll(/`+/gu)].map((match) => match[0].length));
	const safe = inert(text);
	const fence = "`".repeat(longest + 1);
	const pad = safe.startsWith("`") || safe.endsWith("`") ? " " : "";
	return `${fence}${pad}${safe}${pad}${fence}`;
}

/** Control characters become spaces; a lone surrogate is dropped, since half a character makes Codex refuse the output. */
function inert(text: string): string {
	return text
		.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ")
		.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/gu, "");
}

function clip(text: string, max: number): string {
	const flat = inert(text);
	return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`;
}

function positive(value: string | undefined): number | null {
	if (value === undefined) return null;
	const parsed = Number(value);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function digest(value: string): string {
	return createHash("sha256").update(value).digest("hex").slice(0, 32);
}

function canonical(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		return resolve(path);
	}
}

function within(root: string, path: string): boolean {
	const rel = relative(canonical(root), path);
	return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}
