import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { evidenceCommand, readEvidenceView, renderEvidenceView } from "./evidence-view.js";
import { recordLaneEvent } from "./lane-state.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("X28: read-only evidence view (/lit-evidence)", () => {
	it("shows empty messages for all three tabs with no error when no goal or run exists", () => {
		const root = mkdtempSync(join(tmpdir(), "litcodex-evidence-empty-"));
		roots.push(root);
		const view = readEvidenceView(root, "sess-1", { HOME: root, CODEX_HOME: join(root, ".codex") });
		expect(view.criteria).toEqual([]);
		expect(view.lanes).toEqual([]);
		const text = renderEvidenceView(view);
		expect(text).toContain("Criteria & Evidence");
		expect(text).toContain("Lanes");
		expect(text).toContain("Gates");
		expect(text).toContain("No criteria recorded");
		expect(text).toContain("No active lanes");
	});

	it("lists goal criteria with evidence, quiet amber lanes, and gates without mutating any file", () => {
		const root = mkdtempSync(join(tmpdir(), "litcodex-evidence-full-"));
		roots.push(root);
		const codexHome = join(root, ".codex");
		mkdirSync(join(codexHome, "litcodex"), { recursive: true });
		mkdirSync(join(root, ".litcodex", "lit-loop"), { recursive: true });

		const goalsFile = join(root, ".litcodex", "lit-loop", "goals.json");
		writeFileSync(
			goalsFile,
			JSON.stringify({
				goals: [
					{
						id: "g1",
						title: "Ship parser",
						status: "in_progress",
						criteria: [
							{ id: "c1", text: "Unit tests pass", status: "pass", evidence: "vitest 10/10" },
							{ id: "c2", text: "Lint clean", status: "pass", evidence: "biome 0 errors" },
							{ id: "c3", text: "QA verified", status: "pending" },
						],
					},
				],
			}),
			"utf8",
		);
		const gatesFile = join(codexHome, "litcodex", "quality-gates.json");
		writeFileSync(gatesFile, JSON.stringify({ receipt_gate: "shadow", verify_nudge: "on" }), "utf8");

		const t0 = 1_700_000_000_000;
		recordLaneEvent(root, "sess-1", { type: "spawned", agentId: "a1", name: "Aquinas" }, t0);
		recordLaneEvent(root, "sess-1", { type: "started", agentId: "a1", kind: "explorer" }, t0);
		recordLaneEvent(root, "sess-1", { type: "spawned", agentId: "a2", name: "Lagrange" }, t0 + 11 * 60_000);
		recordLaneEvent(root, "sess-1", { type: "started", agentId: "a2", kind: "reviewer" }, t0 + 11 * 60_000);

		const beforeGoalsMtime = statSync(goalsFile).mtimeMs;
		const beforeGatesMtime = statSync(gatesFile).mtimeMs;

		const view = readEvidenceView(root, "sess-1", { HOME: root, CODEX_HOME: codexHome }, t0 + 12 * 60_000);
		expect(view.criteria).toHaveLength(3);
		expect(view.criteria.filter((c) => c.status === "pass")).toHaveLength(2);
		expect(view.lanes).toHaveLength(2);
		const aquinas = view.lanes.find((l) => l.name === "Aquinas");
		expect(aquinas?.quiet).toBe(true);
		expect(aquinas?.note).toBe("quiet for 12m");
		expect(view.gates.receiptGate).toBe("shadow");
		expect(view.gates.verifyNudge).toBe("on");

		const text = renderEvidenceView(view);
		expect(text).toContain("Unit tests pass");
		expect(text).toContain("vitest 10/10");
		expect(text).toContain("Aquinas");
		expect(text).toContain("quiet for 12m");
		expect(text).toContain("receipt-gate: shadow");

		// Must-never: read-only, mtimes unchanged
		expect(statSync(goalsFile).mtimeMs).toBe(beforeGoalsMtime);
		expect(statSync(gatesFile).mtimeMs).toBe(beforeGatesMtime);
	});

	it("the command reads the session folder its env names, never a literal current folder", () => {
		const root = mkdtempSync(join(tmpdir(), "litcodex-evidence-session-"));
		roots.push(root);
		const dir = join(root, ".litcodex", "lit-loop", "sess-env");
		mkdirSync(dir, { recursive: true });
		writeFileSync(
			join(dir, "goals.json"),
			JSON.stringify({ goals: [{ criteria: [{ text: "Env session criterion", status: "pass" }] }] }),
			"utf8",
		);
		let out = "";
		const code = evidenceCommand([], {
			cwd: root,
			env: { CODEX_SESSION_ID: "sess-env" },
			stdout: { write: (chunk: string) => (out += chunk) } as never,
			stderr: { write: () => true } as never,
		});
		expect(code).toBe(0);
		expect(out).toContain("Env session criterion");
		expect(readFileSync(join(dir, "goals.json"), "utf8")).toContain("Env session criterion");
	});

	// Windows cannot name a file with a control byte, so the hand-written record cannot be made there.
	it.skipIf(process.platform === "win32")("lane names print with control bytes removed", () => {
		const root = mkdtempSync(join(tmpdir(), "litcodex-evidence-lane-"));
		roots.push(root);
		const t0 = 1_700_000_000_000;
		// A hand-written lane record whose id carries a control byte: the view must not print it raw.
		const agentId = "a\u0001x";
		const dir = join(root, ".litcodex", "lane-state", "sess-1");
		mkdirSync(dir, { recursive: true });
		writeFileSync(
			join(dir, `lane-${agentId}.json`),
			JSON.stringify({ agentId, name: null, started: true, startedAt: t0, at: t0, steps: 0 }),
			"utf8",
		);
		const view = readEvidenceView(root, "sess-1", { HOME: root }, t0 + 60_000);
		expect(view.lanes[0]?.name).toBe("ax");
		expect(renderEvidenceView(view)).not.toContain("\u0001");
	});
});
