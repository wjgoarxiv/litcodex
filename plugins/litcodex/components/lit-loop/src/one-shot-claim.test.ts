// A one-shot (the `go` note, the reload of a saved handoff after a compaction) is taken by exactly one of several hook
// processes that reach it at the same moment. Each test starts three processes on a time barrier and runs many
// rounds; every round must have exactly one winner. Deleting a file does not decide this on macOS, and reading a
// phase and then writing the next one does not either: the claim is a rename, or an exclusive create.
import { spawn } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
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
async function oddRounds(
	cwd: string,
	source: string,
	shape: { processes: number; rounds: number; slice: number } = {
		processes: PROCESSES,
		rounds: ROUNDS,
		slice: SLICE_MS,
	},
): Promise<string[]> {
	const script = join(cwd, "child.mjs");
	writeFileSync(script, source);
	const args = [cwd, String(Date.now() + 1500 + 100 * shape.processes), String(shape.rounds), String(shape.slice)];
	const results = await Promise.all(Array.from({ length: shape.processes }, () => run(script, args)));
	return Array.from(
		{ length: shape.rounds },
		(_, round) => results.filter((won) => won.includes(round)).length,
	).flatMap((count, round) => (count === 1 ? [] : [`round ${round}: ${count} took it`]));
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

	/** Eight processes and 400 rounds: a takeover that lets two callers through is rare (4 in 400 on the old code). */
	const STALE_SHAPE = { processes: 8, rounds: 400, slice: 15 };

	/** Rounds of a compacted session whose reload lock was left behind `lockAgeMs` ago by a process that died. */
	function leftBehindLocks(cwd: string, lockAgeMs: number): void {
		mkdirSync(join(cwd, AUTO_HANDOFF_DIR), { recursive: true });
		const old = new Date(Date.now() - lockAgeMs);
		for (let round = 0; round < STALE_SHAPE.rounds; round += 1) {
			const record = {
				version: 1,
				sessionId: `s${round}`,
				phase: "compacted",
				firedAt: 1,
				firedPercent: 80,
				lastPercent: 80,
			};
			const path = join(cwd, AUTO_HANDOFF_DIR, `s${round}.json`);
			writeFileSync(path, `${JSON.stringify(record)}\n`);
			writeFileSync(`${path}.reload`, "");
			utimesSync(`${path}.reload`, old, old);
		}
	}
	const reloadSource = child(
		`import { claimReloadContext } from ${JSON.stringify(DIST("auto-handoff.js"))};`,
		'claimReloadContext(cwd, "s" + round, { HOME: cwd, CODEX_HOME: cwd + "/.codex" }, false) !== null',
	);

	it("a reload lock left behind 20 s ago is taken over, and still by exactly one of several processes", async () => {
		const cwd = workspace();
		leftBehindLocks(cwd, 20_000);
		expect(await oddRounds(cwd, reloadSource, STALE_SHAPE)).toEqual([]);
		for (let round = 0; round < STALE_SHAPE.rounds; round += 1) {
			const saved = JSON.parse(readFileSync(join(cwd, AUTO_HANDOFF_DIR, `s${round}.json`), "utf8")) as {
				phase: string;
			};
			expect(saved.phase, `round ${round}`).toBe("reloaded");
		}
		expect(readdirSync(join(cwd, AUTO_HANDOFF_DIR)).filter((name) => /\.reload|\.stale/.test(name))).toEqual([]);
	}, 120_000);

	it("a reload lock made 2 s ago is not taken over: nobody reloads, and the session stays waiting", async () => {
		const cwd = workspace();
		leftBehindLocks(cwd, 2_000);
		const odd = await oddRounds(cwd, reloadSource, { processes: 3, rounds: 60, slice: 25 });
		expect(odd.length).toBe(60);
		expect(odd.every((line) => line.endsWith(": 0 took it"))).toBe(true);
		const saved = JSON.parse(readFileSync(join(cwd, AUTO_HANDOFF_DIR, "s0.json"), "utf8")) as { phase: string };
		expect(saved.phase).toBe("compacted");
	}, 60_000);
});
