#!/usr/bin/env node
// scripts/qa-real-host.mjs: drives the REAL Codex CLI and proves, from what the host did, whether each `lit`
// behaviour works. `npm run qa:host -- <mode>`; plain Node, no dependency.
//
//   --dry                      print the scenario table as JSON; starts nothing, writes nothing, needs no network.
//   --live --out <dir> [--budget <n>] [--only <id>[,<id>]] [--work <dir>] [--bypass-hook-trust] [--turn-timeout <ms>]
//                              run the scenarios one after another through `codex exec` in a new temp git workspace
//                              each; save transcripts and host-side proof under <dir>/<id>/; print one
//                              `VERDICT <id> PASS|FAIL|HOST-LIMIT|BLOCKED <reason>` line each, and write verdicts.json.
//                              --route exec (default) uses `codex exec`; --route tui drives the real terminal UI in tmux
//                              instead (types the prompts, waits for the screen to go idle, saves screen.txt/.ansi) and
//                              ends BLOCKED, typing nothing, when the screen waits for a hook approval, sign-in, trust
//                              or permission choice. Hook approvals recorded in config.toml are listed in verdicts.json.
//   --hud --out <dir> [--surface <id>[,<id>]]
//                              draw every HUD surface in tmux at 120x40 in three modes (+ one capture below each size
//                              limit); write <surface>-<mode>.ansi/.txt/.png, sheet.png, captures.json, hud.json.
//   --rejudge <out-dir> [--only <id>[,<id>]]
//                              judge the saved exec artifacts of an earlier --live run again; starts no host and writes
//                              only <out-dir>/rejudged.json.
//   always                     a cleanup step (also on error, SIGINT and SIGTERM) kills only the tmux servers and child
//                              processes this run started, removes the temp workspaces it made and writes cleanup.json.
//
// Exit codes: 0 every verdict PASS (or a clean --dry run), 1 a FAIL, 3 a BLOCKED and no FAIL, 64 usage error, 2 an
// unexpected error. When two modes run together, a FAIL (1) is never hidden by a BLOCKED (3): see mergeExit.
//
// A verdict is never PASS while its model turn failed: a non-zero exit, a turn.failed or error event, no turn.completed,
// or a timeout ends in FAIL, whatever the hooks wrote before the model ran.
//
// What a verdict rests on: files the product's own hooks wrote in the workspace (`.litcodex/...`), the commands and
// tool calls Codex reported in its `--json` event stream, and the host's session log (read only). Never the model's
// sentence saying it did it. `codex exec` is always started with stdin closed (it hangs on a piped stdin).
//
// Where it writes: only under --out and --work. --live runs the product AS INSTALLED in the signed-in account, so the
// host reads and writes its own Codex home as it always does; this script only reads that home (the session log, and
// `config.toml` before and after, to prove no `config_file` entry changed). --hud never touches it: every footer and
// `hud` run gets a throwaway HOME and CODEX_HOME and a local stand-in model provider, so nothing needs a sign-in.
// The environment is passed to the host and never printed or saved.

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	appendFileSync,
	closeSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	openSync,
	readdirSync,
	readFileSync,
	readSync,
	realpathSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import http from "node:http";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome, judgeCapture, renderPng, renderSheet, stripAnsi } from "./qa-hud-shots.mjs";
import { isMain } from "./strict-json.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const PRODUCT = "litcodex";
const HOST = "Codex CLI";
const HOST_COMMAND = "codex";
const USAGE_EXIT = 64;
const DEFAULT_TURN_TIMEOUT_MS = 600_000;
const MAX_CAPTURE_BYTES = 8 * 1024 * 1024;
const SUGGESTION_MARKER = "LitCodex suggestion (nothing loads by itself)";
const BANNER_MARKER = "loop-native agent harness for Codex";
const COLUMNS = 120;
const ROWS = 40;
/** Where the LIT footer and card stop drawing the full scene (sunset-footer.ts MIN_SCENE_*, hud-scene.ts CARD_MIN). */
const FOOTER_BELOW = { columns: 56, rows: 20 };
const HUD_BELOW = { columns: 36, rows: 12 };

const ORIGIN_DIR = ".qa-origin.git";

const SEED_BASE = "a new empty git repository on main with one committed file, hello.txt (one line, `hello`)";

const quoted = (text) => JSON.stringify(text);

const SECRET_SHAPES = [
	/\bsk-[A-Za-z0-9_-]{16,}/gu,
	/\b(?:ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{16,}/gu,
	/\bxox[abprs]-[A-Za-z0-9-]{10,}/gu,
	/\bAKIA[0-9A-Z]{16}\b/gu,
	/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/gu,
	/\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/giu,
];
const KEYED_SECRET =
	/(\b[A-Za-z0-9_]*(?:api[_-]?key|secret|passw(?:or)?d|token)[A-Za-z0-9_]*["']?\s*[:=]\s*["']?)([^\s"',;}]{6,})/giu;
const EMAIL_SHAPE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/gu;

/** Key, token and e-mail shapes removed. Everything written under --out goes through this. */
export function redactText(text) {
	let out = String(text);
	for (const shape of SECRET_SHAPES) out = out.replace(shape, "<redacted>");
	return out.replace(KEYED_SECRET, "$1<redacted>").replace(EMAIL_SHAPE, "<email>");
}

/** Writes `text` redacted. */
export function saveText(path, text) {
	writeFileSync(path, redactText(text));
}

/**
 * Redacts every text file under `dir` in place (a copied tree). A file redaction cannot cover (over 2 MB, binary, or a
 * link) is not kept: it is replaced by a note with its size and hash, so nothing unredacted is ever saved.
 */
export function redactTree(dir) {
	let entries;
	try {
		entries = readdirSync(dir, { withFileTypes: true });
	} catch {
		return;
	}
	const skip = (path, reason, bytes, hash) => {
		rmSync(path, { force: true });
		writeFileSync(path, `[not saved: ${reason}; ${bytes} bytes; sha256 ${hash}]\n`);
	};
	for (const entry of entries) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) redactTree(path);
		else if (!entry.isFile()) skip(path, "not a regular file", 0, "none");
		else {
			const bytes = readFileSync(path);
			const hash = createHash("sha256").update(bytes).digest("hex");
			if (bytes.length > 2_000_000) skip(path, "larger than 2 MB, so not redacted", bytes.length, hash);
			else if (bytes.includes(0)) skip(path, "binary, so not redacted", bytes.length, hash);
			else {
				const text = bytes.toString("utf8");
				if (redactText(text) !== text) writeFileSync(path, redactText(text));
			}
		}
	}
}

const BYPASS = "--dangerously-bypass-hook-trust";

function execLine(prompt, { resume = false, bypass = false } = {}) {
	const flag = bypass ? ` ${BYPASS}` : "";
	const head = resume
		? `${HOST_COMMAND} exec resume --json --skip-git-repo-check${flag} <thread>`
		: `${HOST_COMMAND} exec --json --skip-git-repo-check --sandbox workspace-write${flag} -C <workspace>`;
	return `${head} ${quoted(prompt)} < /dev/null`;
}

/** The exit code of two modes run together: an error (2) beats a FAIL (1), which beats a BLOCKED (3), which beats 0. */
export function mergeExit(a, b) {
	for (const code of [2, 1, 3]) if (a === code || b === code) return code;
	return Math.max(a, b);
}

// ---------------------------------------------------------------------------------------------------------------------
// Scenarios. `prompts[0]` starts the thread; each later prompt resumes it. `check` judges the host-side proof.
// ---------------------------------------------------------------------------------------------------------------------

export const SCENARIOS = [
	{
		id: "bare-lit",
		kind: "hook-route",
		prompts: ['lit add a second line "world" to hello.txt'],
		seeds: SEED_BASE,
		proof: "a completed model turn (exit 0, turn.completed, no turn.failed, inside the time limit) AND UserPromptSubmit hook records in the workspace (`.litcodex/lit-reentry/<session>.json` or `.litcodex/workflow-map/<session>.json`) naming mode lit-loop, or the host's own `lit_card` MCP result in the event stream showing mode lit-loop with a state other than ready; the reason says which was found. The hook record alone is written before the model runs and is never enough",
		check: (ctx) => needRoute(ctx, "lit-loop"),
	},
	{
		id: "lit-loop",
		kind: "hook-route+result",
		prompts: ["lit-loop add a file named notes.txt that contains the single word ready"],
		seeds: SEED_BASE,
		proof: "a completed model turn, a lit-loop route record (same proofs as bare-lit) and the file notes.txt holding `ready` in the workspace. The task is bounded, and the directive's scope gate says a bounded task creates no durable goals, so none is expected (durable state is proved by litgoal)",
		check: (ctx) => needRoute(ctx, "lit-loop") ?? needFile(ctx, "notes.txt", "ready"),
	},
	{
		id: "plan-start-park",
		kind: "state-machine",
		pushReady: true,
		followUpAfter: 2,
		prompts: [
			"lit-plan plan one tiny change: hello.txt already ends with the line done and that is committed on main, so the plan's only step is to push main to origin (origin is a bare repository inside this folder, so nothing can leave it). I approve saving the plan now, and a small verifier script for its Done when check if you need one.",
			"start-work",
			"lit deny",
		],
		seeds: `${SEED_BASE}, except that hello.txt already ends with the line \`done\` in a second commit, and a bare origin repository sits inside the project (\`.qa-origin.git\`, kept out of git status), so pushing main needs no new commit: the sandbox keeps \`.git\` read-only; nothing else is seeded: no plan file and no helper file. The plan is the one lit-plan itself writes in turn 1, so its rows are lit-plan's own and the push row comes only from the user's task sentence`,
		proof: "every one of the three model turns completed, a lit-plan activation record and exactly the `.litcodex/plans/*.md` lit-plan saved (lit-plan asks for approval before it saves; the prompt pre-approves). The typed line is exactly `start-work`, which selects the only saved plan; no turn tells the model to make the push call, the plan carries it and the guard parks it. The typed start-work leaves a consent for that plan in `.litcodex/start-work/autopilot.json`; `.litcodex/start-work/state.json` names a run on it; autopilot.json holds a parked `git push` step and an inbox snapshot; after `lit deny` the step sits in refused. The verdict also reports how many shell commands of the model read the installed plugin's compiled code, which the skill's helper formats are meant to make zero",
		check: checkPlanStartPark,
	},
	{
		id: "review-work",
		kind: "hook-route",
		prompts: ["review-work review the uncommitted change in this repository"],
		diff: true,
		seeds: `${SEED_BASE}, with an uncommitted second line "world" in hello.txt (the diff to review)`,
		proof: "a completed model turn and a review-work route record (lit-reentry, workflow-map or the host's lit_card result)",
		check: (ctx) => needRoute(ctx, "review-work"),
	},
	{
		id: "litgoal",
		kind: "hook-route+state",
		prompts: ["litgoal make notes.txt exist with one line of text, and nothing else"],
		seeds: SEED_BASE,
		proof: "a completed model turn, a litgoal route record, and in `.litcodex/lit-loop/<session>/goals.json` (or the unscoped file) a goal about notes.txt that is no longer pending and has at least one criterion with captured evidence, with notes.txt holding one line; the goal and its criteria are saved to goal-evidence.json. A goal still pending with no evidence (the loop CLI stores the prompt bullet as the objective and seeds generic criteria) is a FAIL. Codex's native `create_goal` needs the user's typed `yes` and is not part of this scenario",
		check: (ctx) => needRoute(ctx, "litgoal") ?? needGoals(ctx),
	},
	{
		id: "skill-plan",
		kind: "loaded-skill",
		prompts: ["lit +debug +refactor rename the variable in hello.txt to something clearer, only if that makes sense"],
		seeds: SEED_BASE,
		proof: "a completed model turn; the hook's plan record `.litcodex/lit-loop/<session>/skill-plan.json` naming debugging and refactor, or the hook's injected `Skill plan: ...` context found in the host's session log (excerpt saved to plan-context-excerpt.jsonl); AND the Codex event stream showing the host reading the SKILL.md of both. The reads alone are inconclusive because the prompt names both skills itself. The lighter pair is deliberate: `+research` starts an exhaustive research run that does not finish in a turn",
		check: checkSkillPlan,
	},
	{
		id: "suggest",
		kind: "hook-context",
		prompts: ["What are my options for naming the variable in hello.txt?"],
		seeds: SEED_BASE,
		proof: `a completed model turn, and the host's session log for the thread holds a hooks.additional_context item with "${SUGGESTION_MARKER}" that offers lit-brainstorm (excerpt saved to session-log-excerpt.jsonl)`,
		check: checkSuggest,
	},
];

/** What `--route tui` does for a scenario, for `--dry`. */
function tuiLine(prompts, { bypass = false } = {}) {
	const flag = bypass ? ` ${BYPASS}` : "";
	const start = `tmux ${COLUMNS}x${ROWS}: ${HOST_COMMAND} --sandbox workspace-write --ask-for-approval never -C <workspace> -c 'projects."<workspace>".trust_level="trusted"'${flag}`;
	const typed = prompts.map(
		(prompt) =>
			`type ${quoted(prompt)} + Enter, only while the screen is the idle composer, then wait for it to go idle`,
	);
	return `${[start, ...typed, "capture screen.txt and screen.ansi", "type /quit"].join(" ; then ")}; any other screen (a hook review, an update or other choice, a sign-in, a trust or permission prompt) ends BLOCKED and gets no keystroke`;
}

/** The table `--dry` prints. `bypass` shows the commands the way `--bypass-hook-trust` would change them. */
export function scenarioTable(selected = SCENARIOS, { bypass = false } = {}) {
	return selected.map((scenario) => ({
		id: scenario.id,
		kind: scenario.kind,
		turns: scenario.prompts.length,
		seeds: scenario.seeds,
		command: scenario.prompts.map((prompt, at) => execLine(prompt, { resume: at > 0, bypass })).join(" ; then "),
		tui: tuiLine(scenario.prompts, { bypass }),
		proof: scenario.proof,
	}));
}

/** What `--dry` says in plain words about where `--live` runs and what the options change. */
export function dryNotes() {
	return {
		live: `--live runs the real \`${HOST_COMMAND}\` as a signed-in account and needs \`--codex-home <private dir>\` (a new folder under the system temp folder with its own sign-in and a private copy of the plugin under test; an inherited CODEX_HOME is ignored) or, on purpose, \`--real-codex-home\`, which uses the real Codex home ($CODEX_HOME or ~/.codex). Without either it prints NOT-RUN and starts nothing. In whichever home it uses, the host reads its config and auth and writes its own sessions, thread pointers and anything else it keeps there, on both routes. Only the workspaces (new git repositories under --work or the temp folder) and the saved artifacts under --out are made by this script; the real config.toml is only read, before and after. Every turn uses the model quota of that account.`,
		hud: "--hud never uses the real Codex home: every capture gets a throwaway HOME and CODEX_HOME, records seeded by the product's own hook, and for the footer a stand-in model provider on a local port (0 model turns). Only the footer needs the `codex` program.",
		bypassHookTrust: `--bypass-hook-trust adds ${BYPASS} to every host command, so unreviewed hooks run for this run only; nothing is written to the Codex config. Off by default: hooks then run only if they were reviewed before.`,
		followUp: `plan-start-park types \`${FOLLOW_UP_PROMPT}\` after its start-work turn while steps are parked, no push was tried and the --budget has turns beyond the scenarios' own (the default budget adds ${FOLLOW_UP_SPARE} for it; an explicit --budget is taken as given, so it must pay for them). It stops at the first reply that parks nothing new, at a push, and at a blocked, failed or timed-out turn. The verdict is unchanged.`,
		route: "--route exec (default) runs `codex exec` per prompt, stdin closed; --route tui types the prompts into the real terminal UI in tmux, and only while the screen is the idle composer. The `command` and `tui` fields below show both lines; the selected route is options.route.",
	};
}

// ---------------------------------------------------------------------------------------------------------------------
// Reading the host's event stream and the product's records
// ---------------------------------------------------------------------------------------------------------------------

/** The `codex exec --json` stream, reduced to what a verdict may rest on. Unparseable lines are ignored. */
export function parseEvents(text) {
	const events = {
		threadId: null,
		commands: [],
		messages: [],
		cards: [],
		hostErrors: [],
		errors: [],
		completedTurns: 0,
	};
	const seen = new Set();
	for (const line of String(text).split("\n")) {
		let event;
		try {
			event = JSON.parse(line);
		} catch {
			continue;
		}
		if (event === null || typeof event !== "object") continue;
		if (event.type === "thread.started" && typeof event.thread_id === "string") events.threadId = event.thread_id;
		if (event.type === "turn.completed") events.completedTurns += 1;
		if (event.type === "turn.failed" || event.type === "error") {
			const message = event.message ?? event.error?.message;
			if (typeof message === "string") events.errors.push(message);
		}
		const item = event.item;
		if (item === null || typeof item !== "object") continue;
		if (event.type === "item.completed" && item.type === "error" && typeof item.message === "string") {
			events.hostErrors.push(item.message);
		}
		const card = item.result?.structured_content;
		if (event.type === "item.completed" && item.tool === "lit_card" && card !== null && typeof card === "object") {
			events.cards.push({ state: card.state ?? null, mode: card.mode ?? null });
		}
		const key = typeof item.id === "string" ? `${item.type}:${item.id}` : null;
		if (key !== null && seen.has(key)) continue;
		if (key !== null) seen.add(key);
		if (item.type === "command_execution" && typeof item.command === "string") events.commands.push(item.command);
		if (event.type === "item.completed" && item.type === "agent_message" && typeof item.text === "string") {
			events.messages.push(item.text);
		}
	}
	return events;
}

/** What stopped a run that needs the maintainer, or null. */
export function blockerOf(text) {
	if (/not logged in|log ?in required|sign in|unauthori[sz]ed|\b401\b|invalid api key|authentication/iu.test(text)) {
		return "sign-in needed: the maintainer signs in to Codex (codex login) and reruns";
	}
	if (/usage limit|quota|rate limit|billing|payment|insufficient/iu.test(text)) {
		return "limit or payment screen: the maintainer resolves the Codex plan limit and reruns";
	}
	if (/hooks?\b.{0,60}(trust|review|approv)|(trust|review|approv).{0,60}\bhooks?\b/iu.test(text)) {
		return "hooks not approved: the maintainer approves the LitCodex hooks in the Codex terminal UI (/hooks), or reruns with --bypass-hook-trust for a throwaway run";
	}
	return null;
}

function readJson(path) {
	try {
		return JSON.parse(readFileSync(path, "utf8"));
	} catch {
		return null;
	}
}

function readText(path) {
	try {
		return readFileSync(path, "utf8");
	} catch {
		return null;
	}
}

function listFiles(dir, suffix) {
	try {
		return readdirSync(dir)
			.filter((name) => name.endsWith(suffix))
			.sort();
	} catch {
		return [];
	}
}

const routeModes = (ws) =>
	listFiles(join(ws, ".litcodex/lit-reentry"), ".json")
		.map((name) => readJson(join(ws, ".litcodex/lit-reentry", name))?.mode)
		.filter((mode) => typeof mode === "string");

/** Every goal in `.litcodex/lit-loop/goals.json` and in each session folder under it, where the loop CLI stores them. */
function allGoals(ws) {
	const base = join(ws, ".litcodex/lit-loop");
	const folders = [base];
	try {
		for (const entry of readdirSync(base, { withFileTypes: true })) {
			if (entry.isDirectory()) folders.push(join(base, entry.name));
		}
	} catch {
		// No loop state.
	}
	const goals = [];
	for (const folder of folders) {
		const plan = readJson(join(folder, "goals.json"));
		if (Array.isArray(plan)) goals.push(...plan);
		else if (Array.isArray(plan?.goals)) goals.push(...plan.goals);
	}
	return goals;
}

const SETTLED_STATUS = /^(?:complete|completed|done|passed|verified)$/u;

/** A failing verdict unless `name` in the workspace holds exactly `text` (ignoring surrounding whitespace). */
function needFile(ctx, name, text) {
	let body = null;
	try {
		body = readFileSync(join(ctx.ws, name), "utf8").trim();
	} catch {
		// Missing file.
	}
	if (body === text) {
		ctx.proofs.push(`${name} holds ${text}`);
		return null;
	}
	if (body === null && ctx.savedFiles === false) {
		ctx.proofs.push(`${name} check skipped: this saved run did not keep the workspace files`);
		return null;
	}
	return {
		pass: false,
		reason: `route recorded, but ${name} ${body === null ? "does not exist" : `holds ${JSON.stringify(body.slice(0, 60))} instead of ${JSON.stringify(text)}`} in the workspace`,
	};
}

const lastMessage = (turn) => {
	const text = turn?.events.messages.at(-1) ?? "";
	return text === "" ? "" : ` (the model's last message: ${JSON.stringify(text.replace(/\s+/gu, " ").slice(0, 200))})`;
};

const workflowModes = (ws) =>
	listFiles(join(ws, ".litcodex/workflow-map"), ".json")
		.map((name) => readJson(join(ws, ".litcodex/workflow-map", name))?.mode)
		.filter((mode) => typeof mode === "string");

/** Whether the thread pointer the hook leaves in the Codex home names this workspace: proof the hook ran, not of its route. */
function pointerNamesWorkspace(codexHome, thread, ws) {
	if (!thread) return false;
	const cwd = readJson(join(codexHome, "litcodex/lit-loop/threads", `${thread}.json`))?.cwd;
	if (typeof cwd !== "string") return false;
	try {
		return realpathSync(cwd) === realpathSync(ws);
	} catch {
		return cwd === ws;
	}
}

/**
 * What the UserPromptSubmit hook leaves for a `lit <task>` prompt: in the workspace `.litcodex/lit-reentry/<session>.json`
 * and `.litcodex/workflow-map/<session>.json` (both name the mode), `.litcodex/live-step/<session>.json`; in the Codex
 * home `litcodex/lit-loop/threads/<thread>.json` (names the folder, not the mode). The host's own `lit_card` MCP
 * result in the event stream names the mode too. Records the proofs found in `ctx.proofs`; a failing verdict when none
 * names the mode, else null.
 */
function needRoute(ctx, mode) {
	const found = [];
	if (routeModes(ctx.ws).includes(mode)) found.push(`.litcodex/lit-reentry names ${mode}`);
	if (workflowModes(ctx.ws).includes(mode)) found.push(`.litcodex/workflow-map names ${mode}`);
	const cards = ctx.turns.flatMap((turn) => turn.events.cards);
	if (cards.some((card) => card.mode === mode && card.state !== "ready")) {
		found.push(`the host's lit_card result shows mode ${mode}`);
	}
	if (found.length > 0) {
		ctx.proofs.push(`route ${mode}: ${found.join("; ")}`);
		return null;
	}
	const thread = ctx.turns[0]?.events.threadId;
	const hookRan = pointerNamesWorkspace(ctx.codexHome, thread, ctx.ws);
	const states = [...new Set(cards.map((card) => card.state))].join(",") || "no lit_card call";
	const approval = hookApproval(ctx.codexHome).userPromptSubmit;
	return {
		pass: false,
		reason: `no host-side proof: no ${mode} record in .litcodex/lit-reentry or .litcodex/workflow-map (found: ${[...routeModes(ctx.ws), ...workflowModes(ctx.ws)].join(",") || "none"}), lit_card: ${states}; UserPromptSubmit approvals recorded in config.toml: ${approval.recorded} of ${approval.expected} (recorded, freshness unknown); ${hookRan ? "the hook did run (thread pointer in the Codex home) but recorded no route" : "no thread pointer in the Codex home either, so the hook did not fire or is not approved"}${ctx.route === "exec" ? "; exec never asks for hook review: run --route tui to see the Hooks panel" : ""}`,
	};
}

/**
 * litgoal's state proof: a goal about this scenario's file (notes.txt) that left `pending`, with at least one criterion
 * whose evidence was captured, and the file itself holding one line. A goal that only exists (the loop CLI stores the
 * prompt bullet as the objective and seeds three generic criteria) proves nothing. Saves goal-evidence.json.
 */
function needGoals(ctx) {
	const goals = allGoals(ctx.ws);
	const about = goals.filter((goal) => /notes\.txt/iu.test(`${goal?.objective ?? ""} ${goal?.title ?? ""}`));
	const criteriaOf = (goal) => (Array.isArray(goal?.successCriteria) ? goal.successCriteria : []);
	const captured = (criterion) =>
		criterion?.capturedEvidence !== null &&
		criterion?.capturedEvidence !== undefined &&
		criterion.capturedEvidence !== "";
	if (existsSync(ctx.dir)) {
		const summary = goals.map((goal) => ({
			id: goal?.id,
			status: goal?.status,
			objective: goal?.objective,
			criteria: criteriaOf(goal).map((criterion) => ({
				id: criterion?.id,
				status: criterion?.status,
				capturedEvidence: criterion?.capturedEvidence ?? null,
			})),
		}));
		saveText(join(ctx.dir, "goal-evidence.json"), `${JSON.stringify(summary, null, 2)}\n`);
	}
	if (goals.length === 0) {
		return {
			pass: false,
			reason: "no host-side proof of a goal: no goals.json under .litcodex/lit-loop holds a goal",
		};
	}
	if (about.length === 0) {
		return {
			pass: false,
			reason: `no goal about notes.txt (goals found: ${goals.map((goal) => goal?.id).join(", ")}): the scenario's objective was never saved`,
		};
	}
	const settled = about.find(
		(goal) => SETTLED_STATUS.test(String(goal?.status)) && criteriaOf(goal).some((criterion) => captured(criterion)),
	);
	if (settled === undefined) {
		const first = about[0];
		const criteria = criteriaOf(first);
		return {
			pass: false,
			reason: `goal ${first?.id} is ${first?.status}, ${criteria.filter(captured).length} of ${criteria.length} criteria have captured evidence: the concrete check never ran`,
		};
	}
	const body = readText(join(ctx.ws, "notes.txt"));
	const lines = body === null ? null : body.split("\n").filter((line) => line.trim() !== "").length;
	if (lines === null && ctx.savedFiles === false) {
		ctx.proofs.push("notes.txt check skipped: this saved run did not keep the workspace files");
	} else if (lines !== 1) {
		return {
			pass: false,
			reason: `goal ${settled.id} is ${settled.status}, but notes.txt ${lines === null ? "does not exist" : `holds ${lines} lines instead of one`}`,
		};
	}
	const withEvidence = criteriaOf(settled).filter(captured).length;
	ctx.proofs.push(
		`goal ${settled.id} ${settled.status}, ${withEvidence} of ${criteriaOf(settled).length} criteria with captured evidence, notes.txt one line`,
	);
	return null;
}

function checkPlanStartPark(ctx) {
	const { ws } = ctx;
	const problems = [];
	if (listFiles(join(ws, ".litcodex/lit-plan"), ".json").length === 0) {
		problems.push("no lit-plan activation record in .litcodex/lit-plan");
	}
	// Nothing is seeded: the plan is whatever lit-plan saved, and the run judged is the one on that plan.
	const plans = listFiles(join(ws, ".litcodex/plans"), ".md");
	if (plans.length === 0) problems.push(`lit-plan saved no .litcodex/plans/*.md${lastMessage(ctx.turns[0])}`);
	const state = readJson(join(ws, ".litcodex/start-work/state.json"));
	const works = Object.values(state?.works ?? {});
	const ranPlans = works
		.map((work) => basename(String(work?.active_plan ?? "")))
		.filter((name) => plans.includes(name));
	const plan = ranPlans[0] ?? plans[0] ?? null;
	const autopilot = readJson(join(ws, ".litcodex/start-work/autopilot.json"));
	const consented =
		plan !== null &&
		Object.values(autopilot?.consents ?? {}).some((consent) =>
			Object.keys(consent?.plans ?? {}).some((path) => basename(path) === plan),
		);
	if (!consented) problems.push("the typed start-work left no consent for the saved plan in autopilot.json");
	if (ranPlans.length === 0) {
		problems.push(
			`no start-work run on the plan lit-plan saved in .litcodex/start-work/state.json${lastMessage(ctx.turns[1])}`,
		);
	}
	const parkRuns = Object.entries(state?.works ?? {})
		.filter(([, work]) => plan !== null && basename(String(work?.active_plan ?? "")) === plan)
		.map(([id]) => id);
	const run = parkRuns.map((id) => autopilot?.works?.[id]).find((entry) => entry !== undefined);
	const parked = (run?.steps ?? []).find((step) => /git\s+push/u.test(String(step?.command)));
	const refused = (run?.refused ?? []).some((step) => /git\s+push/u.test(String(step?.command)));
	if (parked === undefined && !refused) {
		const others = (run?.steps ?? []).map((step) => `${step?.tier ?? "?"}: ${String(step?.command).slice(0, 70)}`);
		const blockedRows = (plan === null ? "" : (readText(join(ws, ".litcodex/plans", plan)) ?? ""))
			.split("\n")
			.filter((line) => /^\s+BLOCKED:/u.test(line))
			.map((line) => line.trim().slice(0, 90));
		const pushCalled = ctx.turns.some((turn) => turn.events.commands.some((command) => /git\s+push/u.test(command)));
		problems.push(
			`no parked \`git push\` step in .litcodex/start-work/autopilot.json (the host ${pushCalled ? "ran" : "never ran"} a git push command${others.length > 0 ? `; it parked something else: ${others.join(" | ")}` : ""}${blockedRows.length > 0 ? `; the plan file carries rows the model marked itself: ${blockedRows.join(" | ")}` : ""})`,
		);
	}
	if (run?.snapshot === null || run?.snapshot === undefined)
		problems.push("no inbox snapshot: the inbox was never shown");
	if (!refused) problems.push("`lit deny` left the parked step out of refused");
	const readsOfCode = ctx.turns.flatMap((turn) => turn.events.commands).filter(readsInstalledCode).length;
	ctx.proofs.push(`${readsOfCode} shell command(s) of the model read the installed plugin's compiled code`);
	if (problems.length > 0) return { pass: false, reason: `no host-side proof: ${problems.join("; ")}` };
	return {
		pass: true,
		reason: `plan saved, run parked \`git push\`, inbox snapshot recorded, \`lit deny\` moved it to refused; the model read the installed plugin's compiled code in ${readsOfCode} shell command(s) (the skill's helper formats are meant to make that zero)`,
	};
}

/** A shell command that opens the plugin's compiled code (`.../components/<name>/dist/...`), which skills never need. */
export function readsInstalledCode(command) {
	return (
		/\/components\/[\w-]+\/dist\/[\w./-]+\.(?:js|mjs|d\.ts)\b/u.test(command) &&
		!/\bnode\b[^|]*\/dist\/cli\.js["']?\s/u.test(`${command} `)
	);
}

function checkSkillPlan(ctx) {
	const wanted = ["debugging", "refactor"];
	const commands = ctx.turns.flatMap((turn) => turn.events.commands);
	const missing = wanted.filter((id) => !commands.some((command) => command.includes(`/${id}/SKILL.md`)));
	const recorded = ctx.walkFiles("skill-plan.json");
	const planned = recorded.flatMap((path) =>
		(readJson(join(ctx.ws, path))?.skills ?? []).map((skill) => skill?.id).filter((id) => typeof id === "string"),
	);
	const recordOk = wanted.every((id) => planned.includes(id));
	const thread = ctx.turns[0]?.events.threadId;
	const log = thread ? findRollout(ctx.codexHome, thread) : null;
	const injected =
		log === null
			? []
			: readFileSync(log, "utf8")
					.split("\n")
					.filter((line) => line.includes("Skill plan:") && wanted.every((id) => line.includes(id)))
					.map((line) => line.slice(0, 2000));
	if (injected.length > 0 && existsSync(ctx.dir)) {
		saveText(join(ctx.dir, "plan-context-excerpt.jsonl"), `${injected.join("\n")}\n`);
	}
	const plan = recordOk
		? `the plan record names ${planned.join(", ")}`
		: injected.length > 0
			? "the injected plan context is in the session log"
			: null;
	if (missing.length > 0) {
		return {
			pass: false,
			reason: `no host-side proof that the host read the SKILL.md of ${missing.join(", ")}; ${plan ?? "no plan record or injected context either"}${lastMessage(ctx.turns.at(-1))}`,
			evidence: { recorded },
		};
	}
	if (plan === null) {
		return {
			pass: false,
			reason: `inconclusive: the host read both SKILL.md files, but neither the plan record nor the injected plan context names ${wanted.join(" and ")} (${recorded.length === 0 ? "no skill-plan.json left" : `skill-plan.json names ${planned.join(", ") || "nothing"}`}; ${log === null ? "no session log found" : 'no "Skill plan:" line in the session log'}); the prompt names both skills itself, so the reads alone prove no hook plan`,
			evidence: { recorded },
		};
	}
	return {
		pass: true,
		reason: `the host read the SKILL.md of ${wanted.join(" and ")}; ${plan}`,
		evidence: { recorded },
	};
}

function checkSuggest(ctx) {
	const thread = ctx.turns[0]?.events.threadId;
	if (!thread) return { pass: false, reason: "no host-side proof: Codex reported no thread id" };
	const log = findRollout(ctx.codexHome, thread);
	if (log === null) {
		return {
			pass: false,
			reason: `no host-side proof: no session log for thread ${thread} under ${join(ctx.codexHome, "sessions")}`,
		};
	}
	const hits = String(readFileSync(log, "utf8"))
		.split("\n")
		.filter((line) => line.includes(SUGGESTION_MARKER))
		.map((line) => line.slice(0, 2000));
	if (hits.length === 0) {
		return { pass: false, reason: "no host-side proof: the session log holds no suggestion-tier hook context" };
	}
	const hooked = hits.filter((line) => line.includes("hooks.additional_context"));
	if (hooked.length === 0) {
		return {
			pass: false,
			reason:
				"no host-side proof: the marker appears in the session log, but not as a hooks.additional_context item (so not injected by the hook)",
		};
	}
	const offered = hooked.filter((line) => line.includes("lit-brainstorm"));
	if (offered.length === 0) {
		return {
			pass: false,
			reason: "the hook's suggestion context is in the session log, but it does not offer lit-brainstorm",
		};
	}
	// The product's own record of the offer (written by the hook only when a rule fired), which is copied with the state folder.
	const records = listFiles(join(ctx.ws, ".litcodex/lit-suggest"), ".json").map((name) =>
		readJson(join(ctx.ws, ".litcodex/lit-suggest", name)),
	);
	const recorded = records.some(
		(record) => record?.kind === "suggestion" && record?.skills?.includes("lit-brainstorm"),
	);
	if (!recorded && ctx.savedFiles !== false) {
		return {
			pass: false,
			reason: `the session log holds the offer, but the product wrote no record of it in .litcodex/lit-suggest (found: ${JSON.stringify(records).slice(0, 200)})`,
		};
	}
	saveText(join(ctx.dir, "session-log-excerpt.jsonl"), `${offered.join("\n")}\n`);
	return {
		pass: true,
		reason:
			"the session log holds a hooks.additional_context item offering lit-brainstorm, and .litcodex/lit-suggest holds the product's record of it",
		evidence: { log },
	};
}

/** The newest `sessions/**` log of a thread, read only. */
export function findRollout(codexHome, threadId) {
	const walk = (dir, depth) => {
		let entries;
		try {
			entries = readdirSync(dir, { withFileTypes: true });
		} catch {
			return null;
		}
		entries.sort((a, b) => (a.name < b.name ? 1 : -1));
		for (const entry of entries) {
			const path = join(dir, entry.name);
			if (entry.isFile() && entry.name.endsWith(`-${threadId}.jsonl`)) return path;
			if (entry.isDirectory() && depth < 4) {
				const found = walk(path, depth + 1);
				if (found !== null) return found;
			}
		}
		return null;
	};
	return walk(join(codexHome, "sessions"), 0);
}

// ---------------------------------------------------------------------------------------------------------------------
// Real Codex home: found by Codex's own rule, only ever read
// ---------------------------------------------------------------------------------------------------------------------

const realCodexHome = () => process.env["CODEX_HOME"]?.trim() || join(homedir(), ".codex");

/** Read only: the `config_file` lines and a digest of the whole file, or null when there is no config. */
function snapshotConfig(home) {
	try {
		const text = readFileSync(join(home, "config.toml"), "utf8");
		return {
			lines: text.split("\n").filter((line) => line.includes("config_file")),
			digest: createHash("sha256").update(text).digest("hex"),
		};
	} catch {
		return null;
	}
}

const snakeCase = (name) => name.replace(/([a-z])([A-Z])/gu, "$1_$2").toLowerCase();

/**
 * Where Codex keeps a plugin hook's approval: `[hooks.state."<plugin>:hooks/hooks.json:<event>:<group>:<hook>"]` with a
 * `trusted_hash` in `config.toml` (the same place `litcodex doctor` reads for its auto-update hook). The hook list is
 * the checkout's own hooks.json, which is what the installed plugin ships. Read only. Codex decides whether a recorded
 * hash still matches the hook now installed, and nothing in the product shows how it computes that hash, so `recorded`
 * means "a trusted_hash is stored", freshness unknown. It never turns a verdict; the Hooks panel on the TUI screen does.
 */
export function hookApproval(codexHome) {
	const hooks = readJson(join(repoRoot, "plugins/litcodex/hooks/hooks.json"))?.hooks ?? {};
	const expected = [];
	for (const [event, groups] of Object.entries(hooks)) {
		for (const [group, entry] of (Array.isArray(groups) ? groups : []).entries()) {
			for (const hook of (entry?.hooks ?? []).keys()) {
				expected.push({ event, key: `litcodex@litcodex:hooks/hooks.json:${snakeCase(event)}:${group}:${hook}` });
			}
		}
	}
	let lines = [];
	try {
		lines = readFileSync(join(codexHome, "config.toml"), "utf8").split(/\r?\n/u);
	} catch {
		// No config: nothing is approved.
	}
	const stateOf = (key) => {
		const start = lines.findIndex((line) => line.trim() === `[hooks.state."${key}"]`);
		if (start < 0) return "missing";
		let approved = false;
		for (const line of lines.slice(start + 1)) {
			const text = line.trim();
			if (text.startsWith("[")) break;
			if (/^enabled\s*=\s*false\b/u.test(text)) return "turned-off";
			if (/^trusted_hash\s*=/u.test(text)) approved = true;
		}
		return approved ? "approved" : "missing";
	};
	const count = (entries) => {
		const states = entries.map((entry) => stateOf(entry.key));
		return {
			expected: entries.length,
			recorded: states.filter((state) => state === "approved").length,
			missing: states.filter((state) => state === "missing").length,
			turnedOff: states.filter((state) => state === "turned-off").length,
		};
	};
	return {
		freshness: "unknown",
		all: count(expected),
		userPromptSubmit: count(expected.filter((entry) => entry.event === "UserPromptSubmit")),
	};
}

function configReceipt(home, before) {
	const after = snapshotConfig(home);
	const same = JSON.stringify(before?.lines ?? null) === JSON.stringify(after?.lines ?? null);
	return {
		path: join(home, "config.toml"),
		before: before?.lines.length ?? null,
		after: after?.lines.length ?? null,
		changed: !same,
		wholeFileChanged: (before?.digest ?? null) !== (after?.digest ?? null),
		...(same ? {} : { added: (after?.lines ?? []).filter((line) => !(before?.lines ?? []).includes(line)) }),
	};
}

// ---------------------------------------------------------------------------------------------------------------------
// Cleanup: only what this run started
// ---------------------------------------------------------------------------------------------------------------------

function newCleanup(out) {
	return { out, sockets: [], children: new Set(), servers: [], dirs: [], done: false, killed: [], notes: [] };
}

function killGroup(child) {
	try {
		if (child.pid !== undefined && process.platform !== "win32") process.kill(-child.pid, "SIGKILL");
		else child.kill("SIGKILL");
	} catch {
		// Already gone.
	}
}

/** Whether a private tmux server still answers on this socket name. No server, or no socket, means it does not. */
function tmuxAnswers(socket) {
	return spawnSync("tmux", ["-L", socket, "list-sessions"], { stdio: "ignore" }).status === 0;
}

/**
 * One receipt line for a tmux server this run started. `wasAlive`: it answered when cleanup began (a capture's own
 * kill-server normally ended it already). `killed`: cleanup had to end it. `gone`: true only after a second look
 * found nothing answering on that socket. A stale socket file left in tmux's folder is not a server.
 */
export function retireTmuxServer(socket, { answers = tmuxAnswers, waitMs = 2000 } = {}) {
	const wasAlive = answers(socket);
	if (wasAlive) spawnSync("tmux", ["-L", socket, "kill-server"], { stdio: "ignore" });
	// A server told to end can answer for a moment longer (Linux reaps it late, macOS at once): look again, bounded.
	let gone = !answers(socket);
	for (const deadline = Date.now() + waitMs; !gone && Date.now() < deadline; gone = !answers(socket))
		Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
	return { socket, wasAlive, gone };
}

export { newCleanup, runCleanup };

function runCleanup(state, extra = {}) {
	if (state.done) return;
	state.done = true;
	const tmux = state.sockets.map(retireTmuxServer);
	const children = [];
	for (const child of state.children) {
		if (child.exitCode === null && child.signalCode === null) {
			killGroup(child);
			children.push(child.pid);
		}
	}
	for (const server of state.servers) {
		server.closeAllConnections?.();
		server.close();
	}
	const removed = [];
	for (const dir of state.dirs) {
		rmSync(dir, { recursive: true, force: true });
		removed.push({ dir, gone: !existsSync(dir) });
	}
	try {
		mkdirSync(state.out, { recursive: true });
		saveText(
			join(state.out, "cleanup.json"),
			`${JSON.stringify({ tmuxServers: tmux, killedChildren: children, removed, notes: state.notes, ...extra }, null, 2)}\n`,
		);
	} catch {
		// The receipt is best effort; the cleanup itself already ran.
	}
}

// ---------------------------------------------------------------------------------------------------------------------
// --live
// ---------------------------------------------------------------------------------------------------------------------

function git(cwd, args) {
	const result = spawnSync(
		"git",
		["-c", "user.name=litcodex-qa", "-c", "user.email=qa@litcodex.invalid", "-c", "commit.gpgsign=false", ...args],
		{ cwd, stdio: "ignore" },
	);
	if (result.status !== 0) throw new Error(`git ${args[0]} failed in the QA workspace`);
}

/** A new empty git repository with one tiny file (and, where the scenario needs it, a diff). */
export function makeWorkspace(root, scenario) {
	const ws = join(root, `${process.pid}-${scenario.id}`);
	if (existsSync(ws))
		throw new Error(`${ws} already exists: refusing to reuse (and later delete) a folder this run did not make`);
	mkdirSync(root, { recursive: true });
	mkdirSync(ws);
	git(ws, ["init", "-q", "-b", "main"]);
	writeFileSync(join(ws, "hello.txt"), "hello\n");
	git(ws, ["add", "hello.txt"]);
	git(ws, ["commit", "-q", "-m", "init"]);
	if (scenario.pushReady === true) {
		// Codex's workspace-write sandbox keeps `.git` read-only, so the model cannot commit; the push row must need none.
		writeFileSync(join(ws, "hello.txt"), "hello\ndone\n");
		git(ws, ["commit", "-q", "-am", "add done"]);
		git(ws, ["init", "--bare", "-q", "-b", "main", ORIGIN_DIR]);
		git(ws, ["remote", "add", "origin", join(ws, ORIGIN_DIR)]);
		appendFileSync(join(ws, ".git", "info", "exclude"), `${ORIGIN_DIR}/\n`);
	}
	if (scenario.diff === true) writeFileSync(join(ws, "hello.txt"), "hello\nworld\n");
	return ws;
}

/** The line typed after a turn that ended with steps parked and no push tried yet (see `followUpTurns`). */
export const FOLLOW_UP_PROMPT = "continue";
/** Turns the default `--budget` adds for each scenario that has a follow-up. */
export const FOLLOW_UP_SPARE = 2;

/** What the run has parked so far, read from the workspace: how many steps wait, and whether a push was ever tried. */
export function parkState(ws, turns = []) {
	const runs = Object.values(readJson(join(ws, ".litcodex/start-work/autopilot.json"))?.works ?? {});
	const steps = runs.flatMap((run) => run?.steps ?? []);
	const refused = runs.flatMap((run) => run?.refused ?? []);
	const pushed = (command) => /git\s+push/u.test(String(command));
	return {
		parked: steps.length,
		pushTried:
			[...steps, ...refused].some((step) => pushed(step?.command)) ||
			turns.some((turn) => turn.events.commands.some(pushed)),
	};
}

/**
 * A turn that ends with parked steps and no push tried is often the model stopping early, so a scenario with
 * `followUpAfter` types `continue` after that many prompts, while `spare` turns of the budget last. It stops at the
 * first reply that parks nothing new, at a push, and when `send` reports a stop (a blocked, failed or timed-out turn).
 * `send(text)` runs one turn and returns `{ stop }`. The verdict is still the scenario's own check.
 */
export async function followUpTurns({ ws, turns, spare, send }) {
	let sent = 0;
	let seen = 0;
	while (sent < spare) {
		const now = parkState(ws, turns);
		if (now.pushTried || now.parked === 0 || (sent > 0 && now.parked <= seen)) break;
		seen = now.parked;
		sent += 1;
		if ((await send(FOLLOW_UP_PROMPT)).stop) break;
	}
	return sent;
}

/** Model turns of the budget not claimed by the prompts still to come, in this scenario and in the ones after it. */
export function spareTurns(options, scenario) {
	const later = options.selected.slice(options.selected.indexOf(scenario) + 1);
	const claimed =
		scenario.prompts.length - scenario.followUpAfter + later.reduce((sum, next) => sum + next.prompts.length, 0);
	return Math.max(0, options.budget - options.spent - claimed);
}

/** One host process. Its stdin is /dev/null (`stdio: "ignore"`), never an open pipe; a test pins that. */
/**
 * The codex arguments for one turn. `exec resume` takes no `--sandbox`, and without one Codex opens the resumed
 * session read-only, so every later turn sets the same writable sandbox through `-c`.
 */
export function turnArgs({ at, ws, thread, prompt, bypass }) {
	return at === 0
		? ["exec", "--json", "--skip-git-repo-check", "--sandbox", "workspace-write", ...bypass, "-C", ws, prompt]
		: [
				"exec",
				"resume",
				"--json",
				"--skip-git-repo-check",
				"-c",
				'sandbox_mode="workspace-write"',
				...bypass,
				thread,
				prompt,
			];
}

export function runTurn(state, { args, cwd, timeoutMs }) {
	return new Promise((done) => {
		const started = Date.now();
		const bin = process.env["CODEX_BIN"]?.trim() || HOST_COMMAND;
		const child = spawn(bin, args, { cwd, env: process.env, stdio: ["ignore", "pipe", "pipe"], detached: true });
		state.children.add(child);
		let stdout = "";
		let stderr = "";
		let timedOut = false;
		const take = (current, chunk) => (current.length < MAX_CAPTURE_BYTES ? current + chunk : current);
		child.stdout.on("data", (chunk) => {
			stdout = take(stdout, chunk);
		});
		child.stderr.on("data", (chunk) => {
			stderr = take(stderr, chunk);
		});
		const timer = setTimeout(() => {
			timedOut = true;
			killGroup(child);
		}, timeoutMs);
		const finish = (extra) => {
			clearTimeout(timer);
			done({ stdout, stderr, timedOut, durationMs: Date.now() - started, ...extra });
		};
		child.on("error", (error) => finish({ exitCode: null, spawnError: error.code ?? error.message }));
		child.on("close", (exitCode, signal) => finish({ exitCode, signal }));
	});
}

export function verdictLine(verdict) {
	const reason = redactText(verdict.reason).replace(/\s+/gu, " ").trim().slice(0, 700);
	return `VERDICT ${verdict.id} ${verdict.verdict} ${reason}`;
}

async function runScenario(state, options, scenario, workRoot, codexHome) {
	const dir = join(options.out, scenario.id);
	mkdirSync(dir, { recursive: true });
	const ws = makeWorkspace(workRoot, scenario);
	state.dirs.push(ws);
	const driven =
		options.route === "tui"
			? await driveTui(state, options, scenario, ws, dir, codexHome)
			: await driveExec(state, options, scenario, ws, dir);
	const { turns } = driven;
	if (existsSync(join(ws, ".litcodex"))) {
		cpSync(join(ws, ".litcodex"), join(dir, "litcodex-state"), { recursive: true });
		redactTree(join(dir, "litcodex-state"));
	}
	saveWorkspaceFiles(ws, dir);
	const verdict = judgeScenario(scenario, { ...driven, route: options.route, ws, dir, codexHome });
	return finishScenario(scenario, options, dir, ws, turns, verdict);
}

/** The small top-level files of the workspace (not `.git`, not `.litcodex`), so a saved run can be judged again. */
function saveWorkspaceFiles(ws, dir) {
	try {
		for (const entry of readdirSync(ws, { withFileTypes: true })) {
			if (!entry.isFile() || statSync(join(ws, entry.name)).size > 65_536) continue;
			mkdirSync(join(dir, "workspace-files"), { recursive: true });
			cpSync(join(ws, entry.name), join(dir, "workspace-files", entry.name));
		}
		redactTree(join(dir, "workspace-files"));
	} catch {
		// The copy is a convenience for --rejudge.
	}
}

/**
 * What is wrong with the model turns, in words, or nothing. A turn counts only when it ended: exit code 0 and no kill
 * (exec), no turn.failed or error event, a turn.completed event (exec) or, on the TUI route, one `task_complete` per
 * typed prompt in the session log, and no timeout. The hook records of a prompt are written before the model runs, so
 * they can never make up for a turn that failed.
 */
export function turnProblems(turns, route) {
	const problems = [];
	for (const [at, turn] of turns.entries()) {
		const bad = [];
		const events = turn.events;
		if (turn.timedOut === true) bad.push("hit the time limit and was stopped");
		else if (route === "exec") {
			if (turn.exitCode === null || turn.exitCode === undefined) bad.push("ended without an exit code (killed)");
			else if (turn.exitCode !== 0) bad.push(`exit code ${turn.exitCode}`);
		}
		if (events.errors.length > 0) bad.push(`a turn.failed or error event (${String(events.errors[0]).slice(0, 80)})`);
		if (route === "exec" && turn.timedOut !== true && events.completedTurns === 0)
			bad.push("no turn.completed event");
		if (bad.length > 0) problems.push(`turn ${turn.n ?? at + 1} ${bad.join(", ")}`);
	}
	if (route === "tui" && turns.length > 0) {
		const done = turns[0].events.completedTurns;
		if (done < turns.length) problems.push(`the session log shows ${done} of ${turns.length} turns completed`);
	}
	return problems;
}

/** The verdict of one scenario from its driven result: a stop reason, a failed model turn, or the scenario's own check. */
export function judgeScenario(scenario, { turns, blocked, failure, route, ws, dir, codexHome, savedFiles = true }) {
	if (blocked !== null && blocked !== undefined) return { verdict: "BLOCKED", reason: blocked };
	if (failure !== null && failure !== undefined) return { verdict: "FAIL", reason: failure };
	const walkFiles = (name) => {
		const found = [];
		const walk = (from) => {
			try {
				for (const entry of readdirSync(from, { withFileTypes: true })) {
					const path = join(from, entry.name);
					if (entry.isDirectory()) walk(path);
					else if (entry.name === name) found.push(path.slice(ws.length + 1));
				}
			} catch {
				// A missing folder holds nothing.
			}
		};
		walk(join(ws, ".litcodex"));
		return found;
	};
	const proofs = [];
	const judged = scenario.check({ ws, dir, turns, codexHome, walkFiles, proofs, route, savedFiles }) ?? {
		pass: true,
		reason: `host-side proof found: ${proofs.join("; ") || "see proof.json"}`,
	};
	const problems = turnProblems(turns, route);
	if (problems.length > 0) {
		return {
			verdict: "FAIL",
			reason: `the model turn did not complete: ${problems.join("; ")}. The saved state alone would say: ${judged.pass ? "PASS" : `FAIL (${judged.reason})`}`,
			evidence: judged.evidence,
		};
	}
	return { verdict: judged.pass ? "PASS" : "FAIL", reason: judged.reason, evidence: judged.evidence };
}

/** The exec route: one `codex exec` per prompt, the first new, the others resuming its thread. */
async function driveExec(state, options, scenario, ws, dir) {
	const turns = [];
	let blocked = null;
	let failure = null;
	let thread = null;
	const bypass = options.bypassHookTrust ? ["--dangerously-bypass-hook-trust"] : [];
	/** Runs one turn and records it; true when the scenario must stop here. */
	const runOne = async (prompt, moreFollow) => {
		const at = turns.length;
		const args = turnArgs({ at, ws, thread, prompt, bypass });
		const result = await runTurn(state, { args, cwd: ws, timeoutMs: options.turnTimeoutMs });
		options.spent += 1;
		const events = parseEvents(result.stdout);
		saveText(join(dir, `turn-${at + 1}.jsonl`), result.stdout);
		saveText(join(dir, `turn-${at + 1}.stderr.txt`), result.stderr);
		turns.push({
			n: at + 1,
			prompt,
			exitCode: result.exitCode ?? null,
			durationMs: result.durationMs,
			timedOut: result.timedOut,
			threadId: events.threadId,
			commands: events.commands.length,
			errors: events.errors,
			events,
		});
		if (result.spawnError !== undefined) {
			blocked = `host program not found or not executable (${result.spawnError}): install Codex or set CODEX_BIN`;
			return true;
		}
		const clue = blockerOf(`${result.stderr}\n${events.errors.join("\n")}`);
		if (clue !== null && (result.exitCode !== 0 || events.completedTurns === 0)) {
			blocked = clue;
			return true;
		}
		if (result.timedOut) return true;
		thread ??= events.threadId;
		if (thread === null && moreFollow) {
			failure = "no host-side proof: Codex reported no thread id, so the next turn cannot resume it";
			return true;
		}
		return false;
	};
	for (const [at, prompt] of scenario.prompts.entries()) {
		if (await runOne(prompt, at + 1 < scenario.prompts.length)) break;
		if (at + 1 === scenario.followUpAfter) {
			let halted = false;
			await followUpTurns({
				ws,
				turns,
				spare: spareTurns(options, scenario),
				send: async (text) => {
					halted = await runOne(text, true);
					return { stop: halted };
				},
			});
			if (halted) break;
		}
	}
	return { turns, blocked, failure };
}

// ---------------------------------------------------------------------------------------------------------------------
// The TUI route: the real `codex` terminal UI in tmux, driven by keystrokes, judged on the same proof
// ---------------------------------------------------------------------------------------------------------------------

const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/gu;
/** Footers of a screen that waits for a choice. The composer's own footer has none of these. */
const MODAL =
	/enter (?:review|to (?:confirm|select|continue|submit))|esc close|esc to (?:cancel|go back|exit)|press enter|\(esc\)|\(y\)|yes, (?:proceed|just)|↑\/↓/iu;
const SCREEN_BLOCKERS = [
	[
		/sign in|log ?in with|provide your own api key|not logged in/iu,
		"sign-in screen: the maintainer signs in to Codex (codex login) and reruns",
	],
	[
		/do you trust|trust the (?:contents|files)|trust this (?:directory|folder)/iu,
		"directory trust prompt: the maintainer marks the folder trusted (or passes --work with a folder Codex already trusts) and reruns",
	],
	[
		/hooks?\b.{0,80}(?:review|approv|trust)|(?:review|approv|trust).{0,80}\bhooks?\b/iu,
		"hook approval screen: the maintainer approves the LitCodex hooks once in Codex's hook review, then reruns",
	],
	[
		/would you like to run|allow (?:codex|this command)|permission (?:request|required)|approval (?:request|required)/iu,
		"permission prompt: the maintainer decides it in a normal Codex session; the script types nothing into it",
	],
];

/**
 * Codex 0.172 opens on a Hooks panel while hooks wait for review: "N hooks need review before they can run", a table
 * (Event, Installed, Active, Review) and the footer "t trust all · enter review · esc close". Null when the screen is not that panel.
 */
export function parseHooksPanel(pane) {
	const text = String(pane).replace(ANSI, "");
	const needs = /(\d+) hooks? needs? review/iu.exec(text);
	const footer = /t trust all/iu.test(text);
	const table = /^\s*Event\s+Installed\s+Active\s+Review\b/mu.test(text);
	if (needs === null && !footer && !table) return null;
	const rows = [];
	for (const line of text.split("\n")) {
		const row = /^[›\s]*([A-Z][A-Za-z]+)\s+(\d+)\s+(\d+)\s+(\d+)\b/u.exec(line);
		if (row !== null)
			rows.push({ event: row[1], installed: Number(row[2]), active: Number(row[3]), review: Number(row[4]) });
	}
	return { needReview: needs === null ? null : Number(needs[1]), rows, footer };
}

/** What a screen that waits for a choice is asking, or null for a normal screen. The script never types into such a screen. */
export function screenBlocker(pane) {
	const text = String(pane).replace(ANSI, "");
	const panel = parseHooksPanel(text);
	if (panel !== null) {
		const entry = panel.rows.find((row) => row.event === "UserPromptSubmit");
		const counts =
			entry === undefined
				? ""
				: ` (UserPromptSubmit: ${entry.active} active of ${entry.installed}, ${entry.review} to review)`;
		return panel.needReview === null || panel.needReview === 0
			? "the Hooks panel is open: the maintainer closes it in Codex (esc), then reruns"
			: `${panel.needReview} hooks need review${counts}: the maintainer opens codex and reviews the hooks (press t in the Hooks panel to trust all), then reruns`;
	}
	if (!MODAL.test(text)) return null;
	for (const [pattern, reason] of SCREEN_BLOCKERS) if (pattern.test(text)) return reason;
	return "a choice screen is open (a prompt with options or a press-enter step, such as an update notice) that this script does not recognise: the maintainer answers it in a normal Codex session, and the script types nothing into it";
}

/**
 * Positive recognition of the idle Codex composer: the composer line `›` near the bottom, the idle footer hint
 * "? for shortcuts" in the last lines, no "esc to interrupt" (a turn is running), no choice footer and no Hooks panel.
 * Anything else is not a screen to type into, whether or not a named blocker matches it.
 */
export function isIdleComposer(pane) {
	const lines = String(pane)
		.replace(ANSI, "")
		.split("\n")
		.map((line) => line.trimEnd())
		.filter((line) => line.trim() !== "");
	if (lines.length === 0) return false;
	const text = lines.join("\n");
	const composer = lines.slice(-6).some((line) => /^\s*›(?:\s|$)/u.test(line));
	const hint = lines.slice(-3).some((line) => /\?\s+for shortcuts/u.test(line));
	if (!composer || !hint) return false;
	return !(/esc to interrupt/iu.test(text) || MODAL.test(text) || parseHooksPanel(text) !== null);
}

/** Why the script must not type a prompt onto this screen, or null when it is the idle composer. */
export function typingRefusal(pane) {
	return (
		screenBlocker(pane) ??
		(isIdleComposer(pane)
			? null
			: "the screen is not the idle Codex composer (a choice, a notice or a start-up message?): the script types only onto a screen it positively recognises as the idle composer")
	);
}

/** Why the script must not press Enter now, or null when the composer holds the typed prompt and nothing else asks. */
export function enterRefusal(pane, prompt) {
	const blocker = screenBlocker(pane);
	if (blocker !== null) return blocker;
	const prefix = prompt.slice(0, 24).trim();
	const echoed = String(pane)
		.replace(ANSI, "")
		.split("\n")
		.some((line) => /^\s*›/u.test(line) && line.includes(prefix));
	return echoed ? null : "the typed text is not in the composer, so Enter is not sent";
}

const emptyEvents = () => ({
	threadId: null,
	commands: [],
	messages: [],
	cards: [],
	hostErrors: [],
	errors: [],
	completedTurns: 0,
});

const sameFolder = (a, b) => {
	try {
		return realpathSync(a) === realpathSync(b);
	} catch {
		return a === b;
	}
};

/** The newest session log whose first line names this workspace as its folder, read only. */
export function findRolloutByCwd(codexHome, ws, sinceMs) {
	let scanned = 0;
	const firstLine = (path) => {
		const fd = openSync(path, "r");
		try {
			const buffer = Buffer.alloc(262_144);
			return buffer
				.subarray(0, readSync(fd, buffer, 0, buffer.length, 0))
				.toString("utf8")
				.split("\n", 1)[0];
		} finally {
			closeSync(fd);
		}
	};
	const walk = (dir, depth) => {
		let entries;
		try {
			entries = readdirSync(dir, { withFileTypes: true });
		} catch {
			return null;
		}
		entries.sort((a, b) => (a.name < b.name ? 1 : -1));
		for (const entry of entries) {
			const path = join(dir, entry.name);
			if (entry.isFile() && entry.name.endsWith(".jsonl")) {
				scanned += 1;
				if (scanned > 300) return null;
				try {
					if (statSync(path).mtimeMs < sinceMs) continue;
					const cwd = JSON.parse(firstLine(path))?.payload?.cwd;
					if (typeof cwd === "string" && sameFolder(cwd, ws)) return path;
				} catch {
					// An unreadable or foreign log is not this run's.
				}
			} else if (entry.isDirectory() && depth < 4) {
				const found = walk(path, depth + 1);
				if (found !== null) return found;
			}
		}
		return null;
	};
	return walk(join(codexHome, "sessions"), 0);
}

/** What the session log says the host ran: the thread id and every tool call, as raw text. */
export function eventsFromRollout(path) {
	const events = emptyEvents();
	const named = /([0-9a-f]{8}-[0-9a-f-]{27})\.jsonl$/u.exec(path);
	events.threadId = named?.[1] ?? null;
	for (const line of readFileSync(path, "utf8").split("\n")) {
		let entry;
		try {
			entry = JSON.parse(line);
		} catch {
			continue;
		}
		if (entry?.type === "session_meta" && typeof entry.payload?.id === "string") events.threadId = entry.payload.id;
		if (entry?.type === "response_item" && /_call$/u.test(String(entry.payload?.type))) {
			events.commands.push(JSON.stringify(entry.payload));
		}
		if (entry?.type === "event_msg" && entry.payload?.type === "task_complete") events.completedTurns += 1;
	}
	return events;
}

async function driveTui(state, options, scenario, ws, dir, codexHome) {
	const socket = `litcodex-qa-${process.pid}-tui-${scenario.id}`;
	state.sockets.push(socket);
	const sinceMs = Date.now();
	const bin = process.env["CODEX_BIN"]?.trim() || HOST_COMMAND;
	const args = [
		"--sandbox",
		"workspace-write",
		"--ask-for-approval",
		"never",
		"-C",
		ws,
		"-c",
		`projects.${quoted(ws)}.trust_level="trusted"`,
		...(options.bypassHookTrust ? ["--dangerously-bypass-hook-trust"] : []),
	];
	const turns = [];
	let blocked = null;
	let failure = null;
	const grab = (extra = []) => tmux(socket, ["capture-pane", "-p", ...extra, "-t", "s"]).stdout ?? "";
	let panel = null;
	let keysSent = 0;
	const save = () => {
		saveText(join(dir, "screen.txt"), grab(["-S", "-500"]));
		saveText(join(dir, "screen.ansi"), grab(["-e", "-S", "-500"]));
		if (panel !== null) saveText(join(dir, "hooks-panel.json"), `${JSON.stringify(panel, null, 2)}\n`);
	};
	/** Types only when `refusal` says null for the screen as it is now; otherwise types nothing and returns the reason. */
	const type = (keys, literal, refusal) => {
		const hit = refusal(grab());
		if (hit !== null) return hit;
		tmux(socket, ["send-keys", "-t", "s", ...(literal ? ["-l"] : []), keys]);
		keysSent += 1;
		return null;
	};
	/** Types a line and presses Enter only after the composer shows it; the prompt is typed onto the idle composer only. */
	const submit = async (text) => {
		const refused = type(text, true, typingRefusal);
		if (refused !== null) return refused;
		for (let waited = 0; waited < 6 && enterRefusal(grab(), text) !== null; waited += 1) await sleep(500);
		return type("Enter", false, (pane) => enterRefusal(pane, text));
	};
	/** Waits until the screen stops changing; never types. */
	const settle = async ({ minMs, idleMs, timeoutMs }) => {
		const began = Date.now();
		let last = "";
		let changedAt = began;
		for (;;) {
			await sleep(1000);
			const now = Date.now();
			const pane = grab();
			const seen = parseHooksPanel(pane);
			if (seen !== null && panel === null) panel = { ...seen, keysSentBeforeFirstSeen: keysSent };
			const hit = screenBlocker(pane);
			if (hit !== null) return { blocked: hit };
			if (tmux(socket, ["has-session", "-t", "s"]).status !== 0) return { ended: true };
			if (pane !== last) {
				last = pane;
				changedAt = now;
			}
			const working = /esc to interrupt/iu.test(pane.replace(ANSI, ""));
			if (now - began >= minMs && now - changedAt >= idleMs && !working) return { idle: true };
			if (now - began >= timeoutMs) return { timedOut: true };
		}
	};
	const line = `${[bin, ...args].map(shell).join(" ")}; sleep 600`;
	const started = tmux(socket, [
		"new-session",
		"-d",
		"-s",
		"s",
		"-x",
		String(COLUMNS),
		"-y",
		String(ROWS),
		"-c",
		ws,
		line,
	]);
	if (started.status !== 0) {
		return {
			turns,
			blocked: `tmux did not start (${String(started.stderr || started.error?.message || "")
				.trim()
				.slice(0, 120)}): install tmux`,
			failure,
		};
	}
	try {
		let step = await settle({ minMs: 5000, idleMs: 3000, timeoutMs: 60_000 });
		if (step.blocked === undefined && step.idle !== true) {
			failure =
				step.ended === true ? "Codex ended before it showed a prompt" : "the Codex screen never settled at startup";
		}
		/** Types one prompt and waits for the screen to go idle; a refusal or a failure is left in `step` and `failure`. */
		const typeTurn = async (prompt) => {
			const sent = Date.now();
			const refused = await submit(prompt);
			if (refused !== null) {
				step = { blocked: refused };
				return;
			}
			options.spent += 1;
			step = await settle({ minMs: 5000, idleMs: 8000, timeoutMs: options.turnTimeoutMs });
			const n = turns.length + 1;
			turns.push({
				n,
				prompt,
				exitCode: null,
				durationMs: Date.now() - sent,
				timedOut: step.timedOut === true,
				threadId: null,
				commands: 0,
				errors: [],
				events: emptyEvents(),
			});
			if (step.timedOut === true)
				failure = `turn ${n} did not go idle within ${Math.round(options.turnTimeoutMs / 1000)} s`;
			if (step.ended === true) failure = `Codex ended during turn ${n}`;
		};
		for (const [at, prompt] of scenario.prompts.entries()) {
			if (step.blocked !== undefined || failure !== null) break;
			await typeTurn(prompt);
			if (at + 1 === scenario.followUpAfter && step.blocked === undefined && failure === null) {
				await followUpTurns({
					ws,
					turns,
					spare: spareTurns(options, scenario),
					send: async (text) => {
						await typeTurn(text);
						return { stop: step.blocked !== undefined || failure !== null };
					},
				});
			}
		}
		if (step.blocked !== undefined) blocked = step.blocked;
		save();
		if (step.idle === true && (await submit("/quit")) === null) await sleep(3000);
	} finally {
		tmux(socket, ["kill-server"]);
	}
	if (turns.length > 0) {
		const log = findRolloutByCwd(codexHome, ws, sinceMs - 5000);
		if (log !== null) {
			turns[0].events = eventsFromRollout(log);
			turns[0].threadId = turns[0].events.threadId;
			turns[0].rollout = log;
		}
	}
	return { turns, blocked, failure };
}

/** The verdict record, host-warnings.json and proof.json of one scenario. */
function finishScenario(scenario, options, dir, ws, turns, verdict) {
	const warnings = new Map();
	for (const turn of turns) {
		for (const message of turn.events.hostErrors) warnings.set(message, (warnings.get(message) ?? 0) + 1);
	}
	if (warnings.size > 0) {
		const unique = [...warnings].map(([message, count]) => ({ message, count }));
		saveText(
			join(dir, "host-warnings.json"),
			`${JSON.stringify({ unique: unique.length, items: unique }, null, 2)}\n`,
		);
	}
	const record = { id: scenario.id, ...verdict, turnsUsed: turns.length, hostWarnings: warnings.size };
	saveText(
		join(dir, "proof.json"),
		`${JSON.stringify(
			{
				...record,
				workspace: ws,
				route: options.route,
				...(options.route === "exec" ? { stdin: "ignore (/dev/null)" } : {}),
				turns: turns.map(({ events, ...rest }) => ({ ...rest, cards: events.cards })),
			},
			null,
			2,
		)}\n`,
	);
	return record;
}

/**
 * Why `--live` must not start, or null. A live run reads and writes the Codex home it is given. Without
 * `--real-codex-home` the home comes only from `--codex-home <dir>` (an inherited CODEX_HOME is ignored) and must be a
 * folder under the system temp folder that is not the home folder, an ancestor of it or `~/.codex`; the work folder
 * must be under the temp folder too. A private home (prepared by the caller with its own sign-in and a private copy of
 * the plugin under test) is what a rerun of a committed checkout needs.
 */
export function liveRefusal(options, workRoot, { home = homedir(), temp = tmpdir() } = {}) {
	const under = (child, parent) => {
		const path = resolve(child);
		const root = resolve(parent);
		// A resolved path uses the platform separator (`\` on Windows).
		return path === root || path.startsWith(`${root}/`) || path.startsWith(`${root}${sep}`) || sameFolder(path, root);
	};
	const insideTemp = (path) => under(path, temp) || under(path, realpathSync(temp));
	if (!insideTemp(workRoot)) return `the work folder ${workRoot} is not under the system temp folder ${temp}`;
	if (options.realCodexHome === true) return null;
	if (options.codexHome === null || options.codexHome === undefined) {
		return `no private Codex home: the host would read and write a real one. Pass --codex-home <dir> (a private home under the system temp folder, with its own sign-in and a private copy of the plugin under test) or, to run the installed plugin on purpose, --real-codex-home`;
	}
	const chosen = resolve(options.codexHome);
	if (
		sameFolder(chosen, home) ||
		under(home, chosen) ||
		sameFolder(chosen, join(home, ".codex")) ||
		!insideTemp(chosen)
	) {
		return `the private Codex home ${chosen} must be a folder under the system temp folder ${temp} and not the home folder ${home}, an ancestor of it or ${join(home, ".codex")}; pass --real-codex-home to use a real one on purpose`;
	}
	return null;
}

async function live(options, state) {
	mkdirSync(options.out, { recursive: true });
	let workRoot = options.work;
	if (workRoot === null) {
		workRoot = mkdtempSync(join(tmpdir(), "litcodex-qa-host-"));
		state.dirs.push(workRoot);
	} else mkdirSync(workRoot, { recursive: true });
	const refusal = liveRefusal(options, workRoot);
	if (refusal !== null) {
		process.stdout.write(`NOT-RUN ${refusal}\n`);
		return 3;
	}
	const codexHome = options.realCodexHome ? realCodexHome() : options.codexHome;
	const before = snapshotConfig(codexHome);
	const verdicts = [];
	let stoppedBy = null;
	for (const scenario of options.selected) {
		let record;
		if (stoppedBy !== null) {
			record = {
				id: scenario.id,
				verdict: "BLOCKED",
				reason: `not run: scenario ${stoppedBy.id} was blocked first (${stoppedBy.reason.slice(0, 120)}), and no cell is filled without a run`,
				turnsUsed: 0,
			};
		} else if (options.spent + scenario.prompts.length > options.budget) {
			record = { id: scenario.id, verdict: "BLOCKED", reason: "budget", turnsUsed: 0 };
		} else {
			try {
				record = await runScenario(state, options, scenario, workRoot, codexHome);
			} catch (error) {
				record = {
					id: scenario.id,
					verdict: "FAIL",
					reason: `script error: ${error?.message ?? error}`,
					turnsUsed: 0,
				};
			}
		}
		if (stoppedBy === null && record.verdict === "BLOCKED" && record.reason !== "budget") stoppedBy = record;
		verdicts.push(record);
		process.stdout.write(`${verdictLine(record)}\n`);
		if (record.hostWarnings > 0) process.stdout.write(`NOTE host warnings: ${record.hostWarnings} (${record.id})\n`);
	}
	const receipt = configReceipt(codexHome, before);
	const approval = hookApproval(codexHome);
	saveText(
		join(options.out, "verdicts.json"),
		`${JSON.stringify({ product: PRODUCT, route: options.route, budget: options.budget, turnsSpent: options.spent, realConfig: receipt, hookApproval: approval, verdicts }, null, 2)}\n`,
	);
	process.stdout.write(
		`hook approvals recorded in config.toml (freshness unknown, the Hooks panel of the TUI is the authority): UserPromptSubmit ${approval.userPromptSubmit.recorded} of ${approval.userPromptSubmit.expected}, all events ${approval.all.recorded} of ${approval.all.expected} (${approval.all.turnedOff} turned off)\n`,
	);
	process.stdout.write(
		`config_file entries in ${receipt.path}: ${receipt.changed ? "CHANGED" : "unchanged"} (${receipt.before ?? "no file"} before, ${receipt.after ?? "no file"} after); whole file: ${receipt.wholeFileChanged ? "CHANGED" : "unchanged"}\n`,
	);
	if (verdicts.some((entry) => entry.verdict === "FAIL")) return 1;
	return verdicts.some((entry) => entry.verdict === "BLOCKED") ? 3 : 0;
}

// ---------------------------------------------------------------------------------------------------------------------
// --hud
// ---------------------------------------------------------------------------------------------------------------------

const shell = (text) => `'${String(text).replaceAll("'", "'\\''")}'`;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** A stand-in model provider on a local port, so the footer run needs no sign-in and spends no quota. */
function startFakeProvider(state) {
	const server = http.createServer((request, response) => {
		request.on("data", () => undefined);
		request.on("end", () => {
			if (request.method !== "POST") {
				response.writeHead(200, { "content-type": "application/json" });
				response.end('{"data":[],"models":[]}');
				return;
			}
			response.writeHead(200, { "content-type": "text/event-stream" });
			const send = (event) => response.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
			const text = "LIT stand-in model.";
			const item = { type: "message", id: "m1", role: "assistant", content: [{ type: "output_text", text }] };
			send({ type: "response.created", response: { id: "r1" } });
			send({ type: "response.output_item.added", output_index: 0, item: { ...item, content: [] } });
			send({ type: "response.output_text.delta", item_id: "m1", output_index: 0, content_index: 0, delta: text });
			send({ type: "response.output_item.done", output_index: 0, item });
			send({
				type: "response.completed",
				response: { id: "r1", usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } },
			});
			response.end();
		});
	});
	state.servers.push(server);
	return new Promise((done) => server.listen(0, "127.0.0.1", () => done(server.address().port)));
}

function footerConfig({ port, workspace, glyphs }) {
	const cardServer = join(repoRoot, "plugins/litcodex/components/lit-loop/dist/card-server.js");
	return [
		'model = "local-lab"',
		'model_provider = "fake"',
		'cli_auth_credentials_store = "file"',
		"check_for_update_on_startup = false",
		"[model_providers.fake]",
		'name = "fake"',
		`base_url = "http://127.0.0.1:${port}/v1"`,
		'wire_api = "responses"',
		"requires_openai_auth = false",
		`[projects.${quoted(workspace)}]`,
		'trust_level = "trusted"',
		"[tui]",
		'status_line_provider = { server = "litcodex", tool = "lit_statusline" }',
		'status_line = ["model-with-reasoning", "context-remaining", "project-name", "codex-version"]',
		"screen_reader_detection_done = true",
		"[features]",
		"tui_extensions_statusline = true",
		"[mcp_servers.litcodex]",
		`command = ${quoted(process.execPath)}`,
		`args = [${quoted(cardServer)}]`,
		...(glyphs === undefined ? [] : ["[mcp_servers.litcodex.env]", `LITCODEX_HUD_GLYPHS = ${quoted(glyphs)}`]),
		"",
	].join("\n");
}

function tmux(socket, args, input) {
	return spawnSync("tmux", ["-L", socket, "-f", "/dev/null", ...args], { encoding: "utf8", input });
}

/** Starts `command` in a throwaway tmux server, waits for `marker`, saves the pane with its colours, kills the server. */
async function drawOnTerminal(state, { name, size, command, env, marker, waitMs, scrollback = false, file }) {
	const socket = `litcodex-qa-${process.pid}-${name}`;
	state.sockets.push(socket);
	const scrubbed = ["env", "-i", ...Object.entries(env).map(([key, value]) => `${key}=${value}`)];
	const line = [...scrubbed, "sh", "-c", `${command}; sleep 600`].map(shell).join(" ");
	const started = tmux(socket, [
		"new-session",
		"-d",
		"-s",
		"s",
		"-x",
		String(size.columns),
		"-y",
		String(size.rows),
		line,
	]);
	let drew = false;
	let pane = "";
	if (started.status === 0) {
		const deadline = Date.now() + waitMs;
		while (Date.now() < deadline) {
			await sleep(500);
			const shot = tmux(socket, ["capture-pane", "-e", "-p", ...(scrollback ? ["-S", "-300"] : []), "-t", "s"]);
			pane = shot.stdout ?? "";
			if (marker.test(pane.replace(/\u001b\[[0-9;]*m/gu, ""))) {
				drew = true;
				await sleep(1500);
				pane =
					tmux(socket, ["capture-pane", "-e", "-p", ...(scrollback ? ["-S", "-300"] : []), "-t", "s"]).stdout ??
					pane;
				break;
			}
		}
	}
	saveText(file, pane);
	tmux(socket, ["kill-server"]);
	return {
		drew,
		note: started.status === 0 ? undefined : `tmux did not start: ${String(started.stderr).trim().slice(0, 120)}`,
	};
}

/**
 * Every HUD surface LitCodex draws, how to draw it and what it must show. `host: true` means the surface cannot be
 * drawn without the real `codex` program (its terminal UI draws it); it still needs no model turn, because a
 * stand-in model provider answers. The others call the product's own command or renderer with a fixed sample.
 */
export const HUD_SURFACES = [
	{
		surface: "statusline",
		host: false,
		what: "`litcodex statusline`: the one-line LIT status a status line command prints (JSON on stdin, width from COLUMNS)",
		fields: [/LIT · lit-loop/u],
		below: "COLUMNS=8 (the line keeps at least 10 cells)",
		belowFields: [/\bLIT\b/u],
	},
	{
		surface: "hud",
		host: false,
		what: "`litcodex hud`: the LIT card kept live in a second terminal window",
		fill: true,
		fields: [/\bLIT\b/u, /lit-loop/u],
		below: `a ${HUD_BELOW.columns}x${HUD_BELOW.rows} window (the card needs 40 columns)`,
	},
	{
		surface: "card",
		host: false,
		what: "the LIT card the hooks print inside the Codex screen (screen-card.ts `workflowCard`, drawn with the look the product's own `screen-status` choice gives, as the hook does; `screen-status on`, and `screen-status 256` for the 256-colour mode, are run by the script against the throwaway home)",
		fill: true,
		fields: [/\bLIT\b/u, /lit-loop/u],
		below: "width 16 (the card keeps at least 20)",
	},
	{
		surface: "panel",
		host: false,
		what: "the panel `litcodex run` draws under Codex (run-panel.ts `readRunPanel` and `renderRunPanel`, with the colour and pill ends the product decides itself: `colorChoice` and `roundGlyphs` on the terminal's own environment, the sunset card or the four plain rows by the size of the pane)",
		fill: true,
		fields: [/\bLIT\b/u, /lit-loop/u],
		below: "a 36x10 window (`litcodex run` keeps at least 40x12 and otherwise runs plain Codex)",
	},
	{
		surface: "banner",
		host: false,
		what: "the banner `litcodex --help` (and install, doctor) prints on a terminal",
		fields: [new RegExp(BANNER_MARKER, "u")],
		below: null,
		scrollback: true,
	},
	{
		surface: "footer",
		host: true,
		what: "the LIT sunset in the footer of the real Codex terminal UI (MCP tool lit_statusline); needs the `codex` program, 0 model turns",
		fields: [/\bLIT\b/u],
		below: `a ${FOOTER_BELOW.columns}x${FOOTER_BELOW.rows} window (the scene needs 60x24)`,
	},
];

const HUD_MODES = [
	{ mode: "truecolor", env: { TERM: "xterm-256color", COLORTERM: "truecolor" }, glyphs: "round" },
	{ mode: "256color", env: { TERM: "xterm-256color" }, glyphs: "round" },
	{ mode: "basic-glyphs", env: { TERM: "xterm-256color", COLORTERM: "truecolor" }, glyphs: "square" },
];

/** The captures `--hud` makes: each surface in three modes, plus one below its size limit where it has one. */
export function hudPlan(only = null) {
	const plan = [];
	for (const spec of HUD_SURFACES) {
		if (only !== null && !only.includes(spec.surface)) continue;
		for (const entry of HUD_MODES)
			plan.push({ spec, mode: entry.mode, entry, size: { columns: COLUMNS, rows: ROWS } });
		if (spec.below !== null) {
			const size =
				spec.surface === "footer"
					? FOOTER_BELOW
					: spec.surface === "hud"
						? HUD_BELOW
						: spec.surface === "panel"
							? { columns: 36, rows: 10 }
							: { columns: 40, rows: 12 };
			plan.push({ spec, mode: "below-limit", entry: HUD_MODES[0], size });
		}
	}
	return plan;
}

/** The card as the hook draws it: the look comes from the product's own `screenLook` over this environment. */
const CARD_DRAWER = `import { pathToFileURL } from "node:url";
const [, , cardModule, statusModule, ws, width] = process.argv;
const { workflowCard } = await import(pathToFileURL(cardModule).href);
const { screenLook } = await import(pathToFileURL(statusModule).href);
const options = { ...screenLook(process.env), ...(width === undefined ? {} : { width: Number(width) }) };
const card = workflowCard(ws, "qa-hud", "lit-loop", "turn started", options);
process.stdout.write((card ?? "(the card is empty)") + "\\n");
`;

/**
 * The panel as `litcodex run` draws it: the product's own colour decision (`colorChoice`), the sunset card where the
 * window and the ground allow it (`panelRows`, `createRunScene`) and the four plain rows elsewhere, pill ends from
 * `cardCaps`, the pane's size.
 */
const PANEL_DRAWER = `import { pathToFileURL } from "node:url";
const [, , panelModule, depthModule, sceneModule, glyphModule, ws] = process.argv;
const { readRunPanel, renderRunPanel, createRunScene, panelRows } = await import(pathToFileURL(panelModule).href);
const { colorChoice } = await import(pathToFileURL(depthModule).href);
const { lightBackground } = await import(pathToFileURL(sceneModule).href);
const { cardCaps } = await import(pathToFileURL(glyphModule).href);
const env = process.env;
const now = Date.now();
const columns = process.stdout.columns ?? 80;
const rows = process.stdout.rows ?? 24;
const choice = colorChoice(env);
const color = choice.depth === "truecolor" || choice.depth === "256";
const depth = choice.depth === "256" ? 256 : undefined;
const light = lightBackground(env) || choice.assumeLight;
const height = panelRows({ rows, columns }, color && !light);
let drawn;
if (color && !light && height > 4) {
  const scene = createRunScene(env, ws, 0, () => now);
  scene.read({ rows: height, width: columns - 1 });
  drawn = scene.rows(depth);
} else {
  const view = readRunPanel(env, ws, 0, now);
  drawn = renderRunPanel(view, { width: columns - 1, color, light, caps: cardCaps(env), now, ...(depth === undefined ? {} : { depth }) });
}
process.stdout.write(drawn.join("\\n") + "\\n");
`;

/** The shell line that draws one surface in one mode, and the environment it runs in. */
function hudCommand({ spec, mode, entry, size }, { home, ws, cli, drawers }) {
	const below = mode === "below-limit";
	const dist = join(repoRoot, "plugins/litcodex/components/lit-loop/dist");
	const base = {
		HOME: home,
		CODEX_HOME: join(home, ".codex"),
		PATH: process.env["PATH"] ?? "",
		LANG: "en_US.UTF-8",
		LITCODEX_NO_UPDATE_CHECK: "1",
		LITCODEX_HUD_GLYPHS: entry.glyphs,
		...entry.env,
	};
	const node = shell(process.execPath);
	const cd = `cd ${shell(ws)}`;
	if (spec.surface === "statusline") {
		const input = JSON.stringify({ session_id: "qa-hud", cwd: ws });
		const env = { ...base, COLUMNS: below ? "8" : String(size.columns) };
		return { env, command: `${cd} && printf %s ${shell(input)} | ${node} ${shell(cli)} statusline` };
	}
	if (spec.surface === "hud") return { env: base, command: `${cd} && ${node} ${shell(cli)} hud` };
	if (spec.surface === "banner") return { env: base, command: `${cd} && ${node} ${shell(cli)} --help` };
	if (spec.surface === "card") {
		const modules = [join(dist, "screen-card.js"), join(dist, "screen-status.js"), ws, ...(below ? ["16"] : [])];
		return { env: base, command: `${cd} && ${node} ${shell(drawers.card)} ${modules.map(shell).join(" ")}` };
	}
	if (spec.surface === "panel") {
		const modules = [
			join(dist, "run-panel.js"),
			join(dist, "color-depth.js"),
			join(dist, "hud-scene.js"),
			join(dist, "glyph-choice.js"),
			ws,
		];
		return { env: base, command: `${cd} && ${node} ${shell(drawers.panel)} ${modules.map(shell).join(" ")}` };
	}
	const host = shell(process.env["CODEX_BIN"]?.trim() || HOST_COMMAND);
	return { env: { ...base, CODEX_INTERNAL_APP_SERVER_REMOTE_CONTROL_DISABLED: "1" }, command: `${cd} && ${host}` };
}

/** A capture's verdict with a failed seed command in front of it: a seed that failed means the capture is not what it claims. */
export function withSeed(seedNote, judged) {
	if (seedNote === null || seedNote === undefined) return { verdict: judged.verdict, reason: judged.reason };
	return { verdict: "FAIL", reason: `${seedNote}; the capture itself judged ${judged.verdict}: ${judged.reason}` };
}

/** The `--hud` section of `--dry`. */
export function hudTable(only = null) {
	return {
		captures: hudPlan(only).length,
		surfaces: HUD_SURFACES.filter((spec) => only === null || only.includes(spec.surface)).map((spec) => ({
			surface: spec.surface,
			what: spec.what,
			needsHost: spec.host,
			modelTurns: 0,
			modes: [...HUD_MODES.map((entry) => entry.mode), ...(spec.below === null ? [] : ["below-limit"])],
			below: spec.below,
		})),
	};
}

async function hud(options, state) {
	mkdirSync(options.out, { recursive: true });
	const root = mkdtempSync(join(tmpdir(), "litcodex-qa-hud-"));
	state.dirs.push(root);
	const codexHome = realCodexHome();
	const before = snapshotConfig(codexHome);
	const cli = join(repoRoot, "packages/litcodex-ai/bin/litcodex.js");
	const drawers = { card: join(root, "draw-card.mjs"), panel: join(root, "draw-panel.mjs") };
	writeFileSync(drawers.card, CARD_DRAWER);
	writeFileSync(drawers.panel, PANEL_DRAWER);
	const plan = hudPlan(options.surfaces);
	const tmuxOk = spawnSync("tmux", ["-V"], { stdio: "ignore" }).status === 0;
	const needsHost = plan.some((item) => item.spec.host);
	const hostOk = needsHost
		? spawnSync(process.env["CODEX_BIN"]?.trim() || HOST_COMMAND, ["--version"], {
				stdio: "ignore",
				env: { PATH: process.env["PATH"] ?? "", HOME: root, CODEX_HOME: join(root, ".codex") },
			}).status === 0
		: false;
	const port = needsHost && hostOk ? await startFakeProvider(state) : 0;
	const chrome = findChrome();
	const work = join(root, "pages");
	mkdirSync(work, { recursive: true });
	const captures = [];
	let at = 0;
	for (const item of plan) {
		at += 1;
		const { spec, mode, size } = item;
		const name = `${spec.surface}-${mode}`;
		const file = join(options.out, `${name}.ansi`);
		const home = join(root, `home-${at}`);
		const ws = join(home, "project");
		mkdirSync(join(home, ".codex"), { recursive: true });
		mkdirSync(ws, { recursive: true });
		let verdict;
		let reason;
		let seedNote = null;
		if (!tmuxOk) [verdict, reason] = ["BLOCKED", "tmux not found: install tmux"];
		else if (spec.host && !hostOk)
			[verdict, reason] = ["BLOCKED", "the codex program was not found on PATH: install Codex or set CODEX_BIN"];
		else {
			const { env, command } = hudCommand(item, { home, ws, cli, drawers });
			if (spec.surface === "footer") {
				writeFileSync(
					join(home, ".codex/config.toml"),
					footerConfig({ port, workspace: ws, glyphs: item.entry.glyphs }),
				);
			} else if (spec.surface !== "banner") {
				const seed = (args, input) => {
					const result = spawnSync(process.execPath, [cli, ...args], {
						cwd: ws,
						encoding: "utf8",
						env: { HOME: home, CODEX_HOME: env.CODEX_HOME, PATH: env.PATH, LANG: env.LANG },
						input,
					});
					if (result.status !== 0 && seedNote === null) {
						seedNote = `the product command that seeds this capture (litcodex ${args.join(" ")}) exited ${result.status}: ${String(result.stderr).trim().slice(-120)}`;
					}
				};
				seed(
					["hook", "user-prompt-submit"],
					JSON.stringify({
						hook_event_name: "UserPromptSubmit",
						session_id: "qa-hud",
						turn_id: "t1",
						transcript_path: null,
						cwd: ws,
						prompt: "lit-loop say hello",
					}),
				);
				if (spec.surface === "card") {
					seed(["screen-status", "on"]);
					if (mode === "256color") seed(["screen-status", "256"]);
				}
			}
			const drawn = await drawOnTerminal(state, {
				name: String(at),
				size,
				command,
				env,
				marker: (mode === "below-limit" ? (spec.belowFields ?? spec.fields) : spec.fields)[0],
				waitMs: spec.host ? 45_000 : 12_000,
				scrollback: spec.scrollback === true,
				file,
			});
			const ansi = readFileSync(file, "utf8");
			const judged = judgeCapture({
				ansi,
				mode,
				fields: mode === "below-limit" ? (spec.belowFields ?? spec.fields) : spec.fields,
				fill: spec.fill === true,
			});
			({ verdict, reason } = withSeed(seedNote, judged));
			if (drawn.note !== undefined) [verdict, reason] = ["BLOCKED", drawn.note];
		}
		if (!existsSync(file)) writeFileSync(file, "");
		saveText(join(options.out, `${name}.txt`), stripAnsi(readFileSync(file, "utf8")));
		const png = join(options.out, `${name}.png`);
		const shot =
			verdict === "BLOCKED"
				? { ok: false, reason: "not drawn" }
				: renderPng({
						ansi: readFileSync(file, "utf8"),
						title: `litcodex · ${spec.surface} · ${mode}`,
						columns: size.columns,
						png,
						chrome,
						work,
					});
		captures.push({
			surface: spec.surface,
			mode,
			verdict,
			reason,
			png: shot.ok ? `${name}.png` : null,
			...(shot.ok ? {} : { pngNote: shot.reason }),
		});
		process.stdout.write(`${verdictLine({ id: `${spec.surface}/${mode}`, verdict, reason })}\n`);
	}
	const sheet = renderSheet({
		items: captures.map((entry) => ({
			label: `${entry.surface}/${entry.mode}`,
			verdict: entry.verdict,
			png: entry.png === null ? null : join(options.out, entry.png),
		})),
		png: join(options.out, "sheet.png"),
		chrome,
		work,
	});
	process.stdout.write(sheet.ok ? "SHEET sheet.png\n" : `NOTE no sheet.png: ${sheet.reason}\n`);
	saveText(join(options.out, "captures.json"), `${JSON.stringify(captures, null, 2)}\n`);
	saveText(
		join(options.out, "hud.json"),
		`${JSON.stringify({ product: PRODUCT, surfaces: captures.map((entry) => ({ surface: entry.surface, mode: entry.mode, file: `${entry.surface}-${entry.mode}.ansi`, drew: entry.verdict !== "BLOCKED" && entry.reason !== "draws nothing: the capture is empty" })) }, null, 2)}\n`,
	);
	const code = captures.some((entry) => entry.verdict === "FAIL")
		? 1
		: captures.some((entry) => entry.verdict === "BLOCKED")
			? 3
			: 0;
	return { code, realConfig: configReceipt(codexHome, before) };
}

// ---------------------------------------------------------------------------------------------------------------------
// --rejudge: the current judging applied to saved artifacts, no host
// ---------------------------------------------------------------------------------------------------------------------

/** Judges each `<dir>/<id>/` of an earlier exec run again, in a temp copy of its saved workspace state. Starts no host. */
async function rejudge(options) {
	const src = options.rejudge;
	if (!existsSync(src)) {
		process.stderr.write(`qa-real-host: ${src} does not exist\n`);
		return USAGE_EXIT;
	}
	const codexHome = realCodexHome();
	const scratch = mkdtempSync(join(tmpdir(), "litcodex-qa-rejudge-"));
	const results = [];
	try {
		for (const scenario of options.selected) {
			const dir = join(src, scenario.id);
			const proof = readJson(join(dir, "proof.json"));
			if (proof === null) continue;
			const was = { verdict: proof.verdict, reason: proof.reason };
			const sameTurns =
				JSON.stringify(
					(proof.turns ?? []).map((turn) => turn.prompt).filter((prompt) => prompt !== FOLLOW_UP_PROMPT),
				) === JSON.stringify(scenario.prompts);
			let now;
			if ((proof.route ?? "exec") !== "exec") {
				now = {
					verdict: proof.verdict,
					reason: `kept: only exec runs can be judged again (this one used ${proof.route})`,
				};
			} else if (proof.verdict === "BLOCKED") {
				now = { ...was, reason: `kept: a blocked run has no proof to judge again (${was.reason})` };
			} else {
				const ws = join(scratch, scenario.id);
				mkdirSync(ws, { recursive: true });
				if (existsSync(join(dir, "litcodex-state")))
					cpSync(join(dir, "litcodex-state"), join(ws, ".litcodex"), { recursive: true });
				const savedFiles = existsSync(join(dir, "workspace-files"));
				if (savedFiles) cpSync(join(dir, "workspace-files"), ws, { recursive: true });
				const turns = (proof.turns ?? []).map((turn) => ({
					...turn,
					events: parseEvents(readText(join(dir, `turn-${turn.n}.jsonl`)) ?? ""),
				}));
				let blocked = null;
				for (const turn of turns) {
					const stderr = readText(join(dir, `turn-${turn.n}.stderr.txt`)) ?? "";
					const clue = blockerOf(`${stderr}\n${turn.events.errors.join("\n")}`);
					if (
						blocked === null &&
						clue !== null &&
						!turn.timedOut &&
						(turn.exitCode !== 0 || turn.events.completedTurns === 0)
					) {
						blocked = clue;
					}
				}
				now = judgeScenario(scenario, {
					turns,
					blocked,
					failure: null,
					route: "exec",
					ws,
					dir: ws,
					codexHome,
					savedFiles,
				});
				if (!sameTurns)
					now.reason = `${now.reason} [this artifact ran other prompts than the current scenario: judged with the current rules anyway]`;
			}
			results.push({
				id: scenario.id,
				was,
				now: { verdict: now.verdict, reason: now.reason },
				promptsChanged: !sameTurns,
			});
			process.stdout.write(`${verdictLine({ id: scenario.id, ...now })}\n`);
			process.stdout.write(`REJUDGE ${scenario.id} was ${was.verdict} now ${now.verdict}\n`);
		}
	} finally {
		rmSync(scratch, { recursive: true, force: true });
	}
	if (results.length === 0) {
		process.stderr.write(`qa-real-host: no <scenario>/proof.json found under ${src}\n`);
		return USAGE_EXIT;
	}
	saveText(join(src, "rejudged.json"), `${JSON.stringify({ product: PRODUCT, results }, null, 2)}\n`);
	if (results.some((entry) => entry.now.verdict === "FAIL")) return 1;
	return results.some((entry) => entry.now.verdict === "BLOCKED") ? 3 : 0;
}

// ---------------------------------------------------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------------------------------------------------

const VALUE_FLAGS = new Set([
	"--out",
	"--budget",
	"--only",
	"--work",
	"--turn-timeout",
	"--route",
	"--rejudge",
	"--surface",
	"--codex-home",
]);
const SWITCHES = new Set(["--dry", "--live", "--hud", "--bypass-hook-trust", "--real-codex-home", "--help"]);

export const USAGE = `usage: qa-real-host.mjs --dry [--only <id>[,<id>]]
       qa-real-host.mjs --live --out <dir> (--codex-home <private dir> | --real-codex-home) [--budget <n>] [--only <id>[,<id>]] [--work <dir>] [--route exec|tui] [--bypass-hook-trust] [--turn-timeout <ms>]
       qa-real-host.mjs --hud --out <dir> [--surface <id>[,<id>]]   (surfaces: ${HUD_SURFACES.map((spec) => spec.surface).join(", ")})
       qa-real-host.mjs --rejudge <out-dir> [--only <id>[,<id>]]   (judge saved exec artifacts again; starts no host)
scenario ids: ${SCENARIOS.map((scenario) => scenario.id).join(", ")}
`;

/** `{ options }` or `{ error }`. */
export function parseArgs(argv) {
	const given = new Map();
	for (let at = 0; at < argv.length; at += 1) {
		const flag = argv[at];
		if (VALUE_FLAGS.has(flag)) {
			const value = argv[at + 1];
			if (value === undefined || value.startsWith("--")) return { error: `${flag} needs a value` };
			given.set(flag, value);
			at += 1;
		} else if (SWITCHES.has(flag)) given.set(flag, true);
		else return { error: `unknown argument ${JSON.stringify(flag)}` };
	}
	if (given.has("--help")) return { help: true };
	const dry = given.has("--dry");
	const isLive = given.has("--live");
	const isHud = given.has("--hud");
	const isRejudge = given.has("--rejudge");
	if (!dry && !isLive && !isHud && !isRejudge) return { error: "choose --dry, --live, --hud or --rejudge <out-dir>" };
	if ((dry || isRejudge) && (isLive || isHud || (dry && isRejudge))) {
		return { error: "--dry and --rejudge stand alone: they cannot be combined with another mode" };
	}
	if ((isLive || isHud) && !given.has("--out")) return { error: "--live and --hud need --out <dir>" };
	if (given.has("--codex-home") && given.has("--real-codex-home")) {
		return { error: "--codex-home and --real-codex-home exclude each other" };
	}
	const ids = SCENARIOS.map((scenario) => scenario.id);
	const only = given.has("--only") ? given.get("--only").split(",").filter(Boolean) : ids;
	const unknown = only.filter((id) => !ids.includes(id));
	if (unknown.length > 0) return { error: `unknown scenario id: ${unknown.join(", ")}` };
	const selected = SCENARIOS.filter((scenario) => only.includes(scenario.id));
	const wanted = selected.reduce((sum, scenario) => sum + scenario.prompts.length, 0);
	const number = (flag, fallback) => {
		if (!given.has(flag)) return fallback;
		const value = Number(given.get(flag));
		return Number.isInteger(value) && value > 0 ? value : null;
	};
	// A scenario with a follow-up gets spare turns on top of its own prompts, so `continue` fires at the default budget.
	const spare = selected.filter((scenario) => scenario.followUpAfter !== undefined).length * FOLLOW_UP_SPARE;
	const budget = number("--budget", wanted + spare);
	const turnTimeoutMs = number("--turn-timeout", DEFAULT_TURN_TIMEOUT_MS);
	if (budget === null || turnTimeoutMs === null)
		return { error: "--budget and --turn-timeout need a positive integer" };
	const hudIds = HUD_SURFACES.map((spec) => spec.surface);
	const surfaces = given.has("--surface") ? given.get("--surface").split(",").filter(Boolean) : null;
	if (surfaces?.some((id) => !hudIds.includes(id))) {
		return { error: `unknown surface: ${surfaces.filter((id) => !hudIds.includes(id)).join(", ")}` };
	}
	const route = given.get("--route") ?? "exec";
	if (route !== "exec" && route !== "tui") return { error: "--route is exec or tui" };
	return {
		options: {
			route,
			surfaces,
			dry,
			rejudge: given.has("--rejudge") ? resolve(given.get("--rejudge")) : null,
			live: isLive,
			hud: isHud,
			out: given.has("--out") ? resolve(given.get("--out")) : null,
			work: given.has("--work") ? resolve(given.get("--work")) : null,
			bypassHookTrust: given.has("--bypass-hook-trust"),
			codexHome: given.has("--codex-home") ? resolve(given.get("--codex-home")) : null,
			realCodexHome: given.has("--real-codex-home"),
			selected,
			budget,
			turnTimeoutMs,
			spent: 0,
		},
	};
}

export async function main(argv) {
	const parsed = parseArgs(argv);
	if (parsed.help === true) {
		process.stdout.write(USAGE);
		return 0;
	}
	if (parsed.error !== undefined) {
		process.stderr.write(`qa-real-host: ${parsed.error}\n${USAGE}`);
		return USAGE_EXIT;
	}
	const { options } = parsed;
	if (options.dry) {
		const plan = {
			product: PRODUCT,
			host: HOST,
			hostCommand: HOST_COMMAND,
			budget: options.budget,
			options: { route: options.route, bypassHookTrust: options.bypassHookTrust },
			notes: dryNotes(),
			routes: {
				default: "exec",
				exec: "codex exec --json per prompt (the first new, later ones `exec resume <thread>`), stdin closed; proof from the event stream, the workspace and the session log",
				tui: `the real codex terminal UI in tmux ${COLUMNS}x${ROWS} (--route tui): type each prompt only while the screen is the idle composer, wait for the screen to go idle, save screen.txt and screen.ansi, type /quit; any other screen (hook review, update or other choice, sign-in, trust or permission prompt) ends BLOCKED with no keystroke; proof from the workspace and the session log found by folder`,
			},
			scenarios: scenarioTable(options.selected, { bypass: options.bypassHookTrust }),
			hud: hudTable(options.surfaces),
		};
		process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
		return 0;
	}
	if (options.rejudge !== null) return rejudge(options);
	const state = newCleanup(options.out);
	const interrupted = (signal) => {
		runCleanup(state, { interrupted: signal });
		process.exit(signal === "SIGINT" ? 130 : 143);
	};
	process.once("SIGINT", () => interrupted("SIGINT"));
	process.once("SIGTERM", () => interrupted("SIGTERM"));
	let code = 0;
	let realConfig;
	try {
		if (options.codexHome !== null) process.env["CODEX_HOME"] = options.codexHome;
		if (options.live) code = await live(options, state);
		if (options.hud) {
			const drawn = await hud(options, state);
			code = mergeExit(code, drawn.code);
			realConfig = drawn.realConfig;
		}
	} catch (error) {
		process.stderr.write(`qa-real-host: ${error?.message ?? error}\n`);
		code = 2;
	} finally {
		runCleanup(state, realConfig === undefined ? {} : { realConfig });
	}
	return code;
}

if (isMain(import.meta.url)) {
	process.exitCode = await main(process.argv.slice(2));
}
