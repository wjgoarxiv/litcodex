import { mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { CardStatus } from "./card-status.js";
import { displayWidth } from "./hud.js";
import { recordLiveStepStart, recordTurnStart, writeThreadPointer } from "./live-step.js";
import {
	createRunScene,
	PANEL_ROWS,
	panelClear,
	panelFrame,
	type RunPanelView,
	readRunPanel,
	renderRunPanel,
} from "./run-panel.js";
import { recordWorkflowTurn } from "./workflow-map.js";

const ESC = "\u001b";
const SGR = /\u001b\[[0-9;]*m/gu;

const STATUS: CardStatus = {
	version: 1,
	thread: "019a0000-bbbb-7000-8000-000000000002",
	state: "ignited",
	mode: "lit-loop",
	look: null,
	ignitedAt: 10_000,
	map: {
		family: "main",
		next: null,
		cells: [
			{ key: "interview", icon: "🧭", word: "interview", state: "done", label: null, progress: null },
			{ key: "work", icon: "🔨", word: "work", state: "current", label: "WORK", progress: { done: 3, total: 7 } },
			{ key: "review", icon: "🔍", word: "review", state: "pending", label: null, progress: null },
		],
	},
	step: { tool: "Bash", startedAt: 70_000 },
	lastStepAt: 70_000,
	lastTool: null,
	turnStartedAt: 10_000,
	turnEndedAt: null,
	working: true,
	usage: null,
	branch: null,
	workspace: "beta",
	cardOpenedAt: null,
	now: 82_000,
};

const VIEW: RunPanelView = { status: STATUS, checklist: { state: "current", label: "Run the tests (테스트 실행)" } };

describe("renderRunPanel", () => {
	it("draws four plain rows: route with the turn clock, stage map, current step, checklist", () => {
		expect(renderRunPanel(VIEW, { width: 100, color: false, now: 82_000 })).toEqual([
			"🔥 LIT · lit-loop · 1:12",
			"✓ interview ── ● work 3/7 ── ○ review",
			"Running: Bash, 0:12",
			"▸ Run the tests (테스트 실행)",
		]);
	});

	it("waits, dimmed, until a LIT turn starts", () => {
		const rows = renderRunPanel({ status: null, checklist: null }, { width: 80, color: true, now: 0 });
		expect(rows).toHaveLength(PANEL_ROWS);
		expect(rows[0]).toContain("🔥 LIT · ready");
		expect(rows[0]?.startsWith(`${ESC}[2m`)).toBe(true);
	});

	it("says the same words in colour", () => {
		const plain = renderRunPanel(VIEW, { width: 100, color: false, now: 82_000 });
		const coloured = renderRunPanel(VIEW, { width: 100, color: true, now: 82_000 });
		expect(coloured.join("\n")).toContain(ESC);
		const said = (rows: string[]): string[] => rows.map((row) => row.replace(SGR, "").replace(/[ ·]+/gu, " ").trim());
		expect(said(coloured)).toEqual(said(plain));
	});

	it.each([40, 60, 120])("keeps every row within %i cells", (width) => {
		const long: RunPanelView = {
			status: { ...STATUS, step: { tool: `mcp server · ${"long tool name ".repeat(10)}`, startedAt: 70_000 } },
			checklist: { state: "pending", label: "한국어 체크리스트 항목이 아주 길게 이어지는 경우 ".repeat(4) },
		};
		for (const color of [false, true]) {
			const rows = renderRunPanel(long, { width, color, now: 82_000 });
			expect(rows).toHaveLength(PANEL_ROWS);
			for (const row of rows) expect(displayWidth(row.replace(SGR, ""))).toBeLessThanOrEqual(width);
		}
	});

	it("strips control characters from record text", () => {
		const hostile: RunPanelView = {
			status: { ...STATUS, mode: `lit${ESC}[2J`, step: { tool: `Ba${ESC}]0;x\u0007sh`, startedAt: 70_000 } },
			checklist: { state: "current", label: `do${ESC}[31m it` },
		};
		const rows = renderRunPanel(hostile, { width: 100, color: false, now: 82_000 });
		expect(rows.join("")).not.toContain(ESC);
		expect(rows.join("")).not.toContain("\u0007");
	});

	it("ticks the last stage of finished work", () => {
		const cells = (STATUS.map?.cells ?? []).map((cell) =>
			cell.key === "work" ? { ...cell, progress: { done: 7, total: 7 } } : cell,
		);
		const done = { key: "done", icon: "", word: "done", state: "pending", label: null, progress: null } as const;
		const status: CardStatus = {
			...STATUS,
			map: { family: "main", next: null, cells: [...cells, done] },
			state: "complete",
			look: "done",
			step: null,
			working: false,
		};
		for (const color of [false, true]) {
			const rows = renderRunPanel({ status, checklist: null }, { width: 100, color, now: 82_000 });
			expect(rows[1]?.replace(SGR, "")).toBe("✓ interview ── ✓ work ── ✓ done");
		}
	});

	it("says what it cannot read, inside its four rows", () => {
		for (const width of [40, 80]) {
			for (const view of [VIEW, { status: null, checklist: null }]) {
				const rows = renderRunPanel(
					{ ...view, unreadable: ["workflow record", "live step"] },
					{ width, color: true, now: 82_000 },
				);
				expect(rows).toHaveLength(PANEL_ROWS);
				expect(rows.join("\n")).toContain("cannot read workflow record");
				expect(rows[0]?.replace(SGR, "")).toContain("LIT");
			}
		}
	});

	it("keeps the four rows when there is no map, no step and no checklist", () => {
		const rows = renderRunPanel(
			{ status: { ...STATUS, map: null, step: null, working: false }, checklist: null },
			{ width: 80, color: false, now: 82_000 },
		);
		expect(rows).toHaveLength(PANEL_ROWS);
		expect(rows[0]).toContain("🔥 LIT · lit-loop");
	});
});

describe("panelFrame and panelClear", () => {
	it("draws below the child's rows inside a cursor save and restore", () => {
		const frame = panelFrame(["a", "b", "c", "d"], { childRows: 36, cursorVisible: true });
		expect(frame.startsWith(`${ESC}7${ESC}[?25l`)).toBe(true);
		for (let index = 0; index < PANEL_ROWS; index++) expect(frame).toContain(`${ESC}[${37 + index};1H`);
		expect(frame.endsWith(`${ESC}8${ESC}[?25h`)).toBe(true);
	});

	it("leaves the cursor hidden when the child hid it", () => {
		const frame = panelFrame(["a", "b", "c", "d"], { childRows: 36, cursorVisible: false });
		expect(frame.endsWith(`${ESC}8`)).toBe(true);
	});

	it("clears the panel rows, resets the scroll region and puts the cursor below the child", () => {
		const clear = panelClear(36);
		expect(clear.startsWith(`${ESC}[r`)).toBe(true);
		for (let index = 0; index < PANEL_ROWS; index++) expect(clear).toContain(`${ESC}[${37 + index};1H${ESC}[2K`);
		expect(clear.endsWith(`${ESC}[37;1H${ESC}[?25h`)).toBe(true);
	});
});

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const OLD = "019a0000-aaaa-7000-8000-000000000001";
const NEW = "019a0000-bbbb-7000-8000-000000000002";

describe("readRunPanel", () => {
	function setup(): { env: NodeJS.ProcessEnv; cwd: string; other: string } {
		const home = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-run-panel-")));
		roots.push(home);
		const cwd = join(home, "work", "beta");
		const other = join(home, "work", "alpha");
		mkdirSync(cwd, { recursive: true });
		mkdirSync(other, { recursive: true });
		return { env: { HOME: home, CODEX_HOME: join(home, ".codex") }, cwd, other };
	}

	it("waits while no LIT session in the run folder was active after the run started", () => {
		const { env, cwd, other } = setup();
		writeThreadPointer(env, OLD, cwd, 1_000);
		recordWorkflowTurn(cwd, OLD, "turn-old", "lit-loop", 1_000);
		writeThreadPointer(env, NEW, other, 9_000);
		recordWorkflowTurn(other, NEW, "turn-new", "lit-loop", 9_000);
		expect(readRunPanel(env, cwd, 5_000, 10_000).status).toBeNull();
	});

	it("follows the newest session in the run folder once it is active", () => {
		const { env, cwd } = setup();
		writeThreadPointer(env, OLD, cwd, 1_000);
		writeThreadPointer(env, NEW, cwd, 6_000);
		recordWorkflowTurn(cwd, NEW, "turn-new", "lit-loop", 6_000);
		recordTurnStart(cwd, NEW, 6_000);
		recordLiveStepStart(cwd, NEW, { tool: "Bash", toolUseId: "t1" }, 7_000);
		const view = readRunPanel(env, cwd, 5_000, 8_000);
		expect(view.status?.thread).toBe(NEW);
		expect(view.status?.step?.tool).toBe("Bash");
		expect(renderRunPanel(view, { width: 80, color: false, now: 8_000 })[2]).toBe("Running: Bash, 0:01");
	});

	it("names the records of its session that it cannot read", () => {
		const { env, cwd } = setup();
		writeThreadPointer(env, NEW, cwd, 6_000);
		recordWorkflowTurn(cwd, NEW, "turn-new", "lit-loop", 6_000);
		expect(readRunPanel(env, cwd, 5_000, 8_000).unreadable ?? []).toEqual([]);
		writeFileSync(join(cwd, ".litcodex/workflow-map", `${NEW}.json`), "{bad");
		const view = readRunPanel(env, cwd, 5_000, 8_000);
		expect(view.unreadable).toEqual(["workflow record"]);
		const scene = createRunScene({ ...env, LITCODEX_HUD_GLYPHS: "square" }, cwd, 5_000, () => 8_000);
		scene.read({ rows: 7, width: 79 });
		expect(scene.rows().join("\n").replace(SGR, "")).toContain("cannot read workflow record");
	});

	it("names a session pointer that broke after the run started, and no older one", () => {
		const { env, cwd } = setup();
		const pointers = join(env["CODEX_HOME"] as string, "litcodex/lit-loop/threads");
		mkdirSync(pointers, { recursive: true });
		const broken = join(pointers, `${OLD}.json`);
		writeFileSync(broken, "{bad");
		utimesSync(broken, 4, 4);
		expect(readRunPanel(env, cwd, 5_000, 8_000).unreadable ?? []).toEqual([]);
		utimesSync(broken, 7, 7);
		expect(readRunPanel(env, cwd, 5_000, 8_000).unreadable).toEqual(["session pointer"]);
	});

	it("picks up an older session the user resumed in the run folder", () => {
		const { env, cwd } = setup();
		writeThreadPointer(env, OLD, cwd, 1_000);
		recordWorkflowTurn(cwd, OLD, "turn-2", "lit-plan", 6_000);
		expect(readRunPanel(env, cwd, 5_000, 8_000).status?.mode).toBe("lit-plan");
	});
});
