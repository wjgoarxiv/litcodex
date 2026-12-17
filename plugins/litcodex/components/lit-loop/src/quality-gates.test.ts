import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough, Writable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { runPostToolUseLiveHookCli, runStopPlanPersistenceHookCli } from "./hook-cli.js";
import {
	earnedChecksNote,
	evaluateQualityStop,
	qualitySettings,
	recordQualityToolUse,
	toolExit,
} from "./quality-gates.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) {
		try {
			chmodSync(join(root, ".litcodex", "quality"), 0o755);
		} catch {
			// not created
		}
		rmSync(root, { recursive: true, force: true });
	}
});

const SESSION = "11111111-2222-4333-8444-555555555555";
const NOW = 1_800_000_000_000;

function project(withCheck = true): string {
	const root = mkdtempSync(join(tmpdir(), "lc-quality-"));
	roots.push(root);
	if (withCheck) writeFileSync(join(root, "package.json"), JSON.stringify({ scripts: { test: "vitest run" } }));
	return root;
}

function home(settings: Record<string, string> | null): string {
	const root = mkdtempSync(join(tmpdir(), "lc-quality-home-"));
	roots.push(root);
	if (settings !== null) {
		mkdirSync(join(root, "litcodex"), { recursive: true });
		writeFileSync(join(root, "litcodex", "quality-gates.json"), JSON.stringify(settings));
	}
	return root;
}

const edit = (cwd: string, path: string, at: number): void =>
	recordQualityToolUse(
		{
			session_id: SESSION,
			cwd,
			tool_name: "apply_patch",
			tool_input: { command: `*** Begin Patch\n*** Update File: ${path}\n@@\n-a\n+b\n*** End Patch` },
		},
		at,
	);
const bash = (cwd: string, command: string, response: unknown, at: number): void =>
	recordQualityToolUse(
		{ session_id: SESSION, cwd, tool_name: "Bash", tool_input: { command }, tool_response: response },
		at,
	);

const stop = (cwd: string, codexHome: string, extra: Partial<Parameters<typeof evaluateQualityStop>[0]> = {}) =>
	evaluateQualityStop({
		cwd,
		sessionId: SESSION,
		turnId: "turn-1",
		mode: "lit-loop",
		turnStartedAt: NOW - 60_000,
		lastMessage: "done",
		codexHome,
		now: NOW,
		...extra,
	});

describe("Q01 receipt gate", () => {
	it("defaults: receipt gate shadow, verify nudge off", () => {
		expect(qualitySettings(home(null))).toEqual({ receiptGate: "shadow", verifyNudge: "off" });
		expect(qualitySettings(home({ receipt_gate: "enforce", verify_nudge: "on" }))).toEqual({
			receiptGate: "enforce",
			verifyNudge: "on",
		});
		expect(qualitySettings(home({ receipt_gate: "loud" }))).toEqual({ receiptGate: "shadow", verifyNudge: "off" });
	});

	it("reads the exit status Codex reports, else none", () => {
		expect(toolExit("Exit code: 0\nWall time: 1.2 seconds\nOutput:\nok")).toBe(0);
		expect(toolExit("Process exited with code 1\nOutput:\nFAIL")).toBe(1);
		expect(toolExit({ exit_code: 2 })).toBe(2);
		expect(toolExit("ok")).toBeNull();
	});

	it("1. shadow: lit-loop edits a .ts file with no check after it -> one warning naming the check; the turn ends", () => {
		const cwd = project();
		edit(cwd, "src/a.ts", NOW - 1000);
		const result = stop(cwd, home(null));
		expect(result.block).toBeNull();
		expect(result.notes.join("\n")).toMatch(/code changed after the last passing check.*npm test/iu);
		const log = readFileSync(join(cwd, ".litcodex", "quality", `${SESSION}.log.jsonl`), "utf8");
		expect(log).toContain('"gate":"receipt"');
	});

	it("2. enforce: held; after the check passes the turn ends", () => {
		const cwd = project();
		const codexHome = home({ receipt_gate: "enforce" });
		edit(cwd, "src/a.ts", NOW - 3000);
		expect(stop(cwd, codexHome).block).toMatch(/npm test/u);
		bash(cwd, "npm test", "Exit code: 0\nOutput:\nok", NOW - 1000);
		expect(stop(cwd, codexHome)).toEqual({ block: null, notes: [], stopReason: null });
	});

	it("3. must never: a check that keeps failing is held twice for one prompt, then the session stops with a reason", () => {
		const cwd = project();
		const codexHome = home({ receipt_gate: "enforce" });
		edit(cwd, "src/a.ts", NOW - 3000);
		bash(cwd, "npm test", "Exit code: 1\nOutput:\nFAIL", NOW - 2000);
		expect(stop(cwd, codexHome).block).not.toBeNull();
		expect(stop(cwd, codexHome).block).not.toBeNull();
		const third = stop(cwd, codexHome);
		expect(third.block).toBeNull();
		expect(third.stopReason).toMatch(/held this turn twice/u);
		expect(stop(cwd, codexHome).block).toBeNull();
		expect(stop(cwd, codexHome, { turnId: "turn-2" }).block).not.toBeNull();
	});

	it("4. a README-only edit, a project with no check and a plain (non-lit) session stay silent", () => {
		const cwd = project();
		edit(cwd, "README.md", NOW - 1000);
		expect(stop(cwd, home({ receipt_gate: "enforce" }))).toEqual({ block: null, notes: [], stopReason: null });
		const bare = project(false);
		edit(bare, "src/a.ts", NOW - 1000);
		expect(stop(bare, home({ receipt_gate: "enforce" }))).toEqual({ block: null, notes: [], stopReason: null });
		const plain = project();
		edit(plain, "src/a.ts", NOW - 1000);
		expect(stop(plain, home({ receipt_gate: "enforce" }), { mode: null }).block).toBeNull();
	});

	it("must never: unreadable state lets the stop through", () => {
		const cwd = project();
		edit(cwd, "src/a.ts", NOW - 1000);
		writeFileSync(join(cwd, ".litcodex", "quality", `${SESSION}.json`), "{not json");
		expect(stop(cwd, home({ receipt_gate: "enforce", verify_nudge: "on" }))).toEqual({
			block: null,
			notes: [],
			stopReason: null,
		});
	});

	it("off: nothing at all", () => {
		const cwd = project();
		edit(cwd, "src/a.ts", NOW - 1000);
		expect(stop(cwd, home({ receipt_gate: "off" }))).toEqual({ block: null, notes: [], stopReason: null });
	});
});

describe("Q02 verify nudge", () => {
	it("5. on: an ordinary session edits code with no check -> held once; the next stop for the same edit passes", () => {
		const cwd = project();
		const codexHome = home({ receipt_gate: "off", verify_nudge: "on" });
		edit(cwd, "src/a.ts", NOW - 1000);
		expect(stop(cwd, codexHome, { mode: null }).block).toMatch(/run .*npm test/iu);
		expect(stop(cwd, codexHome, { mode: null }).block).toBeNull();
		edit(cwd, "src/b.ts", NOW - 500);
		expect(stop(cwd, codexHome, { mode: null }).block).not.toBeNull();
	});

	it("a failing check also counts as a check that ran", () => {
		const cwd = project();
		const codexHome = home({ receipt_gate: "off", verify_nudge: "on" });
		edit(cwd, "src/a.ts", NOW - 3000);
		bash(cwd, "npx vitest run src/a.test.ts", "Exit code: 1", NOW - 1000);
		expect(stop(cwd, codexHome, { mode: null }).block).toBeNull();
	});
});

describe("Q03 interface-probe gate", () => {
	const codexHome = (): string => home({ receipt_gate: "off" });

	it("1. lit-loop edits index.html with no probe -> held, asking for the probe or the limitation line", () => {
		const cwd = project(false);
		edit(cwd, "index.html", NOW - 1000);
		expect(stop(cwd, codexHome()).block).toMatch(/Interface limitation:/u);
	});

	it("2. a probe that ran cleanly after the edit lets the stop pass", () => {
		const cwd = project(false);
		edit(cwd, "web/app.css", NOW - 3000);
		bash(cwd, "npx playwright test", "Exit code: 0", NOW - 1000);
		expect(stop(cwd, codexHome()).block).toBeNull();
	});

	it("the extension's own probe script counts as the probe", () => {
		const cwd = project(false);
		edit(cwd, "index.html", NOW - 3000);
		bash(
			cwd,
			"node ~/.codex/skills/frontend-ui-ux/scripts/probe.mjs --url http://localhost:5173",
			"Exit code: 0",
			NOW - 1000,
		);
		expect(stop(cwd, codexHome()).block).toBeNull();
	});

	it("3. must never: a backend-only change under app/ is not held", () => {
		const cwd = project(false);
		edit(cwd, "app/server/api.ts", NOW - 1000);
		expect(stop(cwd, codexHome())).toEqual({ block: null, notes: [], stopReason: null });
	});

	it("4. an `Interface limitation:` line lets the stop pass with a warning", () => {
		const cwd = project(false);
		edit(cwd, "index.html", NOW - 1000);
		const result = stop(cwd, codexHome(), { lastMessage: "Done.\nInterface limitation: no browser in this sandbox" });
		expect(result.block).toBeNull();
		expect(result.notes.join("\n")).toMatch(/no browser in this sandbox/u);
	});

	it("5. must never: a probe still failing at the third stop passes with a warning", () => {
		const cwd = project(false);
		const gateHome = codexHome();
		edit(cwd, "index.html", NOW - 3000);
		bash(cwd, "npx playwright test", "Exit code: 1", NOW - 1000);
		expect(stop(cwd, gateHome).block).not.toBeNull();
		expect(stop(cwd, gateHome).block).not.toBeNull();
		const third = stop(cwd, gateHome);
		expect(third.block).toBeNull();
		expect(third.notes.join("\n")).toMatch(/interface probe/iu);
	});

	it("start-work turns and edits from before this prompt are left out", () => {
		const cwd = project(false);
		edit(cwd, "index.html", NOW - 1000);
		expect(stop(cwd, codexHome(), { mode: "start-work" }).block).toBeNull();
		const old = project(false);
		edit(old, "index.html", NOW - 120_000);
		expect(stop(old, codexHome()).block).toBeNull();
	});
});

describe("hook wiring", () => {
	async function drive(
		run: (stdin: PassThrough, out: Writable) => Promise<number>,
		payload: unknown,
	): Promise<string> {
		const stdin = new PassThrough();
		let text = "";
		const out = new Writable({
			write(chunk, _enc, cb) {
				text += String(chunk);
				cb();
			},
		});
		const done = run(stdin, out);
		stdin.end(JSON.stringify(payload));
		await done;
		return text;
	}

	it("PostToolUse records the edit and the Stop hook holds it when verify nudge is on", async () => {
		const cwd = project();
		const env = { CODEX_HOME: home({ receipt_gate: "off", verify_nudge: "on" }) };
		const sink = new Writable({ write: (_c, _e, cb) => cb() });
		const posted = await drive(
			(stdin, out) => runPostToolUseLiveHookCli(stdin, out, sink, { now: NOW - 1000, env }),
			{
				session_id: SESSION,
				cwd,
				tool_name: "apply_patch",
				tool_input: { command: "*** Begin Patch\n*** Update File: src/a.ts\n*** End Patch" },
				tool_response: "Success. Updated files.",
			},
		);
		expect(posted).toContain("This edit earned: code check (`npm test`): src/a.ts");
		const payload = {
			hook_event_name: "Stop",
			session_id: SESSION,
			turn_id: "t1",
			cwd,
			stop_hook_active: false,
			last_assistant_message: "Done.",
		};
		const first = await drive(
			(stdin, out) => runStopPlanPersistenceHookCli(stdin, out, sink, cwd, { env, now: NOW }),
			payload,
		);
		expect(JSON.parse(first)).toMatchObject({ decision: "block" });
		const second = await drive(
			(stdin, out) => runStopPlanPersistenceHookCli(stdin, out, sink, cwd, { env, now: NOW }),
			payload,
		);
		expect(second).not.toContain('"decision":"block"');
	});
});

describe("X22: after an edit the model hears only the checks that edit earned", () => {
	const patch = (...paths: string[]) => ({
		tool_name: "apply_patch",
		tool_input: {
			command: `*** Begin Patch\n${paths.map((p) => `*** Update File: ${p}\n@@\n-a\n+b`).join("\n")}\n*** End Patch`,
		},
	});

	it("1. a code file earns the code check only", () => {
		const note = earnedChecksNote(patch("src/a.ts"), project());
		expect(note).toMatch(/code check \(`npm test`\): src\/a\.ts/u);
		expect(note).not.toMatch(/interface probe/u);
	});

	it("2. an interface file earns the interface probe", () => {
		expect(earnedChecksNote(patch("index.html"), project(false))).toMatch(/interface probe: index\.html/u);
	});

	it("4. must never: a README edit earns no check at all", () => {
		expect(earnedChecksNote(patch("README.md"), project())).toBeNull();
		expect(earnedChecksNote({ tool_name: "Bash", tool_input: { command: "ls" } }, project())).toBeNull();
	});

	it("5. a very large edit gets a short receipt instead of the file list", () => {
		const paths = Array.from({ length: 40 }, (_, i) => `src/f${i}.ts`);
		const note = earnedChecksNote(patch(...paths), project()) ?? "";
		expect(note).toContain("40 files");
		expect(note).not.toContain("src/f39.ts");
	});
});
