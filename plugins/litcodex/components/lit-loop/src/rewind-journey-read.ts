// src/rewind-journey-read.ts — what the lit adhd journey map reads out of a plan or a HANDOFF note. Pure: text in,
// records out. A plan's `Status: dropped` line, its `Summary-ko:` line, its north-star table and the measuring rows'
// notes; a HANDOFF note's title, its lane table with a Report column, its Next items and a `north-star:` pointer.
// Nothing here reaches the disk, and nothing is translated: a line stays as the record wrote it.

import { clean } from "./control-chars.js";

const flat = (text: string): string => clean(text).replace(/\s+/gu, " ").trim();

/** Lines outside code fences, each with its zero-based line number in the full text. */
function outsideFences(text: string): { readonly line: string; readonly index: number }[] {
	const out: { line: string; index: number }[] = [];
	let fence: string | null = null;
	for (const [index, line] of text.split(/\r?\n/u).entries()) {
		const marker = /^ {0,3}(`{3,}|~{3,})/u.exec(line)?.[1];
		if (marker !== undefined && fence === null) fence = marker.slice(0, 1);
		else if (marker !== undefined && fence === marker.slice(0, 1)) fence = null;
		else if (fence === null) out.push({ line, index });
	}
	return out;
}

/** `dropped` (or `abandoned`, `superseded`, `cancelled`) when a plan's first 40 lines hold such a `Status:` line. */
export function droppedStatusOf(text: string): string | null {
	for (const { line, index } of outsideFences(text)) {
		if (index >= 40) break;
		const match =
			/^\s*(?:[-*>]\s+)?(?:\*\*)?Status:?(?:\*\*)?:?\s*(?:\*\*)?(dropped|abandoned|superseded|cancell?ed)\b/iu.exec(
				line,
			);
		if (match?.[1] !== undefined) return match[1].toLowerCase().replace("canceled", "cancelled");
	}
	return null;
}

/** A plan's `Summary-ko: …` line within its first 40 lines, or null. */
export function summaryKoOf(text: string): string | null {
	for (const { line, index } of outsideFences(text)) {
		if (index >= 40) break;
		const match = /^\s*(?:[-*]\s+)?(?:\*\*)?Summary-ko:(?:\*\*)?\s*(.+?)\s*$/u.exec(line);
		if (match?.[1] !== undefined) return flat(match[1]);
	}
	return null;
}

const cellsOf = (line: string): string[] =>
	line
		.trim()
		.replace(/^\|/u, "")
		.replace(/\|$/u, "")
		.split("|")
		.map((cell) => cell.trim());
const isRule = (cells: readonly string[]): boolean => cells.every((cell) => /^:?-{2,}:?$/u.test(cell));
const unquote = (cell: string): string => /`([^`]+)`/u.exec(cell)?.[1] ?? cell;

// The words around a NOT MET / BLOCKED / PASS marker: one plain word before it, the clause after it.
const MARKER = /NOT MET|BLOCKED|PASS/u;
function excerpt(line: string): string {
	const at = line.search(MARKER);
	const before = /([A-Za-z]+)\s+$/u.exec(line.slice(0, at))?.[1];
	const rest = line.slice(at);
	const end = rest.search(/\s\(|\.\s|\.$|;/u);
	return flat(`${before === undefined ? "" : `${before} `}${end > 0 ? rest.slice(0, end) : rest}`);
}

export interface NorthMeasure {
	readonly name: string;
	readonly bar: string;
	/** The plan row that measures it (`row N`), or null when none is named. */
	readonly row: string | null;
	/** True when that row is ticked, false when it is open, null when no row is named or found. */
	readonly met: boolean | null;
}

export interface NorthStar {
	readonly heading: string;
	readonly measures: readonly NorthMeasure[];
	readonly notes: readonly { readonly row: string; readonly date: string | null; readonly text: string }[];
}

/**
 * A plan's north-star section (a heading naming "north star" or "북극성") read from its first table: each measure,
 * its bar, the plan row that measures it (`row N`) and whether that row is ticked, plus the last
 * NOT MET / BLOCKED / PASS line under each open measuring row. Null without such a table.
 */
export function parseNorthStar(text: string): NorthStar | null {
	const lines = outsideFences(text);
	const start = lines.findIndex(({ line }) => /^#{1,6}\s+.*(?:north[\s-]?star|북극성)/iu.test(line));
	const heading = lines[start]?.line;
	if (heading === undefined) return null;
	const level = /^(#+)/u.exec(heading)?.[1]?.length ?? 1;
	const table: string[][] = [];
	for (const { line } of lines.slice(start + 1)) {
		const next = /^(#+)\s/u.exec(line);
		if (next?.[1] !== undefined && next[1].length <= level) break;
		if (line.trim().startsWith("|")) table.push(cellsOf(line));
		else if (table.length > 0) break;
	}
	const [head, ...body] = table;
	if (head === undefined || body.length === 0) return null;
	const barCol = head.findIndex((cell, index) => index > 0 && /\bbar\b|기준|target/iu.test(cell));
	const howCol = head.findIndex((cell, index) => index > 0 && /how|measured|측정/iu.test(cell));
	// A plan row `- [x] 2. …`: whether it is ticked and where it sits in the text.
	const rowOf = (ref: string): { checked: boolean; index: number } | null => {
		const found = new RegExp(`^- \\[([ xX])\\] (?:\\*\\*)?${ref}[.)]\\s`, "u");
		for (const { line, index } of lines) {
			const match = found.exec(line);
			if (match?.[1] !== undefined) return { checked: match[1] !== " ", index };
		}
		return null;
	};
	const measures: NorthMeasure[] = body
		.filter((cells) => !isRule(cells) && (cells[0] ?? "") !== "")
		.map((cells) => {
			const how = howCol >= 0 ? (cells[howCol] ?? "") : cells.slice(1).join(" ");
			const ref = /\brows?\s+(\d+[a-z]?)\b/iu.exec(how)?.[1] ?? null;
			const row = ref === null ? null : rowOf(ref);
			return {
				name: flat(cells[0] ?? ""),
				bar: flat(barCol >= 0 ? (cells[barCol] ?? "") : ""),
				row: ref,
				met: row === null ? null : row.checked,
			};
		});
	if (measures.length === 0) return null;
	const all = text.split(/\r?\n/u);
	const notes: { row: string; date: string | null; text: string }[] = [];
	for (const ref of new Set(measures.flatMap((measure) => (measure.row === null ? [] : [measure.row])))) {
		const row = rowOf(ref);
		if (row === null || row.checked) continue;
		let last: string | null = null;
		for (let at = row.index + 1; at < all.length && /^(?:[ \t]+\S|$)/u.test(all[at] ?? ""); at += 1) {
			if (MARKER.test(all[at] ?? "")) last = all[at] ?? null;
		}
		if (last !== null)
			notes.push({ row: ref, date: /\b(\d{4}-\d{2}-\d{2})\b/u.exec(last)?.[1] ?? null, text: excerpt(last) });
	}
	return { heading: flat(heading.replace(/^#+\s+/u, "")), measures, notes };
}

// An item already marked done (✅, ✓, [x], struck through, DONE, SHIPPED) is history, not a step.
const DONE_ITEM = /✅|✓|^\[[xX]\]|^~~|\b(?:DONE|SHIPPED)\b/u;

export interface HandoffLane {
	readonly id: string;
	readonly work: string;
	/** The report path as the table wrote it, resolved against an earlier full path; null when none is named. */
	readonly report: string | null;
}

export interface HandoffStep {
	readonly n: number;
	readonly text: string;
	readonly done: boolean;
}

export interface HandoffJourney {
	readonly title: string | null;
	readonly lanes: readonly HandoffLane[];
	readonly steps: readonly HandoffStep[];
	/** The plan file name a `north-star: plans/<file>.md` line names (a `.litcodex/` prefix is accepted). */
	readonly northStarPointer: string | null;
}

/**
 * What the journey reads from a HANDOFF note: its title line (date stripped), the lanes table under
 * `## Current State` (a table with a Report column; a `.../` report path borrows the prefix of an earlier full path in
 * the same table), the top-level `## Next Steps` items, and a `north-star:` pointer.
 */
export function parseHandoffJourney(text: string): HandoffJourney {
	const lines = outsideFences(text).map(({ line }) => line);
	const titleLine = lines.find((line) => /^#\s+/u.test(line)) ?? null;
	const title =
		titleLine === null
			? null
			: flat(
					titleLine
						.replace(/^#\s+/u, "")
						.replace(/^HANDOFF:?\s*/iu, "")
						.replace(/^\d{4}-\d{2}-\d{2}\s*(?:[—–:-]\s*)?/u, ""),
				) || null;
	const section = (pattern: RegExp): string[] => {
		const begin = lines.findIndex((line) => pattern.test(line.trim()));
		if (begin < 0) return [];
		const end = lines.findIndex((line, index) => index > begin && /^#{1,2}\s/u.test(line));
		return lines.slice(begin + 1, end < 0 ? undefined : end);
	};
	const lanes: HandoffLane[] = [];
	const table = section(/^#{2,3}\s+Current State\b/iu)
		.filter((line) => line.trim().startsWith("|"))
		.map(cellsOf);
	const head = table[0] ?? [];
	const reportCol = head.findIndex((cell) => /report|보고서/iu.test(cell));
	if (reportCol >= 0) {
		const laneCol = Math.max(
			0,
			head.findIndex((cell) => /lane|레인/iu.test(cell)),
		);
		const workCol = head.findIndex((cell) => /work|task|작업/iu.test(cell));
		const full: string[] = [];
		for (const cells of table.slice(1).filter((row) => !isRule(row))) {
			let report: string | null = unquote(cells[reportCol] ?? "").trim() || null;
			// A full path is POSIX (`/…`, `~/…`) or a Windows drive path (`C:\…`, `C:/…`), whose folders may use `\`.
			if (report !== null && /^(?:\/|~\/|[A-Za-z]:[\\/])/u.test(report)) full.push(report);
			else if (report !== null && /^(?:\.\.\.|…)\//u.test(report)) {
				const rest = report.replace(/^(?:\.\.\.|…)\//u, "");
				const first = rest.split("/")[0] ?? "";
				const at = (path: string): number => path.replaceAll("\\", "/").indexOf(`/${first}/`);
				const base = full.find((path) => at(path) >= 0);
				report = base === undefined ? null : `${base.slice(0, at(base))}/${rest}`;
			}
			lanes.push({ id: flat(cells[laneCol] ?? ""), work: flat(workCol >= 0 ? (cells[workCol] ?? "") : ""), report });
		}
	}
	const steps: { n: number; text: string }[] = [];
	for (const line of section(/^#{2,3}\s+Next(?:\s+Steps)?\s*$/iu)) {
		const item = /^(?:(\d+)[.)]|[-*+])\s+(.*)$/u.exec(line);
		const sub = /^\s+(?:[-*+]|\d+[.)])\s+(.*)$/u.exec(line);
		const last = steps.at(-1);
		if (item !== null)
			steps.push({ n: item[1] === undefined ? steps.length + 1 : Number(item[1]), text: flat(item[2] ?? "") });
		// An item that ends in a colon carries its sub-items: "For each report: re-run …; check …".
		else if (sub !== null && last !== undefined && /[:;]$/u.test(last.text))
			last.text = flat(`${last.text} ${(sub[1] ?? "").replace(/[.;]+$/u, "")};`);
		else if (sub === null && last !== undefined && /^\s+\S/u.test(line)) last.text = flat(`${last.text} ${line}`);
	}
	const pointer = /^\s*(?:[-*]\s+)?north-star:\s*`?(?:\.litcodex\/)?plans\/([A-Za-z0-9._-]+\.md)`?/imu.exec(
		lines.join("\n"),
	)?.[1];
	return {
		title,
		lanes,
		steps: steps.map((step) => ({
			...step,
			text: step.text.replace(/;$/u, "."),
			done: DONE_ITEM.test(step.text.replace(/^\*\*/u, "")),
		})),
		northStarPointer: pointer ?? null,
	};
}
