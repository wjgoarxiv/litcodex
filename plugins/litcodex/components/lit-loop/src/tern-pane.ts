// src/tern-pane.ts — the facts behind the LIT card and the status line in the Tern terminal.
//
// Tern shows a Codex chat in its own window, where neither the footer nor the drawn card appears. A chat in a Tern pane
// has `TERN_PANE` in its environment, so the hooks leave the facts of the LIT card in
// `<CODEX_HOME>/litcodex/tern/<pane>.json`, and the plugin under `plugins/litcodex/tern/` draws them inside that chat. The
// file holds names, counts, times and the start of the last request, no path and no answer, and only its owner can read
// it. What the hooks do not know is null or left out. Codex has no session-end hook, so the plugin removes a pane's file when its command ends; a new session
// clears what a crash left. Without a pane nothing runs.

import { basename, join } from "node:path";
import {
	type CardStatus,
	readBranch,
	readCardStatus,
	resolveThreadCwd,
	toolDisplayName,
	type Usage,
	usageFromTranscript,
} from "./card-status.js";
import {
	codexHomeFrom,
	homeDirsOrMissing,
	readLiveStep,
	readSmallJson,
	sweepHomeRecords,
	writeHomeRecord,
} from "./live-step.js";
import { loadedPluginVersion } from "./restart-chip.js";
import { makeRedactor } from "./rewind-redact.js";
import { readScreenSettings } from "./screen-settings.js";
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

function waitingFor(status: CardStatus, look: Look, waitReason: string | null): string | null {
	if (look === "paused") return "`lit resume` goes on";
	if (look !== "turn") return null;
	if (waitReason === "blocked") return "blocked, needs your help";
	if (waitReason !== null) return "answer the question above";
	const steps = status.parked?.state === "approval" ? status.parked.runnableCount : 0;
	if (steps === 0) return "a step waits for you";
	return `\`lit approve\` runs ${steps} step${steps === 1 ? "" : "s"} · \`lit deny\` drops ${steps === 1 ? "it" : "them"}`;
}

function helperOf(row: ThreadRow): Record<string, unknown> {
	const counts = /(\d+)\/(\d+)$/u.exec(row.gauge ?? "");
	return {
		name: row.name,
		state: HELPER_STATES[row.state] ?? "running",
		...(counts === null ? {} : { done: Number(counts[1]), total: Number(counts[2]) }),
	};
}

function helpersOf(status: CardStatus): { readonly helpers: Record<string, unknown>[]; readonly more: number } {
	const helpers = (status.threads?.lanes ?? []).slice(0, HELPER_ROWS).map(helperOf);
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

function paneFacts(event: Record<string, unknown>, session: string, env: NodeJS.ProcessEnv, now: number) {
	const status = cardOf(session, env, now);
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
		stages: cells.map((cell) => {
			const count = cell.progress === null || !mine ? "" : ` ${cell.progress.done}/${cell.progress.total}`;
			const at =
				cell.state === "current" ? (look === "done" ? "done" : "now") : cell.state === "done" ? "done" : "todo";
			return { name: `${stageName(cell)}${count}`, state: at };
		}),
		done: progress?.done ?? null,
		total: progress?.total ?? null,
		// A goal's title can repeat the prompt, so only a plan's next row is named.
		next: plan === null || look === "done" ? null : (status.map?.next ?? null),
		waiting: waitingFor(status, look, project === null ? null : (readLiveStep(project, session)?.waitReason ?? null)),
		note: status.mode === null ? "no skill yet · type `lit <task>` to start one" : null,
		tool:
			status.step !== null
				? { name: status.step.tool, at: status.step.startedAt }
				: status.working && started !== null
					? { name: "thinking", at: started }
					: null,
		...helpersOf(status),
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
	readonly last: Record<string, unknown> | null;
}

/**
 * The pane file of the chat a hook ran for, or null. A codex the chat itself started (it inherits the pane and the outer
 * thread id) is not this pane's chat, and neither is a helper, whose hooks only `recordTernHelpers` listens to.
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
	const name = `${pane}.json`;
	const last = readSmallJson(join(home, PANE_DIR, name), MAX_PANE_BYTES);
	return { home, name, session, event: event as Record<string, unknown>, last: last as Pane["last"] };
}

/** The start of the last request without its secrets, for the status line; a hook without a prompt keeps the one before. */
function lastRequest({ event, last, session }: Pane, env: NodeJS.ProcessEnv): string | null {
	const said = event["hook_event_name"] === "UserPromptSubmit" ? event["prompt"] : null;
	const kept = last?.["session"] === session ? last["last"] : null;
	const plain = typeof said === "string" ? makeRedactor(env, env["HOME"] ?? null)(said) : null;
	return clipLastPrompt(plain, REQUEST_CHARS) ?? (typeof kept === "string" ? kept : null);
}

/** After a hook of a chat in a Tern pane: write what the card shows, when it changed. Never throws. */
export function recordTernPane(event: unknown, env: NodeJS.ProcessEnv, now = Date.now()): void {
	try {
		const pane = paneOf(event, env);
		if (pane === null) return;
		if (pane.event["hook_event_name"] === "SessionStart") sweepHomeRecords(pane.home, PANE_DIR, PANE_KEPT_MS, now);
		const written = pane.last?.["at"];
		const at = typeof written === "number" && now - written < REFRESH_MS ? written : now;
		const facts = { ...paneFacts(pane.event, pane.session, env, now), last: lastRequest(pane, env) };
		const record = { version: 1, session: pane.session, at, ...facts };
		if (JSON.stringify(pane.last) === JSON.stringify(record)) return;
		writeHomeRecord(pane.home, PANE_DIR, pane.name, { ...record, at: now });
	} catch {
		// The card only mirrors the chat; a hook never fails because of it.
	}
}

/** Change some fields of the file this chat already has, and when it was written: the card rests without news. */
function patchPane(pane: Pane | null, now: number, fields: () => Record<string, unknown>): void {
	try {
		if (pane?.last == null || pane.last["session"] !== pane.session) return;
		writeHomeRecord(pane.home, PANE_DIR, pane.name, { ...pane.last, ...fields(), at: now });
	} catch {
		// As above.
	}
}

/** Before a tool of a LIT thread runs: name it on the card, without reading anything else, so the tool is not held up. */
export function recordTernTool(event: unknown, tool: string, env: NodeJS.ProcessEnv, now = Date.now()): void {
	patchPane(paneOf(event, env), now, () => ({ tool: { name: toolDisplayName(tool), at: now } }));
}

/** A helper began or ended: its rows change even while the chat only waits for it. */
export function recordTernHelpers(event: unknown, env: NodeJS.ProcessEnv, now = Date.now()): void {
	const pane = paneOf(event, env, true);
	patchPane(pane, now, () => ({ ...helpersOf(cardOf(pane?.session ?? "", env, now)) }));
}
