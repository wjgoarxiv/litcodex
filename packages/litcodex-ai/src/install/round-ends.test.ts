// The ROUND_ENDS line: what it says for each surface, terminal and font. Round ends need no answer from the user.
import { describe, expect, it } from "vitest";
import { type RoundFacts, roundEnds } from "./round-ends.js";

const facts = (over: Partial<RoundFacts> = {}): RoundFacts => ({
	env: { TERM: "xterm-256color" },
	platform: "darwin",
	tty: true,
	footer: "on",
	card: false,
	iconFont: false,
	...over,
});
const line = (over: Partial<RoundFacts> = {}): string => roundEnds(facts(over));

describe("roundEnds", () => {
	it("is ready where an icon font is here and the footer is on, in a terminal with colours for the pills", () => {
		expect(line({ iconFont: true })).toMatch(/^ready \(icon font here;/u);
		expect(line({ iconFont: true, footer: "off", card: true })).toMatch(/^ready/u);
		expect(line({ iconFont: true, tty: false })).toMatch(/^ready in a dark full-colour terminal/u);
	});

	it("tells the one escape for boxes, which only the footer's own environment sees", () => {
		expect(line({ iconFont: true })).toContain("LITCODEX_HUD_GLYPHS=square");
	});

	it("is ready in a terminal that draws the ends when the footer draws them", () => {
		expect(line({ env: { TERM: "xterm-kitty" } })).toBe("ready");
		expect(line({ env: { TERM: "xterm-256color", TERM_PROGRAM: "vscode" }, iconFont: true })).toBe("ready");
		expect(line({ env: { TERM: "xterm-kitty" }, tty: false })).toBe("ready in a dark full-colour terminal");
	});

	it("says the same whatever word this shell has, since the footer never sees it", () => {
		const cases: readonly Partial<RoundFacts>[] = [
			{},
			{ iconFont: true },
			{ env: { TERM: "xterm-256color", WT_SESSION: "1" } },
			{ env: { TERM: "xterm-kitty" } },
			{ footer: "off", card: true },
		];
		for (const over of cases)
			for (const tty of [true, false])
				for (const word of ["auto", "round", "nerd", "square", "basic"]) {
					const env = { TERM: "xterm-256color", ...over.env };
					expect(line({ ...over, tty, env: { ...env, LITCODEX_HUD_GLYPHS: word } }), word).toBe(
						line({ ...over, tty, env }),
					);
				}
	});

	it.each([
		["no surface enabled", { footer: "off" }],
		["no surface enabled", { footer: "other" }],
		["SSH", { env: { TERM: "xterm-256color", SSH_CONNECTION: "a" } }],
		["SSH", { iconFont: true, env: { TERM: "xterm-256color", SSH_CONNECTION: "a" } }],
		["Windows console", { platform: "win32" }],
		["no icon font", {}],
		["the footer cannot see this terminal", { env: { TERM: "xterm-256color", TERM_PROGRAM: "vscode" } }],
		["font not installed \\(the download answered HTTP 404\\)", { fontWhy: "the download answered HTTP 404" }],
	] as const)("is square with a reason and one fix: %s", (reason, over) => {
		expect(line(over as Partial<RoundFacts>)).toMatch(new RegExp(`^square \\(${reason}[^;]*; [^;]+\\)$`, "u"));
	});

	it("never offers a choice: no flag is named as the way to round ends", () => {
		for (const over of [{}, { iconFont: true }, { footer: "off" }, { platform: "win32" }] as Partial<RoundFacts>[]) {
			expect(line(over)).not.toMatch(/--round|--glyphs/u);
		}
		expect(line({ fontWhy: "the download answered HTTP 404" })).toContain("run your install line again");
	});

	it("counts NO_COLOR, TERM=dumb and few colours only at a terminal", () => {
		for (const env of [{ NO_COLOR: "1", TERM: "xterm-256color" }, { TERM: "dumb" }]) {
			expect(line({ env, iconFont: true })).toMatch(/^square \(/u);
			expect(line({ env, iconFont: true, tty: false })).toMatch(/^ready/u);
		}
		expect(line({ env: { TERM: "xterm" }, iconFont: true })).toBe(
			"square (TERM=xterm has too few colours; use a terminal with 256 colours)",
		);
		expect(line({ env: { TERM: "xterm" }, iconFont: true, tty: false })).toMatch(/^ready/u);
	});

	it("stays one line and never says the font is found by itself", () => {
		for (const over of [{}, { iconFont: true }, { footer: "off" }, { platform: "win32" }] as Partial<RoundFacts>[]) {
			expect(line(over)).not.toContain("\n");
			expect(line(over)).not.toMatch(/automatically|by itself/iu);
		}
	});
});
