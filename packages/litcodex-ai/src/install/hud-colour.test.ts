// The HUD_COLOUR line: the colour decision, and the window size when the window is too small for a card.
import { describe, expect, it } from "vitest";
import { hudColourLine } from "./hud-colour.js";

const ENV = { TERM: "xterm-256color", COLORTERM: "truecolor" };

describe("hudColourLine", () => {
	it("is one line that starts with HUD_COLOUR and names the depth", () => {
		const line = hudColourLine(ENV);
		expect(line).toMatch(/^HUD_COLOUR: card in 24-bit colour \(COLORTERM=truecolor announces it\)$/u);
	});

	it("adds nothing about size for a window big enough for both cards, or one it cannot measure", () => {
		expect(hudColourLine(ENV, { columns: 120, rows: 40 })).toBe(hudColourLine(ENV));
		expect(hudColourLine(ENV, { columns: 60, rows: 24 })).toBe(hudColourLine(ENV));
	});

	it("says why the card is missing in a small window, in the same line", () => {
		const narrow = hudColourLine(ENV, { columns: 36, rows: 12 });
		expect(narrow).toContain("this window is 36x12");
		expect(narrow).toContain("hud draws plain lines (the card needs 40 columns)");
		expect(narrow).toContain("the run panel draws four rows (the card needs 60x24)");
		expect(narrow).not.toContain("\n");
		const middle = hudColourLine(ENV, { columns: 50, rows: 30 });
		expect(middle).not.toContain("hud draws plain lines");
		expect(middle).toContain("the run panel draws four rows (the card needs 60x24)");
	});

	it.each([
		[{ TERM: "xterm-256color" }, /^HUD_COLOUR: card in 256 colours \(TERM=xterm-256color announces/u],
		[
			{ TERM: "xterm-256color", TERM_PROGRAM: "Apple_Terminal" },
			/^HUD_COLOUR: plain form \(Terminal\.app.*LITCODEX_HUD_COLORS=256/u,
		],
		[
			{ TERM: "xterm" },
			/^HUD_COLOUR: nothing announced \(TERM=xterm announces neither.*hud and run draw plain lines and the status line keeps its 24-bit colour/u,
		],
		[{}, /^HUD_COLOUR: nothing announced \(TERM=unset announces neither/u],
	])("words the reason for %j", (env, line) => {
		expect(hudColourLine(env)).toMatch(line);
	});

	it("keeps the colour reason when there is no colour at all", () => {
		expect(hudColourLine({ NO_COLOR: "1" }, { columns: 30, rows: 10 })).toMatch(
			/^HUD_COLOUR: no colour \(NO_COLOR is set/u,
		);
	});
});
