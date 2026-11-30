// A one-shot (the `go` note, the reload of a saved handoff after a compaction) is taken by exactly one of several hook
// processes that reach it at the same moment. Each test starts three processes on a time barrier and runs many
// rounds; every round must have exactly one winner. Deleting a file does not decide this on macOS, and reading a
// phase and then writing the next one does not either: the claim is a rename, or an exclusive create.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { AUTO_HANDOFF_DIR } from "./auto-handoff-settings.js";
import { ADHD_DIR } from "./rewind.js";

const DIST = (name: string): string => pathToFileURL(fileURLToPath(new URL(`../dist/${name}`, import.meta.url))).href;
const PROCESSES = 3;
const ROUNDS = 120;
const SLICE_MS = 25;
const roots: string[] = [];

afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

/** A child that waits for the start of each round and then runs `take`; it prints the rounds it won. */
const child = (imports: string, take: string): string => `${imports}
const [cwd, start, rounds, slice] = process.argv.slice(2);
const won = [];
for (let round = 0; round < Number(rounds); round += 1) {
	const at = Number(start) + round * Number(slice);
	while (Date.now() < at) {}
	if (${take}) won.push(round);
}
process.stdout.write(JSON.stringify(won));
`;

function run(script: string, args: readonly string[]): Promise<number[]> {
	return new Promise((resolve, reject) => {
		const process_ = spawn(process.execPath, [script, ...args], { stdio: ["ignore", "pipe", "inherit"] });
		let out = "";
		process_.stdout.on("data", (chunk: Buffer) => {
			out += chunk.toString("utf8");
		});
		process_.once("error", reject);
		process_.once("close", (code) =>
			code === 0 ? resolve(JSON.parse(out) as number[]) : reject(new Error(`exit ${code}`)),
		);
	});
}

/** The rounds in which the number of processes that won was not one. */
async function oddRounds(cwd: string, source: string): Promise<string[]> {
	const script = join(cwd, "child.mjs");
	writeFileSync(script, source);
	const args = [cwd, String(Date.now() + 1500), String(ROUNDS), String(SLICE_MS)];
	const results = await Promise.all(Array.from({ length: PROCESSES }, () => run(script, args)));
	return Array.from({ length: ROUNDS }, (_, round) => results.filter((won) => won.includes(round)).length).flatMap(
		(count, round) => (count === 1 ? [] : [`round ${round}: ${count} took it`]),
	);
}

function workspace(): string {
	const cwd = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-claim-")));
	roots.push(cwd);
	return cwd;
}

describe("one-shots are claimed by exactly one process", () => {
	it("the go note: one of several simultaneous processes takes it, in every round", async () => {
		const cwd = workspace();
		mkdirSync(join(cwd, ADHD_DIR), { recursive: true });
		for (let round = 0; round < ROUNDS; round += 1) {
			const record = {
				version: 1,
				sessionId: `s${round}`,
				at: Date.now(),
				kind: "wait-lanes",
				plan: null,
				work: null,
				text: "x",
			};
			writeFileSync(join(cwd, ADHD_DIR, `next-s${round}.json`), `${JSON.stringify(record)}\n`);
		}
		const source = child(
			`import { takeGo } from ${JSON.stringify(DIST("rewind-go.js"))};`,
			'takeGo(cwd, "s" + round, Date.now()) !== null',
		);
		expect(await oddRounds(cwd, source)).toEqual([]);
		expect(readdirSync(join(cwd, ADHD_DIR)).filter((name) => name.startsWith("next-"))).toEqual([]);
	}, 60_000);

	it("the reload after a compaction: one of several simultaneous processes brings the handoff back, in every round", async () => {
		const cwd = workspace();
		mkdirSync(join(cwd, AUTO_HANDOFF_DIR), { recursive: true });
		for (let round = 0; round < ROUNDS; round += 1) {
			const record = {
				version: 1,
				sessionId: `s${round}`,
				phase: "compacted",
				firedAt: 1,
				firedPercent: 80,
				lastPercent: 80,
			};
			writeFileSync(join(cwd, AUTO_HANDOFF_DIR, `s${round}.json`), `${JSON.stringify(record)}\n`);
		}
		const source = child(
			`import { claimReloadContext } from ${JSON.stringify(DIST("auto-handoff.js"))};`,
			'claimReloadContext(cwd, "s" + round, { HOME: cwd, CODEX_HOME: cwd + "/.codex" }, false) !== null',
		);
		expect(await oddRounds(cwd, source)).toEqual([]);
		for (let round = 0; round < ROUNDS; round += 1) {
			const saved = JSON.parse(readFileSync(join(cwd, AUTO_HANDOFF_DIR, `s${round}.json`), "utf8")) as {
				phase: string;
			};
			expect(saved.phase, `round ${round}`).toBe("reloaded");
		}
		expect(readdirSync(join(cwd, AUTO_HANDOFF_DIR)).filter((name) => name.endsWith(".reload"))).toEqual([]);
	}, 60_000);
});
