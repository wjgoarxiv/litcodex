// The `HUD_COLOUR:` line of `litcodex doctor`: what `litcodex hud`, the `litcodex run` panel and the status line draw in
// this shell, and the one thing that changes it. It reads the same decision the three surfaces read. Where the window
// is known and too small for a card, the same line says so, with the size the card needs.

import { colorChoice } from "@litcodex/lit-loop/dist/color-depth.js";
import { CARD_MIN } from "@litcodex/lit-loop/dist/hud-scene.js";
import { PANEL_ROWS, panelRows } from "@litcodex/lit-loop/dist/run-panel.js";

export interface WindowSize {
	readonly columns: number;
	readonly rows: number;
}

export function hudColourLine(env: NodeJS.ProcessEnv, window?: WindowSize): string {
	const base = `HUD_COLOUR: ${colorChoice(env).reason}`;
	if (window === undefined) return base;
	const small = [
		window.columns < CARD_MIN ? `hud draws plain lines (the card needs ${CARD_MIN} columns)` : null,
		panelRows(window, true) === PANEL_ROWS ? "the run panel draws four rows (the card needs 60x24)" : null,
	].filter((part) => part !== null);
	return small.length === 0 ? base : `${base}; this window is ${window.columns}x${window.rows}: ${small.join(", ")}`;
}
