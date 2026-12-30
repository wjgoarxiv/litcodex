// Installer model/effort prompts per the LitFamily installer choice contract.
// Model metadata and supported effort validation come from catalog.ts: model-catalog.json and the installed Codex.
// Numbered readline menus, zero-based, default in brackets, no TUI library.

import type readline from "node:readline/promises";
import { FALLBACK_CATALOG, learnModels, type ModelDefinition, modelsOf } from "../config-migration/catalog.js";
import { NEW_IN_CODEX } from "../config-migration/codex-models.js";
import type { Gpt56Profile, ReasoningEffort } from "../config-migration/gpt56-policy.js";
import { dim } from "../ui-style.js";
import { InstallError } from "./errors.js";
import type { CardChoice, InstallCards } from "./install-cards.js";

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

interface MenuRow {
	readonly model: string;
	readonly profile: Gpt56Profile;
	readonly effort: ReasoningEffort;
	readonly note: string;
}

/** The rows for what this run knows: the preferred model, then what only the installed Codex lists, then the rest. */
export function menuRows(role: "lead" | "helper"): readonly MenuRow[] {
	const preferredModel = role === "lead" ? FALLBACK_CATALOG.current.model : FALLBACK_CATALOG.roles["default"]?.model;
	const rank = (model: ModelDefinition): number =>
		model.id === preferredModel ? 0 : model.recommendedRole === NEW_IN_CODEX ? 1 : 2;
	const orderedModels = [...modelsOf()].sort(
		(left, right) => rank(left) - rank(right) || left.priority - right.priority,
	);
	return orderedModels.flatMap((definition) =>
		definition.installerMenu[role].map((effort) => catalogRow(definition, effort, role)),
	);
}

function catalogRow(definition: ModelDefinition, effort: ReasoningEffort, role: "lead" | "helper"): MenuRow {
	if (!definition.configurableEfforts.includes(effort)) {
		throw new Error(`Invalid installer menu route: ${definition.id} · ${effort}`);
	}
	return {
		model: definition.id,
		profile: definition.configProfile,
		effort,
		note: menuNote(definition, effort, role),
	};
}

function menuNote(definition: ModelDefinition, effort: ReasoningEffort, role: "lead" | "helper"): string {
	if (effort !== definition.recommendedEffort) return "";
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

function menuLines(rows: readonly MenuRow[]): readonly string[] {
	const model = Math.max(13, ...rows.map((row) => row.model.length));
	const effort = Math.max(8, ...rows.map((row) => row.effort.length + 1));
	return rows.map((row, index) =>
		`  ${String(index).padStart(2)}. ${row.model.padEnd(model)} · ${row.effort.padEnd(effort)}${row.note}`.trimEnd(),
	);
}

export function renderLeadModelMenu(): string {
	return ["Choose the LEAD model (plans and reviews).", ...menuLines(menuRows("lead"))].join("\n");
}

export function renderHelperModelMenu(): string {
	return ["Choose the HELPER model (spawned/delegated agents).", ...menuLines(menuRows("helper"))].join("\n");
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
	defaultIndex: number,
): Promise<number> {
	stdout.write(`\n${menu}\n`);
	const answer = ((await rl.question(`Select 0-${String(rowCount - 1)} [${String(defaultIndex)}]: `)) ?? "").trim();
	if (answer.length === 0) return defaultIndex;
	const selected = Number.parseInt(answer, 10);
	if (Number.isInteger(selected) && selected >= 0 && selected < rowCount) return selected;
	throw new InstallError("LITCODEX_INSTALL_BAD_FLAG", `Invalid model selection: ${answer}`, { flag: "--model" });
}

/** Both menus' rows, after every list of the installed Codex has been read. */
function offeredRows(): { readonly leads: readonly MenuRow[]; readonly helpers: readonly MenuRow[] } {
	while (learnModels()) {
		// Each call reads one list.
	}
	return { leads: menuRows("lead"), helpers: menuRows("helper") };
}

/** Run the contract's lead + helper prompts. The caller decides when prompting is allowed. */
export async function promptModelRoute(
	rl: readline.Interface,
	stdout: NodeJS.WritableStream,
): Promise<ModelRouteSelection> {
	const { leads, helpers } = offeredRows();
	const leadIndex = await chooseIndex(rl, stdout, renderLeadModelMenu(), leads.length, 0);
	const helperIndex = await chooseIndex(rl, stdout, renderHelperModelMenu(), helpers.length, 0);
	return routeSelection(leads[leadIndex], helpers[helperIndex]);
}

function routeSelection(lead: MenuRow | undefined, helper: MenuRow | undefined): ModelRouteSelection {
	if (lead === undefined || helper === undefined) {
		throw new InstallError("LITCODEX_INSTALL_BAD_FLAG", "Model menu selection failed.", { flag: "--model" });
	}
	return {
		profile: lead.profile,
		leadModel: lead.model,
		effort: lead.effort,
		subagentModel: helper.model,
		subagentEffort: helper.effort,
	};
}

function menuChoices(rows: readonly MenuRow[]): readonly CardChoice[] {
	const width = Math.max(...rows.map((row) => row.model.length));
	const effort = Math.max(...rows.map((row) => row.effort.length));
	return rows.map((row) => ({
		label: `${row.model.padEnd(width)} · ${row.effort.padEnd(effort)}`,
		detail: row.note.replace(/^— /u, ""),
		answer: `${row.model} · ${row.effort}`,
	}));
}

/** The same two questions as cards. */
export async function chooseModelRoute(cards: InstallCards): Promise<ModelRouteSelection> {
	const pick = async (title: string, work: string, rows: readonly MenuRow[]): Promise<MenuRow | undefined> => {
		const choices = menuChoices(rows);
		const note = `${work}; press Enter to take ${choices[0]?.answer ?? "the first row"}.`;
		return rows[await cards.choose({ title, note, choices, initial: 0 })];
	};
	const { leads, helpers } = offeredRows();
	const lead = await pick("Lead model", "Plans and reviews the work", leads);
	const helper = await pick("Helper model", "Runs spawned and delegated agents", helpers);
	return routeSelection(lead, helper);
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
