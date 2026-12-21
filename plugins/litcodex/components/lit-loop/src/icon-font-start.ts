// src/icon-font-start.ts — the font step of a session start.
//
// An install or update adds the icon font by itself, but a Codex that was installed some other way, or whose font was
// removed, would draw square ends for good. So a session start with no icon font here asks for one install in a
// detached child (icon-font-cli.ts) and goes on at once: it never waits for the network or the download. The throttle
// file `$CODEX_HOME/litcodex/icon-font-try.json` holds the time of the last look; within a day nothing is looked at, and
// the child gets 60 seconds. Windows is left alone (Windows Terminal and VS Code draw the ends themselves), and so is
// a person who set `LITCODEX_HUD_GLYPHS=square`.

import { spawn as nodeSpawn } from "node:child_process";
import { unlinkSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeSmallFile } from "./auto-handoff-settings.js";
import { chosenGlyphs, stateFileProblem } from "./glyph-choice.js";
import { hasIconFont } from "./hud-glyphs.js";
import { codexHomeFrom, readSmallJson } from "./live-step.js";

export const FONT_TRY_FILE = "icon-font-try.json";
export const FONT_TRY_MS = 24 * 60 * 60 * 1000;
export const FONT_CHILD_LIMIT_MS = 60_000;

export interface FontChild {
	on(event: "error", listener: () => void): unknown;
	unref(): void;
}

export interface FontStartDeps {
	readonly env: NodeJS.ProcessEnv;
	readonly now?: number;
	readonly platform?: NodeJS.Platform;
	readonly hasIconFont?: (env: NodeJS.ProcessEnv, platform: NodeJS.Platform) => boolean;
	readonly spawn?: (command: string, args: readonly string[], options: Record<string, unknown>) => FontChild;
	/** The script the child runs; the built `icon-font-cli.js` beside this file by default. */
	readonly script?: string;
}

export type FontStart = "started" | "present" | "throttled" | "skipped" | "failed";

/** Forgets the time of the last look, for uninstall; a link or anything that is no regular file stays. */
export function forgetFontTry(env: NodeJS.ProcessEnv): void {
	const home = codexHomeFrom(env);
	if (home === null) return;
	const path = join(home, "litcodex", FONT_TRY_FILE);
	if (stateFileProblem(path) !== null) return;
	try {
		unlinkSync(path);
	} catch {
		// nothing was written
	}
}

/** The time the last look was made, or null when there is none, it is unreadable, or it is in the future. */
function lastLook(path: string, now: number): number | null {
	const stored = readSmallJson(path, 4_096) as { at?: unknown } | null;
	const at = typeof stored?.at === "number" && Number.isFinite(stored.at) ? stored.at : null;
	return at === null || at > now ? null : at;
}

/** Starts the background font install when this machine has no icon font and none was asked for today. Never throws. */
export function startIconFontInstall(deps: FontStartDeps): FontStart {
	try {
		const { env } = deps;
		const platform = deps.platform ?? process.platform;
		const now = deps.now ?? Date.now();
		const home = codexHomeFrom(env);
		if (platform === "win32" || home === null || chosenGlyphs(env) === "square") return "skipped";
		const path = join(home, "litcodex", FONT_TRY_FILE);
		const last = lastLook(path, now);
		if (last !== null && now - last < FONT_TRY_MS) return "throttled";
		const present = (deps.hasIconFont ?? hasIconFont)(env, platform);
		if (!writeSmallFile(path, `${JSON.stringify({ version: 1, at: now })}\n`, home)) return "failed";
		if (present) return "present";
		const script = deps.script ?? fileURLToPath(new URL("./icon-font-cli.js", import.meta.url));
		const child = (deps.spawn ?? (nodeSpawn as unknown as NonNullable<FontStartDeps["spawn"]>))(
			process.execPath,
			[script],
			{ detached: true, stdio: "ignore", env, timeout: FONT_CHILD_LIMIT_MS, windowsHide: true },
		);
		child.on("error", () => undefined);
		child.unref();
		return "started";
	} catch {
		return "failed";
	}
}
