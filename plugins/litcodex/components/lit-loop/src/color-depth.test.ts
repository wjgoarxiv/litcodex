// What colour LitCodex draws for what a terminal announces, and what it never draws. No test here starts Codex.
import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import type { CardStatus } from "./card-status.js";
import { COLORS_ENV, colorChoice } from "./color-depth.js";
import { displayWidth } from "./hud.js";
import { hudCommand } from "./hud-cli.js";
import { in256 } from "./hud-paint.js";
import { endLiveStep, recordLiveStepStart, recordTurnStart, writeThreadPointer } from "./live-step.js";
import { createRunScene, renderRunPanel } from "./run-panel.js";
import { statuslineCommand, statuslineText } from "./statusline.js";
import { recordWorkflowTurn, workflowMapCells } from "./workflow-map.js";

const ESC = "\u001b";
const DARK = `${ESC}]11;rgb:0d0d/1111/1717${ESC}\\`;
const TRUE_COLOR = /\u001b\[[0-9;]*[34]8;2;/u;
const PALETTE = /\u001b\[[0-9;]*[34]8;5;\d+/u;
const FILL = /\u001b\[[0-9;]*48;5;\d+/u;
const FRAME_TOP = "╭─";
const ID = "019a0000-dddd-7000-8000-000000000007";
const NOW = 1_800_000_000_000;

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const MAP = workflowMapCells("start-work", {
	work: { done: 2, total: 5, next: "Wire the command", status: "active" },
	goals: null,
	plan: "published",
	research: null,
});

function status(over: Partial<CardStatus> = {}): CardStatus {
	return {
		version: 1,
		thread: ID,
		state: "ignited",
		mode: "start-work",
		look: null,
		ignitedAt: NOW - 60_000,
		map: MAP,
		step: { tool: "Bash", startedAt: NOW - 12_000 },
		lastStepAt: null,
		lastTool: "Bash",
		turnStartedAt: NOW - 60_000,
		turnEndedAt: null,
		working: true,
		usage: null,
		branch: "main",
		workspace: "beta",
		cardOpenedAt: null,
		now: NOW,
		...over,
	} as CardStatus;
}

const TERMINALS = {
	truecolor: { TERM: "xterm-256color", COLORTERM: "truecolor" },
	"windows terminal": { WT_SESSION: "1" },
	"256 colours only": { TERM: "xterm-256color" },
	"tmux without COLORTERM": { TERM: "screen-256color" },
	"Terminal.app": { TERM: "xterm-256color", TERM_PROGRAM: "Apple_Terminal" },
	"no TERM": {},
	"a plain xterm": { TERM: "xterm" },
} as const;

describe("colorChoice", () => {
	it.each([
		["truecolor", "truecolor", false],
		["windows terminal", "truecolor", false],
		["256 colours only", "256", false],
		["tmux without COLORTERM", "256", false],
		["Terminal.app", "256", true],
		["no TERM", "unknown", false],
		["a plain xterm", "unknown", false],
	] as const)("%s: depth %s, assumed light %s", (name, depth, assumeLight) => {
		const choice = colorChoice(TERMINALS[name]);
		expect(choice.depth).toBe(depth);
		expect(choice.assumeLight).toBe(assumeLight);
		expect(choice.reason).not.toBe("");
		expect(choice.reason).not.toContain("\n");
	});

	it("never turns colour on against NO_COLOR, and never reads a forced depth as a light ground", () => {
		expect(colorChoice({ ...TERMINALS.truecolor, NO_COLOR: "1" }).depth).toBe("none");
		expect(colorChoice({ ...TERMINALS.truecolor, NO_COLOR: "" }).depth).toBe("none");
		expect(colorChoice({ ...TERMINALS.truecolor, TERM: "dumb" }).depth).toBe("none");
		expect(colorChoice({ ...TERMINALS.truecolor, TERM: "dumb", [COLORS_ENV]: "truecolor" }).depth).toBe("none");
		expect(colorChoice({ ...TERMINALS.truecolor, LANG: "C" }).depth).toBe("none");
		expect(colorChoice({ ...TERMINALS.truecolor, LANG: "en_US.UTF-8", LC_CTYPE: "C" }).depth).toBe("none");
		expect(colorChoice({ ...TERMINALS.truecolor, TERM: "DUMB" }).depth).toBe("none");
		expect(colorChoice({ ...TERMINALS.truecolor, LANG: "en_US.UTF-8" }).depth).toBe("truecolor");
		const forced = colorChoice({ ...TERMINALS["Terminal.app"], [COLORS_ENV]: "256" });
		expect(forced).toMatchObject({ depth: "256", assumeLight: false });
		expect(colorChoice({ ...TERMINALS["no TERM"], [COLORS_ENV]: "truecolor" }).depth).toBe("truecolor");
		expect(colorChoice({ ...TERMINALS["no TERM"], [COLORS_ENV]: "24bit" }).depth).toBe("truecolor");
		expect(colorChoice({ ...TERMINALS["no TERM"], [COLORS_ENV]: " 24BIT " }).depth).toBe("truecolor");
		expect(colorChoice({ ...TERMINALS["256 colours only"], [COLORS_ENV]: "nonsense" }).depth).toBe("256");
	});

	it("takes a background hint from Terminal.app as an answer, so the card is drawn", () => {
		expect(colorChoice({ ...TERMINALS["Terminal.app"], COLORFGBG: "15;0" }).assumeLight).toBe(false);
	});

	it("says why in one line and names the one thing that changes it", () => {
		expect(colorChoice(TERMINALS["Terminal.app"]).reason).toContain(`${COLORS_ENV}=256`);
		expect(colorChoice(TERMINALS["no TERM"]).reason).toContain(`${COLORS_ENV}=256`);
		expect(colorChoice({ NO_COLOR: "1" }).reason).toContain("NO_COLOR");
		expect(colorChoice(TERMINALS["256 colours only"]).reason).toContain("TERM=xterm-256color");
	});
});

// ── The status line ─────────────────────────────────────────────────────────

function temp(): string {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-depth-")));
	roots.push(root);
	return root;
}

async function statusLine(env: NodeJS.ProcessEnv): Promise<string> {
	const home = temp();
	const all = { HOME: home, CODEX_HOME: join(home, ".codex"), COLUMNS: "100", ...env };
	const cwd = join(home, "beta");
	mkdirSync(cwd, { recursive: true });
	writeThreadPointer(all, ID, cwd, NOW - 1_000);
	recordWorkflowTurn(cwd, ID, "turn-1", "start-work", NOW - 1_000);
	recordTurnStart(cwd, ID, NOW - 1_000);
	recordLiveStepStart(cwd, ID, { tool: "Bash", toolUseId: "call-1" }, NOW - 1_000);
	const stdin = new PassThrough();
	stdin.end("");
	let out = "";
	await statuslineCommand([], {
		stdin,
		stdout: { write: (text: string) => (out += text) },
		env: all,
		now: () => NOW,
	});
	return out;
}

describe("the status line on each terminal", () => {
	it("prints no 24-bit escape on a terminal that announces only 256 colours, and keeps the colour", async () => {
		const line = await statusLine(TERMINALS["256 colours only"]);
		expect(line).toContain("LIT · start-work");
		expect(line).not.toMatch(TRUE_COLOR);
		expect(line).toMatch(PALETTE);
	});

	it("prints no 24-bit escape on tmux without COLORTERM either", async () => {
		expect(await statusLine(TERMINALS["tmux without COLORTERM"])).not.toMatch(TRUE_COLOR);
	});

	it("keeps 24-bit colour on a truecolor terminal", async () => {
		expect(await statusLine(TERMINALS.truecolor)).toMatch(TRUE_COLOR);
	});

	it("keeps the released colour where the terminal announces nothing (a host may drop TERM and COLORTERM)", async () => {
		expect(await statusLine(TERMINALS["no TERM"])).toMatch(TRUE_COLOR);
	});

	it("draws the plain, light-ground form on Terminal.app with no background hint", async () => {
		const line = await statusLine(TERMINALS["Terminal.app"]);
		expect(line).not.toMatch(TRUE_COLOR);
		expect(line).not.toContain(`${ESC}[2m`);
	});

	it("prints no colour under NO_COLOR", async () => {
		expect(await statusLine({ ...TERMINALS.truecolor, NO_COLOR: "1" })).not.toContain(ESC);
	});

	it("statuslineText takes the 256 palette on request, with the same characters", () => {
		const options = { width: 100, color: true } as const;
		const strip = (text: string): string => text.replace(/\u001b\[[0-9;]*m/gu, "");
		const full = statuslineText(status(), options);
		const fewer = statuslineText(status(), { ...options, depth: 256 });
		expect(strip(fewer)).toBe(strip(full));
		expect(full).toMatch(TRUE_COLOR);
		expect(fewer).not.toMatch(TRUE_COLOR);
		expect(fewer).toMatch(PALETTE);
	});
});

// ── litcodex hud ────────────────────────────────────────────────────────────

class Keyboard extends EventEmitter {
	readonly isTTY: boolean = true;
	setRawMode(): void {}
	resume(): void {}
	pause(): void {}
	type(text: string): void {
		this.emit("data", Buffer.from(text));
	}
}

const turn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** `asks`: the turn ended with a question, so the card is the amber "your turn" look. */
function openHud(env: NodeJS.ProcessEnv, size = { columns: 100, rows: 30 }, asks = false) {
	const home = temp();
	const all = { HOME: home, CODEX_HOME: join(home, ".codex"), LITCODEX_HUD_GLYPHS: "square", ...env };
	const cwd = join(home, "beta");
	mkdirSync(cwd, { recursive: true });
	writeThreadPointer(all, ID, cwd, NOW - 1_000);
	recordWorkflowTurn(cwd, ID, "turn-1", "start-work", NOW - 1_000);
	recordTurnStart(cwd, ID, NOW - 1_000);
	recordLiveStepStart(cwd, ID, { tool: "Bash", toolUseId: "call-1" }, NOW - 1_000);
	if (asks) endLiveStep(cwd, ID, NOW - 500, true, "asks the person");
	const out: string[] = [];
	const stdin = new Keyboard();
	const signals = new EventEmitter();
	const done = hudCommand([], {
		stdin,
		stdout: { write: (text: string) => out.push(text), isTTY: true, ...size },
		stderr: { write: () => true },
		env: all,
		signals,
		now: () => NOW,
		suspend: () => undefined,
	});
	const stop = async (): Promise<string> => {
		signals.emit("SIGTERM");
		await done;
		return out.join("");
	};
	return { stdin, stop };
}

describe("litcodex hud on each terminal", () => {
	it("draws the framed card in 256 colours, with no 24-bit escape, where only 256 are announced", async () => {
		const hud = openHud(TERMINALS["256 colours only"]);
		await turn();
		const drawn = await hud.stop();
		expect(drawn).toContain(FRAME_TOP);
		expect(drawn).toContain("start-work");
		expect(drawn).not.toMatch(TRUE_COLOR);
		expect(drawn).toMatch(FILL);
	});

	it("draws the card in 24-bit colour on a truecolor terminal", async () => {
		const hud = openHud(TERMINALS.truecolor);
		await turn();
		const drawn = await hud.stop();
		expect(drawn).toContain(FRAME_TOP);
		expect(drawn).toMatch(TRUE_COLOR);
	});

	it("sends exactly what the release sent where the terminal announces nothing: plain lines, the amber tint in 24-bit", async () => {
		for (const terminal of [TERMINALS["a plain xterm"], TERMINALS["no TERM"]]) {
			const hud = openHud(terminal, { columns: 100, rows: 30 }, true);
			await turn();
			const drawn = await hud.stop();
			expect(drawn).toContain("start-work");
			expect(drawn).not.toContain(FRAME_TOP);
			expect(drawn).toContain(`${ESC}[1m${ESC}[38;2;255;175;60m`);
			expect(drawn).not.toMatch(PALETTE);
		}
	});

	it("draws the plain form with its pill in the palette where 256 colours are announced and the ground is light", async () => {
		const hud = openHud({ ...TERMINALS["256 colours only"], COLORFGBG: "0;15" }, { columns: 100, rows: 30 }, true);
		await turn();
		const drawn = await hud.stop();
		expect(drawn).not.toContain(FRAME_TOP);
		expect(drawn).not.toMatch(TRUE_COLOR);
		expect(drawn).toMatch(FILL);
	});

	it("keeps the plain lines on Terminal.app until the terminal answers that its ground is dark", async () => {
		const hud = openHud(TERMINALS["Terminal.app"]);
		await turn();
		hud.stdin.type(DARK);
		const drawn = await hud.stop();
		expect(drawn.indexOf("start-work")).toBeGreaterThanOrEqual(0);
		expect(drawn.indexOf(FRAME_TOP)).toBeGreaterThan(drawn.indexOf("start-work"));
		expect(drawn).not.toMatch(TRUE_COLOR);
	});

	it("draws the card on Terminal.app when the person asks for it", async () => {
		const hud = openHud({ ...TERMINALS["Terminal.app"], [COLORS_ENV]: "256" });
		await turn();
		const drawn = await hud.stop();
		expect(drawn).toContain(FRAME_TOP);
		expect(drawn).not.toMatch(TRUE_COLOR);
	});

	it("draws every line within the window, in 256 colours as in 24-bit, down to the narrowest card", async () => {
		for (const columns of [40, 41, 52, 80]) {
			const hud = openHud(TERMINALS["256 colours only"], { columns, rows: 30 });
			await turn();
			const drawn = await hud.stop();
			const rows = drawn
				.replace(/\u001b\[[0-9;]*[A-Za-z]/gu, "\n")
				.split("\n")
				.filter((row) => row !== "");
			for (const row of rows) expect(displayWidth(row), `${columns}: ${row}`).toBeLessThanOrEqual(columns);
			expect(drawn.replace(/\u001b\[[0-9;]*m/gu, "").match(/LIT/gu)?.length, `${columns} badge`).toBe(1);
		}
	});

	it("draws the badge once in the card, in 256 colours and in 24-bit", async () => {
		for (const terminal of [TERMINALS["256 colours only"], TERMINALS.truecolor]) {
			const hud = openHud(terminal);
			await turn();
			const drawn = await hud.stop();
			expect(drawn.replace(/\u001b\[[0-9;]*m/gu, "").match(/LIT/gu)?.length).toBe(1);
		}
	});
});

// ── in256 ───────────────────────────────────────────────────────────────────

describe("in256", () => {
	it("converts the escapes the renderer emits: one colour, two in one sequence, and a palette colour it leaves alone", () => {
		expect(in256(`${ESC}[38;2;255;0;0mred${ESC}[0m`)).toBe(`${ESC}[38;5;196mred${ESC}[0m`);
		expect(in256(`${ESC}[1;38;2;0;0;0;48;2;255;255;255mx`)).toBe(`${ESC}[1;38;5;16;48;5;231mx`);
		expect(in256(`${ESC}[38;5;38m${ESC}[48;5;2mx`)).toBe(`${ESC}[38;5;38m${ESC}[48;5;2mx`);
	});

	it("leaves a colour run in record text alone, such as a task name, beside real escapes", () => {
		const task = "fix 38;2;255;0;0 and 48;2;1;2;3 in the 138;2;4;5;6 table";
		const drawn = in256(`${ESC}[38;2;255;0;0m${task}${ESC}[0m`);
		expect(drawn).toBe(`${ESC}[38;5;196m${task}${ESC}[0m`);
		expect(in256(task)).toBe(task);
		expect(in256(`${ESC}[0m${task}`)).toBe(`${ESC}[0m${task}`);
	});

	it("leaves a half sequence alone instead of reading past it", () => {
		expect(in256(`${ESC}[38;2;255;0m`)).toBe(`${ESC}[38;2;255;0m`);
	});
});

// ── The panel of litcodex run ───────────────────────────────────────────────

describe("the run panel in 256 colours", () => {
	const view = {
		status: status(),
		checklist: null,
		session: { id: ID, folder: "~/beta", lastSeen: NOW },
		unreadable: [],
	};

	it("draws the same rows, with no 24-bit escape", () => {
		const options = { width: 79, color: true, now: NOW } as const;
		const strip = (text: string): string => text.replace(/\u001b\[[0-9;]*m/gu, "");
		const full = renderRunPanel(view, options);
		const fewer = renderRunPanel(view, { ...options, depth: 256 });
		expect(fewer.map(strip)).toEqual(full.map(strip));
		expect(full.join("")).toMatch(TRUE_COLOR);
		expect(fewer.join("")).not.toMatch(TRUE_COLOR);
		expect(fewer.join("")).toMatch(PALETTE);
	});

	it("takes the card's rows to the 256 palette on request", () => {
		const home = temp();
		const cwd = join(home, "beta");
		mkdirSync(cwd, { recursive: true });
		const scene = createRunScene({ HOME: home, CODEX_HOME: join(home, ".codex") }, cwd, 0, () => NOW);
		scene.read({ rows: 7, width: 99 });
		const rows = scene.rows(256);
		expect(rows.join("")).not.toMatch(TRUE_COLOR);
		expect(rows.join("")).toMatch(PALETTE);
		expect(scene.rows().join("")).toMatch(TRUE_COLOR);
		expect(scene.changes(20, 256)).not.toMatch(TRUE_COLOR);
	});
});
