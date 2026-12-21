// A session start with no icon font starts one background install, at most once a day, and never waits for it.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { runSessionStartHookCli } from "./hook-cli.js";
import { FONT_TRY_FILE, FONT_TRY_MS, startIconFontInstall } from "./icon-font-start.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function box() {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-font-start-")));
	roots.push(root);
	const codexHome = join(root, "home", ".codex");
	mkdirSync(codexHome, { recursive: true });
	const env: NodeJS.ProcessEnv = { HOME: join(root, "home"), CODEX_HOME: codexHome };
	const spawned: { command: string; args: readonly string[]; options: Record<string, unknown>; unrefed: boolean }[] =
		[];
	const spawn = (command: string, args: readonly string[], options: Record<string, unknown>) => {
		const entry = { command, args, options, unrefed: false };
		spawned.push(entry);
		return {
			on: () => undefined,
			unref: () => {
				entry.unrefed = true;
			},
		};
	};
	return { env, codexHome, spawned, spawn, throttle: join(codexHome, "litcodex", FONT_TRY_FILE) };
}

const NOW = Date.UTC(2026, 11, 21, 9, 0, 0);
const absent = (): boolean => false;
const present = (): boolean => true;

describe("startIconFontInstall", () => {
	it("starts one detached install with a 60 second limit when no font is here", () => {
		const at = box();
		const started = startIconFontInstall({
			env: at.env,
			now: NOW,
			platform: "darwin",
			hasIconFont: absent,
			spawn: at.spawn,
			script: "/plugin/icon-font-cli.js",
		});
		expect(started).toBe("started");
		expect(at.spawned).toHaveLength(1);
		const [child] = at.spawned;
		expect(child?.command).toBe(process.execPath);
		expect(child?.args).toEqual(["/plugin/icon-font-cli.js"]);
		expect(child?.options).toMatchObject({ detached: true, stdio: "ignore", timeout: 60_000 });
		expect(child?.unrefed).toBe(true);
		expect(JSON.parse(readFileSync(at.throttle, "utf8"))).toEqual({ version: 1, at: NOW });
	});

	it("starts at most one install a day, and again after the day", () => {
		const at = box();
		const run = (now: number) =>
			startIconFontInstall({
				env: at.env,
				now,
				platform: "linux",
				hasIconFont: absent,
				spawn: at.spawn,
				script: "x.js",
			});
		expect(run(NOW)).toBe("started");
		expect(run(NOW + 1_000)).toBe("throttled");
		expect(run(NOW + FONT_TRY_MS - 1)).toBe("throttled");
		expect(run(NOW + FONT_TRY_MS)).toBe("started");
		expect(at.spawned).toHaveLength(2);
	});

	it("does not look at the fonts while the day has not passed", () => {
		const at = box();
		mkdirSync(join(at.codexHome, "litcodex"));
		writeFileSync(at.throttle, JSON.stringify({ version: 1, at: NOW - 1_000 }));
		let looked = 0;
		const result = startIconFontInstall({
			env: at.env,
			now: NOW,
			platform: "darwin",
			hasIconFont: () => {
				looked++;
				return false;
			},
			spawn: at.spawn,
			script: "x.js",
		});
		expect(result).toBe("throttled");
		expect(looked).toBe(0);
		expect(at.spawned).toHaveLength(0);
	});

	it("starts nothing when a font is here, and checks again only after a day", () => {
		const at = box();
		const run = (now: number, hasIconFont: () => boolean) =>
			startIconFontInstall({ env: at.env, now, platform: "linux", hasIconFont, spawn: at.spawn, script: "x.js" });
		expect(run(NOW, present)).toBe("present");
		expect(run(NOW + 60_000, absent)).toBe("throttled");
		expect(at.spawned).toHaveLength(0);
	});

	it("starts nothing on Windows, where the terminal draws the ends, or with LITCODEX_HUD_GLYPHS=square", () => {
		const at = box();
		const input = { now: NOW, hasIconFont: absent, spawn: at.spawn, script: "x.js" };
		expect(startIconFontInstall({ ...input, env: at.env, platform: "win32" })).toBe("skipped");
		expect(
			startIconFontInstall({ ...input, env: { ...at.env, LITCODEX_HUD_GLYPHS: "square" }, platform: "darwin" }),
		).toBe("skipped");
		expect(at.spawned).toHaveLength(0);
		expect(existsSync(at.throttle)).toBe(false);
	});

	it("starts nothing without a Codex home, and never throws when the child cannot start", () => {
		const at = box();
		expect(
			startIconFontInstall({
				env: {},
				now: NOW,
				platform: "darwin",
				hasIconFont: absent,
				spawn: at.spawn,
				script: "x.js",
			}),
		).toBe("skipped");
		const broken = (): never => {
			throw new Error("spawn failed");
		};
		expect(
			startIconFontInstall({
				env: at.env,
				now: NOW,
				platform: "darwin",
				hasIconFont: absent,
				spawn: broken,
				script: "x.js",
			}),
		).toBe("failed");
	});

	it("reads a throttle file from the future as stale, so a wrong clock cannot stop it for good", () => {
		const at = box();
		mkdirSync(join(at.codexHome, "litcodex"));
		writeFileSync(at.throttle, JSON.stringify({ version: 1, at: NOW + 10 * FONT_TRY_MS }));
		const input = {
			env: at.env,
			now: NOW,
			platform: "linux" as const,
			hasIconFont: absent,
			spawn: at.spawn,
			script: "x.js",
		};
		expect(startIconFontInstall(input)).toBe("started");
	});

	it("adds well under 200 ms, with the real file look and a real spawn call that returns at once", () => {
		const at = box();
		const before = performance.now();
		startIconFontInstall({
			env: at.env,
			now: NOW,
			platform: "darwin",
			hasIconFont: absent,
			spawn: at.spawn,
			script: "x.js",
		});
		expect(performance.now() - before).toBeLessThan(200);
	});
});

describe("the session start hook", () => {
	const feed = (source: string, cwd: string): PassThrough => {
		const stdin = new PassThrough();
		stdin.end(JSON.stringify({ hook_event_name: "SessionStart", session_id: "s1", cwd, source }));
		return stdin;
	};

	it("starts the font install on startup and resume once a day, never on a compaction", async () => {
		const at = box();
		const iconFont = { platform: "darwin" as const, hasIconFont: absent, spawn: at.spawn, script: "x.js" };
		for (const source of ["compact", "clear"])
			await runSessionStartHookCli(
				feed(source, at.env["HOME"] ?? ""),
				new PassThrough(),
				new PassThrough(),
				at.env["HOME"],
				{
					env: at.env,
					now: NOW,
					iconFont,
				},
			);
		expect(at.spawned).toHaveLength(0);
		const started = performance.now();
		await runSessionStartHookCli(
			feed("startup", at.env["HOME"] ?? ""),
			new PassThrough(),
			new PassThrough(),
			at.env["HOME"],
			{
				env: at.env,
				now: NOW,
				iconFont,
			},
		);
		expect(performance.now() - started).toBeLessThan(200);
		await runSessionStartHookCli(
			feed("resume", at.env["HOME"] ?? ""),
			new PassThrough(),
			new PassThrough(),
			at.env["HOME"],
			{
				env: at.env,
				now: NOW + 5_000,
				iconFont,
			},
		);
		expect(at.spawned).toHaveLength(1);
	});

	it("starts nothing unless the production entry asks for it", async () => {
		const at = box();
		await runSessionStartHookCli(
			feed("startup", at.env["HOME"] ?? ""),
			new PassThrough(),
			new PassThrough(),
			at.env["HOME"],
			{
				env: at.env,
				now: NOW,
			},
		);
		expect(existsSync(at.throttle)).toBe(false);
	});
});
