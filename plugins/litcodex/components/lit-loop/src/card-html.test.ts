// The LIT card's own script, run against a small scripted host: a fake DOM, fake timers and either host
// bridge (`window.openai`, or MCP Apps JSON-RPC over postMessage). No browser is involved; the rendered
// look is checked separately in a real browser.
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { CARD_HTML } from "./card-html.js";

type Listener = (event: unknown) => void;

class FakeText {
	parent: FakeElement | null = null;
	constructor(public text: string) {}
	get textContent(): string {
		return this.text;
	}
}

class FakeElement {
	parent: FakeElement | null = null;
	childNodes: (FakeElement | FakeText)[] = [];
	className = "";
	readonly attributes = new Map<string, string>();
	readonly style: Record<string, unknown> & { setProperty: (name: string, value: string) => void };
	readonly classList = {
		toggle: (name: string, force?: boolean): boolean => {
			const names = new Set(this.className.split(/\s+/u).filter(Boolean));
			const on = force ?? !names.has(name);
			if (on) names.add(name);
			else names.delete(name);
			this.className = [...names].join(" ");
			return on;
		},
		contains: (name: string): boolean => this.className.split(/\s+/u).includes(name),
	};
	constructor(
		public readonly tagName: string,
		private readonly measure: (element: FakeElement) => number,
		private readonly widths: Widths = () => [0, 0],
	) {
		const props: Record<string, string> = {};
		this.style = { setProperty: (name: string, value: string) => (props[name] = value) };
	}
	get textContent(): string {
		return this.childNodes.map((child) => child.textContent).join("");
	}
	set textContent(value: string) {
		this.childNodes = [];
		if (value !== "") this.appendChild(new FakeText(value));
	}
	get lastChild(): FakeElement | FakeText | null {
		return this.childNodes.at(-1) ?? null;
	}
	get children(): FakeElement[] {
		return this.childNodes.filter((child): child is FakeElement => child instanceof FakeElement);
	}
	appendChild<T extends FakeElement | FakeText>(child: T): T {
		child.parent = this;
		this.childNodes.push(child);
		return child;
	}
	removeChild<T extends FakeElement | FakeText>(child: T): T {
		this.childNodes = this.childNodes.filter((node) => node !== child);
		return child;
	}
	setAttribute(name: string, value: string): void {
		if (name === "class") this.className = value;
		else this.attributes.set(name, value);
	}
	getAttribute(name: string): string | null {
		return this.attributes.get(name) ?? null;
	}
	matches(selector: string): boolean {
		if (selector.startsWith(".")) return this.classList.contains(selector.slice(1));
		const attr = selector.match(/^\[([\w-]+)\]$/u)?.[1];
		return attr !== undefined && this.attributes.has(attr);
	}
	querySelectorAll(selector: string): FakeElement[] {
		const found: FakeElement[] = [];
		const walk = (node: FakeElement): void => {
			for (const child of node.children) {
				if (child.matches(selector)) found.push(child);
				walk(child);
			}
		};
		walk(this);
		return found;
	}
	querySelector(selector: string): FakeElement | null {
		return this.querySelectorAll(selector)[0] ?? null;
	}
	getBoundingClientRect(): { height: number } {
		return { height: this.measure(this) };
	}
	get scrollWidth(): number {
		return this.widths(this)[0];
	}
	get clientWidth(): number {
		return this.widths(this)[1];
	}
	get parentNode(): FakeElement | null {
		return this.parent;
	}
}

/** What an element holds and the room it has, in pixels. */
type Widths = (element: FakeElement) => readonly [scroll: number, client: number];

/** The CSS custom properties of `:root` and `:root.light`, read from the card's own stylesheet. */
function tokens(selector: string): Record<string, string> {
	const escaped = selector.replace(/\./gu, "\\.");
	const body = CARD_HTML.match(new RegExp(`\\n${escaped}\\{([^}]*)\\}`, "u"))?.[1] ?? "";
	const out: Record<string, string> = {};
	for (const match of body.matchAll(/(--[\w-]+):([^;]+)/gu)) out[match[1] ?? ""] = (match[2] ?? "").trim();
	return out;
}
const DARK = tokens(":root");
const LIGHT = { ...DARK, ...tokens(":root.light") };

interface HostOptions {
	readonly bridge: "mcp" | "openai";
	readonly theme?: "dark" | "light";
	/** What the card's instantiating tool call returned; delivered as `toolOutput` or `tool-result`. */
	readonly toolResult?: Record<string, unknown>;
	/** The status every poll answers with; tests swap it between polls. `null` makes the MCP poll fail. */
	poll: Record<string, unknown> | null;
	/** Hide the page while the next MCP poll is still in flight, as a tab switch mid-request does. */
	hideOnPoll?: boolean;
	readonly widths?: Widths;
	readonly displayMode?: string;
	readonly now: number;
}

/** Boot the card script against a scripted host and return handles to drive and read it. */
function bootCard(options: HostOptions) {
	let now = options.now;
	let nextTimer = 1;
	const timers = new Map<number, { at: number; fn: () => void; every: number | null }>();
	const listeners = new Map<string, Listener[]>();
	const docListeners = new Map<string, Listener[]>();
	const posted: Record<string, unknown>[] = [];
	const heights: number[] = [];
	const calls: string[] = [];
	const measure = (element: FakeElement): number =>
		element.classList.contains("folded") ? 28 : 22 + 22 * element.children.length;
	const root = new FakeElement("html", measure);
	const card = new FakeElement("div", measure);
	card.className = "lc is-idle";
	const parent = {
		postMessage(message: Record<string, unknown>) {
			posted.push(message);
			if (message["method"] === "ui/notifications/size-changed") {
				heights.push(Number((message["params"] as { height: number }).height));
			}
			if (message["id"] === undefined) return;
			const reply = (result: unknown) =>
				queueMicrotask(() =>
					dispatch("message", { source: parent, data: { jsonrpc: "2.0", id: message["id"], result } }),
				);
			if (message["method"] === "ui/initialize") {
				reply({
					hostContext: { displayMode: options.displayMode ?? "inline", theme: options.theme ?? "dark" },
				});
				if (options.toolResult) {
					const params = { structuredContent: options.toolResult };
					queueMicrotask(() =>
						dispatch("message", {
							source: parent,
							data: { jsonrpc: "2.0", method: "ui/notifications/tool-result", params },
						}),
					);
				}
			} else if (message["method"] === "tools/call") {
				calls.push(String((message["params"] as { name: string }).name));
				if (options.hideOnPoll) {
					options.hideOnPoll = false;
					document.hidden = true;
					for (const listener of docListeners.get("visibilitychange") ?? []) listener({});
				}
				if (options.poll === null)
					queueMicrotask(() =>
						dispatch("message", {
							source: parent,
							data: { jsonrpc: "2.0", id: message["id"], error: { code: -32000, message: "down" } },
						}),
					);
				else reply({ structuredContent: { ...options.poll } });
			}
		},
	};
	function dispatch(type: string, event: unknown): void {
		for (const listener of listeners.get(type) ?? []) listener(event);
	}
	const document = {
		hidden: false,
		documentElement: root,
		getElementById: (id: string) => (id === "card" ? card : null),
		createElement: (tag: string) => new FakeElement(tag, measure, options.widths),
		createElementNS: (_ns: string, tag: string) => new FakeElement(tag, measure),
		createTextNode: (text: string) => new FakeText(text),
		addEventListener: (type: string, listener: Listener) =>
			docListeners.set(type, [...(docListeners.get(type) ?? []), listener]),
	};
	const context: Record<string, unknown> = {
		document,
		Date: { now: () => now },
		getComputedStyle: () => ({
			getPropertyValue: (name: string) => (root.classList.contains("light") ? LIGHT : DARK)[name] ?? "",
		}),
		setTimeout: (fn: () => void, ms: number) => {
			const id = nextTimer++;
			timers.set(id, { at: now + ms, fn, every: null });
			return id;
		},
		setInterval: (fn: () => void, ms: number) => {
			const id = nextTimer++;
			timers.set(id, { at: now + ms, fn, every: ms });
			return id;
		},
		clearTimeout: (id: number) => timers.delete(id),
		clearInterval: (id: number) => timers.delete(id),
		addEventListener: (type: string, listener: Listener) =>
			listeners.set(type, [...(listeners.get(type) ?? []), listener]),
		matchMedia: () => ({ matches: false, addEventListener: () => undefined }),
		parent,
	};
	if (options.bridge === "openai") {
		context["openai"] = {
			theme: options.theme ?? "dark",
			displayMode: "inline",
			toolOutput: options.toolResult ?? null,
			callTool: (name: string) => {
				calls.push(name);
				return Promise.resolve({ structuredContent: { ...options.poll } });
			},
			notifyIntrinsicHeight: (height: number) => heights.push(height),
		};
	}
	context["window"] = context;
	createContext(context);
	const script = CARD_HTML.match(/<script>([\s\S]*)<\/script>/u)?.[1] ?? "";
	runInContext(script, context);

	const settle = async (): Promise<void> => {
		for (let i = 0; i < 20; i++) await Promise.resolve();
	};
	return {
		card,
		root,
		calls,
		heights,
		posted,
		timers,
		settle,
		text: () => card.textContent,
		/** What every later poll answers with. */
		setPoll(status: Record<string, unknown> | null): void {
			options.poll = status;
		},
		hideDuringNextPoll(): void {
			options.hideOnPoll = true;
		},
		right: () => card.querySelector(".right"),
		/** Move the clock forward, firing every due timer in order and letting each reply land. */
		async advance(ms: number): Promise<void> {
			const end = now + ms;
			await settle();
			for (;;) {
				const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
				if (due === undefined) break;
				const [id, timer] = due;
				now = timer.at;
				if (timer.every === null) timers.delete(id);
				else timer.at += timer.every;
				timer.fn();
				await settle();
			}
			now = end;
		},
		fire(type: "resize" | "visibilitychange"): void {
			if (type === "resize") dispatch("resize", {});
			else for (const listener of docListeners.get(type) ?? []) listener({});
		},
	};
}

const T0 = 1_000_000;

function lookForMode(mode: string): string | null {
	if (mode === "lit-adhd" || mode === "lit-rewind") return "rewind";
	if (mode === "review-work") return "review";
	return null;
}

function working(extra: Record<string, unknown> = {}): Record<string, unknown> {
	const mode = typeof extra["mode"] === "string" ? extra["mode"] : "lit-loop";
	const state = typeof extra["state"] === "string" ? extra["state"] : "ignited";
	const isWorking = extra["working"] !== undefined ? extra["working"] : true;
	const turnEnded = extra["turnEndedAt"] !== undefined && extra["turnEndedAt"] !== null;
	const look =
		extra["look"] !== undefined
			? extra["look"]
			: state === "complete"
				? "done"
				: !isWorking && state === "ignited" && turnEnded
					? "turn"
					: lookForMode(mode);
	return {
		version: 1,
		thread: "t1",
		state: "ignited",
		mode: "lit-loop",
		look,
		ignitedAt: T0 - 60_000,
		map: {
			family: "main",
			cells: [
				{ key: "work", word: "work", state: "current", label: null, progress: null },
				{ key: "review", word: "review", state: "pending", label: null, progress: null },
				{ key: "done", word: "done", state: "pending", label: null, progress: null },
			],
			next: null,
		},
		step: { tool: "Bash", startedAt: T0 - 3_000 },
		lastStepAt: T0 - 3_000,
		lastTool: null,
		turnStartedAt: T0 - 42_000,
		turnEndedAt: null,
		working: true,
		usage: { ctx: 17, fiveHour: 75, week: 95 },
		branch: "master",
		workspace: "demo",
		cardOpenedAt: T0 - 5_000,
		now: T0,
		...extra,
	};
}

function complete(extra: Record<string, unknown> = {}): Record<string, unknown> {
	return working({
		state: "complete",
		step: null,
		working: false,
		turnStartedAt: T0 - 49_000,
		turnEndedAt: T0,
		map: {
			family: "main",
			cells: [
				{ key: "work", word: "work", state: "done", label: null, progress: null },
				{ key: "review", word: "review", state: "done", label: null, progress: null },
				{ key: "done", word: "done", state: "done", label: null, progress: null },
			],
			next: null,
		},
		...extra,
	});
}

describe("LIT card script", () => {
	it("shows the turn clock on the right instead of repeating the stage word, with the live dot", async () => {
		const host = bootCard({ bridge: "mcp", poll: working(), now: T0 });
		await host.advance(0);
		const right = host.right();
		expect(right?.textContent).toBe("0:42");
		expect(right?.textContent).not.toMatch(/WORK/u);
		expect(right?.querySelector(".dot")).not.toBeNull();
		await host.advance(3_000);
		expect(host.right()?.textContent).toBe("0:45");
	});

	it("keeps the step clock moving between polls", async () => {
		const host = bootCard({ bridge: "mcp", poll: working(), now: T0 });
		await host.advance(0);
		expect(host.text()).toContain("Bash· 0:03");
		await host.advance(1_000);
		expect(host.text()).toContain("Bash· 0:04");
	});

	it("says DONE ✓ when complete, idle when ready, and IGNITED only when there is no map", async () => {
		const done = bootCard({ bridge: "mcp", poll: complete(), now: T0 });
		await done.advance(0);
		expect(done.right()?.textContent).toBe("DONE ✓");
		const ready = bootCard({ bridge: "mcp", poll: { ...working(), state: "ready", map: null, mode: null }, now: T0 });
		await ready.advance(0);
		expect(ready.right()?.textContent).toBe("idle");
		const bare = bootCard({ bridge: "mcp", poll: working({ map: null, working: false, step: null }), now: T0 });
		await bare.advance(0);
		expect(bare.right()?.textContent).toBe("IGNITED");
		const waiting = bootCard({ bridge: "mcp", poll: working({ working: false, step: null }), now: T0 });
		await waiting.advance(0);
		expect(waiting.right()?.textContent ?? "").not.toMatch(/WORK|IGNITED/u);
	});

	it("R7d: says WAITING ON YOU in amber when the run's map waits on the user, as the text card does", async () => {
		const base = working({ working: false, step: null }) as { map: Record<string, unknown> };
		const host = bootCard({ bridge: "mcp", poll: { ...base, map: { ...base.map, waiting: true } }, now: T0 });
		await host.advance(0);
		expect(host.right()?.textContent).toBe("WAITING ON YOU");
		expect(host.right()?.style["color"]).toBe("var(--amber)");
		const plain = bootCard({ bridge: "mcp", poll: working({ working: false, step: null }), now: T0 });
		await plain.advance(0);
		expect(plain.right()?.textContent ?? "").not.toContain("WAITING ON YOU");
	});

	it("draws usage in a calm accent below 70 %, amber from 70 % and red from 90 %", async () => {
		for (const theme of ["dark", "light"] as const) {
			const host = bootCard({ bridge: "mcp", theme, poll: working(), now: T0 });
			await host.advance(0);
			const palette = theme === "light" ? LIGHT : DARK;
			const [ctx, five, week] = host.card.querySelectorAll(".mini");
			const lit = (bar: FakeElement | undefined) =>
				(bar?.children ?? []).map((cell) => cell.style["background"]).filter(Boolean);
			// ctx 17 %: one whole cell, then the second one 70 % filled.
			expect(lit(ctx)).toEqual([palette["--acc"], `linear-gradient(90deg,${palette["--acc"]} 70%,transparent 70%)`]);
			const hue = (fill: unknown): string => String(fill).replace(/^linear-gradient\(90deg,(\S+) .*$/u, "$1");
			expect(new Set(lit(five).map(hue))).toEqual(new Set([palette["--amber"]]));
			expect(new Set(lit(week).map(hue))).toEqual(new Set([palette["--red"]]));
		}
	});

	it("turns the ctx bar amber ten points under the automatic handoff and red from it; off keeps 70 / 90", async () => {
		const hue = (fill: unknown): string => String(fill).replace(/^linear-gradient\(90deg,(\S+) .*$/u, "$1");
		const ctxInk = async (ctx: number, handoffBadge: string | null): Promise<Set<string>> => {
			const host = bootCard({
				bridge: "mcp",
				poll: working({ usage: { ctx, fiveHour: null, week: null }, handoffBadge }),
				now: T0,
			});
			await host.advance(0);
			const [bar] = host.card.querySelectorAll(".mini");
			return new Set(
				(bar?.children ?? [])
					.map((cell) => cell.style["background"])
					.filter(Boolean)
					.map(hue),
			);
		};
		expect(await ctxInk(35, "handoff@40%")).toEqual(new Set([DARK["--amber"]]));
		expect(await ctxInk(45, "handoff@40%")).toEqual(new Set([DARK["--red"]]));
		expect(await ctxInk(45, null)).toEqual(new Set([DARK["--acc"]]));
		expect(await ctxInk(45, "handoff ⚠")).toEqual(new Set([DARK["--acc"]]));
		expect(await ctxInk(75, null)).toEqual(new Set([DARK["--amber"]]));
	});

	it("folds into one quiet line and stops polling once a newer card opens (MCP Apps bridge)", async () => {
		const opened = T0 - 5_000;
		const host = bootCard({
			bridge: "mcp",
			toolResult: { ...working(), card: { openedAt: opened } },
			poll: working({ cardOpenedAt: opened }),
			now: T0,
		});
		await host.advance(0);
		await host.advance(1_500);
		expect(host.card.classList.contains("folded")).toBe(false);
		const tallest = Math.max(...host.heights);
		host.setPoll(working({ cardOpenedAt: T0 + 2_000, turnStartedAt: T0 + 1_000 }));
		await host.advance(1_500);
		expect(host.card.classList.contains("folded")).toBe(true);
		expect(host.card.children).toHaveLength(1);
		expect(host.text()).toContain("lit-loop");
		expect(host.text()).toContain("continued below ↓");
		expect(host.heights.at(-1)).toBeLessThan(tallest);
		const polls = host.calls.length;
		await host.advance(120_000);
		host.fire("visibilitychange");
		host.fire("resize");
		await host.advance(120_000);
		expect(host.calls).toHaveLength(polls);
		expect(host.timers.size).toBe(0);
	});

	it("folds a finished card to its result and reports the new height (window.openai bridge)", async () => {
		const opened = T0 - 50_000;
		const host = bootCard({
			bridge: "openai",
			theme: "light",
			toolResult: { ...complete({ cardOpenedAt: opened }), card: { openedAt: opened } },
			poll: complete({ cardOpenedAt: opened }),
			now: T0,
		});
		await host.advance(0);
		expect(host.right()?.textContent).toBe("DONE ✓");
		const tallest = Math.max(...host.heights);
		host.setPoll(working({ cardOpenedAt: T0 + 3_000 }));
		await host.advance(5_000);
		expect(host.card.classList.contains("folded")).toBe(true);
		expect(host.text()).toContain("done ✓ 49s");
		expect(host.heights.at(-1)).toBeLessThan(tallest);
		const polls = host.calls.length;
		await host.advance(300_000);
		expect(host.calls).toHaveLength(polls);
	});

	it("takes its own opening time only from the tool result, so a card from before the change keeps working", async () => {
		const host = bootCard({ bridge: "mcp", poll: working({ cardOpenedAt: T0 - 5_000 }), now: T0 });
		await host.advance(0);
		host.setPoll(working({ cardOpenedAt: T0 + 9_000 }));
		await host.advance(1_500);
		expect(host.card.classList.contains("folded")).toBe(false);
		const polls = host.calls.length;
		await host.advance(1_500);
		expect(host.calls.length).toBeGreaterThan(polls);
	});

	it("stops polling while hidden, even when the page hides during a poll", async () => {
		const host = bootCard({ bridge: "mcp", poll: working(), now: T0 });
		await host.advance(0);
		host.hideDuringNextPoll();
		await host.advance(1_500);
		const polls = host.calls.length;
		await host.advance(120_000);
		expect(host.calls).toHaveLength(polls);
	});

	it("backs off after failed polls instead of polling at the working pace", async () => {
		const host = bootCard({ bridge: "mcp", poll: working(), now: T0 });
		await host.advance(0);
		host.setPoll(null);
		const polls = host.calls.length;
		await host.advance(60_000);
		// 3 s, 6 s, 12 s, 24 s, then the 30 s ceiling: five tries in a minute, not forty.
		expect(host.calls.length - polls).toBeLessThanOrEqual(5);
		expect(host.text()).toContain("lit-loop");
	});

	it("ignores a status of a schema version it does not know", async () => {
		const host = bootCard({ bridge: "mcp", poll: working(), now: T0 });
		await host.advance(0);
		expect(host.right()?.textContent).toBe("0:42");
		host.setPoll({ ...complete(), version: 2 });
		await host.advance(1_500);
		expect(host.right()?.textContent).not.toBe("DONE ✓");
		expect(host.card.classList.contains("is-done")).toBe(false);
	});
});

const STACK = {
	breadcrumb: "lit-loop ‖ > lit-brainstorm",
	row: "⏸ lit-loop GREEN ▉▉░░░ 2/5 ‖ ▶ lit-brainstorm interview · back: lit continue",
	paused: [{ name: "lit-loop", stage: "GREEN", gauge: "▉▉░░░ 2/5", note: "" }],
	running: { name: "lit-brainstorm", stage: "interview", gauge: null, note: "" },
};

describe("LIT card workflow stack", () => {
	it("shows the paused frame with its gauge, the running frame and the way back, under the map", async () => {
		const host = bootCard({ bridge: "mcp", poll: working({ stack: STACK }), now: T0 });
		await host.advance(0);
		const row = host.card.querySelector(".stk");
		expect(row).not.toBeNull();
		expect(row?.textContent).toContain("lit-loop GREEN");
		expect(row?.textContent).toContain("▉▉░░░ 2/5");
		expect(row?.textContent).toContain("lit-brainstorm");
		expect(row?.textContent).toContain("lit continue");
		const order = host.card.children.map((child) => child.className.split(" ")[0]);
		expect(order.indexOf("map")).toBeLessThan(order.indexOf("row"));
	});

	it("draws no stack row for a thread with one line of work, or a status from before the stack", async () => {
		for (const poll of [working({ stack: null }), working()]) {
			const host = bootCard({ bridge: "mcp", poll, now: T0 });
			await host.advance(0);
			expect(host.card.querySelector(".stk")).toBeNull();
		}
	});
});

const row = (name: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
	key: name,
	kind: "frame",
	name,
	stage: null,
	gauge: null,
	note: "",
	state: "running",
	active: false,
	...extra,
});

const THREADS = {
	chain: [
		row("lit-loop", { stage: "GREEN", gauge: "▉▉░░░ 2/5", state: "paused" }),
		row("lit-brainstorm", { stage: "interview" }),
	],
	lanes: [
		row("Aquinas", { kind: "lane", gauge: "▉▉░░░ 2/5" }),
		row("Lagrange", { kind: "lane", note: "3 steps" }),
		row("Hume", { kind: "lane", note: "starting" }),
	],
	others: [],
	laneCount: 5,
	more: 2,
	back: true,
};

describe("LIT card threads", () => {
	it("draws the parent chain, a fork line, the lanes, the way back and the overflow, under the map", async () => {
		const host = bootCard({ bridge: "mcp", poll: working({ threads: THREADS }), now: T0 });
		await host.advance(0);
		const box = host.card.querySelector(".thr");
		expect(box).not.toBeNull();
		const text = box?.textContent ?? "";
		expect(text).toContain("lit-loop");
		expect(text).toContain("▉▉░░░ 2/5");
		expect(text).toContain("5 lanes in parallel");
		expect(text).toContain("Aquinas");
		expect(text).toContain("3 steps");
		expect(text).toContain("lit continue");
		expect(text).toContain("+2 more");
		expect(host.card.querySelector(".stk")).toBeNull();
		const order = host.card.children.map((child) => child.className.split(" ")[0]);
		expect(order.indexOf("map")).toBeLessThan(order.indexOf("thr"));
	});

	it("never draws a placeholder, and pulses a running row that has no gauge", async () => {
		const host = bootCard({ bridge: "mcp", poll: working({ threads: THREADS }), now: T0 });
		await host.advance(0);
		const text = host.card.querySelector(".thr")?.textContent ?? "";
		expect(text).not.toMatch(/\?\/|\?\?\?|\/\?/u);
		const rows = host.card.querySelector(".thr")?.querySelectorAll(".tr") ?? [];
		const hume = rows.find((r) => r.textContent.includes("Hume"));
		expect(hume?.querySelector(".pbar")).not.toBeNull();
		const aquinas = rows.find((r) => r.textContent.includes("Aquinas"));
		expect(aquinas).toBeDefined();
		expect(aquinas?.querySelector(".pbar")).toBeNull();
	});

	it("falls back to the stack row when the status carries no threads", async () => {
		for (const poll of [working({ stack: STACK }), working({ stack: STACK, threads: null })]) {
			const host = bootCard({ bridge: "mcp", poll, now: T0 });
			await host.advance(0);
			expect(host.card.querySelector(".thr")).toBeNull();
			expect(host.card.querySelector(".stk")).not.toBeNull();
		}
	});
});

describe("LIT card blocked rows", () => {
	const TITLE = "Write the parser tests for the second store";
	const card = (blocked?: number): Record<string, unknown> => {
		const progress = { done: 3, total: 22, ...(blocked === undefined ? {} : { blocked }) };
		return working({
			map: {
				family: "main",
				cells: [{ key: "work", word: "work", state: "current", label: null, progress }],
				next: TITLE,
			},
			threads: {
				...THREADS,
				chain: [row("start-work", { gauge: "▉░░░░ 3/22", ...(blocked === undefined ? {} : { blocked }) })],
			},
		});
	};
	const draw = async (blocked?: number, options: Partial<HostOptions> = {}) => {
		const host = bootCard({ bridge: "mcp", poll: card(blocked), now: T0, ...options });
		await host.advance(0);
		return host;
	};

	it("stands after the plan's count, and in the thread's row", async () => {
		const host = await draw(18);
		expect(host.card.querySelector(".tl")?.textContent).toMatch(/task3\/22.*· 18 blocked.*next▸Write/u);
		expect(host.card.querySelector(".thr")?.textContent).toContain("3/22· 18 blocked");
		expect((await draw()).text()).toBe(host.text().replaceAll("· 18 blocked", ""));
	});

	it("stands in the pane's task row too", async () => {
		const host = await draw(18, { displayMode: "fullscreen" });
		expect(host.card.querySelector(".detail")?.textContent).toMatch(/tasks3\/22.*· 18 blocked/u);
	});

	it.each([
		["the title would keep fewer than 16 of its letters", 43, 15, 0],
		["the title keeps 16", 43, 16, 1],
		["the whole title fits", 43, 43, 1],
	])("where %s", async (_, scroll, client, shown) => {
		const widths: Widths = (element) => (element.classList.contains("nx") ? [scroll, client] : [0, 0]);
		const host = await draw(18, { widths });
		expect(host.card.querySelector(".tl")?.querySelectorAll(".blk")).toHaveLength(shown);
		if (shown === 0)
			expect(host.card.querySelector(".tl")?.textContent).toBe(
				(await draw()).card.querySelector(".tl")?.textContent,
			);
	});

	it("leaves a row that would be cut", async () => {
		const widths: Widths = (element) => [element.textContent.includes("blocked") ? 300 : 200, 200];
		expect((await draw(18, { widths })).text()).toBe((await draw(undefined, { widths })).text());
	});
});

describe("LIT card rewind look", () => {
	it("is worn by the lit-adhd brief only, never by another mode, a ready card or a folded one", async () => {
		const adhd = bootCard({ bridge: "mcp", poll: working({ mode: "lit-adhd" }), now: T0 });
		await adhd.advance(0);
		expect(adhd.card.classList.contains("rewind")).toBe(true);
		for (const poll of [
			working(),
			working({ mode: "lit-comprehend" }),
			{ ...working({ mode: "lit-adhd" }), state: "ready" },
		]) {
			const host = bootCard({ bridge: "mcp", poll, now: T0 });
			await host.advance(0);
			expect(host.card.classList.contains("rewind")).toBe(false);
		}
	});

	it("keeps the drift slow and smooth, and stands still under reduced motion", () => {
		const css = CARD_HTML.match(/<style>([\s\S]*?)<\/style>/u)?.[1] ?? "";
		const rule = css.match(/\.lc\.rewind\{[^}]*\}/u)?.[0] ?? "";
		const seconds = Number(rule.match(/animation:drift (\d+(?:\.\d+)?)s linear infinite/u)?.[1]);
		// One pass of the gradient takes at least 10 s, so a 1 s window sees at most a tenth of it; the strobe limit is
		// three opposing 10 % luminance swings in any second, and a linear colour drift makes none.
		expect(seconds).toBeGreaterThanOrEqual(10);
		const drift = css.match(/@keyframes drift\{[^}]*\}[^}]*\}/u)?.[0] ?? "";
		expect(drift).toMatch(/from\{[^}]*\}to\{[^}]*\}/u);
		expect(drift).not.toMatch(/opacity|filter|brightness|invert/u);
		expect(rule).not.toMatch(/steps\(|blink|strobe/u);
		const reduced = css.match(/@media \(prefers-reduced-motion:reduce\)\{.*\}/u)?.[0] ?? "";
		expect(reduced).toContain(".lc,.lc *{animation:none!important}");
		expect(reduced).toMatch(/\.lc\.rewind\{animation:none!important/u);
	});

	it("wears an unmistakable rainbow: a thick border, a tinted header strip, a rainbow pill and label, a hue-cycling gauge", () => {
		const css = CARD_HTML.match(/<style>([\s\S]*?)<\/style>/u)?.[1] ?? "";
		const rule = css.match(/\.lc\.rewind\{[^}]*\}/u)?.[0] ?? "";
		// The card face keeps its ordinary colour under the border rainbow, so text stays readable.
		expect(rule).toContain("linear-gradient(var(--bg),var(--bg)) padding-box");
		expect(rule).toMatch(/border-box;background-size/u);
		expect(Number(rule.match(/border:(\d+)px solid transparent/u)?.[1])).toBeGreaterThanOrEqual(3);
		expect(css).toMatch(/\.lc\.rewind \.head\{[^}]*linear-gradient\(100deg,var\(--rbt\)\)[^}]*animation:slide/u);
		expect(css).toMatch(/\.lc\.rewind \.brand,\.lc\.rewind \.nowpill\{[^}]*var\(--rb\)/u);
		expect(css).toMatch(/\.lc\.rewind \.name\{[^}]*background-clip:text/u);
		expect(css).toMatch(/\.lc\.rewind \.bar,\.lc\.rewind \.pbar\{animation:hue/u);
		expect(css).toMatch(/\.lc\.rewind \.pbar i\{background:linear-gradient\(90deg,transparent,#ff2d95/u);
	});

	it("stays under three flashes a second: every rainbow animation is slow, smooth and unstepped", () => {
		const css = CARD_HTML.match(/<style>([\s\S]*?)<\/style>/u)?.[1] ?? "";
		const rules = css.split("\n").filter((line) => /\.lc\.rewind|\.sparks/u.test(line) && /animation:/u.test(line));
		expect(rules.length).toBeGreaterThanOrEqual(6);
		for (const line of rules) {
			expect(line).not.toMatch(/steps\(|blink|strobe/u);
			for (const m of line.matchAll(/animation:([^;}]*)/gu)) {
				for (const part of (m[1] ?? "").split(",")) {
					const seconds = part.match(/\s(\d+(?:\.\d+)?)s\s/u)?.[1];
					if (seconds !== undefined) expect(Number(seconds)).toBeGreaterThanOrEqual(4);
				}
			}
		}
		// The glow only moves between hues of one shadow, never between light and dark.
		const glow = css.match(/@keyframes glow\{.*?\}\}/u)?.[0] ?? "";
		expect(glow).not.toMatch(/opacity|filter|brightness|invert|rgba?\(0/u);
	});

	it("draws every cell of the use bars in its own hue, even at a low fill, and only for the brief", async () => {
		const usage = { ctx: 6, fiveHour: 13, week: 16 };
		const adhd = bootCard({ bridge: "mcp", poll: working({ mode: "lit-adhd", usage }), now: T0 });
		await adhd.advance(0);
		const filled = (host: typeof adhd, index: number): unknown[] =>
			(host.card.querySelectorAll(".mini")[index]?.children ?? [])
				.map((cell) => cell.style["background"])
				.filter(Boolean);
		const ctx = filled(adhd, 0);
		const five = filled(adhd, 1);
		// 6 %: the first cell 60 % filled; 13 %: one whole cell and a 30 % one.
		expect(ctx).toHaveLength(1);
		expect(five).toHaveLength(2);
		const week = filled(adhd, 2);
		expect(week).toHaveLength(2);
		expect(new Set(week).size).toBe(2);
		expect(ctx[0]).toBe("linear-gradient(90deg,#ff2d95 60%,transparent 60%)");
		const plain = bootCard({ bridge: "mcp", poll: working({ usage }), now: T0 });
		await plain.advance(0);
		expect(filled(plain, 2).length).toBe(2);
		expect(
			new Set(filled(plain, 2).map((fill) => String(fill).replace(/^linear-gradient\(90deg,(\S+) .*$/u, "$1"))).size,
		).toBe(1);
	});

	it("keeps the warning colours on a use bar that is nearly full, rainbow or not", async () => {
		const host = bootCard({
			bridge: "mcp",
			poll: working({ mode: "lit-adhd", usage: { ctx: 95, fiveHour: 75, week: 20 } }),
			now: T0,
		});
		await host.advance(0);
		const [ctx, five, week] = host.card
			.querySelectorAll(".mini")
			// The partly filled cell's gradient is drawn in the same colour as the whole cells.
			.map(
				(bar) =>
					new Set(
						bar.children
							.map((cell) =>
								String(cell.style["background"] ?? "").replace(/^linear-gradient\(90deg,(\S+) .*$/u, "$1"),
							)
							.filter(Boolean),
					),
			);
		expect(ctx?.size).toBe(1);
		expect(five?.size).toBe(1);
		expect((week?.size ?? 0) > 1).toBe(true);
	});

	it("draws the stage words and the stage gauge cell by cell through the wheel in the brief only", async () => {
		const map = {
			family: "main",
			cells: [
				{ key: "plan", word: "plan", state: "done", label: null, progress: null },
				{ key: "work", word: "work", state: "done", label: null, progress: null },
				{ key: "review", word: "review", state: "current", label: null, progress: null },
			],
			next: "check the table",
		};
		const colours = async (mode: string): Promise<string[]> => {
			const host = bootCard({ bridge: "mcp", poll: working({ mode, map }), now: T0 });
			await host.advance(0);
			return host.card
				.querySelectorAll(".done")
				.filter((word) => word.classList.contains("st"))
				.map((word) => String(word.style["color"]));
		};
		const rainbow = await colours("lit-adhd");
		expect(rainbow).toHaveLength(2);
		expect(rainbow[0]).toBe("#ff2d95");
		expect(new Set(rainbow).size).toBe(2);
		const ordinary = await colours("lit-loop");
		expect(ordinary).not.toEqual(rainbow);
	});

	it("turns the use bars and stage words round the wheel slowly, and stops them under reduced motion", () => {
		const css = CARD_HTML.match(/<style>([\s\S]*?)<\/style>/u)?.[1] ?? "";
		expect(css).toMatch(/\.lc\.rewind \.mini,\.lc\.rewind \.st\.done\{animation:hue (\d+)s linear infinite\}/u);
		const seconds = Number(css.match(/\.lc\.rewind \.mini,\.lc\.rewind \.st\.done\{animation:hue (\d+)s/u)?.[1]);
		expect(seconds).toBeGreaterThanOrEqual(4);
		const reduced = css.match(/@media \(prefers-reduced-motion:reduce\)\{.*\}/u)?.[0] ?? "";
		expect(reduced).toContain(".lc.rewind .mini,.lc.rewind .st.done");
	});

	it("keeps a static rainbow under reduced motion and hides the sparkle trail and done burst", () => {
		const css = CARD_HTML.match(/<style>([\s\S]*?)<\/style>/u)?.[1] ?? "";
		const reduced = css.match(/@media \(prefers-reduced-motion:reduce\)\{.*\}/u)?.[0] ?? "";
		expect(reduced).toContain(".sparks");
		expect(reduced).toContain(".done-burst");
		expect(reduced).toContain("display:none");
		expect(reduced).toContain(".lc,.lc *{animation:none!important}");
		expect(reduced).toContain(".lc.turn{animation:none!important}");
		expect(reduced).not.toMatch(/\.lc\.rewind\{[^}]*background:none/u);
	});
});

describe("done burst plays once per completion", () => {
	it("two renders of the same complete status add the burst element only on the first", async () => {
		const status = complete({ look: "done" });
		const host = bootCard({ bridge: "mcp", poll: status, now: T0 });
		await host.advance(0);
		const firstBursts = host.card.querySelectorAll(".done-burst").length;
		// Second render with the same status (simulates a resize or theme change)
		host.card.textContent = "";
		await host.advance(0);
		const secondBursts = host.card.querySelectorAll(".done-burst").length;
		expect(firstBursts).toBe(1);
		expect(secondBursts).toBe(0);
	});

	it("a new completion with a different key replays the burst", async () => {
		const first = complete({ look: "done", ignitedAt: T0 - 60_000 });
		const second = complete({ look: "done", ignitedAt: T0 - 30_000 });
		const host = bootCard({ bridge: "mcp", poll: first, now: T0 });
		await host.advance(0);
		expect(host.card.querySelectorAll(".done-burst").length).toBe(1);
		// New completion
		host.card.textContent = "";
		const host2 = bootCard({ bridge: "mcp", poll: second, now: T0 + 1000 });
		await host2.advance(0);
		expect(host2.card.querySelectorAll(".done-burst").length).toBe(1);
	});
});

describe("review look", () => {
	it("the card wears the review class for review-work mode", async () => {
		const host = bootCard({ bridge: "mcp", poll: working({ mode: "review-work", look: "review" }), now: T0 });
		await host.advance(0);
		expect(host.card.classList.contains("review")).toBe(true);
	});

	it("draws the review-lanes container when reviewLanes is present", async () => {
		const status = working({
			mode: "review-work",
			look: "review",
			reviewLanes: ["pass", "running", "dim", "dim", "dim"],
		});
		const host = bootCard({ bridge: "mcp", poll: status, now: T0 });
		await host.advance(0);
		const container = host.card.querySelector(".review-lanes");
		expect(container).not.toBeNull();
		expect(container?.children.length).toBe(5);
	});
});

describe("A4: the HTML context mini bar moves at every percent", () => {
	it("101 percents draw 101 different 10-cell bars, the last one partly filled; 0 and 100 are empty and full", async () => {
		const drawn = new Set<string>();
		const backgrounds = async (ctx: number): Promise<string[]> => {
			const host = bootCard({ bridge: "mcp", poll: working({ usage: { ctx, fiveHour: 0, week: 0 } }), now: T0 });
			await host.advance(0);
			const cells = host.card.querySelectorAll(".mini")[0]?.children ?? [];
			expect(cells).toHaveLength(10);
			return cells.map((cell) => String(cell.style["background"] ?? ""));
		};
		for (let ctx = 0; ctx <= 100; ctx++) drawn.add((await backgrounds(ctx)).join("|"));
		expect(drawn.size).toBe(101);
		expect((await backgrounds(0)).filter(Boolean)).toEqual([]);
		expect((await backgrounds(100)).filter((fill) => fill !== "" && !fill.includes("gradient"))).toHaveLength(10);
		const part = await backgrounds(37);
		expect(part.slice(0, 3).every((fill) => fill !== "" && !fill.includes("gradient"))).toBe(true);
		expect(part[3]).toContain("70%");
		expect(part.slice(4).filter(Boolean)).toEqual([]);
	});
});

describe("X33 host and still classes", () => {
	it("adds host when look is off and still when look, motion off, or motion subtle", () => {
		expect(CARD_HTML).toContain('screen.look==="off"');
		expect(CARD_HTML).toContain('screen.look==="still"');
		expect(CARD_HTML).toContain('?" host":""');
		expect(CARD_HTML).toContain('?" still":""');
		expect(CARD_HTML).toContain('screen.motion==="subtle"');
	});
});
