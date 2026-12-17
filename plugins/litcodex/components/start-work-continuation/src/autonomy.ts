import { readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";

export const AUTONOMY_MODES = ["zero-touch", "ask"] as const;
export type AutonomyMode = (typeof AUTONOMY_MODES)[number];

/** Where the setting is stored for one Codex home, beside the other LitCodex state. */
export function autonomyPath(codexHome: string): string {
	return join(codexHome, "litcodex", "autonomy.json");
}

function codexHomeOf(env: NodeJS.ProcessEnv): string | null {
	const configured = env["CODEX_HOME"]?.trim() ?? "";
	if (configured !== "" && isAbsolute(configured)) return configured;
	const home = env["HOME"]?.trim() ?? "";
	return isAbsolute(home) ? join(home, ".codex") : null;
}

/**
 * A stored setting applies to every run. Without one, zero-touch is the default only for a run the user started
 * (a typed start-work): a run the model initialized by itself does not get the wider authority unasked.
 */
export function readAutonomyMode(options: {
	readonly env?: NodeJS.ProcessEnv;
	readonly userStarted: boolean;
}): AutonomyMode {
	const codexHome = codexHomeOf(options.env ?? process.env);
	if (codexHome !== null) {
		try {
			const stored = (JSON.parse(readFileSync(autonomyPath(codexHome), "utf8")) as { autonomy?: unknown }).autonomy;
			if (stored === "zero-touch" || stored === "ask") return stored;
		} catch {
			// A missing or unreadable setting means the default.
		}
	}
	return options.userStarted ? "zero-touch" : "ask";
}

/** Where the park-notice switch is stored: `{"park_notice": "on" | "off"}`; missing means on. */
export function parkNoticePath(codexHome: string): string {
	return join(codexHome, "litcodex", "park-notice.json");
}

/** False only when the user turned the in-thread park notice off (`litcodex config park-notice off`). */
export function parkNoticeOn(env: NodeJS.ProcessEnv = process.env): boolean {
	const codexHome = codexHomeOf(env);
	if (codexHome === null) return true;
	try {
		return (
			(JSON.parse(readFileSync(parkNoticePath(codexHome), "utf8")) as { park_notice?: unknown }).park_notice !==
			"off"
		);
	} catch {
		return true;
	}
}
