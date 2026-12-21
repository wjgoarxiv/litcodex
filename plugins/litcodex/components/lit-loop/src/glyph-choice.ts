// src/glyph-choice.ts — how the pill ends are chosen, for every surface that draws them.
//
// There is one choice: `auto`, which decides by the terminal and the fonts (hud-glyphs.ts). The only way out of it is
// the environment word `LITCODEX_HUD_GLYPHS=square`, for a terminal that shows broken boxes where the ends belong.
// Older installs saved `round` or `square` in `$CODEX_HOME/litcodex/glyphs.json`; that file is no longer read, and
// uninstall still removes it. Nothing here writes it.

import { lstatSync, unlinkSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { codexHomeFrom } from "./live-step.js";

export const GLYPHS_ENV = "LITCODEX_HUD_GLYPHS";
export type GlyphChoice = "auto" | "square";

/** The choice a word of the environment names: `square` or `auto`; null when it names none. */
export function glyphsWord(value: string | undefined): GlyphChoice | null {
	const word = (value ?? "").trim().toLowerCase();
	return word === "square" || word === "auto" ? word : null;
}

/** Windows gives a server no HOME, and Codex's own home is then under the user profile. */
function glyphsHome(env: NodeJS.ProcessEnv): string | null {
	const home = codexHomeFrom(env);
	if (home !== null) return home;
	const profile = env["USERPROFILE"]?.trim() ?? "";
	return profile !== "" && isAbsolute(profile) ? join(profile, ".codex") : null;
}

/** Where an older install saved a choice; only uninstall still looks at it. */
export function glyphsPath(env: NodeJS.ProcessEnv): string | null {
	const home = glyphsHome(env);
	return home === null ? null : join(home, "litcodex", "glyphs.json");
}

/** Why a state file is not to be written: it or its folder is a link, or something else stands in its place. */
export function stateFileProblem(path: string): string | null {
	for (const [at, isWanted] of [
		[dirname(path), "isDirectory"],
		[path, "isFile"],
	] as const) {
		try {
			const stat = lstatSync(at, { throwIfNoEntry: false });
			if (stat !== undefined && !stat[isWanted]())
				return stat.isSymbolicLink()
					? `${at} is a link`
					: `${at} is not a ${isWanted === "isFile" ? "file" : "folder"}`;
		} catch {
			return `${at} cannot be read`;
		}
	}
	return null;
}

/** Forgets the choice an older install saved; a link or anything that is no regular file stays. */
export function removeGlyphs(env: NodeJS.ProcessEnv): void {
	const path = glyphsPath(env);
	if (path === null || stateFileProblem(path) !== null) return;
	try {
		unlinkSync(path);
	} catch {
		// nothing was saved
	}
}

/** `square` when the environment says so, else auto: a choice an older install saved reads as auto. */
export function chosenGlyphs(env: NodeJS.ProcessEnv): GlyphChoice {
	return glyphsWord(env[GLYPHS_ENV]) === "square" ? "square" : "auto";
}
