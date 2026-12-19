// src/rewind-journey-render.ts — draws the journey (rewind-journey.ts) for `lit adhd recap`: five boxed sections in
// 100 columns (the route ✓━●┄○┄★ over a plan list, what runs, what waits on the user, the north star, one next step),
// a vertical route below that, the LIT colours on a terminal that allows them, ASCII glyphs for a terminal without
// UTF-8, and a markdown form for a chat reply. Code draws every line, so the model only copies it; `color` and
// `glyphs` wrap or swap characters that are already laid out and never change a line's width.

import { BRAND_STOPS, nearest256, toneInk } from "./brand-ink.js";
import { clean } from "./control-chars.js";
import { fit as clipToWidth, displayWidth } from "./hud.js";
import type { Journey, JourneyNext, JourneyStation } from "./rewind-journey.js";

const WIDE = 100;
const STALE_DAYS = 3;

export type Lang = "ko" | "en";
export type ColorDepth = "truecolor" | "256";
export type Glyphs = "unicode" | "ascii";

const known = (value: number | null | undefined): value is number =>
	typeof value === "number" && Number.isInteger(value) && value >= 0;
const flat = (text: string | null | undefined): string =>
	clean(text ?? "")
		.replace(/\s+/gu, " ")
		.trim();

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const sinceKo = (since: string): string =>
	since
		.replace(/^(\d+)d$/u, "$1일")
		.replace(/^(\d+)h$/u, "$1시간")
		.replace(/^(\d+)m$/u, "$1분");

interface Counts {
	readonly since: string;
	readonly finished: number;
	readonly nearly: number;
	readonly waiting: number;
}
interface NextWords {
	readonly skill: string | null;
	readonly stage: string | null;
	readonly title: string | null;
}

const KO = {
	where: "어디까지 왔나",
	whereShort: "어디까지",
	oneLine: "한 줄 요약",
	counts: ({ since, finished, nearly, waiting }: Counts): string =>
		`최근 ${sinceKo(since)}: 끝난 계획 ${finished}개 · 거의 끝(◐) ${nearly}개 · 나를 기다리는 것 ${waiting}건`,
	countsShort: ({ finished, nearly, waiting }: Counts): string =>
		`끝난 계획 ${finished}개 · ◐ ${nearly}개 · 기다리는 것 ${waiting}건`,
	road: "① 지나온 길 · 끝난 계획을 날짜순으로",
	next: "다음",
	star: "북극성",
	start: "출발",
	lanes: (n: number): string => `레인 ${n}개`,
	reports: (k: number, n: number): string => `보고서 ${k}/${n} 있음`,
	reportsShort: (k: number, n: number): string => `보고서 ${k}/${n}`,
	noGauge: "게이지 없음",
	nowTag: "(지금)",
	cancelledShort: (when: string): string => `(실행 ${when} 취소됨)`,
	omitted: (n: number): string => `…앞서 끝난 계획 ${n}개 더`,
	impossible: (reason: string): string => `◐ = 남은 줄은 모두 "할 수 없음" 기록: ${reason}`,
	noStations: "이 기간에 끝나거나 진행 중인 계획이 없어요",
	running: "② 지금 돌아가는 것 ●",
	waiting: "③ 나를 기다리는 것 ⏳",
	nowBox: "지금",
	self: (title: string): string => `● 이 세션: ${title}`,
	stage: (text: string): string => `  단계: ${text}`,
	other: (title: string): string => `● 다른 세션: ${title}`,
	run: (title: string, count: string): string => `● 실행 중: ${title}${count}`,
	lanesRun: (n: number, k: number): string => `● 레인 ${n}개 → 보고서 ${k}/${n} 있음`,
	lanesShort: (n: number, k: number): string => `● 레인 ${n}개: 보고서 ${k}/${n}`,
	cancelled: (title: string, when: string): string => `✕ ${when} 실행 취소: ${title}`,
	nothingRunning: "돌아가는 것 없음",
	push: (n: number): string => `⏳ push 허락 ${n}건 (하나씩 따로 yes)`,
	pushShort: (n: number): string => `push 허락 ${n}건`,
	commits: "커밋",
	session: (title: string): string => `⏳ 세션이 답을 기다려요: ${title}`,
	parked: (n: number, title: string): string => `⏳ 멈춘 단계 ${n}개: ${title} (lit approve / lit deny)`,
	parkedShort: (n: number): string => `멈춘 단계 ${n}개`,
	restart: (title: string): string => `⏳ 취소된 실행을 다시 시작할지: ${title}`,
	restartShort: (n: number): string => `취소된 실행 ${n}개`,
	asksShort: (n: number): string => `HANDOFF 질문 ${n}개`,
	sessionShort: (n: number): string => `답을 기다리는 세션 ${n}개`,
	cannot: "(push·출시는 내가 대신 못 하는 일)",
	nothingWaiting: "기다리는 것 없음",
	starTitle: "④ 북극성까지",
	starShort: "북극성까지",
	starLine: "북극성",
	met: "기준 통과 기록",
	metShort: "기준",
	metHint: "← 측정 줄이 체크된 기준",
	metUnknown: (n: number): string => `모름 — 측정 줄이 적히지 않은 기준 ${n}개`,
	road2: "로드맵 줄",
	road2Short: "줄",
	roadHint: "← 열린 계획 체크 줄 합",
	unknownTotal: "모름 — 총량 기록 없음",
	ticked: (row: string): string => `${row}번 줄 체크됨`,
	open: (row: string): string => `${row}번 줄 열림`,
	noRow: "측정 줄 없음",
	note: (row: string, date: string | null, text: string): string =>
		`${row}번 줄 마지막 메모${date === null ? "" : ` (${date})`}: "${text}"`,
	stale: (n: number, list: string): string => `${STALE_DAYS}일 넘게 손 안 댄 열린 계획 ${n}개: ${list}`,
	dropped: (n: number, list: string): string => `그만둔 계획 ${n}개: ${list}`,
	noStar: '북극성 기록 없음 — 계획에 "north star" 절도, HANDOFF에 north-star: 줄도 없어요',
	noStarShort: "북극성 기록 없음",
	remaining: (names: string): string => `남은 기준: ${names}`,
	roadStar: (k: number, n: number): string => `로드맵 ${k}/${n}`,
	metStar: (k: number, n: number): string => `기준 통과 기록 ${k}/${n}`,
	nextTitle: "⑤ 다음 한 걸음",
	nextShort: "다음 한 걸음",
	skipped: (s: number, n: number, to: number): string =>
		`(HANDOFF 다음 ${s}번은 이미 충족: 보고서 파일 ${n}개 있음 → ${to}번부터)`,
	noAuto: "저절로 실행되지 않아요.",
	type: (say: string): string => `"${say}"라고 입력하면 이어가요.`,
	wait: (n: number): string => `다른 세션 ${n}개가 작업 중: 끝날 때까지 기다리기`,
	elsewhere: (title: string | null): string =>
		`${title === null ? "다른 세션" : `다른 세션이 실행 중인 ${title}`}: 거기서 이어가기`,
	noNext: "기록된 다음 단계가 없어요",
	kinds: {
		"resume-frame": ({ skill, stage }: NextWords): string =>
			`멈춘 ${skill ?? "작업"}(${stage ?? "단계 모름"}) 이어가기`,
		"approve-boundary": ({ title }: NextWords): string => `${title ?? "실행 중인 계획"}의 멈춘 단계 승인 또는 거절`,
		"continue-work": ({ title }: NextWords): string => (title === null ? "열린 작업 계속하기" : `${title} 계속 실행`),
		"start-plan": ({ title }: NextWords): string => `start-work로 "${title ?? "열린 계획"}" 시작`,
	} as Readonly<Record<string, (words: NextWords) => string>>,
	unread: (list: string): string => `못 읽음: ${list}`,
	allRead: "모든 기록 읽음",
	window: (since: string): string => `기간: 최근 ${sinceKo(since)}`,
};
type Words = typeof KO;

const EN: Words = {
	where: "where you are",
	whereShort: "where",
	oneLine: "In one line",
	counts: ({ since, finished, nearly, waiting }) =>
		`Last ${since}: ${plural(finished, "plan", "plans")} finished · ${nearly} nearly (◐) · ${waiting} waiting on you`,
	countsShort: ({ finished, nearly, waiting }) => `${finished} finished · ◐ ${nearly} · ${waiting} waiting`,
	road: "① The road so far · finished plans by date",
	next: "next",
	star: "north star",
	start: "start",
	lanes: (n) => plural(n, "lane", "lanes"),
	reports: (k, n) => `reports ${k}/${n} present`,
	reportsShort: (k, n) => `reports ${k}/${n}`,
	noGauge: "no gauge",
	nowTag: "(now)",
	cancelledShort: (when) => `(run cancelled ${when})`,
	omitted: (n) => `…${plural(n, "earlier finished plan", "earlier finished plans")} not shown`,
	impossible: (reason) => `◐ = every row left is marked IMPOSSIBLE: ${reason}`,
	noStations: "No plan finished or running in this window",
	running: "② Running now ●",
	waiting: "③ Waiting on you ⏳",
	nowBox: "Now",
	self: (title) => `● This session: ${title}`,
	stage: (text) => `  step: ${text}`,
	other: (title) => `● Another session: ${title}`,
	run: (title, count) => `● Running: ${title}${count}`,
	lanesRun: (n, k) => `● ${plural(n, "lane", "lanes")} → reports ${k}/${n} present`,
	lanesShort: (n, k) => `● ${plural(n, "lane", "lanes")}: reports ${k}/${n}`,
	cancelled: (title, when) => `✕ run cancelled ${when}: ${title}`,
	nothingRunning: "Nothing running",
	push: (n) => `⏳ ${plural(n, "push", "pushes")} to allow (one yes each)`,
	pushShort: (n) => plural(n, "push", "pushes"),
	commits: "commits",
	session: (title) => `⏳ A session waits for your answer: ${title}`,
	parked: (n, title) => `⏳ ${plural(n, "parked step", "parked steps")}: ${title} (lit approve / lit deny)`,
	parkedShort: (n) => plural(n, "parked step", "parked steps"),
	restart: (title) => `⏳ Start the cancelled run again? ${title}`,
	restartShort: (n) => plural(n, "cancelled run", "cancelled runs"),
	asksShort: (n) => plural(n, "HANDOFF ask", "HANDOFF asks"),
	sessionShort: (n) => `${plural(n, "session asks", "sessions ask")} you`,
	cannot: "(pushes and releases are yours to run)",
	nothingWaiting: "Nothing waits on you",
	starTitle: "④ To the north star",
	starShort: "To the north star",
	starLine: "North star",
	met: "Bars with a pass",
	metShort: "bars",
	metHint: "← measuring row ticked",
	metUnknown: (n) => `unknown — ${plural(n, "bar names", "bars name")} no measuring row`,
	road2: "Roadmap rows",
	road2Short: "rows",
	roadHint: "← ticked rows of the open plans",
	unknownTotal: "unknown — no total on record",
	ticked: (row) => `row ${row} ticked`,
	open: (row) => `row ${row} open`,
	noRow: "no measuring row",
	note: (row, date, text) => `Last note on row ${row}${date === null ? "" : ` (${date})`}: "${text}"`,
	stale: (n, list) => `${plural(n, "open plan", "open plans")} untouched for ${STALE_DAYS}+ days: ${list}`,
	dropped: (n, list) => `${plural(n, "dropped plan", "dropped plans")}: ${list}`,
	noStar: 'No north star on record — no plan has a "north star" section and HANDOFF has no north-star: line',
	noStarShort: "No north star on record",
	remaining: (names) => `bars left: ${names}`,
	roadStar: (k, n) => `roadmap ${k}/${n}`,
	metStar: (k, n) => `bars passed ${k}/${n}`,
	nextTitle: "⑤ One next step",
	nextShort: "One next step",
	skipped: (s, n, to) =>
		`(HANDOFF next ${s} is already met: ${plural(n, "report file exists", "report files exist")} → from ${to})`,
	noAuto: "Nothing runs on its own.",
	type: (say) => `Type "${say}" to continue.`,
	wait: (n) => `${plural(n, "other session is", "other sessions are")} working: wait until done`,
	elsewhere: (title) =>
		`${title === null ? "Another session runs it" : `Another session runs ${title}`}: continue it there`,
	noNext: "No next step on record",
	kinds: {
		"resume-frame": ({ skill, stage }) => `Resume the paused ${skill ?? "work"} at ${stage ?? "an unknown stage"}`,
		"approve-boundary": ({ title }) => `Approve or deny the parked steps of ${title ?? "the running plan"}`,
		"continue-work": ({ title }) => (title === null ? "Keep going with the open work" : `Keep running ${title}`),
		"start-plan": ({ title }) => `Start ${title ?? "the open plan"} with start-work`,
	},
	unread: (list) => `Not read: ${list}`,
	allRead: "Every record read",
	window: (since) => `window: last ${since}`,
};

const wordsOf = (lang: Lang): Words => (lang === "ko" ? KO : EN);

// ── Layout helpers ───────────────────────────────────────────────────────────────────────────

const two = (n: number): string => String(n).padStart(2, "0");
const day = (ms: number | null): string =>
	ms !== null && Number.isFinite(ms) ? `${two(new Date(ms).getMonth() + 1)}-${two(new Date(ms).getDate())}` : "  ·  ";
const clock = (ms: number | null): string =>
	ms !== null && Number.isFinite(ms) ? `${two(new Date(ms).getHours())}:${two(new Date(ms).getMinutes())}` : "";
const padTo = (text: string, width: number): string => `${text}${" ".repeat(Math.max(0, width - displayWidth(text)))}`;
const padLeft = (text: string, width: number): string =>
	`${" ".repeat(Math.max(0, width - displayWidth(text)))}${text}`;
const clip = (text: string, width: number): string => clipToWidth(text, Math.max(1, width));
const fitTo = (text: string, width: number): string => padTo(clip(text, width), width);

// `█████░░░░░`: `cells` cells, floored, one cell for any progress and never full before the end.
function bar(done: number | null, total: number | null, cells: number): string | null {
	if (!known(done) || !known(total) || total === 0) return null;
	const k = Math.min(done, total);
	let filled = Math.floor((k * cells) / total);
	if (k > 0 && filled === 0) filled = 1;
	if (k < total && filled === cells) filled = cells - 1;
	return `${"█".repeat(filled)}${"░".repeat(cells - filled)}`;
}
const count = (done: number | null, total: number | null): string | null =>
	known(done) && known(total) && total > 0 ? `${done}/${total}` : null;

// Word wrap by display width; a word longer than a line is clipped. At most `max` lines.
function wrap(text: string, width: number, max = 3): string[] {
	const out: string[] = [];
	let current = "";
	for (const word of flat(text).split(" ").filter(Boolean)) {
		const joined = current === "" ? word : `${current} ${word}`;
		if (displayWidth(joined) <= width) current = joined;
		else {
			if (current !== "") out.push(current);
			current = clip(word, width);
		}
	}
	if (current !== "") out.push(current);
	if (out.length > max) {
		const kept = out.slice(0, max);
		kept[max - 1] = clip(`${kept[max - 1] ?? ""} ${out.slice(max).join(" ")}`, width);
		return kept;
	}
	return out.length > 0 ? out : [""];
}

// Whole items joined with " · ", as many per line as fit; the rest counted on the last line.
function pack(items: readonly string[], width: number, max: number): string[] {
	const lines: string[] = [];
	for (const [index, item] of items.entries()) {
		const last = lines.at(-1);
		const joined = last === undefined ? null : `${last} · ${item}`;
		if (joined !== null && displayWidth(joined) <= width) lines[lines.length - 1] = joined;
		else if (lines.length < max) lines.push(clip(item, width));
		else {
			lines[max - 1] = clip(`${lines[max - 1] ?? ""} …(+${items.length - index})`, width);
			break;
		}
	}
	return lines;
}

function boxTop(title: string, right: string | null, width: number, heavy = false): string {
	const [h, l, r] = heavy ? ["━", "┏", "┓"] : ["─", "╭", "╮"];
	let head = `${l}${h} ${title} `;
	let tail = right === null ? r : ` ${right} ${h}${r}`;
	if (displayWidth(head) + displayWidth(tail) + 1 > width) tail = r ?? "";
	if (displayWidth(head) + displayWidth(tail) + 1 > width) head = `${l}${h} ${clip(title, Math.max(1, width - 6))} `;
	return `${head}${(h ?? "").repeat(Math.max(0, width - displayWidth(head) - displayWidth(tail)))}${tail}`;
}
const boxBottom = (width: number, heavy = false): string =>
	heavy ? `┗${"━".repeat(width - 2)}┛` : `╰${"─".repeat(width - 2)}╯`;
const boxLine = (text: string, width: number, heavy = false): string => {
	const side = heavy ? "┃" : "│";
	return `${side} ${fitTo(text, width - 4)} ${side}`;
};
const box = (title: string, right: string | null, body: readonly string[], width: number, heavy = false): string[] => [
	boxTop(title, right, width, heavy),
	...body.map((line) => boxLine(line, width, heavy)),
	boxBottom(width, heavy),
];

const GLYPH: Readonly<Record<StationMark, string>> = { done: "✓", impossible: "◐", now: "●", next: "○" };
type StationMark = JourneyStation["mark"];
interface Named {
	readonly title: string | null;
	readonly summaryKo: string | null;
}
const nameIn = (item: Named, lang: Lang): string =>
	lang === "ko" && item.summaryKo !== null ? item.summaryKo : (item.title ?? "unknown");
const stationTitle = (station: JourneyStation, w: Words, lang: Lang): string =>
	station.kind === "lanes" ? w.lanes(station.lanes ?? 0) : nameIn(station, lang);

// The step in the heavy frame and what to type, from the journey's `next`.
function stepLines(next: JourneyNext, w: Words): { text: string; tail: string; skipped: string | null } {
	const skipped = (
		item: { readonly step: number; readonly reports: number } | null,
		to: number | null,
	): string | null => (item === null || to === null ? null : w.skipped(item.step, item.reports, to));
	if (next.source === "ladder") {
		const describe = w.kinds[next.kind];
		return {
			text:
				describe === undefined ? w.noNext : describe({ skill: next.skill, stage: next.stage, title: next.title }),
			tail: next.say === null ? w.noAuto : w.type(next.say),
			skipped: null,
		};
	}
	if (next.source === "wait") return { text: w.wait(next.lanes), tail: w.noAuto, skipped: null };
	if (next.source === "elsewhere") return { text: w.elsewhere(next.title), tail: w.noAuto, skipped: null };
	if (next.source === "handoff") return { text: next.text, tail: w.noAuto, skipped: skipped(next.skipped, next.step) };
	return { text: w.noNext, tail: w.noAuto, skipped: null };
}

interface Tagged {
	readonly text: string;
	readonly tag: string;
	readonly split?: number;
}
const tagged = (tag: string, lines: readonly string[], extra: { split?: number } = {}): Tagged[] =>
	lines.map((text) => ({ text, tag, ...extra }));

function header(journey: Journey, w: Words, width: number, short: boolean): string[] {
	const at = Date.parse(journey.generatedAt);
	const right = short ? `${day(at)} ${clock(at)}` : `${journey.folder} · ${day(at)} ${clock(at)}`;
	const inner = width - 4;
	const counts = (short ? w.countsShort : w.counts)({ since: journey.since, ...journey.summary });
	const body: string[] = [];
	if (short) {
		if (journey.summary.title !== null) body.push(...wrap(journey.summary.title, inner, 2));
		body.push(...wrap(counts, inner, 2));
	} else {
		const label = `${w.oneLine}  `;
		const indent = " ".repeat(displayWidth(label));
		const lines = [
			...(journey.summary.title === null ? [] : wrap(journey.summary.title, inner - displayWidth(label), 2)),
			...wrap(counts, inner - displayWidth(label), 2),
		];
		lines.forEach((line, index) => {
			body.push(`${index > 0 ? indent : label}${line}`);
		});
	}
	return box(`🔥 LIT · lit adhd · ${short ? w.whereShort : w.where}`, right, body, width);
}

function footer(journey: Journey, w: Words, width: number): string[] {
	const parts = [journey.unread.length > 0 ? w.unread(journey.unread.join(", ")) : w.allRead, w.window(journey.since)];
	return [clip(`  ${parts.join(" · ")}`, width)];
}

// ── 100 columns ──────────────────────────────────────────────────────────────────────────────

/** The route line, the station numbers under it and the dates under those. */
function routeLines(stations: readonly JourneyStation[], w: Words, inner: number): string[] {
	const n = stations.length;
	const seg = Math.max(2, Math.min(10, Math.floor((inner - 2) / n)));
	let route = "";
	for (const [index, station] of stations.entries()) {
		const following = stations[index + 1];
		const solid =
			following !== undefined &&
			following.mark !== "next" &&
			station.mark !== "next" &&
			!(station.mark === "now" && following.mark !== "now");
		route += GLYPH[station.mark] + (solid ? "━" : "┄").repeat(seg - 1);
	}
	route += "★";
	const place = (labels: readonly string[]): string => {
		let out = "";
		for (const [index, label] of labels.entries()) {
			const at = index * seg;
			if (label === "" || displayWidth(out) > at || (index < labels.length - 1 && displayWidth(label) >= seg))
				continue;
			out = `${padTo(out, at)}${label}`;
		}
		return out;
	};
	const numbers = place([...stations.map((_, index) => String(index + 1)), ""]);
	const dates = place([...stations.map((station) => (station.mark === "next" ? w.next : day(station.atMs))), w.star]);
	return [route, numbers, ...(seg >= 7 ? [dates] : [])];
}

function roadBox(journey: Journey, w: Words, lang: Lang, width: number): string[] {
	const inner = width - 4;
	const stations = journey.stations;
	if (stations.length === 0) return box(w.road, null, [w.noStations], width);
	const body = [...routeLines(stations, w, inner), ""];
	const indexWidth = String(stations.length).length;
	const right = (station: JourneyStation): string => {
		if (station.kind === "lanes") return `${w.reports(station.reports ?? 0, station.lanes ?? 0)} · ${w.noGauge}`;
		const k = count(station.done, station.total);
		return k === null
			? `${padLeft("·", 7)}  ${w.noGauge}`
			: `${padLeft(k, 7)}  ${bar(station.done, station.total, 10)}`;
	};
	const rightWidth = Math.max(19, ...stations.map((station) => displayWidth(right(station))));
	for (const [index, station] of stations.entries()) {
		const left = `${padLeft(String(index + 1), indexWidth)} ${GLYPH[station.mark]} ${padTo(station.mark === "next" ? w.next : day(station.atMs), 5)}  `;
		const titleWidth = inner - displayWidth(left) - rightWidth - 2;
		body.push(`${left}${fitTo(stationTitle(station, w, lang), titleWidth)}  ${right(station)}`);
	}
	if (journey.stationsOmitted > 0) body.push(w.omitted(journey.stationsOmitted));
	const impossible = stations.find((station) => station.impossible !== undefined);
	if (impossible?.impossible !== undefined) body.push("", ...wrap(w.impossible(impossible.impossible), inner, 2));
	return box(w.road, null, body, width);
}

function runningLines(journey: Journey, w: Words, lang: Lang, inner: number): string[] {
	const out: string[] = [];
	const { running } = journey;
	if (running.self !== null) {
		out.push(clip(w.self(running.self.title), inner));
		const stage = [running.self.skill, running.self.stage].filter(Boolean).join(" · ");
		if (stage !== "") out.push(w.stage(stage));
	}
	for (const title of running.sessions) out.push(clip(w.other(title), inner));
	for (const run of running.runs) {
		const k = count(run.done, run.total);
		out.push(clip(w.run(nameIn(run, lang), k === null ? "" : ` ${k}`), inner));
	}
	if (running.lanes !== null) {
		out.push(w.lanesRun(running.lanes.total, running.lanes.reports));
		out.push(
			...pack(
				running.lanes.names.map((name) => clip(flat(name), 26)),
				inner - 2,
				3,
			).map((line) => `  ${line}`),
		);
	}
	for (const run of running.cancelled)
		out.push(
			...wrap(w.cancelled(run.title, `${day(run.atMs)} ${clock(run.atMs)}`), inner - 2, 2).map((line, index) =>
				index > 0 ? `  ${line}` : line,
			),
		);
	return out.length > 0 ? out : [w.nothingRunning];
}

const indented = (lines: readonly string[]): string[] => lines.map((line, index) => (index > 0 ? `   ${line}` : line));

function waitingLines(journey: Journey, w: Words, inner: number): string[] {
	const out: string[] = [];
	const { waiting } = journey;
	if (waiting.pushes.length > 0) {
		out.push(w.push(waiting.pushes.length));
		out.push(
			...wrap(
				`${waiting.pushes.map((item) => `${item.name} ${item.ahead}`).join(" · ")} ${w.commits}`,
				inner - 3,
				3,
			).map((line) => `   ${line}`),
		);
	}
	for (const session of waiting.sessions) {
		out.push(clip(w.session(session.title), inner));
		if (session.question !== null) out.push(clip(`   “${session.question}”`, inner));
	}
	for (const item of waiting.parked) out.push(...indented(wrap(w.parked(item.count, item.title), inner - 3, 2)));
	for (const ask of waiting.asks) out.push(...indented(wrap(`⏳ ${ask}`, inner - 3, 2)));
	for (const run of waiting.restarts) out.push(...indented(wrap(w.restart(run.title), inner - 3, 2)));
	if (out.length === 0) return [w.nothingWaiting];
	if (waiting.pushes.length > 0) out.push("", w.cannot);
	return out;
}

function twoPanels(
	leftTitle: string,
	left: readonly string[],
	rightTitle: string,
	right: readonly string[],
	width: number,
): string[] {
	const leftInner = Math.floor((width - 7) / 2);
	const rightInner = width - 7 - leftInner;
	const top = (title: string, inner: number, corner: string): string => {
		const head = `─ ${clip(title, inner - 2)} `;
		return `${head}${"─".repeat(Math.max(0, inner + 2 - displayWidth(head)))}${corner}`;
	};
	const rows = Math.max(left.length, right.length);
	const lines = [`╭${top(leftTitle, leftInner, "┬")}${top(rightTitle, rightInner, "╮")}`];
	for (let index = 0; index < rows; index += 1)
		lines.push(`│ ${fitTo(left[index] ?? "", leftInner)} │ ${fitTo(right[index] ?? "", rightInner)} │`);
	lines.push(`╰${"─".repeat(leftInner + 2)}┴${"─".repeat(rightInner + 2)}╯`);
	return lines;
}

const labelWidth = (w: Words): number => Math.max(displayWidth(w.met), displayWidth(w.road2));

function metGaugeLine(star: NonNullable<Journey["northStar"]>, w: Words, cells: number, short: boolean): string {
	const label = short ? padTo(w.metShort, 5) : padTo(w.met, labelWidth(w));
	const gap = short ? "" : " ";
	if (!star.known)
		return `${label} ${gap}${w.metUnknown(star.measures.filter((measure) => measure.met === null).length)}`;
	const text = `${star.met}/${star.total}`;
	return `${label} ${gap}${bar(star.met, star.total, cells)}  ${short ? text : `${padTo(text, 13)}${w.metHint}`}`;
}

function roadGaugeLine(road: Journey["roadmap"], w: Words, cells: number, short: boolean): string {
	const label = short ? padTo(w.road2Short, 5) : padTo(w.road2, labelWidth(w));
	const gap = short ? "" : " ";
	const k = count(road.done, road.total);
	if (k === null || road.done === null || road.total === null) return `${label} ${gap}${w.unknownTotal}`;
	const text = `${k} (${Math.floor((road.done * 100) / road.total)}%)`;
	return `${label} ${gap}${bar(road.done, road.total, cells)}  ${short ? text : `${padTo(text, 13)}${w.roadHint}`}`;
}

const staleList = (journey: Journey): string =>
	journey.stalePlans
		.map((plan) => `${plan.name}${count(plan.done, plan.total) === null ? "" : ` ${count(plan.done, plan.total)}`}`)
		.join(" · ");

function starBox(journey: Journey, w: Words, width: number): string[] {
	const inner = width - 4;
	const star = journey.northStar;
	const body: string[] = [];
	if (star !== null) {
		const sentence = star.measures
			.map((measure) => [measure.name, measure.bar].filter(Boolean).join(" "))
			.join(" · ");
		const label = `${w.starLine}: `;
		wrap(sentence, inner - displayWidth(label), 2).forEach((line, index) => {
			body.push(`${index > 0 ? " ".repeat(displayWidth(label)) : label}${line}`);
		});
		body.push("", metGaugeLine(star, w, 30, false), roadGaugeLine(journey.roadmap, w, 30, false), "");
		const nameWidth = Math.floor((inner - 2) / 2) - 4 - 16;
		const cells = star.measures.map((measure) => {
			const mark = measure.met === true ? "✓" : measure.met === false ? "○" : "?";
			const row = measure.row ?? "";
			const state = measure.met === true ? w.ticked(row) : measure.met === false ? w.open(row) : w.noRow;
			return `${mark} ${fitTo(measure.name, nameWidth)} ${state}`;
		});
		const half = Math.ceil(cells.length / 2);
		const column = Math.floor((inner - 2) / 2);
		for (let index = 0; index < half; index += 1) {
			const second = cells[half + index];
			body.push(
				`  ${fitTo(cells[index] ?? "", column - 2)}${second === undefined ? "" : `  ${clip(second, column - 2)}`}`,
			);
		}
		for (const note of star.notes)
			body.push(clip(`  ${w.note(note.row, note.date === null ? null : note.date.slice(5), note.text)}`, inner));
	} else {
		body.push(...wrap(w.noStar, inner, 2), "", roadGaugeLine(journey.roadmap, w, 30, false));
	}
	if (journey.stalePlans.length > 0)
		wrap(w.stale(journey.stalePlans.length, staleList(journey)), inner - 4, 3).forEach((line, index) => {
			body.push(`${index > 0 ? "    " : "  "}${line}`);
		});
	if (journey.dropped.length > 0)
		wrap(
			w.dropped(journey.dropped.length, journey.dropped.map((plan) => plan.title).join(" · ")),
			inner - 4,
			2,
		).forEach((line, index) => {
			body.push(`${index > 0 ? "    " : "  "}${line}`);
		});
	return box(star === null ? w.starTitle : `${w.starTitle} · ${star.title}`, null, body, width);
}

function nextBox(journey: Journey, w: Words, width: number, short: boolean): string[] {
	const inner = width - 4;
	const step = stepLines(journey.next, w);
	const body = wrap(step.text, inner - 2, short ? 2 : 3).map((line, index) => `${index > 0 ? "  " : "▶ "}${line}`);
	if (step.skipped !== null && !short) body.push(...wrap(step.skipped, inner - 2, 2).map((line) => `  ${line}`));
	body.push(`  ${step.tail}`);
	return box(short ? w.nextShort : w.nextTitle, null, body, width, true);
}

const PANEL_SPLIT = 2 + Math.floor((WIDE - 7) / 2) + 1;

function renderWide(journey: Journey, w: Words, lang: Lang): Tagged[] {
	const width = WIDE;
	const leftInner = Math.floor((width - 7) / 2);
	return [
		...tagged("header", header(journey, w, width, false)),
		...tagged("road", roadBox(journey, w, lang, width)),
		...tagged(
			"panels",
			twoPanels(
				w.running,
				runningLines(journey, w, lang, leftInner),
				w.waiting,
				waitingLines(journey, w, width - 7 - leftInner),
				width,
			),
			{ split: PANEL_SPLIT },
		),
		...tagged("star", starBox(journey, w, width)),
		...tagged("next", nextBox(journey, w, width, false)),
		...tagged("footer", footer(journey, w, width)),
	];
}

// ── Narrower: the route turns vertical ───────────────────────────────────────────────────────

function renderNarrow(journey: Journey, w: Words, lang: Lang, width: number): Tagged[] {
	const out: Tagged[] = [...tagged("header", header(journey, w, width, true))];
	const road: string[] = [];
	const star = journey.northStar;
	const roadmap = journey.roadmap;
	if (journey.stations.length > 0) {
		road.push(` ${w.start}`);
		for (const [index, station] of journey.stations.entries()) {
			const k = count(station.done, station.total);
			const right =
				station.kind === "lanes"
					? w.reportsShort(station.reports ?? 0, station.lanes ?? 0)
					: k === null
						? ""
						: `${padLeft(k, 5)} ${bar(station.done, station.total, 8)}`;
			const left = `  ${GLYPH[station.mark]} ${padTo(station.mark === "next" ? w.next : day(station.atMs), 5)}  `;
			const title = `${stationTitle(station, w, lang)}${station.mark === "now" ? ` ${w.nowTag}` : ""}`;
			const titleWidth = width - displayWidth(left) - displayWidth(right) - 1;
			road.push(right === "" ? clip(`${left}${title}`, width) : `${left}${fitTo(title, titleWidth)} ${right}`);
			if (station.cancelledAtMs !== undefined)
				road.push(clip(`  ┆        ${w.cancelledShort(clock(station.cancelledAtMs))}`, width));
			const following = journey.stations[index + 1];
			// Solid up to what runs now, dotted from there to the star.
			const solid =
				following !== undefined &&
				following.mark !== "next" &&
				station.mark !== "next" &&
				!(station.mark === "now" && following.mark !== "now");
			if (following !== undefined || station.cancelledAtMs === undefined) road.push(`  ${solid ? "│" : "┆"}`);
		}
		const met = star?.known === true ? w.metStar(star.met, star.total) : null;
		const roadText =
			count(roadmap.done, roadmap.total) === null ? null : w.roadStar(roadmap.done ?? 0, roadmap.total ?? 0);
		const joined = (first: string | null, second: string | null): string =>
			[first, second].filter(Boolean).join(" · ");
		const tail = star === null ? joined(w.noStarShort, roadText) : joined(met, roadText) || w.noStarShort;
		road.push(clip(`  ★ ${w.star}  ${tail}`, width));
	} else {
		road.push(` ${w.noStations}`);
	}
	out.push(...tagged("vroute", road));
	const inner = width - 4;
	const now: string[] = [];
	const { running, waiting } = journey;
	if (running.self !== null)
		now.push(
			clip(`${w.self(running.self.title)}${running.self.stage === null ? "" : ` (${running.self.stage})`}`, inner),
		);
	for (const title of running.sessions.slice(0, 1)) now.push(clip(w.other(title), inner));
	for (const run of running.runs) {
		const k = count(run.done, run.total);
		now.push(clip(w.run(nameIn(run, lang), k === null ? "" : ` ${k}`), inner));
	}
	if (running.lanes !== null) now.push(w.lanesShort(running.lanes.total, running.lanes.reports));
	for (const run of running.cancelled.slice(0, 1)) now.push(clip(w.cancelled(run.title, clock(run.atMs)), inner));
	const asks = [
		waiting.pushes.length > 0 ? w.pushShort(waiting.pushes.length) : null,
		waiting.sessions.length > 0 ? w.sessionShort(waiting.sessions.length) : null,
		waiting.parked.length > 0 ? w.parkedShort(waiting.parked.reduce((sum, item) => sum + item.count, 0)) : null,
		waiting.asks.length > 0 ? w.asksShort(waiting.asks.length) : null,
		waiting.restarts.length > 0 ? w.restartShort(waiting.restarts.length) : null,
	].filter((item): item is string => item !== null);
	if (asks.length > 0) now.push(...indented(wrap(`⏳ ${asks.join(" · ")}`, inner - 3, 3)));
	out.push(...tagged("now", box(w.nowBox, null, now.length > 0 ? now : [w.nothingRunning, w.nothingWaiting], width)));
	const cells = Math.max(4, Math.min(20, width - 30));
	const starBody: string[] = [];
	if (star !== null) {
		const metLine = metGaugeLine(star, w, cells, true);
		const passed = star.measures
			.filter((measure) => measure.met === true)
			.map((measure) => `${clip(measure.name, 14)} ✓`)
			.join(" ");
		starBody.push(clip(displayWidth(`${metLine}  ${passed}`) <= inner ? `${metLine}  ${passed}` : metLine, inner));
		starBody.push(roadGaugeLine(roadmap, w, cells, true));
		const left = star.measures.filter((measure) => measure.met !== true);
		if (left.length > 0)
			starBody.push(...wrap(w.remaining(left.map((measure) => measure.name).join(" · ")), inner, 2));
	} else {
		starBody.push(w.noStarShort, roadGaugeLine(roadmap, w, cells, true));
	}
	out.push(...tagged("star", box(w.starShort, null, starBody, width)));
	out.push(...tagged("next", nextBox(journey, w, width, true)));
	out.push(...tagged("footer", footer(journey, w, width)));
	return out;
}

// ── Colour: the LIT look (Tokyo Night, the HUD's pill) ───────────────────────────────────────

type Rgb = readonly [number, number, number];
const TN = {
	cyan: [125, 207, 255],
	blue: [122, 162, 247],
	magenta: [187, 154, 247],
	red: [247, 118, 142],
	green: [158, 206, 106],
	amber: [224, 175, 104],
	orange: [255, 158, 100],
	yellow: [255, 215, 95],
	ink: [192, 202, 245],
	dim: [86, 95, 137],
	faint: [59, 66, 97],
} as const satisfies Record<string, Rgb>;
const SECTION: Readonly<Record<string, Rgb>> = {
	header: TN.magenta,
	road: TN.cyan,
	star: TN.amber,
	now: TN.blue,
	footer: TN.dim,
};
const rgbOf = (color: number): Rgb => [(color >> 16) & 255, (color >> 8) & 255, color & 255];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => {
	const share = Math.max(0, Math.min(1, t));
	return [0, 1, 2].map((at) => Math.round((a[at] ?? 0) + ((b[at] ?? 0) - (a[at] ?? 0)) * share)) as unknown as Rgb;
};
/** A point on the brand pill's cyan → blue → magenta → red gradient. */
function pillStop(t: number): Rgb {
	const at = Math.max(0, Math.min(1, t)) * (BRAND_STOPS.length - 1);
	const index = Math.min(BRAND_STOPS.length - 2, Math.floor(at));
	return mix(rgbOf(BRAND_STOPS[index] ?? 0), rgbOf(BRAND_STOPS[index + 1] ?? 0), at - index);
}
const FRAME = /[╭╮╰╯─│┬┴┏┓┗┛━┃]/u;
const OPENING = /^[╭╰┏┗]/u;

interface Style {
	bold?: boolean;
	fg?: Rgb;
	bg?: Rgb;
}

function sgr(style: Style, depth: ColorDepth): string {
	const codes: string[] = [];
	if (style.bold === true) codes.push("1");
	const colour = (rgb: Rgb, base: number): string =>
		depth === "truecolor" ? `${base};2;${rgb.join(";")}` : `${base};5;${nearest256(rgb[0], rgb[1], rgb[2])}`;
	if (style.fg !== undefined) codes.push(colour(style.fg, 38));
	if (style.bg !== undefined) codes.push(colour(style.bg, 48));
	return codes.length > 0 ? `\x1b[${codes.join(";")}m` : "";
}

// Character index ranges of every match of `pattern` in `chars` (an array of code points).
function spans(chars: readonly string[], pattern: RegExp): [number, number][] {
	const text = chars.join("");
	const out: [number, number][] = [];
	for (const match of text.matchAll(pattern)) {
		const start = [...text.slice(0, match.index)].length;
		out.push([start, start + [...match[0]].length]);
	}
	return out;
}

function emit(chars: readonly string[], styles: readonly (Style | undefined)[], depth: ColorDepth): string {
	let out = "";
	let run = "";
	let current = "";
	const flush = (): void => {
		if (run !== "") out += current === "" ? run : `${current}${run}\x1b[0m`;
		run = "";
	};
	chars.forEach((ch, index) => {
		const style = styles[index];
		const code = ch === " " && style?.bg === undefined ? "" : style === undefined ? "" : sgr(style, depth);
		if (code !== current) {
			flush();
			current = code;
		}
		run += ch;
	});
	flush();
	return out;
}

/** One laid-out line in the LIT colours: escapes wrap whole characters and never change the text. */
function paintLine({ text, tag, split }: Tagged, width: number, depth: ColorDepth): string {
	const chars = [...text];
	const styles: (Style | undefined)[] = chars.map(() => undefined);
	const cols: number[] = [];
	let col = 0;
	for (const ch of chars) {
		cols.push(col);
		col += displayWidth(ch);
	}
	const set = (index: number, style: Style): void => {
		styles[index] = { ...(styles[index] ?? {}), ...style };
	};
	const range = ([from, to]: readonly [number, number], style: Style): void => {
		for (let index = from; index < to; index += 1) set(index, style);
	};
	if (tag === "footer") {
		chars.forEach((_, index) => {
			set(index, { fg: TN.dim });
		});
		return emit(chars, styles, depth);
	}
	const sectionColour = (index: number): Rgb => {
		if (tag === "panels") return (cols[index] ?? 0) < (split ?? 0) ? TN.blue : TN.orange;
		if (tag === "next" || tag === "header") return pillStop(Math.min(1, (cols[index] ?? 0) / Math.max(1, width - 1)));
		return SECTION[tag] ?? TN.cyan;
	};
	const frameIndex = new Set<number>();
	if (OPENING.test(text)) {
		chars.forEach((ch, index) => {
			if (FRAME.test(ch)) frameIndex.add(index);
		});
	} else if (/^[│┃]/u.test(text)) {
		frameIndex.add(0);
		frameIndex.add(chars.length - 1);
		if (tag === "panels")
			chars.forEach((ch, index) => {
				if (ch === "│" && cols[index] === split) frameIndex.add(index);
			});
	}
	const isBody = (index: number): boolean => !frameIndex.has(index);
	// Content first, then the frame over it.
	if (/^[╭┏]/u.test(text)) {
		// Titles: bold in their section's colour; the header's `🔥 LIT` is the HUD pill.
		for (const [from, to] of spans(chars, /[─━] [^─━]+? (?=[─━])/gu))
			range([from + 2, to - 1], { bold: true, fg: sectionColour(from + 2) });
		const pill = spans(chars, / 🔥 LIT /gu)[0];
		if (pill !== undefined) {
			const n = pill[1] - pill[0];
			for (let index = pill[0]; index < pill[1]; index += 1) {
				const bg = pillStop((index - pill[0]) / Math.max(1, n - 1));
				const fill = (bg[0] << 16) | (bg[1] << 8) | bg[2];
				set(index, { bold: true, bg, fg: rgbOf(toneInk(fill, 0.4)) });
			}
		}
		for (const span of spans(chars, /\d\d-\d\d \d\d:\d\d/gu)) range(span, { bold: false, fg: TN.dim });
	} else {
		// The route: the finished part a green→cyan gradient, now bright, the future dim, the star amber.
		const route = /[✓◐●○][━┄]/u.test(text) && text.includes("★") ? spans(chars, /[✓◐●○━┄★]+/gu)[0] : undefined;
		if (route !== undefined) {
			const nowAt = chars.findIndex((ch, index) => index >= route[0] && (ch === "●" || ch === "○"));
			const end = nowAt < 0 ? route[1] : nowAt;
			for (let index = route[0]; index < route[1]; index += 1) {
				const ch = chars[index];
				if (index < end)
					set(index, {
						fg: mix(TN.green, TN.cyan, (index - route[0]) / Math.max(1, end - route[0])),
						bold: ch !== "━",
					});
				else if (ch === "●") set(index, { bold: true, fg: TN.yellow });
				else if (ch === "★") set(index, { bold: true, fg: TN.amber });
				else set(index, { fg: TN.faint });
			}
		} else {
			chars.forEach((ch, index) => {
				if (!isBody(index)) return;
				if (ch === "✓") set(index, { bold: true, fg: TN.green });
				else if (ch === "◐") set(index, { bold: true, fg: TN.amber });
				else if (ch === "●") set(index, { bold: true, fg: TN.yellow });
				else if (ch === "★") set(index, { bold: true, fg: TN.amber });
				else if (ch === "○") set(index, { fg: TN.dim });
				else if (ch === "┄" || ch === "┆" || ch === "░") set(index, { fg: TN.faint });
				else if (ch === "│" && tag === "vroute") set(index, { fg: TN.green });
				else if (ch === "▶") set(index, { bold: true, fg: TN.red });
			});
			// A waiting item or a cancel colours its whole cell.
			for (const [glyphChar, colour] of [
				["⏳", TN.orange],
				["✕", TN.red],
			] as const) {
				chars.forEach((ch, index) => {
					if (ch !== glyphChar) return;
					let end = index;
					while (end < chars.length && isBody(end)) end += 1;
					range([index, end], { fg: colour });
					set(index, { bold: true });
				});
			}
			// Gauge fills: one gradient per run.
			for (const [from, to] of spans(chars, /█+/gu))
				for (let index = from; index < to; index += 1)
					set(index, { fg: mix(TN.green, TN.cyan, (index - from) / Math.max(1, to - from - 1)) });
			for (const span of spans(chars, /\d+\/\d+(?: \(\d+%\))?/gu)) range(span, { bold: true, fg: TN.ink });
			for (const span of spans(chars, /(?<![\d/-])\d\d-\d\d(?: \d\d:\d\d)?(?![\d/-])/gu))
				range(span, { fg: TN.dim });
			for (const span of spans(chars, /← [^│┃]*/gu)) range(span, { fg: TN.dim });
		}
	}
	for (const index of frameIndex) set(index, { fg: sectionColour(index), bold: false });
	return emit(chars, styles, depth);
}

// ── ASCII: for terminals without UTF-8, every glyph keeps its width ─────────────────────────

const ASCII = new Map<string, string>(
	Object.entries({
		"✓": "v",
		"◐": "~",
		"●": "*",
		"○": "o",
		"★": "*",
		"━": "=",
		"┄": ".",
		"█": "#",
		"░": ".",
		"✕": "x",
		"▶": ">",
		"┆": ":",
		"╭": "+",
		"╮": "+",
		"╰": "+",
		"╯": "+",
		"┬": "+",
		"┴": "+",
		"┏": "+",
		"┓": "+",
		"┗": "+",
		"┛": "+",
		"─": "-",
		"│": "|",
		"┃": "|",
		"①": "1",
		"②": "2",
		"③": "3",
		"④": "4",
		"⑤": "5",
		"←": "<",
		"→": ">",
		"…": ".",
		"·": "-",
		"≤": "<",
		"≥": ">",
		"“": '"',
		"”": '"',
		"‘": "'",
		"’": "'",
		"—": "-",
		"–": "-",
		"⏳": "! ",
		"🔥": "**",
	}),
);

function toAscii(text: string): string {
	return [...text]
		.map((ch) => {
			const mapped = ASCII.get(ch);
			if (mapped !== undefined) return mapped;
			if ((ch.codePointAt(0) ?? 0) < 0x80 || /\p{Script=Hangul}/u.test(ch)) return ch;
			return "?".repeat(displayWidth(ch));
		})
		.join("");
}

export interface RenderOptions {
	readonly lang?: Lang;
	/** The terminal's width: 100 columns or more draws the 100-column map, anything narrower the vertical route. */
	readonly width?: number;
	readonly color?: boolean;
	readonly depth?: ColorDepth;
	readonly glyphs?: Glyphs;
}

/**
 * The journey as text. No line is wider than `width`. `color` adds the LIT colours (`depth` `truecolor` or `256`) as
 * escapes around laid-out characters only; `glyphs: "ascii"` swaps every box and status glyph for ASCII of the same width.
 */
export function renderJourney(journey: Journey, options: RenderOptions = {}): string {
	const { lang = "ko", color = false, depth = "truecolor", glyphs = "unicode" } = options;
	const w = wordsOf(lang);
	const columns = Number.isInteger(options.width) && (options.width ?? 0) > 0 ? (options.width ?? WIDE) : WIDE;
	const drawn = Math.min(columns, WIDE);
	const lines = (columns >= WIDE ? renderWide(journey, w, lang) : renderNarrow(journey, w, lang, columns)).map(
		(line): Tagged => ({ ...line, text: clip(line.text, drawn) }),
	);
	const painted = color ? lines.map((line) => paintLine(line, drawn, depth)) : lines.map((line) => line.text);
	const text = `${painted.join("\n")}\n`;
	return glyphs === "ascii" ? toAscii(text) : text;
}

// ── Markdown: the same five sections for a chat reply ────────────────────────────────────────

const MD_STATUS: Readonly<Record<StationMark, string>> = { done: "✅", impossible: "🟡", now: "🔵", next: "⚪" };
const mdBar = (done: number | null, total: number | null, cells: number): string | null => {
	const drawn = bar(done, total, cells);
	return drawn === null ? null : `\`${drawn}\``;
};
// Record text as markdown that cannot open markup: angle brackets and backticks are swapped, the rest escaped.
const plain = (text: string | null | undefined): string =>
	flat(text)
		.replace(/[<>`]/gu, (char) => (char === "<" ? "‹" : char === ">" ? "›" : "'"))
		.replace(/[*|[\]\\]|(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, (char) => `\\${char}`);

const MD = {
	ko: {
		date: "날짜",
		plan: "계획",
		progress: "진행",
		self: "이 세션",
		other: "다른 세션",
		run: "실행 중",
		cancelled: "실행 취소",
		push: (n: number): string => `push 허락 ${n}건`,
		pushNote: "(하나씩 따로 yes)",
		session: "답을 기다리는 세션",
		parked: (n: number): string => `멈춘 단계 ${n}개`,
		restart: "취소된 실행을 다시 시작할지:",
		measure: "기준",
		bar: "목표",
		row: "측정 줄",
		state: "상태",
		ticked: "체크됨",
		open: "열림",
		rowLabel: (row: string): string => `${row}번 줄`,
	},
	en: {
		date: "date",
		plan: "plan",
		progress: "progress",
		self: "This session",
		other: "Another session",
		run: "Running",
		cancelled: "Run cancelled",
		push: (n: number): string => plural(n, "push to allow", "pushes to allow"),
		pushNote: "(one yes each)",
		session: "A session waits for your answer",
		parked: (n: number): string => plural(n, "parked step", "parked steps"),
		restart: "Start the cancelled run again?",
		measure: "bar",
		bar: "target",
		row: "measured by",
		state: "state",
		ticked: "ticked",
		open: "open",
		rowLabel: (row: string): string => `row ${row}`,
	},
} as const;

/**
 * The journey as markdown the Codex terminal draws: bold section lines (it prints `#` heading marks, `>` quotes and
 * HTML tags literally), a fenced route, tables and lists. Every record string is escaped, so it cannot open markup.
 */
export function renderJourneyMarkdown(journey: Journey, options: { readonly lang?: Lang } = {}): string {
	const lang = options.lang ?? "ko";
	const w = wordsOf(lang);
	const m = MD[lang];
	const at = Date.parse(journey.generatedAt);
	const out: string[] = [
		`**🔥 LIT · lit adhd — ${w.where}**`,
		`*${plain(journey.folder)} · ${day(at)} ${clock(at)} · ${plain(w.window(journey.since))}*`,
		"",
	];
	const counts = w.counts({ since: journey.since, ...journey.summary });
	out.push(
		journey.summary.title === null ? `**${w.oneLine}**  ` : `**${w.oneLine}** ${plain(journey.summary.title)}  `,
		plain(counts),
		"",
	);

	out.push(`**${w.road}**`, "");
	if (journey.stations.length > 0) {
		out.push("```text", ...routeLines(journey.stations, w, 76), "```", "");
		out.push(`| # | | ${m.date} | ${m.plan} | ${m.progress} |`, "|---:|:---:|:---:|---|---|");
		journey.stations.forEach((station, index) => {
			const k = count(station.done, station.total);
			const progress =
				station.kind === "lanes"
					? `${w.reports(station.reports ?? 0, station.lanes ?? 0)} · ${w.noGauge}`
					: k === null
						? w.noGauge
						: `${mdBar(station.done, station.total, 10)} **${k}**`;
			const name =
				plain(stationTitle(station, w, lang)) +
				(station.cancelledAtMs === undefined
					? ""
					: ` *${plain(w.cancelledShort(`${day(station.cancelledAtMs)} ${clock(station.cancelledAtMs)}`))}*`);
			out.push(
				`| ${index + 1} | ${MD_STATUS[station.mark]} | ${station.mark === "next" ? w.next : day(station.atMs)} | ${name} | ${progress} |`,
			);
		});
		const star = journey.northStar;
		const road = journey.roadmap;
		const met = star?.known === true ? w.metStar(star.met, star.total) : null;
		const roadText = count(road.done, road.total) === null ? null : w.roadStar(road.done ?? 0, road.total ?? 0);
		const joined = [star === null ? w.noStarShort : met, roadText].filter(Boolean).join(" · ") || w.noStarShort;
		out.push(`| | ⭐ | | **${w.star}** | ${plain(joined)} |`);
		if (journey.stationsOmitted > 0) out.push("", `*${plain(w.omitted(journey.stationsOmitted))}*`);
		const impossible = journey.stations.find((station) => station.impossible !== undefined);
		if (impossible?.impossible !== undefined) out.push("", `*${plain(w.impossible(impossible.impossible))}*`);
	} else {
		out.push(`*${w.noStations}*`);
	}
	out.push("");

	out.push(`**${w.running}**`, "");
	const { running, waiting } = journey;
	const items: string[] = [];
	if (running.self !== null) {
		const stage = [running.self.skill, running.self.stage].filter(Boolean).join(" · ").replace(/`/gu, "'");
		items.push(`- 🔵 **${m.self}**: ${plain(running.self.title)}${stage === "" ? "" : ` · \`${stage}\``}`);
	}
	for (const title of running.sessions) items.push(`- 🔵 **${m.other}**: ${plain(title)}`);
	for (const run of running.runs) {
		const k = count(run.done, run.total);
		items.push(
			`- 🔵 **${m.run}**: ${plain(nameIn(run, lang))}${k === null ? "" : ` ${mdBar(run.done, run.total, 10)} **${k}**`}`,
		);
	}
	if (running.lanes !== null)
		items.push(
			`- 🔵 **${plain(w.lanes(running.lanes.total))}**: ${plain(w.reports(running.lanes.reports, running.lanes.total))} — ${running.lanes.names.map((name) => plain(name)).join(" · ")}`,
		);
	for (const run of running.cancelled)
		items.push(`- ❌ **${m.cancelled}** ${day(run.atMs)} ${clock(run.atMs)}: ${plain(run.title)}`);
	out.push(...(items.length > 0 ? items : [`*${w.nothingRunning}*`]), "");

	out.push(`**${w.waiting}**`, "");
	const waits: string[] = [];
	if (waiting.pushes.length > 0)
		waits.push(
			`- ⏳ **${m.push(waiting.pushes.length)}** ${m.pushNote}: ${waiting.pushes.map((item) => `${plain(item.name)} **${item.ahead}**`).join(" · ")} ${w.commits}`,
		);
	for (const session of waiting.sessions)
		waits.push(
			`- ⏳ **${m.session}**: ${plain(session.title)}${session.question === null ? "" : ` — “${plain(session.question)}”`}`,
		);
	for (const item of waiting.parked)
		waits.push(`- ⏳ **${m.parked(item.count)}**: ${plain(item.title)} (\`lit approve\` / \`lit deny\`)`);
	for (const ask of waiting.asks) waits.push(`- ⏳ ${plain(ask)}`);
	for (const run of waiting.restarts) waits.push(`- ⏳ **${m.restart}** ${plain(run.title)}`);
	out.push(...(waits.length > 0 ? waits : [`*${w.nothingWaiting}*`]));
	if (waiting.pushes.length > 0) out.push("", `*${w.cannot}*`);
	out.push("");

	const star = journey.northStar;
	out.push(`**${w.starTitle}${star === null ? "" : ` · ${plain(star.title)}`}**`, "");
	if (star !== null) {
		out.push(`| ${m.measure} | ${m.bar} | ${m.row} | ${m.state} |`, "|---|---|---|---|");
		for (const measure of star.measures) {
			const state =
				measure.met === true ? `✅ ${m.ticked}` : measure.met === false ? `⚪ ${m.open}` : `❔ ${w.noRow}`;
			out.push(
				`| ${plain(measure.name)} | ${plain(measure.bar)} | ${measure.row === null ? "—" : m.rowLabel(measure.row)} | ${state} |`,
			);
		}
		out.push("");
		out.push(
			star.known
				? `**${w.met}** ${mdBar(star.met, star.total, 20)} **${star.met}/${star.total}**  `
				: `**${w.met}** ${plain(w.metUnknown(star.measures.filter((measure) => measure.met === null).length))}  `,
		);
	} else {
		out.push(`*${plain(w.noStar)}*`, "");
	}
	const road = journey.roadmap;
	const k = count(road.done, road.total);
	out.push(
		k === null || road.done === null || road.total === null
			? `**${w.road2}** ${w.unknownTotal}`
			: `**${w.road2}** ${mdBar(road.done, road.total, 20)} **${k} (${Math.floor((road.done * 100) / road.total)}%)**`,
	);
	for (const note of star?.notes ?? [])
		out.push("", `*${plain(w.note(note.row, note.date === null ? null : note.date.slice(5), note.text))}*`);
	if (journey.stalePlans.length > 0)
		out.push("", `*${plain(w.stale(journey.stalePlans.length, staleList(journey)))}*`);
	if (journey.dropped.length > 0)
		out.push(
			"",
			`*${plain(w.dropped(journey.dropped.length, journey.dropped.map((plan) => plan.title).join(" · ")))}*`,
		);
	out.push("");

	const step = stepLines(journey.next, w);
	out.push(`**${w.nextTitle}**`, "", `**▶ ${plain(step.text)}**  `);
	if (step.skipped !== null) out.push(`${plain(step.skipped)}  `);
	out.push(`*${plain(step.tail)}*`, "");
	out.push(
		`*${plain(journey.unread.length > 0 ? w.unread(journey.unread.join(", ")) : w.allRead)} · ${plain(w.window(journey.since))}*`,
	);
	return `${out.join("\n")}\n`;
}
