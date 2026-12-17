import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { listSessions, sessionsCommand } from "./sessions-list.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const NOW = Date.UTC(2026, 11, 16, 12, 0, 0);

function project(): string {
	const root = mkdtempSync(join(tmpdir(), "litcodex-sessions-"));
	roots.push(root);
	mkdirSync(join(root, ".git"));
	mkdirSync(join(root, ".litcodex", "liveness"), { recursive: true });
	return root;
}

function live(root: string, id: string, state: "alive" | "idle", minutesAgo: number): void {
	writeFileSync(
		join(root, ".litcodex", "liveness", `${id}.json`),
		`${JSON.stringify({ version: 1, sessionId: id, state, at: NOW - minutesAgo * 60_000 })}\n`,
	);
}

function capture(): { stream: NodeJS.WritableStream; text: () => string } {
	let text = "";
	return {
		stream: {
			write: (chunk: string) => {
				text += chunk;
				return true;
			},
		} as unknown as NodeJS.WritableStream,
		text: () => text,
	};
}

describe("C04: `litcodex sessions` lists this project's live sessions, newest first, and writes nothing", () => {
	it("three live sessions give three rows, newest first, and no file changes", () => {
		const root = project();
		live(root, "aaaa1111", "idle", 9);
		live(root, "bbbb2222", "alive", 1);
		live(root, "cccc3333", "idle", 4);
		const mtimes = readdirSync(join(root, ".litcodex", "liveness")).map(
			(name) => statSync(join(root, ".litcodex", "liveness", name)).mtimeMs,
		);
		const rows = listSessions(root, NOW);
		expect(rows.map((row) => row.sessionId)).toEqual(["bbbb2222", "cccc3333", "aaaa1111"]);
		expect(
			readdirSync(join(root, ".litcodex", "liveness")).map(
				(name) => statSync(join(root, ".litcodex", "liveness", name)).mtimeMs,
			),
		).toEqual(mtimes);
	});

	it("an ended session (untouched past the liveness window) is left out", () => {
		const root = project();
		live(root, "aaaa1111", "idle", 60);
		live(root, "bbbb2222", "alive", 2);
		expect(listSessions(root, NOW).map((row) => row.sessionId)).toEqual(["bbbb2222"]);
	});

	it("names the run the session owns and its open goal", () => {
		const root = project();
		live(root, "bbbb2222", "alive", 1);
		mkdirSync(join(root, ".litcodex", "start-work"), { recursive: true });
		mkdirSync(join(root, ".litcodex", "plans"), { recursive: true });
		writeFileSync(join(root, ".litcodex", "plans", "ship.md"), "# Ship\n\n- [x] one\n- [ ] two\n");
		writeFileSync(
			join(root, ".litcodex", "start-work", "state.json"),
			JSON.stringify({
				active_work_id: "w1",
				works: { w1: { work_id: "w1", status: "active", session_ids: ["codex:bbbb2222"], active_plan: "ship.md" } },
			}),
		);
		mkdirSync(join(root, ".litcodex", "lit-loop", "bbbb2222"), { recursive: true });
		writeFileSync(
			join(root, ".litcodex", "lit-loop", "bbbb2222", "goals.json"),
			JSON.stringify({ goals: [{ title: "Make it fast", status: "in_progress" }] }),
		);
		const [row] = listSessions(root, NOW);
		expect(row).toMatchObject({ sessionId: "bbbb2222", run: "ship.md", goal: "Make it fast (0/1)" });
	});

	it("prints a table, --json gives the rows, and a project with no sessions says so", () => {
		const root = project();
		const empty = capture();
		expect(sessionsCommand([], { cwd: root, stdout: empty.stream, stderr: capture().stream, now: NOW })).toBe(0);
		expect(empty.text()).toContain("No live LitCodex session");
		live(root, "bbbb2222", "alive", 1);
		const table = capture();
		sessionsCommand([], { cwd: join(root), stdout: table.stream, stderr: capture().stream, now: NOW });
		expect(table.text()).toMatch(/bbbb2222\s+alive\s+1m ago/u);
		const json = capture();
		sessionsCommand(["--json"], { cwd: root, stdout: json.stream, stderr: capture().stream, now: NOW });
		expect(JSON.parse(json.text())).toMatchObject({ sessions: [{ sessionId: "bbbb2222" }] });
		expect(
			sessionsCommand(["--all"], { cwd: root, stdout: capture().stream, stderr: capture().stream, now: NOW }),
		).toBe(64);
	});
});
