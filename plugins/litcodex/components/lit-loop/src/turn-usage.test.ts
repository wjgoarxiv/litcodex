import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	clipLastPrompt,
	estimateRunOutMs,
	formatContextWindow,
	formatRunOut,
	formatTokens,
	formatTurnUsage,
	handoffBadge,
	sumTurnUsage,
	turnUsageFromRollout,
} from "./turn-usage.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("H01: window size, run-out estimate and last prompt", () => {
	it("formats real context window sizes as 1m or <n>k", () => {
		expect(formatContextWindow(1_000_000)).toBe("1m");
		expect(formatContextWindow(200_000)).toBe("200k");
		expect(formatContextWindow(128_000)).toBe("128k");
		expect(formatContextWindow(null)).toBeNull();
		expect(formatContextWindow(0)).toBeNull();
	});

	it("warns with a rough hour or day figure when a quota window will run out before reset", () => {
		const now = 1_700_000_000_000;
		const hour = 3_600_000;
		// 5h window: 80% used after 1 hour (4 hours left until reset) -> runs out in ~15m (<1h)
		const fast = estimateRunOutMs(80, 300, now + 4 * hour, now);
		expect(fast).not.toBeNull();
		expect(formatRunOut(fast)).toBe("~1h");

		// 5h window: 50% used after 2 hours (3 hours left until reset) -> runs out in 2h
		const medium = estimateRunOutMs(50, 300, now + 3 * hour, now);
		expect(medium).toBeCloseTo(2 * hour, -3);
		expect(formatRunOut(medium)).toBe("~2h");

		// 1w window: 60% used after 2 days (5 days left) -> runs out in ~1.33d -> ~1d
		const day = 24 * hour;
		const weekly = estimateRunOutMs(60, 7 * 1440, now + 5 * day, now);
		expect(weekly).not.toBeNull();
		expect(formatRunOut(weekly)).toBe("~1d");
	});

	it("returns null (no run-out warning) when pace lasts to reset or fields are missing", () => {
		const now = 1_700_000_000_000;
		const hour = 3_600_000;
		// 10% used after 4 hours of a 5h window -> lasts well past reset
		expect(estimateRunOutMs(10, 300, now + hour, now)).toBeNull();
		expect(estimateRunOutMs(null, 300, now + hour, now)).toBeNull();
		expect(estimateRunOutMs(50, null, now + hour, now)).toBeNull();
		expect(estimateRunOutMs(50, 300, null, now)).toBeNull();
		expect(formatRunOut(null)).toBeNull();
	});

	it("clips a 300-character last prompt and blanks control characters", () => {
		const raw = `\x1b[31mfix\x07\n\tthe parser ${"x".repeat(300)}`;
		const clipped = clipLastPrompt(raw, 48);
		expect(clipped).not.toBeNull();
		expect(clipped?.length).toBeLessThanOrEqual(48);
		expect(clipped).not.toMatch(/[\x00-\x1f\x7f]/u);
		expect(clipped).toContain("fix");
		expect(clipped?.endsWith("…")).toBe(true);
	});
});

describe("H03: turn weight and cache rate", () => {
	it("computes turn +1.7k · cache 91% from two provider requests", () => {
		const usage = sumTurnUsage([
			{ input_tokens: 1000, cache_creation_input_tokens: 200, cache_read_input_tokens: 8000 },
			{ input_tokens: 500, cache_creation_input_tokens: 0, cache_read_input_tokens: 9000 },
		]);
		expect(usage).not.toBeNull();
		expect(usage?.added).toBe(1700);
		expect(usage?.cachePercent).toBe(91);
		expect(formatTurnUsage(usage)).toBe("turn +1.7k · cache 91%");
	});

	it("hides the segment when there are no usage events", () => {
		expect(sumTurnUsage([])).toBeNull();
		expect(formatTurnUsage(null)).toBeNull();
	});

	it("shows turn weight only and never a cache figure when cache fields are absent", () => {
		const usage = sumTurnUsage([{ input_tokens: 1500 }]);
		expect(usage).not.toBeNull();
		expect(usage?.cachePercent).toBeNull();
		expect(formatTurnUsage(usage)).toBe("turn +1.5k");
		expect(formatTurnUsage(usage)).not.toContain("cache");
	});

	it("treats negative or non-numeric counts as 0 without crashing", () => {
		const usage = sumTurnUsage([
			{ input_tokens: -50, cache_read_input_tokens: "bad" as unknown as number },
			{ input_tokens: 950, cached_input_tokens: -10 },
		]);
		expect(usage).not.toBeNull();
		expect(formatTokens(950)).toBe("950");
		expect(formatTokens(1_230_000)).toBe("1.2M");
		expect(usage?.added).toBe(950);
	});

	it("reads current-turn Codex rollout token_count events and resets on a new turn", () => {
		const rollout = [
			JSON.stringify({ type: "event_msg", payload: { type: "user_message", message: "first" } }),
			JSON.stringify({
				type: "event_msg",
				payload: {
					type: "token_count",
					info: { last_token_usage: { input_tokens: 10000, cached_input_tokens: 5000 } },
				},
			}),
			JSON.stringify({ type: "event_msg", payload: { type: "user_message", message: "second" } }),
			JSON.stringify({
				type: "event_msg",
				payload: {
					type: "token_count",
					info: { last_token_usage: { input_tokens: 10000, cached_input_tokens: 9000 } },
				},
			}),
		].join("\n");
		const usage = turnUsageFromRollout(rollout);
		expect(usage).not.toBeNull();
		expect(usage?.added).toBe(1000);
		expect(usage?.cachePercent).toBe(90);
		expect(formatTurnUsage(usage)).toBe("turn +1k · cache 90%");
	});
});

describe("X31: auto-handoff status badge", () => {
	it("shows handoff@60% when enabled, handoff ⚠ when invalid, and null when off", () => {
		const root = mkdtempSync(join(tmpdir(), "litcodex-handoff-badge-"));
		roots.push(root);
		const dir = join(root, ".litcodex", "auto-handoff");
		mkdirSync(dir, { recursive: true });
		const file = join(dir, "settings.json");

		writeFileSync(file, JSON.stringify({ enabled: true, percent: 60 }), "utf8");
		expect(handoffBadge(root, {})).toBe("handoff@60%");

		writeFileSync(file, JSON.stringify({ enabled: true, percent: 150 }), "utf8");
		expect(handoffBadge(root, {})).toBe("handoff ⚠");

		writeFileSync(file, JSON.stringify({ enabled: false, percent: 60 }), "utf8");
		expect(handoffBadge(root, {})).toBeNull();
	});
});
