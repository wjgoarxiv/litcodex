// src/change-toasts.ts — one short line when the card's work changes.
//
// Compares the last status with the new one. The first status seen raises nothing. Several changes
// in one read become one line ending in `+N more`. A later read inside the gap raises nothing.

import type { CardStatus } from "./card-status.js";

/** How long after a toast the next one waits. */
export const TOAST_GAP_MS = 3_000;

function stageWord(status: CardStatus): string | null {
	return status.map?.cells.find((cell) => cell.state === "current")?.word ?? null;
}

/** The change lines between two card statuses. Empty on the first status and when nothing changed. */
export function diffCardToasts(previous: CardStatus | null, next: CardStatus): string[] {
	if (previous === null) return [];
	const lines: string[] = [];
	if (next.mode !== null && next.mode !== previous.mode) lines.push(`${next.mode} started`);
	const before = stageWord(previous);
	const after = stageWord(next);
	if (before !== null && after !== null && before !== after) lines.push(`stage: ${before} → ${after}`);
	const beforeLanes = previous.threads?.lanes.length ?? 0;
	const afterLanes = next.threads?.lanes.length ?? 0;
	if (afterLanes > beforeLanes) lines.push("lane started");
	if (afterLanes < beforeLanes) lines.push("lane finished");
	if (next.state === "complete" && previous.state !== "complete") lines.push(`${next.mode ?? "lit"} complete`);
	return lines;
}

export interface ToastTracker {
	update(status: CardStatus, now: number): string | null;
}

/** At most one toast per gap. Extra changes in the same read are `+N more`. */
export function createToastTracker(): ToastTracker {
	let previous: CardStatus | null = null;
	let lastAt = Number.NEGATIVE_INFINITY;
	return {
		update(status, now): string | null {
			const lines = diffCardToasts(previous, status);
			previous = status;
			if (lines.length === 0 || now - lastAt < TOAST_GAP_MS) return null;
			lastAt = now;
			const [first, ...rest] = lines;
			return rest.length === 0 ? (first ?? null) : `${first} +${rest.length} more`;
		},
	};
}
