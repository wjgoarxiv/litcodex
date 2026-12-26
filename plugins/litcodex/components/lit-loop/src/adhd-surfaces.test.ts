// The lit-adhd surfaces a person actually sees: no placeholder progress anywhere, the redesigned brief, the path
// from the recorded mode to the card's look, the rainbow-tinted HUD line, and the quiet offers that bring a person
// back. Fixtures only: the Codex records are the two copied sessions, and nothing reads the real Codex home.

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
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { adhdSuggestion, BREAK_MS, QUIET_MS, SUGGESTION } from "./adhd-suggest.js";
import { CARD_HTML } from "./card-html.js";
import { type CardStatus, cardStatusText, readCardStatus } from "./card-status.js";
import { runSessionStartHookCli } from "./hook-cli.js";
import { displayWidth, renderHud } from "./hud.js";
import { writeThreadPointer } from "./live-step.js";
import { briefHeadline, collectRewind, type GitRunner, renderBrief } from "./rewind.js";
import { recordLiveness } from "./session-liveness.js";
import { recordWorkflowTurn } from "./workflow-map.js";
import { readStack, recordStackEvent, stackRow } from "./workflow-stack.js";

const FIXTURES = fileURLToPath(new URL("../test/fixtures/rewind/sessions", import.meta.url));
const NOW = Date.parse("2026-10-25T12:00:00.000Z");
const SESSION_A = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
/** Any of the shapes of a stand-in for a number: `?/?`, `k/?`, `[???]`, or a run of question marks. */
const PLACEHOLDER = /\?\/|\/\?|\[\s*\?+\s*\]|\?{2,}/u;

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

interface Scratch {
	readonly base: string;
	readonly home: string;
	readonly codexHome: string;
	readonly workspace: string;
}

function scratch(): Scratch {
	const base = realpathSync(mkdtempSync(join(tmpdir(), "adhd-surfaces-")));
	roots.push(base);
	const home = join(base, "home");
	const codexHome = join(home, ".codex");
	const workspace = join(base, "ws");
	mkdirSync(workspace, { recursive: true });
	cpSync(FIXTURES, join(codexHome, "sessions"), { recursive: true });
	const day = join(codexHome, "sessions/2026/10/25");
	for (const name of readdirSync(day)) {
		const file = join(day, name);
		// JSON-encode the path so Windows backslashes become valid JSON escape sequences.
		writeFileSync(file, readFileSync(file, "utf8").replaceAll("__CWD__", JSON.stringify(workspace).slice(1, -1)));
		const when = name.includes("aaaaaaaa") ? NOW - 5 * 3_600_000 : NOW - 4 * 60_000;
		utimesSync(file, when / 1000, when / 1000);
	}
	return { base, home, codexHome, workspace };
}

const collect = (s: Scratch, git: GitRunner = () => null) =>
	collectRewind({ env: { HOME: s.home, CODEX_HOME: s.codexHome }, cwd: s.workspace, now: NOW, git });

/** A git stand-in that knows one worktree with a branch and two recent commits. */
const fakeGit =
	(root: string): GitRunner =>
	(_cwd, args) => {
		if (args.includes("--show-toplevel")) return `${root}\n`;
		if (args.includes("--porcelain")) return `worktree ${root}\nHEAD 0000000\nbranch refs/heads/feat/retry\n`;
		if (args.includes("--format=%s")) return "Add retry to the sync job\n";
		if (args.includes("--format=%cs%x09%s"))
			return "2026-10-25\tAdd retry to the sync job\n2026-10-24\tSplit the sync client\n";
		return null;
	};

function writePlan(workspace: string, done: number, total: number): void {
	const rows = Array.from({ length: total }, (_, index) => `- [${index < done ? "x" : " "}] step ${index + 1}`);
	mkdirSync(join(workspace, ".litcodex/plans"), { recursive: true });
	writeFileSync(join(workspace, ".litcodex/plans/sync.md"), `# Sync\n\n## Todos\n\n${rows.join("\n")}\n`);
}

describe("no placeholder progress on any surface", () => {
	it("a brief over sessions with unknown totals writes no placeholder, only the facts in words", () => {
		const s = scratch();
		const result = collect(s);
		expect(result.sessions.every((session) => session.gauge === null)).toBe(true);
		const brief = renderBrief(result);
		expect(brief).not.toMatch(PLACEHOLDER);
		expect(JSON.stringify(result)).not.toMatch(PLACEHOLDER);
		expect(brief).toContain("1 step · 6m · last: shell");
	});

	it("a known total still draws the gauge", () => {
		const s = scratch();
		writePlan(s.workspace, 3, 5);
		const brief = renderBrief(collect(s, fakeGit(s.workspace)));
		expect(brief).toContain("▉▉▉░░ 3/5");
		expect(brief).not.toMatch(PLACEHOLDER);
	});

	it("a frame with a count but no total says `step n` and the stack row has no placeholder", () => {
		const s = scratch();
		recordStackEvent(s.workspace, SESSION_A, { type: "start", skill: "lit-loop" }, new Date(NOW - 3_600_000));
		recordStackEvent(
			s.workspace,
			SESSION_A,
			{ type: "record", family: "loop", stage: "RED", n: 2 },
			new Date(NOW - 3_000_000),
		);
		recordStackEvent(s.workspace, SESSION_A, { type: "start", skill: "lit-brainstorm" }, new Date(NOW - 2_000_000));
		const row = stackRow(readStack(s.workspace, SESSION_A));
		expect(row).toContain("lit-loop (RED, step 2)");
		expect(row).not.toMatch(PLACEHOLDER);
		const result = collect(s);
		expect(renderBrief(result)).toContain("paused: lit-loop RED step 2");
		expect(renderBrief(result)).not.toMatch(PLACEHOLDER);
	});

	it("the card page draws a frame without a total as words and a pulse, never a placeholder", () => {
		expect(CARD_HTML).not.toMatch(PLACEHOLDER);
		expect(CARD_HTML).toContain("frameMark(k.running,true)");
		expect(CARD_HTML).toContain("pbar");
	});
});

describe("the redesigned brief", () => {
	it("uses only marks the Codex terminal draws: no # heading and no > quote starts a line", () => {
		const s = scratch();
		writePlan(s.workspace, 1, 4);
		const brief = renderBrief(collect(s, fakeGit(s.workspace)));
		const open = brief.split("\n").filter((line) => /^\s*(#|>)/u.test(line));
		expect(open).toEqual([]);
		expect(brief).toContain("**WAITS ON YOU**");
		expect(brief).toContain("╭─ Recommended next step");
	});

	it("opens with a headline, then a card per live session grouped by worktree, a timeline and one boxed next step", () => {
		const s = scratch();
		writePlan(s.workspace, 1, 4);
		const result = collect(s, fakeGit(s.workspace));
		const brief = renderBrief(result);
		const lines = brief.split("\n");
		// Two other sessions work in this repo, one waiting on the user: the open plan waits, and `go` is not offered.
		expect(briefHeadline(result)).toContain(
			"next: answer aaaaaaaa in ws: it waits on you; 1 more lane still at work",
		);
		expect(lines[0]).toMatch(/^\*\*✅ Done so far:\*\* nothing finished in this window/u);
		expect(lines[1]).toMatch(/^\*\*▶ Doing now:\*\* 1 running · 1 waits on you/u);
		expect(lines[2]).toMatch(/^\*\*⏭ Next:\*\* answer aaaaaaaa in ws/u);
		expect(brief).toContain("🌿 `feat/retry` · **ws**");
		expect(brief).toMatch(/- 🟡 \*\*WAITS ON YOU\*\* · `aaaaaaaa` · \d+h ago/u);
		expect(brief).toMatch(/- 🟢 \*\*RUNNING\*\* · `bbbbbbbb` · \d+[mh] ago/u);
		for (const label of ["⏳", "✅ Done:", "▶ Next:"]) expect(brief).toContain(label);
		expect(brief).toContain("answer its question");
		const order = [
			"🗺️ **Roadmap**",
			"✓ `2026-10-24`",
			"✓ `2026-10-25`",
			"▶ `2026-10-25`",
			"○ `later`",
			"╭─ Recommended next step",
		].map((mark) => brief.indexOf(mark));
		expect(order.every((index) => index >= 0)).toBe(true);
		expect([...order].sort((a, b) => a - b)).toEqual(order);
		expect(brief).toContain("step 2");
		expect(brief).toContain("do not type `go` until they finish");
		expect(brief).not.toContain("say `go`");
	});

	it("draws the recommended-step box with all four sides the same width, inside a code fence", () => {
		const s = scratch();
		const brief = renderBrief(collect(s, fakeGit(s.workspace)));
		const fenced = /```\n(╭[\s\S]*?)\n```/u.exec(brief)?.[1]?.split("\n") ?? [];
		expect(fenced.length).toBeGreaterThanOrEqual(4);
		expect(new Set(fenced.map((line) => [...line].length)).size).toBe(1);
		expect(fenced[0]).toMatch(/^╭/u);
		expect(fenced.at(-1)).toMatch(/^╰/u);
	});

	it("keeps the box and every table row inside the width from 36 to 160 columns", () => {
		const s = scratch();
		const result = collect(s, fakeGit(s.workspace));
		for (let width = 36; width <= 160; width += 12) {
			const brief = renderBrief(result, width);
			const box = /```\n(╭[\s\S]*?)\n```/u.exec(brief)?.[1]?.split("\n") ?? [];
			for (const line of box) expect(displayWidth(line)).toBeLessThanOrEqual(width);
			expect(new Set(box.map((line) => displayWidth(line))).size).toBe(1);
		}
	});

	it("keeps the box inside the width", () => {
		const s = scratch();
		const brief = renderBrief(collect(s, fakeGit(s.workspace)), 72);
		const box = /```\n(╭[\s\S]*?)\n```/u.exec(brief)?.[1]?.split("\n") ?? [];
		for (const line of box) expect(displayWidth(line)).toBeLessThanOrEqual(72);
	});
});

describe("the brief after a finished session", () => {
	const SESSION_B = "bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb";

	function finishedSession(s: Scratch): void {
		writePlan(s.workspace, 4, 4);
		recordStackEvent(
			s.workspace,
			SESSION_A,
			{ type: "start", skill: "start-work", ref: { plan: ".litcodex/plans/sync.md" } },
			new Date(NOW - 5 * 3_600_000),
		);
	}

	it("opens with three lines: done so far, doing now, next", () => {
		const s = scratch();
		finishedSession(s);
		const result = collectRewind({
			env: { HOME: s.home, CODEX_HOME: s.codexHome },
			cwd: s.workspace,
			now: NOW,
			git: fakeGit(s.workspace),
			sessionId: SESSION_B,
		});
		expect(briefHeadline(result).split("\n")).toEqual([
			"done so far: 1 plan finished · 1 session done",
			"doing now: 1 running · nothing waits on you",
			`next: ${result.suggestion}`,
		]);
		const lines = renderBrief(result).split("\n");
		expect(lines[0]).toMatch(/^\*\*✅ Done so far:\*\* 1 plan finished · 1 session done {2}$/u);
		expect(lines[1]).toMatch(/^\*\*▶ Doing now:\*\* 1 running · nothing waits on you {2}$/u);
		expect(lines[2]).toMatch(/^\*\*⏭ Next:\*\* review what aaaaaaaa finished/u);
	});

	it("marks the finished session done, counts its plan and recommends reviewing it", () => {
		const s = scratch();
		finishedSession(s);
		const result = collectRewind({
			env: { HOME: s.home, CODEX_HOME: s.codexHome },
			cwd: s.workspace,
			now: NOW,
			git: fakeGit(s.workspace),
			sessionId: SESSION_B,
		});
		const a = result.sessions.find((session) => session.id === SESSION_A);
		expect(a?.status).toBe("done");
		expect(result.worktrees[0]?.finishedPlans).toEqual(["sync.md"]);
		expect(result.worktrees[0]?.openPlans).toEqual([]);
		expect(result.next.kind).toBe("none");
		expect(result.suggestion).toMatch(/^review what aaaaaaaa finished in ws/u);
		expect(result.suggestion).not.toMatch(/pick up|answer/u);
		const brief = renderBrief(result);
		expect(brief).toContain("✅ **DONE**");
		expect(brief).toContain("plan `sync.md` finished");
	});

	it("reads a session whose turn closed as idle", () => {
		const s = scratch();
		recordLiveness(s.workspace, SESSION_B, "idle", NOW - 60_000);
		const result = collect(s);
		expect(result.sessions.find((session) => session.id === SESSION_B)?.status).toBe("idle");
		expect(renderBrief(result)).toContain("💤 **IDLE**");
	});

	it("counts an oversized plan it skipped and says so", () => {
		const s = scratch();
		mkdirSync(join(s.workspace, ".litcodex/plans"), { recursive: true });
		writeFileSync(join(s.workspace, ".litcodex/plans/huge.md"), `- [ ] 1. big\n${"x".repeat(1_100_000)}\n`);
		const result = collect(s);
		expect(result.worktrees[0]?.skippedPlans).toBe(1);
		expect(renderBrief(result)).toContain("1 plan too large to read");
	});

	it("holds every plan to the window, this worktree's too", () => {
		const s = scratch();
		writePlan(s.workspace, 1, 4);
		const old = (NOW - 10 * 86_400_000) / 1000;
		utimesSync(join(s.workspace, ".litcodex/plans/sync.md"), old, old);
		expect(collect(s).worktrees[0]?.openPlans).toEqual([]);
	});

	it("keeps a plan whose Status line says dropped out of the card and the board", () => {
		const plan = (s: Scratch, head: string): void => {
			writePlan(s.workspace, 1, 4);
			const file = join(s.workspace, ".litcodex/plans/sync.md");
			writeFileSync(file, readFileSync(file, "utf8").replace("# Sync\n", `# Sync\n\n${head}\n`));
		};
		for (const [head, listed] of [
			["**Status:** dropped (maintainer)", false],
			["Status: canceled", false],
			["- Status: superseded", false],
			["Status: active", true],
			["```\nStatus: dropped\n```", true],
			[`${"x\n".repeat(45)}Status: dropped`, true],
		] as const) {
			const s = scratch();
			plan(s, head);
			const result = collect(s, fakeGit(s.workspace));
			expect(result.worktrees[0]?.openPlans.length, head).toBe(listed ? 1 : 0);
			expect(JSON.stringify(result.kpi).includes("step 2"), head).toBe(listed);
		}
	});

	it("falls back to this worktree's handoff `## Next`, skipping a step already done", () => {
		const s = scratch();
		writeFileSync(
			join(s.workspace, "HANDOFF.md"),
			"# Handoff\n\n## Done\n- shipped retry\n\n## Next\n\n- [x] split the client\n- write the sync docs\n\n## Notes\n- x\n",
		);
		// Without other sessions at work the handoff item is the step; with them, the live signal outranks it.
		const result = collectRewind({
			env: { HOME: s.home, CODEX_HOME: s.codexHome },
			cwd: s.workspace,
			now: NOW,
			git: () => null,
			codexHome: join(s.base, "no-sessions"),
		});
		expect(result.next).toEqual({ kind: "handoff", text: "from the handoff: write the sync docs" });
		expect(briefHeadline(result)).toContain("next: from the handoff: write the sync docs");
		expect(collect(s).next.kind).toBe("wait-lanes");
	});

	it("draws the next-step box in an untagged fence", () => {
		const brief = renderBrief(collect(scratch()));
		expect(brief).toMatch(/\n```\n╭─ Recommended next step/u);
		expect(brief).not.toContain("```text");
	});
});

describe("the look of the card once the brief ran", () => {
	it.each(["lit-now", "lit-adhd", "lit-rewind"])("a session recorded as %s wears the rainbow", (mode) => {
		const s = scratch();
		const env = { CODEX_HOME: s.codexHome };
		recordWorkflowTurn(s.workspace, "adhd-thread", "t1", mode, Date.now());
		writeThreadPointer(env, "adhd-thread", s.workspace, Date.now());
		const status = readCardStatus("adhd-thread", env, Date.now(), { rollout: false });
		expect(status.state).toBe("ignited");
		expect(status.mode).toBe(mode);
		expect(status.look).toBe("rewind");
		expect(CARD_HTML).toContain('s.look==="rewind"?" rewind"');
		expect(CARD_HTML).toContain('s.look==="rewind"&&s.state==="ignited")card.appendChild(sparks())');
	});
});

describe("the text HUD", () => {
	const view = (mode: string | null): Parameters<typeof renderHud>[0] => ({
		wanted: null,
		session: { id: "adhd-thread", folder: "~/work/ws", lastSeen: NOW },
		status: {
			version: 1,
			thread: "adhd-thread",
			state: "ignited",
			mode,
			look: mode === "lit-now" ? "rewind" : null,
			ignitedAt: NOW - 1_000,
			map: null,
			step: null,
			lastStepAt: null,
			lastTool: null,
			turnStartedAt: null,
			turnEndedAt: null,
			working: false,
			usage: null,
			branch: null,
			workspace: "ws",
			cardOpenedAt: null,
			now: NOW,
		} satisfies CardStatus,
		unreadable: [],
	});

	it("tints one line through the rainbow for lit-now, with colour on only", () => {
		const tinted = renderHud(view("lit-now"), { width: 100, color: true, now: NOW });
		expect(tinted.match(/\u001b\[38;5;\d+m/gu)?.length ?? 0).toBeGreaterThan(8);
		expect(new Set(tinted.match(/\u001b\[38;5;\d+m/gu)).size).toBeGreaterThanOrEqual(6);
		expect(renderHud(view("lit-now"), { width: 100, color: false, now: NOW })).not.toContain("\u001b");
		expect(renderHud(view("lit-loop"), { width: 100, color: true, now: NOW })).not.toContain("38;5;");
	});

	it("pins every row to the frame width at 20 to 160 columns, emoji and CJK counted as the terminal counts them", () => {
		const base = view("lit-now");
		const wide = { ...base, session: { id: "adhd-thread", folder: "~/작업/동기화-서비스-저장소", lastSeen: NOW } };
		for (let width = 20; width <= 160; width += 7) {
			for (const color of [true, false]) {
				const frame = renderHud(wide, { width, color, now: NOW });
				for (const row of frame.split("\n")) {
					const visible = row.replace(/\u001b\[[0-9;]*m/gu, "");
					expect(displayWidth(visible)).toBeLessThanOrEqual(width);
				}
			}
		}
		const tinted = renderHud(wide, { width: 20, color: true, now: NOW });
		expect(tinted.split("\n").some((row) => /\u001b\[38;5;\d+m/u.test(row))).toBe(true);
	});

	it("offers lit now on the idle card", () => {
		const ready = cardStatusText({ ...view(null).status, state: "ready" } as CardStatus);
		expect(ready).toContain("`lit now` after a break");
		expect(CARD_HTML).toContain("back from a break?");
	});
});

describe("the quiet way back", () => {
	function quiet(): { cwd: string } {
		const cwd = realpathSync(mkdtempSync(join(tmpdir(), "adhd-suggest-")));
		roots.push(cwd);
		mkdirSync(join(cwd, ".litcodex/workflow-stack"), { recursive: true });
		return { cwd };
	}
	function earlier(cwd: string, name: string, ageMs: number, now: number): void {
		const file = join(cwd, ".litcodex/workflow-stack", `${name}.json`);
		writeFileSync(file, "{}");
		utimesSync(file, (now - ageMs) / 1000, (now - ageMs) / 1000);
	}

	it("offers once when another session left work between half an hour and a week ago", () => {
		const { cwd } = quiet();
		earlier(cwd, "old-session", 2 * 3_600_000, NOW);
		expect(adhdSuggestion(cwd, "new-session", NOW)).toBe(SUGGESTION);
		expect(adhdSuggestion(cwd, "new-session", NOW + 1_000)).toBeNull();
		expect(adhdSuggestion(cwd, "new-session", NOW + QUIET_MS + 1_000)).toBe(SUGGESTION);
	});

	it("stays silent for no earlier work, work from this very session, a record without a break, or a stale one", () => {
		const none = quiet();
		expect(adhdSuggestion(none.cwd, "new-session", NOW)).toBeNull();
		const own = quiet();
		earlier(own.cwd, "new-session", 2 * 3_600_000, NOW);
		expect(adhdSuggestion(own.cwd, "new-session", NOW)).toBeNull();
		const fresh = quiet();
		earlier(fresh.cwd, "other", BREAK_MS - 60_000, NOW);
		expect(adhdSuggestion(fresh.cwd, "new-session", NOW)).toBeNull();
		const stale = quiet();
		earlier(stale.cwd, "other", 8 * 86_400_000, NOW);
		expect(adhdSuggestion(stale.cwd, "new-session", NOW)).toBeNull();
	});

	async function start(cwd: string, source: string): Promise<string> {
		const stdin = new PassThrough();
		const stdout = new PassThrough();
		let out = "";
		stdout.on("data", (chunk) => {
			out += chunk.toString();
		});
		stdin.end(JSON.stringify({ hook_event_name: "SessionStart", session_id: "new-session", cwd, source }));
		await runSessionStartHookCli(stdin, stdout, new PassThrough(), cwd);
		return out;
	}

	it("the SessionStart hook carries the offer on a fresh start, and nothing on a clear or a compaction", async () => {
		const { cwd } = quiet();
		earlier(cwd, "old-session", 2 * 3_600_000, Date.now());
		const out = await start(cwd, "startup");
		const context = (JSON.parse(out) as { hookSpecificOutput: { additionalContext: string } }).hookSpecificOutput
			.additionalContext;
		expect(context).toBe(SUGGESTION);
		expect(await start(cwd, "startup")).toBe("");
		expect(await start(cwd, "compact")).toBe("");
	});

	it("the handoff route points to lit now without running it", () => {
		const directives = fileURLToPath(new URL("../directives/", import.meta.url));
		for (const name of ["lit-handoff.md"]) {
			const text = readFileSync(join(directives, name), "utf8");
			expect(text).toContain("`lit now`");
			expect(text).toMatch(/do not run it/u);
		}
	});
});
