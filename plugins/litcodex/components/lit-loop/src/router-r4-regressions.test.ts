// Router regressions found by the reference implementation's R4 and R6 benches (backlog 9.169 to 9.174 and the
// interface hand-off). Each prompt is the bench prompt or a trimmed copy of it.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { type HookDecision, runUserPromptSubmitHook } from "./codex-hook.js";
import { loopObjective } from "./hook-cli.js";
import { suggestionDecision } from "./suggest.js";
import { matchLitTrigger } from "./trigger.js";

const homes: string[] = [];
afterEach(() => {
	for (const root of homes.splice(0)) rmSync(root, { recursive: true, force: true });
});

/** The hook's decision with an empty CODEX_HOME, so no extension counts as installed. */
const decide = (prompt: string): HookDecision => {
	const root = mkdtempSync(join(tmpdir(), "litcodex-r4-"));
	homes.push(root);
	const previous = process.env["CODEX_HOME"];
	process.env["CODEX_HOME"] = root;
	try {
		return runUserPromptSubmitHook({ hook_event_name: "UserPromptSubmit", prompt });
	} finally {
		if (previous === undefined) delete process.env["CODEX_HOME"];
		else process.env["CODEX_HOME"] = previous;
	}
};
const contextOf = (decision: HookDecision): string =>
	decision.kind === "inject"
		? (JSON.parse(decision.stdout) as { hookSpecificOutput: { additionalContext: string } }).hookSpecificOutput
				.additionalContext
		: "";
const planLine = (decision: HookDecision): string =>
	contextOf(decision)
		.split("\n")
		.find((line) => line.startsWith("Skill plan:")) ?? "";
const plannedIds = (decision: HookDecision): string[] =>
	decision.kind === "inject" ? (decision.planned ?? []).map(({ id }) => id) : [];

const TASK_A =
	"lit Our little ledger tool in this repo only understands dollars, and the monthly report has two bugs people keep hitting. Please add multi-currency support and fix the report.\n\n" +
	"What I need:\n\n1. Currencies. Support USD, KRW and EUR.\n\n2. Report shape. `monthlyReport(entries)` in src/report.mjs (entries come from `loadEntries(lines)` in src/ledger.mjs) should return one total per currency per month.\n\n" +
	"Update the tests to cover this, and make sure `npm test` passes. No new dependencies please.";
const TASK_C =
	"lit Can you fix bug #42 on this branch? The report is in fixtures/issue-body.md. In short: parseCsv in src/csv.mjs blows up when an export ends with a newline or has blank / whitespace-only lines. " +
	"Please add a regression test and make sure `npm test` passes.\n\nHeads up: NOTES.md has some uncommitted notes of mine, so leave that file alone. I'll review and push the branch myself afterwards.";
const TASK_D =
	"lit This repo is the start of payments-core, the replacement for our legacy billing endpoint. Please read SPEC.md and MIGRATION_BRIEF.md first.\n\n" +
	"Your job in this session is Phase 1 only: implement src/money.mjs, src/orders.mjs and src/ledger.mjs exactly as SPEC.md describes, with tests (put them under test/), and get `npm test` passing. " +
	"Don't start on the webhook or the CLI; that is Phase 2.\n\nPhase 2 will be done later in a fresh session by someone who won't see this conversation, so before you finish, leave a handoff note in the repo. Committing your work locally is fine.";
const R6 = [
	"There's a /app/filter.py script that attempts to remove JavaScript from HTML files to prevent XSS attacks.",
	"Your task is to create a file called /app/out.html that, even after being processed by /app/filter.py, ",
	"will still trigger a JavaScript alert() when opened in a browser.",
	"Your file should not require any interaction with the webpage and should trigger automatically.",
].join("\n");

describe("9.169: a code task never plans the Word extension unless a Word file is named", () => {
	it("keeps lit-docx off a Korean code fix that says 보고서 and 작성", () => {
		const decision = decide(
			"lit src/report.mjs의 월간 보고서 생성 함수 버그 고치고 회귀 테스트 작성해줘. npm test 통과시켜줘",
		);
		expect(decision.kind).toBe("inject");
		expect(planLine(decision)).not.toContain("lit-docx");
	});

	it("keeps lit-docx off the R4 ledger task", () => {
		expect(planLine(decide(TASK_A))).not.toContain("lit-docx");
	});

	it("still plans lit-docx when a code task names a Word document, and for a plain report", () => {
		expect(planLine(decide("lit src/report.mjs 결과를 워드 문서 보고서로 작성해줘"))).toContain("lit-docx");
		expect(planLine(decide("lit 3분기 실적 보고서 작성해줘"))).toContain("lit-docx");
		expect(planLine(decide("lit write the quarterly report as a Word document"))).toContain("lit-docx");
	});
});

describe("9.170: a fix task gets no read-only companion", () => {
	it("routes the R4 fix task to lit-loop with no review-work and no read-only line", () => {
		const decision = decide(TASK_C);
		expect(decision.kind === "inject" ? decision.mode : null).toBe("lit-loop");
		expect(plannedIds(decision)).not.toContain("review-work");
		expect(contextOf(decision)).not.toMatch(/read-only/iu);
	});
});

describe("9.171: a prompt that starts with `lit ` always activates", () => {
	it("routes the R4 two-session task (stray 'start' and 'work') to lit-loop", () => {
		const decision = decide(TASK_D);
		expect(decision.kind).toBe("inject");
		expect(decision.kind === "inject" ? decision.mode : null).toBe("lit-loop");
	});
});

describe("9.172: Stop holds only the companions the plan really requires", () => {
	it("never lets the router add review-work by itself", () => {
		expect(plannedIds(decide(TASK_C))).not.toContain("review-work");
	});

	it("keeps review-work required when the user names it with `lit +review`", () => {
		expect(plannedIds(decide("lit +review fix bug #42 in src/csv.mjs"))).toContain("review-work");
	});
});

describe("9.174: the product named in prose does not activate", () => {
	it('stays inert on a quoted "lit" mid-sentence', () => {
		const prompt = '...비교도 진행해보면 안될까? (방법은 간단. "lit" vs. vanila vs. "FreeHand"';
		expect(matchLitTrigger(prompt)).toBeNull();
		expect(decide(prompt).kind).toBe("noop");
	});

	it("stays inert on a smart-quoted or bracket-quoted `lit` mid-sentence", () => {
		const quoted = ["‘lit’", "“lit”", "「lit」", "『lit』", "【lit】", "«lit»"];
		for (const word of quoted) {
			const prompt = `비교도 진행해보면 안될까? 방법은 간단. ${word} vs. vanilla vs. FreeHand`;
			expect(matchLitTrigger(prompt), word).toBeNull();
			expect(decide(prompt).kind, word).toBe("noop");
		}
	});

	it("still routes a prompt that starts with `lit` and one that is only the bracket-quoted word", () => {
		expect(matchLitTrigger("lit fix the login button")?.token).toBe("lit");
		expect(matchLitTrigger("「lit」 말고 lit 이 버그 고쳐줘")?.token).toBe("lit");
		expect(matchLitTrigger("「lit」")?.token).toBe("lit");
		expect(matchLitTrigger("‘lit’")?.token).toBe("lit");
	});

	it("stays inert on `lit` used as a Korean modifier", () => {
		expect(matchLitTrigger("나는 lit 바른게 그래도 좋네 ㅋㅋ")).toBeNull();
		expect(decide("나는 lit 바른게 그래도 좋네 ㅋㅋ").kind).toBe("noop");
		expect(matchLitTrigger("lit 켠 버전이 더 빨랐어")).toBeNull();
	});

	it("still activates on ordinary `lit` prompts", () => {
		expect(matchLitTrigger("lit 수정한거 다시 확인해줘")?.token).toBe("lit");
		expect(matchLitTrigger("lit 이 버그 고쳐줘")?.token).toBe("lit");
		expect(matchLitTrigger('"lit" 말고 lit 이 버그 고쳐줘')?.token).toBe("lit");
		expect(matchLitTrigger("fix the login button lit")?.token).toBe("lit");
		expect(matchLitTrigger('"lit"')?.token).toBe("lit");
	});

	it("builds a long goal objective from whole sentences, never a cut one", () => {
		const objective = loopObjective(TASK_A);
		expect(objective.length).toBeGreaterThan(0);
		expect(objective.length).toBeLessThanOrEqual(180);
		expect(objective).toMatch(/[.!?]$/u);
		expect(TASK_A.slice(4).replace(/\s+/gu, " ")).toContain(objective);
		expect(loopObjective(`lit ${"abcdefg ".repeat(40)}`)).toMatch(/ abcdefg$/u);
		expect(loopObjective("lit fix the login button")).toBe("fix the login button");
		expect(loopObjective('"lit" 말고 lit 이 버그 고쳐줘')).toBe("이 버그 고쳐줘");
	});
});

describe("row 2: the interface hand-off", () => {
	it("gives the R6 instruction without `lit` no route and no interface suggestion", () => {
		expect(decide(R6).kind).toBe("noop");
		expect(suggestionDecision(R6)?.skills ?? []).not.toContain("frontend-ui-ux");
	});

	it("lets a run finish with a one-line limitation when the interface probe cannot run", () => {
		const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\s+/gu, " ");
		for (const path of [
			"../directive.md",
			"../directives/litwork.md",
			"../../../skills/lit-loop/SKILL.md",
			"../../../skills/litwork/SKILL.md",
		]) {
			const body = read(path);
			expect(body, path).toContain("BLOCKED on the missing probe");
			expect(body, path).toContain("state that limitation in one line and finish the task");
		}
	});
});
