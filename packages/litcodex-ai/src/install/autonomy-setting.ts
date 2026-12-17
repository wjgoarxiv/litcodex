import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MODES = ["zero-touch", "ask"] as const;
const USAGE = "Usage: litcodex config autonomy <zero-touch|ask|status>";

/** The file start-work reads at the start of a run: `<CODEX_HOME>/litcodex/autonomy.json`. */
const settingPath = (codexHome: string): string => join(codexHome, "litcodex", "autonomy.json");

function stored(codexHome: string): string | null {
	try {
		const value = (JSON.parse(readFileSync(settingPath(codexHome), "utf8")) as { autonomy?: unknown }).autonomy;
		return typeof value === "string" && (MODES as readonly string[]).includes(value) ? value : null;
	} catch {
		return null;
	}
}

/**
 * `litcodex config autonomy <zero-touch|ask|status>`. `zero-touch` lets a start-work run do every local step and
 * refuse the rest on its own; `ask` parks outward steps for `lit approve`. Without a stored value a run the user
 * starts is zero-touch and a run the model starts is ask. A change applies to the next run.
 */
export const runConfigAutonomyCli = (
	rest: readonly string[],
	deps: { out: NodeJS.WritableStream; err: NodeJS.WritableStream; codexHome: string },
): number => {
	const [mode] = rest;
	if (rest.length !== 1 || !["status", ...MODES].includes(mode as string)) {
		deps.err.write(`litcodex config autonomy: unknown value "${mode ?? "<none>"}". ${USAGE}\n`);
		return 64;
	}
	if (mode === "status") {
		const value = stored(deps.codexHome);
		deps.out.write(
			value === null
				? "autonomy not set (a run you start is zero-touch, a run the model starts is ask)\n"
				: `autonomy ${value} (${MODES.join(", ")})\n`,
		);
		return 0;
	}
	try {
		mkdirSync(join(deps.codexHome, "litcodex"), { recursive: true });
		writeFileSync(settingPath(deps.codexHome), `${JSON.stringify({ autonomy: mode })}\n`, "utf8");
	} catch (error) {
		deps.err.write(`litcodex config autonomy: ${(error as Error).message}\n`);
		return 3;
	}
	deps.out.write(`autonomy ${mode} (${MODES.join(", ")}); the next start-work run uses it\n`);
	return 0;
};
