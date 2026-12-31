// Installer model/effort prompts per the LitFamily installer choice contract.
// Model metadata and supported effort validation come from catalog.ts: model-catalog.json and the installed Codex.
// Numbered readline menus, zero-based, default in brackets, no TUI library.

import type readline from "node:readline/promises";
import { FALLBACK_CATALOG, learnModels, type ModelDefinition, modelsOf } from "../config-migration/catalog.js";
import { NEW_IN_CODEX } from "../config-migration/codex-models.js";
import type { Gpt56Profile, ReasoningEffort } from "../config-migration/gpt56-policy.js";
import { dim } from "../ui-style.js";
import { InstallError } from "./errors.js";
import type { InstallCards } from "./install-cards.js";

export interface ModelRouteSelection {
	readonly profile: Gpt56Profile;
	readonly leadModel: string;
	readonly effort: ReasoningEffort;
	readonly subagentModel: string;
	readonly subagentEffort: ReasoningEffort;
}

interface ConfirmationReader {
	readonly question: (prompt: string) => Promise<string>;
}

type Role = "lead" | "helper";

interface MenuRow {
	readonly model: string;
	readonly profile: Gpt56Profile;
	/** What this role may take, the recommended one first. */
	readonly efforts: readonly ReasoningEffort[];
	readonly note: string;
}

/** One row on the screen. */
interface MenuItem {
	readonly label: string;
	readonly note: string;
}

/** The models for what this run knows: the preferred model, then what only the installed Codex lists, then the rest. */
export function menuRows(role: Role): readonly MenuRow[] {
	const preferredModel = role === "lead" ? FALLBACK_CATALOG.current.model : FALLBACK_CATALOG.roles["default"]?.model;
	const rank = (model: ModelDefinition): number =>
		model.id === preferredModel ? 0 : model.recommendedRole === NEW_IN_CODEX ? 1 : 2;
	const orderedModels = [...modelsOf()].sort(
		(left, right) => rank(left) - rank(right) || left.priority - right.priority,
	);
	return orderedModels
		.filter((definition) => definition.installerMenu[role].length > 0)
		.map((definition) => catalogRow(definition, role));
}

function catalogRow(definition: ModelDefinition, role: Role): MenuRow {
	const { id, recommendedEffort } = definition;
	const efforts = definition.installerMenu[role];
	const unknown = efforts.find((effort) => !definition.configurableEfforts.includes(effort));
	if (unknown !== undefined) throw new Error(`Invalid installer menu route: ${id} · ${unknown}`);
	return {
		model: id,
		profile: definition.configProfile,
		efforts: [
			...efforts.filter((effort) => effort === recommendedEffort),
			...efforts.filter((effort) => effort !== recommendedEffort),
		],
		note: menuNote(definition, role),
	};
}

function menuNote(definition: ModelDefinition, role: Role): string {
	if (definition.recommendedRole === NEW_IN_CODEX) return "— new in your Codex";
	if (definition.recommendedRole === "lead") return "— recommended lead";
	if (definition.recommendedRole === "coding-lead") return "— coding-lead alternative";
	if (definition.recommendedRole === "helper") {
		return role === "lead" ? "— recommended helper route" : "— recommended helper";
	}
	if (definition.recommendedRole === "previous-generation") {
		return `— previous-generation ${definition.displayName.replace(/^GPT-5\.6\s*/i, "")}`;
	}
	return "";
}

/** The rows of our own list alone, before Codex is asked. */
export const LEAD_MENU_ROWS: readonly MenuRow[] = menuRows("lead");

export const HELPER_MENU_ROWS: readonly MenuRow[] = menuRows("helper");

const modelItems = (rows: readonly MenuRow[]): readonly MenuItem[] =>
	rows.map(({ model, note }) => ({ label: model, note }));

const effortItems = ({ efforts }: MenuRow): readonly MenuItem[] =>
	efforts.map((effort, index) => ({ label: effort, note: index === 0 ? "— recommended" : "" }));

function menuLines(items: readonly MenuItem[]): readonly string[] {
	const width = Math.max(...items.map(({ label }) => label.length));
	return items.map(({ label, note }, index) =>
		`  ${String(index).padStart(2)}. ${label.padEnd(width)}  ${note}`.trimEnd(),
	);
}

export function renderLeadModelMenu(): string {
	return ["Choose the LEAD model (plans and reviews).", ...menuLines(modelItems(menuRows("lead")))].join("\n");
}

export function renderHelperModelMenu(): string {
	return ["Choose the HELPER model (spawned/delegated agents).", ...menuLines(modelItems(menuRows("helper")))].join(
		"\n",
	);
}

export function renderEffortMenu(role: Role, row: MenuRow): string {
	return [`Choose the ${role.toUpperCase()} effort for ${row.model}.`, ...menuLines(effortItems(row))].join("\n");
}

/** Contract §Summary card: printed before any write; the caller waits for Enter. */
export function renderModelRouteSummary(
	route: Pick<ModelRouteSelection, "leadModel" | "effort" | "subagentModel" | "subagentEffort">,
	codexHome: string,
	autoHandoff?: string,
): string {
	return [
		"",
		"  ╭─ MODEL ROUTE",
		"  │ Provider   openai",
		`  │ Lead       ${route.leadModel} · ${route.effort}`,
		`  │ Helpers    ${route.subagentModel} · ${route.subagentEffort}`,
		`  │ Writes     ${codexHome}/config.toml  (managed keys only)`,
		...(autoHandoff === undefined ? [] : [`  │ Handoff    ${autoHandoff}`]),
		"  ╰─ Enter to continue · Ctrl-C to abort (nothing written yet)",
		"",
	].join("\n");
}

export async function waitForModelRouteConfirmation(rl: ConfirmationReader, color: boolean): Promise<void> {
	await rl.question(`  ${dim("Press Enter to install · Ctrl-C to abort:", color)} `);
}

async function chooseIndex(
	rl: readline.Interface,
	stdout: NodeJS.WritableStream,
	menu: string,
	rowCount: number,
	part: "model" | "effort",
): Promise<number> {
	stdout.write(`\n${menu}\n`);
	const answer = ((await rl.question(`Select 0-${String(rowCount - 1)} [0]: `)) ?? "").trim();
	if (answer.length === 0) return 0;
	const selected = Number.parseInt(answer, 10);
	if (Number.isInteger(selected) && selected >= 0 && selected < rowCount) return selected;
	throw new InstallError("LITCODEX_INSTALL_BAD_FLAG", `Invalid ${part} selection: ${answer}`, { flag: `--${part}` });
}

/** How one kind of screen asks; each answer is the index of a row. */
interface RouteQuestions {
	readonly model: (role: Role, rows: readonly MenuRow[]) => Promise<number>;
	readonly effort: (role: Role, row: MenuRow) => Promise<number>;
}

/** Lead model, lead effort, helper model, helper effort. A model with one effort takes it without a question. */
async function askRoute(ask: RouteQuestions): Promise<ModelRouteSelection> {
	while (learnModels()) {
		// Each call reads one list of the installed Codex.
	}
	const choose = async (role: Role) => {
		const rows = menuRows(role);
		const row = rows[await ask.model(role, rows)];
		const effort = row?.efforts[row.efforts.length > 1 ? await ask.effort(role, row) : 0];
		if (row === undefined || effort === undefined) {
			throw new InstallError("LITCODEX_INSTALL_BAD_FLAG", "Model menu selection failed.", { flag: "--model" });
		}
		return { ...row, effort };
	};
	const lead = await choose("lead");
	const helper = await choose("helper");
	return {
		profile: lead.profile,
		leadModel: lead.model,
		effort: lead.effort,
		subagentModel: helper.model,
		subagentEffort: helper.effort,
	};
}

/** Run the contract's lead + helper prompts. The caller decides when prompting is allowed. */
export function promptModelRoute(rl: readline.Interface, stdout: NodeJS.WritableStream): Promise<ModelRouteSelection> {
	return askRoute({
		model: (role, rows) =>
			chooseIndex(
				rl,
				stdout,
				role === "lead" ? renderLeadModelMenu() : renderHelperModelMenu(),
				rows.length,
				"model",
			),
		effort: (role, row) => chooseIndex(rl, stdout, renderEffortMenu(role, row), row.efforts.length, "effort"),
	});
}

/** The same questions as cards. */
export function chooseModelRoute(cards: InstallCards): Promise<ModelRouteSelection> {
	const pick = (title: string, work: string, items: readonly MenuItem[]): Promise<number> =>
		cards.choose({
			title,
			note: `${work}; press Enter to take ${items[0]?.label ?? "the first row"}.`,
			choices: items.map(({ label, note }) => ({ label, detail: note.replace(/^— /u, "") })),
			initial: 0,
		});
	return askRoute({
		model: (role, rows) =>
			role === "lead"
				? pick("Lead model", "Plans and reviews the work", modelItems(rows))
				: pick("Helper model", "Runs spawned and delegated agents", modelItems(rows)),
		effort: (role, row) => {
			const work = `How hard ${row.model} thinks`;
			return role === "lead"
				? pick("Lead effort", work, effortItems(row))
				: pick("Helper effort", work, effortItems(row));
		},
	});
}

/** The route about to be written, and the Enter that starts the install. */
export function confirmModelRoute(
	cards: InstallCards,
	route: Pick<ModelRouteSelection, "leadModel" | "effort" | "subagentModel" | "subagentEffort">,
	codexHome: string,
	autoHandoff?: string,
): Promise<void> {
	return cards.proceed({
		title: "Ready to install",
		note: "Enter starts the install with this route; nothing has been written yet.",
		rows: [
			{ mark: "note", label: "Provider", value: "openai" },
			{ mark: "note", label: "Lead", value: `${route.leadModel} · ${route.effort}` },
			{ mark: "note", label: "Helpers", value: `${route.subagentModel} · ${route.subagentEffort}` },
			{ mark: "note", label: "Writes", value: `${codexHome}/config.toml (managed keys only)` },
			...(autoHandoff === undefined ? [] : [{ mark: "note", label: "Auto handoff", value: autoHandoff } as const]),
		],
		button: "Install",
		answer: "yes",
	});
}
