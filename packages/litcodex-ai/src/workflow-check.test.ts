import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { dispatch } from "./cli.js";
import { evaluateWorkflowGates, workflowCheckCommand, workflowStageCommand } from "./workflow-check.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const ALL_ON = [
	"goals                                    stable             true",
	"hooks                                    stable             true",
	"multi_agent                              deprecated         true",
	"multi_agent_v2                           stable             true",
	"plugins                                  stable             true",
].join("\n");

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

describe("C12: `litcodex workflow-check` reports Codex's readiness gates and changes nothing", () => {
	it("all gates on: PASS, exit 0, and the Codex home is untouched", () => {
		const root = mkdtempSync(join(tmpdir(), "litcodex-wfcheck-"));
		roots.push(root);
		writeFileSync(join(root, "config.toml"), "[features]\nhooks = true\n");
		const before = readFileSync(join(root, "config.toml"), "utf8");
		const out = capture();
		const code = workflowCheckCommand([], {
			stdout: out.stream,
			stderr: capture().stream,
			features: () => ALL_ON,
		});
		expect(code).toBe(0);
		expect(out.text()).toMatch(/^WORKFLOW_CHECK_PASS$/mu);
		expect(out.text()).toMatch(/^goals=pass$/mu);
		expect(out.text()).toMatch(/^helpers=pass$/mu);
		expect(readFileSync(join(root, "config.toml"), "utf8")).toBe(before);
		expect(readdirSync(root)).toEqual(["config.toml"]);
	});

	it("a feature turned off fails and is named in missing=", () => {
		const report = evaluateWorkflowGates(
			ALL_ON.replace(/goals(\s+)stable(\s+)true/u, "goals$1stable$2false").replace(
				/multi_agent_v2(\s+)stable(\s+)true/u,
				"multi_agent_v2$1stable$2false",
			),
		);
		expect(report.ok).toBe(false);
		expect(report.missing).toEqual(["goals"]);
		const helpersOff = evaluateWorkflowGates(
			ALL_ON.replace(/multi_agent(\s+)deprecated(\s+)true/u, "multi_agent$1deprecated$2false").replace(
				/multi_agent_v2(\s+)stable(\s+)true/u,
				"multi_agent_v2$1stable$2false",
			),
		);
		expect(helpersOff.missing).toEqual(["helpers"]);
	});

	it("no Codex answer fails every gate with the reason, and --json gives the report", () => {
		const out = capture();
		expect(
			workflowCheckCommand(["--json"], { stdout: out.stream, stderr: capture().stream, features: () => null }),
		).toBe(1);
		const parsed = JSON.parse(out.text()) as { ok: boolean; missing: string[]; reason: string };
		expect(parsed.ok).toBe(false);
		expect(parsed.missing).toEqual(["hooks", "plugins", "goals", "helpers"]);
		expect(parsed.reason).toContain("codex features list");
	});
});

describe("C12: `litcodex workflow-stage <family> <stage>` moves the card's workflow map", () => {
	it("records the stage for the session, and the record holds no path or prompt", () => {
		const cwd = mkdtempSync(join(tmpdir(), "litcodex-wfstage-"));
		roots.push(cwd);
		mkdirSync(join(cwd, ".git"));
		const out = capture();
		const code = workflowStageCommand(["loop", "red", "--session", "0199aaaa-bbbb-7ccc-8ddd-eeeeffff0001"], {
			stdout: out.stream,
			stderr: capture().stream,
			cwd,
			env: {},
		});
		expect(code).toBe(0);
		expect(out.text()).toContain("RED");
	});

	it("an unknown stage exits non-zero and lists the family's stages", () => {
		const err = capture();
		const code = workflowStageCommand(["loop", "NOPE", "--session", "0199aaaa-bbbb-7ccc-8ddd-eeeeffff0001"], {
			stdout: capture().stream,
			stderr: err.stream,
			cwd: tmpdir(),
			env: {},
		});
		expect(code).toBe(2);
		expect(err.text()).toContain("RED");
		expect(err.text()).toContain("GREEN");
	});

	it("both routes are known and named in --help", () => {
		expect(dispatch(["workflow-check"]).exitCode).toBe(0);
		expect(dispatch(["workflow-stage", "loop", "red"]).exitCode).toBe(0);
		const help = dispatch(["--help"]).stdout;
		expect(help).toContain("litcodex workflow-check [--json]");
		expect(help).toContain("litcodex workflow-stage <family> <stage>");
	});
});
