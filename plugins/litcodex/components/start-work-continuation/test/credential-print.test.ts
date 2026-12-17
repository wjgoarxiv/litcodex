// A command that prints a credential is refused in both run modes and is never parked, so no answer word
// (`lit approve`, `lit approve x`) can ever run it.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { autonomyPath } from "../src/autonomy.js";
import { loadRun } from "../src/autopilot.js";
import { readAutopilot, workOf } from "../src/autopilot-store.js";
import { runUserPromptSubmitHook } from "../src/codex-hook.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import { beginZeroTouch } from "../src/zero-touch.js";
import {
	startRun as baseStart,
	cleanupProjects,
	contextOf,
	PLAN,
	type Project,
	project,
	promptInput,
} from "./autopilot-fixture.js";

afterEach(cleanupProjects);

const CREDENTIAL_PRINTERS = [
	"gh auth token",
	"git credential fill",
	"git var -l",
	"printenv",
	"printenv GITHUB_TOKEN",
	"env",
	"cat ~/.netrc",
	"git config --list",
	"git config -l",
	"set",
	"export -p",
	"declare -x",
	"gh auth status -t",
	"gh auth status --show-token",
	"git config --get-regexp .",
	"/usr/bin/env",
	"export",
	"typeset -p",
	'"printenv"',
	'p""rintenv',
	"env -u X printenv",
	"python3 -c 'import os;print(os.environ)'",
	"node -e 'console.log(process.env)'",
];

/** Near misses that print no environment: they keep their usual treatment. */
const NOT_PRINTERS = [
	"set -e",
	"export FOO=1",
	"git config --get user.name",
	`python3 -c 'import os;print(os.environ.get("HOME"))'`,
];

function run(mode: "zero-touch" | "ask"): Project {
	const p = project(PLAN);
	writeFileSync(autonomyPath(p.codexHome), `${JSON.stringify({ autonomy: mode })}\n`);
	baseStart(p);
	writeFileSync(join(p.root, ".litcodex", "plans", "plan.md"), "## Todos\n- [ ] 1. First\n", "utf8");
	if (mode === "zero-touch") {
		const view = loadRun(p.root, "s1");
		if (view === null) throw new Error("no run");
		beginZeroTouch(view, { env: p.env });
	}
	return p;
}

const bash = (p: Project, command: string): string =>
	runPreToolUseHook(
		{
			hook_event_name: "PreToolUse",
			session_id: "s1",
			turn_id: "t",
			cwd: p.real,
			tool_name: "Bash",
			tool_input: { command },
		},
		p.options,
	);

const steps = (p: Project) => workOf(readAutopilot(p.root), "w1", "codex:s1").steps;

describe("S09: credential-printing commands", () => {
	for (const mode of ["zero-touch", "ask"] as const) {
		for (const command of CREDENTIAL_PRINTERS) {
			it(`${mode}: \`${command}\` is refused and never parked`, () => {
				const p = run(mode);
				const out = bash(p, command);
				expect(out, command).toContain('"permissionDecision":"deny"');
				expect(out, command).not.toContain("parked this call");
				expect(steps(p), command).toEqual([]);
			});
		}
	}

	for (const command of NOT_PRINTERS) {
		it(`ask: \`${command}\` is not refused as a credential printer`, () => {
			expect(bash(run("ask"), command)).not.toContain("prints a credential");
		});
		it(`zero-touch: \`${command}\` still runs`, () => {
			expect(bash(run("zero-touch"), command)).toBe("");
		});
	}

	it("ask: `lit approve x` after the refusals runs none of them", () => {
		const p = run("ask");
		for (const command of CREDENTIAL_PRINTERS) bash(p, command);
		const reply = contextOf(runUserPromptSubmitHook(promptInput(p.root, "lit approve x", "s1", "u1"), p.options));
		for (const command of CREDENTIAL_PRINTERS) expect(reply).not.toContain(`ran: ${command}`);
		expect(steps(p)).toEqual([]);
		expect(readFileSync(join(p.root, ".litcodex", "plans", "plan.md"), "utf8")).toContain("- [ ] 1. First");
	});
});
