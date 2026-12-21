// The `ROUND_ENDS:` line at the end of install, update and doctor: whether the pill ends are round on the surfaces
// that stay on screen, and the one thing that changes it. Round ends are the default and nobody has to choose them: an
// install adds the icon font on its own, and a terminal that draws the ends needs none. Nothing here can see the screen,
// so `ready` means "everything this machine can check says round".
//
// The surfaces that stay on screen are the sunset footer and the coloured chat card. Both are drawn by processes that
// see almost nothing of the terminal's environment: the LITCODEX_HUD_GLYPHS of the shell that installs says nothing
// about them, and the footer server knows a terminal by TERM alone.

import { hasIconFont, terminalDrawsCaps } from "@litcodex/lit-loop/dist/hud-glyphs.js";
import { readScreenStatus } from "@litcodex/lit-loop/dist/screen-status.js";
import { fillsPills } from "@litcodex/lit-loop/dist/sunset-footer.js";
import { sunsetSurface } from "../sunset.js";
import { RUN } from "./agent-guide.js";

export interface RoundFacts {
	readonly env: NodeJS.ProcessEnv;
	readonly platform: NodeJS.Platform;
	/** stdout is a terminal, so what it says about colour is about the person's own window. */
	readonly tty: boolean;
	readonly footer: "on" | "off" | "other";
	/** The chat card is coloured. */
	readonly card: boolean;
	readonly iconFont: boolean;
	/** Why this run added no font. */
	readonly fontWhy?: string | undefined;
}

const AGAIN = "run your install line again";
const square = (reason: string, fix: string): string => `square (${reason}; ${fix})`;

/** The words after `ROUND_ENDS: `. */
export function roundEnds(facts: RoundFacts): string {
	const { env, tty } = facts;
	const ready = tty ? "ready" : "ready in a dark full-colour terminal";
	if (facts.footer !== "on" && !facts.card)
		return facts.footer === "other"
			? square(
					"no surface enabled, config.toml sets another status line",
					"pick LIT sunset with /statusline in Codex",
				)
			: square("no surface enabled, the LIT sunset footer is off", `turn it on with ${RUN} sunset on`);
	if (tty && (env["NO_COLOR"] ?? "") !== "") return square("NO_COLOR is set", "unset it and start Codex again");
	if (tty && /^dumb$/iu.test(env["TERM"] ?? "")) return square("TERM=dumb", "use a full terminal");
	const draws = terminalDrawsCaps(env);
	if (facts.platform === "win32" && !draws)
		return square("Windows console", "run your install line again in Windows Terminal or VS Code");
	if (tty && !fillsPills(env))
		return square(`TERM=${env["TERM"] ?? ""} has too few colours`, "use a terminal with 256 colours");
	const ssh = (env["SSH_CONNECTION"] ?? "") !== "";
	if (facts.fontWhy !== undefined && !facts.iconFont) return square(`font not installed (${facts.fontWhy})`, AGAIN);
	const footerRound = facts.iconFont || env["TERM"] === "xterm-kitty";
	if (draws)
		return footerRound
			? ready
			: square(
					"the footer cannot see this terminal",
					facts.platform === "win32" ? "Windows adds no icon font" : `${AGAIN} to add the icon font`,
				);
	if (ssh)
		return square(
			"SSH, so the font here is not the one on your screen",
			"use a terminal that draws round ends, or install over there",
		);
	if (facts.iconFont) return `${ready} (icon font here; boxes instead of round ends: set LITCODEX_HUD_GLYPHS=square)`;
	return square("no icon font", `${AGAIN} to add one`);
}

/** The whole line for this machine and this Codex home. */
export function roundEndsLine(input: {
	readonly env: NodeJS.ProcessEnv;
	readonly tty: boolean;
	readonly platform?: NodeJS.Platform;
	readonly fontWhy?: string | undefined;
}): string {
	const { env, tty, fontWhy } = input;
	const platform = input.platform ?? process.platform;
	const words = roundEnds({
		env,
		platform,
		tty,
		footer: sunsetSurface(env),
		card: readScreenStatus(env).enabled,
		iconFont: hasIconFont(env, platform),
		fontWhy,
	});
	return `ROUND_ENDS: ${words}`;
}
