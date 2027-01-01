// src/hud-card.ts — the framed LIT card of `litcodex hud` on a dark terminal of 24-bit or 256 colours.
//
//   ╭─ (🔥 LIT) · lit-loop || > start-work ──────────────────────── WORK ● ─╮
//   │ interview ✓ ━━ plan ✓ ━━ ( work 2/5 ) ━━ review · ── done · ●● 2 lanes │
//   │ └ task 2/5 ▰▰▱▱▱ · next ▸ Write the parser tests         - Bash · 0:14 │
//   │ thread rows, notices                                                   │
//   │ skills (start-work)                           sun, stars, sea         │
//   ╰─ ctx 24% ▰▱▱▱▱ · 5h 22% · 1w 54% · git main ────────────── 14s ago ─╯
//
// `composeCard` lays one view out once: which rows there are, what each says and where the sunset stands.
// `paint` then draws a moment of it from that alone, so a frame reads no record. Every row is exactly as wide
// as the card whatever its words are; a row that does not fit drops its parts from the right. Nothing here is
// guessed: a part whose record is missing is left out. Only colours and ASCII glyphs move, and only while
// LIT works or for the moment a plan completes. Record text is data: controls, format characters and private
// glyphs never reach the terminal.

import { LANE_COLORS, laneColor, REVIEW_LANE_IDS } from "./card-looks.js";
import { type CardStatus, clock } from "./card-status.js";
import { cells, displayWidth, type HudView } from "./hud.js";
import {
	ACCENT,
	along,
	BLANK,
	bar,
	brandPill,
	type Cell,
	type Color,
	cut,
	FAINT,
	MUTED,
	mix,
	PINK,
	pill,
	SUNSET,
	VIOLET,
	WHITE,
	words,
} from "./hud-paint.js";
import { AMBER, DUSK, layoutSunset, SUN_CLEAR, SUN_ROWS, SUN_WIDTH, sunFits, sunLeft, WHEEL } from "./hud-sunset.js";
import {
	type AccentChoice,
	accentColor,
	type BandChoice,
	type MotionChoice,
	shouldHideCard,
} from "./screen-settings.js";
import { STATE_COLOURS } from "./state-colours.js";
import type { ThreadRow, ThreadState } from "./threads.js";
import { formatTurnUsage, handoffPercent } from "./turn-usage.js";
import type { MapCell } from "./workflow-map.js";

export interface CardOptions {
	/** Cells the card takes, frame included. */
	readonly width: number;
	readonly rows: number;
	/** The terminal draws round caps itself. */
	readonly caps: boolean;
	readonly now: number;
	/** Drawn under Codex in Codex's own window: exactly `rows` high, and it never says to start Codex. */
	readonly docked?: boolean;
	readonly motion?: MotionChoice;
	readonly accent?: AccentChoice;
	readonly band?: BandChoice;
	/** Transient change toast shown on the card (`X29`). */
	readonly toast?: string | null;
	/** Light ground, only when appearance is light. */
	readonly light?: boolean;
	/** The running version, inside the LIT pill as `v<version>` while the whole title still fits beside it. */
	readonly version?: string | null;
}

export interface HudCard {
	/** Whether the card moves by itself: LIT is working. */
	readonly moving: boolean;
	/** Every row as cells, `seconds` into the motion; `burst` runs 0 to 1 while a completion is celebrated. */
	paint(seconds: number, burst?: number | null): Cell[][];
}

/** Past this many cells the card stops growing, so a wide window does not stretch it thin. */
export const CARD_MAX = 120;
/** Below this the sun has no sky around it. */
const SUN_MIN = 59;
/** Blank rows the card may add under its words for the sun. */
const GROW_MAX = 3;

const TEXT: Color = 0xe6edf3;
/** Dim words keep 4.5:1 on the dark ground. */
const DIM: Color = 0x8b949e;
const RAIL: Color = 0x46505c;
const GREEN: Color = 0x6bdb8f;
const AMBER_INK: Color = 0xffaf3c;
const YELLOW: Color = 0xe3b341;
const RED: Color = 0xff6b6b;
const FLAME: Color = 0xff7a4a;
const ROSE: Color = 0xff6fae;
const MUTED_INK: Color = 0xb6bec8;
const WARM: readonly Color[] = [FLAME, ROSE, ACCENT];
const NEON: readonly Color[] = [PINK, VIOLET, ACCENT];
const LIT_GREEN: readonly Color[] = STATE_COLOURS.done.pill;
const CLUB_GOLD: readonly Color[] = [0xffd24a, 0xffa630];
const UNSAFE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}\p{Co}]/gu;

type Look = "work" | "quiet" | "turn" | "rewind" | "done" | "lit";
interface Part {
	readonly cells: readonly Cell[];
	/** Dropped first when high. */
	readonly drop: number;
}
interface Row {
	readonly kind: "map" | "detail" | "thread" | "fork" | "notice" | "skills" | "line" | "blank";
	draw(seconds: number): Cell[];
}

/** Record text as it may reach the terminal. */
function safe(text: string): string {
	return text.replace(UNSAFE, "");
}

/** `left` and `right` at the two ends of `width` cells; `right` goes first when they do not both fit. */
function ends(left: readonly Cell[], right: readonly Cell[], width: number): Cell[] {
	const kept = right.length > 0 && left.length + 2 + right.length <= width ? right : [];
	const head = cut(left, width - (kept.length > 0 ? kept.length + 2 : 0));
	const gap = Array<Cell>(Math.max(0, width - head.length - kept.length)).fill(BLANK);
	return [...head, ...gap, ...kept];
}

/** Parts joined by a faint ` · `, dropping the highest `drop` until they fit. */
function joined(parts: readonly Part[], width: number): Cell[] {
	let kept = [...parts];
	const size = (): number => kept.reduce((sum, part) => sum + part.cells.length, 0) + 3 * Math.max(0, kept.length - 1);
	while (kept.length > 1 && size() > width) {
		const worst = kept.reduce((a, b) => (b.drop >= a.drop ? b : a));
		kept = kept.filter((part) => part !== worst);
	}
	const row = kept.flatMap((part, index) => [...(index > 0 ? words(" · ", DIM) : []), ...part.cells]);
	return cut(row, width);
}

const wheelAt = (share: number): Color => along(WHEEL, ((share % 1) + 1) % 1);

function lookOf(status: CardStatus | null): Look {
	if (status === null || status.state === "ready") return "quiet";
	if (status.look === "done") return "done";
	if (status.look === "turn" || status.look === "rewind") return status.look;
	if (status.state === "complete") return "lit";
	return status.working ? "work" : "quiet";
}

/** The stage's word, and what its label adds to it (`wave` + `2 expand`). */
function stageName(cell: MapCell): string {
	const label = safe(cell.label ?? "").toLowerCase();
	if (label === "" || label === cell.word) return cell.word;
	if (cell.state === "done") return `${cell.word} ${label}`;
	return label;
}

function countOf(cell: MapCell): string {
	return cell.progress === null ? "" : ` ${cell.progress.done}/${cell.progress.total}`;
}

/**
 * The stages as the card shows them, so the title and the stage row agree: under DONE the done stage is ticked, no
 * stage is current and a skipped one stays pending; a review the stack records is the current stage.
 */
function stagesOf(status: CardStatus, look: Look): readonly MapCell[] {
	const stages = status.map?.cells ?? [];
	const left = (cell: MapCell): MapCell => {
		const full = cell.progress !== null && cell.progress.done >= cell.progress.total;
		return { ...cell, state: full ? "done" : "partial", label: null };
	};
	if (look === "done" || look === "lit") {
		return stages.map((cell) =>
			cell.key === "done" ? { ...cell, state: "done" } : cell.state === "current" ? left(cell) : cell,
		);
	}
	const review = stages.findIndex((cell) => cell.key === "review");
	if (status.look !== "review" || status.reviewLanes == null || review < 0) return stages;
	return stages.map((cell, index) =>
		index === review ? { ...cell, state: "current" } : cell.state === "current" ? left(cell) : cell,
	);
}

/** Cells of rail between stages; `near` shows only the current stage and the next one. */
interface TrackForm {
	readonly rail: number;
	readonly near?: boolean;
}
const TRACKS: readonly TrackForm[] = [{ rail: 2 }, { rail: 1 }, { rail: 0 }, { rail: 0, near: true }];

/** The stage map in words: done stages warm and ticked, the current one in a pill, later ones dim, skipped ones marked `-`. */
function track(stages: readonly MapCell[], look: Look, form: TrackForm, caps: boolean): Cell[] {
	const ended = look === "done" || look === "lit";
	// The current stage, else the furthest one reached.
	let focus = stages.findIndex((cell) => cell.state === "current");
	if (focus < 0) focus = Math.max(0, ...stages.map((cell, index) => (cell.state === "pending" ? 0 : index)));
	const last = Math.max(1, stages.length - 1);
	const row: Cell[] = [];
	const resting = look === "quiet";
	const warm = (share: number): Color =>
		look === "rewind"
			? mix(wheelAt(share), WHITE, 0.25)
			: resting
				? mix(along(WARM, share), DIM, 0.5)
				: along(WARM, share);
	const shown = stages.flatMap((cell, index) =>
		form.near === true && index !== focus && index !== focus + 1 ? [] : [{ cell, index }],
	);
	shown.forEach(({ cell, index }, order) => {
		const before = stages[index - 1];
		if (order > 0) {
			if (form.near === true) row.push(...words(" › ", DIM));
			else if (form.rail === 0) row.push(BLANK);
			else {
				const reached = cell.state !== "pending" && before?.state !== "pending";
				const leaving = before?.state === "current";
				row.push(BLANK);
				for (let step = 0; step < form.rail; step++) {
					const share = (index - 1 + (step + 0.5) / form.rail) / last;
					const lit = leaving && before?.progress != null ? before.progress.done / before.progress.total : 0;
					const color = reached || step < lit * form.rail ? warm(share) : RAIL;
					row.push({ text: reached || leaving ? "━" : "─", fg: color });
				}
				row.push(BLANK);
			}
		}
		const name = stageName(cell);
		if (cell.state === "current") {
			const paused = cell.label === "PAUSED";
			const muted = paused && look !== "rewind" && look !== "turn";
			const stops =
				look === "rewind"
					? [mix(wheelAt(0.45), WHITE, 0.3), mix(wheelAt(0.7), WHITE, 0.3)]
					: look === "turn"
						? AMBER.stage
						: muted
							? [MUTED, MUTED]
							: DUSK.stage.map((color) => (resting ? mix(color, MUTED, 0.25) : color));
			row.push(...pill(`${paused ? "|| " : ""}${name}${countOf(cell)}`, stops, caps, muted ? MUTED_INK : undefined));
		} else if (cell.state === "pending") {
			row.push(...words(form.near === true ? name : `${name} ${ended ? "-" : "·"}`, DIM));
		} else {
			const mark = cell.state === "partial" ? " …" : " ✓";
			row.push(...words(`${name}${cell.state === "partial" ? countOf(cell) : ""}${mark}`, warm(index / last)));
		}
	});
	return row;
}

const STATE_LOOK: Readonly<Record<ThreadState, readonly [glyph: string, color: Color]>> = {
	running: ["●", GREEN],
	quiet: ["!", AMBER_INK],
	paused: ["|", DIM],
	blocked: ["!", AMBER_INK],
	idle: ["-", DIM],
	done: ["✓", mix(GREEN, DIM, 0.4)],
	ended: ["·", DIM],
};

/** Breathing dots for the live lanes, and how many there are. */
function laneDots(status: CardStatus, moving: boolean, seconds: number): Cell[] {
	const threads = status.threads;
	if (!threads || threads.laneCount === 0) return [];
	const dots = threads.lanes.map((lane, index): Cell => {
		const color = STATE_LOOK[lane.state][1];
		const breath = moving && lane.state === "running" ? 0.35 + 0.35 * Math.sin(seconds * 2.6 - index * 1.1) : 0;
		return { text: "●", fg: mix(color, WHITE, breath) };
	});
	return [
		...dots,
		...words(` ${threads.laneCount}`, TEXT, { bold: true }),
		...words(threads.laneCount === 1 ? " lane" : " lanes", DIM),
	];
}

const SPINNER = "-\\|/";
/** A tool's name keeps this many cells. */
const TOOL_MIN = 4;

/** The tool running now, else the turn's own clock or length; only the tool's name gives way to `room`. */
function liveStep(status: CardStatus, moving: boolean, seconds: number, room: number): Cell[] {
	const named = (text: string, color: Color, style: { bold?: boolean }, around: number): Cell[] =>
		cut(words(safe(text), color, style), Math.max(TOOL_MIN, room - around));
	const spin = SPINNER[moving ? Math.floor(seconds * 4) % SPINNER.length : 0] ?? "-";
	const lead = words(`${spin} `, ACCENT, { bold: true });
	if (status.state === "ready") return [];
	if (status.step !== null) {
		const tail = words(` · ${clock(status.now - status.step.startedAt)}`, DIM);
		return [...lead, ...named(status.step.tool, TEXT, { bold: true }, lead.length + tail.length), ...tail];
	}
	if (status.working && status.turnStartedAt !== null)
		return [...lead, ...words("turn ", DIM), ...words(clock(status.now - status.turnStartedAt), TEXT)];
	if (status.turnStartedAt !== null && status.turnEndedAt !== null) {
		const tail = [...words("turn ", DIM), ...words(clock(status.turnEndedAt - status.turnStartedAt), TEXT)];
		if (status.lastTool === null) return tail;
		const [before, after] = [words("last ", DIM), words(" · ", DIM)];
		const around = before.length + after.length + tail.length;
		return [...before, ...named(status.lastTool, DIM, {}, around), ...after, ...tail];
	}
	return [];
}

const MARKS = { pass: "✓", running: "●", fail: "✗", dim: "·" } as const;

/** The five review lanes with their marks; the names shorten, then go, when the row is narrow. */
function reviewMarks(status: CardStatus, room: number): Cell[] {
	const lanes = status.reviewLanes ?? [];
	const form = (letters: number): Cell[] =>
		lanes.flatMap((state, index) => {
			const base = Number.parseInt((LANE_COLORS[index] ?? "#8b949e").slice(1), 16);
			const color = state === "fail" ? RED : state === "dim" ? DIM : base;
			const name = (REVIEW_LANE_IDS[index] ?? "").slice(0, letters);
			return [
				...(index > 0 ? words(" ", DIM) : []),
				...words(name === "" ? "" : `${name} `, state === "dim" ? DIM : TEXT),
				...words(MARKS[state], color, { bold: true }),
			];
		});
	return [form(20), form(4), form(0)].find((cells_) => cells_.length <= room) ?? form(0);
}

/** A plan's blocked rows, beside its count. */
const blockedCells = (blocked: number): Cell[] => words(`${blocked} blocked`, AMBER_INK, { bold: true });

/** The cells the next row's title keeps before the blocked rows go. */
const MIN_TITLE = 16;

/** `└ task 2/5 ▰▰▱▱▱ · 1 blocked · next ▸ …`, or the paused work and the way back. */
function detail(status: CardStatus, look: Look, caps: boolean, room: number, held = true): Cell[] {
	const lead = words("└ ", DIM);
	const progress = [...(status.map?.cells ?? [])].reverse().find((cell) => cell.progress !== null)?.progress ?? null;
	const parts: Part[] = [];
	if (status.stack) {
		parts.push({
			cells: [...words("> ", ACCENT), ...words(safe(status.stack.running.name), TEXT, { bold: true })],
			drop: 1,
		});
		parts.push({ cells: [...words("back: ", DIM), ...words("lit continue", TEXT)], drop: 2 });
	}
	if (progress !== null && progress.total > 0) {
		const filled = Math.max(0, Math.min(5, Math.round((progress.done / progress.total) * 5)));
		const stops = look === "rewind" ? [wheelAt(0.1), wheelAt(0.5)] : SUNSET;
		parts.push({
			cells: [
				...words("task ", DIM),
				...words(String(progress.done), WHITE, { bold: true }),
				...words(`/${progress.total} `, DIM),
				...bar(5, filled, stops, caps),
			],
			drop: 3,
		});
	}
	const blocked = held ? progress?.blocked : undefined;
	if (blocked !== undefined) parts.push({ cells: blockedCells(blocked), drop: 0 });
	if (status.reviewLanes) parts.push({ cells: reviewMarks(status, room - lead.length), drop: 0 });
	if (status.autoloop) {
		const left = status.autoloop.minutesLeft === null ? "" : ` · ${status.autoloop.minutesLeft}m left`;
		parts.push({
			cells: [
				...words("autoloop ", DIM),
				...words(String(status.autoloop.blocks), WHITE, { bold: true }),
				...words(`/${status.autoloop.max}${left}`, DIM),
			],
			drop: 2,
		});
	}
	if (status.parked?.state === "parked") {
		parts.push({ cells: words(`${status.parked.parkedCount} parked`, AMBER_INK, { bold: true }), drop: 1 });
	} else if (status.parked?.state === "approval") {
		parts.push({ cells: words("paused · approval needed", AMBER_INK, { bold: true }), drop: 0 });
	} else if (status.parked?.state === "waiting") {
		parts.push({ cells: words("paused · waiting on you", AMBER_INK, { bold: true }), drop: 0 });
	}
	const title = status.map?.next == null ? 0 : displayWidth(safe(status.map.next));
	if (blocked !== undefined) {
		const size = parts.reduce((sum, part) => sum + part.cells.length + 3, lead.length - 3);
		const rest = title === 0 ? 0 : " · next ▸ ".length + Math.min(MIN_TITLE, title);
		if (size + rest > room) return detail(status, look, caps, room, false);
	}
	const left = joined(parts, room - lead.length);
	if (status.map?.next == null) return parts.length === 0 ? [] : [...lead, ...left];
	const label = [...words(left.length > 0 ? " · next " : "next ", DIM), ...words("▸ ", ACCENT)];
	const avail = room - lead.length - left.length - label.length;
	if (avail < 6) return [...lead, ...left];
	return [...lead, ...left, ...label, ...cut(words(safe(status.map.next), TEXT), avail)];
}

interface TreeRow {
	readonly lead: string;
	readonly row?: ThreadRow;
	readonly fork?: string;
}

/** The thread rows as a tree: frames parent first, lanes under the top frame, other sessions last. */
function treeRows(status: CardStatus): readonly TreeRow[] {
	const threads = status.threads;
	if (threads) {
		const out: TreeRow[] = threads.chain.map((row, index) => ({
			lead: index === 0 ? "" : `${"   ".repeat(index - 1)}└─ `,
			row,
		}));
		const under = "   ".repeat(Math.max(0, threads.chain.length - 1));
		const several = threads.laneCount >= 2;
		if (several) out.push({ lead: `${under}┬ `, fork: `${threads.laneCount} lanes in parallel` });
		threads.lanes.forEach((row, index) => {
			const branch = several && index < threads.lanes.length - 1 ? "├─ " : "└─ ";
			out.push({ lead: several || threads.chain.length > 0 ? `${under}${branch}` : "", row });
		});
		return [...out, ...threads.others.map((row) => ({ lead: "", row }))];
	}
	if (!status.stack) return [];
	const frames = [...status.stack.paused, status.stack.running];
	return frames.map((frame, index) => ({
		lead: index === 0 ? "" : `${"   ".repeat(index - 1)}└─ `,
		row: {
			key: `frame-${index}`,
			kind: "frame",
			name: frame.name,
			stage: frame.stage,
			gauge: frame.gauge,
			note: frame.note,
			state: index < frames.length - 1 ? "paused" : "running",
			active: index === frames.length - 1,
		},
	}));
}

const SLIVER = 5;
const pad = (text: string, width: number): string => text + " ".repeat(Math.max(0, width - displayWidth(text)));

/** The first `limit` threads of the tree, the last of them its last branch. */
function shortTree(tree: readonly TreeRow[], limit: number): readonly TreeRow[] {
	const kept = tree.filter((line) => line.row !== undefined).slice(0, limit);
	return kept.map((line, index) => (index === limit - 1 ? { ...line, lead: line.lead.replace("├", "└") } : line));
}

/** With a `limit`, the rows of that many threads, the last one saying how many more there are. */
function threadRows(status: CardStatus, look: Look, inner: number, caps: boolean, limit = Infinity): Row[] {
	const whole = treeRows(status);
	const all = whole.filter((line) => line.row !== undefined).length;
	const tree = limit < all ? shortTree(whole, limit) : whole;
	const rows = tree.flatMap((line) => (line.row === undefined ? [] : [line.row]));
	if (rows.length === 0) return [];
	const parsed = new Map(
		rows.map((row) => {
			const found = /^([▉░]+) (\d+\/\d+)$/u.exec(row.gauge ?? "");
			return [row, found === null ? null : { bar: found[1] ?? "", count: found[2] ?? "" }];
		}),
	);
	const name = (row: ThreadRow): string => safe(row.name);
	const widest = (sizes: readonly number[]): number => Math.max(0, ...sizes);
	const nameWidth = Math.min(inner >= 90 ? 28 : 18, widest(rows.map((row) => displayWidth(name(row)))));
	const leadWidth = widest(tree.map((line) => (line.row === undefined ? 0 : displayWidth(line.lead))));
	const stageWidth = Math.min(10, widest(rows.map((row) => displayWidth(safe(row.stage ?? "")))));
	const barWidth = widest(rows.map((row) => parsed.get(row)?.bar.length ?? (row.state === "running" ? SLIVER : 0)));
	const said = (row: ThreadRow): string => parsed.get(row)?.count ?? safe(row.note);
	const saidWidth = Math.min(14, widest(rows.map((row) => displayWidth(said(row)))));
	// Columns that do not fit go from the right: the state word first (its glyph stays), then the stage.
	const stateWidth = widest(rows.map((row) => row.state.length));
	const column = (size: number): number => (size > 0 ? size + 1 : 0);
	const needed = leadWidth + 2 + nameWidth + column(barWidth) + column(saidWidth);
	const showStage = stageWidth > 0 && needed + column(stageWidth) <= inner;
	const showState = needed + column(stageWidth) + column(stateWidth) <= inner;
	const more = (status.threads?.more ?? 0) + Math.max(0, all - limit);
	return tree.map((line, index) => {
		const draw = (seconds: number): Cell[] => {
			const tail = index === tree.length - 1 && more > 0 ? words(`+${more} more`, DIM) : [];
			if (line.row === undefined)
				return ends([...words(line.lead, DIM), ...words(line.fork ?? "", DIM)], tail, inner);
			const { row } = line;
			const [glyph, color] = STATE_LOOK[row.state];
			const gauge = parsed.get(row) ?? null;
			const tint: readonly Color[] =
				look === "rewind" ? [wheelAt(index * 0.1), wheelAt(index * 0.1 + 0.4)] : [color, mix(color, WHITE, 0.35)];
			const lit = gauge === null ? 0 : gauge.bar.replace(/░/gu, "").length;
			const head =
				look === "work" && row.state === "running" ? Math.floor(((seconds * 0.8 + index * 0.17) % 1) * SLIVER) : -1;
			const meter: Cell[] =
				gauge !== null
					? bar(gauge.bar.length, lit, tint, caps)
					: row.state === "running"
						? Array.from(
								{ length: SLIVER },
								(_, x): Cell => ({ text: "━", fg: x === head ? mix(RAIL, WHITE, 0.75) : RAIL }),
							)
						: [];
			const gap = (size: number): Cell[] => Array<Cell>(Math.max(0, size)).fill(BLANK);
			const shownName = cut(
				words(name(row), row.active ? WHITE : TEXT, { bold: row.active || row.kind !== "session" }),
				nameWidth,
			);
			const body = [
				...words(line.lead, DIM),
				...words(`${glyph} `, color),
				...shownName,
				...gap(nameWidth + leadWidth - displayWidth(line.lead) - shownName.length),
				...(showStage ? [BLANK, ...cut(words(pad(safe(row.stage ?? ""), stageWidth), DIM), stageWidth)] : []),
				...(barWidth > 0 ? [BLANK, ...meter, ...gap(barWidth - meter.length)] : []),
				...(saidWidth > 0
					? [
							BLANK,
							...cut(
								words(
									pad(said(row), saidWidth),
									row.state === "quiet" ? AMBER_INK : gauge === null ? DIM : WHITE,
								),
								saidWidth,
							),
						]
					: []),
				...(showState ? [BLANK, ...words(row.state, color)] : []),
				...(row.session === undefined ? [] : words(" · in another session", DIM)),
			];
			const room = tail.length > 0 ? inner - tail.length - 2 : inner;
			const held = row.blocked === undefined ? [] : [...words(" · ", DIM), ...blockedCells(row.blocked)];
			// A row that stood clear of the sun's cells stays clear of them, so the card keeps its height.
			const sky = inner + 4 < SUN_MIN ? inner : sunLeft(inner) - SUN_CLEAR;
			const end = body.length > sky ? room : Math.min(room, sky);
			return ends(cut(body.length + held.length > end ? body : [...body, ...held], room), tail, inner);
		};
		return { kind: line.row === undefined ? ("fork" as const) : ("thread" as const), draw };
	});
}

/** This request's skill on the accent, work paused under it on a muted pill; null when no skill is recorded. */
function skillsRow(status: CardStatus, look: Look, inner: number, caps: boolean): Row | null {
	if (status.state === "ready" || status.mode === null) return null;
	const current = status.stack?.running.name ?? status.mode;
	const paused = (status.stack?.paused ?? []).map((frame) => frame.name).filter((name) => name !== current);
	const stops =
		look === "rewind"
			? [mix(wheelAt(0.5), WHITE, 0.3), mix(wheelAt(0.85), WHITE, 0.3)]
			: look === "turn"
				? AMBER.stage
				: DUSK.stage.map((color) => (look === "quiet" ? mix(color, MUTED, 0.25) : color));
	let row = [...words("skills ", DIM), ...pill(safe(current), stops, caps)];
	for (const name of new Set(paused.reverse())) {
		const chip = pill(safe(name), [MUTED, MUTED], caps, MUTED_INK, false);
		if (row.length + 1 + chip.length > inner) break;
		row = [...row, BLANK, ...chip];
	}
	const drawn = ends(row, [], inner);
	return { kind: "skills", draw: () => drawn };
}

const level = (percent: number): Color => (percent >= 90 ? RED : percent >= 70 ? YELLOW : GREEN);

/** A path cut from the left, so its last folder stays. */
function pathTail(path: string, width: number): string {
	const pieces = cells(path);
	let size = displayWidth(path);
	if (size <= width) return path;
	while (pieces.length > 0 && size > width - 1) size -= pieces.shift()?.width ?? 0;
	return `…${pieces.map((piece) => piece.text).join("")}`;
}

function ageOf(lastSeen: number, now: number): string {
	const seconds = Math.max(0, Math.floor((now - lastSeen) / 1000));
	if (seconds < 60) return `${seconds}s`;
	const minutes = Math.floor(seconds / 60);
	return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h`;
}

/** `from` to `to` at `share`, exactly (the eight-step `mix` would hide most percents). */
function blend(from: Color, to: Color, share: number): Color {
	const channel = (shift: number): number => {
		const a = (from >> shift) & 0xff;
		const b = (to >> shift) & 0xff;
		return Math.round(a + (b - a) * share) << shift;
	};
	return channel(16) | channel(8) | channel(0);
}

/**
 * The ctx bar over five cells at every percent: whole cells lit, and the cell being filled brightens toward lit in
 * one step per percent. Its glyph turns at half, so without colour the bar keeps the rounded steps it always had.
 */
function gauge(percent: number, stops: readonly Color[], caps: boolean): Cell[] {
	const p = Math.max(0, Math.min(100, Math.round(percent)));
	const full = Math.floor(p / 20);
	const share = (p % 20) / 20;
	const row = bar(5, full, stops, caps);
	const dark = row[full];
	const lit = bar(5, full + 1, stops, caps)[full];
	if (share === 0 || dark === undefined || lit === undefined) return row;
	const shade = (from: Color | undefined, to: Color | undefined): Color | undefined =>
		from === undefined || to === undefined ? to : blend(from, to, share);
	const fg = shade(dark.fg, lit.fg);
	const bg = shade(dark.bg, lit.bg);
	row[full] = {
		text: caps ? lit.text : share >= 0.5 ? lit.text : dark.text,
		...(fg === undefined ? {} : { fg }),
		...(bg === undefined ? {} : { bg }),
	};
	return row;
}

/** The figures of the bottom rule, left to right, each only when it is known. */
function figures(view: HudView, look: Look, now: number, caps: boolean, rings: boolean): Figure[] {
	const { status, session } = view;
	const parts: Figure[] = [];
	const usage = status?.usage ?? null;
	const tint = look === "turn" ? AMBER_INK : ACCENT;
	if (usage !== null && usage.ctx !== null) {
		// Amber ten points under the automatic handoff and red from it; without one, from 70 and 90.
		const handoff = handoffPercent(status?.handoffBadge);
		const hot = usage.ctx >= (handoff ?? 90);
		const warm = usage.ctx >= (handoff === null ? 70 : handoff - 10);
		const color = hot ? RED : warm ? YELLOW : tint;
		parts.push({
			cells: [
				...words("ctx ", hot ? RED : DIM, hot ? { bold: true } : {}),
				...words(`${usage.ctx}% `, color, { bold: true }),
				...gauge(usage.ctx, warm ? [color, color] : [VIOLET, tint], caps),
			],
		});
	}
	for (const [label, percent] of [
		["5h", usage?.fiveHour ?? null],
		[usage?.weekLabel ?? "1w", usage?.week ?? null],
	] as const) {
		if (percent !== null)
			parts.push({
				cells: [
					...(rings ? words(`${rateRing(percent)} `, level(percent)) : []),
					...words(`${label} `, DIM),
					...words(`${percent}%`, level(percent)),
				],
			});
	}
	const turnLabel = formatTurnUsage(status?.turnUsage);
	if (turnLabel !== null) parts.push({ cells: words(turnLabel, DIM), yields: true });
	if (status?.handoffBadge) {
		const warn = status.handoffBadge.includes("⚠");
		parts.push({ cells: words(safe(status.handoffBadge), warn ? AMBER_INK : DIM), yields: true });
	}
	if (status?.branch)
		parts.push({ cells: [...words("git ", DIM), ...cut(words(safe(status.branch), tint), 24)], yields: true });
	if (session !== null) {
		const folder = safe(session.folder);
		parts.push({
			cells: words(pathTail(folder, 32), TEXT),
			shrunk: (room) => (room >= FOLDER_MIN ? words(pathTail(folder, room), TEXT) : null),
		});
		parts.push({ cells: words(`${ageOf(session.lastSeen, now)} ago`, DIM), tail: true });
		parts.push({ cells: words(safe(session.id).slice(0, 8), DIM), tail: true });
	}
	return parts.filter((part) => part.cells.length > 0);
}

const FOLDER_MIN = 12;

/** A quarter ring of a rate window's share used: ◔ up to 25 %, ◑ to 50 %, ◕ to 75 %, ● past that. */
export function rateRing(percent: number): string {
	return "◔◑◕●"[Math.min(3, Math.max(0, Math.ceil(percent / 25) - 1))] ?? "◔";
}

/** The bottom groups with rate rings, unless the rings would push a figure off the rule; then the plain ones. */
function withRings(ringed: [Cell[], Cell[]], plain: [Cell[], Cell[]]): [Cell[], Cell[]] {
	const text = ([left, right]: [Cell[], Cell[]]): string =>
		`${left.map((cell) => cell.text).join("")}|${right.map((cell) => cell.text).join("")}`;
	return text(ringed).replace(/[◔◑◕●] /gu, "") === text(plain) ? ringed : plain;
}

interface Figure {
	readonly cells: readonly Cell[];
	/** The age and the id, which keep to the right end. */
	readonly tail?: boolean;
	/** A shorter form for `room` cells, or null. */
	readonly shrunk?: (room: number) => Cell[] | null;
	/** Left out where a later figure would have no place beside it. */
	readonly yields?: boolean;
}

/**
 * The figures left and right of the rule's open stretch, the last ones dropped until the rest fit. `gap` is the
 * stretch under the sun, kept clear of words; without one the two groups only may not touch.
 */
function bottomGroups(
	parts: readonly Figure[],
	width: number,
	gap: readonly [from: number, to: number] | null,
): [left: Cell[], right: Cell[]] {
	const line = (group: readonly Figure[]): Cell[] =>
		group.flatMap((part, index) => [...(index > 0 ? words(" · ", DIM) : []), ...part.cells]);
	// Edge, rule and a blank before the left group, a blank after it; the same at the right end.
	const leftRoom = (gap === null ? width - 3 : gap[0]) - 4;
	const left: Figure[] = [];
	let next = 0;
	for (let part = parts[next]; part !== undefined && part.tail !== true; part = parts[++next]) {
		const taken = left.length === 0 ? 0 : line(left).length + 3;
		if (taken + part.cells.length <= leftRoom) {
			left.push(part);
			continue;
		}
		const short = gap === null && left.length === 0 ? cut(part.cells, leftRoom) : part.shrunk?.(leftRoom - taken);
		if (short == null) break;
		left.push({ cells: short });
	}
	const shown = line(left);
	const start = gap === null ? shown.length + 6 : gap[1];
	const rest = next < parts.length && (gap !== null || parts[next]?.tail === true) ? parts.slice(next) : [];
	const room = width - 4 - start;
	while (rest.length > 0 && line(rest).length > room) {
		// A folder or branch with no room of its own goes before the age beside it does.
		const named = rest.filter((part) => part.tail !== true);
		const gone = named.length > 0 && line(named).length > room ? named.length - 1 : rest.length - 1;
		rest.splice(gone, 1);
	}
	if (parts.slice(next).some((part) => part.yields === true && !rest.includes(part))) {
		const firm = parts.filter((part) => part.yields !== true);
		const without = bottomGroups(firm, width, gap);
		if (without[0].length > shown.length) return without;
	}
	return [shown, line(rest)];
}

function titleOf(view: HudView): string {
	const { status } = view;
	if ((view.matches ?? 0) > 1) return "which session?";
	if (status === null || view.session === null) return "waiting for a LIT session";
	if (status.state === "ready") return "ready";
	const name = status.stack?.breadcrumb ?? status.mode ?? "lit";
	return safe(name).replace(/‖/gu, "||");
}

/** The state word at the right end of the title. */
function stateWord(view: HudView, look: Look): Cell[] {
	const { status } = view;
	const word = (text: string, color: Color): Cell[] => words(text, color, { bold: true });
	if (status === null || view.session === null) return word("WAITING", DIM);
	if (status.state === "ready") return word("READY", DIM);
	if (look === "done" || look === "lit") return word("DONE ✓", GREEN);
	if (look === "turn") return word("YOUR TURN", AMBER_INK);
	if (look === "rewind")
		return [..."REWIND <<"].flatMap((letter, index) => word(letter, mix(wheelAt(index / 9), WHITE, 0.35)));
	const current = stagesOf(status, look).find((cell) => cell.state === "current");
	if (status.look === "review" && (current === undefined || current.key === "review")) {
		const told = (status.reviewLanes ?? []).filter((lane) => lane === "pass" || lane === "fail").length;
		return word(status.reviewLanes ? `REVIEW ${told}/${status.reviewLanes.length}` : "REVIEW", ACCENT);
	}
	if (status.map?.waiting === true) return word("WAITING ON YOU", AMBER_INK);
	if (current?.label === "PAUSED") return word("PAUSED ||", DIM);
	const stage = (current?.word ?? "live").toUpperCase();
	return look === "work" ? word(`${stage} ●`, ACCENT) : word("IDLE", DIM);
}

function lineRow(parts: readonly Cell[], inner: number): Row {
	const drawn = ends(parts, [], inner);
	return { kind: "line", draw: () => drawn };
}

/** What to type, for a card with nothing running. */
function invitation(view: HudView, inner: number, docked: boolean): Row[] {
	const key = (text: string): Cell[] => words(text, ACCENT, { bold: true });
	const say = (text: string): Cell[] => words(text, DIM);
	const choose = (forms: readonly (readonly Cell[])[]): Row =>
		lineRow(forms.find((form) => form.length <= inner) ?? forms.at(-1) ?? [], inner);
	if ((view.matches ?? 0) > 1) {
		const wanted = safe(view.wanted ?? "");
		return [
			lineRow(
				[
					...key("--session "),
					...words(wanted, TEXT),
					...say(` matches ${view.matches} sessions; give more of the id`),
				],
				inner,
			),
		];
	}
	if (docked && view.status === null)
		return [choose([[...say("type "), ...key("lit <task>"), ...say(" in Codex to start")]])];
	if (view.session === null || view.status === null) {
		if (view.wanted !== null)
			return [lineRow([...say("waiting for session "), ...words(safe(view.wanted), TEXT, { bold: true })], inner)];
		return [
			choose([
				[...say("start "), ...key("codex"), ...say(" in a project and type "), ...key("lit <task>")],
				[...say("start "), ...key("codex"), ...say(", type "), ...key("lit <task>")],
			]),
		];
	}
	return [
		choose([
			[
				...say("no LIT skill in this thread yet · type "),
				...key("lit <task>"),
				...say(" to start one, or "),
				...key("lit now"),
				...say(" after a break"),
			],
			[...say("no LIT skill yet · type "), ...key("lit <task>"), ...say(" to start one")],
			[...say("type "), ...key("lit <task>"), ...say(" to start")],
		]),
	];
}

/** Rows kept when the window is lower than the card: the newest words first. */
const KEEP: Readonly<Record<Row["kind"], number>> = {
	detail: 0,
	line: 0,
	notice: 1,
	map: 2,
	thread: 3,
	skills: 4,
	fork: 5,
	blank: 6,
};

function keepRows(rows: readonly Row[], room: number): Row[] {
	const kept = new Set(
		rows
			.map((row, index) => ({ row, index }))
			.sort((a, b) => KEEP[a.row.kind] - KEEP[b.row.kind] || a.index - b.index)
			.slice(0, Math.max(0, room))
			.map(({ row }) => row),
	);
	return rows.filter((row) => kept.has(row));
}

/** The card and its scene, laid out once for this view and window. */
export function composeCard(view: HudView, options: CardOptions): HudCard {
	if (shouldHideCard(options.band ?? "always", view.status?.state ?? null)) {
		return { moving: false, paint: () => [] };
	}
	const width = Math.max(20, Math.min(CARD_MAX, Math.floor(options.width)));
	const inner = width - 4;
	const { caps, now } = options;
	const status = view.status;
	const look = lookOf(view.session === null ? null : status);
	const motion = options.motion ?? "full";
	const moving = motion === "full" && look === "work";
	const accentInk = options.accent !== undefined ? accentColor(options.accent) : ACCENT;
	const club = status?.club === true;
	const alert = view.unreadable.length > 0;
	const reviewing = look !== "done" && look !== "lit" && look !== "turn" ? (status?.reviewLanes ?? null) : null;

	const rows: Row[] = [];
	if (status !== null && view.session !== null && status.state !== "ready") {
		const stages = stagesOf(status, look);
		if (status.map !== null) {
			const form = TRACKS.map((shape) => track(stages, look, shape, caps));
			const fits = form.find((cells_) => cells_.length <= inner) ?? form.at(-1) ?? [];
			rows.push({ kind: "map", draw: (seconds) => ends(fits, laneDots(status, moving, seconds), inner) });
		} else if (status.threads && status.threads.laneCount > 0) {
			rows.push({ kind: "map", draw: (seconds) => ends(laneDots(status, moving, seconds), [], inner) });
		}
		// Half the row is the most a long tool's name takes from the task beside it.
		const half = Math.floor(inner / 2);
		const right = liveStep(status, moving, 0, half);
		const shown = right.length + 14 <= inner;
		const left = detail(status, look, caps, inner - (shown && right.length > 0 ? right.length + 2 : 0));
		if (left.length > 0 || right.length > 0) {
			rows.push({
				kind: "detail",
				draw: (seconds) => ends(left, shown ? liveStep(status, moving, seconds, half) : [], inner),
			});
		}
		rows.push(...threadRows(status, look, inner, caps));
	} else {
		rows.push(...invitation(view, inner, options.docked === true));
	}
	const notice = (mark: string, subject: string, text: string, color: Color): Row => {
		const drawn = ends(
			[...words(`▎${mark} `, color, { bold: true }), ...words(subject, color, { bold: true }), ...words(text, TEXT)],
			[],
			inner,
		);
		return { kind: "notice", draw: () => drawn };
	};
	if (alert) rows.push(notice("✗", "cannot read ", safe(view.unreadable.join(", ")), RED));
	if (status?.restart) rows.push(notice("!", safe(status.restart), " · restart Codex to load it", AMBER_INK));
	if (options.toast) rows.push(notice("·", "", safe(options.toast), accentInk));
	const skills = status === null || view.session === null ? null : skillsRow(status, look, inner, caps);
	if (skills !== null) rows.push(skills);

	const room = options.rows - 2;
	let body = rows.length > room ? keepRows(rows, options.rows === 2 ? 1 : room) : rows;
	const threads = (of: readonly Row[]): number => of.filter((row) => row.kind === "thread").length;
	const shownThreads = threads(body);
	if (status !== null && shownThreads > 0 && shownThreads < threads(rows)) {
		const short = threadRows(status, look, inner, caps, shownThreads);
		body = body.map((row) => (row.kind === "thread" ? (short.shift() ?? row) : row));
	}
	const blank: Row = { kind: "blank", draw: () => Array<Cell>(inner).fill(BLANK) };
	const wide = width >= SUN_MIN;
	if (wide && body.length === rows.length) {
		// The map and the detail line change length with every tool; the sun never depends on them, so the card
		// keeps its height while LIT works.
		for (let grow = 0; grow <= GROW_MAX && body.length + grow <= room; grow++) {
			const grown = [...body, ...Array<Row>(grow).fill(blank)];
			const top = grown.length - SUN_ROWS;
			const steady = grown.slice(Math.max(0, top)).every((row) => row.kind !== "map" && row.kind !== "detail");
			if (
				steady &&
				sunFits(
					grown.map((row) => row.draw(0)),
					top,
					inner,
				)
			) {
				body = grown;
				break;
			}
		}
	}
	if (options.docked === true && body.length < room) {
		body = [...body, ...Array<Row>(room - body.length).fill(blank)];
	}
	const layout = body.map((row) => row.draw(0));
	const top = body.length - SUN_ROWS;
	const palette = look === "turn" ? AMBER : DUSK;
	const wheel = look === "rewind" ? (x: number): Color => wheelAt(x / inner) : null;
	const sunset = wide ? layoutSunset(layout, top, inner, { palette, moving, dim: look === "quiet", wheel }) : null;

	const laneAt = (x: number): Color => {
		const lanes = reviewing ?? [];
		const index = Math.min(lanes.length - 1, Math.floor((x * lanes.length) / width));
		return Number.parseInt(laneColor(index, lanes[index] ?? "dim").slice(1), 16);
	};
	const frame = (x: number): Color => {
		// The last four cells share one colour, as the first four do, so a corner and its rule are one line.
		const share = (Math.floor(Math.min(x, width - 4) / 4) * 4) / width;
		if (alert) return RED;
		if (look === "rewind") return wheelAt(share);
		if (look === "turn") return along(AMBER.rule, share);
		if (look === "done") return along(LIT_GREEN, share);
		if (reviewing !== null) return laneAt(x);
		if (club) return along(CLUB_GOLD, share);
		const color = along(NEON, share);
		return look === "quiet" ? mix(color, FAINT, 0.45) : color;
	};
	const swept = (x: number, burst: number | null): Color => {
		if (burst === null) return frame(x);
		const near = Math.max(0, 1 - Math.abs(x / width - burst * 1.3) * 6);
		return mix(frame(x), along(WHEEL, (x / width + burst) % 1), near);
	};
	const edge = (text: string, x: number, burst: number | null): Cell => ({ text, fg: swept(x, burst) });

	const idleDock = options.docked === true && status === null;
	const word = idleDock ? words("READY", DIM, { bold: true }) : stateWord(view, look);
	const pillStops =
		look === "turn"
			? STATE_COLOURS.turn.pill
			: look === "done" || look === "lit"
				? STATE_COLOURS.done.pill
				: look === "rewind"
					? WHEEL.map((color) => mix(color, WHITE, 0.3))
					: club
						? CLUB_GOLD
						: undefined;
	const titleInk = options.light === true ? 0x1c2430 : accentInk;
	const nameColor = look === "quiet" ? TEXT : look === "turn" ? AMBER_INK : look === "rewind" ? TEXT : titleInk;
	const title = words(idleDock ? "ready" : titleOf(view), nameColor, { bold: true });
	const wordRoom = word.length + 4;
	const named = brandPill(caps, pillStops, options.version ?? null);
	const brand = 3 + named.length + 3 + 1 + 1 + title.length + wordRoom <= width ? named : brandPill(caps, pillStops);
	const fixed = 3 + brand.length + 3 + 1 + 1;
	const withWord = fixed + Math.min(title.length, 8) + wordRoom <= width;
	const shownTitle = cut(title, Math.max(0, width - fixed - (withWord ? wordRoom : 2)));
	const sunX = sunset === null ? 0 : sunset.middle + 2;
	const gap: [number, number] | null =
		sunset?.sun === true ? [sunLeft(inner) + 2, sunLeft(inner) + 2 + SUN_WIDTH] : null;
	const [bottom, heard] = withRings(
		bottomGroups(figures(view, look, now, caps, true), width, gap),
		bottomGroups(figures(view, look, now, caps, false), width, gap),
	);

	const topRow = (seconds: number, burst: number | null): Cell[] => {
		const row: Cell[] = ["╭", "─", " "].map((text, x) => edge(text, x, burst));
		row.push(...brand);
		if (shownTitle.length > 0) row.push(...words(" · ", DIM), ...shownTitle);
		row.push(BLANK);
		const tail = withWord ? word.length + 4 : 2;
		// While LIT works a soft light travels along the top rule.
		const head = moving ? ((seconds % 6) / 6) * (width + 24) - 8 : Number.NEGATIVE_INFINITY;
		while (row.length < width - tail) {
			const x = row.length;
			const behind = head - x;
			const glow = behind >= 0 && behind <= 12 ? 1 - behind / 12 : 0;
			row.push({
				text: "─",
				fg: glow > 0 ? mix(swept(x, burst), glow > 0.8 ? WHITE : 0xffb0d8, glow) : swept(x, burst),
			});
		}
		if (withWord) row.push(BLANK, ...word, BLANK);
		row.push(edge("─", width - 2, burst), edge("╮", width - 1, burst));
		return row;
	};
	const bottomRow = (seconds: number, burst: number | null): Cell[] => {
		const row: Cell[] = ["╰", "─"].map((text, x) => edge(text, x, burst));
		if (bottom.length > 0) row.push(BLANK, ...bottom, BLANK);
		const tail = heard.length > 0 ? heard.length + 4 : 2;
		while (row.length < width - tail) {
			const x = row.length;
			let color = swept(x, burst);
			// Under the sun the rule is water: rings of its light run outward along it.
			const at = Math.floor(x / 2) * 2;
			const near = sunset?.sun === true ? Math.max(0, 1 - Math.abs(at - sunX) / 26) : 0;
			if (near > 0 && look !== "rewind" && !alert && reviewing === null && look !== "done") {
				const ring = 0.5 + 0.5 * Math.sin(Math.abs(at - sunX) * 0.55 - seconds * 2.6);
				const light = near > 0.6 ? 0x7dcfff : 0x7aa2f7;
				const lit = mix(color, light, Math.min(1, near * (0.45 + 0.85 * ring)));
				color = look === "quiet" ? mix(lit, FAINT, 0.45) : lit;
			}
			row.push({ text: "─", fg: color });
		}
		if (heard.length > 0) row.push(BLANK, ...heard, BLANK);
		row.push(edge("─", width - 2, burst), edge("╯", width - 1, burst));
		return row;
	};

	// On a light ground the transparent-background text takes dark inks; painted scenery keeps its colours.
	const LIGHT_INK: ReadonlyMap<Color, Color> = new Map([
		[TEXT, 0x1c2430],
		[DIM, 0x59636e],
		[MUTED_INK, 0x4a5560],
		[WHITE, 0x1c2430],
	]);
	const onLight = (rows: Cell[][]): Cell[][] =>
		options.light === true
			? rows.map((row) =>
					row.map((cell) => {
						const ink = cell.bg === undefined && cell.fg !== undefined ? LIGHT_INK.get(cell.fg) : undefined;
						return ink === undefined ? cell : { ...cell, fg: ink };
					}),
				)
			: rows;

	const paint = (seconds: number, burst: number | null = null): Cell[][] => {
		const grid = body.map((row) => [...row.draw(seconds)]);
		sunset?.paint(grid, seconds, burst);
		const middle = grid.map((row) => [edge("│", 0, burst), BLANK, ...row, BLANK, edge("│", width - 1, burst)]);
		if (options.rows <= 1) return onLight([topRow(seconds, burst)]);
		if (options.rows === 2) return onLight([topRow(seconds, burst), ...middle.slice(0, 1)]);
		return onLight([topRow(seconds, burst), ...middle, bottomRow(seconds, burst)]);
	};
	return { moving, paint };
}
