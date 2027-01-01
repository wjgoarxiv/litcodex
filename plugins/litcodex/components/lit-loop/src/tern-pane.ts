// src/tern-pane.ts — the facts behind the LIT card and the status line in the Tern terminal.
//
// Tern shows a Codex chat in its own window, where neither the footer nor the drawn card appears. A chat in a Tern pane
// has `TERN_PANE` in its environment, so the hooks leave the facts of the LIT card in
// `<CODEX_HOME>/litcodex/tern/<pane>.json`, and the plugin under `plugins/litcodex/tern/` draws them inside that chat. The
// file holds names, counts, times, the task names of helpers and the start of the last request, no path and no answer, and
// only its owner can read it. What the hooks do not know is null or left out: Codex tells no hook that a command went on in
// the background or that it ended there, so the file says nothing about that. Codex has no session-end hook, so the plugin removes a pane's file when its command ends; a new session
// clears what a crash left. Without a pane nothing runs.

import { basename } from "node:path";
import {
	type CardStatus,
	readBranch,
	readCardStatus,
	resolveThreadCwd,
	toolDisplayName,
	type Usage,
	usageFromTranscript,
} from "./card-status.js";
import { cardWord } from "./fire-words.js";
import {
	changeHomeRecord,
	closingQuestion,
	codexHomeFrom,
	detectWaitReason,
	homeDirsOrMissing,
	readLiveStep,
	sweepHomeRecords,
} from "./live-step.js";
import { loadedPluginVersion } from "./restart-chip.js";
import { makeRedactor } from "./rewind-redact.js";
import { readScreenSettings } from "./screen-settings.js";
import { type CrewMember, changedCrew, crewOf, isAtWork } from "./tern-crew.js";
import { noteTime, usualTime } from "./tern-times.js";
import type { ThreadRow } from "./threads.js";
import { clipLastPrompt, handoffBadge, handoffPercent } from "./turn-usage.js";
import { sessionWork, stageName } from "./workflow-map.js";

const PANE_DIR = "litcodex/tern";
const MAX_PANE_BYTES = 64 * 1024;
/** The card shows nothing older than this, so an unchanged state is written again well before it. */
const PANE_KEPT_MS = 24 * 60 * 60 * 1000;
const REFRESH_MS = 60 * 60 * 1000;
const HELPER_ROWS = 3;
const SKILL_CHIPS = 4;
const REQUEST_CHARS = 120;
const SAME_TOOL_MS = 60 * 1000;

const STAGE_WORDS: Readonly<Record<string, string>> = {
	interview: "PLAN",
	plan: "PLAN",
	review: "REVIEW",
	done: "DONE",
	decompose: "RESEARCH",
	wave: "RESEARCH",
	verify: "RESEARCH",
	synthesis: "RESEARCH",
};
const HELPER_STATES: Readonly<Partial<Record<ThreadRow["state"], string>>> = {
	quiet: "waiting",
	idle: "waiting",
	paused: "waiting",
	blocked: "blocked",
	done: "back",
	ended: "back",
};
const LANE_STATES = { pass: "pass", running: "running", fail: "fail", dim: "todo" } as const;

type Look = "work" | "idle" | "turn" | "done" | "paused" | "review" | "rewind";

/** The card's colours and the word in its corner. */
function lookOf(status: CardStatus): { readonly look: Look; readonly state: string } {
	const stage = status.map?.cells.find((cell) => cell.state === "current");
	if (status.look === "turn") return { look: "turn", state: "YOUR TURN" };
	if (status.state === "complete") return { look: "done", state: "DONE" };
	if (stage?.label === "PAUSED") return { look: "paused", state: "PAUSED" };
	if (!status.working) return { look: "idle", state: "READY" };
	if (status.look === "rewind") return { look: "rewind", state: "REWIND <<" };
	if (status.look === "review") return { look: "review", state: "REVIEW" };
	return { look: "work", state: STAGE_WORDS[stage?.key ?? ""] ?? "WORK" };
}

/** The words about a step that waits for the user, or null. */
function parkedWords({ parked }: CardStatus): string | null {
	if (parked?.state !== "approval" && parked?.state !== "waiting") return null;
	const steps = parked.state === "approval" ? parked.runnableCount : 0;
	if (steps === 0) return "a step waits for you";
	return `\`lit approve\` runs ${steps} step${steps === 1 ? "" : "s"} · \`lit deny\` drops ${steps === 1 ? "it" : "them"}`;
}

function waitingFor(status: CardStatus, look: Look, waitReason: string | null): string | null {
	if (look === "paused") return "`lit resume` goes on";
	if (look !== "turn") return null;
	if (waitReason === "blocked") return "blocked, needs your help";
	if (waitReason !== null && waitReason !== "rows") return "answer the question above";
	return parkedWords(status) ?? "a step waits for you";
}

function helperOf(row: ThreadRow, crew: readonly CrewMember[]): Record<string, unknown> {
	const counts = /(\d+)\/(\d+)$/u.exec(row.gauge ?? "");
	const known = crew.find(({ id, name }) => row.key === `lane-${id}` && name !== "helper");
	return {
		name: known?.name ?? row.name,
		state: HELPER_STATES[row.state] ?? "running",
		...(counts === null ? {} : { done: Number(counts[1]), total: Number(counts[2]) }),
	};
}

function helpersOf(
	status: CardStatus,
	crew: readonly CrewMember[],
): { readonly helpers: Record<string, unknown>[]; readonly more: number } {
	const helpers = (status.threads?.lanes ?? []).slice(0, HELPER_ROWS).map((row) => helperOf(row, crew));
	return { helpers, more: Math.max(0, (status.threads?.laneCount ?? 0) - helpers.length) };
}

/** A window of tokens in short: `258k`, `1m`. */
const tokens = (count: number): string =>
	count >= 1_000_000 ? `${Math.round(count / 100_000) / 10}m` : `${Math.round(count / 1000)}k`;

function footOf(usage: Usage | null, branch: string | null, model: unknown): Record<string, unknown>[] {
	const until = usage?.until === undefined ? {} : { until: usage.until };
	const limit = (name: string, percent: number | null | undefined, resets: number | undefined) =>
		percent == null ? [] : [{ kind: "limit", name, percent, ...until, ...(resets === undefined ? {} : { resets }) }];
	const size = usage?.contextWindow == null ? {} : { size: tokens(usage.contextWindow) };
	return [
		...(usage?.ctx == null ? [] : [{ kind: "ctx", percent: usage.ctx, ...size }]),
		...limit("5h", usage?.fiveHour, usage?.fiveHourResets),
		...limit(usage?.weekLabel ?? "1w", usage?.week, usage?.weekResets),
		...(branch === null ? [] : [{ kind: "git", text: branch }]),
		...(typeof model === "string" && model !== "" ? [{ kind: "model", text: model }] : []),
	];
}

/** The card's own reading. Other terminals' agents come from a command, too slow for a hook, and are not on this card. */
function cardOf(session: string, env: NodeJS.ProcessEnv, now: number): CardStatus {
	const { HERDR_ENV: _, ...own } = env;
	return readCardStatus(session, own, now, { rollout: false });
}

function paneFacts(
	event: Record<string, unknown>,
	session: string,
	status: CardStatus,
	env: NodeJS.ProcessEnv,
	now: number,
) {
	const project = resolveThreadCwd(session, env, false);
	const cwd = project ?? (typeof event["cwd"] === "string" ? event["cwd"] : null);
	const { look, state } = lookOf(status);
	const open = project === null ? { run: null, goal: null } : sessionWork(project, session);
	// The map counts the project's run; only the session it belongs to shows the count as its own.
	const mine = open.run !== null || open.goal !== null || status.recorded === true;
	const cells = status.map?.cells ?? [];
	const progress = mine ? (cells.find((cell) => cell.progress !== null)?.progress ?? null) : null;
	const plan = open.run === null ? null : basename(open.run, ".md").replace(/^\d{4}-\d{2}-\d{2}-/u, "");
	const stack = status.stack ?? null;
	const running = stack?.running.name ?? status.mode;
	const skills = [running, ...(stack?.paused.map((frame) => frame.name) ?? []).reverse()];
	const started = status.turnStartedAt;
	const screen = readScreenSettings(env);
	return {
		look,
		state: status.mode === null ? "idle" : state,
		title: plan ?? status.mode ?? "ready",
		/** The counts are those of a plan's rows. */
		plan: plan !== null && progress !== null,
		stages: cells.map((cell) => {
			const count = cell.progress === null || !mine ? "" : ` ${cell.progress.done}/${cell.progress.total}`;
			const at =
				cell.state === "current" ? (look === "done" ? "done" : "now") : cell.state === "done" ? "done" : "todo";
			return { name: `${stageName(cell)}${count}`, state: at };
		}),
		done: progress?.done ?? null,
		total: progress?.total ?? null,
		blocked: progress?.blocked ?? null,
		// A goal's title can repeat the prompt, so only a plan's next row is named.
		next: plan === null || look === "done" ? null : (status.map?.next ?? null),
		waiting: waitingFor(status, look, project === null ? null : (readLiveStep(project, session)?.waitReason ?? null)),
		// The card names the question first; the list in the sidebar shows that itself and puts the step before it.
		parked: look === "turn" ? parkedWords(status) : null,
		note: status.mode === null ? "no skill yet · type `lit <task>` to start one" : null,
		tool:
			status.step !== null
				? { name: status.step.tool, at: status.step.startedAt }
				: status.working && started !== null
					? { name: screen.spinner === "on" ? cardWord(started, env["TERN_PANE"] ?? "") : "thinking", at: started }
					: null,
		lanes: look === "review" ? (status.reviewLanes ?? []).map((lane) => LANE_STATES[lane]) : [],
		skills: [...new Set(skills)]
			.filter((id): id is string => id !== null)
			.slice(0, SKILL_CHIPS)
			.map((id) => ({ id, now: id === running && status.working })),
		foot: footOf(
			usageFromTranscript(event["transcript_path"], now),
			cwd === null ? null : readBranch(cwd),
			event["model"],
		),
		plugin: loadedPluginVersion(),
		still: screen.motion !== "full" || screen.look !== "on",
		handoff: cwd === null ? null : handoffPercent(handoffBadge(cwd, env)),
		// The workflow the last prompt started: the LIT picture shows for a moment.
		lit: status.mode === null || status.ignitedAt == null ? null : { name: status.mode, at: status.ignitedAt },
	};
}

interface Pane {
	readonly home: string;
	readonly name: string;
	readonly session: string;
	readonly event: Record<string, unknown>;
}

type PaneRecord = Record<string, unknown>;

/**
 * The pane of the chat a hook ran for, or null. A codex the chat itself started (it inherits the pane and the outer
 * thread id) is not this pane's chat, and neither is a helper, whose hooks only the crew listens to.
 */
function paneOf(event: unknown, env: NodeJS.ProcessEnv, helpers = false): Pane | null {
	const pane = env["TERN_PANE"] ?? "";
	if (!/^\d{1,16}$/u.test(pane) || typeof event !== "object" || event === null) return null;
	const { session_id: session, agent_id: helper } = event as Record<string, unknown>;
	const outer = env["CODEX_THREAD_ID"] ?? "";
	if (typeof session !== "string" || session === "" || (!helpers && typeof helper === "string" && helper !== ""))
		return null;
	if (outer !== "" && outer !== session) return null;
	const home = codexHomeFrom(env);
	if (home === null || !homeDirsOrMissing(home, PANE_DIR)) return null;
	return { home, name: `${pane}.json`, session, event: event as Record<string, unknown> };
}

/** Replace the pane's file by `change(the record it holds)`; null leaves it alone. */
function changePane(pane: Pane, change: (record: PaneRecord | null) => PaneRecord | null): void {
	changeHomeRecord(pane.home, PANE_DIR, pane.name, MAX_PANE_BYTES, (found) => change(found as PaneRecord | null));
}

/** The start of the last request without its secrets, for the status line; a hook without a prompt keeps the one before. */
function lastRequest(event: Record<string, unknown>, known: PaneRecord | null, env: NodeJS.ProcessEnv): string | null {
	const said = event["hook_event_name"] === "UserPromptSubmit" ? event["prompt"] : null;
	const kept = known?.["last"];
	const plain = typeof said === "string" ? makeRedactor(env, env["HOME"] ?? null)(said) : null;
	return clipLastPrompt(plain, REQUEST_CHARS) ?? (typeof kept === "string" ? kept : null);
}

/** What the last answer wants of the user, false when it asks nothing, null when that is not sure. */
function asksOf(answer: unknown): string | false | null {
	if (typeof answer !== "string" || answer === "") return null;
	const why = detectWaitReason(answer);
	if (why !== null) return why === "blocked" ? "blocked, needs your help" : "answer its question";
	return closingQuestion(answer) === null ? false : null;
}

interface Asked {
	readonly kind: string;
	readonly at: number;
	/** Codex's id of the turn: a word typed while it works belongs to the same one. */
	readonly turn: unknown;
}

interface PlanRow {
	readonly id: string;
	readonly done: number;
	readonly at: number;
}

/** Whose turn it is: since when Codex works and for how long it usually does, or what it asked when it stopped. */
function turnOf(
	{ home, event }: Pane,
	known: PaneRecord | null,
	facts: ReturnType<typeof paneFacts>,
	status: CardStatus,
	now: number,
) {
	const name = event["hook_event_name"];
	const before = known?.["turn"];
	const since = typeof before === "number" ? before : null;
	const last = (known?.["asked"] ?? null) as Asked | null;
	const fresh = name === "UserPromptSubmit" && !(since !== null && last?.turn === event["turn_id"]);
	const works =
		name === "UserPromptSubmit" ||
		name === "PostToolUse" ||
		// A Stop that a guard answered with more work ends nothing, and neither does a compaction.
		(name === "Stop" && status.working) ||
		(event["source"] === "compact" && since !== null);
	const crew = crewOf(known?.["crew"]).filter((one) => !fresh || isAtWork(one, now));

	const lit = (known?.["lit"] as { at?: unknown } | null | undefined)?.at;
	const ignited = facts.lit !== null && facts.lit.at !== lit;
	const asked: Asked | null = fresh
		? { kind: ignited ? (facts.lit?.name ?? "chat") : "chat", at: now, turn: event["turn_id"] ?? null }
		: last;
	const over = !works && !crew.some((one) => isAtWork(one, now));
	if (name === "Stop" && over && asked !== null) noteTime(home, asked.kind, (now - asked.at) / 1000);

	const done = facts.done ?? 0;
	// Codex does not work on a blocked row, so it takes no time.
	const rest = facts.plan && facts.total !== null ? facts.total - done - (facts.blocked ?? 0) : 0;
	const reached = (known?.["row"] ?? null) as PlanRow | null;
	const row = facts.plan && reached?.id === facts.title ? reached : null;
	if (row !== null && !fresh && done > row.done) noteTime(home, "row", (now - row.at) / 1000 / (done - row.done));
	const each = works && rest > 0 ? usualTime(home, "row") : null;
	return {
		turn: works ? (fresh ? now : (since ?? now)) : null,
		asked: over ? null : asked,
		asks: name === "Stop" && !works ? asksOf(event["last_assistant_message"]) : null,
		row: !facts.plan ? null : row !== null && row.done === done && !fresh ? row : { id: facts.title, done, at: now },
		left: each === null ? null : each.map((seconds) => seconds * rest),
		usual: works && asked !== null && each === null ? usualTime(home, asked.kind) : null,
		crew: name === "SessionStart" && event["source"] !== "compact" ? [] : crew,
	};
}

/** After a hook of a chat in a Tern pane: write what the card shows, when it changed. Never throws. */
export function recordTernPane(event: unknown, env: NodeJS.ProcessEnv, now = Date.now()): void {
	try {
		const pane = paneOf(event, env);
		if (pane === null) return;
		if (pane.event["hook_event_name"] === "SessionStart") sweepHomeRecords(pane.home, PANE_DIR, PANE_KEPT_MS, now);
		const status = cardOf(pane.session, env, now);
		const facts = paneFacts(pane.event, pane.session, status, env, now);
		const { plan: _, ...shown } = facts;
		changePane(pane, (last) => {
			const known = last?.["session"] === pane.session ? last : null;
			const written = last?.["at"];
			const at = typeof written === "number" && now - written < REFRESH_MS ? written : now;
			const turn = turnOf(pane, known, facts, status, now);
			const record = {
				version: 1,
				session: pane.session,
				at,
				...shown,
				last: lastRequest(pane.event, known, env),
				...turn,
				...helpersOf(status, turn.crew),
			};
			return JSON.stringify(last) === JSON.stringify(record) ? null : { ...record, at: now };
		});
	} catch {
		// The card only mirrors the chat; a hook never fails because of it.
	}
}

/** Change some fields of the file this chat already has, and when it was written: the card rests without news. */
function patchPane(pane: Pane | null, now: number, fields: (known: PaneRecord) => PaneRecord | null): void {
	try {
		if (pane === null) return;
		changePane(pane, (last) => {
			const news = last?.["session"] === pane.session ? fields(last) : null;
			return news === null ? null : { ...last, ...news, at: now };
		});
	} catch {
		// As above.
	}
}

/** Before a tool of a LIT thread runs: name it on the card, without reading anything else, so the tool is not held up. */
export function recordTernTool(event: unknown, tool: string, env: NodeJS.ProcessEnv, now = Date.now()): void {
	patchPane(paneOf(event, env), now, () => ({ tool: { name: toolDisplayName(tool), at: now } }));
}

/** A helper takes a tool of its own; the same one again is news only now and then. */
export function recordTernHelperTool(event: unknown, tool: string, env: NodeJS.ProcessEnv, now = Date.now()): void {
	const pane = paneOf(event, env, true);
	const name = toolDisplayName(tool);
	patchPane(pane, now, (last) => {
		const known = crewOf(last["crew"]).find(({ id }) => id === pane?.event["agent_id"]);
		if (known?.state === "running" && known.tool === name && now - known.seen < SAME_TOOL_MS) return null;
		const crew = changedCrew(crewOf(last["crew"]), pane?.event ?? {}, { tool: name }, now);
		return crew === null ? null : { crew };
	});
}

/** A helper began or ended: its rows change even while the chat only waits for it. */
export function recordTernHelpers(
	event: unknown,
	kind: "start" | "stop",
	env: NodeJS.ProcessEnv,
	now = Date.now(),
): void {
	const pane = paneOf(event, env, true);
	if (pane === null) return;
	patchPane(pane, now, (last) => {
		const crew = changedCrew(crewOf(last["crew"]), pane.event, kind, now) ?? crewOf(last["crew"]);
		return { crew, ...helpersOf(cardOf(pane.session, env, now), crew) };
	});
}
