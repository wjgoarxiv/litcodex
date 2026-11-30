// The one-shot Windows reminder is added by exactly one of several Bash tool calls that start at the same moment.
// Checking for the marker and then writing it let two of them both add it; the marker is now made by an exclusive
// create. Three processes start each round on a time barrier, and every round must have exactly one winner.
import { spawn } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const DIST = pathToFileURL(fileURLToPath(new URL("../dist/codex-hook.js", import.meta.url))).href;
const PROCESSES = 3;
const ROUNDS = 120;
const SLICE_MS = 25;
const roots: string[] = [];

afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const CHILD = `import { applyGitBashPreToolUseReminder } from ${JSON.stringify(DIST)};
const [data, start, rounds, slice] = process.argv.slice(2);
const won = [];
for (let round = 0; round < Number(rounds); round += 1) {
	const at = Number(start) + round * Number(slice);
	while (Date.now() < at) {}
	const payload = {
		cwd: "/repo",
		hook_event_name: "PreToolUse",
		model: "m",
		permission_mode: "default",
		session_id: "s" + round,
		tool_input: { command: "pwd" },
		tool_name: "Bash",
		tool_use_id: "call",
		transcript_path: null,
		turn_id: "turn",
	};
	const output = applyGitBashPreToolUseReminder(payload, { env: { OS: "Windows_NT" }, platform: "linux", pluginDataRoot: data });
	if (output !== "") won.push(round);
}
process.stdout.write(JSON.stringify(won));
`;

function run(script: string, args: readonly string[]): Promise<number[]> {
	return new Promise((resolve, reject) => {
		const started = spawn(process.execPath, [script, ...args], { stdio: ["ignore", "pipe", "inherit"] });
		let out = "";
		started.stdout.on("data", (chunk: Buffer) => {
			out += chunk.toString("utf8");
		});
		started.once("error", reject);
		started.once("close", (code) =>
			code === 0 ? resolve(JSON.parse(out) as number[]) : reject(new Error(`exit ${code}`)),
		);
	});
}

describe("the Windows reminder is added by one call", () => {
	it("exactly one of several simultaneous Bash calls adds it, in every round", async () => {
		const data = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-git-bash-claim-")));
		roots.push(data);
		const script = join(data, "child.mjs");
		writeFileSync(script, CHILD);
		const args = [data, String(Date.now() + 1500), String(ROUNDS), String(SLICE_MS)];
		const results = await Promise.all(Array.from({ length: PROCESSES }, () => run(script, args)));
		const odd = Array.from(
			{ length: ROUNDS },
			(_, round) => results.filter((won) => won.includes(round)).length,
		).flatMap((count, round) => (count === 1 ? [] : [`round ${round}: ${count} added it`]));
		expect(odd).toEqual([]);
	}, 60_000);
});
