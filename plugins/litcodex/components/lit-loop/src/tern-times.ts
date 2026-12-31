// src/tern-times.ts — how long the user's own work took on this computer, for the `usually 4–8 min` of the LIT card in
// Tern: the newest seconds of each workflow, and of a plan's row, in `<CODEX_HOME>/litcodex/lit-loop/tern-times.json`.
// Names and seconds only.

import { join } from "node:path";
import { changeHomeRecord, homeDirsOrMissing, readSmallJson } from "./live-step.js";

const DIR = "litcodex/lit-loop";
const FILE = "tern-times.json";
const MAX_BYTES = 16 * 1024;
const NEWEST = 20;
/** Fewer say nothing about the next one. */
const ENOUGH = 5;
/** Seconds; an answer that quick is not worth a guess, and one that long was a chat left alone at a question. */
const [SHORT, LONG] = [10, 6 * 60 * 60];
const KIND = /^[a-z][a-z-]{0,40}$/u;

type Kinds = Record<string, number[]>;

function kindsOf(record: unknown): Kinds {
	const kinds = (record as { kinds?: unknown } | null)?.kinds;
	if (typeof kinds !== "object" || kinds === null) return {};
	return Object.fromEntries(
		Object.entries(kinds).filter(
			([kind, all]) => KIND.test(kind) && Array.isArray(all) && all.every((one) => Number.isFinite(one)),
		),
	);
}

export function noteTime(home: string, kind: string, seconds: number): void {
	if (!KIND.test(kind) || !(seconds >= SHORT && seconds <= LONG)) return;
	changeHomeRecord(home, DIR, FILE, MAX_BYTES, (record) => {
		const kinds = kindsOf(record);
		return { version: 1, kinds: { ...kinds, [kind]: [...(kinds[kind] ?? []), Math.round(seconds)].slice(-NEWEST) } };
	});
}

/** From when to when the middle half of the known times lies, in seconds; null while too few are known. */
export function usualTime(home: string, kind: string): readonly [number, number] | null {
	const record = homeDirsOrMissing(home, DIR) ? readSmallJson(join(home, DIR, FILE), MAX_BYTES) : null;
	const all = [...(kindsOf(record)[kind] ?? [])].sort((a, b) => a - b);
	const [low, high] = [all[Math.floor((all.length - 1) / 4)], all[Math.ceil(((all.length - 1) * 3) / 4)]];
	return all.length < ENOUGH || low === undefined || high === undefined ? null : [low, high];
}
