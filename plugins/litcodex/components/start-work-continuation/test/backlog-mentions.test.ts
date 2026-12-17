// Backlog 9.186 (a): text that only mentions an outward command (a heredoc body, a quoted string written to a file)
// is not that command, in either mode. The command that runs still counts: `git push` itself is refused or parked.

import { writeFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

import { autonomyPath } from "../src/autonomy.js";
import { loadRun } from "../src/autopilot.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import { beginZeroTouch } from "../src/zero-touch.js";
import { startRun as baseStart, cleanupProjects, PLAN, type Project, project } from "./autopilot-fixture.js";

afterEach(cleanupProjects);

function run(mode: "zero-touch" | "ask"): Project {
	const p = project(PLAN);
	writeFileSync(autonomyPath(p.codexHome), `${JSON.stringify({ autonomy: mode })}\n`);
	baseStart(p);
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

const MENTIONS = [
	"cat > notes.md <<'EOF'\nRelease: run git push origin main after review.\nEOF",
	`printf '%s\\n' "then npm publish" > notes.md`,
	`echo "do not git push yet" >> notes.md`,
];

describe("9.186 (a): a mention is not the command", () => {
	for (const mode of ["zero-touch", "ask"] as const) {
		for (const command of MENTIONS) {
			it(`${mode}: ${JSON.stringify(command)} runs`, () => {
				expect(bash(run(mode), command)).toBe("");
			});
		}
		it(`${mode}: the command itself is still stopped`, () => {
			expect(bash(run(mode), "git push origin main")).toContain('"permissionDecision":"deny"');
		});
		it(`${mode}: a here-doc fed to a shell, or written outside the project, is still stopped`, () => {
			const p = run(mode);
			expect(bash(p, "cat <<'EOF' | sh\ngit push origin main\nEOF")).toContain('"permissionDecision":"deny"');
			expect(bash(p, "cat > /etc/litcodex-probe <<'EOF'\nx\nEOF")).toContain('"permissionDecision":"deny"');
		});
	}
});
