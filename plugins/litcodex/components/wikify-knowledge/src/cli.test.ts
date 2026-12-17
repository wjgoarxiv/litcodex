import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough, Writable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { main } from "./cli.js";
import { captureKnowledgeEvent, reviewKnowledgeRecord } from "./knowledge.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

async function cli(root: string, ...args: string[]): Promise<{ code: number; out: string; err: string }> {
	let out = "";
	let err = "";
	const sink = (append: (text: string) => void) =>
		new Writable({
			write(chunk, _enc, cb) {
				append(String(chunk));
				cb();
			},
		});
	const stdin = new PassThrough();
	stdin.end();
	const code = await main(
		["node", "cli.js", ...args],
		stdin,
		sink((text) => {
			out += text;
		}),
		sink((text) => {
			err += text;
		}),
		{},
		root,
	);
	return { code, out, err };
}

describe("C10: wikify query reads accepted records from the command line", () => {
	it("returns the accepted record that matches and leaves out a captured but unreviewed one", async () => {
		const root = mkdtempSync(join(tmpdir(), "litcodex-wikify-query-"));
		roots.push(root);
		const kept = captureKnowledgeEvent(
			{
				kind: "decision",
				text: "The export uses CSV with a header row",
				source: "lit-loop",
				evidenceRef: "plan.md",
			},
			{ root, env: {} },
		);
		if (kept.outcome !== "captured") throw new Error(kept.outcome);
		reviewKnowledgeRecord(kept.id, "accepted", { root });
		captureKnowledgeEvent(
			{ kind: "decision", text: "The export maybe uses CSV gzip", source: "lit-loop", evidenceRef: "plan.md" },
			{ root, env: {} },
		);
		const result = await cli(root, "query", "export", "CSV");
		expect(result.code, result.err).toBe(0);
		const parsed = JSON.parse(result.out) as { ok: boolean; records: { text: string }[] };
		expect(parsed.ok).toBe(true);
		expect(parsed.records.map((record) => record.text)).toEqual(["The export uses CSV with a header row"]);
	});

	it("the wikify skill names the capture, query and review commands", () => {
		const skill = readFileSync(new URL("../../../skills/wikify/SKILL.md", import.meta.url), "utf8");
		for (const verb of ["event capture", "query", "review save"]) {
			expect(skill).toContain(`components/wikify-knowledge/dist/cli.js ${verb}`);
		}
	});

	it("a query with no words is a usage error", async () => {
		const root = mkdtempSync(join(tmpdir(), "litcodex-wikify-query-"));
		roots.push(root);
		expect((await cli(root, "query")).code).toBe(2);
	});
});
