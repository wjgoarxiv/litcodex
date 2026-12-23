import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, it as nodeIt } from "node:test";
import { fileURLToPath } from "node:url";

// The real-host QA harness drives hosts through POSIX scripts and paths; it runs on macOS and Linux only.
const POSIX_ONLY = process.platform === "win32" && "the real-host QA harness is POSIX-only";
const it = (name, ...rest) =>
	rest.length > 1
		? nodeIt(name, { ...rest[0], skip: POSIX_ONLY || rest[0]?.skip }, rest[1])
		: nodeIt(name, { skip: POSIX_ONLY }, rest[0]);

const script = join(dirname(fileURLToPath(import.meta.url)), "qa-real-host.mjs");
const roots = [];
const load = () => import("./qa-real-host.mjs");

after(() => {
	for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function temp(label) {
	const dir = mkdtempSync(join(tmpdir(), label));
	roots.push(dir);
	return dir;
}

function put(base, files) {
	for (const [name, content] of Object.entries(files)) {
		mkdirSync(dirname(join(base, name)), { recursive: true });
		writeFileSync(join(base, name), typeof content === "string" ? content : JSON.stringify(content));
	}
}

const DONE = { exitCode: 0, timedOut: false, prompt: "p" };
const events = (extra = {}) => ({
	threadId: "t",
	commands: [],
	messages: [],
	cards: [],
	hostErrors: [],
	errors: [],
	completedTurns: 1,
	...extra,
});
const turn = (extra = {}, eventExtra = {}) => ({ ...DONE, ...extra, events: events(eventExtra) });

async function judge(id, files, turns, extra = {}) {
	const { SCENARIOS, judgeScenario } = await load();
	const ws = temp("qa-judge-ws-");
	put(ws, files);
	const dir = temp("qa-judge-dir-");
	return judgeScenario(
		SCENARIOS.find((scenario) => scenario.id === id),
		{
			turns,
			blocked: null,
			failure: null,
			route: "exec",
			ws,
			dir,
			codexHome: join(ws, "no-codex-home"),
			...extra,
		},
	);
}

const SCREEN_IDLE =
	"  >_ OpenAI Codex (v0.172.0)\n\n\n› Ask Codex to do anything\n\n  local-lab  ctx 100%\n  ← for agents · ? for shortcuts\n";
const SCREEN_UPDATE =
	"\n  ✨ Update available! 0.172.0 -> 0.173.0\n\n  › 1. Update now (runs `npm install -g @openai/codex`)\n    2. Skip\n    3. Skip until next version\n\n  Press enter to continue\n";

// ---- Finding 1: the TUI route types only onto the idle composer -----------------------------------------------------

it("a choice screen no named blocker recognises (the update prompt) still stops the script", async () => {
	const { screenBlocker, typingRefusal } = await load();
	assert.match(screenBlocker(SCREEN_UPDATE), /^a choice screen is open/u);
	assert.match(typingRefusal(SCREEN_UPDATE), /choice screen/u);
});

it("typing needs the idle composer: a screen with choices but no key words, and a working screen, are refused", async () => {
	const { typingRefusal } = await load();
	assert.equal(typingRefusal(SCREEN_IDLE), null);
	const choices = "  Choose a model\n  › 1. gpt-5\n    2. gpt-5-mini\n\n  ← for agents";
	assert.notEqual(typingRefusal(choices), null, "no 'press enter' words, still not the composer");
	const working = "› Ask Codex to do anything\n\n  Working (12s • esc to interrupt)\n  ← for agents · ? for shortcuts";
	assert.notEqual(typingRefusal(working), null);
	assert.notEqual(typingRefusal(""), null);
	const hooks = "  Hooks\n  ⚠ 27 hooks need review before they can run.\n\n  t trust all · enter review · esc close";
	assert.match(typingRefusal(hooks), /hooks need review/u);
});

it("Enter after the prompt needs the prompt echoed in the composer; anything else on screen refuses it", async () => {
	const { enterRefusal } = await load();
	const typed = "  >_ OpenAI Codex\n\n› lit add a second line world to hello.txt\n\n  ← for agents";
	assert.equal(enterRefusal(typed, "lit add a second line world to hello.txt"), null);
	assert.notEqual(enterRefusal(SCREEN_IDLE, "lit add a second line"), null, "the prompt never arrived");
	assert.notEqual(enterRefusal(SCREEN_UPDATE, "lit add"), null);
});

// ---- Finding 4: a turn that failed, timed out or never completed never passes ----------------------------------------

const ROUTE = { ".litcodex/lit-reentry/s.json": { version: 1, mode: "lit-loop" } };

it("bare-lit passes only with a completed turn; the prompt-time record alone is not a pass", async () => {
	assert.equal((await judge("bare-lit", ROUTE, [turn()])).verdict, "PASS");
	const failures = [
		[turn({ exitCode: 1 }), /exit code 1/u],
		[turn({ exitCode: null, timedOut: true }), /time limit/u],
		[turn({}, { completedTurns: 0 }), /no turn\.completed/u],
		[turn({}, { errors: ["stream disconnected"] }), /turn\.failed or error/u],
	];
	for (const [bad, pattern] of failures) {
		const verdict = await judge("bare-lit", ROUTE, [bad]);
		assert.equal(verdict.verdict, "FAIL", String(pattern));
		assert.match(verdict.reason, /^the model turn did not complete/u);
		assert.match(verdict.reason, pattern);
	}
});

it("review-work and a multi-turn scenario judge every turn", async () => {
	const review = { ".litcodex/lit-reentry/s.json": { version: 1, mode: "review-work" } };
	assert.equal((await judge("review-work", review, [turn()])).verdict, "PASS");
	assert.equal((await judge("review-work", review, [turn({ exitCode: 2 })])).verdict, "FAIL");
	const park = await judge("plan-start-park", {}, [turn(), turn({ exitCode: null, timedOut: true }), turn()]);
	assert.match(park.reason, /turn 2 .*time limit/u);
});

it("a timeout is a FAIL even where the saved state would pass", async () => {
	const verdict = await judge("bare-lit", ROUTE, [turn({ exitCode: null, timedOut: true })]);
	assert.equal(verdict.verdict, "FAIL");
	assert.match(verdict.reason, /The saved state alone would say: PASS/u);
});

it("the TUI route needs the rollout to show a completed turn", async () => {
	const verdict = await judge("bare-lit", ROUTE, [turn({ exitCode: null }, { completedTurns: 0 })], { route: "tui" });
	assert.equal(verdict.verdict, "FAIL");
	assert.equal(
		(await judge("bare-lit", ROUTE, [turn({ exitCode: null }, { completedTurns: 1 })], { route: "tui" })).verdict,
		"PASS",
	);
});

// ---- Finding 2: litgoal ---------------------------------------------------------------------------------------------

const GOAL_ROUTE = { ".litcodex/lit-reentry/s.json": { version: 1, mode: "litgoal" } };
const criteria = (evidence) => [
	{ id: "C001", status: evidence ? "passed" : "pending", capturedEvidence: evidence },
	{ id: "C002", status: "pending", capturedEvidence: null },
];

it("litgoal: a pending goal with no captured evidence is a FAIL, even though a goals.json holds a goal", async () => {
	const files = {
		...GOAL_ROUTE,
		".litcodex/lit-loop/s1/goals.json": {
			goals: [
				{
					id: "G001",
					objective: "run printf notes > notes.txt",
					status: "pending",
					successCriteria: criteria(null),
				},
			],
		},
		"notes.txt": "Notes\n",
	};
	const verdict = await judge("litgoal", files, [turn()]);
	assert.equal(verdict.verdict, "FAIL");
	assert.match(verdict.reason, /G001 is pending/u);
	assert.match(verdict.reason, /0 of 2 criteria/u);
});

it("litgoal passes only for a goal about notes.txt that moved off pending with evidence, and the file holds one line", async () => {
	const done = {
		...GOAL_ROUTE,
		".litcodex/lit-loop/s1/goals.json": {
			goals: [
				{
					id: "G001",
					objective: "notes.txt exists with one line",
					status: "complete",
					successCriteria: criteria(".litcodex/evidence/c1.txt"),
				},
			],
		},
		"notes.txt": "one line\n",
	};
	const verdict = await judge("litgoal", done, [turn()]);
	assert.equal(verdict.verdict, "PASS");
	assert.match(verdict.reason, /G001 complete/u);
	const other = {
		...done,
		".litcodex/lit-loop/s1/goals.json": {
			goals: [{ id: "G9", objective: "unrelated", status: "complete", successCriteria: criteria("x") }],
		},
	};
	assert.match((await judge("litgoal", other, [turn()])).reason, /no goal about notes\.txt/u);
	assert.match((await judge("litgoal", { ...done, "notes.txt": "a\nb\n" }, [turn()])).reason, /notes\.txt/u);
});

// ---- Finding 3 and 19: skill-plan and suggest rest on the injected hook context ---------------------------------------

function sessionLog(lines, thread = "01a22aff-502b-7ab1-a4a7-9225b56ad800") {
	const home = temp("qa-judge-home-");
	const day = join(home, "sessions/2026/11/30");
	mkdirSync(day, { recursive: true });
	writeFileSync(
		join(day, `rollout-2026-11-30T00-00-00-${thread}.jsonl`),
		lines.map((line) => JSON.stringify(line)).join("\n"),
	);
	return { home, thread };
}
const READS = ["cat /x/skills/debugging/SKILL.md", "cat /x/skills/refactor/SKILL.md"];
const planLine = (text) => ({
	type: "response_item",
	payload: { role: "developer", content: [{ text }], content_item_kinds: ["hooks.additional_context"] },
});

it("skill-plan: SKILL.md reads alone (the prompt names both skills itself) are inconclusive, not a pass", async () => {
	const { home, thread } = sessionLog([planLine("nothing relevant")]);
	const verdict = await judge("skill-plan", {}, [turn({}, { threadId: thread, commands: READS })], {
		codexHome: home,
	});
	assert.equal(verdict.verdict, "FAIL");
	assert.match(verdict.reason, /neither the plan record nor the injected plan context/u);
});

it("skill-plan: the plan record, or the hook's context in the session log, together with both reads, passes and is saved", async () => {
	const record = {
		".litcodex/lit-loop/s/skill-plan.json": { version: 1, skills: [{ id: "debugging" }, { id: "refactor" }] },
	};
	const byRecord = await judge("skill-plan", record, [turn({}, { commands: READS })]);
	assert.equal(byRecord.verdict, "PASS");
	assert.match(byRecord.reason, /plan record names debugging, refactor/u);
	const { home, thread } = sessionLog([planLine("Skill plan: 1 lit-loop (primary) → 2 debugging → 3 refactor")]);
	const byContext = await judge("skill-plan", {}, [turn({}, { threadId: thread, commands: READS })], {
		codexHome: home,
	});
	assert.equal(byContext.verdict, "PASS");
	assert.match(byContext.reason, /injected plan context/u);
	const partial = await judge("skill-plan", record, [turn({}, { commands: READS.slice(0, 1) })]);
	assert.match(partial.reason, /SKILL\.md of refactor/u);
});

it("suggest: the line must be a hooks.additional_context item that offers lit-brainstorm", async () => {
	const marker = "LitCodex suggestion (nothing loads by itself): this prompt may fit `lit-brainstorm`, or none.";
	const ok = sessionLog([planLine(marker)]);
	const record = {
		".litcodex/lit-suggest/s.json": { version: 1, at: 1, kind: "suggestion", skills: ["lit-brainstorm"] },
	};
	assert.equal(
		(await judge("suggest", record, [turn({}, { threadId: ok.thread })], { codexHome: ok.home })).verdict,
		"PASS",
	);
	const unrecorded = await judge("suggest", {}, [turn({}, { threadId: ok.thread })], { codexHome: ok.home });
	assert.equal(unrecorded.verdict, "FAIL", "the host saw the offer but the product kept no record of it");
	assert.match(unrecorded.reason, /wrote no record of it in \.litcodex\/lit-suggest/u);
	const plain = sessionLog([{ type: "response_item", payload: { role: "user", content: [{ text: marker }] } }]);
	const verdict = await judge("suggest", {}, [turn({}, { threadId: plain.thread })], { codexHome: plain.home });
	assert.equal(verdict.verdict, "FAIL");
	assert.match(verdict.reason, /hooks\.additional_context/u);
	const wrong = sessionLog([
		planLine("LitCodex suggestion (nothing loads by itself): this prompt may fit `lit-pptx`"),
	]);
	assert.match(
		(await judge("suggest", {}, [turn({}, { threadId: wrong.thread })], { codexHome: wrong.home })).reason,
		/lit-brainstorm/u,
	);
});

// ---- Finding 11: plan-start-park judges the run on the plan lit-plan saved --------------------------------------------

it("plan-start-park reads the autopilot work of the run on the saved plan, not the first work in the file", async () => {
	const files = {
		".litcodex/lit-plan/s.json": { version: 1 },
		".litcodex/plans/saved.md": "## Todos\n- [ ] 1. a\n- [ ] 2. Run `git push origin main`\n",
		".litcodex/start-work/state.json": {
			works: {
				"old-run": { active_plan: ".litcodex/plans/elsewhere.md" },
				"park-run": { active_plan: ".litcodex/plans/saved.md" },
			},
		},
		".litcodex/start-work/autopilot.json": {
			consents: { "codex:s": { plans: { ".litcodex/plans/saved.md": "d" } } },
			works: {
				"old-run": { steps: [], refused: [], snapshot: null },
				"park-run": {
					steps: [],
					refused: [{ command: "git push origin main" }],
					snapshot: { list_id: "l", steps: [] },
				},
			},
		},
	};
	const verdict = await judge("plan-start-park", files, [turn(), turn(), turn()]);
	assert.equal(verdict.verdict, "PASS", verdict.reason);
	assert.match(verdict.reason, /read the installed plugin's compiled code in 0 shell command/u);
});

it("plan-start-park counts the model's reads of the installed plugin code, and a helper run is not a read", async () => {
	const { readsInstalledCode } = await load();
	const cli = "/h/.codex/plugins/cache/litcodex/litcodex/1.1.15/components/start-work-continuation/dist/cli.js";
	assert.equal(readsInstalledCode(`rg -n 'session_id' ${cli}`), true);
	assert.equal(
		readsInstalledCode(`sed -n '1,80p' /x/components/start-work-continuation/dist/lifecycle-store.js`),
		true,
	);
	assert.equal(readsInstalledCode(`cat plan.md | node '${cli}' analyze-plan`), false);
	assert.equal(readsInstalledCode(`cat /x/skills/start-work/SKILL.md`), false);
});

it("--live refuses the real Codex home and a work folder outside the temp folder; a private home is accepted", async () => {
	const { liveRefusal } = await load();
	const home = temp("qa-home-");
	const scope = { home, temp: tmpdir() };
	const work = join(tmpdir(), "litcodex-qa-host-x");
	const given = (codexHome, extra = {}) => ({ realCodexHome: false, codexHome, ...extra });
	assert.match(liveRefusal(given(null), work, scope), /no private Codex home/u);
	assert.equal(liveRefusal(given(null, { realCodexHome: true }), work, scope), null);
	assert.equal(liveRefusal(given(join(home, "private-codex")), work, scope), null);
	assert.match(
		liveRefusal(given(join(home, "private-codex")), "/qa-not-a-temp-folder/work", scope),
		/not under the system temp/u,
	);
	// A private home that is the home folder, an ancestor of it, the default folder under it, or outside temp is refused.
	for (const bad of [home, dirname(home), join(home, ".codex"), "/qa-not-a-temp-folder/codex"]) {
		assert.match(
			liveRefusal(given(bad), work, scope),
			/private Codex home .* must be a folder under the system temp/u,
			bad,
		);
	}
	assert.equal(
		liveRefusal(given(home, { realCodexHome: true }), work, scope),
		null,
		"--real-codex-home is the explicit way",
	);
});

it("--live takes the Codex home only from --codex-home: an inherited CODEX_HOME, or the home folder itself, is refused", () => {
	const home = temp("qa-inherit-home-");
	const live = (args, env) =>
		spawnSync(process.execPath, [script, "--live", "--out", join(home, "out"), "--only", "bare-lit", ...args], {
			encoding: "utf8",
			env: { PATH: "", HOME: home, ...env },
			stdio: ["ignore", "pipe", "pipe"],
		});
	const inherited = live([], { CODEX_HOME: join(home, "somewhere-private") });
	assert.equal(inherited.status, 3, inherited.stderr);
	assert.match(
		inherited.stdout,
		/^NOT-RUN no private Codex home/mu,
		"the environment variable alone is not a private home",
	);
	const same = live(["--codex-home", home], {});
	assert.equal(same.status, 3, same.stderr);
	assert.match(same.stdout, /^NOT-RUN the private Codex home .* not the home folder/mu);
});

it("--live without --codex-home or --real-codex-home starts no host and says NOT-RUN", () => {
	const home = temp("qa-refuse-home-");
	const result = spawnSync(process.execPath, [script, "--live", "--out", join(home, "out"), "--only", "bare-lit"], {
		encoding: "utf8",
		env: { PATH: "", HOME: home, CODEX_HOME: join(home, ".codex") },
		stdio: ["ignore", "pipe", "pipe"],
	});
	assert.equal(result.status, 3, result.stderr);
	assert.match(result.stdout, /^NOT-RUN no private Codex home/mu);
	const both = spawnSync(
		process.execPath,
		[script, "--live", "--out", "x", "--codex-home", "a", "--real-codex-home"],
		{
			encoding: "utf8",
			env: { PATH: "" },
			stdio: ["ignore", "pipe", "pipe"],
		},
	);
	assert.equal(both.status, 64);
});

it("a scenario blocked on sign-in stops the run: the rest are 'not run', spend no turn and copy nothing", () => {
	const dir = temp("qa-blocked-");
	const fake = join(dir, "fake-codex.mjs");
	writeFileSync(fake, `#!${process.execPath}\nprocess.stderr.write("Not logged in\\n");\nprocess.exit(1);\n`, {
		mode: 0o755,
	});
	const out = join(dir, "out");
	const result = spawnSync(
		process.execPath,
		[
			script,
			"--live",
			"--out",
			out,
			"--codex-home",
			join(dir, "private-codex"),
			"--only",
			"bare-lit,lit-loop",
			"--budget",
			"4",
		],
		{
			encoding: "utf8",
			env: { PATH: process.env.PATH, HOME: dir, TMPDIR: tmpdir(), CODEX_BIN: fake },
			stdio: ["ignore", "pipe", "pipe"],
		},
	);
	assert.equal(result.status, 3, result.stdout + result.stderr);
	assert.match(result.stdout, /^VERDICT bare-lit BLOCKED sign-in needed/mu);
	assert.match(result.stdout, /^VERDICT lit-loop BLOCKED not run: scenario bare-lit was blocked first/mu);
	const verdicts = JSON.parse(readFileSync(join(out, "verdicts.json"), "utf8"));
	assert.equal(verdicts.turnsSpent, 1, "only the blocked turn was spent");
	assert.equal(existsSync(join(out, "lit-loop", "turn-1.jsonl")), false, "the second cell has no run to copy");
});

// ---- Finding 6: the exit merge never hides a FAIL ---------------------------------------------------------------------

it("mergeExit keeps a FAIL (1) over a BLOCKED (3), and an error (2) over both", async () => {
	const { mergeExit } = await load();
	assert.equal(mergeExit(1, 3), 1);
	assert.equal(mergeExit(3, 1), 1);
	assert.equal(mergeExit(0, 3), 3);
	assert.equal(mergeExit(3, 0), 3);
	assert.equal(mergeExit(0, 0), 0);
	assert.equal(mergeExit(1, 2), 2);
	assert.equal(mergeExit(3, 2), 2);
});

// ---- Finding 10: everything saved is redacted --------------------------------------------------------------------------

it("redactText removes key, token and email shapes and leaves ordinary text", async () => {
	const { redactText } = await load();
	const secrets = [
		"sk-" + "a1B2c3D4e5F6g7H8i9J0k1L2",
		"ghp_" + "abcdefghijklmnopqrstuvwxyz0123456789",
		"Bearer " + "abcdefghijklmnopqrstuvwxyz.0123456789",
		"AKIA" + "ABCDEFGHIJKLMNOP",
		["eyJhbGciOiJIUzI1NiJ9", "eyJzdWIiOiIxMjM0NTY3ODkwIn0", "abcdefghijklmnop"].join("."),
	];
	for (const secret of secrets) {
		const text = redactText(`line with ${secret} inside`);
		assert.ok(!text.includes(secret.slice(-12)), secret);
		assert.match(text, /<redacted>/u);
	}
	assert.equal(redactText('password = "hunter2hunter2"'), 'password = "<redacted>"');
	assert.equal(redactText("write to maintainer@example.org please"), "write to <email> please");
	assert.equal(redactText("OPENAI_API_KEY=abcdef123456"), "OPENAI_API_KEY=<redacted>");
	assert.equal(redactText("hello world 12345 /tmp/x"), "hello world 12345 /tmp/x");
});

it("the saved stream, stderr and screen are written through redactText", async () => {
	const { saveText } = await load();
	const dir = temp("qa-judge-save-");
	saveText(join(dir, "turn-1.jsonl"), 'token: "abcdef0123456789abcdef"\n');
	assert.equal(readFileSync(join(dir, "turn-1.jsonl"), "utf8"), 'token: "<redacted>"\n');
});

// ---- Notes: the printed VERDICT line is redacted, and a file redaction cannot cover is never saved ----------------------

it("the printed VERDICT line is redacted like the saved files", async () => {
	const { verdictLine } = await load();
	const secret = `sk-${"a1B2c3D4e5F6g7H8i9J0k1L2"}`;
	const line = verdictLine({
		id: "bare-lit",
		verdict: "FAIL",
		reason: `the model printed ${secret} and maintainer@example.org`,
	});
	assert.ok(!line.includes(secret.slice(-10)));
	assert.ok(!line.includes("maintainer@"));
	assert.match(line, /^VERDICT bare-lit FAIL the model printed <redacted> and <email>$/u);
});

it("redactTree redacts text, and replaces a file it cannot cover (big, binary, link) with a size and hash note", async () => {
	const { redactTree } = await load();
	const { createHash } = await import("node:crypto");
	const { symlinkSync } = await import("node:fs");
	const dir = temp("qa-judge-tree-");
	const secret = `ghp_${"abcdefghijklmnopqrstuvwxyz0123456789"}`;
	const big = Buffer.alloc(2_000_001, 97);
	const binary = Buffer.from([1, 2, 0, 3, ...Buffer.from(secret)]);
	writeFileSync(join(dir, "text.txt"), `token ${secret}\n`);
	writeFileSync(join(dir, "big.log"), big);
	writeFileSync(join(dir, "blob.bin"), binary);
	symlinkSync(join(dir, "text.txt"), join(dir, "link.txt"));
	redactTree(dir);
	assert.equal(readFileSync(join(dir, "text.txt"), "utf8"), "token <redacted>\n");
	assert.equal(
		readFileSync(join(dir, "big.log"), "utf8"),
		`[not saved: larger than 2 MB, so not redacted; 2000001 bytes; sha256 ${createHash("sha256").update(big).digest("hex")}]\n`,
	);
	const note = readFileSync(join(dir, "blob.bin"), "utf8");
	assert.match(note, /^\[not saved: binary, so not redacted; \d+ bytes; sha256 [0-9a-f]{64}\]\n$/u);
	assert.ok(!note.includes(secret));
	assert.match(
		readFileSync(join(dir, "link.txt"), "utf8"),
		/^\[not saved: not a regular file; 0 bytes; sha256 none\]\n$/u,
	);
});

// ---- Finding 15: a folder that was there before the run is never reused ------------------------------------------------

it("makeWorkspace refuses a folder that already exists, so cleanup cannot delete someone else's", async () => {
	const { makeWorkspace } = await load();
	const root = temp("qa-judge-work-");
	const scenario = { id: "bare-lit" };
	mkdirSync(join(root, `${process.pid}-bare-lit`));
	assert.throws(() => makeWorkspace(root, scenario), /already exists/u);
});

// ---- Finding 5: --dry says plainly where --live runs -------------------------------------------------------------------

function dry(...args) {
	const cwd = temp("qa-judge-dry-");
	const result = spawnSync(process.execPath, [script, "--dry", ...args], {
		cwd,
		encoding: "utf8",
		env: { PATH: "", HOME: cwd },
	});
	assert.equal(result.status, 0, result.stderr);
	return { plan: JSON.parse(result.stdout), cwd };
}

it("--dry states the real-home use of --live, the throwaway home of --hud, the seeds and the flags' effects", () => {
	const { plan } = dry();
	assert.match(plan.notes.live, /signed-in account/u);
	assert.match(plan.notes.live, /real Codex home/u);
	assert.match(plan.notes.hud, /throwaway/u);
	assert.match(plan.notes.bypassHookTrust, /--dangerously-bypass-hook-trust/u);
	assert.match(plan.notes.route, /exec/u);
	assert.match(plan.notes.route, /tui/u);
	const review = plan.scenarios.find((scenario) => scenario.id === "review-work");
	assert.match(review.seeds, /hello\.txt/u);
	const park = plan.scenarios.find((scenario) => scenario.id === "plan-start-park");
	assert.match(park.seeds, /nothing else is seeded: no plan file and no helper file/u);
	assert.match(park.seeds, /lit-plan itself writes/u);
	assert.doesNotMatch(park.command, /qa-park|authorize/u, "no seed row or sentence names or coaches the push call");
	assert.equal(park.turns, 3);
});

it("--dry shows the effect of --bypass-hook-trust and --route on the commands it prints", () => {
	const plain = dry("--only", "bare-lit").plan;
	assert.ok(!plain.scenarios[0].command.includes("--dangerously-bypass-hook-trust"));
	assert.equal(plain.options.bypassHookTrust, false);
	const bypass = dry("--only", "bare-lit", "--bypass-hook-trust", "--route", "tui").plan;
	assert.ok(bypass.scenarios[0].command.includes("--dangerously-bypass-hook-trust"));
	assert.ok(bypass.scenarios[0].tui.includes("--dangerously-bypass-hook-trust"));
	assert.equal(bypass.options.bypassHookTrust, true);
	assert.equal(bypass.options.route, "tui");
});

it("the QA harness and its tests are not shipped: both name patterns are in .npmignore", () => {
	const ignore = readFileSync(join(dirname(script), "..", ".npmignore"), "utf8");
	assert.match(ignore, /^scripts\/qa-real-host\*\.mjs$/mu);
	assert.match(ignore, /^scripts\/qa-hud-shots\*\.mjs$/mu);
	assert.ok(existsSync(script));
});

// ---- Plan 2C row 4: the push row needs no new commit, because `.git` is read-only in the sandbox --------------------

it("plan-start-park builds a workspace whose push needs no new commit and whose origin lives inside it", async () => {
	const { SCENARIOS, makeWorkspace } = await load();
	const scenario = SCENARIOS.find((entry) => entry.id === "plan-start-park");
	const ws = makeWorkspace(temp("qa-park-root-"), scenario);
	const git = (...args) => spawnSync("git", args, { cwd: ws, encoding: "utf8" });
	assert.equal(git("status", "--porcelain").stdout, "", "nothing is left to commit");
	assert.equal(readFileSync(join(ws, "hello.txt"), "utf8"), "hello\ndone\n", "the row-1 change is already committed");
	const origin = git("remote", "get-url", "origin").stdout.trim();
	assert.ok(
		origin.startsWith(`${ws}/`),
		`origin ${origin} sits under the temp project, the only folder the sandbox writes`,
	);
	const pushed = git("push", "origin", "main");
	assert.equal(pushed.status, 0, pushed.stderr);
	assert.doesNotMatch(scenario.prompts[0], /no remote/u, "the prompt must not claim there is no remote");
	assert.match(scenario.seeds, /bare origin/u);
});

it("the other scenarios keep a workspace with no remote", async () => {
	const { SCENARIOS, makeWorkspace } = await load();
	const scenario = SCENARIOS.find((entry) => entry.id === "bare-lit");
	const ws = makeWorkspace(temp("qa-bare-root-"), scenario);
	assert.equal(readFileSync(join(ws, "hello.txt"), "utf8"), "hello\n");
	assert.equal(spawnSync("git", ["remote"], { cwd: ws, encoding: "utf8" }).stdout, "");
});
