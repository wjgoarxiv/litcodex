// src/route-why.ts — `why "<prompt>"`: which route a prompt takes and why.
//
// It calls the same pure router the UserPromptSubmit hook uses (`matchLitTrigger`, the mode table and the suggestion
// rules), so it makes no model call and writes no state. Only the prompt's first 80 characters are shown, with
// control characters blanked. The suggestion tier is shown before the installed-extension check.

import { modeForToken } from "./modes.js";
import { isNowRoute, isStatusQuestion } from "./now-question.js";
import { calledSkill } from "./skill-call.js";
import { withoutPickedSlash } from "./skill-mention-scope.js";
import { firedSkills, namesRoute } from "./suggest.js";
import { type LitTriggerMatch, matchLitTrigger } from "./trigger.js";

const SHOWN = 80;
const USAGE = 'Usage: why "<prompt>"\n';

function shown(prompt: string): string {
	const flat = prompt.replace(/[\u0000-\u001f\u007f]/gu, " ");
	return flat.length <= SHOWN ? flat : `${flat.slice(0, SHOWN)}…`;
}

function routeOf(match: LitTriggerMatch): string {
	const mode = modeForToken(match.token).mode;
	return match.reviewMode === "plan" ? `${mode} (plan review)` : mode;
}

function ruleOf(match: LitTriggerMatch): string {
	const raw = match.raw.toLowerCase();
	if (match.token === "lit" || match.token === "litcodex") return "the word `lit` (bare-lit rule)";
	if (raw === "lit") return "`lit` followed by a workflow phrase";
	return `the workflow name \`${match.raw}\``;
}

function suggestion(prompt: string): string | null {
	if (namesRoute(prompt)) return null;
	const skills = firedSkills(prompt);
	return skills.length === 0 ? null : `suggestion tier: offers ${skills.join(", ")} or none (the model decides)`;
}

/** The route block for `prompt`. It reads the prompt and which skills LitCodex ships, and writes nothing. */
export function routeWhy(typed: string): string {
	const lines = [`Prompt: ${shown(typed)}`];
	const prompt = withoutPickedSlash(typed);
	const match = matchLitTrigger(prompt);
	const bare = modeForToken("lit");
	const now = isNowRoute(prompt);
	const called = calledSkill(prompt, match);
	if (now || isStatusQuestion(prompt)) {
		lines.push(
			"Route: lit-now (skill lit-adhd)",
			`Rule: ${now ? "a status word with nothing else to do" : "the whole prompt asks where things stand"}`,
			`Runner-up: ${match === null ? "none (a plain Codex turn)" : routeOf(match)}`,
		);
	} else if (called !== null) {
		lines.push(
			`Route: ${called} (Codex loads the skill; LitCodex shows the picture and the card)`,
			`Rule: the skill called by name, \`$litcodex:${called}\``,
			`Runner-up: ${match === null ? "none (a plain Codex turn)" : routeOf(match)}`,
		);
	} else if (match === null) {
		const offered = suggestion(prompt);
		lines.push(
			offered === null ? "Route: none (a plain Codex turn)" : `Route: ${offered}`,
			offered === null
				? "Rule: no `lit` word, workflow name or suggestion rule matched"
				: "Rule: the suggestion rules",
			"Runner-up: none",
		);
	} else {
		const rest = `${prompt.slice(0, match.index)}${" ".repeat(match.raw.length)}${prompt.slice(match.index + match.raw.length)}`;
		const next = matchLitTrigger(rest);
		const runnerUp = next !== null ? routeOf(next) : (suggestion(rest) ?? "none (a plain Codex turn)");
		lines.push(`Route: ${routeOf(match)}`, `Rule: ${ruleOf(match)}`, `Runner-up: ${runnerUp}`);
	}
	lines.push(`Bare-lit plan: ${bare.mode} (skill ${bare.skillName})`);
	return `${lines.join("\n")}\n`;
}

/** `why "<prompt>"`: prints the block; an empty or missing prompt is a usage error. */
export function whyCommand(
	args: readonly string[],
	io: { readonly stdout: NodeJS.WritableStream; readonly stderr: NodeJS.WritableStream },
): number {
	const prompt = args.join(" ");
	if (args.length === 0 || prompt.trim() === "") {
		io.stderr.write(USAGE);
		return 64;
	}
	io.stdout.write(routeWhy(prompt));
	return 0;
}
