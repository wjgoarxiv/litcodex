// The ctx figure follows the automatic handoff: amber from ten points under its percent, red from the percent.
// With the handoff off the card keeps its own 70 / 90 steps, and a short rule drops the handoff mark before ctx.
import { describe, expect, it } from "vitest";
import type { CardStatus } from "./card-status.js";
import type { HudView } from "./hud.js";
import { composeCard } from "./hud-card.js";
import type { Cell } from "./hud-paint.js";
import { statuslineText } from "./statusline.js";
import { handoffPercent } from "./turn-usage.js";

const YELLOW = 0xe3b341;
const RED = 0xff6b6b;
const NOW = 1_700_000_000_000;

function status(ctx: number, handoffBadge: string | null): CardStatus {
	return {
		version: 1,
		thread: "sess-1234",
		state: "ignited",
		mode: "lit-loop",
		look: null,
		ignitedAt: NOW - 60_000,
		map: {
			family: "main",
			cells: [
				{ key: "work", icon: "", word: "work", state: "current", progress: null, label: null },
				{ key: "review", icon: "", word: "review", state: "pending", progress: null, label: null },
			],
			next: null,
		},
		step: null,
		lastStepAt: NOW - 5_000,
		lastTool: "Edit",
		turnStartedAt: NOW - 30_000,
		turnEndedAt: null,
		working: true,
		usage: { ctx, fiveHour: 20, week: 10 },
		stack: null,
		threads: null,
		reviewLanes: null,
		branch: "main",
		workspace: "demo",
		cardOpenedAt: null,
		now: NOW,
		handoffBadge,
	};
}

function bottom(card: CardStatus, width = 110): Cell[] {
	const view: HudView = {
		session: { id: "sess-1234", folder: "/tmp/demo", lastSeen: NOW - 1000 },
		wanted: null,
		status: card,
		unreadable: [],
	};
	const rows = composeCard(view, { width, rows: 12, caps: false, now: NOW, motion: "off" }).paint(0);
	return rows.at(-1) ?? [];
}

/** The colour of the percent words and of each whole lit gauge cell after them (the cell filling up is a blend). */
function ctxInks(card: CardStatus): { percent: number | undefined; gauge: (number | undefined)[] } {
	const row = bottom(card);
	const text = row.map((cell) => cell.text).join("");
	const at = text.indexOf(`${card.usage?.ctx}%`);
	const whole = Math.floor((card.usage?.ctx ?? 0) / 20);
	const gauge = row.slice(at + 4, at + 4 + whole).map((cell) => cell.fg);
	return { percent: row[at]?.fg, gauge };
}

describe("ctx colour follows the automatic handoff", () => {
	it("ON at 40: 35 % is amber and 45 % is red, words and gauge alike", () => {
		const warn = ctxInks(status(35, "handoff@40%"));
		expect(warn.percent).toBe(YELLOW);
		expect(warn.gauge.length).toBeGreaterThan(0);
		expect(new Set(warn.gauge)).toEqual(new Set([YELLOW]));
		const bad = ctxInks(status(45, "handoff@40%"));
		expect(bad.percent).toBe(RED);
		expect(new Set(bad.gauge)).toEqual(new Set([RED]));
		expect(ctxInks(status(25, "handoff@40%")).percent).toBe(ctxInks(status(25, null)).percent);
	});

	it("OFF or invalid: 35 % and 45 % keep the calm ink, 70 % and 90 % keep amber and red", () => {
		for (const badge of [null, "handoff ⚠"]) {
			const calm = ctxInks(status(35, badge)).percent;
			expect(calm).not.toBe(YELLOW);
			expect(calm).not.toBe(RED);
			expect(ctxInks(status(45, badge)).percent).toBe(calm);
			expect(ctxInks(status(75, badge)).percent).toBe(YELLOW);
			expect(ctxInks(status(95, badge)).percent).toBe(RED);
		}
	});

	it("a narrow card and a narrow status line keep ctx and drop the handoff mark first", () => {
		for (const width of [30, 40, 60]) {
			const text = bottom(status(45, "handoff@40%"), width)
				.map((cell) => cell.text)
				.join("");
			expect(text).toContain("ctx");
		}
		const wide = statuslineText(status(45, "handoff@40%"), { width: 200, color: false });
		const width = wide.indexOf("ctx 45%") + "ctx 45%".length + 4;
		const line = statuslineText(status(45, "handoff@40%"), { width, color: false });
		expect(line).toContain("ctx 45%");
		expect(line).not.toContain("handoff@40%");
	});

	it("reads the percent only from a valid handoff@N% mark", () => {
		expect(handoffPercent("handoff@40%")).toBe(40);
		for (const badge of [null, undefined, "", "handoff ⚠", "handoff@0%", "handoff@100%", "handoff@4.5%"])
			expect(handoffPercent(badge)).toBeNull();
	});
});
