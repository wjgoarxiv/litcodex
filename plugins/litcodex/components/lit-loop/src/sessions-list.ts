// `litcodex sessions`: the LIT sessions of this project that are still alive or waiting, newest first, with the
// start-work run each one owns and its open lit-loop goal. It reads the liveness records the hooks keep in
// `.litcodex/liveness/`; an ended session (no hook for 15 minutes) is left out. Read-only.
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { readSessionsLiveness } from "./session-liveness.js";
import { sessionWork } from "./workflow-map.js";

export interface SessionRow {
	readonly sessionId: string;
	readonly state: "alive" | "idle";
	readonly lastSeen: number;
	readonly run: string | null;
	readonly goal: string | null;
}

/** The folder holding `.litcodex`, from `cwd` up to the Git root; `cwd` when there is none. */
function projectRoot(cwd: string): string {
	for (let at = resolve(cwd); ; at = dirname(at)) {
		if (existsSync(join(at, ".litcodex"))) return at;
		if (existsSync(join(at, ".git")) || dirname(at) === at) return resolve(cwd);
	}
}

export function listSessions(repoRoot: string, now = Date.now()): SessionRow[] {
	return readSessionsLiveness(repoRoot, now)
		.filter((record) => record.state !== "ended")
		.sort((a, b) => b.at - a.at)
		.map((record) => ({
			sessionId: record.sessionId,
			state: record.state as "alive" | "idle",
			lastSeen: record.at,
			...sessionWork(repoRoot, record.sessionId),
		}));
}

function ago(ms: number): string {
	const minutes = Math.max(0, Math.round(ms / 60_000));
	return minutes < 60 ? `${minutes}m ago` : `${Math.round(minutes / 60)}h ago`;
}

export const SESSIONS_HELP_TEXT =
	"litcodex sessions [--json]\n  List this project's live LIT sessions, newest first: state, last seen, the start-work run it owns and its open goal. Read-only.\n";

export function sessionsCommand(
	args: readonly string[],
	io: { cwd: string; stdout: NodeJS.WritableStream; stderr: NodeJS.WritableStream; now?: number },
): number {
	if (args.includes("--help") || args.includes("-h")) {
		io.stdout.write(SESSIONS_HELP_TEXT);
		return 0;
	}
	const unknown = args.find((token) => token !== "--json");
	if (unknown !== undefined) {
		io.stderr.write(`litcodex sessions: unknown option "${unknown}". ${SESSIONS_HELP_TEXT}`);
		return 64;
	}
	const now = io.now ?? Date.now();
	const root = projectRoot(io.cwd);
	const rows = listSessions(root, now);
	if (args.includes("--json")) {
		io.stdout.write(`${JSON.stringify({ root, sessions: rows })}\n`);
		return 0;
	}
	if (rows.length === 0) {
		io.stdout.write(`No live LitCodex session in ${root}.\n`);
		return 0;
	}
	const lines = rows.map((row) =>
		[
			row.sessionId.padEnd(12),
			row.state.padEnd(6),
			ago(now - row.lastSeen).padEnd(8),
			row.run === null ? "-" : `run ${row.run}`,
			row.goal === null ? "" : ` goal ${row.goal}`,
		]
			.join("  ")
			.trimEnd(),
	);
	io.stdout.write(`${["session       state   seen      work", ...lines].join("\n")}\n`);
	return 0;
}
