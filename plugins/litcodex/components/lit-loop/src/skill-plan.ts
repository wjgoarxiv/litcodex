// src/skill-plan.ts — the skill plan of a bare-`lit` prompt (S1).
//
// The hook still picks ONE route for the prompt, exactly as before (trigger.ts → modes.ts). This module
// adds the companions: every other deliverable the same prompt asks for, in a fixed priority order,
// deduplicated and capped, plus lit-crucible when the ask is a large or risky design. The model confirms
// or drops each companion and states the final plan before it works; `lit +viz +ui <task>` names the plan
// outright. A LitFamily extension (the skills that moved to wjgoarxiv-skills) counts as installed only
// when its folder is in `$CODEX_HOME/skills`, `~/.agents/skills` or the project's `.agents/skills` or
// `.codex/skills`; otherwise the plan names it once with
// the `litcodex extensions install` line. Read-only routes never gain a companion that writes.
//
// Pure apart from `installedExtensions`, which only checks that a SKILL.md exists. Nothing from the
// prompt is echoed into the context block.

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { interfaceMode, interfaceModeLine } from "./interface-mode.js";
import { classifyFilmRequest } from "./motion-route.js";
import { classifySchematicRequest } from "./schematic-route.js";
import { coredIds, coresFor } from "./skill-cores.js";
import { maskRelayedText } from "./trigger.js";

/** The most companions one plan keeps beside its primary; the rest are named as left out. */
export const PLAN_CAP = 8;

/** The largest plan block; past it the unknown names, then the last companions, are cut and named. */
export const PLAN_BYTES = 3000;

/** The skills that moved to wjgoarxiv-skills; the folders here are same-name stubs. */
export const EXTENSION_SKILLS: ReadonlySet<string> = new Set([
	"lit-pptx",
	"lit-docx",
	"lit-xlsx",
	"lit-diagram-drawer",
	"lit-schematic",
	"lit-scientific-visualization",
	"frontend-ui-ux",
	"visual-qa",
	"lit-typographic-motion",
	"readme-studio",
]);

/** `lit +<alias>` names: short words a user can type without looking anything up. */
export const PLAN_ALIASES: Readonly<Record<string, string>> = Object.freeze({
	viz: "lit-scientific-visualization",
	plot: "lit-scientific-visualization",
	ui: "frontend-ui-ux",
	design: "frontend-ui-ux",
	qa: "visual-qa",
	crucible: "lit-crucible",
	plan: "lit-plan",
	research: "litresearch",
	review: "review-work",
	debug: "debugging",
	deck: "lit-pptx",
	slides: "lit-pptx",
	pptx: "lit-pptx",
	doc: "lit-docx",
	docx: "lit-docx",
	xlsx: "lit-xlsx",
	excel: "lit-xlsx",
	diagram: "lit-diagram-drawer",
	schematic: "lit-schematic",
	motion: "lit-typographic-motion",
	video: "lit-typographic-motion",
	readme: "readme-studio",
	ast: "structural-search",
	refactor: "refactor",
	brainstorm: "lit-brainstorm",
	ultra: "ultra-brainstorm",
	humanize: "lit-humanizer",
	commit: "lit-commit",
	code: "lit-code",
});

/** The skills the catalog may offer, with what each is for; the block names the ids only, extensions only when installed. */
export const PLAN_CATALOG: Readonly<Record<string, string>> = Object.freeze({
	"lit-code": "software implementation discipline before editing source",
	"lit-plan": "a decision-complete plan before code",
	"lit-crucible": "pressure-test a large or risky design before planning",
	"lit-brainstorm": "options for an open question, scored to a short list",
	"ultra-brainstorm": "hundreds of cheap idea agents, then a judged top list",
	litresearch: "prior work and primary sources, with references",
	"review-work": "findings-first review of a diff or branch",
	debugging: "reproduce, localize and fix a failure",
	refactor: "behaviour-preserving restructure",
	"structural-search": "syntax-shaped search or codemod",
	"lit-humanizer": "rewrite prose in the writer's own voice",
	"lit-commit": "commits and git history work",
	"browser-drive": "act in a real browser page",
	"lit-pptx": "a finished .pptx deck",
	"lit-docx": "a finished .docx document",
	"lit-xlsx": "a finished .xlsx workbook with live formulas",
	"lit-diagram-drawer": "a conceptual diagram (architecture, flow, timeline)",
	"lit-schematic": "a physical schematic (P&ID, PFD, apparatus, cutaway)",
	"lit-scientific-visualization": "a publication figure of measured data",
	"frontend-ui-ux": "build or restyle an interface",
	"visual-qa": "check a built interface at several sizes",
	"lit-typographic-motion": "a short kinetic-type film or README cover loop",
	"readme-studio": "a factual README with an inspected cover",
});

/** Routes that only read. A plan led by one of these keeps only companions from this set. */
export const READ_ONLY_SKILLS: ReadonlySet<string> = new Set([
	"lit-adhd",
	"review-work",
	"litresearch",
	"lit-brainstorm",
	"ultra-brainstorm",
	"lit-crucible",
	"lit-comprehend",
]);
const READ_ONLY_PRIMARIES: ReadonlySet<string> = new Set([
	"lit-adhd",
	"review-work",
	"litresearch",
	"lit-brainstorm",
	"ultra-brainstorm",
	"lit-comprehend",
]);

/** Route words inside quotes are the task's material, not a request: blank them like code spans. */
function routableText(prompt: string): string {
	return maskRelayedText(String(prompt))
		.replace(/"[^"\n]*"|“[^”\n]*”/gu, (span) => " ".repeat(span.length))
		.toLowerCase();
}

const MAKE =
	/\b(?:make|making|build|building|create|creating|design|designing|draft|write|produce|add)\b|만들|제작|작성|그려|넣|정리해/u;

/** The deliverable nouns the set-aside step looks at. */
const NOUN = String.raw`(?:pptx?|피피티|파워포인트|발표\s?자료|슬라이드|(?<![가-힣])덱|slide\s+decks?|slides?|decks?|presentations?|keynotes?|보고서|리포트|기획서|제안서|워드\s?(?:문서|파일)?|docx|word\s+(?:documents?|files?)|reports?|documents?|엑셀|스프레드\s?시트|spreadsheets?|excel|xlsx|대시보드|dashboards?|다이어그램|diagrams?|차트|charts?|그래프|graphs?)`;
/**
 * X14: a deliverable named only to refuse it (`PPT 말고`, `no slides`), one that already exists (`예전에 만든 발표자료`,
 * `the deck I made`, `기존 보고서`) or one the request puts something into (`보고서에 … 넣어줘`, `to the report`) is the
 * task's material, not its deliverable: those spans are blanked before any deliverable noun counts.
 */
const SET_ASIDE: readonly RegExp[] = [
	new RegExp(
		String.raw`${NOUN}\s*(?:은|는|이|가)?\s*(?:말고|말구|빼고|없이|아니고|제외하고|나중에|건드리지\s?말고)`,
		"gu",
	),
	new RegExp(
		String.raw`\b(?:no|without|instead\s+of|skip(?:\s+the)?|never)\s+(?:(?:a|an|the|any)\s+)?(?:\w+\s+)?${NOUN}`,
		"gu",
	),
	new RegExp(
		String.raw`(?:예전에|이전에|지난번에|지난\s?주에|전에|이미|기존의?|내가|우리가|첨부한|첨부된|받은)\s*(?:만든|만들었던|작성한|쓴|받은)?\s*${NOUN}`,
		"gu",
	),
	new RegExp(
		String.raw`\b(?:the|my|our|this|that)\s+${NOUN}\s+(?:i|we|you)\s+(?:made|wrote|built|sent|shared)\b|\b(?:existing|attached|previous|old)\s+${NOUN}`,
		"gu",
	),
	new RegExp(String.raw`${NOUN}(?:에|의)(?=\s)|\b(?:to|into|in)\s+the\s+${NOUN}`, "gu"),
];
/** A question about whether a deliverable can be made is answered, not built. */
const ABILITY_QUESTION =
	/(?:만들|작성할|만들어\s?줄|그릴)\s?수\s?있(?:어|나요|니|을까|어요|습니까)\s*\??\s*$|^\s*(?:lit\s+)?(?:can|could)\s+you\s+(?:make|create|build|write|draw)\b[^.!]*\?\s*$/u;

function setAside(text: string): string {
	return SET_ASIDE.reduce((rest, pattern) => rest.replace(pattern, (span) => " ".repeat(span.length)), text);
}
const DECK =
	/발표\s?자료|슬라이드|피피티|(?<![가-힣])덱(?![가-힣])|\b(?:slides?|slide\s+deck|decks?|pptx?|powerpoint)\b/u;
const DOC = /보고서|기획서|제안서|워드\s?문서|\b(?:docx|word\s+(?:document|report|file)|report\s+in\s+word)\b/u;
/**
 * A code task names a source file, a call, a test command or a bug number. Its "report" (보고서) is program output, so
 * lit-docx joins only when a Word file is named. Read from the raw prompt: the test command often sits in backticks.
 * The file name starts only at a token start and spans at most 200 characters, so a huge token stays linear.
 */
const CODE_TASK =
	/(?<![\w./-])[\w./-]{1,200}\.(?:m?[jt]sx?|cjs|py|go|rs|java|rb|php|c|cc|cpp|h|hpp|cs|kt|swift|sh|sql)\b|\b[a-z_]\w*\([^()\n]{0,40}\)|\bnpm\s+(?:test|run)\b|\bpytest\b|\b(?:regression|unit)\s+tests?\b|\bbug\s*#\d+|회귀\s?테스트|단위\s?테스트/u;
const WORD_FILE = /\bdocx\b|\bword\s+(?:document|file|doc|report)\b|\breport\s+in\s+word\b|워드\s?(?:파일|문서|로)/u;
const SHEET =
	/엑셀|스프레드\s?시트|예산표|재무\s?모델|\b(?:spreadsheets?|excel\s+(?:file|workbook|sheet)|xlsx\s+(?:file|workbook)|workbooks?)\b/u;
const RESEARCH = /\b(?:research|prior\s+art|literature|survey\s+the)\b|조사해|선행\s?연구|문헌/u;
const UI =
	/\b(?:dashboards?|landing\s?pages?|web\s?pages?|websites?|homepages?|web\s?apps?|admin\s?(?:panel|console)|user\s?interface|ui)\b|대시보드|웹사이트|랜딩\s?페이지|화면/u;
const VIZ_NOUN =
	/\b(?:plots?(?!\s+plans?\b)|charts?|graphs?|figures?|histograms?|heat\s?maps?|scatter\s?plots?|box\s?plots?)\b|그래프|차트|플롯|히스토그램|산점도|시각화/u;
const VIZ_CUE =
	/\b(?:data|dataset|csv|xlsx|measure(?:d|ments?)|results?|experiments?|publication|paper|journal)\b|데이터|측정|실험|결과|논문|\b(?:plot|visuali[sz]e)\b/u;
const DIAGRAM =
	/\b(?:diagrams?|flow\s?charts?|sequence\s+diagrams?|architecture\s+map|system\s+map)\b|다이어그램|도식|흐름도|구성도|순서도/u;
const STRUCTURAL_VERB = /\b(?:rename|rewrite|codemod|replace|find|list|migrate)\b/u;
const STRUCTURAL_SHAPE =
	/\b(?:call\s?sites?|callsites?|declarations?|import\s+statements?|every\s+(?:call|import|usage)|all\s+(?:calls|imports|usages))\b/u;

/**
 * Every deliverable a bare-`lit` prompt asks for, in the fixed priority order (film, schematic, deck,
 * document, research, interface, data figure, diagram, structural search), deduplicated.
 */
export function naturalCompanions(prompt: string): string[] {
	const routable = routableText(prompt);
	if (ABILITY_QUESTION.test(routable.trim())) return [];
	const text = setAside(routable);
	const routes: string[] = [];
	if (classifyFilmRequest(text) !== null) routes.push("lit-typographic-motion");
	if (classifySchematicRequest(text)) routes.push("lit-schematic");
	if (DECK.test(text) && MAKE.test(text)) routes.push("lit-pptx");
	const codeTask = CODE_TASK.test(String(prompt).toLowerCase());
	if (DOC.test(text) && MAKE.test(text) && (!codeTask || WORD_FILE.test(text))) routes.push("lit-docx");
	if (SHEET.test(text) && MAKE.test(text)) routes.push("lit-xlsx");
	if (RESEARCH.test(text)) routes.push("litresearch");
	const mode = interfaceMode(text);
	if ((UI.test(text) && MAKE.test(text)) || (mode !== null && mode !== "build")) routes.push("frontend-ui-ux");
	if (VIZ_NOUN.test(text) && VIZ_CUE.test(text)) routes.push("lit-scientific-visualization");
	if (DIAGRAM.test(text) && MAKE.test(text)) routes.push("lit-diagram-drawer");
	if (STRUCTURAL_VERB.test(text) && STRUCTURAL_SHAPE.test(text)) routes.push("structural-search");
	return [...new Set(routes)];
}

export interface PlanHatch {
	readonly skills: readonly string[];
	readonly extra: readonly string[];
	readonly unknown: readonly string[];
}

const HATCH = /(?:^|\s)lit(?:work)?((?:\s+\+[a-z][a-z-]{0,30})+)(?=\s|$)/gu;

/**
 * `lit +viz +ui <task>`: the named skills in the user's order (at most `PLAN_CAP`) and any unknown names. Only the user's
 * own text counts (relayed blocks and quoted lines are blanked), and of several hatches the last one wins.
 */
export function parsePlanHatch(prompt: string): PlanHatch | null {
	const match = [...maskRelayedText(String(prompt)).toLowerCase().matchAll(HATCH)].at(-1);
	if (match?.[1] === undefined) return null;
	const skills: string[] = [];
	const unknown: string[] = [];
	for (const token of match[1].trim().split(/\s+/u)) {
		const name = token.slice(1);
		const id = PLAN_ALIASES[name] ?? (Object.hasOwn(PLAN_CATALOG, name) ? name : null);
		if (id === null) unknown.push(name);
		else if (!skills.includes(id)) skills.push(id);
	}
	return { skills: skills.slice(0, PLAN_CAP), extra: skills.slice(PLAN_CAP), unknown };
}

const RISKY_DESIGN =
	/\b(?:redesign(?:ing)?|re-?architect(?:ure|ing)?|architecture|migrat(?:e|ion|ing)|overhaul(?:ing)?)\b|재설계|설계|아키텍처|마이그레이션|전면\s?개편/u;
const EXPLAIN = /\b(?:explain|describe|summari[sz]e|what\s+is)\b|설명|요약/u;
const DELIVERABLES: ReadonlySet<string> = new Set([
	"lit-pptx",
	"lit-docx",
	"lit-xlsx",
	"frontend-ui-ux",
	"lit-scientific-visualization",
	"lit-diagram-drawer",
	"lit-schematic",
	"lit-typographic-motion",
	"readme-studio",
]);

/** A large or risky design: a redesign, architecture or migration word, or three or more deliverables. */
export function wantsCrucible(text: string, ids: readonly string[]): boolean {
	const routable = routableText(text);
	if (EXPLAIN.test(routable)) return false;
	return RISKY_DESIGN.test(routable) || ids.filter((id) => DELIVERABLES.has(id)).length >= 3;
}

export interface PlanEntry {
	readonly id: string;
	readonly extension: boolean;
	readonly installed: boolean;
}

export interface SkillPlan {
	readonly entries: readonly PlanEntry[];
	readonly dropped: readonly { readonly id: string; readonly why: string }[];
	readonly forced: boolean;
	readonly unknown: readonly string[];
	readonly readOnly: boolean;
}

/**
 * The ordered plan, or null when it would be the primary alone (an ordinary prompt's context stays as it
 * was). `forced` from parsePlanHatch replaces the detected companions.
 */
export function buildSkillPlan(args: {
	readonly primary: string;
	readonly companions: readonly string[];
	readonly text: string;
	readonly forced?: PlanHatch | null;
	readonly installed?: ReadonlySet<string>;
}): SkillPlan | null {
	const { primary, text } = args;
	const forced = args.forced ?? null;
	const installed = args.installed ?? new Set<string>();
	const readOnly = READ_ONLY_PRIMARIES.has(primary);
	const dropped: { id: string; why: string }[] = [];
	let picked = (forced === null ? args.companions : forced.skills).filter((id) => id !== primary);
	if (
		forced === null &&
		!readOnly &&
		primary !== "lit-crucible" &&
		!picked.includes("lit-crucible") &&
		wantsCrucible(text, [primary, ...picked])
	) {
		picked = ["lit-crucible", ...picked];
	}
	picked = [...new Set(picked)].filter((id) => {
		if (readOnly && !READ_ONLY_SKILLS.has(id)) {
			dropped.push({ id, why: `${primary} is read-only` });
			return false;
		}
		return true;
	});
	for (const id of picked.slice(PLAN_CAP)) dropped.push({ id, why: `over the limit of ${PLAN_CAP} companions` });
	picked = picked.slice(0, PLAN_CAP);
	if (picked.length === 0 && forced === null) return null;
	const entries = [primary, ...picked].map((id) => {
		const extension = EXTENSION_SKILLS.has(id);
		return { id, extension, installed: !extension || installed.has(id) };
	});
	return { entries, dropped, forced: forced !== null, unknown: forced?.unknown ?? [], readOnly };
}

/** The project a folder belongs to: the nearest folder holding `.git`, else the folder itself. */
function projectRoot(cwd: string): string {
	for (let dir = resolve(cwd); ; dir = dirname(dir)) {
		if (existsSync(join(dir, ".git"))) return dir;
		if (dirname(dir) === dir) return resolve(cwd);
	}
}

/**
 * Extensions whose SKILL.md sits in `$CODEX_HOME/skills/<id>`, `~/.agents/skills/<id>`, or the project's own
 * `.agents/skills/<id>` or `.codex/skills/<id>` (the folders the stub's install check reads). Never throws.
 */
export function installedExtensions(env: NodeJS.ProcessEnv = process.env, cwd: string = process.cwd()): Set<string> {
	const found = new Set<string>();
	try {
		const home = env["HOME"] ?? homedir();
		const codexHome = env["CODEX_HOME"] ?? join(home, ".codex");
		const project = projectRoot(cwd);
		const folders = [
			join(codexHome, "skills"),
			join(home, ".agents", "skills"),
			join(project, ".agents", "skills"),
			join(project, ".codex", "skills"),
		];
		for (const id of EXTENSION_SKILLS) {
			if (folders.some((folder) => existsSync(join(folder, id, "SKILL.md")))) found.add(id);
		}
	} catch {
		// An unreadable home reads as nothing installed.
	}
	return found;
}

/** `Skill plan: 1 lit-loop (primary) → 2 frontend-ui-ux (not installed) → 3 …`; the install offer is its own line. */
export function skillPlanLine(plan: SkillPlan): string {
	const label = (entry: PlanEntry, index: number): string => {
		const lead = index === 0 ? " (primary)" : "";
		return entry.installed ? `${entry.id}${lead}` : `${entry.id}${lead} (not installed)`;
	};
	return `Skill plan: ${plan.entries.map((entry, index) => `${index + 1} ${label(entry, index)}`).join(" → ")}`;
}

function catalogLines(plan: SkillPlan, installed: ReadonlySet<string>): string[] {
	const inPlan = new Set(plan.entries.map(({ id }) => id));
	return Object.entries(PLAN_CATALOG)
		.filter(([id]) => !inPlan.has(id))
		.filter(([id]) => !plan.readOnly || READ_ONLY_SKILLS.has(id))
		.filter(([id]) => !EXTENSION_SKILLS.has(id) || installed.has(id))
		.map(([id]) => id);
}

/**
 * The model-facing block: fixed text around the plan, at most `PLAN_BYTES`. Past that, unknown names go first, then
 * the last companions; every cut is named with its reason.
 */
export function skillPlanContext(plan: SkillPlan, installed: ReadonlySet<string> = new Set()): string {
	const why = `the plan block would pass ${PLAN_BYTES} bytes`;
	let current = plan;
	let unknownCut = 0;
	let block = renderPlan(current, installed, unknownCut, why);
	while (Buffer.byteLength(block, "utf8") > PLAN_BYTES) {
		const last = current.entries.at(-1);
		if (current.unknown.length > 0) {
			current = { ...current, unknown: current.unknown.slice(0, -1) };
			unknownCut += 1;
		} else if (current.entries.length > 1 && last !== undefined) {
			current = {
				...current,
				entries: current.entries.slice(0, -1),
				dropped: [...current.dropped, { id: last.id, why }],
			};
		} else break;
		block = renderPlan(current, installed, unknownCut, why);
	}
	return block;
}

function renderPlan(plan: SkillPlan, installed: ReadonlySet<string>, unknownCut: number, why: string): string {
	const lines = [skillPlanLine(plan)];
	const missing = [...new Set(plan.entries.filter((entry) => !entry.installed).map((entry) => entry.id))];
	if (missing.length > 0) {
		lines.push(
			`Not installed: ${missing.join(", ")}. Ask the user once for all of them, one y/N in their language; on an explicit yes run \`litcodex extensions install ${missing.join(" ")} --yes\` yourself, then read \`$CODEX_HOME/skills/<id>/SKILL.md\`; on a no or an unclear answer install nothing and do not ask again this session. Each skill's stub has the details.`,
		);
	}
	if (plan.forced) {
		lines.push("The user named this plan with `lit +…`: keep it exactly, add nothing and drop nothing.");
		if (plan.unknown.length > 0 || unknownCut > 0) {
			const cut = unknownCut === 0 ? "" : ` and ${unknownCut} more, left out: ${why}`;
			lines.push(`Ignored unknown plan names: ${plan.unknown.map((name) => `+${name}`).join(" ")}${cut}.`);
		}
	} else {
		lines.push(
			"Companions are candidates, not orders: keep or drop each, and add at most one catalog skill the work clearly needs.",
		);
	}
	for (const { id, why } of plan.dropped) lines.push(`Left out: ${id} (${why}).`);
	lines.push(
		"Put the final plan, same form, on the line after the banner. Read a companion's SKILL.md (skills folder above, or `$CODEX_HOME/skills/<id>`) only when its part starts. A skill not installed is skipped unless the user says yes to installing it.",
		"Every installed companion is read (an extension from its installed copy, never the litcodex stub) or answered with one line `SKIP <skill>: <reason>` (a `Skills:` line settles one whose core is below); at turn end LitCodex stops once when one was neither.",
	);
	const catalog = plan.forced ? [] : catalogLines(plan, installed);
	if (catalog.length > 0) lines.push(`Catalog (installed here): ${catalog.join("; ")}.`);
	return `<litcodex-skill-plan>\n${lines.join("\n")}\n</litcodex-skill-plan>`;
}

/** Work routes whose plan inlines its companions' cores; review, research and plan routes keep the plan block alone. */
const WORK_PRIMARIES: ReadonlySet<string> = new Set(["lit-loop", "litwork"]);

/**
 * The decision line and the inlined cores for the cored companions, or "" when none has a core. A block of its own
 * beside the plan block, so the plan's PLAN_BYTES cut never drops a companion to make room for a core.
 */
export function skillCoresBlock(ids: readonly string[]): string {
	// review-work keeps its own route: a `Skills:` line never settles it, so the block does not ask for one.
	const own = ids.filter((id) => id !== "review-work");
	const cores = coresFor(own);
	if (cores.length === 0) return "";
	const cored = coredIds(own).slice(0, cores.length);
	const decision = `Before the first file change, write one line \`Skills: ${cored.map((id) => `${id} use`).join(" | ")}\` (or \`<id> skip: <reason>\` for one that does not fit). \`use\` means following its core below; that line settles the turn-end check. Reading and checks may come first.`;
	return `<litcodex-skill-cores>\n${[decision, ...cores].join("\n")}\n</litcodex-skill-cores>`;
}

/**
 * The plan block for a prompt the hook routed to `primary`, or "" when there is none. Advisory: any
 * failure leaves the single route alone.
 */
export function skillPlanFor(prompt: string, primary: string, env: NodeJS.ProcessEnv = process.env): string {
	return skillPlanDetail(prompt, primary, env).context;
}

/** A planned skill the Stop check holds the turn to: an installed companion, never the primary. */
export interface PlannedSkill {
	readonly id: string;
	readonly extension: boolean;
}

/** The plan block and the companions the turn must load or skip; both empty when there is no plan. */
export function skillPlanDetail(
	prompt: string,
	primary: string,
	env: NodeJS.ProcessEnv = process.env,
	cwd: string = process.cwd(),
): { readonly context: string; readonly required: readonly PlannedSkill[] } {
	try {
		const forced = parsePlanHatch(prompt);
		const companions = forced === null ? naturalCompanions(prompt) : [];
		const installed = installedExtensions(env, cwd);
		const plan = buildSkillPlan({ primary, companions, text: prompt, forced, installed });
		if (plan === null) return { context: "", required: [] };
		const required = plan.entries
			.slice(1)
			.filter((entry) => entry.installed)
			.map(({ id, extension }) => ({ id, extension }));
		const cores = WORK_PRIMARIES.has(primary) ? skillCoresBlock(required.map(({ id }) => id)) : "";
		const mode = plan.entries.some((entry) => entry.id === "frontend-ui-ux") ? interfaceMode(prompt) : null;
		const modeLine = mode === null ? "" : interfaceModeLine(mode);
		return { context: [skillPlanContext(plan, installed), modeLine, cores].filter(Boolean).join("\n"), required };
	} catch {
		return { context: "", required: [] };
	}
}
