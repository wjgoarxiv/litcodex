import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** The two turn-end checks on edited code, their stored field, values and default. */
const KEYS = {
	"receipt-gate": { field: "receipt_gate", values: ["off", "shadow", "enforce"], fallback: "shadow" },
	"verify-nudge": { field: "verify_nudge", values: ["on", "off"], fallback: "off" },
} as const;
export type QualityGateKey = keyof typeof KEYS;

/** The file the lit-loop Stop hook reads: `<CODEX_HOME>/litcodex/quality-gates.json`. */
const settingPath = (codexHome: string): string => join(codexHome, "litcodex", "quality-gates.json");

function stored(codexHome: string): Record<string, unknown> {
	try {
		const parsed: unknown = JSON.parse(readFileSync(settingPath(codexHome), "utf8"));
		return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: {};
	} catch {
		return {};
	}
}

/**
 * `litcodex config receipt-gate <off|shadow|enforce|status>` and `litcodex config verify-nudge <on|off|status>`.
 * The receipt gate (shadow by default) warns, or with enforce holds the turn, when a lit-loop, litwork or start-work
 * session's code changed after the last passing check; the verify nudge (off by default) holds a turn once after a code
 * edit with no check since, in any session.
 */
export const runConfigQualityGateCli = (
	key: QualityGateKey,
	rest: readonly string[],
	deps: { out: NodeJS.WritableStream; err: NodeJS.WritableStream; codexHome: string },
): number => {
	const spec = KEYS[key];
	const [value] = rest;
	if (rest.length !== 1 || !["status", ...spec.values].includes(value as string)) {
		deps.err.write(
			`litcodex config ${key}: unknown value "${value ?? "<none>"}". Usage: litcodex config ${key} <${spec.values.join("|")}|status>\n`,
		);
		return 64;
	}
	const current = stored(deps.codexHome);
	if (value === "status") {
		const set = current[spec.field];
		const known = (spec.values as readonly unknown[]).includes(set);
		deps.out.write(known ? `${key} ${String(set)}\n` : `${key} ${spec.fallback} (default)\n`);
		return 0;
	}
	try {
		mkdirSync(join(deps.codexHome, "litcodex"), { recursive: true });
		writeFileSync(settingPath(deps.codexHome), `${JSON.stringify({ ...current, [spec.field]: value })}\n`, "utf8");
	} catch (error) {
		deps.err.write(`litcodex config ${key}: ${(error as Error).message}\n`);
		return 3;
	}
	deps.out.write(`${key} ${value}; the Stop hook reads it at the next turn end\n`);
	return 0;
};
