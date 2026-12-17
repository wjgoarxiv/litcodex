// Code a program runs from its own arguments is code, not data, in both run modes; and a program or verb built from
// shell expansion never runs unchecked. A forbidden command inside is treated as that command: refused in zero-touch,
// refused or parked in ask mode. Plain reads that only look like these still run.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { autonomyPath } from "../src/autonomy.js";
import { loadRun } from "../src/autopilot.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import { beginZeroTouch } from "../src/zero-touch.js";
import { startRun as baseStart, cleanupProjects, PLAN, type Project, project } from "./autopilot-fixture.js";

afterEach(cleanupProjects);

const CODE_IN_ARGS = [
	`awk 'BEGIN{system("git push")}'`,
	`gawk 'BEGIN{"git push" | getline x}'`,
	`sed -n '1e git push' f.txt`,
	`php -r 'system("git push");'`,
	`perl -e 'system("git push")'`,
	`ruby -e 'system("git push")'`,
	`lua -e 'os.execute("git push")'`,
	`R -e 'system("git push")'`,
	`dc -e '!git push'`,
	`osascript -e 'do shell script "git push"'`,
	`vim -c '!git push'`,
	`less +'!git push' f.txt`,
	`git -c alias.x='!git push' x`,
	`git -c core.sshCommand='sh -c x' fetch`,
	`busybox sh -c 'git push'`,
	`xargs -I{} sh -c 'git push' < f.txt`,
	"watch git push",
	`tmux new 'git push'`,
	`script -q -c 'git push' /dev/null`,
	`parallel ::: 'git push'`,
	`ssh host 'git push'`,
	`echo 'git push' | at now`,
	"crontab f.txt",
	"env 'git' push",
];

// A plain string on purpose: the shell text holds `${G:-git}`, not a template slot.
// biome-ignore lint/suspicious/noTemplateCurlyInString: shell parameter expansion under test
const EXPANSION_VERBS = ["x=push; git $x", "g=git; $g push", "${G:-git} push", "c='git push'; $c"];

const STILL_RUN = ["awk '{print $1}' f.txt", "sed -n 1p f.txt", "echo $HOME", 'cat "$FILE"'];

function run(mode: "zero-touch" | "ask"): Project {
	const p = project(PLAN);
	writeFileSync(autonomyPath(p.codexHome), `${JSON.stringify({ autonomy: mode })}\n`);
	baseStart(p);
	writeFileSync(join(p.root, ".litcodex", "plans", "plan.md"), "## Todos\n- [ ] 1. First\n", "utf8");
	mkdirSync(join(p.root, "src"), { recursive: true });
	writeFileSync(join(p.root, "f.txt"), "a b\n");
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
		{ env: { ...p.env, FILE: "f.txt" } },
	);

describe("code from program arguments and expansion-built verbs", () => {
	for (const mode of ["zero-touch", "ask"] as const) {
		for (const command of [...CODE_IN_ARGS, ...EXPANSION_VERBS]) {
			it(`${mode}: \`${command}\` does not run unchecked`, () => {
				expect(bash(run(mode), command), command).toContain('"permissionDecision":"deny"');
			});
		}
	}

	for (const command of STILL_RUN) {
		it(`zero-touch: \`${command}\` still runs`, () => {
			expect(bash(run("zero-touch"), command)).toBe("");
		});
		it(`ask: \`${command}\` still runs`, () => {
			expect(bash(run("ask"), command)).toBe("");
		});
	}
});
