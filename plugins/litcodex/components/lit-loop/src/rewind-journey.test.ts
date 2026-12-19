// `lit adhd recap` as a journey map: finished plans on one route in date order, what runs now, what waits on the user
// (unpushed commits of the worktrees HANDOFF names, parked steps, HANDOFF "Ask" items, cancelled runs), the distance to
// the north star read from a plan's own table, and one heavy-framed next step. Every number is read from a fixture
// record; a gauge appears only when both of its numbers are recorded. Fixtures only: a scratch HOME and CODEX_HOME.

import {
	cpSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { displayWidth } from "./hud.js";
import { collectRewind, type GitRunner } from "./rewind.js";
import { rewindCommand } from "./rewind-cli.js";
import { collectJourney, type Journey } from "./rewind-journey.js";
import { droppedStatusOf, parseHandoffJourney, parseNorthStar, summaryKoOf } from "./rewind-journey-read.js";
import { renderJourney, renderJourneyMarkdown } from "./rewind-journey-render.js";
import { planRowsDetailed } from "./workflow-map.js";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const FIXTURES = fileURLToPath(new URL("../test/fixtures/rewind/sessions", import.meta.url));
const cleanups: string[] = [];
afterEach(() => {
	for (const root of cleanups.splice(0)) rmSync(root, { recursive: true, force: true });
});

const mmdd = (ms: number): string =>
	`${String(new Date(ms).getMonth() + 1).padStart(2, "0")}-${String(new Date(ms).getDate()).padStart(2, "0")}`;
const hhmm = (ms: number): string =>
	`${String(new Date(ms).getHours()).padStart(2, "0")}:${String(new Date(ms).getMinutes()).padStart(2, "0")}`;

const plan = (title: string, rows: readonly string[], extra = ""): string =>
	`# ${title}\n\n${extra}## TL;DR (For humans)\n\n**What you'll get:** something.\n\n## Todos\n\n${rows.join("\n")}\n`;

interface Workspace {
	readonly home: string;
	readonly repo: string;
	readonly env: NodeJS.ProcessEnv;
	readonly git: GitRunner;
	readonly now: number;
	readonly codexHome: string;
}

interface Variant {
	readonly now?: number;
	readonly northStar?: "known" | "unknown" | "none";
	readonly reports?: "all" | "one";
	readonly lanes?: boolean;
	readonly dropped?: boolean;
}

// A workspace with three finished plans (one with only IMPOSSIBLE rows left), a north-star plan, a running start-work
// run with a parked step, a plan whose last run was cancelled, two background lanes with their reports, and a worktree
// named by HANDOFF that holds commits not pushed yet.
function workspace({
	now = Date.now(),
	northStar = "known",
	reports = "all",
	lanes = true,
	dropped = false,
}: Variant = {}): Workspace {
	const home = realpathSync(mkdtempSync(join(tmpdir(), "adhd-journey-")));
	cleanups.push(home);
	const repo = join(home, "repo");
	const plans = join(repo, ".litcodex", "plans");
	mkdirSync(plans, { recursive: true });
	const put = (name: string, text: string, ageMs: number): void => {
		const path = join(plans, name);
		writeFileSync(path, text);
		utimesSync(path, (now - ageMs) / 1000, (now - ageMs) / 1000);
	};
	put(
		"2026-12-10-alpha.md",
		plan(
			"2026-12-10-alpha — Work Plan",
			["- [x] 1. One", "- [x] 2. Two", "- [x] 3. Three"],
			"Summary-ko: 알파 작업을 끝냄\n\n",
		),
		5 * DAY,
	);
	put("2026-12-12-beta.md", plan("Beta release", ["- [x] 1. One", "- [x] 2. Two"]), 3 * DAY);
	put(
		"2026-12-13-gamma.md",
		plan("Gamma port", [
			"- [x] 1. One",
			"- [x] 2. Two",
			"- [ ] 3. Cowork tab\n  IMPOSSIBLE: the app has no Cowork tab",
		]),
		2 * DAY,
	);
	const measures =
		northStar === "unknown"
			? "| Score | not below vanilla | row 2 |\n| Cost | ≤ 1.10x | the bench, someday |\n"
			: "| Score | not below vanilla | the bench (row 2) |\n| Cost | ≤ 1.10x | row 2 |\n| Human touches | 0 | row 1 tmux QA |\n";
	if (northStar !== "none")
		put(
			"2026-12-14-north.md",
			`# North work\n\n## New north star\n\n| Measure | Bar | How it is measured |\n|---|---|---|\n${measures}\n## Todos\n\n- [x] 1. Zero-touch QA\n  PASS (0 touches)\n- [ ] 2. The cost check\n  Run 1: costRatio 1.41 (FAIL).\n  Final build 2026-12-16 (abc): bar NOT MET (see evidence).\n- [ ] 3. Docs\n`,
			4 * DAY,
		);
	put(
		"2026-12-15-delta.md",
		plan("Delta HUD version", [
			"- [ ] 1. Show `v<version>` in the HUD",
			"- [ ] 2. Two",
			"- [ ] 3. Three",
			"- [x] 4. Four",
		]),
		HOUR,
	);
	if (dropped)
		put(
			"2026-12-11-zeta.md",
			plan(
				"Zeta gold mode",
				["- [x] 1. One", "- [ ] 2. Two", "- [ ] 3. Three"],
				"**Status:** dropped (maintainer, 2026-12-15)\n\n",
			),
			4 * DAY,
		);
	put("2026-12-16-epsilon.md", plan("Epsilon run", ["- [x] 1. One", "- [ ] 2. Two"]), 2 * HOUR);
	mkdirSync(join(repo, ".litcodex", "start-work"), { recursive: true });
	const event = (kind: string, plan: string, at: number, id: string): Record<string, unknown> => ({
		kind,
		at: new Date(at).toISOString(),
		workId: id,
		transitionId: id,
		revision: 1,
		toWorkStatus: kind === "start_work_cancelled" ? "abandoned" : "active",
		plan,
		sessionId: "codex:other",
	});
	const planPath = (name: string): string => join(plans, name);
	writeFileSync(
		join(repo, ".litcodex", "start-work", "state.json"),
		JSON.stringify({
			schema_version: 3,
			revision: 4,
			active_work_id: "w-eps",
			works: {
				"w-eps": {
					work_id: "w-eps",
					active_plan: planPath("2026-12-16-epsilon.md"),
					plan_name: "2026-12-16-epsilon",
					session_ids: ["codex:other"],
					status: "active",
					worktree_path: null,
					parked_boundaries: [{ boundary_id: "b1", action: "bash", root: repo }],
				},
				"w-delta": {
					work_id: "w-delta",
					active_plan: planPath("2026-12-15-delta.md"),
					plan_name: "2026-12-15-delta",
					session_ids: ["codex:other"],
					status: "abandoned",
					worktree_path: null,
					last_transition: event(
						"start_work_cancelled",
						planPath("2026-12-15-delta.md"),
						now - 30 * 60_000,
						"t-delta",
					),
				},
			},
		}),
	);
	const reportDir = join(home, "scratch", "reports");
	mkdirSync(join(reportDir, "b"), { recursive: true });
	writeFileSync(join(reportDir, "a.md"), "done\n");
	if (reports === "all") writeFileSync(join(reportDir, "b", "report.md"), "done\n");
	const lane = join(repo, ".worktrees", "lane-x");
	mkdirSync(lane, { recursive: true });
	writeFileSync(join(lane, ".git"), "gitdir: elsewhere\n");
	const table = lanes
		? `  | Lane | Work | Worktree | Report |\n  |---|---|---|---|\n  | A | Fix the deps | \`.worktrees/lane-x\` | \`${join(reportDir, "a.md")}\` |\n  | B | Fix the update | \`.worktrees/lane-y\` | \`.../reports/b/report.md\` |\n`
		: "";
	writeFileSync(
		join(repo, "HANDOFF.md"),
		`# HANDOFF: 2026-12-19 — two lanes running; alpha shipped\n\n## Current State\n- Two lanes run.\n\n${table}\n## Next Steps\n1. Wait for the lanes, or check that each \`report.md\` exists.\n2. Re-run each lane's key gate yourself.\n   - sub item\n3. Ask the user about the release zip.\n`,
	);
	const codexHome = join(home, ".codex");
	mkdirSync(codexHome, { recursive: true });
	// No repository: only a rev-list inside the lane that holds commits answers.
	const git: GitRunner = (cwd, args) =>
		args[0] === "rev-list" && cwd.endsWith(join(".worktrees", "lane-x")) ? "2\n" : null;
	return { home, repo, env: { HOME: home, CODEX_HOME: codexHome }, git, now, codexHome };
}

const journeyOf = (ws: Workspace, extra: { sinceMs?: number } = {}): Journey => {
	const options = { env: ws.env, cwd: ws.repo, now: ws.now, git: ws.git, ...extra };
	return collectJourney(collectRewind({ ...options, codexHome: ws.codexHome }), options);
};
const widest = (text: string): number => Math.max(...text.split("\n").map((line) => displayWidth(line)));

interface FakeOut {
	readonly isTTY: boolean;
	readonly columns: number;
	write(chunk: string): boolean;
}
function runCli(
	ws: Workspace,
	argv: readonly string[],
	env: NodeJS.ProcessEnv = {},
	tty = false,
	columns = 100,
): string {
	let out = "";
	const stdout: FakeOut = {
		isTTY: tty,
		columns,
		write: (chunk) => {
			out += chunk;
			return true;
		},
	};
	const stderr = { write: () => true };
	const status = rewindCommand(argv, {
		stdout: stdout as unknown as NodeJS.WritableStream,
		stderr: stderr as unknown as NodeJS.WritableStream,
		cwd: ws.repo,
		env: { ...ws.env, ...env },
		now: ws.now,
	});
	expect(status).toBe(0);
	return out;
}

describe("lit adhd recap: the journey map", () => {
	it("puts finished plans on one route in date order, then what runs now, then the next plan, then the star", () => {
		const ws = workspace();
		const journey = journeyOf(ws);
		expect(journey.stations.map(({ mark, kind, plan: name }) => `${mark}:${kind}:${name ?? "-"}`)).toEqual([
			"done:plan:2026-12-10-alpha.md",
			"done:plan:2026-12-12-beta.md",
			"impossible:plan:2026-12-13-gamma.md",
			"now:run:2026-12-16-epsilon.md",
			"now:lanes:-",
			"next:plan:2026-12-15-delta.md",
		]);
		// A row that only shows `<version>` in inline code is not a scaffold placeholder: the plan counts.
		expect([journey.stations[5]?.done, journey.stations[5]?.total]).toEqual([1, 4]);
		expect(journey.stations[2]?.impossible).toBe("the app has no Cowork tab");
		const text = renderJourney(journey, { lang: "ko", width: 100 });
		const route = text.split("\n").find((line) => line.includes("★")) ?? "";
		expect(route).toMatch(/^│ ✓━+✓━+◐━+●━+●┄+○┄+★ +│$/u);
		const list = text
			.split("\n")
			.filter((line) => /^│ \d [✓◐●○] /u.test(line))
			.map((line) => line.slice(2, 5));
		expect(list).toEqual(["1 ✓", "2 ✓", "3 ◐", "4 ●", "5 ●", "6 ○"]);
		expect(text).toMatch(new RegExp(`1 ✓ ${mmdd(ws.now - 5 * DAY)}  알파 작업을 끝냄 +3/3  ██████████`, "u"));
		expect(text).toMatch(/3 ◐ .*Gamma port +2\/3 {2}██████░░░░/u);
		expect(text).toMatch(/5 ● .*레인 2개 +보고서 2\/2 있음 · 게이지 없음/u);
		expect(text).toMatch(/◐ = 남은 줄은 모두 "할 수 없음" 기록: the app has no Cowork tab/u);
	});

	it("names the run and the cancelled plan by their titles even when the plans changed before the window", () => {
		const journey = journeyOf(workspace(), { sinceMs: 90 * 60_000 });
		expect(journey.running.runs.map((run) => run.title)).toEqual(["Epsilon run"]);
		expect(journey.running.cancelled.map((run) => run.title)).toEqual(["Delta HUD version"]);
		expect(journey.stations.some((station) => station.mark === "done")).toBe(false);
	});

	it("lists what waits on the user: unpushed commits, parked steps, HANDOFF asks and cancelled runs", () => {
		const ws = workspace();
		const journey = journeyOf(ws);
		expect(journey.waiting.pushes).toEqual([{ name: "lane-x", ahead: 2 }]);
		expect(journey.waiting.parked.map(({ plan: name, count }) => [name, count])).toEqual([
			["2026-12-16-epsilon.md", 1],
		]);
		expect(journey.waiting.asks).toEqual(["Ask the user about the release zip."]);
		expect(journey.waiting.restarts.map(({ plan: name }) => name)).toEqual(["2026-12-15-delta.md"]);
		expect(journey.summary.waiting).toBe(4);
		const text = renderJourney(journey, { lang: "ko", width: 100 });
		expect(text).toMatch(/⏳ push 허락 1건 \(하나씩 따로 yes\)/u);
		expect(text).toMatch(/lane-x 2 커밋/u);
		expect(text).toMatch(/⏳ 멈춘 단계 1개: Epsilon run/u);
		expect(text).toMatch(/⏳ Ask the user about the release zip\./u);
		expect(text).toMatch(/⏳ 취소된 실행을 다시 시작할지: Delta HUD/u);
		expect(text).toMatch(
			new RegExp(`✕ ${mmdd(ws.now - 30 * 60_000)} ${hhmm(ws.now - 30 * 60_000)} 실행 취소: Delta HUD version`, "u"),
		);
	});

	it("derives the north-star gauge from the plan's own table and measuring rows", () => {
		const journey = journeyOf(workspace());
		const star = journey.northStar;
		expect(star?.plan).toBe("2026-12-14-north.md");
		expect(star?.measures.map(({ name, row, met }) => [name, row, met])).toEqual([
			["Score", "2", false],
			["Cost", "2", false],
			["Human touches", "1", true],
		]);
		expect([star?.met, star?.total, star?.known]).toEqual([1, 3, true]);
		expect(star?.notes).toEqual([{ row: "2", date: "2026-12-16", text: "bar NOT MET" }]);
		expect(journey.roadmap).toEqual({ done: 5, total: 12 });
		const text = renderJourney(journey, { lang: "ko", width: 100 });
		expect(text).toMatch(/기준 통과 기록 +█+░+ +1\/3 +← 측정 줄이 체크된 기준/u);
		expect(text).toMatch(/로드맵 줄 +█+░+ +5\/12 \(41%\)/u);
		expect(text).toMatch(/✓ Human touches +1번 줄 체크됨/u);
		expect(text).toMatch(/○ Score +2번 줄 열림/u);
		expect(text).toMatch(/2번 줄 마지막 메모 \(12-16\): "bar NOT MET"/u);
		expect(text).toMatch(/3일 넘게 손 안 댄 열린 계획 1개: north 1\/3/u);
	});

	it("an unmeasured bar keeps the gauge unknown, and no north-star table says so", () => {
		const unknown = journeyOf(workspace({ northStar: "unknown" }));
		expect(unknown.northStar?.known).toBe(false);
		expect(unknown.northStar?.measures[1]?.met).toBeNull();
		const text = renderJourney(unknown, { lang: "ko", width: 100 });
		expect(text).toMatch(/기준 통과 기록 +모름 — 측정 줄이 적히지 않은 기준 1개/u);
		expect(text).not.toMatch(/기준 통과 기록 +█/u);
		const none = journeyOf(workspace({ northStar: "none" }));
		expect(none.northStar).toBeNull();
		expect(renderJourney(none, { lang: "en", width: 100 })).toMatch(/No north star on record/u);
	});

	it("a north-star: pointer in HANDOFF picks the plan", () => {
		const ws = workspace();
		writeFileSync(
			join(ws.repo, ".litcodex", "plans", "2026-12-17-other.md"),
			plan(
				"Other",
				["- [ ] 1. One"],
				"## North star\n\n| Measure | Bar | How |\n|---|---|---|\n| Speed | fast | row 1 |\n\n",
			),
		);
		expect(journeyOf(ws).northStar?.plan).toBe("2026-12-17-other.md");
		writeFileSync(join(ws.repo, "HANDOFF.md"), "# HANDOFF: x\n\nnorth-star: plans/2026-12-14-north.md\n");
		expect(journeyOf(ws).northStar?.plan).toBe("2026-12-14-north.md");
	});

	it("the next step skips a HANDOFF item its records already meet, and keeps it when a report is missing", () => {
		// With no run under way and no single open plan, the code's ladder has nothing: HANDOFF's Next Steps speak.
		const idle = (ws: Workspace): Workspace => {
			const path = join(ws.repo, ".litcodex", "start-work", "state.json");
			const state = JSON.parse(readFileSync(path, "utf8")) as { active_work_id: string | null };
			state.active_work_id = null;
			writeFileSync(path, JSON.stringify(state));
			return ws;
		};
		const met = journeyOf(idle(workspace())).next;
		expect(met).toMatchObject({
			source: "handoff",
			step: 2,
			text: "Re-run each lane's key gate yourself.",
			skipped: { step: 1, reports: 2 },
		});
		const text = renderJourney(journeyOf(idle(workspace())), { lang: "ko", width: 100 });
		expect(text).toMatch(/┃ ▶ Re-run each lane's key gate yourself\. +┃/u);
		expect(text).toMatch(/HANDOFF 다음 1번은 이미 충족: 보고서 파일 2개 있음 → 2번부터/u);
		expect(text).toMatch(/저절로 실행되지 않아요\./u);
		const missing = journeyOf(idle(workspace({ reports: "one" }))).next;
		expect(missing).toMatchObject({
			source: "handoff",
			text: "Wait for the lanes, or check that each `report.md` exists.",
			skipped: null,
		});
		// A run another session owns is shown where it runs, never offered from here.
		expect(journeyOf(workspace()).next).toEqual({ source: "elsewhere", title: "Epsilon run" });
	});

	it("takes the recorded next step first: what to type, another session's run, other lanes at work", () => {
		const ws = workspace();
		const base = journeyOf(ws);
		const text = (next: Journey["next"]): string => renderJourney({ ...base, next }, { lang: "en", width: 100 });
		expect(
			text({ source: "ladder", kind: "continue-work", say: "go", skill: null, stage: null, title: "Epsilon run" }),
		).toMatch(/▶ Keep running Epsilon run +┃\n┃ +Type "go" to continue\./u);
		expect(
			text({
				source: "ladder",
				kind: "resume-frame",
				say: "lit continue",
				skill: "lit-loop",
				stage: "RED",
				title: null,
			}),
		).toMatch(/Resume the paused lit-loop at RED/u);
		expect(text({ source: "elsewhere", title: "Epsilon run" })).toMatch(
			/Another session runs Epsilon run: continue it there/u,
		);
		expect(text({ source: "wait", lanes: 2 })).toMatch(/2 other sessions are working: wait until done/u);
		expect(text({ source: "none", skipped: null })).toMatch(/No next step on record/u);
	});

	it("a HANDOFF step that ends in a colon carries its sub-items, and a run cancelled before a later run asks nothing", () => {
		const parsed = parseHandoffJourney(
			"# HANDOFF: 2026-12-19 — x\n\n## Next Steps\n1. For each report:\n   - re-run its gate;\n   - check no push happened.\n2. Then the docs.\n   - not folded\n",
		);
		expect(parsed.steps.map(({ n, text }) => [n, text])).toEqual([
			[1, "For each report: re-run its gate; check no push happened."],
			[2, "Then the docs."],
		]);
		const ws = workspace();
		const path = join(ws.repo, ".litcodex", "start-work", "state.json");
		const state = JSON.parse(readFileSync(path, "utf8")) as { works: Record<string, unknown> };
		state.works["w-later"] = {
			work_id: "w-later",
			active_plan: join(ws.repo, ".litcodex", "plans", "2026-12-12-beta.md"),
			plan_name: "2026-12-12-beta",
			session_ids: ["codex:other"],
			status: "completed",
			worktree_path: null,
			last_transition: {
				kind: "start_work_completed",
				at: new Date(ws.now - 60_000).toISOString(),
				workId: "w-later",
				transitionId: "t-later",
				revision: 2,
				toWorkStatus: "completed",
				plan: join(ws.repo, ".litcodex", "plans", "2026-12-12-beta.md"),
				sessionId: "codex:other",
			},
		};
		writeFileSync(path, JSON.stringify(state));
		const journey = journeyOf(ws);
		expect(journey.waiting.restarts).toEqual([]);
		expect(journey.stations.at(-1)?.cancelledAtMs).toBeUndefined();
	});

	it("fits 100 columns, degrades to a vertical route at 60, and never draws past the width", () => {
		const journey = journeyOf(workspace());
		const wide = renderJourney(journey, { lang: "ko", width: 100 });
		expect(widest(wide)).toBe(100);
		for (const line of wide.split("\n").filter((row) => /^[╭│╰┏┃┗]/u.test(row)))
			expect(displayWidth(line), line).toBe(100);
		const narrow = renderJourney(journey, { lang: "ko", width: 60 });
		expect(widest(narrow)).toBeLessThanOrEqual(60);
		expect(narrow).toMatch(/^ 출발$/mu);
		expect(narrow).toMatch(/^ {2}✓ \d\d-\d\d {2}알파 작업을 끝냄 +3\/3 ████████$/mu);
		expect(narrow).toMatch(/^ {2}★ 북극성 {2}기준 통과 기록 1\/3 · 로드맵 5\/12$/mu);
		expect(narrow).not.toMatch(/3일 넘게/u);
		for (const width of [40, 72, 99])
			expect(widest(renderJourney(journey, { lang: "ko", width })), `width ${width}`).toBeLessThanOrEqual(width);
		expect(widest(renderJourney(journey, { lang: "ko", width: 160 }))).toBeLessThanOrEqual(100);
	});

	it("labels follow --lang: English labels and plan titles, Korean labels and Summary-ko lines", () => {
		const journey = journeyOf(workspace());
		const en = renderJourney(journey, { lang: "en", width: 100 });
		for (const label of [
			"① The road so far",
			"② Running now",
			"③ Waiting on you",
			"④ To the north star",
			"⑤ One next step",
		])
			expect(en).toContain(label);
		expect(en).toMatch(/1 ✓ \d\d-\d\d {2}alpha +3\/3/u);
		expect(en).not.toMatch(/[가-힣]/u);
		const ko = renderJourney(journey, { lang: "ko", width: 100 });
		for (const label of ["① 지나온 길", "② 지금 돌아가는 것", "③ 나를 기다리는 것", "④ 북극성까지", "⑤ 다음 한 걸음"])
			expect(ko).toContain(label);
		expect(ko).toMatch(/한 줄 요약 {2}two lanes running; alpha shipped/u);
	});

	it("--recap prints plain text without NO_COLOR escapes, colour only on a TTY, and --json carries the journey", () => {
		const ws = workspace();
		const tty = runCli(ws, ["--recap", "--lang", "ko"], { COLORTERM: "truecolor" }, true);
		expect(tty).toMatch(/\x1b\[/u);
		const plainText = runCli(ws, ["--recap", "--lang", "ko"], { COLORTERM: "truecolor", NO_COLOR: "1" }, true);
		expect(plainText).not.toMatch(/\x1b\[/u);
		expect(plainText).toMatch(/① 지나온 길/u);
		expect(runCli(ws, ["--recap", "--lang", "ko"], { COLORTERM: "truecolor" }, false)).not.toMatch(/\x1b\[/u);
		expect(runCli(ws, ["--recap", "--lang", "ko"], {}, true)).not.toMatch(/\x1b\[/u);
		// eslint-disable-next-line no-control-regex
		expect(tty.replace(/\x1b\[[0-9;]*m/gu, "")).toBe(plainText);
		const json = JSON.parse(runCli(ws, ["--recap", "--json"])) as { view: string; journey: Journey };
		expect(json.view).toBe("recap");
		expect(json.journey.stations).toHaveLength(6);
		expect(json.journey.northStar?.total).toBe(3);
	});

	it("a session id still draws the per-session cards, and the moved note comes first", () => {
		const ws = workspace();
		const cards = runCli(ws, ["--recap", "deadbeef", "--lang", "en"]);
		expect(cards).not.toMatch(/① The road so far/u);
		const moved = runCli(ws, ["--recap", "--moved", "--lang", "en"]);
		expect(moved.startsWith("lit-recap moved into lit-adhd (lit adhd recap).\n\n")).toBe(true);
		expect(moved).toMatch(/① The road so far/u);
	});

	it("a workspace with no plans, no HANDOFF and no records still reads, and says what it could not read", () => {
		const home = realpathSync(mkdtempSync(join(tmpdir(), "adhd-journey-empty-")));
		cleanups.push(home);
		const options = {
			env: { HOME: home, CODEX_HOME: join(home, ".codex") },
			cwd: home,
			now: Date.now(),
			git: () => null,
		};
		const journey = collectJourney(collectRewind(options), options);
		expect(journey.stations).toEqual([]);
		const text = renderJourney(journey, { lang: "ko", width: 100 });
		expect(text).toMatch(/이 기간에 끝나거나 진행 중인 계획이 없어요/u);
		expect(text).toMatch(/못 읽음: .*git/u);
		expect(text).toMatch(/기다리는 것 없음/u);
	});

	it("paints the LIT look on a colour terminal: a 🔥 LIT pill, a gradient route, section frames, bold counts, orange waits and red cancels", () => {
		const journey = journeyOf(workspace());
		const plainText = renderJourney(journey, { lang: "ko", width: 100 });
		const tc = renderJourney(journey, { lang: "ko", width: 100, color: true, depth: "truecolor" });
		const strip = (text: string): string => text.replace(/\x1b\[[0-9;]*m/gu, "");
		expect(strip(tc)).toBe(plainText);
		expect(plainText.split("\n")[0]).toMatch(/^╭─ 🔥 LIT · lit adhd · 어디까지 왔나 /u);
		expect(tc).toMatch(/\x1b\[[0-9;]*48;2;125;207;255[0-9;]*m/u);
		expect(tc).toMatch(/\x1b\[[0-9;]*1;38;2;255;215;95m●/u);
		expect(tc).toMatch(/38;2;224;175;104m★/u);
		expect(tc).toMatch(/38;2;255;158;100m⏳/u);
		expect(tc).toMatch(/38;2;247;118;142m✕/u);
		expect(tc).toMatch(/\x1b\[1[;0-9]*m3\/3/u);
		const route = tc.split("\n").find((line) => strip(line).includes("★")) ?? "";
		expect(
			new Set([...route.matchAll(/38;2;(\d+;\d+;\d+)m[✓◐━]/gu)].map((match) => match[1])).size,
		).toBeGreaterThanOrEqual(3);
		expect(new Set([...tc.matchAll(/38;2;(\d+;\d+;\d+)m█/gu)].map((match) => match[1])).size).toBeGreaterThanOrEqual(
			3,
		);
		const c256 = renderJourney(journey, { lang: "ko", width: 100, color: true, depth: "256" });
		expect(c256).toMatch(/38;5;\d+m/u);
		expect(c256).not.toMatch(/38;2;/u);
		expect(strip(c256)).toBe(plainText);
		for (const width of [60, 100])
			for (const line of strip(renderJourney(journey, { lang: "ko", width, color: true, depth: "truecolor" })).split(
				"\n",
			))
				expect(displayWidth(line), line).toBeLessThanOrEqual(width);
	});

	it("picks truecolor from COLORTERM and 256 colours from TERM on a terminal", () => {
		const ws = workspace();
		expect(runCli(ws, ["--recap", "--lang", "ko"], { COLORTERM: "truecolor" }, true)).toMatch(/38;2;/u);
		const fallback = runCli(ws, ["--recap", "--lang", "ko"], { TERM: "xterm-256color" }, true);
		expect(fallback).toMatch(/38;5;/u);
		expect(fallback).not.toMatch(/38;2;/u);
	});

	it("--format md renders the same five sections as markdown the Codex terminal draws, with no # heading, > quote or HTML tag", () => {
		const ws = workspace();
		const journey = journeyOf(ws);
		const md = renderJourneyMarkdown(journey, { lang: "ko" });
		expect(md).toMatch(/^\*\*🔥 LIT · lit adhd — 어디까지 왔나\*\*$/mu);
		expect(md).toMatch(/^\*\*한 줄 요약\*\* two lanes running; alpha shipped/mu);
		expect(md).toMatch(/^```text\n✓━+✓━+◐━+●━+●┄+○┄+★/mu);
		for (const heading of [
			"① 지나온 길",
			"② 지금 돌아가는 것",
			"③ 나를 기다리는 것",
			"④ 북극성까지",
			"⑤ 다음 한 걸음",
		])
			expect(md).toMatch(new RegExp(`^\\*\\*${heading}`, "mu"));
		expect(md).toMatch(/^\| # \| \| 날짜 \| 계획 \| 진행 \|$/mu);
		expect(md).toMatch(/^\| 1 \| ✅ \| \d\d-\d\d \| 알파 작업을 끝냄 \| `██████████` \*\*3\/3\*\* \|$/mu);
		expect(md).toMatch(/^\| 3 \| 🟡 \| .*Gamma port/mu);
		expect(md).toMatch(/^\| 4 \| 🔵 \| /mu);
		expect(md).toMatch(/^\| 6 \| ⚪ \| 다음 \| /mu);
		expect(md).toContain("⭐");
		expect(md).toMatch(/^\| Human touches \| 0 \| 1번 줄 \| ✅ 체크됨 \|$/mu);
		expect(md).toMatch(/\*\*기준 통과 기록\*\* `█+░+` \*\*1\/3\*\*/u);
		expect(md).toMatch(/^- ⏳ \*\*push 허락 1건\*\*/mu);
		expect(md).toMatch(/^- ❌ /mu);
		expect(md).toMatch(/^\*\*▶ 다른 세션이 실행 중인 Epsilon run: 거기서 이어가기\*\*/mu);
		expect(md).not.toMatch(/\x1b\[/u);
		expect(md).not.toMatch(/^#{1,6} /mu);
		expect(md).not.toMatch(/^> /mu);
		expect(md).not.toMatch(/<\/?sub>/u);
		const unknown = renderJourneyMarkdown(journeyOf(workspace({ northStar: "unknown" })), { lang: "en" });
		expect(unknown).toMatch(/\*\*Bars with a pass\*\* unknown — 1 bar names no measuring row/u);
		expect(unknown).toMatch(/^\*\*🔥 LIT · lit adhd — where you are\*\*$/mu);
		// Record text cannot break the table or open markup.
		const first = journey.stations[0];
		if (first === undefined) throw new Error("no station");
		const hostile = renderJourneyMarkdown(
			{ ...journey, stations: [{ ...first, summaryKo: "a | b <script> **x**" }] },
			{ lang: "ko" },
		);
		expect(hostile).toContain("a \\| b ‹script› \\*\\*x\\*\\*");
		const out = runCli(ws, ["--recap", "--lang", "ko", "--format", "md"], { COLORTERM: "truecolor" }, true);
		expect(out).toMatch(/^\*\*🔥 LIT/u);
		expect(out).not.toMatch(/\x1b\[/u);
	});

	it("counts emoji-presentation glyphs such as ⏳ ✅ ⭐ as two columns, and the box glyphs as one", () => {
		for (const glyph of ["⏳", "✅", "❌", "⭐", "⚪", "🔵", "🟡", "🔥"]) expect(displayWidth(glyph), glyph).toBe(2);
		for (const glyph of ["✓", "●", "○", "◐", "★", "━", "█"]) expect(displayWidth(glyph), glyph).toBe(1);
		expect(displayWidth("한")).toBe(2);
	});

	it("draws an ASCII map with --glyphs ascii or a non-UTF-8 locale, at the same widths", () => {
		const ws = workspace();
		const journey = journeyOf(ws);
		const ascii = renderJourney(journey, { lang: "en", width: 100, glyphs: "ascii" });
		expect(ascii).toMatch(/^\| v=+v=+~=+\*=+\*\.+o\.+\* +\|$/mu);
		expect(ascii).not.toMatch(/[^\x20-\x7e\n]/u);
		const unicode = renderJourney(journey, { lang: "en", width: 100 });
		expect(ascii.split("\n").map(displayWidth)).toEqual(unicode.split("\n").map(displayWidth));
		expect(runCli(ws, ["--recap", "--lang", "en"], { LANG: "C" }, false, 60)).not.toMatch(/[^\x20-\x7e\n]/u);
		expect(runCli(ws, ["--recap", "--lang", "en"], { LANG: "en_US.UTF-8" }, false, 60)).toContain("★");
		expect(runCli(ws, ["--recap", "--lang", "en", "--glyphs", "ascii"], {}, false, 100)).not.toMatch(
			/[^\x20-\x7e\n]/u,
		);
	});

	it("takes the width from --width, then the terminal, then COLUMNS", () => {
		const ws = workspace();
		expect(widest(runCli(ws, ["--recap", "--lang", "ko", "--width", "60"], {}, false, 100))).toBeLessThanOrEqual(60);
		expect(widest(runCli(ws, ["--recap", "--lang", "ko"], {}, true, 72))).toBeLessThanOrEqual(72);
		let out = "";
		const stdout = {
			write: (chunk: string): boolean => {
				out += chunk;
				return true;
			},
		};
		const status = rewindCommand(["--recap", "--lang", "ko"], {
			stdout: stdout as unknown as NodeJS.WritableStream,
			stderr: { write: () => true } as unknown as NodeJS.WritableStream,
			cwd: ws.repo,
			env: { ...ws.env, COLUMNS: "64" },
			now: ws.now,
		});
		expect(status).toBe(0);
		expect(widest(out)).toBeLessThanOrEqual(64);
	});

	it("a plan whose Status line says dropped is not open work: no station, no roadmap rows, no stale reminder", () => {
		const ws = workspace({ dropped: true });
		const journey = journeyOf(ws);
		expect(journey.stations.some((station) => station.plan === "2026-12-11-zeta.md")).toBe(false);
		expect(journey.roadmap).toEqual({ done: 5, total: 12 });
		expect(journey.stalePlans.map(({ name }) => name)).toEqual(["north"]);
		expect(journey.dropped).toEqual([{ plan: "2026-12-11-zeta.md", title: "Zeta gold mode", status: "dropped" }]);
		expect(renderJourney(journey, { lang: "ko", width: 100 })).toMatch(/그만둔 계획 1개: Zeta gold mode/u);
		const result = collectRewind({ env: ws.env, cwd: ws.repo, now: ws.now, git: ws.git, codexHome: ws.codexHome });
		expect(JSON.stringify(result.kpi)).not.toMatch(/Zeta/u);
	});

	it("a closed plan supplies no north star, whether it is open or fully ticked, newest or pointed at", () => {
		for (const ticked of [false, true]) {
			const ws = workspace();
			const path = join(ws.repo, ".litcodex", "plans", "2026-12-14-north.md");
			let text = readFileSync(path, "utf8").replace(
				"# North work\n",
				"# North work\n\nStatus: superseded by plans/other.md\n",
			);
			if (ticked) text = text.replaceAll("- [ ]", "- [x]");
			writeFileSync(path, text);
			utimesSync(path, (ws.now - 4 * DAY) / 1000, (ws.now - 4 * DAY) / 1000);
			expect(journeyOf(ws).northStar).toBeNull();
			const handoff = join(ws.repo, "HANDOFF.md");
			writeFileSync(handoff, `${readFileSync(handoff, "utf8")}\nnorth-star: 2026-12-14-north.md\n`);
			const journey = journeyOf(ws);
			expect(journey.northStar).toBeNull();
			expect(renderJourney(journey, { lang: "en", width: 100 })).toMatch(/No north star on record/u);
		}
	});

	it("names every herdr agent the wait step counts beside the other sessions, never this pane or an idle one", () => {
		const ws = workspace();
		const agent = (pane: string, name: string, status: string, title: string): Record<string, unknown> => ({
			agent: name,
			agent_status: status,
			pane_id: pane,
			cwd: ws.repo,
			foreground_cwd: ws.repo,
			agent_session: { value: `other-${pane}` },
			terminal_title_stripped: title,
		});
		const agents = [
			agent("w1:p1", "codex", "working", "me"),
			agent("w1:p2", "muse", "working", "fix the port"),
			agent("w1:p3", "codex", "idle", "resting"),
		];
		const env = { ...ws.env, HERDR_ENV: "1", HERDR_PANE_ID: "w1:p1" };
		const options = {
			env,
			cwd: ws.repo,
			now: ws.now,
			git: ws.git,
			herdr: () => JSON.stringify({ result: { agents } }),
		};
		const result = collectRewind({ ...options, codexHome: ws.codexHome });
		expect(result.lanes.count).toBe(1);
		const journey = collectJourney(result, options);
		expect(journey.running.sessions).toEqual(["muse · fix the port"]);
		for (const text of [
			renderJourney(journey, { lang: "ko", width: 100 }),
			renderJourney(journey, { lang: "ko", width: 60 }),
			renderJourneyMarkdown(journey, { lang: "ko" }),
		]) {
			expect(text).toMatch(/다른 세션\**: muse · fix the port/u);
			expect(text).not.toMatch(/resting/u);
		}
	});

	it("the Korean start-plan step puts no particle after the plan name, and a failed herdr call is the only way herdr is unread", () => {
		const home = realpathSync(mkdtempSync(join(tmpdir(), "adhd-journey-")));
		cleanups.push(home);
		const repo = join(home, "repo");
		mkdirSync(join(repo, ".litcodex", "plans"), { recursive: true });
		writeFileSync(
			join(repo, ".litcodex", "plans", "2026-12-18-prep.md"),
			plan("준비", ["- [ ] 1. One", "- [ ] 2. Two"]),
		);
		mkdirSync(join(home, ".codex"), { recursive: true });
		const env = { HOME: home, CODEX_HOME: join(home, ".codex") };
		const now = Date.now();
		const base = { cwd: repo, now, git: () => null, codexHome: env.CODEX_HOME };
		const journeyWith = (extra: NodeJS.ProcessEnv, herdr?: () => string | null): Journey => {
			const options = { ...base, env: { ...env, ...extra }, ...(herdr === undefined ? {} : { herdr }) };
			return collectJourney(collectRewind(options), options);
		};
		const off = journeyWith({});
		expect(renderJourney(off, { lang: "ko", width: 100 })).toMatch(/start-work로 "준비" 시작/u);
		expect(renderJourney(off, { lang: "ko", width: 100 })).not.toMatch(/준비을/u);
		expect(off.unread).not.toContain("herdr agents");
		expect(journeyWith({ HERDR_ENV: "1" }, () => null).unread).toContain("herdr agents");
	});

	it("waits on a session that asked a question, and shows the others at work, from the session records", () => {
		const ws = workspace();
		const day = join(ws.codexHome, "sessions/2026/10/25");
		cpSync(FIXTURES, join(ws.codexHome, "sessions"), { recursive: true });
		const at = Date.parse("2026-10-25T12:00:00.000Z");
		for (const name of readdirSync(day)) {
			const file = join(day, name);
			writeFileSync(file, readFileSync(file, "utf8").replaceAll("__CWD__", JSON.stringify(ws.repo).slice(1, -1)));
			const when = (name.includes("aaaaaaaa") ? at - 5 * HOUR : at - 4 * 60_000) / 1000;
			utimesSync(file, when, when);
		}
		const options = { env: ws.env, cwd: ws.repo, now: at, git: ws.git };
		const journey = collectJourney(collectRewind({ ...options, codexHome: ws.codexHome }), options);
		expect(journey.waiting.sessions.map((session) => session.question)).toEqual([
			expect.stringContaining("cap be 30s or 60s"),
		]);
		expect(journey.running.sessions).toEqual(["카드 테스트가 가끔 깨지는 원인을 찾아줘"]);
		const text = renderJourney(journey, { lang: "en", width: 100 });
		expect(text).toMatch(/⏳ A session waits for your answer: Add retry/u);
		expect(text).toMatch(/● Another session: 카드 테스트가/u);
	});
});

describe("the readers behind the journey", () => {
	it("reads Summary-ko and a dropped Status only from a plan's first 40 lines and never from a code fence", () => {
		expect(summaryKoOf("# T\n\nSummary-ko: 한 줄\n")).toBe("한 줄");
		expect(summaryKoOf("# T\n\n```\nSummary-ko: nope\n```\n")).toBeNull();
		expect(droppedStatusOf("# T\n\n**Status:** dropped (x)\n")).toBe("dropped");
		expect(droppedStatusOf("# T\n\nStatus: canceled\n")).toBe("cancelled");
		expect(droppedStatusOf("# T\n\nStatus: active\n")).toBeNull();
		expect(droppedStatusOf(`${"x\n".repeat(45)}Status: dropped\n`)).toBeNull();
	});

	it("reads an IMPOSSIBLE note under an open row, but not one quoted in inline code or a fence", () => {
		const rows = planRowsDetailed(
			"## Todos\n\n- [ ] 1. A\n  IMPOSSIBLE: no tab\n- [ ] 2. B\n  write `IMPOSSIBLE: x` here\n- [x] 3. C\n\n```\n- [ ] 4. fenced\n  IMPOSSIBLE: y\n```\n",
		);
		expect(rows.map((row) => [row.done, row.impossible])).toEqual([
			[false, "no tab"],
			[false, null],
			[true, null],
		]);
	});

	it("keeps a north-star bar unknown when its measuring row is not in the plan", () => {
		const star = parseNorthStar(
			"## North star\n\n| Measure | Bar | How |\n|---|---|---|\n| Speed | fast | row 7 |\n\n## Todos\n\n- [ ] 1. One\n",
		);
		expect(star?.measures).toEqual([{ name: "Speed", bar: "fast", row: "7", met: null }]);
	});
});

// A project that keeps its plans in a top-level `plans/` folder (the umbrella of the product family does): the journey
// reads them there, dates them by file change time, finds the north star among them, and does not lose the recent ones
// behind a long list of old plans.
describe("plans kept in a top-level plans folder", () => {
	function project(): Workspace {
		const now = Date.now();
		const home = realpathSync(mkdtempSync(join(tmpdir(), "adhd-journey-top-")));
		cleanups.push(home);
		const repo = join(home, "repo");
		const top = join(repo, "plans");
		mkdirSync(top, { recursive: true });
		mkdirSync(join(repo, ".litcodex", "plans"), { recursive: true });
		const put = (dir: string, name: string, text: string, ageMs: number): void => {
			const path = join(dir, name);
			writeFileSync(path, text);
			utimesSync(path, (now - ageMs) / 1000, (now - ageMs) / 1000);
		};
		// Sixty old plans sort before the recent ones; none may push a recent plan out of the read.
		for (let n = 0; n < 60; n++)
			put(top, `2026-01-${String(n).padStart(2, "0")}-old.md`, plan(`Old ${n}`, ["- [x] 1. One"]), 90 * DAY);
		put(top, "2026-12-12-bench.md", plan("Bench", ["- [x] 1. One", "- [x] 2. Two"]), 6 * DAY);
		// Rows under a heading of the plan's own (`## Rows`) still count in a top-level plan, as in a plan of any project.
		put(
			top,
			"2026-12-16-batch.md",
			"# Batch finish\n\n## Rows\n\n- [x] 0. One\n- [x] A. Two\n- [x] B. Three\n\n## Done when\n\n- [x] check\n",
			3 * DAY,
		);
		put(top, "2026-12-18-port.md", plan("Port", ["- [x] 1. One", "- [x] 2. Two", "- [ ] 3. Three"]), 1 * DAY);
		put(top, "2026-12-19-hud.md", plan("HUD", ["- [x] 1. One", "- [ ] 2. Two", "- [ ] 3. Three"]), HOUR);
		put(
			top,
			"2026-12-15-redesign.md",
			`# Redesign\n\n## North star\n\n| Measure | Bar | How it is measured |\n|---|---|---|\n| Score | not below vanilla | row 1 |\n| Cost | no cap | row 2 |\n\n## Todos\n\n- [x] 1. The score check\n- [ ] 2. The cost check\n`,
			4 * DAY,
		);
		put(join(repo, ".litcodex", "plans"), "2026-07-07-july.md", plan("July", ["- [x] 1. One"]), 165 * DAY);
		return {
			home,
			repo,
			env: { HOME: home, CODEX_HOME: join(home, "codex") },
			git: () => null,
			now,
			codexHome: join(home, "codex"),
		};
	}

	it("lists the plans of the last seven days from plans/ by their change time, oldest first", () => {
		const journey = journeyOf(project());
		const finished = journey.stations.filter((station) => station.mark === "done").map((station) => station.plan);
		expect(finished).toEqual(["2026-12-12-bench.md", "2026-12-16-batch.md"]);
		expect(journey.stations.find((station) => station.plan === "2026-12-16-batch.md")).toMatchObject({
			done: 4,
			total: 4,
		});
		const planned = journey.stations.map((station) => station.plan);
		expect(planned).not.toContain("2026-07-07-july.md");
		expect(planned.some((name) => name?.includes("-old.md"))).toBe(false);
		expect(journey.stations.find((station) => station.mark === "next")?.plan).toBe("2026-12-19-hud.md");
	});

	it("finds the north star in a plan under plans/ and totals the open plans' rows", () => {
		const journey = journeyOf(project());
		expect(journey.northStar?.plan).toBe("2026-12-15-redesign.md");
		expect([journey.northStar?.met, journey.northStar?.total, journey.northStar?.known]).toEqual([1, 2, true]);
		expect(journey.roadmap).toEqual({ done: 4, total: 8 });
	});
});
