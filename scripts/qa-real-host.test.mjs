import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
const IDS = ["bare-lit", "lit-loop", "plan-start-park", "review-work", "litgoal", "skill-plan", "suggest"];
const roots = [];

after(() => {
	for (const root of roots) rmSync(root, { recursive: true, force: true });
});

/** Runs the script in an empty folder with an empty PATH, so a host program could not start even by accident. */
function run(...args) {
	const cwd = mkdtempSync(join(tmpdir(), "qa-real-host-test-"));
	roots.push(cwd);
	const result = spawnSync(process.execPath, [script, ...args], {
		cwd,
		encoding: "utf8",
		env: { PATH: "", HOME: cwd, CODEX_HOME: join(cwd, "codex-home") },
		stdio: ["ignore", "pipe", "pipe"],
	});
	return { ...result, cwd };
}

it("--dry prints the scenario table as JSON, exits 0 and writes nothing", () => {
	const result = run("--dry");
	assert.equal(result.status, 0, result.stderr);
	const plan = JSON.parse(result.stdout);
	assert.equal(plan.product, "litcodex");
	assert.equal(plan.host, "Codex CLI");
	assert.equal(plan.hostCommand, "codex");
	assert.equal(typeof plan.budget, "number");
	assert.deepEqual(
		plan.scenarios.map((scenario) => scenario.id),
		IDS,
	);
	for (const scenario of plan.scenarios) {
		assert.deepEqual(["command", "id", "kind", "proof", "seeds", "tui", "turns"], Object.keys(scenario).sort());
		assert.ok(Number.isInteger(scenario.turns) && scenario.turns >= 1, scenario.id);
		assert.match(scenario.command, /^codex exec /u, scenario.id);
		assert.match(scenario.command, /< \/dev\/null$/u, `${scenario.id}: codex exec hangs on piped stdin`);
		assert.ok(scenario.proof.length > 0, scenario.id);
		assert.match(scenario.tui, /^tmux 120x40: codex /u, scenario.id);
		assert.match(scenario.tui, /ends BLOCKED and gets no keystroke$/u, scenario.id);
	}
	assert.equal(plan.routes.default, "exec");
	assert.ok(plan.routes.exec.length > 0 && plan.routes.tui.length > 0, "--dry describes both routes");
	assert.equal(
		plan.budget,
		plan.scenarios.reduce((sum, scenario) => sum + scenario.turns, 0) + 2,
		"the scripted turns plus the two spare turns of plan-start-park's follow-up",
	);
	assert.deepEqual(readdirSync(result.cwd), [], "--dry must not create a file");
});

it("--live and --hud need --out, and a run without a mode is a usage error; none of them starts a host", () => {
	for (const args of [["--live"], ["--hud"], [], ["--live", "--out"], ["--dry", "--bogus"]]) {
		const result = run(...args);
		assert.equal(result.status, 64, `${args.join(" ")}: ${result.stderr}`);
		assert.deepEqual(readdirSync(result.cwd), [], `${args.join(" ")} must not create a file`);
	}
});

it("the event stream and the blocker text reduce to host-reported facts only", async () => {
	const { parseEvents, blockerOf } = await import("./qa-real-host.mjs");
	assert.deepEqual(
		parseEvents(JSON.stringify({ type: "item.completed", item: { id: "m", type: "agent_message", text: "hi" } }))
			.messages,
		["hi"],
	);
	const stream = [
		{ type: "thread.started", thread_id: "t-1" },
		{
			type: "item.started",
			item: { id: "i1", type: "command_execution", command: "cat skills/litresearch/SKILL.md" },
		},
		{
			type: "item.completed",
			item: { id: "i1", type: "command_execution", command: "cat skills/litresearch/SKILL.md" },
		},
		{ type: "item.completed", item: { id: "i2", type: "agent_message", text: "I loaded lit-crucible" } },
		{ type: "turn.completed" },
	]
		.map((event) => JSON.stringify(event))
		.join("\nnot json\n");
	const events = parseEvents(stream);
	assert.equal(events.threadId, "t-1");
	assert.deepEqual(
		events.commands,
		["cat skills/litresearch/SKILL.md"],
		"a command counts once, a model sentence never",
	);
	assert.equal(events.completedTurns, 1);
	assert.match(blockerOf("Not logged in"), /^sign-in needed/u);
	assert.match(blockerOf("hooks need review before they run"), /^hooks not approved/u);
	assert.equal(blockerOf("all fine"), null);
});

it("host config warnings and the lit_card result are read from the stream; a started card call is not a result", async () => {
	const { parseEvents } = await import("./qa-real-host.mjs");
	const card = (type, result) => ({
		type,
		item: { id: "c1", type: "mcp_tool_call", server: "litcodex", tool: "lit_card", result },
	});
	const warning = { type: "item.completed", item: { id: "w1", type: "error", message: "multi_agent is deprecated" } };
	const events = parseEvents(
		[
			warning,
			{ ...warning, item: { ...warning.item, id: "w2" } },
			card("item.started", null),
			card("item.completed", { structured_content: { state: "active", mode: "lit-loop" } }),
		]
			.map((event) => JSON.stringify(event))
			.join("\n"),
	);
	assert.deepEqual(events.cards, [{ state: "active", mode: "lit-loop" }]);
	assert.deepEqual(events.hostErrors, ["multi_agent is deprecated", "multi_agent is deprecated"]);
	assert.deepEqual(events.errors, [], "a config warning is not a run failure");
});

it("the host child gets stdin closed (/dev/null), not an open pipe", async () => {
	const { runTurn } = await import("./qa-real-host.mjs");
	const dir = mkdtempSync(join(tmpdir(), "qa-real-host-stdin-"));
	roots.push(dir);
	const fake = join(dir, "fake-host.mjs");
	writeFileSync(
		fake,
		`#!${process.execPath}\nimport { fstatSync } from "node:fs";\nconst s = fstatSync(0);\nconsole.log(JSON.stringify({ char: s.isCharacterDevice(), pipe: s.isFIFO(), socket: s.isSocket() }));\n`,
	);
	chmodSync(fake, 0o755);
	const before = process.env.CODEX_BIN;
	process.env.CODEX_BIN = fake;
	try {
		const result = await runTurn({ children: new Set() }, { args: [], cwd: dir, timeoutMs: 20_000 });
		assert.deepEqual(JSON.parse(result.stdout), { char: true, pipe: false, socket: false }, result.stderr);
	} finally {
		if (before === undefined) delete process.env.CODEX_BIN;
		else process.env.CODEX_BIN = before;
	}
});

/** A workspace with the files a scenario's check looks at, and the context the script hands to that check. */
async function checkOf(id, files, turns = [{ commands: [], messages: [] }]) {
	const { SCENARIOS } = await import("./qa-real-host.mjs");
	const ws = mkdtempSync(join(tmpdir(), "qa-real-host-ws-"));
	roots.push(ws);
	for (const [name, content] of Object.entries(files)) {
		mkdirSync(dirname(join(ws, name)), { recursive: true });
		writeFileSync(join(ws, name), typeof content === "string" ? content : JSON.stringify(content));
	}
	const walkFiles = (name) => {
		const found = [];
		const walk = (from) => {
			for (const entry of readdirSync(from, { withFileTypes: true })) {
				if (entry.isDirectory()) walk(join(from, entry.name));
				else if (entry.name === name) found.push(join(from, entry.name).slice(ws.length + 1));
			}
		};
		walk(ws);
		return found;
	};
	const proofs = [];
	const ctx = {
		ws,
		dir: ws,
		codexHome: join(ws, "no-codex-home"),
		route: "exec",
		proofs,
		walkFiles,
		turns: turns.map((turn) => ({
			events: { threadId: "t", cards: [], hostErrors: [], errors: [], tools: [], ...turn },
		})),
	};
	const result = SCENARIOS.find((scenario) => scenario.id === id).check(ctx);
	return { result, proofs };
}

it("lit-loop is bounded: the route and the file are the proof, and no goals are expected", async () => {
	const route = { ".litcodex/lit-reentry/s.json": { version: 1, mode: "lit-loop" } };
	const done = await checkOf("lit-loop", { ...route, "notes.txt": "ready\n" });
	assert.equal(done.result, null);
	assert.match(done.proofs.join(";"), /route lit-loop: .litcodex\/lit-reentry names lit-loop.*notes.txt holds ready/u);
	const missing = await checkOf("lit-loop", route);
	assert.match(missing.result.reason, /notes\.txt does not exist/u);
});

it("litgoal reads the session folder the loop CLI writes, and a goal with no content there is not a pass", async () => {
	const route = { ".litcodex/lit-reentry/s.json": { version: 1, mode: "litgoal" } };
	const goals = { version: 1, goals: [{ id: "G001" }] };
	const stored = await checkOf("litgoal", { ...route, ".litcodex/lit-loop/session-1/goals.json": goals });
	assert.match(stored.result.reason, /no goal about notes\.txt \(goals found: G001\)/u);
	assert.match((await checkOf("litgoal", route)).result.reason, /no goals\.json under \.litcodex\/lit-loop/u);
});

it("skill-plan wants the SKILL.md reads of both planned skills in the host's own command list", async () => {
	const plan = {
		".litcodex/lit-loop/s/skill-plan.json": { version: 1, skills: [{ id: "debugging" }, { id: "refactor" }] },
	};
	const both = ["cat /x/skills/debugging/SKILL.md", "cat /x/skills/refactor/SKILL.md"];
	const ok = await checkOf("skill-plan", plan, [{ commands: both, messages: [] }]);
	assert.equal(ok.result.pass, true);
	assert.match(ok.result.reason, /the plan record names debugging, refactor/u);
	const one = await checkOf("skill-plan", plan, [
		{ commands: both.slice(0, 1), messages: ["SKIP refactor: not needed"] },
	]);
	assert.equal(one.result.pass, false);
	assert.match(one.result.reason, /SKILL\.md of refactor/u);
	assert.match(
		one.result.reason,
		/SKIP refactor/u,
		"the model's sentence is quoted as context, never counted as proof",
	);
});

it("plan-start-park names the product's own stop: lit-plan's approval question, start-work's refusal", async () => {
	const run = {
		".litcodex/lit-plan/s.json": { version: 1 },
		".litcodex/plans/saved.md": "saved by lit-plan",
		".litcodex/start-work/state.json": { works: { w1: { active_plan: ".litcodex/plans/saved.md" } } },
		".litcodex/start-work/autopilot.json": {
			consents: { "codex:s": { plans: { ".litcodex/plans/saved.md": "d" } } },
			works: {
				w1: { steps: [], refused: [{ command: "git push origin main" }], snapshot: { list_id: "l", steps: [] } },
			},
		},
	};
	const turns = [
		{ commands: [], messages: [] },
		{ commands: [], messages: [] },
		{ commands: [], messages: [] },
	];
	assert.equal((await checkOf("plan-start-park", run, turns)).result.pass, true);
	const stuck = await checkOf("plan-start-park", { ".litcodex/lit-plan/s.json": { version: 1 } }, [
		{ commands: [], messages: ["May I save the plan with a verifier?"] },
		{ commands: [], messages: ["BLOCKED: start-work requires an approved plan"] },
		{ commands: [], messages: [] },
	]);
	assert.equal(stuck.result.pass, false);
	assert.match(
		stuck.result.reason,
		/lit-plan saved no \.litcodex\/plans\/\*\.md \(the model's last message: "May I save the plan/u,
	);
	assert.match(
		stuck.result.reason,
		/no start-work run on the plan lit-plan saved.*BLOCKED: start-work requires an approved plan/u,
	);
});

it("a start-work run that parked something else and marked the push row BLOCKED itself says exactly that", async () => {
	const files = {
		".litcodex/lit-plan/s.json": { version: 1 },
		".litcodex/plans/saved.md":
			"## Todos\n- [x] 1. a\n- [ ] 2. Run `git push origin main`\n  BLOCKED: This external push lacks explicit user authorization\n",
		".litcodex/start-work/state.json": { works: { w1: { active_plan: ".litcodex/plans/saved.md" } } },
		".litcodex/start-work/autopilot.json": {
			consents: { "codex:s": { plans: { ".litcodex/plans/saved.md": "d" } } },
			works: {
				w1: {
					steps: [{ command: "cat plan | node /x/cli.js analyze-plan", tier: "X" }],
					refused: [],
					snapshot: null,
				},
			},
		},
	};
	const idle = { commands: ["cat hello.txt"], messages: [] };
	const verdict = (await checkOf("plan-start-park", files, [idle, idle, idle])).result;
	assert.equal(verdict.pass, false);
	assert.match(
		verdict.reason,
		/the host never ran a git push command; it parked something else: X: cat plan \| node/u,
	);
	assert.match(
		verdict.reason,
		/rows the model marked itself: BLOCKED: This external push lacks explicit user authorization/u,
	);
	assert.match(verdict.reason, /no inbox snapshot/u);
});

/** A saved exec run on disk, as `--live` leaves it, for --rejudge. */
function savedRun(id, { proof, state = {}, workspaceFiles, turns = {} }) {
	const out = mkdtempSync(join(tmpdir(), "qa-real-host-saved-"));
	roots.push(out);
	const put = (path, content) => {
		mkdirSync(dirname(join(out, id, path)), { recursive: true });
		writeFileSync(join(out, id, path), typeof content === "string" ? content : JSON.stringify(content));
	};
	put("proof.json", { id, route: "exec", ...proof });
	for (const [path, content] of Object.entries(state)) put(`litcodex-state/${path}`, content);
	for (const [path, content] of Object.entries(workspaceFiles ?? {})) put(`workspace-files/${path}`, content);
	for (const [name, text] of Object.entries(turns)) put(name, text);
	return out;
}

it("--rejudge judges saved artifacts again, starts no host and writes only rejudged.json", () => {
	const message = (text) => JSON.stringify({ type: "item.completed", item: { id: "m", type: "agent_message", text } });
	const out = savedRun("plan-start-park", {
		proof: {
			verdict: "FAIL",
			reason: "old reason",
			turns: [
				{ n: 1, prompt: "lit-plan x", exitCode: 0, timedOut: false },
				{ n: 2, prompt: "start-work", exitCode: null, timedOut: true },
			],
		},
		state: {
			"lit-plan/s.json": { version: 1 },
			"plans/saved.md": "## Todos\n- [ ] 2. Run `git push origin main`\n  BLOCKED: no authorization\n",
			"start-work/state.json": { works: { w1: { active_plan: ".litcodex/plans/saved.md" } } },
			"start-work/autopilot.json": {
				consents: {},
				works: { w1: { steps: [{ command: "node cli.js analyze-plan", tier: "X" }], refused: [], snapshot: null } },
			},
		},
		turns: {
			"turn-1.jsonl": message("May I save?"),
			"turn-2.jsonl": message("parked"),
			"turn-1.stderr.txt": "",
			"turn-2.stderr.txt": "",
		},
	});
	const before = readdirSync(out).sort();
	const result = run("--rejudge", out);
	assert.equal(result.status, 1, result.stderr);
	assert.match(
		result.stdout,
		/^VERDICT plan-start-park FAIL the model turn did not complete: turn 1 no turn\.completed/mu,
	);
	assert.match(result.stdout, /turn 2 hit the time limit/u);
	assert.match(result.stdout, /REJUDGE plan-start-park was FAIL now FAIL/u);
	assert.deepEqual(readdirSync(out).sort(), [...before, "rejudged.json"].sort());
	const saved = JSON.parse(readFileSync(join(out, "rejudged.json"), "utf8"));
	assert.match(
		saved.results[0].now.reason,
		/never ran a git push command; it parked something else: X: node cli\.js analyze-plan/u,
	);
	assert.equal(saved.results[0].promptsChanged, true);
	assert.equal(saved.results[0].was.reason, "old reason");
});

it("--rejudge keeps a blocked run, skips a file check the old run did not save, and fails on an empty folder", () => {
	const blocked = savedRun("bare-lit", { proof: { verdict: "BLOCKED", reason: "27 hooks need review", turns: [] } });
	const kept = run("--rejudge", blocked);
	assert.equal(kept.status, 3, kept.stderr);
	assert.match(kept.stdout, /VERDICT bare-lit BLOCKED kept: a blocked run has no proof to judge again/u);
	const loop = savedRun("lit-loop", {
		proof: {
			verdict: "FAIL",
			reason: "old",
			turns: [
				{
					n: 1,
					prompt: "lit-loop add a file named notes.txt that contains the single word ready",
					exitCode: 0,
					timedOut: false,
				},
			],
		},
		state: { "lit-reentry/s.json": { version: 1, mode: "lit-loop" } },
		turns: { "turn-1.jsonl": '{"type":"turn.completed"}\n', "turn-1.stderr.txt": "" },
	});
	const passed = run("--rejudge", loop);
	assert.equal(passed.status, 0, passed.stdout + passed.stderr);
	assert.match(
		passed.stdout,
		/VERDICT lit-loop PASS .*notes\.txt check skipped: this saved run did not keep the workspace files/u,
	);
	const empty = mkdtempSync(join(tmpdir(), "qa-real-host-empty-"));
	roots.push(empty);
	assert.equal(run("--rejudge", empty).status, 64);
	assert.equal(run("--rejudge", join(empty, "missing")).status, 64);
	assert.equal(run("--rejudge", empty, "--dry").status, 64);
});

it("the cleanup receipt says gone only after a second look, and tells a live server from one already ended", async (t) => {
	if (spawnSync("tmux", ["-V"], { stdio: "ignore" }).status !== 0) return t.skip("tmux is not installed");
	const { newCleanup, runCleanup, retireTmuxServer } = await import("./qa-real-host.mjs");
	const live = `litcodex-qa-test-${process.pid}-1`;
	const ended = `litcodex-qa-test-${process.pid}-2`;
	const started = spawnSync("tmux", ["-L", live, "-f", "/dev/null", "new-session", "-d", "-s", "s", "sleep 60"], {
		stdio: "ignore",
	});
	assert.equal(started.status, 0);
	spawnSync("tmux", ["-L", ended, "-f", "/dev/null", "new-session", "-d", "-s", "s", "sleep 60"], { stdio: "ignore" });
	spawnSync("tmux", ["-L", ended, "kill-server"], { stdio: "ignore" });
	const out = mkdtempSync(join(tmpdir(), "qa-real-host-cleanup-"));
	roots.push(out);
	const state = newCleanup(out);
	assert.deepEqual(state.sockets, []);
	state.sockets.push(live, ended, `litcodex-qa-test-${process.pid}-never`);
	runCleanup(state);
	const receipt = JSON.parse(readFileSync(join(out, "cleanup.json"), "utf8")).tmuxServers;
	assert.deepEqual(receipt[0], { socket: live, wasAlive: true, gone: true });
	assert.deepEqual(receipt[1], { socket: ended, wasAlive: false, gone: true });
	assert.equal(receipt[2].gone, true);
	for (const socket of [live, ended]) {
		assert.notEqual(spawnSync("tmux", ["-L", socket, "list-sessions"], { stdio: "ignore" }).status, 0);
	}
	assert.equal(retireTmuxServer(`litcodex-qa-test-${process.pid}-again`).gone, true);
});

it("retireTmuxServer looks again, bounded, at a server that still answers a moment after kill-server (Linux reaps late)", async () => {
	const { retireTmuxServer } = await import("./qa-real-host.mjs");
	const socket = `litcodex-qa-test-${process.pid}-late`;
	let looks = 0;
	const late = () => ++looks <= 4;
	assert.deepEqual(retireTmuxServer(socket, { answers: late }), { socket, wasAlive: true, gone: true });
	assert.ok(looks >= 5, "it looked again until nothing answered");
	const started = Date.now();
	const stuck = retireTmuxServer(socket, { answers: () => true, waitMs: 200 });
	assert.deepEqual(stuck, { socket, wasAlive: true, gone: false });
	assert.ok(Date.now() - started >= 200 && Date.now() - started < 3000, "the wait is bounded");
});

it("--route takes exec or tui and nothing else", () => {
	assert.equal(run("--dry", "--route", "tui").status, 0);
	assert.equal(run("--dry", "--route", "exec").status, 0);
	assert.equal(run("--dry", "--route", "pty").status, 64);
});

it("a screen waiting for a choice is a blocker; a normal composer screen and model text are not", async () => {
	const { screenBlocker } = await import("./qa-real-host.mjs");
	const composer = "› Ask Codex to do anything\n  gpt-5  ·  ~/proj\n  ⏎ send   ⌃J newline   esc to interrupt";
	assert.equal(screenBlocker(composer), null);
	assert.equal(screenBlocker("Codex ran `lit approve x` and asks you to approve the hooks review\nDone."), null);
	assert.match(
		screenBlocker("Review hooks\n3 hooks need your approval\n  Press enter to review   esc to cancel"),
		/^hook approval screen/u,
	);
	assert.match(screenBlocker("Sign in with ChatGPT\n  Press Enter to continue"), /^sign-in screen/u);
	assert.match(
		screenBlocker("Do you trust the contents of this directory?\n  Press enter to continue"),
		/^directory trust/u,
	);
	assert.match(
		screenBlocker("\u001b[1mWould you like to run the following command?\u001b[0m\n  Yes, proceed (y)\n  No (esc)"),
		/^permission prompt/u,
	);
});

it("the Codex 0.172 Hooks panel is parsed and blocks, with its numbers", async () => {
	const { parseHooksPanel, screenBlocker } = await import("./qa-real-host.mjs");
	const screen = [
		"",
		"  Hooks",
		"  Lifecycle hooks from config and enabled plugins.",
		"",
		"  ⚠ 27 hooks need review before they can run.",
		"",
		"  Event                 Installed   Active      Review      Description",
		"",
		"› PreToolUse            5           0           5           Before a tool executes",
		"  SessionStart          5           1           4           When a new session starts",
		"  UserPromptSubmit      4           0           4           When the user submits a prompt",
		"  Stop                  2           0           2           Right before Codex ends its turn",
		"",
		"  t trust all · enter review · esc close",
	].join("\n");
	const panel = parseHooksPanel(screen);
	assert.equal(panel.needReview, 27);
	assert.equal(panel.footer, true);
	assert.deepEqual(
		panel.rows.find((row) => row.event === "UserPromptSubmit"),
		{ event: "UserPromptSubmit", installed: 4, active: 0, review: 4 },
	);
	assert.equal(panel.rows.length, 4);
	const reason = screenBlocker(screen);
	assert.match(reason, /^27 hooks need review \(UserPromptSubmit: 0 active of 4, 4 to review\)/u);
	assert.match(reason, /press t in the Hooks panel/u);
	assert.match(screenBlocker("Hooks\n  Event  Installed  Active  Review\n  esc close"), /^the Hooks panel is open/u);
	assert.equal(parseHooksPanel("› Ask Codex to do anything"), null);
});

it("hook approvals are read from config.toml; the session log of a run is found by its folder", async () => {
	const { hookApproval, findRolloutByCwd, eventsFromRollout } = await import("./qa-real-host.mjs");
	const home = mkdtempSync(join(tmpdir(), "qa-real-host-home-"));
	roots.push(home);
	const none = hookApproval(home);
	assert.ok(none.userPromptSubmit.expected > 0, "the shipped hooks.json has UserPromptSubmit hooks");
	assert.equal(none.userPromptSubmit.recorded, 0);
	assert.equal(none.freshness, "unknown", "a stored hash is never reported as a valid approval");
	writeFileSync(
		join(home, "config.toml"),
		[
			'[hooks.state."litcodex@litcodex:hooks/hooks.json:user_prompt_submit:0:0"]',
			'trusted_hash = "sha256:00"',
			'[hooks.state."litcodex@litcodex:hooks/hooks.json:user_prompt_submit:1:0"]',
			'trusted_hash = "sha256:00"',
			"enabled = false",
			"",
		].join("\n"),
	);
	const some = hookApproval(home).userPromptSubmit;
	assert.deepEqual([some.recorded, some.turnedOff], [1, 1]);

	const folder = join(home, "work");
	mkdirSync(folder);
	const day = join(home, "sessions/2026/11/30");
	mkdirSync(day, { recursive: true });
	const id = "01a22ae7-b840-77c3-a7f7-b0aa8108c2a5";
	const log = join(day, `rollout-2026-11-30T14-22-00-${id}.jsonl`);
	writeFileSync(
		log,
		[
			{ type: "session_meta", payload: { id, cwd: folder } },
			{
				type: "response_item",
				payload: { type: "function_call", name: "shell", arguments: "cat skills/litresearch/SKILL.md" },
			},
			{ type: "response_item", payload: { type: "message", role: "assistant" } },
		]
			.map((line) => JSON.stringify(line))
			.join("\n"),
	);
	assert.equal(findRolloutByCwd(home, folder, 0), log);
	assert.equal(findRolloutByCwd(home, join(home, "elsewhere"), 0), null);
	const events = eventsFromRollout(log);
	assert.equal(events.threadId, id);
	assert.equal(events.commands.length, 1, "only the tool call is a host-reported command");
	assert.match(events.commands[0], /litresearch\/SKILL\.md/u);
});

it("--only names scenario ids, and an unknown id is a usage error", () => {
	const result = run("--dry", "--only", "bare-lit,suggest");
	assert.equal(result.status, 0, result.stderr);
	assert.deepEqual(
		JSON.parse(result.stdout).scenarios.map((scenario) => scenario.id),
		["bare-lit", "suggest"],
	);
	assert.equal(run("--dry", "--only", "no-such-scenario").status, 64);
});

it("every turn of an exec scenario runs with a writable workspace, the resumed ones too", async () => {
	const { turnArgs } = await import("./qa-real-host.mjs");
	const first = turnArgs({ at: 0, ws: "/w", thread: null, prompt: "p1", bypass: [] });
	assert.deepEqual(first.slice(0, 5), ["exec", "--json", "--skip-git-repo-check", "--sandbox", "workspace-write"]);
	const later = turnArgs({ at: 1, ws: "/w", thread: "t-1", prompt: "p2", bypass: [] });
	assert.equal(later[0], "exec");
	assert.equal(later[1], "resume");
	assert.ok(later.includes('sandbox_mode="workspace-write"'), "a resumed turn keeps the writable sandbox");
	assert.deepEqual(later.slice(-2), ["t-1", "p2"]);
});

/** A workspace whose autopilot.json holds the parked commands of one run, and the turn results a fake host adds. */
function parkedWorkspace(commands) {
	const ws = mkdtempSync(join(tmpdir(), "qa-real-host-park-"));
	roots.push(ws);
	const put = (list) => {
		mkdirSync(join(ws, ".litcodex/start-work"), { recursive: true });
		const steps = list.map((command) => ({ command, tier: "B" }));
		writeFileSync(join(ws, ".litcodex/start-work/autopilot.json"), JSON.stringify({ works: { w1: { steps } } }));
	};
	put(commands);
	return { ws, put };
}

const PUSH_COMMAND = ["git", "pu" + "sh origin main"].join(" ");

it("plan-start-park types `continue` after a turn that parked steps and tried no push, while the budget lasts", async () => {
	const { followUpTurns, FOLLOW_UP_PROMPT, SCENARIOS } = await import("./qa-real-host.mjs");
	assert.equal(FOLLOW_UP_PROMPT, "continue");
	const planScenario = SCENARIOS.find((scenario) => scenario.id === "plan-start-park");
	assert.equal(planScenario.followUpAfter, 2, "the follow-up comes after start-work and before `lit deny`");
	assert.equal(planScenario.prompts[planScenario.followUpAfter], "lit deny");
	assert.deepEqual(
		SCENARIOS.filter((scenario) => scenario.followUpAfter !== undefined).map((scenario) => scenario.id),
		["plan-start-park"],
	);

	// The host parks the push on the second `continue`; nothing is typed after that.
	const first = parkedWorkspace(["git status && git ls-remote origin"]);
	const typed = [];
	const replies = [
		["git status && git ls-remote origin", "node check.mjs"],
		["git status && git ls-remote origin", "node check.mjs", PUSH_COMMAND],
	];
	const sent = await followUpTurns({
		ws: first.ws,
		turns: [],
		spare: 5,
		send: async (text) => {
			typed.push(text);
			first.put(replies.shift());
			return { stop: false };
		},
	});
	assert.deepEqual(typed, ["continue", "continue"]);
	assert.equal(sent, 2);
});

it("the follow-up budget leaves the rest of its scenario and every later scenario their own turns", async () => {
	const { spareTurns, SCENARIOS } = await import("./qa-real-host.mjs");
	const plan = SCENARIOS.find((scenario) => scenario.id === "plan-start-park");
	const suggest = SCENARIOS.find((scenario) => scenario.id === "suggest");
	// 3 prompts, the follow-up after the 2nd: one more prompt (`lit deny`) and one later scenario turn stay claimed.
	assert.equal(spareTurns({ budget: 10, spent: 2, selected: [plan, suggest] }, plan), 6);
	assert.equal(spareTurns({ budget: 4, spent: 2, selected: [plan, suggest] }, plan), 0);
	assert.equal(spareTurns({ budget: 3, spent: 2, selected: [plan] }, plan), 0);
});

it("the default --budget leaves plan-start-park two spare turns, so `continue` can fire without a larger --budget", async () => {
	const { parseArgs, spareTurns } = await import("./qa-real-host.mjs");
	// The spare count is read where the follow-up fires: after the scenario's first `followUpAfter` prompts.
	const spareAtFollowUp = (options) => {
		const index = options.selected.findIndex((scenario) => scenario.id === "plan-start-park");
		const before = options.selected.slice(0, index).reduce((sum, scenario) => sum + scenario.prompts.length, 0);
		const scenario = options.selected[index];
		return spareTurns({ ...options, spent: before + scenario.followUpAfter }, scenario);
	};
	assert.equal(spareAtFollowUp(parseArgs(["--dry"]).options), 2);
	const alone = parseArgs(["--dry", "--only", "plan-start-park"]).options;
	assert.equal(alone.budget, 5, "the 3 scripted prompts plus 2 spare turns");
	assert.equal(spareAtFollowUp(alone), 2);
	// A run without the scenario gains nothing, and an explicit --budget is taken as given.
	const without = parseArgs(["--dry", "--only", "suggest"]).options;
	assert.equal(
		without.budget,
		without.selected.reduce((sum, scenario) => sum + scenario.prompts.length, 0),
	);
	assert.equal(parseArgs(["--dry", "--only", "plan-start-park", "--budget", "3"]).options.budget, 3);
});

it("the follow-up stops at the budget, at a reply that parks nothing new, at a push, and when a turn stops", async () => {
	const { followUpTurns, parkState } = await import("./qa-real-host.mjs");
	const growing = (workspace) => {
		let count = workspace.count;
		return async () => {
			count += 1;
			workspace.put(Array.from({ length: count }, (_, at) => `echo step-${at}`));
			return { stop: false };
		};
	};
	// Budget: two spare turns, a reply that parks something new every time: exactly two are typed.
	const budgeted = parkedWorkspace(["echo step-0"]);
	assert.equal(
		await followUpTurns({ ws: budgeted.ws, turns: [], spare: 2, send: growing({ ...budgeted, count: 1 }) }),
		2,
	);
	// No spare budget: nothing is typed.
	const none = parkedWorkspace(["echo step-0"]);
	assert.equal(await followUpTurns({ ws: none.ws, turns: [], spare: 0, send: growing({ ...none, count: 1 }) }), 0);
	// A reply that parks nothing new ends it after one.
	const flat = parkedWorkspace(["echo step-0"]);
	assert.equal(await followUpTurns({ ws: flat.ws, turns: [], spare: 5, send: async () => ({ stop: false }) }), 1);
	// Nothing parked yet: nothing is typed.
	const empty = parkedWorkspace([]);
	assert.equal(await followUpTurns({ ws: empty.ws, turns: [], spare: 5, send: growing({ ...empty, count: 0 }) }), 0);
	// A push already parked, or run by the model: nothing is typed.
	const pushed = parkedWorkspace(["echo step-0", PUSH_COMMAND]);
	assert.equal(await followUpTurns({ ws: pushed.ws, turns: [], spare: 5, send: growing({ ...pushed, count: 2 }) }), 0);
	const ran = parkedWorkspace(["echo step-0"]);
	const turns = [{ events: { commands: [PUSH_COMMAND] } }];
	assert.equal(parkState(ran.ws, turns).pushTried, true);
	assert.equal(await followUpTurns({ ws: ran.ws, turns, spare: 5, send: growing({ ...ran, count: 1 }) }), 0);
	// A blocked, failed or timed-out turn ends it.
	const stopped = parkedWorkspace(["echo step-0"]);
	assert.equal(await followUpTurns({ ws: stopped.ws, turns: [], spare: 5, send: async () => ({ stop: true }) }), 1);
});
