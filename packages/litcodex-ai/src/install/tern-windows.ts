// Tern for Windows as WSL sees it. Its window shows the Codex chats of a WSL tab, and it loads the plugins of Windows only, so
// the card in a Linux Tern inside WSL never shows there. Anywhere else than in WSL this finds nothing and starts nothing.

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** Seams for tests: whether this is WSL, and the folder with the Windows users. */
export interface WindowsDeps {
	readonly wsl?: boolean;
	readonly users?: string;
}

export interface WindowsTern {
	readonly command: string;
	readonly cwd: string;
	/** Its plugins folder, as a Linux path. */
	readonly plugins: string;
	/** A Linux path the way Windows reaches it. */
	readonly toWindows: (path: string) => string;
}

function isWsl(): boolean {
	if (process.platform !== "linux") return false;
	try {
		return /microsoft/iu.test(readFileSync("/proc/sys/kernel/osrelease", "utf8"));
	} catch {
		return false;
	}
}

/** WSL takes over the PATH of Windows. A background update may not have it: then the only user with a Tern is meant. */
function commandOf(env: NodeJS.ProcessEnv, users: string): string | undefined {
	const onPath = (env["PATH"] ?? "")
		.split(":")
		.filter((dir) => dir !== "")
		.map((dir) => join(dir, "tern.exe"))
		.find((path) => existsSync(path));
	if (onPath !== undefined) return onPath;
	try {
		const all = readdirSync(users)
			.map((user) => join(users, user, "AppData", "Local", "Programs", "Tern", "tern.exe"))
			.filter((path) => existsSync(path));
		return all.length === 1 ? all[0] : undefined;
	} catch {
		return undefined;
	}
}

export function findWindowsTern(env: NodeJS.ProcessEnv, deps: WindowsDeps = {}): WindowsTern | null {
	const command = (deps.wsl ?? isWsl()) ? commandOf(env, deps.users ?? "/mnt/c/Users") : undefined;
	if (command === undefined) return null;
	const cwd = dirname(command);
	const ask = (program: string, args: readonly string[]): string => {
		const result = spawnSync(program, args, {
			cwd,
			env,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
			timeout: 20_000,
		});
		if (result.error !== undefined || result.status !== 0) throw new Error(`${program} did not answer`);
		return result.stdout.trim();
	};
	try {
		const { dir } = JSON.parse(ask(command, ["plugin", "dir", "--json"])) as { dir: string };
		return {
			command,
			cwd,
			plugins: ask("wslpath", ["-u", dir]),
			toWindows: (path) => ask("wslpath", ["-w", path]).replaceAll("\\", "/"),
		};
	} catch {
		return null;
	}
}
