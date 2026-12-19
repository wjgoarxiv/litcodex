// src/rewind-journey.ts — the journey map's records: `lit adhd recap` draws where the work stands as one route.
// Finished plans become stations in date order, the route turns dotted at what runs now and ends at the north star.
// `buildJourney` is pure (records in, journey out); `collectJourney` reads this folder's plans, start-work state and
// HANDOFF note, plus the unpushed commits of the worktrees the note names. Every count comes from a record, a gauge
// appears only when both of its numbers are recorded, and anything not on record stays unknown. Plan titles and
// HANDOFF lines stay as recorded: a plan's `Summary-ko:` line is its Korean summary, and nothing is translated here.

import { existsSync, lstatSync } from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import { clean } from "./control-chars.js";
import { plainDirsOrMissing, readSmallJson } from "./live-step.js";
import {
	DEFAULT_SINCE_MS,
	type GitRunner,
	gitCount,
	handoffText,
	lastQuestion,
	parkedCount,
	plansOf,
	type RewindResult,
	runGit,
	type ScannedPlan,
	snippet,
	worktreesOf,
} from "./rewind.js";
import { type HandoffJourney, type HandoffStep, type NorthStar, parseHandoffJourney } from "./rewind-journey-read.js";
import { makeRedactor } from "./rewind-redact.js";
import { readStack } from "./workflow-stack.js";

const DAY_MS = 86_400_000;
const STALE_DAYS = 3;
const STATIONS_DONE_MAX = 8;
const MAX_STATE_BYTES = 1_000_000;
const MAX_HANDOFF_JOURNEY_BYTES = 64 * 1024;
const PUSH_MENTIONS_MAX = 24;
/** `.worktrees/<dir>` as a HANDOFF note writes it. */
const WORKTREE_MENTION = /(?<![A-Za-z0-9_/-])(\.?worktrees\/[A-Za-z0-9_-][A-Za-z0-9._-]{0,79})/gu;

const known = (value: number | null | undefined): value is number =>
	typeof value === "number" && Number.isInteger(value) && value >= 0;

// ── The journey record (what `--json` carries under `journey`) ───────────────────────────────

export type StationMark = "done" | "impossible" | "now" | "next";

export interface JourneyStation {
	readonly mark: StationMark;
	readonly kind: "plan" | "run" | "lanes";
	readonly plan: string | null;
	readonly title: string | null;
	readonly summaryKo: string | null;
	readonly atMs: number | null;
	readonly done: number | null;
	readonly total: number | null;
	/** For a `impossible` station: the reason its open rows carry. */
	readonly impossible?: string;
	readonly lanes?: number;
	readonly reports?: number;
	/** For the next plan: when its start-work run was cancelled. */
	readonly cancelledAtMs?: number;
}

export interface JourneyMeasure {
	readonly name: string;
	readonly bar: string;
	readonly row: string | null;
	readonly met: boolean | null;
}

export interface JourneyStar {
	readonly plan: string;
	readonly title: string;
	readonly heading: string;
	readonly measures: readonly JourneyMeasure[];
	readonly met: number;
	readonly total: number;
	readonly known: boolean;
	readonly notes: readonly { readonly row: string; readonly date: string | null; readonly text: string }[];
}

export type JourneyNext =
	| {
			readonly source: "ladder";
			readonly kind: string;
			readonly say: string | null;
			readonly skill: string | null;
			readonly stage: string | null;
			readonly title: string | null;
	  }
	| { readonly source: "wait"; readonly lanes: number }
	| { readonly source: "elsewhere"; readonly title: string | null }
	| {
			readonly source: "handoff";
			readonly step: number;
			readonly text: string;
			readonly skipped: { readonly step: number; readonly reports: number } | null;
	  }
	| { readonly source: "none"; readonly skipped: { readonly step: number; readonly reports: number } | null };

export interface Journey {
	readonly version: 1;
	readonly folder: string;
	readonly generatedAt: string;
	readonly since: string;
	readonly summary: {
		readonly title: string | null;
		readonly finished: number;
		readonly nearly: number;
		readonly waiting: number;
	};
	readonly stations: readonly JourneyStation[];
	readonly stationsOmitted: number;
	readonly running: {
		readonly self: { readonly title: string; readonly skill: string | null; readonly stage: string | null } | null;
		readonly sessions: readonly string[];
		readonly runs: readonly {
			readonly plan: string;
			readonly title: string;
			readonly summaryKo: string | null;
			readonly done: number | null;
			readonly total: number | null;
		}[];
		readonly lanes: {
			readonly total: number;
			readonly reports: number;
			readonly unknown: number;
			readonly names: readonly string[];
		} | null;
		readonly cancelled: readonly { readonly plan: string; readonly title: string; readonly atMs: number }[];
	};
	readonly waiting: {
		readonly sessions: readonly { readonly title: string; readonly question: string | null }[];
		readonly parked: readonly { readonly plan: string; readonly title: string; readonly count: number }[];
		readonly pushes: readonly { readonly name: string; readonly ahead: number }[];
		readonly asks: readonly string[];
		readonly restarts: readonly { readonly plan: string; readonly title: string; readonly atMs: number }[];
	};
	readonly northStar: JourneyStar | null;
	readonly roadmap: { readonly done: number | null; readonly total: number | null };
	readonly stalePlans: readonly {
		readonly name: string;
		readonly done: number | null;
		readonly total: number | null;
		readonly days: number;
	}[];
	readonly next: JourneyNext;
	readonly dropped: readonly { readonly plan: string; readonly title: string; readonly status: string }[];
	/** Sources the collector could not read, by name. */
	readonly unread: readonly string[];
}

// ── buildJourney (pure) ──────────────────────────────────────────────────────────────────────

export interface JourneyPlanIn {
	readonly name: string;
	readonly title: string;
	readonly summaryKo: string | null;
	readonly done: number;
	readonly total: number;
	readonly changedMs: number | null;
	readonly complete: boolean;
	readonly impossibleOnly: boolean;
	readonly impossible: string | null;
}

export interface JourneyInput {
	readonly folder: string;
	readonly now: number;
	readonly sinceMs: number;
	readonly since: string;
	/** Plans of this folder that changed inside the window and are not dropped: open ones and finished ones. */
	readonly plans: readonly JourneyPlanIn[];
	/** Every plan of this folder, so a run or a cancel names a plan that changed before the window. */
	readonly all?: readonly JourneyPlanIn[];
	readonly dropped: readonly { readonly plan: string; readonly title: string; readonly status: string }[];
	/** The start-work run under way (active, or paused), with its parked steps. */
	readonly runs: readonly {
		readonly plan: string;
		readonly done: number | null;
		readonly total: number | null;
		readonly parked: number;
	}[];
	/** Cancelled runs that were the last to end and whose plan has not run again. */
	readonly cancelled: readonly { readonly plan: string; readonly atMs: number }[];
	readonly self: { readonly title: string; readonly skill: string | null; readonly stage: string | null } | null;
	readonly active: readonly string[];
	/** The herdr agents the wait step counts that no session names, as `agent · title`. */
	readonly agents: readonly string[];
	readonly waitingSessions: readonly { readonly title: string; readonly question: string | null }[];
	readonly handoff: {
		readonly title: string | null;
		readonly steps: readonly HandoffStep[];
		readonly lanes: readonly {
			readonly id: string;
			readonly work: string;
			readonly report: boolean | null;
		}[];
	} | null;
	readonly handoffChangedMs: number | null;
	readonly northStar: (NorthStar & { readonly plan: string; readonly title: string }) | null;
	readonly pushes: readonly { readonly name: string; readonly ahead: number }[];
	readonly next: RewindResult["next"];
	readonly unread: readonly string[];
}

const stemOf = (plan: string): string => basename(plan).replace(/\.md$/u, "");
// The plan's own `# ` title without the scaffold's ` — Work Plan` suffix and a leading date.
const titleOf = (plan: { readonly title: string; readonly name?: string; readonly plan?: string }): string => {
	const title =
		plan.title.replace(/\s+[—–-]+\s+Work Plan\s*$/iu, "").trim() || stemOf(plan.name ?? plan.plan ?? "unknown");
	return title.replace(/^\d{4}-\d{2}-\d{2}-(?=\S)/u, "");
};

/** The journey from records already read. */
export function buildJourney(input: JourneyInput): Journey {
	const { now } = input;
	const byName = (name: string): JourneyPlanIn | null =>
		(input.all ?? input.plans).find((plan) => plan.name === name) ?? null;
	const counted = (done: number | null, total: number | null): { done: number | null; total: number | null } => ({
		done: known(done) ? done : null,
		total: known(total) && total > 0 ? total : null,
	});
	const named = (plan: JourneyPlanIn): { plan: string; title: string; summaryKo: string | null } => ({
		plan: plan.name,
		title: titleOf(plan),
		summaryKo: plan.summaryKo,
	});

	// Stations: finished plans (✓) and plans with only IMPOSSIBLE rows left (◐), oldest first.
	const finished: JourneyStation[] = input.plans
		.filter((plan) => (plan.complete || plan.impossibleOnly) && plan.changedMs !== null)
		.sort((a, b) => (a.changedMs ?? 0) - (b.changedMs ?? 0))
		.map((plan) => ({
			mark: plan.complete ? ("done" as const) : ("impossible" as const),
			kind: "plan" as const,
			...named(plan),
			atMs: plan.changedMs,
			...counted(plan.done, plan.total),
			...(!plan.complete && plan.impossible !== null ? { impossible: plan.impossible } : {}),
		}));
	const shownDone = finished.slice(-STATIONS_DONE_MAX);
	const runPlans = new Set(input.runs.map((run) => run.plan));
	const nowStations: JourneyStation[] = input.runs.map((run) => {
		const plan = byName(run.plan);
		return {
			mark: "now",
			kind: "run",
			plan: run.plan,
			title: plan === null ? stemOf(run.plan) : titleOf(plan),
			summaryKo: plan?.summaryKo ?? null,
			atMs: now,
			...counted(run.done, run.total),
		};
	});
	const lanes = input.handoff?.lanes ?? [];
	const reports = lanes.filter((lane) => lane.report === true).length;
	if (lanes.length > 0)
		nowStations.push({
			mark: "now",
			kind: "lanes",
			plan: null,
			title: null,
			summaryKo: null,
			atMs: input.handoffChangedMs,
			lanes: lanes.length,
			reports,
			done: null,
			total: null,
		});
	// Cancelled runs whose plan is still open and has not run since.
	const restartable: { plan: string; title: string; atMs: number }[] = [];
	for (const run of [...input.cancelled].sort((a, b) => b.atMs - a.atMs)) {
		const plan = byName(run.plan);
		if (restartable.some((item) => item.plan === run.plan) || runPlans.has(run.plan)) continue;
		if (plan?.complete === true || plan?.impossibleOnly === true) continue;
		restartable.push({ plan: run.plan, title: plan === null ? stemOf(run.plan) : titleOf(plan), atMs: run.atMs });
	}
	// The next plan: the open plan changed most recently that is not running and not finished.
	const nextPlan = input.plans
		.filter((plan) => !plan.complete && !plan.impossibleOnly && !runPlans.has(plan.name) && plan.changedMs !== null)
		.sort((a, b) => (b.changedMs ?? 0) - (a.changedMs ?? 0))[0];
	const cancelledNext = nextPlan === undefined ? undefined : restartable.find((run) => run.plan === nextPlan.name);
	const nextStations: JourneyStation[] =
		nextPlan === undefined
			? []
			: [
					{
						mark: "next",
						kind: "plan",
						...named(nextPlan),
						atMs: nextPlan.changedMs,
						...counted(nextPlan.done, nextPlan.total),
						...(cancelledNext === undefined ? {} : { cancelledAtMs: cancelledNext.atMs }),
					},
				];

	// What runs now.
	const running: Journey["running"] = {
		self: input.self,
		sessions: [...input.active, ...input.agents].slice(0, 3),
		runs: nowStations
			.filter((station) => station.kind === "run")
			.map(({ plan, title, summaryKo, done, total }) => ({
				plan: plan ?? "",
				title: title ?? "unknown",
				summaryKo,
				done,
				total,
			})),
		lanes:
			lanes.length > 0
				? {
						total: lanes.length,
						reports,
						unknown: lanes.filter((lane) => lane.report === null).length,
						names: lanes.map((lane) => lane.work || lane.id),
					}
				: null,
		cancelled: restartable,
	};

	// What waits on the user: only facts a record holds, and irreversible steps only as questions.
	const waiting: Journey["waiting"] = {
		sessions: input.waitingSessions,
		parked: input.runs
			.filter((run) => run.parked > 0)
			.map((run) => {
				const plan = byName(run.plan);
				return { plan: run.plan, title: plan === null ? stemOf(run.plan) : titleOf(plan), count: run.parked };
			}),
		pushes: input.pushes,
		asks: (input.handoff?.steps ?? [])
			.filter((step) => !step.done && /^(?:\*\*)?(?:ask\b|물어)/iu.test(step.text))
			.map((step) => step.text),
		restarts: restartable,
	};
	const waitingCount =
		waiting.sessions.length +
		waiting.parked.length +
		waiting.pushes.length +
		waiting.asks.length +
		waiting.restarts.length;

	// The north star: a bar counts as met only when its measuring row is ticked.
	const star: JourneyStar | null =
		input.northStar === null
			? null
			: {
					plan: input.northStar.plan,
					title: titleOf(input.northStar),
					heading: input.northStar.heading,
					measures: input.northStar.measures,
					met: input.northStar.measures.filter((measure) => measure.met === true).length,
					total: input.northStar.measures.length,
					known: input.northStar.measures.every((measure) => measure.met !== null),
					notes: input.northStar.notes,
				};

	// The roadmap total: the rows of every open plan in the window, ticked over all.
	const open = input.plans.filter((plan) => !plan.complete);
	const roadmap = open.length === 0 ? { done: null, total: null } : counted(sum(open, "done"), sum(open, "total"));

	// The one next step: the code's ladder first, then this folder's HANDOFF Next Steps. A first item that only asks
	// for the lane reports is met when every report file exists, and is skipped.
	const next = nextOf(input, byName, reports, lanes.length);

	return {
		version: 1,
		folder: input.folder,
		generatedAt: new Date(now).toISOString(),
		since: input.since,
		summary: {
			title: input.handoff?.title ?? null,
			finished: finished.filter((station) => station.mark === "done").length,
			nearly: finished.filter((station) => station.mark === "impossible").length,
			waiting: waitingCount,
		},
		stations: [...shownDone, ...nowStations, ...nextStations],
		stationsOmitted: finished.length - shownDone.length,
		running,
		waiting,
		northStar: star,
		roadmap,
		stalePlans: open
			.filter((plan) => plan.changedMs !== null && now - plan.changedMs >= STALE_DAYS * DAY_MS)
			.map((plan) => ({
				name: stemOf(plan.name).replace(/^\d{4}-\d{2}-\d{2}-/u, ""),
				...counted(plan.done, plan.total),
				days: Math.floor((now - (plan.changedMs ?? now)) / DAY_MS),
			})),
		next,
		dropped: input.dropped.map((plan) => ({ plan: plan.plan, title: titleOf(plan), status: plan.status })),
		unread: input.unread,
	};
}

function sum(plans: readonly JourneyPlanIn[], field: "done" | "total"): number {
	return plans.reduce((total, plan) => total + plan[field], 0);
}

function nextOf(
	input: JourneyInput,
	byName: (name: string) => JourneyPlanIn | null,
	reports: number,
	laneCount: number,
): JourneyNext {
	const step = input.next;
	const runTitle = ((): string | null => {
		const run = input.runs[0];
		if (run === undefined) return null;
		const plan = byName(run.plan);
		return plan === null ? stemOf(run.plan) : titleOf(plan);
	})();
	const say: Readonly<Record<string, string>> = {
		"resume-frame": "lit continue",
		"approve-boundary": "lit approve",
		"continue-work": "go",
		"start-plan": "go",
	};
	if (step.kind === "resume-frame" || step.kind === "approve-boundary") {
		return {
			source: "ladder",
			kind: step.kind,
			say: say[step.kind] ?? null,
			skill: step.skill ?? null,
			stage: step.stage ?? null,
			title: runTitle,
		};
	}
	if (step.kind === "continue-work" || step.kind === "start-plan") {
		const plan = step.plan === undefined ? null : byName(step.plan);
		const title =
			step.kind === "start-plan" && step.plan !== undefined
				? plan === null
					? stemOf(step.plan)
					: titleOf(plan)
				: runTitle;
		return { source: "ladder", kind: step.kind, say: say[step.kind] ?? null, skill: null, stage: null, title };
	}
	if (step.kind === "wait-lanes") return { source: "wait", lanes: step.lanes ?? 0 };
	if (step.kind === "other-session") return { source: "elsewhere", title: runTitle };
	const open = (input.handoff?.steps ?? []).filter((item) => !item.done);
	let first = open[0] ?? null;
	let skipped: { step: number; reports: number } | null = null;
	if (first !== null && /report/iu.test(first.text) && laneCount > 0 && reports === laneCount) {
		skipped = { step: first.n, reports };
		first = open[1] ?? null;
	}
	return first === null
		? { source: "none", skipped }
		: { source: "handoff", step: first.n, text: first.text, skipped };
}

// ── collectJourney (reads the folder) ────────────────────────────────────────────────────────

export interface JourneyOptions {
	readonly env: NodeJS.ProcessEnv;
	readonly cwd: string;
	readonly now?: number;
	readonly sinceMs?: number;
	readonly git?: GitRunner;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

function sinceWords(ms: number): string {
	if (ms % DAY_MS === 0) return `${ms / DAY_MS}d`;
	if (ms % 3_600_000 === 0) return `${ms / 3_600_000}h`;
	return `${Math.max(1, Math.round(ms / 60_000))}m`;
}

/** One start-work event: a run that ended (completed or cancelled) and when. */
interface Ended {
	readonly kind: "completed" | "cancelled";
	readonly plan: string;
	readonly atMs: number;
	readonly id: string;
}

function endedRuns(state: Record<string, unknown>): Ended[] {
	const events: unknown[] = [];
	const history = state["transition_history"];
	if (isRecord(history)) events.push(...Object.values(history));
	const works = isRecord(state["works"]) ? Object.values(state["works"]).filter(isRecord) : [];
	for (const work of works) events.push(work["last_transition"]);
	const out = new Map<string, Ended>();
	for (const event of events) {
		if (!isRecord(event)) continue;
		const kind =
			event["kind"] === "start_work_cancelled"
				? "cancelled"
				: event["kind"] === "start_work_completed"
					? "completed"
					: null;
		const atMs = typeof event["at"] === "string" ? Date.parse(event["at"]) : Number.NaN;
		if (kind === null || !Number.isFinite(atMs) || typeof event["plan"] !== "string") continue;
		const id = typeof event["transitionId"] === "string" ? event["transitionId"] : `${kind}:${atMs}`;
		out.set(id, { kind, plan: basename(event["plan"]), atMs, id });
	}
	return [...out.values()];
}

function resolveReport(path: string, cwd: string, home: string): string {
	if (path.startsWith("~/")) return join(home, path.slice(2));
	return isAbsolute(path) ? path : join(cwd, path);
}

function fileExists(path: string): boolean {
	try {
		return lstatSync(path).isFile();
	} catch {
		return false;
	}
}

/** The journey of the folder `options.cwd`, from what `collectRewind` already found and what this folder holds. */
export function collectJourney(result: RewindResult, options: JourneyOptions): Journey {
	const { cwd, env } = options;
	const now = options.now ?? Date.now();
	const sinceMs = options.sinceMs ?? DEFAULT_SINCE_MS;
	const home = env["HOME"] ?? homedir();
	const redact = makeRedactor(env, home);
	const git = options.git ?? runGit;
	const red = (text: string | null, width: number): string => snippet(redact, text, width) ?? "";
	const inWindow = (plan: { readonly changedMs: number | null }): boolean =>
		plan.changedMs !== null && now - plan.changedMs <= sinceMs;

	// Plans: this folder's, with the north-star one chosen from all of them and the rest from the window.
	const scan = plansOf(
		cwd,
		[
			{ dir: ".litcodex/plans", loose: false },
			{ dir: "plans", loose: true },
		],
		400,
	);
	const every: readonly ScannedPlan[] = [...scan.open, ...scan.finished];
	const planIn = (plan: ScannedPlan): JourneyPlanIn => ({
		name: plan.name,
		title: red(plan.title, 80),
		summaryKo: plan.summaryKo === null ? null : red(plan.summaryKo, 80),
		done: plan.done,
		total: plan.total,
		changedMs: plan.changedMs,
		complete: plan.done >= plan.total,
		impossibleOnly: plan.impossibleOnly,
		impossible: plan.impossible === null ? null : red(plan.impossible, 80),
	});
	const plans = every.filter(inWindow).map(planIn);
	const all = every.map(planIn);

	// HANDOFF: title, lanes with their report files, next steps and a north-star pointer.
	const text = handoffText(cwd, MAX_HANDOFF_JOURNEY_BYTES);
	const parsed: HandoffJourney | null = text === null ? null : parseHandoffJourney(text);
	const handoff =
		parsed === null
			? null
			: {
					title: parsed.title === null ? null : red(parsed.title, 160),
					steps: parsed.steps.map((step) => ({ ...step, text: red(step.text, 160) })),
					lanes: parsed.lanes.map((lane) => ({
						id: red(lane.id, 8),
						work: red(lane.work, 40),
						report: lane.report === null ? null : fileExists(resolveReport(lane.report, cwd, home)),
					})),
				};

	const starPlans = every.filter((plan) => plan.northStar !== null && plan.status === undefined);
	const pointed =
		parsed?.northStarPointer == null ? null : starPlans.find((plan) => plan.name === parsed.northStarPointer);
	const starPlan = pointed ?? [...starPlans].sort((a, b) => (b.changedMs ?? 0) - (a.changedMs ?? 0))[0] ?? null;
	const northStar =
		starPlan?.northStar == null
			? null
			: {
					plan: starPlan.name,
					title: red(starPlan.title, 80),
					heading: red(starPlan.northStar.heading, 80),
					measures: starPlan.northStar.measures.map((measure) => ({
						...measure,
						name: red(measure.name, 40),
						bar: red(measure.bar, 40),
					})),
					notes: starPlan.northStar.notes.map((note) => ({ ...note, text: red(note.text, 60) })),
				};

	// Start-work: the run under way, and the run that ended last (a cancel the user may want to undo).
	const stateFile = plainDirsOrMissing(cwd, ".litcodex/start-work")
		? readSmallJson(join(cwd, ".litcodex/start-work/state.json"), MAX_STATE_BYTES)
		: null;
	const runs: JourneyInput["runs"][number][] = [];
	const cancelled: { plan: string; atMs: number }[] = [];
	if (isRecord(stateFile) && isRecord(stateFile["works"])) {
		const works = Object.values(stateFile["works"]).filter(isRecord);
		const live = works.find(
			(work) =>
				work["work_id"] === stateFile["active_work_id"] &&
				(work["status"] === "active" || work["status"] === "paused") &&
				typeof work["active_plan"] === "string",
		);
		if (live !== undefined && typeof live["active_plan"] === "string") {
			const name = basename(live["active_plan"]);
			const plan = every.find((item) => item.name === name);
			runs.push({
				plan: name,
				done: plan?.done ?? null,
				total: plan?.total ?? null,
				parked: parkedCount(cwd),
			});
		}
		// A run that ended after a cancel means the user moved on: only the last run to end can ask.
		const ended = endedRuns(stateFile);
		const last = Math.max(...ended.map((run) => run.atMs));
		for (const run of ended)
			if (run.kind === "cancelled" && run.atMs === last && now - run.atMs <= sinceMs)
				cancelled.push({ plan: run.plan, atMs: run.atMs });
	}

	// Unpushed commits: every git worktree of this folder, plus each `.worktrees/<dir>` the HANDOFF names that holds
	// its own `.git`, so a folder that is no repository still sees its lanes' commits. `rev-list` only: no index lock.
	const seen = new Set<string>();
	const pushes: { name: string; ahead: number }[] = [];
	const ahead = (path: string): number | null =>
		gitCount(git, path, ["rev-list", "--count", "@{upstream}..HEAD"], false);
	for (const tree of worktreesOf([cwd], git).trees) {
		const name = red(basename(tree.path), 40);
		seen.add(name);
		const count = ahead(tree.path);
		if (count !== null && count > 0) pushes.push({ name, ahead: count });
	}
	const mentions =
		text === null
			? []
			: [
					...new Set([...text.matchAll(WORKTREE_MENTION)].map((match) => (match[1] ?? "").replace(/\.+$/u, ""))),
				].slice(0, PUSH_MENTIONS_MAX);
	for (const mention of mentions) {
		const tree = join(cwd, mention);
		const name = red(basename(tree), 40);
		if (name === "" || seen.has(name)) continue;
		seen.add(name);
		if (!existsSync(join(tree, ".git"))) continue;
		const count = ahead(tree);
		if (count !== null && count > 0) pushes.push({ name, ahead: count });
	}

	// Sessions: this one, the others at work, and the ones that wait on the user.
	const own = result.sessions.find((session) => session.current) ?? null;
	const top = own === null ? undefined : readStack(cwd, own.id).frames.at(-1);
	const label = (title: string | null): string => red(title ?? "unknown", 80) || "unknown";
	const others = result.sessions.filter((session) => !session.current);

	return buildJourney({
		folder: red(basename(cwd), 40),
		now,
		sinceMs,
		since: sinceWords(sinceMs),
		plans,
		all,
		dropped: scan.dropped
			.filter(inWindow)
			.map((plan) => ({ plan: plan.name, title: red(plan.title, 80), status: plan.status })),
		runs,
		cancelled,
		self:
			own === null
				? null
				: {
						title: label(own.title),
						skill: top?.skill === undefined || top.skill === null ? null : clean(top.skill),
						stage:
							top?.stage === undefined || top.stage === null || top.stage === "unknown"
								? null
								: clean(top.stage),
					},
		agents: result.lanes.agents.map((words) => label(words)),
		active: others.filter((session) => session.status === "active").map((session) => label(session.title)),
		waitingSessions: others
			.filter((session) => session.status === "waiting-on-user")
			.map((session) => ({
				title: label(session.title),
				question: lastQuestion(session.lastAgent),
			})),
		handoff,
		handoffChangedMs: text === null ? null : handoffChangedMs(cwd),
		northStar,
		pushes,
		next: result.next,
		unread: [
			...Object.entries(result.sources)
				.filter(([, state]) => state !== "ok")
				.map(([name]) => name),
			...(result.lanes.herdr === "unknown" ? ["herdr agents"] : []),
		],
	});
}

function handoffChangedMs(cwd: string): number | null {
	try {
		return lstatSync(join(cwd, "HANDOFF.md")).mtimeMs;
	} catch {
		return null;
	}
}
