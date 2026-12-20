// The user starting a plan also means answering lit-plan's question with `yes` or `go`, and `go` after a brief. When the
// project's earlier run has every row ticked (the host stopped before its closing Stop), that run is recorded as
// finished by the start-work component's one rule, from the same session and from a new one, whichever of the two
// hooks runs first. The hooks are the real ones: this component's UserPromptSubmit hook and the start-work one.

import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { proposeGoal } from "./goal-pipeline.js";
import { runUserPromptSubmitHookCli } from "./hook-cli.js";
import { ADHD_DIR } from "./rewind.js";

const START_WORK = (name: string): string =>
	pathToFileURL(fileURLToPath(new URL(`../../start-work-continuation/dist/${name}`, import.meta.url))).href;

interface StartWorkStore {
	initializeWork(cwd: string, request: Record<string, unknown>, options?: Record<string, unknown>): unknown;
	readLifecycleState(cwd: string): {
		revision: number;
		active_work_id: string | null;
		works: Record<string, { status: string }>;
	} | null;
}
interface StartWorkHook {
	runUserPromptSubmitHook(input: unknown, options?: Record<string, unknown>): string;
}

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const NOW = Date.parse("2026-12-08T10:00:00Z");
const OPEN_OLD = "## Todos\n- [x] 1. Done\n\n## Final verification wave\n- [ ] F1. Verify\n";
const DONE_OLD = "## Todos\n- [x] 1. Done\n\n## Final verification wave\n- [x] F1. Verified\n";
const NEXT =
	"# Retry fix\n\n## Todos\n- [ ] 1. Add the failing test\n- [x] 2. Read the loop\n\n## Final verification wave\n- [ ] F1. Verify\n\n## Done when\n- check: `npm test`\n";
const RECORDED = "recorded old as finished";

async function setup(
	owner: string,
): Promise<{ root: string; env: NodeJS.ProcessEnv; store: StartWorkStore; hook: StartWorkHook }> {
	const store = (await import(START_WORK("lifecycle-store.js"))) as StartWorkStore;
	const hook = (await import(START_WORK("codex-hook.js"))) as StartWorkHook;
	const root = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-finished-")));
	roots.push(root);
	mkdirSync(join(root, ".litcodex", "plans"), { recursive: true });
	mkdirSync(join(root, ".home"), { recursive: true });
	writeFileSync(join(root, ".home", "config.toml"), "");
	writeFileSync(join(root, ".litcodex", "plans", "old.md"), OPEN_OLD);
	writeFileSync(join(root, ".litcodex", "plans", "retry.md"), NEXT);
	const env = { HOME: root, CODEX_HOME: join(root, ".home") };
	store.initializeWork(
		root,
		{
			initId: "init-1",
			expectedRevision: 0,
			workId: "w1",
			plan: ".litcodex/plans/old.md",
			planName: "old",
			sessionId: owner,
			worktreePath: null,
			authority: {
				authorityId: "a1",
				allowedRoots: [root],
				allowedActions: ["edit", "read"],
				forbiddenActions: ["publish"],
			},
		},
		{ env },
	);
	writeFileSync(join(root, ".litcodex", "plans", "old.md"), DONE_OLD);
	return { root, env, store, hook };
}

async function litLoop(
	root: string,
	env: NodeJS.ProcessEnv,
	prompt: string,
	session: string,
): Promise<{ stdout: string }> {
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
			turn_id: `t-${session}-${prompt.length}`,
			cwd: root,
			prompt,
		}),
	);
	await runUserPromptSubmitHookCli(stdin, stdout, new PassThrough(), root, { env, now: NOW + 60_000 });
	return { stdout: out };
}

const startWork = (
	hook: StartWorkHook,
	root: string,
	env: NodeJS.ProcessEnv,
	prompt: string,
	session: string,
): string =>
	hook.runUserPromptSubmitHook(
		{
			hook_event_name: "UserPromptSubmit",
			session_id: session,
			turn_id: `t-${session}-${prompt.length}`,
			transcript_path: null,
			cwd: root,
			prompt,
		},
		{ env },
	);

const statusOf = (store: StartWorkStore, root: string): string | undefined =>
	store.readLifecycleState(root)?.works["w1"]?.status;

describe("yes or go to the plan question records a finished run first", () => {
	for (const [name, owner, asker] of [
		["the same session", "s1", "s1"],
		["a new session", "s0", "s1"],
	] as const) {
		for (const word of ["yes", "go"]) {
			for (const order of ["lit-loop first", "start-work first"]) {
				it(`${name}, \`${word}\`, ${order}: closed once, with the one sentence`, async () => {
					const { root, env, store, hook } = await setup(owner);
					proposeGoal({ cwd: root, planArg: ".litcodex/plans/retry.md", sessionId: asker, now: NOW });

					const fireLit = (): Promise<{ stdout: string }> => litLoop(root, env, word, asker);
					const fireSw = (): string => startWork(hook, root, env, word, asker);
					let lit: { stdout: string };
					if (order === "lit-loop first") {
						lit = await fireLit();
						fireSw();
					} else {
						fireSw();
						lit = await fireLit();
					}

					expect(lit.stdout).toContain(RECORDED);
					expect(lit.stdout).toContain("Done when check was not run at that moment");
					expect(statusOf(store, root)).toBe("completed");
					expect(
						readFileSync(join(root, ".litcodex", "lit-loop", "ledger.jsonl"), "utf8").match(
							/start_work_completed/gu,
						),
					).toHaveLength(1);
				});
			}
		}
	}

	it("a typed start closes it once whichever hook runs first", async () => {
		for (const order of ["lit-loop first", "start-work first"]) {
			const { root, env, store, hook } = await setup("s0");
			let message = "";
			const typedSw = (): void => {
				const out = startWork(hook, root, env, "start-work retry", "s1");
				message = out === "" ? "" : ((JSON.parse(out) as { systemMessage?: string }).systemMessage ?? "");
			};
			if (order === "lit-loop first") {
				await litLoop(root, env, "start-work retry", "s1");
				typedSw();
			} else {
				typedSw();
				await litLoop(root, env, "start-work retry", "s1");
			}
			expect(message, order).toContain(RECORDED);
			expect(statusOf(store, root), order).toBe("completed");
		}
	});

	it("an open row keeps the run, and the answer starts nothing over it", async () => {
		const { root, env, store } = await setup("s0");
		writeFileSync(join(root, ".litcodex", "plans", "old.md"), OPEN_OLD);
		proposeGoal({ cwd: root, planArg: ".litcodex/plans/retry.md", sessionId: "s1", now: NOW });
		const lit = await litLoop(root, env, "yes", "s1");
		expect(lit.stdout).not.toContain(RECORDED);
		expect(statusOf(store, root)).toBe("active");
	});
});

describe("go after a brief that starts another plan records a finished run first", () => {
	it("a note naming the next plan: the run is closed by the same rule, with the same sentence", async () => {
		const { root, env, store } = await setup("s0");
		// The brief left a go note that names `retry`: the plan waits and nothing outranks it.
		mkdirSync(join(root, ADHD_DIR), { recursive: true });
		writeFileSync(
			join(root, ADHD_DIR, "next-s1.json"),
			`${JSON.stringify({ version: 1, sessionId: "s1", at: NOW, kind: "start-plan", plan: "retry.md", work: null, text: "x" })}\n`,
		);
		const lit = await litLoop(root, env, "go", "s1");
		expect(lit.stdout).toContain("LIT IGNITED · start-work");
		expect(lit.stdout).toContain(RECORDED);
		expect(statusOf(store, root)).toBe("completed");
	});
});
