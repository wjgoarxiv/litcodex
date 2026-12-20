// The user-level default for automatic handoff: the install dial, `--auto-handoff` and `litcodex config auto-handoff`.
// It lives in `<CODEX_HOME>/litcodex/auto-handoff.json` and the hooks read it through the lit-loop component, behind a
// project's own `lit-handoff auto ...` setting and the environment. This file only chooses and saves the value.

import {
	DEFAULT_AUTO_HANDOFF_PERCENT,
	parsePercent,
	readUserAutoHandoff,
	userSettingsPath,
	writeUserAutoHandoff,
} from "@litcodex/lit-loop/dist/auto-handoff-settings.js";
import { stateFileProblem } from "@litcodex/lit-loop/dist/glyph-choice.js";

/** A percent of the context window from 1 to 99, or off. */
export type HandoffChoice = number | "off";

export const HANDOFF_USAGE = "Usage: litcodex config auto-handoff <percent from 1 to 99|off|status>";

/** `off` or a whole number from 1 to 99 in plain digits; anything else is null. */
export function parseHandoffChoice(raw: string | undefined): HandoffChoice | null {
	const text = (raw ?? "").trim().toLowerCase();
	return text === "off" ? "off" : parsePercent(text);
}

/** The line the plan, the receipt and the folded card share. */
export const handoffChoiceLine = (choice: HandoffChoice): string => (choice === "off" ? "off" : `${choice}%`);

/** What is in force for a project with no setting of its own: the saved user default, else the product's 80. */
export function handoffInForce(env: NodeJS.ProcessEnv): { readonly percent: number | null; readonly saved: boolean } {
	const { user } = readUserAutoHandoff(env);
	if (user === null) return { percent: DEFAULT_AUTO_HANDOFF_PERCENT, saved: false };
	if (!user.enabled) return { percent: null, saved: true };
	return { percent: user.percent ?? DEFAULT_AUTO_HANDOFF_PERCENT, saved: true };
}

/** Why the default cannot be saved (a link or a non-file in the way), checked before an install changes anything. */
export const handoffProblem = (env: NodeJS.ProcessEnv): string | null => stateFileProblem(userSettingsPath(env));

/** Save the choice atomically; false, with nothing written, when it cannot be saved. */
export function saveHandoffChoice(env: NodeJS.ProcessEnv, choice: HandoffChoice): boolean {
	return writeUserAutoHandoff(
		env,
		choice === "off" ? { enabled: false, percent: null } : { enabled: true, percent: choice },
	);
}

/** `litcodex config auto-handoff <percent|off|status>`: the default for every project; a project can still override it. */
export function runConfigAutoHandoffCli(
	rest: readonly string[],
	deps: { out: NodeJS.WritableStream; err: NodeJS.WritableStream; codexHome: string },
): number {
	const [word] = rest;
	const env = { CODEX_HOME: deps.codexHome };
	const choice = word === "status" ? "status" : parseHandoffChoice(word);
	if (rest.length !== 1 || choice === null) {
		deps.err.write(`litcodex config auto-handoff: unknown value "${word ?? "<none>"}". ${HANDOFF_USAGE}\n`);
		return 64;
	}
	if (choice === "status") {
		const now = handoffInForce(env);
		deps.out.write(
			`auto-handoff ${now.percent === null ? "off" : `${now.percent}%`} (${now.saved ? "your default for every project" : "the default"}; a project can set its own with lit-handoff auto)\n`,
		);
		return 0;
	}
	if (!saveHandoffChoice(env, choice)) {
		deps.err.write("litcodex config auto-handoff: the choice could not be saved, so nothing changed.\n");
		return 3;
	}
	deps.out.write(`auto-handoff ${handoffChoiceLine(choice)} for every project; the hooks read it at their next run\n`);
	return 0;
}
