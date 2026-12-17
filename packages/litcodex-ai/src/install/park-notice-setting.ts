import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const VALUES = ["on", "off"] as const;
const USAGE = "Usage: litcodex config park-notice <on|off|status>";

/** The file start-work reads before it shows a park notice: `<CODEX_HOME>/litcodex/park-notice.json`. */
const settingPath = (codexHome: string): string => join(codexHome, "litcodex", "park-notice.json");

function stored(codexHome: string): string | null {
	try {
		const value = (JSON.parse(readFileSync(settingPath(codexHome), "utf8")) as { park_notice?: unknown }).park_notice;
		return value === "on" || value === "off" ? value : null;
	} catch {
		return null;
	}
}

/**
 * `litcodex config park-notice <on|off|status>`. On (the default), each step a start-work run parks shows one line in
 * the thread naming it and the words to type; off keeps parking the step without the line. The notice approves nothing.
 */
export const runConfigParkNoticeCli = (
	rest: readonly string[],
	deps: { out: NodeJS.WritableStream; err: NodeJS.WritableStream; codexHome: string },
): number => {
	const [value] = rest;
	if (rest.length !== 1 || !["status", ...VALUES].includes(value as string)) {
		deps.err.write(`litcodex config park-notice: unknown value "${value ?? "<none>"}". ${USAGE}\n`);
		return 64;
	}
	if (value === "status") {
		const current = stored(deps.codexHome);
		deps.out.write(current === null ? "park-notice on (default)\n" : `park-notice ${current}\n`);
		return 0;
	}
	try {
		mkdirSync(join(deps.codexHome, "litcodex"), { recursive: true });
		writeFileSync(settingPath(deps.codexHome), `${JSON.stringify({ park_notice: value })}\n`, "utf8");
	} catch (error) {
		deps.err.write(`litcodex config park-notice: ${(error as Error).message}\n`);
		return 3;
	}
	deps.out.write(`park-notice ${value}; start-work reads it at the next parked step\n`);
	return 0;
};
