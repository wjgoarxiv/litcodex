import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { CardStatus } from "./card-status.js";
import type { HudView } from "./hud.js";
import { composeCard } from "./hud-card.js";
import { recordLaneEvent } from "./lane-state.js";
import { detectWaitReason } from "./live-step.js";
import { statuslineText } from "./statusline.js";
import { readThreads } from "./threads.js";
import { summarizeParkedWork } from "./workflow-map.js";
import { recordStackEvent } from "./workflow-stack.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function baseStatus(overrides: Partial<CardStatus> = {}): CardStatus {
	const now = 1_700_000_000_000;
	return {
		version: 1,
		thread: "sess-1234",
		state: "ignited",
		mode: "lit-loop",
		look: null,
		ignitedAt: now - 60_000,
		map: {
			family: "main",
			cells: [
				{ key: "interview", icon: "", word: "interview", state: "done", progress: null, label: null },
				{ key: "plan", icon: "", word: "plan", state: "done", progress: null, label: null },
				{ key: "work", icon: "", word: "work", state: "current", progress: { done: 2, total: 5 }, label: null },
				{ key: "review", icon: "", word: "review", state: "pending", progress: null, label: null },
				{ key: "done", icon: "", word: "done", state: "pending", progress: null, label: null },
			],
			next: "Write tests",
		},
		step: null,
		lastStepAt: now - 5_000,
		lastTool: "Edit",
		turnStartedAt: now - 30_000,
		turnEndedAt: null,
		working: true,
		usage: null,
		stack: null,
		threads: null,
		reviewLanes: null,
		branch: "main",
		workspace: "demo",
		cardOpenedAt: null,
		now,
		...overrides,
	};
}

function renderPlain(status: CardStatus, opts: Partial<Parameters<typeof composeCard>[1]> = {}): string {
	const view: HudView = {
		session: { id: status.thread ?? "sess-1234", folder: "/tmp/demo", lastSeen: status.now - 1000 },
		wanted: null,
		status,
		unreadable: [],
	};
	const card = composeCard(view, { width: 110, rows: 12, caps: false, now: status.now, ...opts });
	return card
		.paint(0)
		.map((row) => row.map((c) => c.text).join(""))
		.join("\n");
}

describe("Part 2 screen parity (H01, H03, H04, H08, C05, X27, X31, X32, Y03)", () => {
	it("H01 + X31: statusline shows real window, limits with run-out, handoff badge, git and clipped prompt; omits absent limits", () => {
		const withAll = baseStatus({
			usage: {
				ctx: 40,
				contextWindow: 1_000_000,
				fiveHour: 80,
				fiveHourRunOutMs: 2 * 3_600_000,
				week: 60,
			},
			handoffBadge: "handoff@60%",
			lastPrompt: "fix the parser bug in src/parser.ts",
		});
		const line = statuslineText(withAll, { width: 200, color: false });
		expect(line).toContain("40%");
		expect(line).toContain("1m");
		expect(line).toContain("5h 80%");
		expect(line).toContain("~2h");
		expect(line).toContain("1w 60%");
		expect(line).toContain("handoff@60%");
		expect(line).toContain("git main");
		expect(line).toContain("fix the parser bug");

		const noLimits = baseStatus({ usage: { ctx: 25, fiveHour: null, week: null }, handoffBadge: "handoff ⚠" });
		const line2 = statuslineText(noLimits, { width: 200, color: false });
		expect(line2).not.toContain("5h");
		expect(line2).not.toContain("1w");
		expect(line2).toContain("handoff ⚠");
	});

	it("H03: card bottom rule shows turn weight and cache rate, and omits cache when absent", () => {
		const withCache = renderPlain(
			baseStatus({ turnUsage: { added: 1700, read: 17000, total: 18700, cachePercent: 91 } }),
		);
		expect(withCache).toContain("turn +1.7k · cache 91%");

		const noCache = renderPlain(
			baseStatus({ turnUsage: { added: 1500, read: null, total: 1500, cachePercent: null } }),
		);
		expect(noCache).toContain("turn +1.5k");
		expect(noCache).not.toContain("cache");
	});

	it("H04 + Y03: motion off freezes card; band auto hides ready card and band off hides active card", () => {
		const status = baseStatus();
		const view: HudView = {
			session: { id: "sess-1234", folder: "/tmp/demo", lastSeen: status.now },
			wanted: null,
			status,
			unreadable: [],
		};
		const still = composeCard(view, { width: 100, rows: 10, caps: false, now: status.now, motion: "off" });
		expect(still.moving).toBe(false);
		const subtle = composeCard(view, { width: 100, rows: 10, caps: false, now: status.now, motion: "subtle" });
		expect(subtle.moving).toBe(false);
		const light = composeCard(view, { width: 100, rows: 10, caps: false, now: status.now, light: true });
		const darkInk = composeCard(view, { width: 100, rows: 10, caps: false, now: status.now })
			.paint(0)
			.flat()
			.map((cell) => cell.fg);
		const lightInk = light
			.paint(0)
			.flat()
			.map((cell) => cell.fg);
		expect(lightInk).not.toEqual(darkInk);
		// Light ground: every transparent-background text cell takes a dark ink, not just the title.
		const lightCells = light.paint(0).flat();
		const transparentText = lightCells.filter((cell) => cell.text.trim() !== "" && cell.bg === undefined);
		expect(transparentText.length).toBeGreaterThan(0);
		expect(transparentText.map((cell) => cell.fg)).not.toContain(0xe6edf3);
		expect(transparentText.map((cell) => cell.fg)).not.toContain(0x8b949e);
		expect(transparentText.map((cell) => cell.fg)).toContain(0x1c2430);

		const hiddenOff = composeCard(view, { width: 100, rows: 10, caps: false, now: status.now, band: "off" });
		expect(hiddenOff.paint(0)).toEqual([]);

		const readyStatus = baseStatus({ state: "ready", mode: null, map: null, working: false });
		const readyView: HudView = { ...view, status: readyStatus };
		const hiddenAuto = composeCard(readyView, { width: 100, rows: 10, caps: false, now: status.now, band: "auto" });
		expect(hiddenAuto.paint(0)).toEqual([]);

		expect(statuslineText(status, { width: 120, color: false, band: "off" })).toBe("");
	});

	it("C05: club look switches border to gold when club is true", () => {
		const view: HudView = {
			session: { id: "sess-1234", folder: "/tmp/demo", lastSeen: 1_700_000_000_000 },
			wanted: null,
			status: baseStatus({ club: true }),
			unreadable: [],
		};
		const normalView: HudView = { ...view, status: baseStatus({ club: false }) };
		const goldTop = composeCard(view, { width: 90, rows: 10, caps: false, now: 1_700_000_000_000 }).paint(0)[0];
		const normalTop = composeCard(normalView, { width: 90, rows: 10, caps: false, now: 1_700_000_000_000 }).paint(
			0,
		)[0];
		expect(goldTop?.[0]?.fg).not.toBe(normalTop?.[0]?.fg);
	});

	it("H08: parked steps vs waiting states on card and WAITING-ON-USER reply detection", () => {
		// 2 parked steps + open next task -> "parked", NO YOUR TURN
		const planOpen = "- [x] 1. Done\n- [ ] 2. Next task\n";
		const s1 = summarizeParkedWork(planOpen, [
			{ id: "p1", command: "git push", held: null },
			{ id: "p2", command: "npm publish", held: null },
		]);
		expect(s1.state).toBe("parked");
		expect(s1.parkedCount).toBe(2);
		const text1 = renderPlain(baseStatus({ parked: s1 }));
		expect(text1).toContain("2 parked");
		expect(text1).not.toContain("YOUR TURN");

		// Every open task BLOCKED + 1 runnable parked -> paused · approval needed
		const planBlocked = "- [x] 1. Done\n- [ ] 2. BLOCKED: waiting on push\n";
		const s2 = summarizeParkedWork(planBlocked, [{ id: "p1", command: "git push", held: null }]);
		expect(s2.state).toBe("approval");
		const text2 = renderPlain(baseStatus({ parked: s2, look: "turn", working: false }));
		expect(text2).toContain("paused · approval needed");
		expect(text2).toContain("YOUR TURN");

		// Every open task BLOCKED + nothing runnable -> paused · waiting on you
		const s3 = summarizeParkedWork(planBlocked, []);
		expect(s3.state).toBe("waiting");
		const text3 = renderPlain(baseStatus({ parked: s3, look: "turn", working: false }));
		expect(text3).toContain("paused · waiting on you");
		expect(text3).toContain("YOUR TURN");

		// The run writes the note on the line under its row; one open row without a note can still be worked on.
		const noted = "- [x] 1. Done\n- [ ] 2. Push it\n  BLOCKED: needs the key\n- [ ] 3. Tell them\n";
		expect(summarizeParkedWork(noted, []).state).toBeNull();
		expect(summarizeParkedWork(`${noted}  - IMPOSSIBLE: the list is gone\n`, []).state).toBe("waiting");

		// WAITING-ON-USER: reply
		expect(detectWaitReason("WAITING-ON-USER: please confirm the database URL")).toBe("waiting-on-user");
	});

	it("X27: helper silent 12m turns amber with 'quiet for 12m', and a new tool call clears it", () => {
		const root = mkdtempSync(join(tmpdir(), "litcodex-x27-"));
		roots.push(root);
		const t0 = 1_700_000_000_000;
		recordStackEvent(root, "sess-1", { type: "start", skill: "lit-loop" });
		recordLaneEvent(root, "sess-1", { type: "spawned", agentId: "ag1", name: "Aquinas" }, t0);
		recordLaneEvent(root, "sess-1", { type: "started", agentId: "ag1", kind: "explorer" }, t0);

		const quietThreads = readThreads(root, "sess-1", t0 + 12 * 60_000, null);
		expect(quietThreads?.lanes[0]?.state).toBe("quiet");
		expect(quietThreads?.lanes[0]?.note).toBe("quiet for 12m");

		const cardText = renderPlain(baseStatus({ threads: quietThreads }));
		expect(cardText).toContain("quiet for 12m");

		// New tool call clears quiet state
		recordLaneEvent(root, "sess-1", { type: "tool", agentId: "ag1" }, t0 + 12 * 60_000 + 1000);
		const activeThreads = readThreads(root, "sess-1", t0 + 12 * 60_000 + 2000, null);
		expect(activeThreads?.lanes[0]?.state).toBe("running");
	});

	it("X32: herdr panes appear with running, idle, or ended state", () => {
		const root = mkdtempSync(join(tmpdir(), "litcodex-x32-"));
		roots.push(root);
		const t0 = 1_700_000_000_000;
		recordStackEvent(root, "sess-1", { type: "start", skill: "lit-loop" });
		const fakeHerdr = () =>
			JSON.stringify({
				result: {
					agents: [
						{
							agent: "worker-a",
							agent_status: "running",
							pane_id: "pane1",
							cwd: root,
							agent_session: { value: "other-1" },
						},
						{
							agent: "worker-b",
							agent_status: "idle",
							pane_id: "pane2",
							cwd: root,
							agent_session: { value: "other-2" },
						},
						{
							agent: "worker-c",
							agent_status: "exited",
							pane_id: "pane3",
							cwd: root,
							agent_session: { value: "other-3" },
						},
						{
							agent: "worker-d",
							agent_status: "mystery",
							pane_id: "pane4",
							cwd: root,
							agent_session: { value: "other-4" },
						},
					],
				},
			});
		const threads = readThreads(root, "sess-1", t0, null, { HERDR_ENV: "1" }, fakeHerdr);
		expect(threads).not.toBeNull();
		const states = threads?.others.map((r) => [r.name, r.state]);
		expect(states).toContainEqual(["worker-a", "running"]);
		expect(states).toContainEqual(["worker-b", "idle"]);
		expect(states).toContainEqual(["worker-c", "ended"]);
		expect(states?.map((row) => row[0])).not.toContain("worker-d");
	});
});
