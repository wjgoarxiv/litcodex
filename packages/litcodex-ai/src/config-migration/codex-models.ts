// What `codex debug models` prints, joined to our own model list. Pure, and the text is untrusted: ids and effort
// words end up in TOML and on the screen, so only short plain ones pass and every bad row is skipped.

import type { ModelDefinition } from "./catalog.js";

const MODEL_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/u;
const EFFORT = /^[a-z][a-z0-9_-]{0,31}$/u;

/** Marks a model only the installed Codex lists. */
export const NEW_IN_CODEX = "new-in-codex";

/** `models` with what Codex lists added; the text it cannot read adds nothing. */
export function withCodexModels(models: readonly ModelDefinition[], text: string): readonly ModelDefinition[] {
	const listed = parseListed(text);
	const taken = new Set(models.flatMap((model) => [model.id, ...model.aliases]));
	return [
		...models.map((model) => {
			const efforts = listed.get(model.id)?.supportedEfforts;
			return efforts === undefined || isLimited(model) ? model : withEfforts(model, efforts);
		}),
		...[...listed.values()].filter((model) => !taken.has(model.id)),
	];
}

/** Our own list keeps these to fewer efforts, or out of the menus, on purpose. */
function isLimited(model: ModelDefinition): boolean {
	return model.safeExistingEfforts !== undefined || model.installerMenu.lead.length === 0;
}

function withEfforts(model: ModelDefinition, efforts: readonly string[]): ModelDefinition {
	const join = (ours: readonly string[]) => [...new Set([...efforts, ...ours])];
	const menu = (ours: readonly string[]) => [...new Set([...ours.slice(0, 1), ...join(ours)])];
	return {
		...model,
		supportedEfforts: join(model.supportedEfforts),
		configurableEfforts: join(model.configurableEfforts),
		installerMenu: { lead: menu(model.installerMenu.lead), helper: menu(model.installerMenu.helper) },
	};
}

function parseListed(text: string): ReadonlyMap<string, ModelDefinition> {
	const listed = new Map<string, ModelDefinition>();
	for (const row of rowsOf(text)) {
		if (!isRecord(row) || row["visibility"] !== "list") continue;
		const id = row["slug"];
		const levels = row["supported_reasoning_levels"];
		if (typeof id !== "string" || !MODEL_ID.test(id) || listed.has(id) || !Array.isArray(levels)) continue;
		const efforts = [
			...new Set(
				levels
					.map((level) => (isRecord(level) ? level["effort"] : undefined))
					.filter((effort) => typeof effort === "string")
					.filter((effort) => EFFORT.test(effort)),
			),
		];
		const first = efforts[0];
		if (first === undefined) continue;
		const ownDefault = efforts.find((effort) => effort === row["default_reasoning_level"]) ?? first;
		const recommended = efforts.includes("xhigh") ? "xhigh" : ownDefault;
		const menu = [...new Set([recommended, ...efforts])];
		listed.set(id, {
			id,
			// Our own defaults go by the profile; a model only Codex lists has none.
			configProfile: "astra",
			contextProbe: false,
			displayName: id,
			generation: NEW_IN_CODEX,
			priority: typeof row["priority"] === "number" ? row["priority"] : Number.MAX_SAFE_INTEGER,
			visibility: "list",
			supportedInApi: true,
			speedTier: "standard",
			aliases: [],
			supportedEfforts: efforts,
			configurableEfforts: efforts,
			installerMenu: { lead: menu, helper: menu },
			defaultEffort: ownDefault,
			recommendedRole: NEW_IN_CODEX,
			recommendedEffort: recommended,
		});
	}
	return listed;
}

function rowsOf(text: string): readonly unknown[] {
	try {
		const parsed: unknown = JSON.parse(text);
		return isRecord(parsed) && Array.isArray(parsed["models"]) ? parsed["models"] : [];
	} catch {
		return [];
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
