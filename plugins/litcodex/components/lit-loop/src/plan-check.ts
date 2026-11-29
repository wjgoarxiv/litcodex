// src/plan-check.ts — `plan check <plan>`: a plan that hands rows to anyone but the main session says who runs each.
//
// Before work starts, a delegating plan says what each row waits for (the dependency matrix), who runs it, where,
// and how its result comes back (the `## Orchestration` section and its seven parts). A plan the main session runs
// alone writes the one line `Orchestration: single lane` instead, and a plan that never delegates passes as it is.
// The executors are the ones Codex has: the main session, a `multi_agent_v1` subagent, lit-team and the user.
// Pure but for the one file read in `planCommand`.

import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

export const SINGLE_LANE_LINE = "Orchestration: single lane";
export const MATRIX_COLUMNS: readonly string[] = [
	"Row",
	"Needs first",
	"Same lane as",
	"Runs with",
	"Who must act besides Codex",
];
export const EXECUTOR_COLUMNS: readonly string[] = ["Row", "Executor", "Why", "Fallback"];
export const COURIER_COLUMNS: readonly string[] = [
	"Row",
	"Question",
	"Where to ask",
	"Answer file",
	"Meanwhile",
	"If no answer",
];
export const ORCHESTRATION_PARTS: readonly string[] = [
	"Executors",
	"Isolation",
	"Concurrency",
	"Hand-back",
	"Watchdog",
	"Courier rows",
	"Guard notes",
];

interface Executor {
	readonly name: string;
	readonly pattern: RegExp;
	readonly delegate: boolean;
	/** What else the row's Executor or Why cell must say, and how the problem reads when it does not. */
	readonly needs?: readonly [RegExp, string];
}

/** The executors a Codex plan may name. */
const EXECUTORS: readonly Executor[] = [
	{ name: "main session", pattern: /^(?:the )?main session\b/iu, delegate: false },
	{
		name: "multi_agent_v1 subagent",
		pattern: /\bsubagent\b|\bmulti_agent_v1\b|^litcodex-[a-z0-9-]+\b/iu,
		delegate: true,
		needs: [/\.toml\b|\blitcodex-[a-z0-9-]+\b|\brole\b|\bagent file\b/iu, "names its agent file or role"],
	},
	{ name: "lit-team", pattern: /^lit[- ]team\b/iu, delegate: true },
	{ name: "the user", pattern: /^(?:the )?(?:user|maintainer)\b/iu, delegate: false },
];
const EXECUTOR_NAMES = EXECUTORS.map((executor) => executor.name).join(", ");
/** A Parallelization line that names one of these hands the row to someone else. */
const DELEGATE_WORD = /\b(?:subagent|multi_agent_v1|workflow|lit[- ]team|herdr|teammate|lane agent)\b/iu;
const EMPTY_CELL = /^(?:|-|—|none|n\/a|no)$/iu;
const ROW_LINE = /^- \[[ xX]\] (\d+)\. /u;
/** A range wider than a plan can be names no rows. */
const MAX_ROW_SPAN = 200;
const MAX_PLAN_BYTES = 1024 * 1024;

type TableRow = Readonly<Record<string, string>>;
interface Table {
	readonly header: readonly string[];
	readonly rows: readonly TableRow[];
}

export interface PlanCheck {
	readonly ok: boolean;
	readonly problems: readonly string[];
	readonly delegates: boolean;
}

/** The plan's lines outside fenced code blocks. */
function visibleLines(text: string): string[] {
	const visible: string[] = [];
	let fence: { marker: string; length: number } | null = null;
	for (const line of text.split(/\r?\n/u)) {
		if (fence !== null) {
			const closing = /^ {0,3}(`+|~+)[ \t]*$/u.exec(line);
			if (closing?.[1]?.[0] === fence.marker && closing[1].length >= fence.length) fence = null;
			continue;
		}
		const opening = /^ {0,3}(`{3,}|~{3,})/u.exec(line);
		if (opening?.[1] !== undefined) {
			fence = { marker: opening[1][0] ?? "`", length: opening[1].length };
			continue;
		}
		visible.push(line);
	}
	return visible;
}

const cellsOf = (line: string): string[] =>
	line
		.trim()
		.replace(/^\|/u, "")
		.replace(/\|$/u, "")
		.split("|")
		.map((cell) => cell.trim());
const isTableLine = (line: string): boolean => /^\s*\|.*\|\s*$/u.test(line);
const isRule = (line: string): boolean => /^\s*\|(?:\s*:?-{3,}:?\s*\|)+\s*$/u.test(line);
/** Headings are fixed words, spaces and hyphens, none of which a pattern reads as special. */
const titled = (title: string): RegExp => new RegExp(`^#{2,3} ${title}\\s*$`, "iu");

/** The lines under the first heading named `title` at or after `from`, up to the next heading as high or higher. */
function sectionLines(lines: readonly string[], title: string, from = 0): string[] | null {
	const pattern = titled(title);
	const start = lines.findIndex((line, index) => index >= from && pattern.test(line));
	if (start === -1) return null;
	const depth = /^#+/u.exec(lines[start] ?? "")?.[0].length ?? 2;
	const body: string[] = [];
	for (const line of lines.slice(start + 1)) {
		const heading = /^(#+) /u.exec(line);
		if (heading?.[1] !== undefined && heading[1].length <= depth) break;
		body.push(line);
	}
	return body;
}

/** The first table in a block, each row keyed by the header cells. */
function firstTable(block: readonly string[]): Table | null {
	const at = block.findIndex(isTableLine);
	if (at === -1) return null;
	const header = cellsOf(block[at] ?? "");
	const rows: TableRow[] = [];
	for (const line of block.slice(at + 1)) {
		if (!isTableLine(line)) break;
		if (isRule(line)) continue;
		const values = cellsOf(line);
		rows.push(Object.fromEntries(header.map((name, index) => [name, values[index] ?? ""])));
	}
	return { header, rows };
}

const missingColumns = (table: Table, columns: readonly string[]): string[] =>
	columns.filter((column) => !table.header.includes(column));
const cell = (row: TableRow, column: string): string => row[column] ?? "";

/** `1`, `F1`, `2, 3`, `rows 4 to 6` and `F1–F4` all name rows. */
function rowIds(text: string): string[] {
	const ids = new Set<string>();
	for (const raw of text.split(/,|\band\b/u)) {
		const part = raw.trim().replace(/^rows?\s+/iu, "");
		const range = /^(F?)(\d+)\s*(?:to|-|–)\s*F?(\d+)$/iu.exec(part);
		if (range !== null) {
			const first = Number(range[2]);
			const last = Number(range[3]);
			const prefix = (range[1] ?? "").toUpperCase();
			if (last - first <= MAX_ROW_SPAN) for (let n = first; n <= last; n += 1) ids.add(`${prefix}${n}`);
		} else if (/^F?\d+$/iu.test(part)) ids.add(part.toUpperCase());
	}
	return [...ids];
}

const ORCHESTRATION = /^## Orchestration\s*$/u;

/** Whether someone besides the main session runs a row: the plan has the section, or a Parallelization line names a delegate. */
export function planDelegates(text: string): boolean {
	const visible = visibleLines(text);
	if (visible.some((line) => ORCHESTRATION.test(line))) return true;
	return visible.filter((line) => /^\s+Parallelization:/u.test(line)).some((line) => DELEGATE_WORD.test(line));
}

function checkMatrix(visible: readonly string[], planRows: readonly string[], problems: string[]): void {
	// A plan may leave an empty matrix in its scaffold and fill another; the first one with lines is the plan's.
	const matrix = visible
		.flatMap((line, index) => (titled("Dependency matrix").test(line) ? [index] : []))
		.map((index) => firstTable(sectionLines(visible, "Dependency matrix", index) ?? []))
		.find((table) => table !== null && table.rows.length > 0);
	if (matrix === undefined || matrix === null) {
		problems.push(`orchestration: missing "Dependency matrix" table with the columns ${MATRIX_COLUMNS.join(" | ")}`);
		return;
	}
	const missing = missingColumns(matrix, MATRIX_COLUMNS);
	if (missing.length > 0) {
		problems.push(`orchestration: the dependency matrix lacks the column(s) ${missing.join(", ")}`);
		return;
	}
	const lanes = new Map<string, TableRow>();
	for (const row of matrix.rows) for (const id of rowIds(cell(row, "Row"))) lanes.set(id, row);
	const absent = planRows.filter((id) => !lanes.has(id));
	if (absent.length > 0)
		problems.push(`orchestration: the dependency matrix has no line for row(s) ${absent.join(", ")}`);
	for (const [id, row] of lanes) {
		const lane = cell(row, "Same lane as");
		if (EMPTY_CELL.test(lane)) continue;
		for (const other of rowIds(cell(row, "Runs with"))) {
			const peer = lanes.get(other);
			if (peer !== undefined && other !== id && cell(peer, "Same lane as").toLowerCase() === lane.toLowerCase()) {
				problems.push(
					`orchestration: rows ${id} and ${other} are set to run together but share "${lane}"; one writer per checkout and one run per real host`,
				);
			}
		}
	}
}

function checkExecutors(part: readonly string[], planRows: readonly string[], problems: string[]): void {
	const table = firstTable(part);
	if (table === null || table.rows.length === 0) {
		problems.push(`orchestration: "### Executors" needs a table with the columns ${EXECUTOR_COLUMNS.join(" | ")}`);
		return;
	}
	const missing = missingColumns(table, EXECUTOR_COLUMNS);
	if (missing.length > 0) {
		problems.push(`orchestration: the executors table lacks the column(s) ${missing.join(", ")}`);
		return;
	}
	const named = new Set(table.rows.flatMap((row) => rowIds(cell(row, "Row"))));
	const absent = planRows.filter((id) => !named.has(id));
	if (absent.length > 0) problems.push(`orchestration: no executor is named for row(s) ${absent.join(", ")}`);
	for (const row of table.rows) {
		const id = cell(row, "Row");
		const who = cell(row, "Executor");
		const kind = EXECUTORS.find(({ pattern }) => pattern.test(who));
		if (kind === undefined) {
			problems.push(
				`orchestration: row ${id} names the executor "${who}", which Codex does not have; use one of: ${EXECUTOR_NAMES}`,
			);
			continue;
		}
		if (EMPTY_CELL.test(cell(row, "Why"))) problems.push(`orchestration: row ${id} gives no reason for its executor`);
		const fallback = cell(row, "Fallback");
		if (kind.delegate && EMPTY_CELL.test(fallback)) {
			problems.push(`orchestration: row ${id} is delegated to ${kind.name} with no fallback executor`);
		} else if (kind.delegate && !EXECUTORS.some(({ pattern }) => pattern.test(fallback))) {
			problems.push(
				`orchestration: row ${id} falls back to "${fallback}", which names no executor Codex has; start it with one of: ${EXECUTOR_NAMES}`,
			);
		}
		if (kind.needs !== undefined && !kind.needs[0].test(`${who} ${cell(row, "Why")}`)) {
			problems.push(`orchestration: row ${id} uses a ${kind.name}; its line ${kind.needs[1]}`);
		}
	}
}

function checkCouriers(part: readonly string[], problems: string[]): void {
	const first = part.find((line) => line.trim() !== "");
	const table = firstTable(part);
	if (first === undefined || (table === null && /^\s*none\b/iu.test(first))) return;
	if (table === null || table.rows.length === 0) {
		problems.push(
			`orchestration: "### Courier rows" is "none" or a table with the columns ${COURIER_COLUMNS.join(" | ")}`,
		);
		return;
	}
	const missing = missingColumns(table, COURIER_COLUMNS);
	if (missing.length > 0) {
		problems.push(`orchestration: the courier table lacks the column(s) ${missing.join(", ")}`);
		return;
	}
	for (const row of table.rows) {
		// `Meanwhile` may say `none`: nothing goes on without the answer.
		const empty = COURIER_COLUMNS.filter((column) =>
			column === "Meanwhile" ? cell(row, column).trim() === "" : EMPTY_CELL.test(cell(row, column)),
		);
		if (empty.length > 0)
			problems.push(`orchestration: courier row ${cell(row, "Row") || "?"} lacks ${empty.join(", ")}`);
	}
}

/** Whether a plan that delegates carries the dependency matrix and the orchestration section, and what is missing. */
export function checkPlanOrchestration(text: string): PlanCheck {
	const problems: string[] = [];
	const visible = visibleLines(text);
	const singleLane = visible.some((line) => line.trim() === SINGLE_LANE_LINE);
	const start = visible.findIndex((line) => ORCHESTRATION.test(line));
	const delegates = planDelegates(text);

	if (singleLane) {
		if (start !== -1) {
			problems.push(
				`orchestration: the plan says "${SINGLE_LANE_LINE}" and also has a ## Orchestration section; keep one`,
			);
		} else if (delegates) {
			problems.push(
				`orchestration: the plan says "${SINGLE_LANE_LINE}" but a row's Parallelization line names a delegate; write the ## Orchestration section instead`,
			);
		}
		return { ok: problems.length === 0, problems, delegates };
	}
	if (!delegates) return { ok: true, problems, delegates };

	const planRows = visible.flatMap((line) => {
		const id = ROW_LINE.exec(line)?.[1];
		return id === undefined ? [] : [id];
	});
	checkMatrix(visible, planRows, problems);
	if (start === -1) {
		problems.push(
			`orchestration: missing section: ## Orchestration (parts: ${ORCHESTRATION_PARTS.join(", ")}), or the single line "${SINGLE_LANE_LINE}" for a plan nobody else works on`,
		);
		return { ok: false, problems, delegates };
	}
	const section = sectionLines(visible, "Orchestration", start) ?? [];
	for (const title of ORCHESTRATION_PARTS) {
		const body = sectionLines(section, title);
		if (body === null) problems.push(`orchestration: missing part: ### ${title}`);
		else if (!body.some((line) => line.trim() !== "")) problems.push(`orchestration: part "### ${title}" is empty`);
	}
	const executors = sectionLines(section, "Executors");
	if (executors !== null && executors.some((line) => line.trim() !== ""))
		checkExecutors(executors, planRows, problems);
	const couriers = sectionLines(section, "Courier rows");
	if (couriers !== null) checkCouriers(couriers, problems);
	return { ok: problems.length === 0, problems, delegates };
}

/** `plan check <plan>`: 0 when the plan passes, 1 with one line per problem, 2 for a usage or read error. */
export function planCommand(
	argv: readonly string[],
	io: { readonly stdout: NodeJS.WritableStream; readonly stderr: NodeJS.WritableStream; readonly cwd?: string },
): number {
	if (argv[0] !== "check" || argv[1] === undefined || argv.length > 2) {
		io.stderr.write("[lit-loop] plan: usage: plan check <plan.md>\n");
		return 2;
	}
	const path = resolve(io.cwd ?? process.cwd(), argv[1]);
	let text: string;
	try {
		if (!statSync(path).isFile() || statSync(path).size > MAX_PLAN_BYTES) throw new Error("not a plan file");
		text = readFileSync(path, "utf8");
	} catch {
		io.stderr.write(`[lit-loop] plan check: ${argv[1]} cannot be read as a plan file\n`);
		return 2;
	}
	const result = checkPlanOrchestration(text);
	if (result.ok) {
		io.stdout.write(
			result.delegates
				? "plan check: ok (the dependency matrix and the orchestration section are complete)\n"
				: "plan check: ok (no row is delegated)\n",
		);
		return 0;
	}
	io.stdout.write(
		`plan check: ${result.problems.length} problem(s)\n${result.problems.map((p) => `- ${p}`).join("\n")}\n`,
	);
	return 1;
}
