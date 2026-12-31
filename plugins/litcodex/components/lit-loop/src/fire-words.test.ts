// src/fire-words.test.ts — the words for "it works" fit where the plain ones stood.
import { describe, expect, it } from "vitest";
import { cardWord, footerWord } from "./fire-words.js";

const many = Array.from({ length: 60 }, (_, n) => n);

describe("the fire words", () => {
	it("on the card are no longer than `thinking`, one for each turn and pane", () => {
		const turns = many.map((n) => cardWord(1_700_000_000_000 + n * 1000, "7"));
		for (const word of turns) expect(word).toMatch(/^[A-Z]{1,8}$/u);
		expect(new Set(turns).size).toBeGreaterThan(5);
		expect(cardWord(1_700_000_000_000, "7")).toBe(cardWord(1_700_000_000_999, "7"));
		expect(cardWord(1_700_000_000_000, "7")).not.toBe(cardWord(1_700_000_000_000, "8"));
	});

	it("in the footer are as long as `working`, so nothing beside them moves, and change every ten seconds", () => {
		const words = many.map((n) => footerWord(n * 10_000));
		for (const word of words) expect(word).toMatch(/^[a-z]{7}$/u);
		expect(new Set(words).size).toBeGreaterThan(3);
		expect(footerWord(9_999)).toBe(footerWord(0));
		expect(footerWord(10_000)).not.toBe(footerWord(0));
	});
});
