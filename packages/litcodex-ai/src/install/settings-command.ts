// One place that shows every LitCodex setting and changes the ones that have no verb of their own. Each key keeps
// its own store, so the hook or command that already reads it is unchanged; this module only reads them for the list
// and writes the new keys (mark, club) to <CODEX_HOME>/litcodex/settings.json. A bare `config` never writes.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadAutoHandoffState } from "@litcodex/lit-loop/dist/auto-handoff-settings.js";
import { GLYPH_CHOICES, type GlyphChoice, savedGlyphs, saveGlyphs } from "@litcodex/lit-loop/dist/glyph-choice.js";
import { readScreenStatus } from "@litcodex/lit-loop/dist/screen-status.js";
import { sunsetSurface } from "../sunset.js";
import { readAttributionMode } from "./agent-file/attribution.js";
import { readAgentFileMode } from "./agent-file/mode.js";

/** Every key the list shows, in the order it shows them. */
export const SETTING_KEYS = Object.freeze([
	"autonomy",
	"park-notice",
	"receipt-gate",
	"verify-nudge",
	"agentFile",
	"attribution",
	"mark",
	"club",
	"look",
	"motion",
	"accent",
	"appearance",
	"band",
	"notify",
	"glyphs",
	"screen-status",
	"sunset",
	"auto-handoff",
]);

/** The keys this module stores itself, with their choices and default. */
const OWN_KEYS = {
	mark: { values: ["on", "meta", "off"], fallback: "on" },
	club: { values: ["on", "off"], fallback: "on" },
	look: { values: ["on", "still", "off"], fallback: "on" },
	motion: { values: ["full", "subtle", "off"], fallback: "full" },
	accent: { values: ["sunset", "amber", "lime", "violet", "rose"], fallback: "sunset" },
	appearance: { values: ["auto", "dark", "light"], fallback: "auto" },
	band: { values: ["always", "auto", "off"], fallback: "always" },
	notify: { values: ["off", "finish", "finish+sound"], fallback: "off" },
} as const;
type OwnKey = keyof typeof OWN_KEYS;

/** Keys `runConfigSettingCli` changes; the others keep the handler they already had. */
export const SETTING_VERB_KEYS = Object.freeze([
	"mark",
	"club",
	"look",
	"motion",
	"accent",
	"appearance",
	"band",
	"notify",
	"glyphs",
]);

export interface SettingRow {
	readonly key: string;
	readonly current: string;
	readonly choices: string;
}

const settingsFile = (codexHome: string): string => join(codexHome, "litcodex", "settings.json");

function readJson(path: string): Record<string, unknown> {
	try {
		const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
		return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: {};
	} catch {
		return {};
	}
}

function ownValue(codexHome: string, key: OwnKey): string {
	const value = readJson(settingsFile(codexHome))[key];
	return (OWN_KEYS[key].values as readonly unknown[]).includes(value) ? (value as string) : OWN_KEYS[key].fallback;
}

/** The `mark` choice extension engines read: on (visible mark and metadata), meta (metadata only) or off. */
export const readMarkSetting = (codexHome: string): string => ownValue(codexHome, "mark");

/** Whether the club look may show once an inviter is recorded. */
export const readClubSetting = (codexHome: string): string => ownValue(codexHome, "club");

/** Read every setting from its own store. Reads only; a missing or broken file shows the default. */
export function settingRows(ctx: { codexHome: string; env: NodeJS.ProcessEnv; cwd: string }): SettingRow[] {
	const env = { ...ctx.env, CODEX_HOME: ctx.codexHome };
	const autonomy = readJson(join(ctx.codexHome, "litcodex", "autonomy.json"))["autonomy"];
	const notice = readJson(join(ctx.codexHome, "litcodex", "park-notice.json"))["park_notice"];
	const gates = readJson(join(ctx.codexHome, "litcodex", "quality-gates.json"));
	const gate = gates["receipt_gate"];
	const nudge = gates["verify_nudge"];
	const screen = readScreenStatus(env);
	const handoff = loadAutoHandoffState(ctx.cwd, env);
	return [
		{
			key: "autonomy",
			current: autonomy === "zero-touch" || autonomy === "ask" ? autonomy : "not-set",
			choices: "(zero-touch, ask)",
		},
		{ key: "park-notice", current: notice === "off" ? "off" : "on", choices: "(on, off)" },
		{
			key: "receipt-gate",
			current: gate === "off" || gate === "enforce" ? gate : "shadow",
			choices: "(off, shadow, enforce)",
		},
		{ key: "verify-nudge", current: nudge === "on" ? "on" : "off", choices: "(on, off)" },
		{ key: "agentFile", current: readAgentFileMode({ env, codexHome: ctx.codexHome }), choices: "(on, off)" },
		{ key: "attribution", current: readAttributionMode({ env, codexHome: ctx.codexHome }), choices: "(keep, off)" },
		{ key: "mark", current: ownValue(ctx.codexHome, "mark"), choices: "(on, meta, off)" },
		{ key: "club", current: ownValue(ctx.codexHome, "club"), choices: "(on, off)" },
		{ key: "look", current: ownValue(ctx.codexHome, "look"), choices: "(on, still, off)" },
		{ key: "motion", current: ownValue(ctx.codexHome, "motion"), choices: "(full, subtle, off)" },
		{ key: "accent", current: ownValue(ctx.codexHome, "accent"), choices: "(sunset, amber, lime, violet, rose)" },
		{ key: "appearance", current: ownValue(ctx.codexHome, "appearance"), choices: "(auto, dark, light)" },
		{ key: "band", current: ownValue(ctx.codexHome, "band"), choices: "(always, auto, off)" },
		{ key: "notify", current: ownValue(ctx.codexHome, "notify"), choices: "(off, finish, finish+sound)" },
		{ key: "glyphs", current: savedGlyphs(env)?.glyphs ?? "auto", choices: `(${GLYPH_CHOICES.join(", ")})` },
		{
			key: "screen-status",
			current: `${screen.enabled ? "on" : "off"}${screen.light === true ? " light" : ""}${screen.depth === 256 ? " 256" : ""}`,
			choices: "(on, off, light, dark, truecolor, 256)",
		},
		{ key: "sunset", current: sunsetSurface(env), choices: "(on, off)" },
		{
			key: "auto-handoff",
			current: handoff.active && handoff.percent !== null ? `on ${handoff.percent}%` : "off",
			choices:
				'(all projects: litcodex config auto-handoff <percent|off>; one project: type "lit-handoff auto on N" or "off" in Codex)',
		},
	];
}

/** The list a bare `litcodex config` prints. */
export function renderSettings(rows: readonly SettingRow[]): string {
	const width = Math.max(...rows.map((row) => row.key.length));
	const cell = Math.max(...rows.map((row) => row.current.length));
	return `${[
		...rows.map((row) => `${row.key.padEnd(width)}  ${row.current.padEnd(cell)}  ${row.choices}`),
		"",
		"Change one with: litcodex config <key> <value>. Hooks read the new value at their next run; agentFile and attribution act at once.",
	].join("\n")}\n`;
}

/** The message for a key the list does not have: it names every key. */
export const unknownSettingMessage = (key: string): string =>
	`litcodex config: unknown setting "${key}". The settings are: migrate, ${SETTING_KEYS.join(", ")}. Run \`litcodex config\` to see them.\n`;

/** Whether `value` is a choice for one of the keys this module changes. */
export function settingValueKnown(key: string, value: string | undefined): boolean {
	if (key === "glyphs") return (GLYPH_CHOICES as readonly string[]).includes(value ?? "");
	if (Object.hasOwn(OWN_KEYS, key)) return (OWN_KEYS[key as OwnKey].values as readonly string[]).includes(value ?? "");
	return false;
}

/** `litcodex config mark|club|glyphs <value>`. A wrong value exits 64 and writes nothing. */
export function runConfigSettingCli(
	key: string,
	rest: readonly string[],
	deps: { out: NodeJS.WritableStream; err: NodeJS.WritableStream; codexHome: string; env: NodeJS.ProcessEnv },
): number {
	const [value] = rest;
	if (!SETTING_VERB_KEYS.includes(key)) {
		deps.err.write(unknownSettingMessage(key));
		return 64;
	}
	const choices = key === "glyphs" ? GLYPH_CHOICES : OWN_KEYS[key as OwnKey].values;
	if (rest.length !== 1 || !settingValueKnown(key, value)) {
		deps.err.write(
			`litcodex config ${key}: unknown value "${value ?? "<none>"}". Choices: ${choices.join(", ")}. Nothing was changed.\n`,
		);
		return 64;
	}
	if (key === "glyphs") {
		if (!saveGlyphs({ ...deps.env, CODEX_HOME: deps.codexHome }, value as GlyphChoice, "user")) {
			deps.err.write("litcodex config glyphs: the choice could not be saved, so nothing changed.\n");
			return 3;
		}
	} else {
		try {
			const file = settingsFile(deps.codexHome);
			mkdirSync(join(deps.codexHome, "litcodex"), { recursive: true });
			const temporary = `${file}.tmp-${process.pid}`;
			writeFileSync(temporary, `${JSON.stringify({ ...readJson(file), [key]: value })}\n`, "utf8");
			renameSync(temporary, file);
		} catch (error) {
			deps.err.write(`litcodex config ${key}: ${(error as Error).message}\n`);
			return 3;
		}
	}
	deps.out.write(`${key} ${value} (${choices.join(", ")})\n`);
	return 0;
}
