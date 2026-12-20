#!/usr/bin/env node

import { createRequire } from "node:module";
import { stdin as processStdin, stdout as processStdout } from "node:process";
import { fileURLToPath } from "node:url";

import { type AutoUpdateResult, runForegroundAutoUpdate } from "./auto-update.js";
import { takeExtensionsNotice } from "./extensions-notice.js";

const packageManifest = createRequire(import.meta.url)("../package.json") as { version?: unknown };
const currentVersion = typeof packageManifest.version === "string" ? packageManifest.version : undefined;

const effectiveCurrentVersion = process.env["LITCODEX_CURRENT_VERSION"] ?? currentVersion;
/** The plugin folder this hook runs from; the updater keeps it only when it is a versioned Codex cache folder. */
const pluginRoot = fileURLToPath(new URL("../../../", import.meta.url)).replace(/[\\/]+$/u, "");

const command = process.argv[2];
const subcommand = process.argv[3];

if (command === "hook" && subcommand === "session-start") {
	await runSessionStartHook();
} else if (command === "run-management") {
	runManagementCommand();
} else {
	process.stderr.write("Usage: litcodex-auto-update hook session-start | run-management [options]\n");
	process.exitCode = 1;
}

async function runSessionStartHook(): Promise<void> {
	const raw = await readStdin();
	const parsed = parseJson(raw);
	if (!isSessionStartPayload(parsed)) return;
	const result = runForegroundAutoUpdate({
		source: "session-start",
		currentVersion: effectiveCurrentVersion,
		...(process.env["LITCODEX_INSTALL_FLOW"] === "marketplace" ? { installFlow: "marketplace" as const } : {}),
		cwd: parsed.cwd,
		env: process.env,
		keepPluginRoot: pluginRoot,
	});
	writeLifecycleResult(result, "SessionStart", takeExtensionsNotice(process.env));
}

function runManagementCommand(): void {
	const current = option("current-version") ?? effectiveCurrentVersion;
	const latest = option("latest-version");
	const argv = parseArgv(option("argv-json"));
	const result = runForegroundAutoUpdate({
		source: "management-command",
		currentVersion: current,
		...(process.env["LITCODEX_INSTALL_FLOW"] === "marketplace" ? { installFlow: "marketplace" as const } : {}),
		...(latest === undefined ? {} : { latestVersion: latest }),
		argv,
		typed: argv[0] === "update",
		cwd: process.cwd(),
		env: process.env,
	});
	processStdout.write(`${JSON.stringify(result)}\n`);
	if (result.status === "failed" || result.status === "unknown-state") process.exitCode = 3;
}

/** One JSON line: the update outcome for the model, the one-time extensions notice for the user. */
function writeLifecycleResult(
	result: AutoUpdateResult,
	hookEventName: "SessionStart",
	notice: string | undefined,
): void {
	const reported = result.status === "updated" || result.status === "failed" || result.status === "unknown-state";
	if (!reported) {
		if (notice !== undefined) processStdout.write(`${JSON.stringify({ systemMessage: notice })}\n`);
		return;
	}
	const detail =
		result.status === "updated"
			? `Foreground update barrier applied ${result.packageName}@${result.latestVersion ?? "the latest stable release"} (version + doctor verified). This session keeps ${result.currentVersion ?? "the earlier version"}; the new version takes effect in the next Codex session.`
			: result.status === "unknown-state"
				? `BLOCKED: Foreground update barrier left installation state unknown (${result.reason ?? "rollback failed"}); stop before using this host and run litcodex doctor.`
				: `Foreground update barrier failed (${result.reason ?? "unknown error"}); the current installation was preserved when possible.`;
	processStdout.write(
		`${JSON.stringify({
			...(notice === undefined ? {} : { systemMessage: notice }),
			hookSpecificOutput: { hookEventName, additionalContext: `LitCodex: ${detail}` },
		})}\n`,
	);
	if (result.status === "unknown-state") process.exitCode = 3;
}

function option(name: string): string | undefined {
	const prefix = `--${name}=`;
	const value = process.argv.slice(3).find((arg) => arg.startsWith(prefix));
	return value?.slice(prefix.length);
}

function parseArgv(raw: string | undefined): readonly string[] {
	if (raw === undefined) return [];
	try {
		const parsed: unknown = JSON.parse(raw);
		return Array.isArray(parsed) && parsed.every((item) => typeof item === "string") ? parsed : [];
	} catch {
		return [];
	}
}

function parseJson(raw: string): unknown {
	try {
		return JSON.parse(raw);
	} catch {
		return undefined;
	}
}

function isSessionStartPayload(
	value: unknown,
): value is { readonly hook_event_name: "SessionStart"; readonly cwd: string } {
	return isRecord(value) && value["hook_event_name"] === "SessionStart" && typeof value["cwd"] === "string";
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readStdin(): Promise<string> {
	return new Promise((resolve, reject) => {
		let data = "";
		processStdin.setEncoding("utf8");
		processStdin.on("data", (chunk: string) => {
			data += chunk;
		});
		processStdin.once("error", reject);
		processStdin.once("end", () => resolve(data));
	});
}
