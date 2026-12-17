// `litcodex workflow-check`: whether this Codex has what LitCodex's workflows lean on (hooks, plugins, goals and
// helper agents), read from `codex features list`. Report only: it never changes a setting. `litcodex
// workflow-stage <family> <stage>` records the stage the LIT card's workflow map shows, through the lit-loop
// stage writer (which keeps only family, stage, counts and verdicts, never a path or prompt).
import { spawnSync } from "node:child_process";
import { stageCommand } from "@litcodex/lit-loop/dist/rewind-cli.js";
import { findCodex } from "./run.js";

/** Gate name, then the Codex features that satisfy it (any one of them on). */
const GATES: readonly (readonly [string, readonly string[]])[] = [
	["hooks", ["hooks"]],
	["plugins", ["plugins"]],
	["goals", ["goals"]],
	["helpers", ["multi_agent_v2", "multi_agent"]],
];

export interface WorkflowCheckReport {
	readonly ok: boolean;
	readonly gates: Readonly<Record<string, "pass" | "fail">>;
	readonly missing: readonly string[];
	readonly reason?: string;
}

/** Read `codex features list` text; null means Codex did not answer. */
export function evaluateWorkflowGates(features: string | null): WorkflowCheckReport {
	const enabled = new Set(
		(features ?? "")
			.split(/\r?\n/u)
			.map((line) => line.trim().split(/\s+/u))
			.filter((cells) => cells.at(-1) === "true")
			.map((cells) => cells[0] as string),
	);
	const gates: Record<string, "pass" | "fail"> = {};
	for (const [name, flags] of GATES) gates[name] = flags.some((flag) => enabled.has(flag)) ? "pass" : "fail";
	const missing = GATES.map(([name]) => name).filter((name) => gates[name] === "fail");
	return {
		ok: missing.length === 0,
		gates,
		missing,
		...(features === null
			? { reason: "`codex features list` gave no answer (Codex not on PATH, or it failed)" }
			: {}),
	};
}

function codexFeatures(env: NodeJS.ProcessEnv): string | null {
	const codex = findCodex(env);
	if (codex === null) return null;
	const result = spawnSync(codex, ["features", "list"], {
		stdio: ["ignore", "pipe", "pipe"],
		timeout: 15_000,
		env,
		encoding: "utf8",
	});
	return result.error === undefined && result.status === 0 ? result.stdout : null;
}

export const WORKFLOW_CHECK_HELP =
	"litcodex workflow-check [--json]\n  Report whether Codex has hooks, plugins, goals and helper agents on (from `codex features list`). Changes nothing.\n";

export function workflowCheckCommand(
	args: readonly string[],
	io: {
		stdout: NodeJS.WritableStream;
		stderr: NodeJS.WritableStream;
		features?: () => string | null;
		env?: NodeJS.ProcessEnv;
	},
): number {
	if (args.includes("--help") || args.includes("-h")) {
		io.stdout.write(WORKFLOW_CHECK_HELP);
		return 0;
	}
	const unknown = args.find((token) => token !== "--json");
	if (unknown !== undefined) {
		io.stderr.write(`litcodex workflow-check: unknown option "${unknown}". ${WORKFLOW_CHECK_HELP}`);
		return 64;
	}
	const report = evaluateWorkflowGates((io.features ?? (() => codexFeatures(io.env ?? process.env)))());
	if (args.includes("--json")) io.stdout.write(`${JSON.stringify(report)}\n`);
	else {
		const lines = [report.ok ? "WORKFLOW_CHECK_PASS" : "WORKFLOW_CHECK_FAIL"];
		for (const [name, verdict] of Object.entries(report.gates)) lines.push(`${name}=${verdict}`);
		if (!report.ok) lines.push(`missing=${report.missing.join(",")}`);
		if (report.reason !== undefined) lines.push(report.reason);
		io.stdout.write(`${lines.join("\n")}\n`);
	}
	return report.ok ? 0 : 1;
}

export const WORKFLOW_STAGE_HELP =
	"litcodex workflow-stage <family> <stage> [--n N --total M --unit U --verdict name=pass --session ID]\n  Move the LIT card's workflow map to that stage (families: main, research, loop).\n";

export function workflowStageCommand(
	args: readonly string[],
	io: { stdout: NodeJS.WritableStream; stderr: NodeJS.WritableStream; cwd: string; env: NodeJS.ProcessEnv },
): number {
	const [family, stage, ...rest] = args;
	if (family === undefined || family === "--help" || family === "-h" || stage === undefined) {
		(family === "--help" || family === "-h" ? io.stdout : io.stderr).write(WORKFLOW_STAGE_HELP);
		return family === "--help" || family === "-h" ? 0 : 64;
	}
	return stageCommand(["--family", family, "--stage", stage, ...rest], io);
}
