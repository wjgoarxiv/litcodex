// lit-crucible has three jobs, picked from what exists in the project: the pre-planning packet, a premortem of a
// plan that has no ticked row, and a mid-run check of a run under way. These tests drive the real hook entry.

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { crucibleJudgement, pointsAtPlan } from "./crucible-mode.js";
import { consentHash } from "./goal-pipeline.js";
import { runStopPlanPersistenceHookCli, runUserPromptSubmitHookCli } from "./hook-cli.js";
import { readActiveRoute } from "./reentry.js";
import { readStack } from "./workflow-stack.js";

const temps: string[] = [];
const temp = (prefix: string): string => {
	const path = mkdtempSync(join(tmpdir(), prefix));
	temps.push(path);
	return path;
};
afterAll(() => {
	for (const path of temps) rmSync(path, { recursive: true, force: true });
});

const FRESH =
	"# Plan\n\n## Todos\n- [ ] 1. Add the export\n- [ ] 2. Publish the package\n\n## Final verification wave\n- [ ] F1. Review\n";
const HALF =
	"# Plan\n\n## Todos\n- [x] 1. Add the export\n- [ ] 2. Publish the package\n\n## Final verification wave\n- [ ] F1. Review\n";
const DONE = "# Plan\n\n## Todos\n- [x] 1. Add the export\n\n## Final verification wave\n- [x] F1. Review\n";

function project(plans: Record<string, string>): string {
	const cwd = temp("litcodex-crucible-");
	mkdirSync(join(cwd, ".litcodex", "plans"), { recursive: true });
	for (const [name, text] of Object.entries(plans)) writeFileSync(join(cwd, ".litcodex", "plans", name), text);
	return cwd;
}

function startRun(cwd: string, session: string, plan: string): void {
	mkdirSync(join(cwd, ".litcodex", "start-work"), { recursive: true });
	writeFileSync(
		join(cwd, ".litcodex", "start-work", "state.json"),
		JSON.stringify({
			active_work_id: "w1",
			works: { w1: { work_id: "w1", status: "active", session_ids: [`codex:${session}`], active_plan: plan } },
		}),
	);
}

function askToStart(cwd: string, session: string, plan: string): void {
	mkdirSync(join(cwd, ".litcodex", "goal"), { recursive: true });
	writeFileSync(
		join(cwd, ".litcodex", "goal", "consent.json"),
		JSON.stringify({
			version: 1,
			condition: null,
			hash: consentHash(plan, null),
			id: "abc",
			plan,
			askedAt: new Date().toISOString(),
			sessionId: session,
		}),
	);
}

async function hook(cwd: string, prompt: string, session = "crucible-s1"): Promise<string> {
	const stdin = new PassThrough();
	const stdout = new PassThrough();
	let out = "";
	stdout.on("data", (chunk) => {
		out += chunk.toString();
	});
	stdin.end(
		JSON.stringify({
			hook_event_name: "UserPromptSubmit",
			session_id: session,
			turn_id: "t1",
			cwd,
			permission_mode: "default",
			prompt,
		}),
	);
	await runUserPromptSubmitHookCli(stdin, stdout, new PassThrough(), cwd, {
		env: { CODEX_HOME: temp("litcodex-crucible-home-") },
	});
	return out === ""
		? ""
		: (JSON.parse(out) as { hookSpecificOutput: { additionalContext: string } }).hookSpecificOutput.additionalContext;
}

async function stopReply(cwd: string, message: string, session = "crucible-s1"): Promise<string> {
	const stdin = new PassThrough();
	const stdout = new PassThrough();
	let out = "";
	stdout.on("data", (chunk) => {
		out += chunk.toString();
	});
	stdin.end(
		JSON.stringify({
			hook_event_name: "Stop",
			session_id: session,
			turn_id: "t1",
			cwd,
			model: "gpt",
			permission_mode: "default",
			stop_hook_active: false,
			last_assistant_message: message,
		}),
	);
	await runStopPlanPersistenceHookCli(stdin, stdout, new PassThrough(), cwd, {
		env: { CODEX_HOME: temp("litcodex-crucible-home-") },
	});
	return out;
}

describe("pointsAtPlan", () => {
	it.each([
		"lit crucible",
		"lit-crucible",
		"lit crucible premortem",
		"lit crucible the plan",
		"lit crucible 중간 점검",
		"$litcodex:lit-crucible my plan",
	])("%s names no brief of its own", (prompt) => expect(pointsAtPlan(prompt)).toBe(true));
	it.each([
		"lit crucible a new billing system for the mobile app",
		"lit-crucible this release",
		"lit crucible should we move to postgres or keep sqlite for the queue",
	])("%s brings a brief", (prompt) => expect(pointsAtPlan(prompt)).toBe(false));
});

describe("crucibleJudgement picks the mode from what exists", () => {
	const now = Date.now();
	it("is a premortem for a plan with no ticked row, and a mid-run check once a row is ticked", () => {
		const cwd = project({ "a.md": FRESH });
		expect(crucibleJudgement({ prompt: "lit crucible", cwd, sessionId: "s", now })).toMatchObject({
			mode: "premortem",
			plan: ".litcodex/plans/a.md",
			ticked: 0,
			open: 3,
		});
		writeFileSync(join(cwd, ".litcodex", "plans", "a.md"), HALF);
		expect(crucibleJudgement({ prompt: "lit crucible", cwd, sessionId: "s", now })).toMatchObject({
			mode: "mid-run",
			ticked: 1,
			open: 2,
		});
	});

	it("takes a plan path in the prompt over a run and over other open plans", () => {
		const cwd = project({ "a.md": FRESH, "b.md": HALF, "c.md": FRESH });
		startRun(cwd, "s", ".litcodex/plans/c.md");
		const named = crucibleJudgement({ prompt: "lit crucible .litcodex/plans/a.md", cwd, sessionId: "s", now });
		expect(named).toMatchObject({ mode: "premortem", plan: ".litcodex/plans/a.md", running: false });
		const bare = crucibleJudgement({ prompt: "lit crucible plans/b.md", cwd, sessionId: "s", now });
		expect(bare).toMatchObject({ mode: "mid-run", plan: ".litcodex/plans/b.md" });
	});

	it("takes this session's own run before the plan waiting for a yes and before other open plans", () => {
		const cwd = project({ "a.md": FRESH, "b.md": HALF });
		startRun(cwd, "s", ".litcodex/plans/b.md");
		askToStart(cwd, "s", ".litcodex/plans/a.md");
		expect(crucibleJudgement({ prompt: "lit crucible", cwd, sessionId: "s", now })).toMatchObject({
			mode: "mid-run",
			plan: ".litcodex/plans/b.md",
			running: true,
		});
		// Another session's run is not this session's.
		expect(crucibleJudgement({ prompt: "lit crucible", cwd, sessionId: "other", now })).toMatchObject({
			mode: "ask",
		});
	});

	it("takes the plan waiting for a yes before the other open plans", () => {
		const cwd = project({ "a.md": FRESH, "b.md": FRESH });
		askToStart(cwd, "s", ".litcodex/plans/b.md");
		expect(crucibleJudgement({ prompt: "lit crucible", cwd, sessionId: "s", now })).toMatchObject({
			mode: "premortem",
			plan: ".litcodex/plans/b.md",
		});
	});

	it("asks which plan when several are open and nothing says which, naming three and counting the rest", () => {
		const cwd = project({ "a.md": FRESH, "b.md": FRESH, "c.md": FRESH, "d.md": FRESH, "done.md": DONE });
		const judged = crucibleJudgement({ prompt: "lit crucible", cwd, sessionId: "s", now });
		expect(judged).toMatchObject({ mode: "ask", more: 1 });
		expect(judged?.mode === "ask" ? judged.plans : []).toHaveLength(3);
	});

	it("counts a short hand-written checklist as a plan", () => {
		const cwd = project({ "todo.md": "- [ ] write the test\n- [ ] ship it\n" });
		expect(crucibleJudgement({ prompt: "lit crucible", cwd, sessionId: "s", now })).toMatchObject({
			mode: "premortem",
			plan: ".litcodex/plans/todo.md",
		});
	});

	it("leaves the planning packet alone: no plan, a brief of its own, or a path that is no plan", () => {
		expect(crucibleJudgement({ prompt: "lit crucible", cwd: project({}), sessionId: "s", now })).toBeNull();
		const cwd = project({ "a.md": FRESH });
		expect(
			crucibleJudgement({ prompt: "lit crucible a new billing system for the app", cwd, sessionId: "s", now }),
		).toBeNull();
	});

	it("never reads a plan outside the project: the plan is reported as not found", () => {
		const cwd = project({ "a.md": FRESH });
		expect(crucibleJudgement({ prompt: "lit crucible ../../plans/a.md", cwd, sessionId: "s", now })).toMatchObject({
			mode: "missing",
		});
	});
});

describe("a plan path counts however it is written", () => {
	const now = Date.now();
	const PLAN = ".litcodex/plans/a.md";
	function judged(prompt: string, cwd: string, sub = ""): ReturnType<typeof crucibleJudgement> {
		const dir = sub === "" ? cwd : join(cwd, sub);
		mkdirSync(dir, { recursive: true });
		return crucibleJudgement({ prompt: prompt.replaceAll("<root>", cwd), cwd: dir, sessionId: "s", now });
	}
	it.each([
		"lit crucible `.litcodex/plans/a.md`",
		"lit crucible `plans/a.md`",
		"lit crucible @.litcodex/plans/a.md",
		"lit crucible @plans/a.md",
		"lit crucible [plans/a.md]",
		"lit crucible **plans/a.md**",
		"lit crucible (plans/a.md)",
		"lit crucible plans/a.md를 점검해줘",
		"lit crucible <root>/.litcodex/plans/a.md",
		"lit crucible <root>/.litcodex/plans/a.md.",
	])("%s", (prompt) => {
		const cwd = project({ "a.md": FRESH, "b.md": HALF });
		expect(judged(prompt, cwd)).toMatchObject({ mode: "premortem", plan: PLAN });
	});
	it("resolves ../plans/a.md from a subfolder of the plans' parent", () => {
		const cwd = project({ "a.md": FRESH, "b.md": HALF });
		expect(judged("lit crucible ../plans/a.md", cwd, ".litcodex/notes")).toMatchObject({ plan: PLAN });
	});
	it("a plan outside the project, or one that does not exist, is not found and no other plan is judged", () => {
		const cwd = project({ "a.md": FRESH, "b.md": HALF });
		const outside = temp("litcodex-crucible-out-");
		mkdirSync(join(outside, "plans"), { recursive: true });
		writeFileSync(join(outside, "plans", "x.md"), FRESH);
		for (const prompt of [
			"lit crucible plans/missing.md",
			"lit crucible @.litcodex/plans/missing.md",
			`lit crucible ${outside}/plans/x.md`,
			"lit crucible ../../plans/a.md",
		])
			expect(judged(prompt, cwd), prompt).toMatchObject({ mode: "missing" });
	});
	it("reads a Windows path (drive letter, backslashes, or both with `/`) as one path, not as its last folders", () => {
		const cwd = project({ "a.md": FRESH });
		for (const written of [
			"C:\\Users\\me\\app\\.litcodex\\plans\\a.md",
			"C:\\Users\\RUNNER~1\\app/.litcodex/plans/a.md",
		])
			expect(judged(`lit crucible ${written}`, cwd), written).toMatchObject({ mode: "missing", plan: written });
	});
	it("falls back to .litcodex/plans only for a path typed exactly as plans/<name>.md", () => {
		const cwd = project({ "a.md": FRESH });
		expect(judged("lit crucible plans/a.md", cwd)).toMatchObject({ plan: PLAN });
		for (const prompt of [
			"lit crucible docs/plans/a.md",
			"lit crucible other/plans/a.md",
			"lit crucible ./x/plans/a.md",
		])
			expect(judged(prompt, cwd), prompt).toMatchObject({ mode: "missing" });
	});
	it("leaves a brief that names a plan file not written yet to the packet", () => {
		const cwd = project({ "a.md": FRESH });
		for (const prompt of [
			"lit crucible a billing export, to be planned in plans/billing.md",
			"lit crucible 결제 내보내기 기능을 `plans/billing.md`에 계획하기",
		])
			expect(judged(prompt, cwd), prompt).toBeNull();
		for (const prompt of [
			"lit crucible plans/gone.md를 점검해줘",
			"lit crucible **plans/gone.md**",
			"lit crucible the plan @plans/gone.md now",
			"lit crucible [plans/gone.md].",
			"lit crucible `plans/gone.md` 확인해줘",
		])
			expect(judged(prompt, cwd), prompt).toMatchObject({ mode: "missing", plan: "plans/gone.md" });
	});
	it("ignores a path inside a fenced block", () => {
		const cwd = project({ "a.md": FRESH });
		expect(judged("lit crucible\n```\nplans/a.md\n```", cwd)).toMatchObject({ plan: PLAN });
		expect(judged("lit crucible a new export\n```\nplans/missing.md\n```", cwd)).toBeNull();
	});
});

describe("check-in, mid-run and premortem name a plan only when nothing else is said", () => {
	it.each([
		"lit crucible hotel check-in flow redesign",
		"lit crucible a daily check-in feature for the mobile app",
		"lit crucible premortem for a new billing export",
		"lit crucible check-in",
		"lit crucible mid-run billing migration",
	])("%s is a brief of its own", (prompt) => expect(pointsAtPlan(prompt)).toBe(false));
	it.each([
		"lit crucible premortem",
		"lit crucible mid-run check",
		"lit crucible the mid-run check",
		"lit crucible premortem for the plan",
		"lit crucible 중간 점검",
		"lit crucible 사전 부검 해줘",
	])("%s points at the plan", (prompt) => expect(pointsAtPlan(prompt)).toBe(true));
});

describe("question and check words around the plan point at it", () => {
	it.each([
		"lit crucible check the plan for risks",
		"lit crucible is this plan any good?",
		"lit crucible how is the run going?",
		"lit crucible review the plan",
		"lit crucible is it ok to continue?",
		"lit crucible 문제없어?",
		"lit crucible 진행 상황이 어때요?",
		"lit crucible 이 계획 괜찮을까요?",
		"lit crucible 위험 없는지 확인해주세요",
		"lit crucible 이 계획 괜찮아?",
		"lit crucible 진행 상황 점검해줘",
		"lit crucible 현재 계획 검토해줘",
		"lit crucible 이 계획 문제점 있는지 봐줘",
		"lit crucible 이대로 시작해도 돼?",
	])("%s judges the plan or the run", (prompt) => expect(pointsAtPlan(prompt)).toBe(true));
	it.each([
		"lit crucible 상태관리 위험 점검",
		"lit crucible 문제은행 리스크 검토해줘",
		"lit crucible 리뷰기능 문제점 찾아줘",
		"lit crucible 시작페이지 리스크 검토해줘",
		"lit crucible 리뷰사이트 문제점 찾아줘",
		"lit crucible 도서 리뷰 문제점 찾아줘",
		"lit crucible 맞춤 추천 리스크 검토",
		"lit crucible a theme",
		"lit crucible plan a wedding",
		"lit crucible a daily check-in feature for the mobile app",
		"lit crucible premortem for a new billing export",
		"lit crucible this release",
		"lit crucible should we split billing",
		"lit crucible mid-run retries for the importer",
		"lit crucible 결제 내보내기 기능 새로 만들기",
		"lit crucible hotel check-in flow redesign",
		"lit crucible review workflow for new hires",
		"lit crucible a risk dashboard",
	])("%s stays a packet", (prompt) => expect(pointsAtPlan(prompt)).toBe(false));
});

describe("a plan that is not found is reported in every spelling", () => {
	const now = Date.now();
	it.each([
		"lit crucible `plans/no.md`",
		'lit crucible "plans/no.md"',
		"lit crucible 'plans/no.md'",
		"lit crucible <plans/no.md>",
		"lit crucible [plans/no.md]",
		"lit crucible **plans/no.md**",
		"lit crucible @plans/no.md",
		"lit crucible premortem of plans/no.md",
		"lit crucible check plans/no.md for risks",
		"lit crucible `plans/no.md`를 점검해줘",
		"lit crucible plans/no.md를 점검해줘",
	])("%s", (prompt) => {
		const cwd = project({ "a.md": FRESH });
		expect(crucibleJudgement({ prompt, cwd, sessionId: "s", now })).toMatchObject({ mode: "missing" });
	});
	it("an existing plan typed plan:plans/a.md is found", () => {
		const cwd = project({ "a.md": FRESH });
		expect(crucibleJudgement({ prompt: "lit crucible plan:plans/a.md", cwd, sessionId: "s", now })).toMatchObject({
			mode: "premortem",
		});
	});
});

describe("a large prompt without spaces stays fast", () => {
	// Two sizes on one machine: eight times the text takes about eight times as long, and 64 times when the time grows with
	// the square of the length. The shortest of five runs counts, since other work on the machine only ever adds time.
	const pasted = (size: number): string =>
		`lit crucible ${Buffer.alloc(size * 600, "plans/ab+cd=").toString("base64")}${"/".repeat(size * 4)}${"a".repeat(size * 200)}`;
	const growth = async (run: (prompt: string) => unknown): Promise<number> => {
		const [small, large] = [pasted(8), pasted(64)];
		const best = new Map([small, large].map((prompt) => [prompt, Number.POSITIVE_INFINITY]));
		for (let round = 0; round < 5; round += 1) {
			for (const [prompt, shortest] of best) {
				const started = performance.now();
				await run(prompt);
				best.set(prompt, Math.min(shortest, performance.now() - started));
			}
		}
		return (best.get(large) ?? Number.NaN) / (best.get(small) ?? Number.NaN);
	};
	it("takes time in step with its length, for pasted base64 after the route words", async () => {
		const cwd = project({ "a.md": FRESH });
		const judge = (prompt: string) => crucibleJudgement({ prompt, cwd, sessionId: "s", now: Date.now() });
		expect(judge(pasted(256))).toBeNull();
		expect(await growth(judge)).toBeLessThan(24);
		expect(await growth((prompt) => hook(cwd, prompt))).toBeLessThan(24);
	});
});

describe("the project is the repository the session is in", () => {
	const now = Date.now();
	it("does not judge a plan that sits above the repository", () => {
		const outer = project({ "a.md": FRESH });
		mkdirSync(join(outer, "repo", ".git"), { recursive: true });
		mkdirSync(join(outer, "repo", "sub"), { recursive: true });
		const cwd = join(outer, "repo", "sub");
		expect(crucibleJudgement({ prompt: "lit crucible", cwd, sessionId: "s", now })).toBeNull();
		expect(
			crucibleJudgement({ prompt: "lit crucible .litcodex/plans/a.md", cwd, sessionId: "s", now }),
		).toMatchObject({
			mode: "missing",
		});
	});
	it("still finds the plans of the repository itself, from a subfolder, with .git a folder or a file", () => {
		for (const marker of ["dir", "file"]) {
			const repo = project({ "a.md": FRESH });
			if (marker === "dir") mkdirSync(join(repo, ".git"));
			else writeFileSync(join(repo, ".git"), "gitdir: elsewhere\n");
			mkdirSync(join(repo, "src", "deep"), { recursive: true });
			expect(
				crucibleJudgement({ prompt: "lit crucible", cwd: join(repo, "src", "deep"), sessionId: "s", now }),
			).toMatchObject({ mode: "premortem", plan: ".litcodex/plans/a.md" });
		}
	});
});

describe("the hook judges an existing plan and starts no new one", () => {
	it("a premortem names the mode and the plan, reads the reference and is no lit-plan turn", async () => {
		const cwd = project({ "a.md": FRESH });
		const context = await hook(cwd, "lit crucible");
		expect(context).toContain("🔥 **LIT IGNITED · lit-crucible** 🔥");
		expect(context).toContain("Crucible mode: plan premortem of .litcodex/plans/a.md (ticked 0, open 3).");
		expect(context).toContain("references/premortem.md");
		expect(context).not.toContain("<lit-plan-mode>");
		expect(context).not.toMatch(/^directive lit-crucible:/mu);
		expect(Buffer.byteLength(context)).toBeLessThan(6_000);
		// No lit-plan gate is armed: the Stop check that demands a plan file reads this record.
		expect(() => readFileSync(join(cwd, ".litcodex", "lit-plan", "crucible-s1.json"))).toThrow();
	});

	it("a mid-run check asks for a fresh read-only judge and one of CONTINUE, FIX or STOP", async () => {
		const cwd = project({ "a.md": HALF });
		startRun(cwd, "crucible-s1", ".litcodex/plans/a.md");
		const context = await hook(cwd, "lit crucible");
		expect(context).toContain(
			"Crucible mode: mid-run check of .litcodex/plans/a.md (ticked 1, open 2; this session's own run).",
		);
		for (const word of ["CONTINUE", "FIX", "STOP", "fresh", "read-only"]) expect(context).toContain(word);
	});

	it("several open plans and no path ask one question", async () => {
		const cwd = project({ "a.md": FRESH, "b.md": FRESH });
		const context = await hook(cwd, "lit crucible");
		expect(context).toMatch(
			/Crucible mode: not yet chosen\. These plans have open rows: \.litcodex\/plans\/[ab]\.md, \.litcodex\/plans\/[ab]\.md\./u,
		);
		expect(context).toContain("Put one question to the user, which of them");
	});

	it("a prompt with a brief of its own, or no plan, keeps the pre-planning packet", async () => {
		const cwd = project({ "a.md": FRESH });
		const packet = await hook(cwd, "lit crucible should we split the billing module");
		expect(packet).toContain("<lit-crucible-mode>");
		expect(packet).toMatch(/^directive lit-crucible:/mu);
		expect(packet).not.toContain("Crucible mode:");
		expect(await hook(project({}), "lit crucible")).toMatch(/^directive lit-crucible:/mu);
	});

	it("leaves the saved route and the workflow stack on the running work", async () => {
		const cwd = project({ "a.md": HALF });
		startRun(cwd, "crucible-s1", ".litcodex/plans/a.md");
		await hook(cwd, "start-work a");
		const before = JSON.stringify(readStack(cwd, "crucible-s1").frames.map((frame) => [frame.skill, frame.status]));
		expect(readActiveRoute(cwd, "crucible-s1")).toBe("start-work");
		await hook(cwd, "lit crucible");
		expect(readActiveRoute(cwd, "crucible-s1")).toBe("start-work");
		expect(JSON.stringify(readStack(cwd, "crucible-s1").frames.map((frame) => [frame.skill, frame.status]))).toBe(
			before,
		);
		expect(readStack(cwd, "crucible-s1").frames.at(-1)).toMatchObject({ skill: "start-work", status: "active" });
	});

	it("a repeat in the same session names the plan again, and a later lit plan gets its full contract", async () => {
		const cwd = project({ "a.md": FRESH });
		await hook(cwd, "lit crucible");
		const again = await hook(cwd, "lit crucible");
		expect(again).toContain("Crucible mode: plan premortem of .litcodex/plans/a.md");
		expect(again).not.toContain("-continue>");
		const planned = await hook(cwd, "lit plan add a billing export");
		expect(planned).toContain("<lit-plan-mode>");
		expect(planned).not.toContain("-continue>");
	});

	it("a named plan that is not found says so: no other plan, no new plan file, no gate", async () => {
		const cwd = project({ "a.md": FRESH });
		const context = await hook(cwd, "lit crucible plans/missing.md");
		expect(context).toContain("Crucible mode: plan not found: plans/missing.md.");
		expect(context).not.toContain("a.md (ticked");
		expect(context).not.toContain("<lit-plan-mode>");
		expect(context).not.toMatch(/^directive lit-crucible:/mu);
		expect(() => readFileSync(join(cwd, ".litcodex", "lit-plan", "crucible-s1.json"))).toThrow();
	});

	it("leaves no route record, frame or pause behind, so a later lit continue and lit plan start clean", async () => {
		const cwd = project({ "a.md": FRESH });
		await hook(cwd, "lit crucible");
		await hook(cwd, "lit crucible plans/missing.md");
		expect(readActiveRoute(cwd, "crucible-s1")).toBeNull();
		expect(readStack(cwd, "crucible-s1").frames).toHaveLength(0);
		expect(existsSync(join(cwd, ".litcodex", "lit-plan"))).toBe(false);
		const resumed = await hook(cwd, "lit continue");
		expect(resumed).not.toContain("Crucible mode:");
		expect(await hook(cwd, "lit plan add a billing export")).toContain("<lit-plan-mode>");
	});

	it("a judging turn is not held by an older lit-plan gate; the gate is back for the next plan turn", async () => {
		const verdict = "## Verdict\nNothing serious found. The plan holds.";
		for (const [files, prompt] of [
			[{ "p.md": FRESH }, "lit crucible plans/p.md"],
			[{ "a.md": FRESH, "b.md": FRESH }, "lit crucible"],
			[{ "p.md": FRESH }, "lit crucible plans/zz.md"],
			[{ "p.md": HALF }, "lit crucible"],
		] as const) {
			const cwd = project({ ...files });
			await hook(cwd, "lit plan a search page");
			expect(await stopReply(cwd, verdict), "gate armed before").toContain('"decision":"block"');
			await hook(cwd, prompt);
			expect(await stopReply(cwd, verdict), prompt).not.toContain('"decision":"block"');
			// The answer to "which plan?" or an `apply` after the verdict still belongs to the judging; `lit` hands the gate back.
			await hook(cwd, "plans/a.md");
			expect(await stopReply(cwd, verdict), `${prompt} then a plain answer`).not.toContain('"decision":"block"');
			await hook(cwd, "lit continue");
			expect(await stopReply(cwd, verdict), `${prompt} then lit continue`).toContain('"decision":"block"');
		}
	});

	it("keeps the plan question open: the saved consent is untouched", async () => {
		const cwd = project({ "a.md": FRESH });
		askToStart(cwd, "crucible-s1", ".litcodex/plans/a.md");
		const before = readFileSync(join(cwd, ".litcodex", "goal", "consent.json"), "utf8");
		await hook(cwd, "lit crucible");
		expect(readFileSync(join(cwd, ".litcodex", "goal", "consent.json"), "utf8")).toBe(before);
	});
});

describe("the skill and its reference say the same three modes and three answers", () => {
	const skill = readFileSync(fileURLToPath(new URL("../../../skills/lit-crucible/SKILL.md", import.meta.url)), "utf8");
	const reference = readFileSync(
		fileURLToPath(new URL("../../../skills/lit-crucible/references/premortem.md", import.meta.url)),
		"utf8",
	);
	it("the skill body names the modes and points at the reference", () => {
		for (const text of [
			"Pre-planning packet",
			"Plan premortem",
			"Mid-run check",
			"references/premortem.md",
			"Crucible mode:",
		])
			expect(skill).toContain(text);
	});
	it("the reference holds both outputs, the helper and the limits", () => {
		for (const text of [
			"25 lines",
			"Nothing serious found.",
			"CONTINUE",
			"FIX",
			"STOP",
			"BLOCKED: <the decision>",
			"Stop if you see",
			"points at no plan row",
			"never closes the run",
			"never ticks a row",
			"fresh, read-only helper",
			"the run may close by itself",
			"in its final report",
			"rather than ending the turn to ask",
			"`yes` starts the plan as it is now",
			"apply 1 and 2",
			"only when this session's run is active",
			"report it and start nothing",
			"as an indented line (a line at column zero is not read by the plan parser)",
			"an indented `BLOCKED: <the decision>` line",
			"Until the verdict is given nothing is built",
			"the work follows in that same turn",
		])
			expect(reference.replace(/`/gu, "").replace(/\s+/gu, " ")).toContain(text.replace(/`/gu, ""));
	});
	it("lit-plan and start-work carry their one line each", () => {
		const plan = readFileSync(fileURLToPath(new URL("../../../skills/lit-plan/SKILL.md", import.meta.url)), "utf8");
		const work = readFileSync(fileURLToPath(new URL("../../../skills/start-work/SKILL.md", import.meta.url)), "utf8");
		expect(plan.replace(/\s+/gu, " ")).toMatch(
			/eight or more rows, or one with a push, publish, migration or delete row[^.]*`lit crucible/u,
		);
		expect(work).toContain("lit crucible");
		expect(work).toContain("hard to undo");
		expect(work).toContain("relied on");
		expect(work).toContain("once for each row");
	});
});
