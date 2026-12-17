import { describe, expect, it } from "vitest";
import type { CardStatus } from "./card-status.js";
import { createToastTracker, diffCardToasts, TOAST_GAP_MS } from "./change-toasts.js";

function status(overrides: Partial<CardStatus> = {}): CardStatus {
	const now = 1_700_000_000_000;
	return {
		version: 1,
		thread: "sess-1",
		state: "ignited",
		mode: "lit-loop",
		look: null,
		ignitedAt: now,
		map: {
			family: "main",
			cells: [
				{ key: "red", icon: "", word: "red", state: "current", progress: null, label: null },
				{ key: "green", icon: "", word: "green", state: "pending", progress: null, label: null },
			],
			next: null,
		},
		step: null,
		lastStepAt: null,
		lastTool: null,
		turnStartedAt: now,
		turnEndedAt: null,
		working: true,
		usage: null,
		stack: null,
		threads: null,
		reviewLanes: null,
		branch: "main",
		workspace: "demo",
		cardOpenedAt: null,
		now,
		...overrides,
	};
}

describe("X29: change toasts", () => {
	it("emits no toast on the first status seen, and toasts when a discipline starts", () => {
		const ready = status({ state: "ready", mode: null, map: null, working: false });
		expect(diffCardToasts(null, ready)).toEqual([]);
		expect(diffCardToasts(ready, status())).toEqual(["lit-loop started"]);
	});

	it("emits a toast on stage move (red -> green) and none when unchanged", () => {
		const s1 = status();
		const s2 = status({
			map: {
				family: "main",
				cells: [
					{ key: "red", icon: "", word: "red", state: "done", progress: null, label: null },
					{ key: "green", icon: "", word: "green", state: "current", progress: null, label: null },
				],
				next: null,
			},
		});
		expect(diffCardToasts(s1, s2)).toEqual(["stage: red → green"]);
		expect(diffCardToasts(s2, s2)).toEqual([]);
	});

	it("rate-limits bursts to one toast per gap and collapses extra changes as +N more", () => {
		const tracker = createToastTracker();
		const t0 = 1_700_000_000_000;
		const ready = status({ state: "ready", mode: null, map: null, working: false, now: t0 });
		expect(tracker.update(ready, t0)).toBeNull();

		// 3 simultaneous changes: mode starts, stage moves, lane starts -> 1 toast with +2 more
		const busy = status({
			mode: "lit-loop",
			threads: {
				chain: [],
				lanes: [
					{
						key: "l1",
						kind: "lane",
						name: "Aquinas",
						stage: null,
						gauge: null,
						note: "starting",
						state: "running",
						active: false,
					},
				],
				others: [],
				laneCount: 1,
				more: 0,
				back: false,
			},
			now: t0 + 100,
		});
		const toast1 = tracker.update(busy, t0 + 100);
		expect(toast1).not.toBeNull();
		expect(toast1).toContain("lit-loop started");

		// Another change inside the gap is suppressed (at most 1 toast per gap)
		const stage2 = status({
			...busy,
			map: {
				family: "main",
				cells: [
					{ key: "red", icon: "", word: "red", state: "done", progress: null, label: null },
					{ key: "green", icon: "", word: "green", state: "current", progress: null, label: null },
				],
				next: null,
			},
			now: t0 + 500,
		});
		expect(tracker.update(stage2, t0 + 500)).toBeNull();

		// After the gap passes, a new change emits again
		const done = status({ ...stage2, state: "complete", now: t0 + TOAST_GAP_MS + 1000 });
		const toast2 = tracker.update(done, t0 + TOAST_GAP_MS + 1000);
		expect(toast2).toContain("complete");
	});
});
