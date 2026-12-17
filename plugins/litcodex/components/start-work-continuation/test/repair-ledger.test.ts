// S12: a ledger that parallel writers split (two different payloads under one transition id) stops every later
// transition with LEDGER_CONFLICT. `repairLedger` settles it: the event the state file retains wins, the losing lines
// move to `ledger.quarantine.jsonl`, and a conflict no state record can decide that touches authority is refused.

import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { execPath } from "node:process";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { ledgerPathFor, readLifecycleState, reconcileLifecycleState, repairLedger } from "../src/lifecycle-store.js";
import { startRun as baseStart, cleanupProjects, project } from "./autopilot-fixture.js";

afterEach(cleanupProjects);

function ledgerLines(root: string): Record<string, unknown>[] {
	return readFileSync(ledgerPathFor(root), "utf8")
		.split("\n")
		.filter(Boolean)
		.map((line) => JSON.parse(line) as Record<string, unknown>);
}

function splitLedger(root: string, change: Record<string, unknown>): void {
	const first = ledgerLines(root)[0];
	if (first === undefined) throw new Error("empty ledger");
	appendFileSync(ledgerPathFor(root), `${JSON.stringify({ ...first, ...change })}\n`);
}

const CLI_PATH = fileURLToPath(new URL("../dist/cli.js", import.meta.url));

const quarantine = (root: string): string => join(root, ".litcodex", "lit-loop", "ledger.quarantine.jsonl");

describe("S12: repair-ledger", () => {
	it("moves the losing line aside and the store works again", () => {
		const p = project();
		baseStart(p);
		splitLedger(p.root, { at: "2000-01-01T00:00:00.000Z" });
		expect(() => reconcileLifecycleState(p.root, p.options)).toThrow(/conflicting ledger payload/u);
		const result = repairLedger(p.root, p.options);
		expect(result).toMatchObject({ repaired: true, quarantined: 1 });
		expect(readFileSync(quarantine(p.root), "utf8")).toContain("2000-01-01T00:00:00.000Z");
		expect(ledgerLines(p.root)).toHaveLength(1);
		expect(() => reconcileLifecycleState(p.root, p.options)).not.toThrow();
		expect(readLifecycleState(p.root)?.works["w1"]?.status).toBe("active");
	});

	it("an intact ledger is left alone", () => {
		const p = project();
		baseStart(p);
		const before = readFileSync(ledgerPathFor(p.root), "utf8");
		expect(repairLedger(p.root, p.options)).toMatchObject({ repaired: false, quarantined: 0 });
		expect(readFileSync(ledgerPathFor(p.root), "utf8")).toBe(before);
		expect(existsSync(quarantine(p.root))).toBe(false);
	});

	it("refuses an authority conflict the state cannot decide, and changes nothing", () => {
		const p = project();
		baseStart(p);
		const boundary = { boundary_id: "b1", authority_id: "authority-1", action: "edit", root: p.real };
		const loose = { kind: "start_work_paused", transitionId: "orphan", workId: "w1", revision: 9, boundary };
		const event = { ...ledgerLines(p.root)[0], ...loose };
		appendFileSync(ledgerPathFor(p.root), `${JSON.stringify(event)}\n`);
		appendFileSync(ledgerPathFor(p.root), `${JSON.stringify({ ...event, at: "2000-01-01T00:00:00.000Z" })}\n`);
		const before = readFileSync(ledgerPathFor(p.root), "utf8");
		expect(() => repairLedger(p.root, p.options)).toThrow(/touches authority/u);
		expect(readFileSync(ledgerPathFor(p.root), "utf8")).toBe(before);
	});

	it("the CLI runs it with `repair-ledger --cwd <project>` and prints the result as JSON", () => {
		const p = project();
		baseStart(p);
		splitLedger(p.root, { at: "2000-01-01T00:00:00.000Z" });
		const result = spawnSync(execPath, [CLI_PATH, "repair-ledger", "--cwd", p.root], {
			encoding: "utf8",
			env: p.env,
		});
		expect(result.status).toBe(0);
		expect(JSON.parse(result.stdout)).toMatchObject({ ok: true, repaired: true, quarantined: 1 });
	});
});
