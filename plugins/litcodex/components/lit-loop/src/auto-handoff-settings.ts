// src/auto-handoff-settings.ts — the user-controlled switch for automatic handoff.
//
// On by default at DEFAULT_AUTO_HANDOFF_PERCENT of the context window, so a long conversation saves its
// handoff before it is compacted without anyone setting anything up. The one off switch is the exact prompt
// `lit-handoff auto off` (or `LITCODEX_AUTO_HANDOFF=0`); `lit-handoff auto on <percent> [compact]` (or
// `LITCODEX_AUTO_HANDOFF=1` plus `LITCODEX_AUTO_HANDOFF_PERCENT`) chooses another percent, and
// `lit-handoff auto status` reads the state. `on` without a number reuses the last value the user stored,
// else the default. A percent that is not a whole number from 1 to 99 keeps the feature off and is reported,
// and so does a settings file that cannot be read: the user's choice is unknown, so nothing is assumed.
//
// A user-level default, chosen at install, lives in `<CODEX_HOME>/litcodex/auto-handoff.json` and holds in every
// project. Precedence: environment, then the project setting typed with `lit-handoff auto ...` (an explicit `off`
// included), then that user default, then the product default. A user file that is malformed, too large, a link or
// from another format is ignored with a warning.
//
// Command-set values live in `.litcodex/auto-handoff/settings.json` under the project folder. Plain `on` only
// saves the handoff and reminds the user to compact. When the feature is turned on with `compact`, the same
// percent is written to the PROJECT `.codex/config.toml` as
// `model_post_turn_compact_threshold_percent`, so Codex itself compacts once the turn that saved the
// handoff is over. The key is written inside a marked block and removed again by `off` or plain `on`; a key the user
// wrote by hand is never touched. Codex reads a project's `.codex/config.toml` only when the project is
// trusted in `$CODEX_HOME/config.toml`, so every claim that Codex compacts also checks that trust.

import { randomBytes } from "node:crypto";
import {
	closeSync,
	constants,
	lstatSync,
	mkdirSync,
	openSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmdirSync,
	unlinkSync,
	writeSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, sep } from "node:path";

export const AUTO_HANDOFF_FLAG_ENV = "LITCODEX_AUTO_HANDOFF";
export const AUTO_HANDOFF_PERCENT_ENV = "LITCODEX_AUTO_HANDOFF_PERCENT";
export const AUTO_HANDOFF_DIR = ".litcodex/auto-handoff";
export const AUTO_HANDOFF_SETTINGS_FILE = "settings.json";
/** Chosen below Codex's own automatic compaction point, so the handoff is written before the host compacts. */
export const DEFAULT_AUTO_HANDOFF_PERCENT = 40;
export const HOST_COMPACT_KEY = "model_post_turn_compact_threshold_percent";
export const HOST_COMPACT_BEGIN =
	"# litcodex automatic handoff (managed by `lit-handoff auto`; `lit-handoff auto off` removes it)";

const NO_FOLLOW = constants.O_NOFOLLOW ?? 0;
const MAX_FILE_BYTES = 256 * 1024;

export interface StoredAutoHandoff {
	readonly enabled: boolean;
	readonly percent: number | null;
}

/** `user` is the default chosen at install; it holds in every project that has no setting of its own. */
export type AutoHandoffSource = "default" | "user" | "command" | "environment";

/** The sources nobody typed into this project: a project that only has them is left untouched. */
export const inheritedSource = (source: AutoHandoffSource): boolean => source === "default" || source === "user";

export interface AutoHandoffState {
	/** True only when the feature is on AND has a valid percent. */
	readonly active: boolean;
	/** The percent in force, or null when there is none. */
	readonly percent: number | null;
	/** Where the on/off decision came from. */
	readonly source: AutoHandoffSource;
	/** Plain-language problems the doctor and `status` show. */
	readonly warnings: readonly string[];
}

/** The user-level default: on at a percent, or off for every project. */
export interface UserAutoHandoff {
	readonly enabled: boolean;
	readonly percent: number | null;
}

/** No settings file: the product default. */
const DEFAULT_STORED: StoredAutoHandoff = Object.freeze({ enabled: true, percent: null });
/** A settings file that cannot be read: the user's choice is unknown, so the feature stays off. */
const UNREADABLE_STORED: StoredAutoHandoff = Object.freeze({ enabled: false, percent: null });

/** A whole number from 1 to 99 written as plain digits, else null. */
export function parsePercent(raw: string | undefined): number | null {
	const text = raw?.trim() ?? "";
	if (!/^\d{1,2}$/u.test(text)) return null;
	const value = Number(text);
	return value >= 1 && value <= 99 ? value : null;
}

export function settingsPath(repoRoot: string): string {
	return join(repoRoot, AUTO_HANDOFF_DIR, AUTO_HANDOFF_SETTINGS_FILE);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Read a small regular file; null when missing, a symlink, too large, or unreadable. */
export function readSmallFile(path: string): string | null {
	let fd: number;
	try {
		const stat = lstatSync(path, { throwIfNoEntry: false });
		if (stat === undefined || !stat.isFile() || stat.size > MAX_FILE_BYTES) return null;
		fd = openSync(path, constants.O_RDONLY | NO_FOLLOW);
	} catch {
		return null;
	}
	try {
		return readFileSync(fd, "utf8");
	} catch {
		return null;
	} finally {
		closeSync(fd);
	}
}

/**
 * The stored choice; a missing file reads as the default (on), a malformed or hand-edited one as "off, no percent".
 * `present` is false only when there is no file, which is the one case the user default can fill in.
 */
export function readStoredAutoHandoff(repoRoot: string): {
	stored: StoredAutoHandoff;
	warning: string | null;
	present: boolean;
} {
	if (!isAbsolute(repoRoot)) return { stored: DEFAULT_STORED, warning: null, present: false };
	const raw = readSmallFile(settingsPath(repoRoot));
	if (raw === null) return { stored: DEFAULT_STORED, warning: null, present: false };
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!isRecord(parsed)) throw new Error("not an object");
		const percent = parsed["percent"] === null ? null : parsePercent(String(parsed["percent"]));
		const warning =
			parsed["percent"] !== null && percent === null
				? "The stored percent is not a whole number from 1 to 99 and was ignored."
				: null;
		return { stored: { enabled: parsed["enabled"] === true, percent }, warning, present: true };
	} catch {
		return {
			stored: UNREADABLE_STORED,
			warning: `${AUTO_HANDOFF_DIR}/${AUTO_HANDOFF_SETTINGS_FILE} could not be read, so automatic handoff stays off.`,
			present: true,
		};
	}
}

function shown(raw: string): string {
	const clean = raw.replace(/[^\x20-\x7e]/gu, "?");
	return clean.length > 24 ? `${clean.slice(0, 24)}...` : clean;
}

/**
 * Combine the environment, the project's stored choice and the user default. The environment wins when it is
 * set: `=1` turns the feature on and `=0` turns it off. A project file wins over the user default, an explicit
 * off included; without one the user default decides. The percent comes from the environment variable first, then
 * the project value, then the user default, then the product default. An invalid percent variable keeps the
 * feature off.
 */
export function resolveAutoHandoff(
	env: NodeJS.ProcessEnv,
	stored: StoredAutoHandoff,
	storedWarning: string | null = null,
	layers: { readonly projectFile?: boolean; readonly user?: UserAutoHandoff | null } = {},
): AutoHandoffState {
	const projectFile = layers.projectFile ?? true;
	const user = layers.user ?? null;
	const warnings: string[] = [];
	if (storedWarning !== null) warnings.push(storedWarning);
	const flag = env[AUTO_HANDOFF_FLAG_ENV]?.trim() ?? "";
	if (flag !== "" && flag !== "1" && flag !== "0") {
		warnings.push(`${AUTO_HANDOFF_FLAG_ENV}=${shown(flag)} is not 1 or 0 and was ignored.`);
	}
	const envDecision = flag === "1" ? true : flag === "0" ? false : null;
	const enabled = envDecision ?? (projectFile || user === null ? stored.enabled : user.enabled);

	const rawPercent = env[AUTO_HANDOFF_PERCENT_ENV]?.trim() ?? "";
	const envPercent = rawPercent === "" ? null : parsePercent(rawPercent);
	const envPercentInvalid = rawPercent !== "" && envPercent === null;
	if (envPercentInvalid) {
		warnings.push(
			`${AUTO_HANDOFF_PERCENT_ENV}=${shown(rawPercent)} is not a whole number from 1 to 99, so automatic handoff stays off.`,
		);
	}
	const userPercent = user?.enabled === true ? user.percent : null;
	const fallback = enabled ? (userPercent ?? DEFAULT_AUTO_HANDOFF_PERCENT) : null;
	const percent = envPercentInvalid ? null : (envPercent ?? stored.percent ?? fallback);
	let source: AutoHandoffSource = "command";
	if (envDecision !== null || envPercent !== null) source = "environment";
	else if (!projectFile) source = user === null ? "default" : "user";
	else if (enabled && stored.percent === null) source = userPercent === null ? "default" : "user";
	return { active: enabled && percent !== null, percent, source, warnings };
}

export function loadAutoHandoffState(repoRoot: string, env: NodeJS.ProcessEnv): AutoHandoffState {
	const { stored, warning, present } = readStoredAutoHandoff(repoRoot);
	const { user, warning: userWarning } = readUserAutoHandoff(env);
	const state = resolveAutoHandoff(env, stored, warning, { projectFile: present, user });
	return userWarning === null ? state : { ...state, warnings: [...state.warnings, userWarning] };
}

// ── Safe small-file writes ───────────────────────────────────────────────────

/**
 * True when no existing component of `target` below `root` is a symlink, so a write or delete cannot be
 * redirected out of the project. Components that do not exist yet are fine; `root` itself is trusted.
 */
function clearOfSymlinks(root: string, target: string): boolean {
	const below = relative(root, target);
	if (below === "" || below === ".." || below.startsWith(`..${sep}`) || isAbsolute(below)) return false;
	let current = root;
	try {
		for (const part of below.split(sep)) {
			current = join(current, part);
			const stat = lstatSync(current, { throwIfNoEntry: false });
			if (stat === undefined) return true;
			if (stat.isSymbolicLink()) return false;
		}
		return true;
	} catch {
		return false;
	}
}

function ensureDir(dir: string): boolean {
	try {
		const stat = lstatSync(dir, { throwIfNoEntry: false });
		if (stat === undefined) {
			mkdirSync(dir, { recursive: true });
			return true;
		}
		return stat.isDirectory();
	} catch {
		return false;
	}
}

/** On Windows a rename over a file a scanner holds open fails for a moment (EPERM, EACCES, EBUSY); it is tried again. */
function renameRetrying(from: string, to: string): void {
	for (let attempt = 0; ; attempt += 1) {
		try {
			renameSync(from, to);
			return;
		} catch (error) {
			const code = (error as NodeJS.ErrnoException).code ?? "";
			if (process.platform !== "win32" || attempt >= 20 || !["EPERM", "EACCES", "EBUSY"].includes(code)) throw error;
			Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
		}
	}
}

/** Atomic write that refuses to go through a symlink (in any component below `root`) or replace anything but a regular file. */
export function writeSmallFile(path: string, text: string, root: string): boolean {
	if (!clearOfSymlinks(root, path) || !ensureDir(dirname(path))) return false;
	const tmp = `${path}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
	try {
		const existing = lstatSync(path, { throwIfNoEntry: false });
		if (existing !== undefined && !existing.isFile()) return false;
		const fd = openSync(tmp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | NO_FOLLOW, 0o644);
		try {
			writeSync(fd, text);
		} finally {
			closeSync(fd);
		}
		renameRetrying(tmp, path);
		return true;
	} catch {
		try {
			unlinkSync(tmp);
		} catch {
			// nothing was created
		}
		return false;
	}
}

export function writeStoredAutoHandoff(repoRoot: string, stored: StoredAutoHandoff): boolean {
	return writeSmallFile(settingsPath(repoRoot), `${JSON.stringify({ version: 1, ...stored })}\n`, repoRoot);
}

// ── The user-level default ───────────────────────────────────────────────────

const USER_FILE = join("litcodex", "auto-handoff.json");

/** `<CODEX_HOME>/litcodex/auto-handoff.json`: the default percent for every project. */
export function userSettingsPath(env: NodeJS.ProcessEnv): string {
	return join(codexHomeDir(env), USER_FILE);
}

/**
 * The saved user default. A missing file is `{ user: null }` with no warning. A file that is a link, sits behind a
 * link, is too large, is not JSON or does not have the exact shape is ignored with one warning, so the product
 * default applies.
 */
export function readUserAutoHandoff(env: NodeJS.ProcessEnv): { user: UserAutoHandoff | null; warning: string | null } {
	const path = userSettingsPath(env);
	let present: boolean;
	try {
		present = lstatSync(path, { throwIfNoEntry: false }) !== undefined;
	} catch {
		present = true;
	}
	if (!present) return { user: null, warning: null };
	const ignored = {
		user: null,
		warning: `${USER_FILE.replace(sep, "/")} in your Codex home could not be read and was ignored, so the default applies.`,
	};
	const raw = clearOfSymlinks(codexHomeDir(env), path) ? readSmallFile(path) : null;
	if (raw === null) return ignored;
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!isRecord(parsed) || parsed["version"] !== 1 || typeof parsed["enabled"] !== "boolean") return ignored;
		const percent = parsed["percent"];
		if (percent === null) return { user: { enabled: parsed["enabled"], percent: null }, warning: null };
		const valid = typeof percent === "number" ? parsePercent(String(percent)) : null;
		return valid === null ? ignored : { user: { enabled: parsed["enabled"], percent: valid }, warning: null };
	} catch {
		return ignored;
	}
}

/** Save the user default atomically. False, with nothing written, when a link or a folder is in the way. */
export function writeUserAutoHandoff(env: NodeJS.ProcessEnv, user: UserAutoHandoff): boolean {
	const percent = user.enabled ? user.percent : null;
	return writeSmallFile(
		userSettingsPath(env),
		`${JSON.stringify({ version: 1, enabled: user.enabled, percent })}\n`,
		codexHomeDir(env),
	);
}

/** Forget the user default; a link, a folder or a missing file stays as it is. Never throws. */
export function removeUserAutoHandoff(env: NodeJS.ProcessEnv): void {
	const path = userSettingsPath(env);
	try {
		if (clearOfSymlinks(codexHomeDir(env), path) && lstatSync(path, { throwIfNoEntry: false })?.isFile() === true) {
			unlinkSync(path);
		}
	} catch {
		// nothing was saved
	}
}

// ── Project config: Codex compacts after the handoff turn ────────────────────

const KEY_LINE = new RegExp(`^\\s*${HOST_COMPACT_KEY}\\s*=\\s*(\\d+)\\s*(?:#.*)?$`, "u");

export function projectConfigPath(repoRoot: string): string {
	return join(repoRoot, ".codex", "config.toml");
}

export type ProjectCompaction =
	| { readonly kind: "managed"; readonly percent: number }
	| { readonly kind: "user-set"; readonly percent: number }
	| { readonly kind: "absent" };

/** What the project's `.codex/config.toml` says about compacting after a turn. */
export function readProjectCompaction(repoRoot: string): ProjectCompaction {
	const raw = readSmallFile(projectConfigPath(repoRoot));
	if (raw === null) return { kind: "absent" };
	const lines = raw.split(/\r?\n/u);
	for (let index = 0; index < lines.length; index += 1) {
		const match = KEY_LINE.exec(lines[index] ?? "");
		if (match?.[1] === undefined) continue;
		const percent = Number(match[1]);
		return lines[index - 1] === HOST_COMPACT_BEGIN ? { kind: "managed", percent } : { kind: "user-set", percent };
	}
	return { kind: "absent" };
}

function codexHomeDir(env: NodeJS.ProcessEnv): string {
	const fromEnv = env["CODEX_HOME"]?.trim() ?? "";
	return fromEnv === "" ? join(homedir(), ".codex") : fromEnv;
}

/** The project path a `[projects."<path>"]` table header names, else null. */
function projectOfHeader(header: string): string | null {
	const match = /^\s*projects\s*\.\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)')\s*$/u.exec(header);
	if (match === null) return null;
	return match[1] !== undefined ? match[1].replace(/\\(["\\])/gu, "$1") : (match[2] ?? null);
}

/**
 * True when `$CODEX_HOME/config.toml` marks this project trusted. Codex ignores a project's own
 * `.codex/config.toml` until then, so an untrusted project never gets the compaction setting applied.
 */
export function projectTrusted(repoRoot: string, env: NodeJS.ProcessEnv): boolean {
	const raw = readSmallFile(join(codexHomeDir(env), "config.toml"));
	if (raw === null) return false;
	const wanted = new Set([repoRoot]);
	try {
		wanted.add(realpathSync(repoRoot));
	} catch {
		// the plain path is enough
	}
	let current: string | null = null;
	for (const line of raw.split(/\r?\n/u)) {
		const header = /^\s*\[(.*)\]\s*(?:#.*)?$/u.exec(line);
		if (header?.[1] !== undefined) {
			current = projectOfHeader(header[1]);
			continue;
		}
		if (current !== null && wanted.has(current) && /^\s*trust_level\s*=\s*["']trusted["']\s*(?:#.*)?$/u.test(line)) {
			return true;
		}
	}
	return false;
}

/** True when Codex itself will compact once a turn ends with usage at or above `percent`. */
export function hostCompactsAt(repoRoot: string, percent: number, env: NodeJS.ProcessEnv): boolean {
	const current = readProjectCompaction(repoRoot);
	return current.kind !== "absent" && current.percent <= percent && projectTrusted(repoRoot, env);
}

export type ProjectConfigResult = "written" | "unchanged-user-key" | "failed" | "removed" | "nothing-to-remove";

/** Write (or update) the marked block. A key the user wrote by hand stays as it is. */
export function writeProjectCompaction(repoRoot: string, percent: number): ProjectConfigResult {
	const path = projectConfigPath(repoRoot);
	if (!clearOfSymlinks(repoRoot, path)) return "failed";
	const stat = lstatSync(path, { throwIfNoEntry: false });
	if (stat !== undefined && !stat.isFile()) return "failed";
	const raw = stat === undefined ? "" : readSmallFile(path);
	if (raw === null) return "failed";
	const current = readProjectCompaction(repoRoot);
	if (current.kind === "user-set") return "unchanged-user-key";
	const block = `${HOST_COMPACT_BEGIN}\n${HOST_COMPACT_KEY} = ${percent}\n`;
	if (current.kind === "managed") {
		const lines = raw.split("\n");
		const at = lines.findIndex((line) => KEY_LINE.test(line.replace(/\r$/u, "")));
		lines[at] = `${HOST_COMPACT_KEY} = ${percent}`;
		return writeSmallFile(path, lines.join("\n"), repoRoot) ? "written" : "failed";
	}
	return writeSmallFile(path, raw === "" ? block : `${block}\n${raw}`, repoRoot) ? "written" : "failed";
}

/** Remove only the marked block; delete the file (and an empty `.codex`) when nothing else is left. */
export function removeProjectCompaction(repoRoot: string): ProjectConfigResult {
	const path = projectConfigPath(repoRoot);
	if (readProjectCompaction(repoRoot).kind !== "managed") return "nothing-to-remove";
	if (!clearOfSymlinks(repoRoot, path)) return "failed";
	const raw = readSmallFile(path);
	if (raw === null) return "failed";
	const lines = raw.split("\n");
	const at = lines.findIndex((line) => line.replace(/\r$/u, "") === HOST_COMPACT_BEGIN);
	if (at < 0) return "nothing-to-remove";
	lines.splice(at, 2);
	if (lines[at] === "" && (at === 0 || lines[at - 1] === "")) lines.splice(at, 1);
	const rest = lines.join("\n");
	if (rest.trim() === "") {
		try {
			unlinkSync(path);
			try {
				rmdirSync(dirname(path));
			} catch {
				// other files live there
			}
			return "removed";
		} catch {
			return "failed";
		}
	}
	return writeSmallFile(path, rest, repoRoot) ? "removed" : "failed";
}

/**
 * Remove the managed block when the feature is effectively off, however it got there: `lit-handoff auto
 * off`, `LITCODEX_AUTO_HANDOFF=0`, or a percent that is not valid. A deleted settings file puts the feature
 * back on its default percent, which the block no longer matches, so it goes too. Without this the block
 * outlives the switch and Codex keeps compacting at that percent with no handoff. Only the marked
 * block goes; a key the user wrote by hand is never touched. Never throws.
 */
export function clearManagedCompactionWhenOff(repoRoot: string, env: NodeJS.ProcessEnv): ProjectConfigResult {
	try {
		if (!isAbsolute(repoRoot)) return "nothing-to-remove";
		const state = loadAutoHandoffState(repoRoot, env);
		if (state.active && !inheritedSource(state.source)) return "nothing-to-remove";
		return removeProjectCompaction(repoRoot);
	} catch {
		return "failed";
	}
}

// ── The `lit-handoff auto ...` prompt route ──────────────────────────────────

export type AutoHandoffRoute =
	| { readonly action: "on"; readonly argument: string | null; readonly compact?: boolean }
	| { readonly action: "off" }
	| { readonly action: "status" }
	| { readonly action: "usage" };

/** Only the complete prompt `lit-handoff auto ...` (case-insensitive, edge whitespace allowed) is a route. */
export function parseAutoHandoffRoute(prompt: string): AutoHandoffRoute | null {
	const match = /^\s*lit-handoff\s+auto(?:\s+(.*?))?\s*$/isu.exec(prompt);
	if (match === null) return null;
	const words = (match[1] ?? "").split(/\s+/u).filter(Boolean);
	const verb = words[0]?.toLowerCase();
	if (verb === "on" && words.length <= 3) {
		const compact = words.at(-1)?.toLowerCase() === "compact" && words.length >= 2;
		const rest = compact ? words.slice(1, -1) : words.slice(1);
		if (rest.length <= 1) return { action: "on", argument: rest[0] ?? null, ...(compact ? { compact: true } : {}) };
	}
	if (verb === "off" && words.length === 1) return { action: "off" };
	if (verb === "status" && words.length === 1) return { action: "status" };
	return { action: "usage" };
}

const USAGE =
	"Usage: lit-handoff auto on <percent from 1 to 99> [compact] | lit-handoff auto off | lit-handoff auto status";

/** Sentence describing how the conversation gets compacted once the handoff is saved. */
function compactionSentence(repoRoot: string, percent: number, env: NodeJS.ProcessEnv): string {
	return hostCompactsAt(repoRoot, percent, env)
		? "Codex compacts the conversation as soon as the turn that saved the handoff ends."
		: "After the handoff is saved you will be asked to run /compact yourself.";
}

/**
 * What happens to a start-work run or lit-loop goal at the handoff, with the host limit as its reason. The doctor
 * prints a short form of it, kept in the installer because the installer never imports hook code.
 */
export const RUN_RESUME_NOTE =
	"During a start-work run or lit-loop goal the handoff turn goes on with the work; when Codex compacts inside that turn the run reloads the handoff and continues by itself, but after a compaction between turns (/compact) it waits for your next prompt, because Codex hooks cannot send a prompt or ask Codex to compact.";

const SOURCE_WORDS: Readonly<Record<AutoHandoffSource, string>> = {
	environment: "set by environment variables",
	default: "default",
	user: "your default for every project",
	command: "set by command",
};

export function describeAutoHandoff(repoRoot: string, state: AutoHandoffState, env: NodeJS.ProcessEnv): string {
	const lines: string[] = [];
	if (state.active && state.percent !== null) {
		lines.push(`Automatic handoff is ON at ${state.percent}% (${SOURCE_WORDS[state.source]}).`);
		if (inheritedSource(state.source)) lines.push('Run "lit-handoff auto off" to turn it off in this project.');
		lines.push(compactionSentence(repoRoot, state.percent, env));
		lines.push(RUN_RESUME_NOTE);
	} else {
		lines.push(
			state.source === "user" ? `Automatic handoff is OFF (${SOURCE_WORDS.user}).` : "Automatic handoff is OFF.",
		);
		if (state.percent !== null)
			lines.push(`Your last percent is ${state.percent}%; "lit-handoff auto on" turns it back on with that value.`);
	}
	for (const warning of state.warnings) lines.push(`Warning: ${warning}`);
	return lines.join(" ");
}

/** Apply a parsed route and return the one message the user sees. Never throws. */
export function applyAutoHandoffRoute(repoRoot: string, env: NodeJS.ProcessEnv, route: AutoHandoffRoute): string {
	try {
		if (route.action === "usage") return USAGE;
		const { stored } = readStoredAutoHandoff(repoRoot);
		if (route.action === "status") {
			clearManagedCompactionWhenOff(repoRoot, env);
			return describeAutoHandoff(repoRoot, loadAutoHandoffState(repoRoot, env), env);
		}
		const envNote =
			(env[AUTO_HANDOFF_FLAG_ENV]?.trim() ?? "") === ""
				? ""
				: ` ${AUTO_HANDOFF_FLAG_ENV} is set in the environment and takes priority over this command.`;
		if (route.action === "off") {
			if (!writeStoredAutoHandoff(repoRoot, { enabled: false, percent: stored.percent })) {
				return "Automatic handoff could not save its setting (the project folder is not writable), so nothing changed.";
			}
			removeProjectCompaction(repoRoot);
			const kept = stored.percent === null ? "" : ` Your last percent (${stored.percent}%) is kept for next time.`;
			return `Automatic handoff is OFF.${kept}${envNote}`;
		}
		const percent =
			route.argument === null
				? (stored.percent ?? readUserAutoHandoff(env).user?.percent ?? DEFAULT_AUTO_HANDOFF_PERCENT)
				: parsePercent(route.argument);
		if (percent === null)
			return `"${shown(route.argument ?? "")}" is not a whole number from 1 to 99. Nothing changed.`;
		if (!writeStoredAutoHandoff(repoRoot, { enabled: true, percent })) {
			return "Automatic handoff could not save its setting (the project folder is not writable), so nothing changed.";
		}
		// Only `on <percent> compact` asks Codex to compact by itself; plain `on` saves the handoff and reminds the user.
		if (route.compact !== true) {
			removeProjectCompaction(repoRoot);
			return `Automatic handoff is ON at ${percent}%. When a conversation reaches ${percent}% of the context window, Codex is asked to save a handoff. After the handoff is saved you will be asked to run /compact yourself ("lit-handoff auto on ${percent} compact" lets Codex compact by itself).${envNote}`;
		}
		const config = writeProjectCompaction(repoRoot, percent);
		const untrusted =
			config === "written" && !projectTrusted(repoRoot, env)
				? "Codex reads the project .codex/config.toml only after you trust this project, so until then you will be asked to run /compact yourself."
				: "";
		const asked =
			config === "unchanged-user-key"
				? ` Your project .codex/config.toml already sets ${HOST_COMPACT_KEY}, so it was left as it is.`
				: config === "failed"
					? " The project .codex/config.toml could not be updated, so you will be asked to run /compact yourself."
					: "";
		return `Automatic handoff is ON at ${percent}%. When a conversation reaches ${percent}% of the context window, Codex is asked to save a handoff. ${untrusted === "" ? compactionSentence(repoRoot, percent, env) : untrusted}${asked}${envNote}`;
	} catch {
		return "Automatic handoff hit an unexpected error and changed nothing.";
	}
}
