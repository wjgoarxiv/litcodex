// The one rule of pill ends: auto, with the environment's `square` as the only way out, and what an older install saved.
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { chosenGlyphs, glyphsPath, glyphsWord, removeGlyphs } from "./glyph-choice.js";
import { roundGlyphs } from "./hud-glyphs.js";
import { renderScreenCard } from "./screen-card.js";
import { screenLook } from "./screen-status.js";
import { readFooter, roundFooter, type UiNode } from "./sunset-footer.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function home(): string {
	const made = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-glyph-choice-")));
	roots.push(made);
	return made;
}

/** What an older install left in the Codex home. */
function saved(codexHome: string, glyphs: string): void {
	mkdirSync(join(codexHome, "litcodex"), { recursive: true });
	writeFileSync(join(codexHome, "litcodex", "glyphs.json"), `{"version":1,"glyphs":"${glyphs}","from":"user"}\n`);
}

const none = (): boolean => false;
const some = (): boolean => true;
const CAP = /[\ue0b4\ue0b6]/u;

function text(node: UiNode): string {
	return typeof node === "string" ? node : node.children.map(text).join("");
}

describe("a choice an older install saved", () => {
	it.each(["square", "round", "auto"])("reads %s as auto", (word) => {
		const CODEX_HOME = home();
		saved(CODEX_HOME, word);
		expect(chosenGlyphs({ CODEX_HOME })).toBe("auto");
		// auto with a font draws round, auto without one draws no caps, whatever the file says
		expect(roundGlyphs({ CODEX_HOME }, some)).toBe(true);
		expect(roundGlyphs({ CODEX_HOME }, none)).toBe(false);
	});

	it("is looked for at the Codex home, on Windows under USERPROFILE, and nowhere without either", () => {
		const HOME = home();
		expect(glyphsPath({ HOME })).toBe(join(HOME, ".codex", "litcodex", "glyphs.json"));
		expect(glyphsPath({ USERPROFILE: HOME })).toBe(join(HOME, ".codex", "litcodex", "glyphs.json"));
		expect(glyphsPath({})).toBeNull();
		expect(() => removeGlyphs({})).not.toThrow();
	});

	it("goes away with removeGlyphs, but a link or a folder in its place stays", () => {
		const env = { CODEX_HOME: home() };
		saved(env.CODEX_HOME, "round");
		removeGlyphs(env);
		expect(existsSync(join(env.CODEX_HOME, "litcodex", "glyphs.json"))).toBe(false);
		removeGlyphs(env);

		const elsewhere = home();
		writeFileSync(join(elsewhere, "target.json"), "{}");
		const linked = home();
		mkdirSync(join(linked, "litcodex"));
		symlinkSync(join(elsewhere, "target.json"), join(linked, "litcodex", "glyphs.json"));
		const odd = home();
		mkdirSync(join(odd, "litcodex", "glyphs.json"), { recursive: true });
		for (const CODEX_HOME of [linked, odd]) removeGlyphs({ CODEX_HOME });
		expect(existsSync(join(elsewhere, "target.json"))).toBe(true);
		expect(existsSync(join(odd, "litcodex", "glyphs.json"))).toBe(true);
	});
});

describe("the environment's word", () => {
	it.each([
		["auto", "auto"],
		["square", "square"],
		[" SQUARE ", "square"],
		["round", null],
		["nerd", null],
		["basic", null],
		["yes", null],
		["", null],
	])("reads %j", (word, expected) => {
		expect(glyphsWord(word)).toBe(expected);
	});

	it("keeps only square as an escape: every other word is auto", () => {
		expect(chosenGlyphs({ LITCODEX_HUD_GLYPHS: "square" })).toBe("square");
		for (const word of ["round", "nerd", "basic", "auto", "yes"])
			expect(chosenGlyphs({ LITCODEX_HUD_GLYPHS: word }), word).toBe("auto");
	});

	it("stops the caps wherever it is set, and never forces them on", () => {
		expect(roundGlyphs({ LITCODEX_HUD_GLYPHS: "square", WT_SESSION: "1" }, some)).toBe(false);
		expect(roundGlyphs({ LITCODEX_HUD_GLYPHS: "round", SSH_CONNECTION: "a" }, none)).toBe(false);
		expect(roundGlyphs({ LITCODEX_HUD_GLYPHS: "nerd" }, none)).toBe(false);
	});

	it("holds over SSH: only the terminal's own word counts there", () => {
		const env = { SSH_CONNECTION: "a" };
		expect(roundGlyphs(env, some)).toBe(false);
		expect(roundGlyphs({ ...env, WT_SESSION: "1" }, none)).toBe(true);
	});
});

describe("the footer", () => {
	const caps = (env: NodeJS.ProcessEnv): boolean => CAP.test(text(readFooter({}, env, 1_000)));

	it("draws no caps without a font or a terminal that draws them, and never without colours for its fill", () => {
		const base = { SSH_CONNECTION: "a" };
		expect(roundFooter({ ...base, TERM: "xterm-256color" })).toBe(false);
		expect(caps({ ...base, TERM: "xterm-256color" })).toBe(false);
		expect(roundFooter({ ...base, TERM: "xterm-kitty" })).toBe(true);
		expect(roundFooter({ ...base, TERM: "xterm" })).toBe(false);
	});

	it("is round where the terminal draws the caps, and the escape turns it off", () => {
		const env = { TERM: "xterm-256color", TERM_PROGRAM: "ghostty" };
		expect(roundFooter(env)).toBe(true);
		expect(roundFooter({ ...env, LITCODEX_HUD_GLYPHS: "square" })).toBe(false);
	});

	it("reads a saved square as auto", () => {
		const CODEX_HOME = home();
		saved(CODEX_HOME, "square");
		expect(roundFooter({ CODEX_HOME, TERM: "xterm-kitty" })).toBe(true);
	});
});

describe("the chat card", () => {
	const card = (env: NodeJS.ProcessEnv): string =>
		renderScreenCard(
			{
				mode: "lit-loop",
				note: null,
				look: null,
				map: {
					family: "main",
					cells: [
						{ key: "plan", icon: "", word: "plan", state: "done", label: null, progress: null },
						{
							key: "work",
							icon: "",
							word: "work",
							state: "current",
							label: null,
							progress: { done: 3, total: 7 },
						},
					],
					next: null,
				},
				checklist: [],
			},
			{ ...screenLook(env) },
		);

	it("draws no caps and no brackets without a font, round in a terminal that draws caps, plain on the escape", () => {
		const CODEX_HOME = home();
		// over SSH the fonts here say nothing, so this is the "no font here" case on any machine
		const env = { CODEX_HOME, LITCODEX_SCREEN_STATUS: "1", SSH_CONNECTION: "a" };
		const plain = card(env);
		expect(plain).not.toMatch(CAP);
		expect(plain.replace(/\x1b\[[0-9;]*m/gu, "")).not.toMatch(/[[\]]/u);
		const round = card({ ...env, WT_SESSION: "1" });
		expect(round.match(/[\ue0b4\ue0b6]/gu)).toHaveLength(4);
		expect(card({ ...env, WT_SESSION: "1", LITCODEX_HUD_GLYPHS: "square" })).toBe(plain);
		expect(card({ ...env, WT_SESSION: "1", LITCODEX_SCREEN_STATUS: "0" })).not.toMatch(CAP);
		expect(card({ ...env, WT_SESSION: "1", NO_COLOR: "1" })).not.toMatch(CAP);
	});

	it("reads a saved square as auto, so a terminal that draws caps keeps them", () => {
		const CODEX_HOME = home();
		saved(CODEX_HOME, "square");
		const env = { CODEX_HOME, LITCODEX_SCREEN_STATUS: "1", WT_SESSION: "1" };
		expect(card(env).match(/[\ue0b4\ue0b6]/gu)).toHaveLength(4);
	});

	it("keeps every cell in its column", () => {
		const CODEX_HOME = home();
		const env = { CODEX_HOME, LITCODEX_SCREEN_STATUS: "1", SSH_CONNECTION: "a" };
		const plain = (value: string): string =>
			value.replace(/\x1b\[[0-9;]*m/gu, "").replace(/[\ue0b4\ue0b6\xa0]/gu, " ");
		const before = plain(card(env));
		expect(plain(card({ ...env, WT_SESSION: "1" }))).toBe(before);
	});
});
