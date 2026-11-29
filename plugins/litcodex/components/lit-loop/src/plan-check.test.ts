// `plan check`: a plan that hands rows to anyone but the main session carries the dependency matrix and the
// `## Orchestration` section with its seven parts, in the executors Codex has; a one-lane plan writes one line.
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { checkPlanOrchestration, ORCHESTRATION_PARTS, planCommand, SINGLE_LANE_LINE } from "./plan-check.js";

const ROWS = [
	"## Todos",
	"- [ ] 1. Parser",
	"  Parallelization: a multi_agent_v1 subagent | Blocked by: none | Blocks: 3",
	"- [ ] 2. Renderer",
	"  Parallelization: main session | Blocked by: none | Blocks: 3",
	"- [ ] 3. Docs",
	"  Parallelization: main session | Blocked by: 1, 2 | Blocks: none",
	"",
].join("\n");

const MATRIX = [
	"### Dependency matrix",
	"| Row | Needs first | Same lane as | Runs with | Who must act besides Codex |",
	"|---|---|---|---|---|",
	"| 1 | none | worktree parser | 2 | none |",
	"| 2 | none | main checkout | 1 | none |",
	"| 3 | 1, 2 | main checkout | none | the user's yes to merge |",
	"",
].join("\n");

const EXECUTORS = [
	"| Row | Executor | Why | Fallback |",
	"|---|---|---|---|",
	"| 1 | multi_agent_v1 subagent (agents/litcodex-executor.toml) | the parser is self-contained | main session |",
	"| 2, 3 | main session | they touch the shared checkout | — |",
];

function orchestration(parts: Partial<Record<string, readonly string[]>> = {}): string {
	const body: Record<string, readonly string[]> = {
		Executors: EXECUTORS,
		Isolation: ["Row 1 gets its own worktree; rows 2 and 3 share the main checkout."],
		Concurrency: ["Two rows at a time, queued on the repository."],
		"Hand-back": ["Each lane writes `.litcodex/scratch/<row>/result.md` and replies with the path."],
		Watchdog: ["Ten silent minutes, one wake-up message, then the main session takes the row over."],
		"Courier rows": ["none"],
		"Guard notes": ["Lanes do not commit or print the environment; row 3 needs the user's yes."],
		...parts,
	};
	return [
		"## Orchestration",
		...ORCHESTRATION_PARTS.filter((title) => body[title] !== undefined).flatMap((title) => [
			`### ${title}`,
			...(body[title] ?? []),
			"",
		]),
	].join("\n");
}

const plan = (...sections: readonly string[]): string => ["# Plan", "", ...sections].join("\n");

describe("plan check: a delegating plan", () => {
	it("(a) fails without the dependency matrix and the orchestration section, and names both", () => {
		const result = checkPlanOrchestration(plan(ROWS));
		expect(result.ok).toBe(false);
		expect(result.problems.join("\n")).toMatch(/Dependency matrix/u);
		expect(result.problems.join("\n")).toMatch(/## Orchestration/u);
	});

	it("(b) passes with both", () => {
		expect(checkPlanOrchestration(plan(ROWS, MATRIX, orchestration()))).toEqual({
			ok: true,
			problems: [],
			delegates: true,
		});
	});

	it("(d) fails when one of the seven parts is missing, and names it", () => {
		for (const title of ORCHESTRATION_PARTS) {
			const without = orchestration()
				.split("\n")
				.filter((line) => line !== `### ${title}`)
				.join("\n");
			const result = checkPlanOrchestration(plan(ROWS, MATRIX, without));
			expect(result.ok, title).toBe(false);
			expect(result.problems.join("\n"), title).toContain(`### ${title}`);
		}
	});

	it("(e) fails when two rows that share a checkout are set to run together", () => {
		const shared = MATRIX.replace("| 1 | none | worktree parser | 2 |", "| 1 | none | main checkout | 2 |");
		const result = checkPlanOrchestration(plan(ROWS, shared, orchestration()));
		expect(result.ok).toBe(false);
		expect(result.problems.join("\n")).toMatch(/rows 1 and 2 are set to run together but share "main checkout"/u);
	});

	it("(f) fails when a delegated row has no fallback", () => {
		const bare = EXECUTORS.map((line) => line.replace("| main session |", "| — |"));
		const result = checkPlanOrchestration(plan(ROWS, MATRIX, orchestration({ Executors: bare })));
		expect(result.ok).toBe(false);
		expect(result.problems.join("\n")).toMatch(/row 1 is delegated to .*subagent with no fallback/u);
	});

	it("(g) fails when a courier row lacks its question, answer file or fallback", () => {
		const head =
			"| Row | Question | Where to ask | Answer file | Meanwhile | If no answer |\n|---|---|---|---|---|---|";
		const cases: readonly [string, string][] = [
			["| 3 | — | the phone app | E/answer.md | 2 | keep the old name |", "Question"],
			["| 3 | Which name? | the phone app | — | 2 | keep the old name |", "Answer file"],
			["| 3 | Which name? | the phone app | E/answer.md | 2 | — |", "If no answer"],
		];
		for (const [line, part] of cases) {
			const result = checkPlanOrchestration(plan(ROWS, MATRIX, orchestration({ "Courier rows": [head, line] })));
			expect(result.ok, part).toBe(false);
			expect(result.problems.join("\n"), part).toMatch(new RegExp(`courier row 3 lacks .*${part}`, "u"));
		}
		const whole = "| 3 | Which name? | the phone app | E/answer.md | none | keep the old name |";
		expect(checkPlanOrchestration(plan(ROWS, MATRIX, orchestration({ "Courier rows": [head, whole] }))).ok).toBe(
			true,
		);
	});

	it("(h) fails on an executor Codex lacks, and names the ones it has", () => {
		for (const who of ["Workflow fan-out", "herdr pane"]) {
			const other = EXECUTORS.map((line) =>
				line.replace("multi_agent_v1 subagent (agents/litcodex-executor.toml)", who),
			);
			const result = checkPlanOrchestration(plan(ROWS, MATRIX, orchestration({ Executors: other })));
			expect(result.ok, who).toBe(false);
			expect(result.problems.join("\n"), who).toMatch(/which Codex does not have; use one of: main session/u);
		}
	});

	it("a subagent row names its agent file or role", () => {
		const vague = EXECUTORS.map((line) =>
			line.replace("multi_agent_v1 subagent (agents/litcodex-executor.toml)", "multi_agent_v1 subagent"),
		);
		const result = checkPlanOrchestration(plan(ROWS, MATRIX, orchestration({ Executors: vague })));
		expect(result.ok).toBe(false);
		expect(result.problems.join("\n")).toMatch(/names its agent file or role/u);
	});
});

describe("plan check: a plan nobody else works on", () => {
	it("(c) passes with the single line", () => {
		const one = ROWS.replace("a multi_agent_v1 subagent", "main session");
		expect(checkPlanOrchestration(plan(one, SINGLE_LANE_LINE)).ok).toBe(true);
	});

	it("passes an old plan that never delegates and says nothing about it", () => {
		const old = plan("## Todos", "- [ ] 1. One", "  Parallelization: wave 1 | Blocked by: none", "- [x] 2. Two");
		expect(checkPlanOrchestration(old)).toEqual({ ok: true, problems: [], delegates: false });
	});

	it("fails the single line beside a delegating row", () => {
		const result = checkPlanOrchestration(plan(ROWS, SINGLE_LANE_LINE));
		expect(result.ok).toBe(false);
		expect(result.problems.join("\n")).toMatch(/names a delegate/u);
	});
});

describe("plan check <plan>", () => {
	const roots: string[] = [];
	afterEach(() => {
		for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
	});
	const run = (argv: readonly string[], cwd: string) => {
		const stdout = new PassThrough();
		const stderr = new PassThrough();
		const code = planCommand(argv, { stdout, stderr, cwd });
		return { code, out: String(stdout.read() ?? ""), err: String(stderr.read() ?? "") };
	};

	it("exits 1 and names the part on a delegating plan without the sections, 0 once it has them", () => {
		const root = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-plan-check-")));
		roots.push(root);
		writeFileSync(join(root, "bare.md"), plan(ROWS));
		writeFileSync(join(root, "fixed.md"), plan(ROWS, MATRIX, orchestration()));
		const bare = run(["check", "bare.md"], root);
		expect(bare.code).toBe(1);
		expect(bare.out).toMatch(/missing section: ## Orchestration/u);
		const fixed = run(["check", "fixed.md"], root);
		expect(fixed).toMatchObject({ code: 0, err: "" });
		expect(fixed.out).toMatch(/^plan check: ok/u);
		expect(run(["check", "absent.md"], root).code).toBe(2);
		expect(run(["check"], root).code).toBe(2);
	});
});
