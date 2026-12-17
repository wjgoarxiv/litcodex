// The user's answer to lit-plan's approval question starts the plan's run exactly as a typed `start-work <slug>` does,
// so it is a user-started run: the start-work consent is recorded and the run resolves to zero-touch. A model-started
// run, and any answer that starts nothing, record no consent and stay `ask`.

import { spawnSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { proposeGoal } from "./goal-pipeline.js";
import { runUserPromptSubmitHookCli } from "./hook-cli.js";

const START_WORK_CLI = fileURLToPath(new URL("../../start-work-continuation/dist/cli.js", import.meta.url));
const PLAN_PATH = ".litcodex/plans/retry.md";
const PLAN = [
	"# Retry fix",
	"",
	"## Todos",
	"- [ ] 1. Add the failing test",
	"",
	"## Final verification wave",
	"- [ ] F1. Verify",
	"",
	"## Done when",
	"- check: `npm test`",
	"",
].join("\n");

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

interface Setup {
	readonly cwd: string;
	readonly home: string;
	readonly codexHome: string;
	readonly env: NodeJS.ProcessEnv;
}

/** A throwaway project with an open plan and its approval question asked, beside its own HOME and CODEX_HOME. */
function asked(): Setup {
	const base = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-plan-yes-")));
	roots.push(base);
	const home = join(base, "home");
	const codexHome = join(home, ".codex");
	const cwd = join(base, "project");
	mkdirSync(codexHome, { recursive: true });
	mkdirSync(join(cwd, ".litcodex", "plans"), { recursive: true });
	writeFileSync(join(codexHome, "config.toml"), "");
	writeFileSync(join(cwd, PLAN_PATH), PLAN);
	proposeGoal({ cwd, planArg: PLAN_PATH, sessionId: "s1", run: () => ({ status: 1 }), now: Date.now() });
	return { cwd, home, codexHome, env: { PATH: process.env["PATH"] ?? "", HOME: home, CODEX_HOME: codexHome } };
}

async function say(setup: Setup, prompt: string, sessionId = "s1"): Promise<void> {
	const stdin = new PassThrough();
	stdin.end(
		JSON.stringify({
			hook_event_name: "UserPromptSubmit",
			session_id: sessionId,
			turn_id: "t2",
			cwd: setup.cwd,
			prompt,
		}),
	);
	await runUserPromptSubmitHookCli(stdin, new PassThrough(), new PassThrough(), setup.cwd, { env: setup.env });
}

const consents = (setup: Setup): Record<string, { plans: Record<string, string> }> => {
	const path = join(setup.cwd, ".litcodex", "start-work", "autopilot.json");
	return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as { consents: never }).consents : {};
};

const seals = (setup: Setup): string[] => {
	const dir = join(setup.codexHome, "litcodex", "start-work-seals");
	return existsSync(dir) ? readdirSync(dir) : [];
};

/** What the model's `init` reports for this plan once the user's answer has been handled. */
function init(setup: Setup, sessionId = "s1"): { autonomy?: string; ok?: boolean } {
	const payload = {
		cwd: setup.cwd,
		init_id: "init-1",
		expected_revision: 0,
		work_id: "w1",
		plan: PLAN_PATH,
		plan_name: "retry",
		session_id: sessionId,
		worktree_path: setup.cwd,
		authority: {
			authority_id: "a1",
			allowed_roots: [setup.cwd],
			allowed_actions: ["start-work"],
			forbidden_actions: ["publish"],
		},
	};
	const out = spawnSync(process.execPath, [START_WORK_CLI, "init"], {
		cwd: setup.cwd,
		env: setup.env,
		input: JSON.stringify(payload),
		encoding: "utf8",
	});
	return JSON.parse(out.stdout || "{}") as { autonomy?: string; ok?: boolean };
}

describe("a plan question's answer is a user-started run", () => {
	for (const answer of ["yes", "yes goal", "go"]) {
		it(`\`${answer}\` records the start-work consent for the plan, and init resolves to zero-touch`, async () => {
			const setup = asked();
			await say(setup, answer);
			expect(Object.keys(consents(setup)["codex:s1"]?.plans ?? {})).toEqual([PLAN_PATH]);
			expect(seals(setup)).toHaveLength(1);
			expect(init(setup).autonomy).toBe("zero-touch");
		});
	}

	it("a stored `ask` setting still wins over the answer", async () => {
		const setup = asked();
		mkdirSync(join(setup.codexHome, "litcodex"), { recursive: true });
		writeFileSync(join(setup.codexHome, "litcodex", "autonomy.json"), `${JSON.stringify({ autonomy: "ask" })}\n`);
		await say(setup, "yes");
		expect(init(setup).autonomy).toBe("ask");
	});

	it("an answer that starts nothing, or that is not an exact answer, records no consent and the run stays ask", async () => {
		for (const prompt of ["no", "edit", "yes please", "lit fix the bug"]) {
			const setup = asked();
			await say(setup, prompt);
			expect(consents(setup), prompt).toEqual({});
			expect(init(setup).autonomy, prompt).toBe("ask");
		}
	});

	it("an answer from another session, or with no question open, records nothing", async () => {
		const noQuestion = asked();
		rmSync(join(noQuestion.cwd, ".litcodex", "goal"), { recursive: true, force: true });
		await say(noQuestion, "yes");
		expect(consents(noQuestion)).toEqual({});
		const other = asked();
		await say(other, "go", "other-session");
		expect(consents(other)).toEqual({});
	});
});
