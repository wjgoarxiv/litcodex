import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createHudLoop } from "./hud-cli.js";
import { endLiveStep, recordLiveStepStart, recordTurnStart, writeThreadPointer } from "./live-step.js";
import { recordWorkflowTurn } from "./workflow-map.js";

const ID = "019a0000-eeee-7000-8000-000000000005";
const START = 1_800_000_000_000;
const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function session(): { env: NodeJS.ProcessEnv; cwd: string } {
	const home = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-hud-idle-")));
	roots.push(home);
	const env = { HOME: home, CODEX_HOME: join(home, ".codex") };
	const cwd = join(home, "work", "beta");
	mkdirSync(cwd, { recursive: true });
	writeThreadPointer(env, ID, cwd, START - 4_000);
	recordWorkflowTurn(cwd, ID, "turn-1", "lit-loop", START - 4_000);
	recordTurnStart(cwd, ID, START - 4_000);
	endLiveStep(cwd, ID, START - 2_000);
	return { env, cwd };
}

function watch(env: NodeJS.ProcessEnv) {
	const written: string[] = [];
	let clock = START;
	const loop = createHudLoop({
		env,
		wanted: null,
		out: { write: (text) => written.push(text) },
		color: false,
		now: () => clock,
	});
	return {
		at(offset: number): string {
			clock = START + offset;
			loop.tick();
			return written.at(-1) ?? "";
		},
	};
}

describe("a HUD tick while the session is idle", () => {
	it("reads the records again only after a wait, and still moves the age counter every second", () => {
		const { env, cwd } = session();
		const hud = watch(env);
		expect(hud.at(0)).toMatch(/lit.loop/u);
		rmSync(join(cwd, ".litcodex"), { recursive: true, force: true });
		const held = hud.at(1_000);
		expect(held).toMatch(/lit.loop/u);
		expect(held).not.toBe(hud.at(0));
		expect(hud.at(4_000)).toMatch(/lit.loop/u);
		expect(hud.at(6_000)).not.toMatch(/lit.loop/u);
	});

	it("reads at every tick while a step runs", () => {
		const { env, cwd } = session();
		recordTurnStart(cwd, ID, START - 500);
		recordLiveStepStart(cwd, ID, { tool: "Bash", toolUseId: "call-1" }, START - 500);
		const hud = watch(env);
		expect(hud.at(0)).toMatch(/Running/u);
		endLiveStep(cwd, ID, START + 500);
		expect(hud.at(1_000)).not.toMatch(/Running/u);
	});
});
