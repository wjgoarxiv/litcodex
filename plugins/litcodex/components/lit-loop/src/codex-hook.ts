// src/codex-hook.ts — M06 pure hook engine (A2 §2.4, A3 C3/C12).
//
// Takes an already-parsed `unknown` (the JSON.parse'd stdin value) and returns a structured
// HookDecision. NO process / stdin / stdout / exit lives here — that is hook-cli.ts. The engine is
// total over `unknown` and NEVER throws on a structurally-valid event.
//
// Activation policy is delegated to the SINGLE guard entry point
// `shouldSuppressLitLoopInjection(prompt, transcriptPath)` from ./guards.js (A3 C3): the engine
// branches only on its `{suppress, reason}` result and imports NOTHING from the trigger module
// (guard 0 `not-a-trigger` already covers lexical trigger detection). The engine never reads the
// transcript itself and never slices the prompt by any offset (A3 A6).
//
// Casing (A3 C12): the input type-guard accepts BOTH the snake_case wire key `hook_event_name`
// (primary) AND the camelCase `hookEventName` (fallback). The emitted envelope is ALWAYS camelCase
// (`hookSpecificOutput.hookEventName`).
//
// On activation the payload is the route's short head with its bundled directive and installed skill
// named as files (route-heads.ts), loaded behind a FAIL-SILENT boundary:
// a directive-load error resolves to "" (→ noop), so a missing dist/directive.md degrades the hook
// to a silent no-op + exit 0 rather than throwing into the Codex host.

import { isAbsolute } from "node:path";
import { isExactBrowserDrivePrompt, shouldSuppressBrowserDriveInjection } from "./browser-drive-route.js";
import { type CrucibleJudgement, crucibleModeLine } from "./crucible-mode.js";
import { LitLoopDirectiveError } from "./directive.js";
import {
	type GuardTranscriptInput,
	isContextPressurePrompt,
	shouldSuppressInjection,
	transcriptHasContextPressureMarker,
	transcriptHasDirectiveMarker,
} from "./guards.js";
import { isExactBareHandoffPrompt, shouldSuppressHandoffInjection } from "./handoff-route.js";
import { activationMessage } from "./lit-mark.js";
import {
	BROWSER_DRIVE_MODE_SPEC,
	HANDOFF_MODE_SPEC,
	type LitMode,
	type LitModeSpec,
	modeForToken,
	resolveSkillPath,
	SCIENTIFIC_VISUALIZATION_MODE_SPEC,
} from "./modes.js";
import { motionRouteContext } from "./motion-route.js";
import { continueContext, enterRoute, entryNotes, NO_REENTRY, type ReentryContext } from "./reentry.js";
import { loadJudgedCrucibleContext, loadRouteContext, loadSkillInvocationContext } from "./route-context.js";
import { REVIEW_PLAN_FORCED } from "./route-heads.js";
import { LADDER_ROUTES, routeLadderLine, routeRung } from "./route-ladder.js";
import { classifySchematicRequest } from "./schematic-route.js";
import {
	isExactBareScientificVisualizationPrompt,
	isScientificVisualizationWhitespaceNearMiss,
	shouldSuppressScientificVisualizationInjection,
} from "./scientific-visualization-route.js";
import { type PlannedSkill, skillPlanDetail } from "./skill-plan.js";
import { matchRenamedSkillInvocation, skillRenameNote } from "./skill-renames.js";
import { maskMarkdownCode, maskRelayedText, matchLitTrigger, startWorkSelector } from "./trigger.js";
import { workflowGateLine } from "./workflow-gate.js";

/**
 * Accepted stdin event shape AFTER JSON.parse. The declared canonical wire form is snake_case;
 * `isLitUserPromptSubmitInput` additionally accepts the camelCase event-name/transcript keys at
 * runtime (A3 C12). Extra fields (cwd, model, session_id, …) are tolerated and ignored.
 */
export interface LitUserPromptSubmitInput {
	readonly hook_event_name: "UserPromptSubmit";
	readonly prompt: string;
	readonly transcript_path?: string | null;
}

export interface LitPreToolUseCreateGoalInput {
	readonly hook_event_name: "PreToolUse";
	readonly tool_name: "create_goal";
	readonly tool_input: unknown;
}

/** Structured engine result. The CLI maps this to stdout / exit. */
export type HookDecision =
	| {
			readonly kind: "inject";
			readonly stdout: string;
			readonly mode: LitMode;
			readonly entry?: "continue";
			/** Set when lit-crucible judges a plan or a run that exists: no plan turn, and the running work keeps its place. */
			readonly judged?: true;
			/** Set when this prompt's skill plan was worked out: the companions its Stop check holds the turn to. */
			readonly planned?: readonly PlannedSkill[];
	  }
	| { readonly kind: "noop" };

export type PreToolUseCreateGoalDecision =
	| { readonly kind: "deny"; readonly stdout: string }
	| { readonly kind: "noop" };

const HOOK_EVENT_NAME = "UserPromptSubmit" as const;
const PRE_TOOL_USE_EVENT_NAME = "PreToolUse" as const;
const CREATE_GOAL_TOOL_NAME = "create_goal" as const;
const CREATE_GOAL_DENY_REASON =
	"Use create_goal with objective only. Omit token_budget, status, metadata, and all other keys so the Codex goal stays unlimited.";

/**
 * Skills a leading route phrase names directly, checked before the bounded tokens: `ultra-brainstorm`,
 * `lit ultra-brainstorm` (hyphen or space) and `$litcodex:ultra-brainstorm` name the fan-out brainstorm, so
 * `lit … brainstorm` never takes it; `lit team <goal>` and `lit team mode <goal>` name the team orchestrator.
 */
export const EXPLICIT_SKILL_ROUTES: readonly {
	readonly skill: "ultra-brainstorm" | "lit-team" | "autoconference" | "autoresearch" | "wikify";
	readonly route: RegExp;
}[] = [
	{
		skill: "ultra-brainstorm",
		route: /^\s*(?:lit\s+ultra[\s-]?brainstorm(?:ing)?|ultra-brainstorm|\$litcodex:ultra-brainstorm)(?![\p{L}\p{N}_-])/iu,
	},
	{ skill: "lit-team", route: /^\s*lit\s+team(?:\s+mode)?(?![\p{L}\p{N}_-])/iu },
	{
		// Picker families: only the picker's $litcodex: form opens them; bare and nested-mode words stay inert.
		skill: "autoconference",
		route: /^\s*\$litcodex:autoconference(?![\p{L}\p{N}_-])/iu,
	},
	{
		skill: "autoresearch",
		route: /^\s*\$litcodex:autoresearch(?![\p{L}\p{N}_-])/iu,
	},
	{
		skill: "wikify",
		route: /^\s*\$litcodex:wikify(?![\p{L}\p{N}_-])/iu,
	},
];

/** The word without the `.`, `,`, `!` and `?` that end it; one backward pass, so a long run of them costs linear time. */
function stripEndMarks(word: string): string {
	let end = word.length;
	while (end > 0 && ".,!?".includes(word[end - 1] ?? "")) end -= 1;
	return word.slice(0, end);
}

/** A session id as Codex writes it (`019a2b3c-1111-7222-8333-444455556666`) or its first group; hex only. */
const SESSION_ID = /^(?:[0-9a-f]{4,36}|[0-9a-f]{4,8}(?:-[0-9a-f]{1,12}){1,4})$/u;
const LANG_WORD = /^(?:--)?(?:en|english|영어|영어로|ko|korean|한국어|한국어로)$/u;

/**
 * Which lit-adhd view the prompt asked for. The old lit-recap words (`lit recap`, `litrecap`, `recap`, `리캡`,
 * `lit-recap`) open the recap view with the one-line moved note; `lit adhd recap [session]` opens it without;
 * `자세히` / `detail` opens the KPI board; anything else gets the verdict card.
 */
export function adhdViewLine(prompt: string, raw: string): string {
	const text = maskMarkdownCode(prompt);
	// A language word (`en`, `--ko`, `english`, `korean`, `영어로`, `한국어로`) counts only when nothing but language words
	// and at most one session id follow `recap`; then the id is the session, in either order. Any other word after it
	// leaves the language to the older check below, and the session to the first hex word, as before.
	let session = /\brecap\s+([0-9a-f]{4,36})\b/iu.exec(text)?.[1]?.toLowerCase();
	let wordLang: "en" | "ko" | undefined;
	const argsAfterRecap = /(?:^|[^\p{L}\p{N}_-])(?:recap|리캡)[ \t]+(.*)$/imu.exec(text)?.[1] ?? "";
	const words = argsAfterRecap
		.split(/\s+/u)
		.filter((word) => word !== "")
		.map((word) => stripEndMarks(word).toLowerCase());
	const ids = words.filter((word) => SESSION_ID.test(word));
	const pure =
		words.length > 0 && words.every((word) => SESSION_ID.test(word) || LANG_WORD.test(word)) && ids.length <= 1;
	if (pure) {
		session = ids[0]?.split("-")[0];
		for (const word of words) {
			if (/^(?:--)?(?:en|english|영어|영어로)$/u.test(word)) wordLang = "en";
			else if (/^(?:--)?(?:ko|korean|한국어|한국어로)$/u.test(word)) wordLang = "ko";
		}
	}
	// Korean unless the user asked for English in so many words (R5): the code picks, the model passes the flag.
	const lang = wordLang ?? (/(?:^|\s)--en(?:glish)?\b|\bin english\b|영어로/iu.test(text) ? "en" : "ko");
	const recap = session === undefined ? "--recap" : `--recap ${session}`;
	// With no session the recap is the journey map, asked as markdown the Codex terminal draws; a session's own cards stay as they were.
	const tail = session === undefined ? " --format md" : "";
	const view = (name: string, flags: string, more = ""): string =>
		`lit-adhd view: ${name}. Run the collector with exactly these flags: \`${flags} --lang ${lang}${more}\`.`;
	// The old lit-recap words get the moved note as the first line the collector prints.
	if (/recap|리캡/iu.test(raw)) return view("recap", `${recap} --moved`, tail);
	if (/(?:^|\s)(?:lit[\s-]+)?(?:adhd|rewind)\s+(?:recap|리캡)(?![\p{L}\p{N}_-])/iu.test(text))
		return view("recap", recap, tail);
	if (/자세히|\bdetail(?:ed|s)?\b|--detail/iu.test(text)) return view("detail", "--detail");
	return view("card", "--card");
}

/** Narrow to a plain (non-null, non-array) record. */
function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Read either casing of the event-name key (snake wins on conflict, A3 C12). */
function readEventName(record: Record<string, unknown>): unknown {
	if (Object.hasOwn(record, "hook_event_name")) {
		return record["hook_event_name"];
	}
	return record["hookEventName"];
}

/** Read either casing of the transcript-path key (snake wins on conflict). */
function readTranscriptPath(value: unknown): unknown {
	if (!isRecord(value)) return undefined;
	const record = value;
	if (Object.hasOwn(record, "transcript_path")) {
		return record["transcript_path"];
	}
	if (Object.hasOwn(record, "transcriptPath")) {
		return record["transcriptPath"];
	}
	return undefined;
}

function isTranscriptPathValue(value: unknown): value is string | null | undefined {
	return value === undefined || value === null || typeof value === "string";
}

function readGuardTranscriptPath(value: unknown): GuardTranscriptInput {
	const path = readTranscriptPath(value);
	return isTranscriptPathValue(path) ? path : undefined;
}

/**
 * Type-guard. True iff `value` is a record whose accepted event-name key (snake `hook_event_name`
 * primary, camel `hookEventName` fallback) === "UserPromptSubmit", `prompt` is a string, and the
 * transcript-path key (either casing) is undefined | null | string (A3 C12). This is a runtime
 * accept-set, not a structural type assert, so a camelCase-keyed record also returns true.
 */
export function isLitUserPromptSubmitInput(value: unknown): value is LitUserPromptSubmitInput {
	if (!isRecord(value)) {
		return false;
	}
	if (readEventName(value) !== HOOK_EVENT_NAME) {
		return false;
	}
	if (typeof value["prompt"] !== "string") {
		return false;
	}
	return isTranscriptPathValue(readTranscriptPath(value));
}

export function isLitPreToolUseCreateGoalInput(value: unknown): value is LitPreToolUseCreateGoalInput {
	return (
		isRecord(value) &&
		readEventName(value) === PRE_TOOL_USE_EVENT_NAME &&
		value["tool_name"] === CREATE_GOAL_TOOL_NAME &&
		Object.hasOwn(value, "tool_input")
	);
}

/**
 * Wraps directive text and the active mode in the Codex output envelope. Returns "" if the
 * normalized context is empty (caller treats "" as noop). Output is a single-line JSON + trailing
 * "\n" with the per-invocation user-visible systemMessage at the top level.
 */
export function formatAdditionalContextOutput(
	additionalContext: string,
	mode: LitMode | "lit-now",
	env: NodeJS.ProcessEnv = process.env,
): string {
	const normalized = additionalContext.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
	if (normalized.length === 0) {
		return "";
	}
	const output = {
		systemMessage: activationMessage(mode, env),
		hookSpecificOutput: {
			hookEventName: HOOK_EVENT_NAME,
			additionalContext: normalized,
		},
	};
	return `${JSON.stringify(output)}\n`;
}

function formatPreToolUseDenyOutput(reason: string): string {
	const output = {
		hookSpecificOutput: {
			hookEventName: PRE_TOOL_USE_EVENT_NAME,
			permissionDecision: "deny",
			permissionDecisionReason: reason,
			additionalContext: reason,
		},
	};
	return `${JSON.stringify(output)}\n`;
}

function hasObjectiveOnlyCreateGoalInput(value: unknown): boolean {
	if (!isRecord(value)) {
		return false;
	}
	const keys = Object.keys(value);
	return keys.length === 1 && keys[0] === "objective" && typeof value["objective"] === "string";
}

export function applyPreToolUseCreateGoalGuard(input: unknown): PreToolUseCreateGoalDecision {
	if (!isLitPreToolUseCreateGoalInput(input)) {
		return { kind: "noop" };
	}
	if (hasObjectiveOnlyCreateGoalInput(input.tool_input)) {
		return { kind: "noop" };
	}
	return { kind: "deny", stdout: formatPreToolUseDenyOutput(CREATE_GOAL_DENY_REASON) };
}

/**
 * Load the matched mode's directive behind a fail-silent boundary: any loader error (e.g. a missing
 * directives/<mode>.md or a marker-wrapper mismatch) resolves to "" so the hook degrades to a silent
 * no-op instead of throwing into the Codex host.
 */
/** The plan a typed `start-work <plan>` names, as one line of model context; "" where it names no single plan. */
function typedPlanLine(prompt: string): string {
	const selector = startWorkSelector(prompt);
	if (selector === null || selector === "" || selector.includes(" ")) return "";
	return `Plan named by the typed command: ${selector.replaceAll("`", "'").slice(0, 200)}`;
}

function loadDirectiveForModeFailSilent(mode: LitModeSpec): string {
	try {
		return loadRouteContext(mode);
	} catch {
		return "";
	}
}

/** The lit-crucible context for a plan that exists: the judging head and the skill file, with no directive to follow. */
function loadJudgedContextFailSilent(mode: LitModeSpec): string {
	try {
		return loadJudgedCrucibleContext(mode);
	} catch {
		return "";
	}
}

/**
 * Pure decision function (multi-mode router). Takes an already-parsed value (NOT a raw string).
 * Total over `unknown`; NEVER throws. Flow: validate shape → match the lit-family trigger token
 * (guard 0) → resolve the mode → run guards 1-3 against the MATCHED mode's marker (RC1) → load that
 * mode's directive fail-silent. Returns { kind:"noop" } for a wrong-shape value, no trigger, a guard
 * veto, or a fail-silent empty directive; { kind:"inject", stdout } only on a real activation.
 *
 * `reentry` is read only once a lit-family route has matched. A route whose contract this session
 * already holds gets the short continue context (`entry: "continue"`) instead of the full activation.
 */
export function runUserPromptSubmitHook(
	input: unknown,
	reentry: () => ReentryContext = () => NO_REENTRY,
	crucible: (prompt: string) => CrucibleJudgement | null = () => null,
): HookDecision {
	if (!isLitUserPromptSubmitInput(input)) {
		return { kind: "noop" };
	}
	// `input` is a narrowed record here; re-read the transcript key (either casing) as a raw value.
	const transcriptPath = readGuardTranscriptPath(input);
	const masked = maskRelayedText(input.prompt);
	const explicit = EXPLICIT_SKILL_ROUTES.find(({ route }) => route.test(masked))?.skill;
	if (explicit !== undefined) {
		if (isContextPressurePrompt(input.prompt) || transcriptHasContextPressureMarker(transcriptPath))
			return { kind: "noop" };
		try {
			const context = loadSkillInvocationContext(explicit, resolveSkillPath(explicit));
			const stdout = formatAdditionalContextOutput(context, explicit);
			return stdout === "" ? { kind: "noop" } : { kind: "inject", stdout, mode: explicit };
		} catch (error) {
			if (error instanceof LitLoopDirectiveError) return { kind: "noop" };
			throw error;
		}
	}
	const match = matchLitTrigger(input.prompt);
	const renamed = matchRenamedSkillInvocation(masked, match?.index ?? Infinity);
	if (renamed !== null) {
		const marker = `<${renamed.skillId}-mode>`;
		if (
			isContextPressurePrompt(input.prompt) ||
			transcriptHasContextPressureMarker(transcriptPath) ||
			transcriptHasDirectiveMarker(transcriptPath, marker)
		)
			return { kind: "noop" };
		try {
			const context =
				renamed.skillId === "lit-crucible" || renamed.skillId === "lit-init"
					? loadDirectiveForModeFailSilent(modeForToken(renamed.skillId))
					: loadSkillInvocationContext(renamed.skillId, resolveSkillPath(renamed.skillId));
			if (context === "") return { kind: "noop" };
			return {
				kind: "inject",
				mode: renamed.skillId,
				stdout: formatAdditionalContextOutput([context, renamed.note].filter(Boolean).join("\n"), renamed.skillId),
			};
		} catch (error) {
			if (error instanceof LitLoopDirectiveError) return { kind: "noop" };
			throw error;
		}
	}
	if (isExactBareHandoffPrompt(input.prompt)) {
		if (shouldSuppressHandoffInjection(transcriptPath)) return { kind: "noop" };
		const stdout = formatAdditionalContextOutput(
			loadDirectiveForModeFailSilent(HANDOFF_MODE_SPEC),
			HANDOFF_MODE_SPEC.mode,
		);
		if (stdout === "") return { kind: "noop" };
		return { kind: "inject", stdout, mode: HANDOFF_MODE_SPEC.mode };
	}
	if (isExactBareScientificVisualizationPrompt(input.prompt)) {
		if (shouldSuppressScientificVisualizationInjection(transcriptPath)) return { kind: "noop" };
		const stdout = formatAdditionalContextOutput(
			loadDirectiveForModeFailSilent(SCIENTIFIC_VISUALIZATION_MODE_SPEC),
			SCIENTIFIC_VISUALIZATION_MODE_SPEC.mode,
		);
		if (stdout === "") return { kind: "noop" };
		return { kind: "inject", stdout, mode: SCIENTIFIC_VISUALIZATION_MODE_SPEC.mode };
	}
	if (isExactBrowserDrivePrompt(input.prompt)) {
		if (shouldSuppressBrowserDriveInjection(transcriptPath)) return { kind: "noop" };
		const stdout = formatAdditionalContextOutput(
			loadDirectiveForModeFailSilent(BROWSER_DRIVE_MODE_SPEC),
			BROWSER_DRIVE_MODE_SPEC.mode,
		);
		if (stdout === "") return { kind: "noop" };
		return { kind: "inject", stdout, mode: BROWSER_DRIVE_MODE_SPEC.mode };
	}
	if (isScientificVisualizationWhitespaceNearMiss(input.prompt)) return { kind: "noop" };
	// Guard 0 / routing: which bounded lit-family token matched → which mode + directive.
	if (match === null) {
		return { kind: "noop" };
	}
	// A bare `lit` that asks for a drawing of real equipment takes the schematic route, not the generic lit-loop one.
	const mode = modeForToken(
		match.token === "lit" && classifySchematicRequest(input.prompt) ? "lit-schematic" : match.token,
	);
	// Whether this session already holds the contract comes from the session's saved state (reentry.ts), not the transcript.
	const decision = shouldSuppressInjection(input.prompt, transcriptPath, mode.openMarker, { transcriptDedupe: false });
	// A forced plan review still says so when the session already holds the review-work contract.
	const forced = match.reviewMode === "plan" ? REVIEW_PLAN_FORCED : "";
	if (decision.suppress) {
		const stdout = forced === "" ? "" : formatAdditionalContextOutput(forced, mode.mode);
		return stdout === "" ? { kind: "noop" } : { kind: "inject", stdout, mode: mode.mode };
	}
	// lit-crucible on a plan or a run that exists judges it; that turn never takes the short continue note.
	const judgement = mode.mode === "lit-crucible" ? crucible(input.prompt) : null;
	const entry =
		judgement === null
			? enterRoute(input.prompt, mode.mode, reentry())
			: ({ kind: "first", confirm: false } as const);
	const keeps = entry.kind === "continue" || (entry.kind === "resume" && entry.active);
	const route = entry.kind === "first" ? mode.mode : entry.route;
	const context = keeps
		? continueContext(route, entry)
		: judgement === null
			? loadDirectiveForModeFailSilent(mode)
			: loadJudgedContextFailSilent(mode);
	const film = mode.skillName === "lit-loop" ? motionRouteContext(mode.skillPath, input.prompt) : "";
	const view = route === "lit-adhd" && !keeps ? adhdViewLine(input.prompt, match.raw) : "";
	// Only a prompt that reached its route through the word `lit` (or `litwork`) gets a skill plan.
	// The project's own extension copies count, so the plan looks from the folder Codex sent, not the hook's.
	const sent = (input as unknown as Record<string, unknown>)["cwd"];
	const promptCwd = typeof sent === "string" && isAbsolute(sent) ? sent : undefined;
	const planned =
		!keeps && judgement === null && /^lit(?:work)?$/iu.test(match.raw.split(/\s/u)[0] ?? "")
			? skillPlanDetail(input.prompt, route, process.env, promptCwd)
			: null;
	const plan = planned?.context ?? "";
	// The orchestration ladder: a typed `lit` work prompt whose wording shows a helper shape gets one Route line.
	const ladder =
		!keeps && LADDER_ROUTES.has(route) && /^lit$/iu.test(match.raw.split(/\s/u)[0] ?? "")
			? (routeLadderLine(routeRung(masked)) ?? "")
			: "";
	const typedPlan = route === "start-work" && !keeps ? typedPlanLine(input.prompt) : "";
	// `lit workflow` / `lit ultracode`: propose the multi-agent lanes and start them only after the user's yes (X18).
	const workflowGate = keeps ? "" : workflowGateLine(input.prompt);
	const stdout =
		context === ""
			? ""
			: formatAdditionalContextOutput(
					[
						context,
						forced,
						typedPlan,
						...(judgement === null ? [] : [crucibleModeLine(judgement)]),
						...(keeps ? [] : entryNotes(entry)),
						view,
						film,
						plan,
						ladder,
						workflowGate,
						skillRenameNote(match.raw),
					]
						.filter(Boolean)
						.join("\n"),
					route,
				);
	if (stdout === "") {
		return { kind: "noop" };
	}
	if (keeps) return { kind: "inject", stdout, mode: route, entry: "continue" };
	if (judgement !== null) return { kind: "inject", stdout, mode: mode.mode, judged: true };
	return planned === null
		? { kind: "inject", stdout, mode: mode.mode }
		: { kind: "inject", stdout, mode: mode.mode, planned: planned.required };
}
