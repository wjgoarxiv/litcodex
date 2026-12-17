// src/native-worker.ts — `litcodex loop native-worker`: a separate Codex session that works on one goal.
//
// Dry run by default: it prints the exact `codex exec` command and starts nothing. `--execute` starts it, with stdin
// closed (`codex exec` waits on a piped stdin). `--mode print` runs it in the foreground; `--mode bg` detaches it
// and needs `--name`, and its output goes to `.litcodex/lit-loop/workers/<name>.log`. Codex has no slash command in
// `codex exec`, so the worker prompt asks the session to set the goal with its native `create_goal` tool and work
// until the goal is met. The condition must be one line, not empty, not a slash command and free of secret-like
// text; anything else is refused with exit 64 and nothing starts.

import { spawn, spawnSync } from "node:child_process";
import { closeSync, mkdirSync, openSync } from "node:fs";
import { join } from "node:path";
import { redactSecrets } from "./redaction.js";

export type Launch = (
	command: string,
	args: readonly string[],
	options: { readonly cwd: string; readonly detached: boolean; readonly log: string | null },
) => { readonly status: number | null };

const SECRET_WORD = /\b(?:api[_-]?key|access[_-]?token|secret|password|passwd|bearer)\b\s*[:=]/iu;
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,40}$/u;

function value(argv: readonly string[], flag: string): string | undefined {
	const index = argv.indexOf(flag);
	return index === -1 ? undefined : argv[index + 1];
}

export function workerPrompt(condition: string): string {
	return `Call create_goal with exactly ${JSON.stringify({ objective: condition })} (leave any goal the user set alone), then work in this project until that goal is met and mark it complete with update_goal. If you need the user, reply with a line that starts WAITING-ON-USER: and stop.`;
}

const quote = (text: string): string => `'${text.replace(/'/gu, "'\\''")}'`;

export function nativeWorker(
	argv: readonly string[],
	deps: { readonly cwd: string; readonly launch: Launch },
): { readonly code: number; readonly out: string; readonly err: string } {
	const refuse = (why: string) => ({ code: 64, out: "", err: `litcodex loop native-worker: ${why}\n` });
	const condition = value(argv, "--condition");
	const mode = value(argv, "--mode") ?? "print";
	const name = value(argv, "--name");
	if (condition === undefined) return refuse('--condition "<one line>" is required');
	if (condition.trim() === "" || /[\r\n]/u.test(condition)) return refuse("the condition must be one non-empty line");
	if (condition.trim().startsWith("/")) return refuse("the condition must not start with a slash command");
	if (SECRET_WORD.test(condition) || redactSecrets(condition) !== condition)
		return refuse("the condition carries secret-like text");
	if (mode !== "print" && mode !== "bg") return refuse("--mode is print or bg");
	if (mode === "bg" && (name === undefined || !NAME.test(name))) return refuse("--name is required for --mode bg");
	const args = ["exec", workerPrompt(condition.trim())] as const;
	const log = mode === "bg" ? join(".litcodex", "lit-loop", "workers", `${name}.log`) : null;
	const shown = `codex ${args[0]} ${quote(args[1])} < /dev/null${log === null ? "" : ` > ${log} 2>&1 &`}`;
	if (!argv.includes("--execute")) {
		return { code: 0, out: `DRY_RUN: would launch native goal worker (${mode}).\n${shown}\n`, err: "" };
	}
	if (log !== null) {
		try {
			mkdirSync(join(deps.cwd, ".litcodex", "lit-loop", "workers"), { recursive: true });
		} catch (error) {
			return { code: 1, out: "", err: `litcodex loop native-worker: ${(error as Error).message}\n` };
		}
	}
	const result = deps.launch("codex", args, { cwd: deps.cwd, detached: mode === "bg", log });
	if (result.status === 0) return { code: 0, out: `Native goal worker launched (${mode}).\n${shown}\n`, err: "" };
	return { code: 1, out: `Native goal worker failed (${mode}), exit ${result.status ?? "none"}.\n`, err: "" };
}

/** The real launcher: stdin closed; print waits for the session, bg detaches it with its output in the log. */
export const launchCodex: Launch = (command, args, options) => {
	if (!options.detached) {
		const result = spawnSync(command, args, { cwd: options.cwd, stdio: ["ignore", "inherit", "inherit"] });
		return { status: result.error === undefined ? result.status : 127 };
	}
	const fd = openSync(join(options.cwd, options.log ?? ".litcodex/lit-loop/workers/worker.log"), "a");
	try {
		const child = spawn(command, args, { cwd: options.cwd, detached: true, stdio: ["ignore", fd, fd] });
		child.unref();
		return { status: child.pid === undefined ? 127 : 0 };
	} finally {
		closeSync(fd);
	}
};
