// src/color-depth.ts — how many colours the terminal announces, and what `litcodex hud`, the `litcodex run` panel and
// the status line draw on it. One decision, read by all three and by the HUD_COLOUR line of `litcodex doctor`.
//
// Truecolor is drawn only where the terminal says so (COLORTERM, Windows Terminal). A terminal that announces only 256
// colours (TERM=...256color) gets the same card with the nearest palette entries. Terminal.app is 256-only and light by
// default, so with no background hint it keeps the plain form until the terminal itself answers that its ground is dark
// (the OSC 11 reply the HUD already asks for) or the person asks for the card with LITCODEX_HUD_COLORS.

import { drawsTruecolor } from "./ground.js";

/** `truecolor` (alias `24bit`) or `256` forces the card at that depth; anything else leaves the terminal's own announcement in charge. */
export const COLORS_ENV = "LITCODEX_HUD_COLORS";

/** `unknown`: the terminal announces neither, so each surface keeps what it drew before. */
export type Depth = "truecolor" | "256" | "unknown" | "none";

export interface ColorChoice {
	readonly depth: Depth;
	/** The ground is taken as light until the terminal says otherwise. */
	readonly assumeLight: boolean;
	/** One line for `litcodex doctor`: what is drawn here, why, and the one thing that changes it. */
	readonly reason: string;
}

function forced(env: NodeJS.ProcessEnv): "truecolor" | "256" | null {
	const word = (env[COLORS_ENV] ?? "").trim().toLowerCase();
	if (word === "256") return "256";
	return word === "truecolor" || word === "24bit" ? "truecolor" : null;
}

function plain(reason: string): ColorChoice {
	return { depth: "none", assumeLight: false, reason };
}

/** A locale is set and it is not UTF-8, so the card stays plain. Unset locales are left alone. */
function localeBlocksColour(env: NodeJS.ProcessEnv): boolean {
	const named = [env["LC_ALL"], env["LC_CTYPE"], env["LANG"]].filter((value) => (value ?? "").trim() !== "");
	if (named.length === 0) return false;
	return named.some((value) => !/utf-?8/iu.test(value ?? ""));
}

export function colorChoice(env: NodeJS.ProcessEnv): ColorChoice {
	if ("NO_COLOR" in env) return plain("no colour (NO_COLOR is set; unset it for the card)");
	if ((env["TERM"] ?? "").trim().toLowerCase() === "dumb") return plain("no colour (TERM=dumb)");
	if (localeBlocksColour(env)) return plain("no colour (the locale is not UTF-8)");
	const choice = forced(env);
	if (choice !== null) {
		const words = choice === "256" ? "256 colours" : "24-bit colour";
		return { depth: choice, assumeLight: false, reason: `card in ${words} (${COLORS_ENV}=${choice} asks for it)` };
	}
	if (drawsTruecolor(env)) {
		const named = (env["COLORTERM"] ?? "") !== "" ? `COLORTERM=${env["COLORTERM"]}` : "WT_SESSION";
		return { depth: "truecolor", assumeLight: false, reason: `card in 24-bit colour (${named} announces it)` };
	}
	const term = env["TERM"] ?? "";
	if (/256color/iu.test(term)) {
		if (env["TERM_PROGRAM"] === "Apple_Terminal" && (env["COLORFGBG"] ?? "") === "") {
			return {
				depth: "256",
				assumeLight: true,
				reason: `plain form (Terminal.app is 256-colour and light by default; set ${COLORS_ENV}=256 for the card)`,
			};
		}
		return {
			depth: "256",
			assumeLight: false,
			reason: `card in 256 colours (TERM=${term} announces 256 colours and no 24-bit; set COLORTERM=truecolor if the terminal draws it)`,
		};
	}
	return {
		depth: "unknown",
		assumeLight: false,
		reason: `nothing announced (TERM=${term === "" ? "unset" : term} announces neither 256 colours nor 24-bit): hud and run draw plain lines and the status line keeps its 24-bit colour; set ${COLORS_ENV}=256 for the card`,
	};
}
