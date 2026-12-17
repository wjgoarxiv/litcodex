// M02: before any compaction (Codex PreCompact, manual or auto) the hook writes a note with the session's running
// start-work plan, its current row (never a BLOCKED one) and the working tree; the compact SessionStart (or the next
// prompt) brings it back once, naming a fresh root HANDOFF.md first. A helper's PreCompact writes nothing (M05).

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { runPreCompactHookCli, runSessionStartHookCli, runUserPromptSubmitHookCli } from "./hook-cli.js";
import { notePath, takePrecompactNote, writePrecompactNote } from "./precompact-note.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const NOW = Date.now();

function project(plan: string, name = "run.md"): string {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-precompact-")));
	roots.push(root);
	mkdirSync(join(root, ".litcodex", "plans"), { recursive: true });
	mkdirSync(join(root, ".litcodex", "start-work"), { recursive: true });
	writeFileSync(join(root, ".litcodex", "plans", name), plan);
	writeFileSync(
		join(root, ".litcodex", "start-work", "state.json"),
		JSON.stringify({
			active_work_id: "w1",
			works: {
				w1: {
					work_id: "w1",
					active_plan: `.litcodex/plans/${name}`,
					plan_name: "run",
					session_ids: ["codex:s1"],
					status: "active",
				},
			},
		}),
	);
	return root;
}

const PLAN = [
	"## Todos",
	"- [x] 1. One",
	"- [x] 2. Two",
	"- [x] 3. Three",
	"- [ ] 4. Four",
	"  BLOCKED: waits on the user",
	"- [ ] 5. Five",
	"",
].join("\n");

async function drive(entry: typeof runPreCompactHookCli, payload: Record<string, unknown>, root: string) {
	const stdin = new PassThrough();
	const stdout = new PassThrough();
	const stderr = new PassThrough();
	let out = "";
	stdout.on("data", (chunk) => {
		out += chunk.toString();
	});
	stdin.end(JSON.stringify(payload));
	const code = await entry(stdin, stdout, stderr, root, { env: {} });
	return { code, out };
}

const preCompact = (root: string, extra: Record<string, unknown> = {}) =>
	drive(
		runPreCompactHookCli,
		{
			hook_event_name: "PreCompact",
			session_id: "s1",
			turn_id: "t1",
			transcript_path: null,
			cwd: root,
			model: "m",
			trigger: "manual",
			...extra,
		},
		root,
	);

describe("M02: the pre-compaction note", () => {
	it("names the running plan and the first open row that is not BLOCKED", () => {
		const root = project(PLAN);
		writePrecompactNote(root, "s1", NOW);
		const note = readFileSync(notePath(root, "s1") ?? "", "utf8");
		expect(note).toContain("Plan: .litcodex/plans/run.md");
		expect(note).toContain("Current row: 5. Five");
		expect(note).not.toContain("Current row: 4.");
		expect(note).toContain("3 of 5 rows done");
	});

	it("reads a BLOCKED note after a finished sentence as the start-work Stop reader does", () => {
		const held = (note: string): string => {
			const root = project(`## Todos\n- [ ] 1. One\n${note}\n- [ ] 2. Two\n`);
			writePrecompactNote(root, "s1", NOW);
			return readFileSync(notePath(root, "s1") ?? "", "utf8");
		};
		for (const note of ["  Committed 4e2775b. BLOCKED: x", "  - BLOCKED: x", "  No key! IMPOSSIBLE: y"])
			expect(held(note), note).toContain("Current row: 2. Two");
		for (const note of [
			"  If it fails, write BLOCKED: x",
			"  Failure branch: BLOCKED: x",
			"  Done. `BLOCKED: x`",
			"  Use a marker, e.g. BLOCKED: x",
			"  (notes) IMPOSSIBLE: x",
		])
			expect(held(note), note).toContain("Current row: 1. One");
	});

	it("names the running plan, not a newer plan file", () => {
		const root = project(PLAN);
		writeFileSync(join(root, ".litcodex", "plans", "newer.md"), "## Todos\n- [ ] 1. Other\n");
		writePrecompactNote(root, "s1", NOW);
		expect(readFileSync(notePath(root, "s1") ?? "", "utf8")).toContain("Plan: .litcodex/plans/run.md");
	});

	it("an unreadable plan leaves the plan part out and says so", () => {
		const root = project(PLAN);
		rmSync(join(root, ".litcodex", "plans", "run.md"));
		writePrecompactNote(root, "s1", NOW);
		expect(readFileSync(notePath(root, "s1") ?? "", "utf8")).toContain("no plan part");
	});

	it("the reload names a fresh root HANDOFF.md first, and comes back once", () => {
		const root = project(PLAN);
		writeFileSync(join(root, "HANDOFF.md"), "# Handoff\n");
		utimesSync(join(root, "HANDOFF.md"), (NOW - 10 * 60_000) / 1000, (NOW - 10 * 60_000) / 1000);
		writePrecompactNote(root, "s1", NOW);
		const text = takePrecompactNote(root, "s1", NOW + 1000) ?? "";
		expect(text.indexOf("HANDOFF.md")).toBeGreaterThanOrEqual(0);
		expect(text.indexOf("HANDOFF.md")).toBeLessThan(text.indexOf("Current row: 5. Five"));
		expect(takePrecompactNote(root, "s1", NOW + 2000)).toBeNull();
	});

	it("the PreCompact hook writes the note and blocks nothing; SessionStart(compact) brings it back", async () => {
		const root = project(PLAN);
		const pre = await preCompact(root);
		expect(pre.code).toBe(0);
		expect(pre.out).toBe("");
		expect(existsSync(notePath(root, "s1") ?? "")).toBe(true);
		const start = await drive(
			runSessionStartHookCli as unknown as typeof runPreCompactHookCli,
			{ hook_event_name: "SessionStart", session_id: "s1", transcript_path: null, cwd: root, source: "compact" },
			root,
		);
		expect(start.out).toContain("Current row: 5. Five");
	});

	it("after a compaction between turns, the next prompt carries the note once", async () => {
		const root = project(PLAN);
		await preCompact(root);
		const prompt = (turn: string) =>
			drive(
				runUserPromptSubmitHookCli as unknown as typeof runPreCompactHookCli,
				{
					hook_event_name: "UserPromptSubmit",
					session_id: "s1",
					turn_id: turn,
					transcript_path: null,
					cwd: root,
					model: "m",
					permission_mode: "default",
					prompt: "go on",
				},
				root,
			);
		expect((await prompt("u1")).out).toContain("Current row: 5. Five");
		expect((await prompt("u2")).out).not.toContain("Current row");
	});

	it("M05: a helper's PreCompact writes nothing", async () => {
		const root = project(PLAN);
		await preCompact(root, { agent_id: "agent-lane-1" });
		expect(existsSync(notePath(root, "s1") ?? "")).toBe(false);
	});

	it("is registered for PreCompact in hooks.json", () => {
		const manifest = JSON.parse(readFileSync(new URL("../../../hooks/hooks.json", import.meta.url), "utf8")) as {
			hooks: Record<string, { hooks: { command: string }[] }[]>;
		};
		const commands = (manifest.hooks["PreCompact"] ?? []).flatMap((group) => group.hooks.map((hook) => hook.command));
		expect(
			commands.some(
				(command) => command.includes("components/lit-loop/dist/cli.js") && command.endsWith("hook pre-compact"),
			),
		).toBe(true);
	});
});
