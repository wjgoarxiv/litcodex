// `litcodex tern install|remove|status`: the LIT card and status line inside Tern's Codex chats, and their one y/N question.
//
// Tern draws a Codex chat in its own window, so the LIT card and footer do not appear there. The plugin in
// `plugins/litcodex/tern/` draws it from the small files the hooks leave (lit-loop's tern-pane.ts). A Tern plugin
// runs with all of the user's rights, so it goes in only on a yes, through Tern's own `tern plugin install`, and no Tern
// setting is touched. The digests of what went in are kept in ~/.litcodex/tern-bar.json once Tern reports success; only a
// copy that still matches them is replaced or removed. A plugin of the same name that is not ours, a linked one, or a
// copy the user changed stays, and its place is named.
//
// A phone connected to this computer runs none of its plugins, but Tern hands it their style files. So a second small
// plugin, `plugins/litcodex/tern-phone/`, carries the cards there. Its style file is a link to a sheet beside the pane
// files, because Tern starts every plugin again when a file in its own folder changes.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	accessSync,
	constants,
	cpSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	readlinkSync,
	renameSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, isAbsolute, join, win32 } from "node:path";
import { resolveCodexHome } from "./codex.js";
import type { ExtensionsPrompt } from "./extensions.js";
import { extensionsNoticePath } from "./extensions-notice.js";
import type { OfferQuestion } from "./extensions-offer.js";
import { CardAbort } from "./install-cards.js";
import { managedMarketplaceRoot } from "./marketplace.js";
import { resolveBundledMarketplaceSource } from "./package-root.js";
import { findWindowsTern, type WindowsDeps, type WindowsTern } from "./tern-windows.js";

const PACKAGE_VERSION = (createRequire(import.meta.url)("../../package.json") as { version: string }).version;
const PLUGIN_ID = "litcodex";
const PHONE_ID = "litcodex-phone";
const PHONE_SHEET = "phone.css";
const PLUGIN_DIR = join("plugins", "litcodex", "tern");
const APP_PROGRAM = join("Applications", "Tern.app", "Contents", "MacOS", "tern");
/** Tern waits up to 60 s for its running copy to load a changed plugin. */
const TERN_TIMEOUT_MS = 90_000;
/** Naming its folder is quick for Tern; another program of that name may be a server that never ends. */
const FOLDER_TIMEOUT_MS = 10_000;
const USAGE = "Usage: litcodex tern install|remove [--yes] | litcodex tern status";
const ADD_LATER = "`litcodex tern install`";

/** Seams for tests: the plugin's source folder, with the phone's beside it as `<source>-phone`, the Mac app's own command, and the system. */
export interface TernDeps {
	readonly source?: string;
	readonly app?: string;
	readonly platform?: NodeJS.Platform;
	readonly windows?: WindowsDeps;
}

type Files = Readonly<Record<string, string>>;

interface BarRecord {
	/** Digests of the installed copy, absent when LitCodex has none in Tern. */
	readonly files?: Files;
	/** The same for the phone's plugin, absent where it could not go in. */
	readonly phone?: Files;
	/** The same for the copy in Tern for Windows, when LitCodex lives in WSL. */
	readonly windows?: Files;
	/** The user said no, or took the line out: updates do not ask again. */
	readonly declined?: boolean;
}

/** A plugin with our id that LitCodex must leave alone. */
interface Theirs {
	readonly kind: "theirs";
	readonly path: string;
	readonly why: string;
}

type Place =
	| { readonly kind: "absent"; readonly path: string }
	| { readonly kind: "ours"; readonly path: string }
	| Theirs;

export function ternBarRecordPath(env: NodeJS.ProcessEnv): string {
	return join(dirname(extensionsNoticePath(env)), "tern-bar.json");
}

function readRecord(env: NodeJS.ProcessEnv): BarRecord {
	try {
		const record: unknown = JSON.parse(readFileSync(ternBarRecordPath(env), "utf8"));
		return typeof record === "object" && record !== null ? (record as BarRecord) : {};
	} catch {
		return {};
	}
}

function writeRecord(env: NodeJS.ProcessEnv, record: BarRecord): void {
	const path = ternBarRecordPath(env);
	mkdirSync(dirname(path), { recursive: true });
	const temporary = `${path}.tmp-${process.pid}`;
	writeFileSync(temporary, `${JSON.stringify({ schemaVersion: 1, ...record })}\n`);
	renameSync(temporary, path);
}

/**
 * The files that may be Tern's command: on PATH, then where Tern installs itself on this system. Starts no program.
 * Windows has no file named plain `tern`: `tern.exe` is Tern, and `tern.com` starts it from a console.
 */
export function ternFiles(env: NodeJS.ProcessEnv, deps: TernDeps = {}): string[] {
	const platform = deps.platform ?? process.platform;
	const windows = platform === "win32";
	const names = windows ? ["tern.exe", "tern.com"] : ["tern"];
	// Windows spells it `Path`, and a copy of its environment does not look past the case.
	const onPath = (env["PATH"] ?? (windows ? env["Path"] : undefined) ?? "").split(windows ? ";" : delimiter);
	const home = env["HOME"]?.trim() || homedir();
	const local = env["LOCALAPPDATA"] ?? join(homedir(), "AppData", "Local");
	const own = windows
		? names.map((name) => join(local, "Programs", "Tern", name))
		: platform === "darwin"
			? [deps.app ?? join("/", APP_PROGRAM), join(home, APP_PROGRAM)]
			: [join(home, ".local", "bin", "tern"), join(home, ".local", "share", "tern", "build", "tern")];
	const paths = onPath.filter((dir) => dir !== "").flatMap((dir) => names.map((name) => join(dir, name)));
	return [...new Set([...paths, ...own])].filter((path) => {
		try {
			accessSync(path, constants.X_OK);
			return statSync(path).isFile();
		} catch {
			return false;
		}
	});
}

/** Tern's command: the first of its files that names a plugins folder, which another program called tern does not. */
function findTern(env: NodeJS.ProcessEnv, deps: TernDeps): string | null {
	for (const path of ternFiles(env, deps)) {
		try {
			const { dir } = JSON.parse(runTern(path, env, ["dir", "--json"], FOLDER_TIMEOUT_MS)) as { dir?: unknown };
			if (typeof dir === "string" && isAbsolute(dir)) return path;
		} catch {
			// Not Tern.
		}
	}
	return null;
}

/**
 * What Tern gets to read. An update in the background passes on a short list of names without these two folders, and
 * Tern on Windows then names no plugins folder, so the old card stayed there without a word.
 */
export function ternEnvironment(
	env: NodeJS.ProcessEnv,
	platform: NodeJS.Platform = process.platform,
	home: string = homedir(),
): NodeJS.ProcessEnv {
	if (platform !== "win32") return env;
	return {
		...env,
		APPDATA: env["APPDATA"] || win32.join(home, "AppData", "Roaming"),
		LOCALAPPDATA: env["LOCALAPPDATA"] || win32.join(home, "AppData", "Local"),
	};
}

function runTern(
	tern: string,
	env: NodeJS.ProcessEnv,
	args: readonly string[],
	timeout = TERN_TIMEOUT_MS,
	cwd?: string,
): string {
	const result = spawnSync(tern, ["plugin", ...args], { cwd, env: ternEnvironment(env), encoding: "utf8", timeout });
	if (result.error === undefined && result.status === 0) return result.stdout;
	const said = `${result.stderr ?? ""}`.trim() || result.error?.message || `exit ${result.status ?? "by signal"}`;
	throw new Error(`Tern did not do it: ${said}`);
}

const linkTo = (target: string): string => `link to ${target}`;

/** Digest of every file below `dir` by its path, and where a link goes; null when anything else is there. */
function digests(dir: string): Files | null {
	const files: Record<string, string> = {};
	for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
		if (entry.isDirectory()) continue;
		const path = join(entry.parentPath, entry.name);
		const name = path.slice(dir.length + 1);
		if (entry.isSymbolicLink()) files[name] = linkTo(readlinkSync(path));
		else if (entry.isFile()) files[name] = createHash("sha256").update(readFileSync(path)).digest("hex");
		else return null;
	}
	return files;
}

const sameFiles = (a: Files | null, b: Files | undefined): boolean =>
	a !== null &&
	b !== undefined &&
	Object.keys(a).length === Object.keys(b).length &&
	Object.entries(a).every(([path, digest]) => b[path] === digest);

function pluginId(dir: string): string | null {
	try {
		return /^\s*id\s*=\s*["']([^"']+)["']/mu.exec(readFileSync(join(dir, "plugin.toml"), "utf8"))?.[1] ?? null;
	} catch {
		return null;
	}
}

/** Where a plugin with our id stands in Tern's plugins folder, and whether it is the copy with the recorded `files`. */
function findPlace(tern: string, env: NodeJS.ProcessEnv, id = PLUGIN_ID, files = readRecord(env).files): Place {
	const { dir } = JSON.parse(runTern(tern, env, ["dir", "--json"])) as { dir: string };
	return placeIn(dir, id, files);
}

function placeIn(dir: string, id: string, files: Files | undefined): Place {
	const own = join(dir, id);
	let names: string[] = [];
	try {
		names = readdirSync(dir).sort();
	} catch {
		// Tern has no plugins folder yet.
	}
	for (const name of names) {
		const path = join(dir, name);
		if (name.endsWith(".path") && lstatSync(path).isFile()) {
			const target = readFileSync(path, "utf8").trim();
			if (name === `${id}.path` || pluginId(target) === id)
				return { kind: "theirs", path: target, why: "a plugin you linked" };
		} else if (path !== own && pluginId(path) === id) {
			return { kind: "theirs", path, why: "a plugin of the same name that LitCodex did not install" };
		}
	}
	const stat = lstatSync(own, { throwIfNoEntry: false });
	if (stat === undefined) return { kind: "absent", path: own };
	if (stat.isSymbolicLink()) return { kind: "theirs", path: own, why: "a plugin you linked" };
	if (stat.isDirectory() && sameFiles(digests(own), files)) return { kind: "ours", path: own };
	const why =
		files === undefined ? "a plugin of the same name that LitCodex did not install" : "a copy that was changed";
	return { kind: "theirs", path: own, why };
}

const keptLine = (place: Theirs): string =>
	`Tern already has ${place.why} at ${place.path}. LitCodex left it as it is; move it away first if you want LitCodex's own.\n`;

/** Run `use` on a temporary copy of one of the two plugins, with a `config.json` where `config` is given. */
function withCopy<Value>(
	env: NodeJS.ProcessEnv,
	deps: TernDeps,
	id: string,
	config: object | null,
	use: (copy: string) => Value,
): Value {
	const installed = join(managedMarketplaceRoot(resolveCodexHome(env)), PLUGIN_DIR);
	const suffix = id.slice(PLUGIN_ID.length);
	// A release from before the phone's plugin has only the first one, and the two have to be of one release.
	const whole = pluginId(installed) === PLUGIN_ID && pluginId(`${installed}-phone`) === PHONE_ID;
	const bundled = deps.source === undefined && !whole ? resolveBundledMarketplaceSource() : null;
	const work = mkdtempSync(join(tmpdir(), "litcodex-tern-"));
	try {
		const copy = join(work, id);
		const source = deps.source ?? (bundled === null ? installed : join(bundled.root, PLUGIN_DIR));
		cpSync(source + suffix, copy, { recursive: true });
		if (config !== null) writeFileSync(join(copy, "config.json"), `${JSON.stringify(config)}\n`);
		return use(copy);
	} finally {
		rmSync(work, { recursive: true, force: true });
		bundled?.cleanup();
	}
}

const panesFolder = (env: NodeJS.ProcessEnv): string => join(resolveCodexHome(env), "litcodex", "tern");

/**
 * Put the phone's plugin into Tern, over our own copy only. Its digests, or undefined where it cannot go in: the card on
 * this computer does not depend on it.
 */
function putPhoneIn(
	tern: string,
	env: NodeJS.ProcessEnv,
	deps: TernDeps,
	panes: string,
	recorded: Files | undefined,
): Files | undefined {
	let place: Place | undefined;
	try {
		place = findPlace(tern, env, PHONE_ID, recorded);
		if (place.kind === "theirs") return undefined;
		const { kind, path } = place;
		return withCopy(env, deps, PHONE_ID, null, (copy) => {
			const sheet = join(panes, PHONE_SHEET);
			const files = { ...digests(copy), [PHONE_SHEET]: linkTo(sheet) };
			if (kind === "ours" && sameFiles(files, recorded)) return recorded;
			runTern(tern, env, ["install", copy, ...(kind === "ours" ? ["--force"] : [])]);
			mkdirSync(panes, { recursive: true, mode: 0o700 });
			writeFileSync(sheet, readFileSync(join(copy, PHONE_SHEET)), { mode: 0o600 });
			// Tern copied what stands there; the link takes its place.
			rmSync(join(path, PHONE_SHEET));
			symlinkSync(sheet, join(path, PHONE_SHEET));
			return files;
		});
	} catch {
		if (place !== undefined && place.kind !== "theirs") takePhoneOut(tern, env, place.path);
		return undefined;
	}
}

function takePhoneOut(tern: string, env: NodeJS.ProcessEnv, path: string): void {
	try {
		if (lstatSync(path, { throwIfNoEntry: false }) !== undefined) runTern(tern, env, ["remove", PHONE_ID]);
	} catch {
		// Without the first plugin it draws nothing.
	}
}

/** Put the plugin into Tern, over our own copy only. False when that very copy is already there. */
function putIn(tern: string, env: NodeJS.ProcessEnv, deps: TernDeps, place: Place, panes: string): boolean {
	const before = readRecord(env);
	const phone = putPhoneIn(tern, env, deps, panes, before.phone);
	const config = {
		dir: panes,
		version: PACKAGE_VERSION,
		...(phone === undefined ? {} : { phone: join(panes, PHONE_SHEET), tern }),
	};
	return withCopy(env, deps, PLUGIN_ID, config, (copy) => {
		const files = digests(copy) ?? {};
		const current = place.kind === "ours" && sameFiles(files, before.files);
		if (current && phone === before.phone) return false;
		if (!current) {
			try {
				runTern(tern, env, ["install", copy, ...(place.kind === "ours" ? ["--force"] : [])]);
			} catch (error) {
				if (phone !== undefined && place.kind === "absent")
					takePhoneOut(tern, env, join(place.path, "..", PHONE_ID));
				throw error;
			}
		}
		writeRecord(env, {
			files,
			...(phone === undefined ? {} : { phone }),
			...(before.windows === undefined ? {} : { windows: before.windows }),
		});
		return true;
	});
}

/** Take our own copies out of Tern. */
function takeOut(tern: string, env: NodeJS.ProcessEnv): void {
	const phone = findPlace(tern, env, PHONE_ID, readRecord(env).phone);
	if (phone.kind === "ours") runTern(tern, env, ["remove", PHONE_ID]);
	runTern(tern, env, ["remove", PLUGIN_ID]);
}

/** The copy in Tern for Windows, or null when this is not WSL or there is no such Tern. */
function windowsPlace(
	env: NodeJS.ProcessEnv,
	deps: TernDeps,
): { readonly tern: WindowsTern; readonly place: Place } | null {
	const tern = findWindowsTern(env, deps.windows);
	return tern && { tern, place: placeIn(tern.plugins, PLUGIN_ID, readRecord(env).windows) };
}

const windowsKept = (place: Theirs): string => keptLine(place).replace("Tern already", "Tern for Windows already");

/**
 * In WSL the yes for Tern counts for Tern for Windows as well, because its window is the one that shows the chats. The line
 * to show, or "" when nothing changed. A copy that was taken out there comes back only when it is `asked` for. The phone's
 * plugin needs a link into WSL and stays out.
 */
function putInWindows(env: NodeJS.ProcessEnv, deps: TernDeps, panes: string, asked: boolean): string {
	const found = windowsPlace(env, deps);
	if (found === null) return "";
	const { tern, place } = found;
	const recorded = readRecord(env).windows;
	if (place.kind === "theirs") return windowsKept(place);
	if (place.kind === "absent" && recorded !== undefined && !asked) return "";
	try {
		mkdirSync(panes, { recursive: true, mode: 0o700 });
		const config = { dir: tern.toWindows(panes), version: PACKAGE_VERSION, wsl: true };
		return withCopy(env, deps, PLUGIN_ID, config, (copy) => {
			const files = digests(copy) ?? {};
			if (place.kind === "ours" && sameFiles(files, recorded)) return "";
			const args = ["install", tern.toWindows(copy), ...(place.kind === "ours" ? ["--force"] : [])];
			runTern(tern.command, env, args, TERN_TIMEOUT_MS, tern.cwd);
			if (!sameFiles(digests(place.path), files)) throw new Error("Tern did not keep the files as they were.");
			writeRecord(env, { ...readRecord(env), windows: files });
			return "The LIT card is in Tern for Windows too. WSL tabs you open from now on show it.\n";
		});
	} catch (error) {
		return `The LIT card is not in Tern for Windows. ${(error as Error).message} Try again with ${ADD_LATER}.\n`;
	}
}

/** Take our own copy out of Tern for Windows: the line to show, or "" when there was none. */
function takeOutOfWindows(env: NodeJS.ProcessEnv, deps: TernDeps): string {
	const found = readRecord(env).windows === undefined ? null : windowsPlace(env, deps);
	if (found === null || found.place.kind === "absent") return "";
	if (found.place.kind === "theirs") return windowsKept(found.place);
	try {
		runTern(found.tern.command, env, ["remove", PLUGIN_ID], TERN_TIMEOUT_MS, found.tern.cwd);
		return "The LIT card is out of Tern for Windows too.\n";
	} catch (error) {
		return `The LIT card stays in Tern for Windows. ${(error as Error).message}\n`;
	}
}

const NO_TERN =
	"LitCodex did not find Tern on this computer, neither on PATH nor where Tern installs itself, so there is nothing to do.\n";
const WHERE = "Open Codex chats show it from their next message on.";
/** The question speaks of a phone, so a card that went in without that part says so. */
const phoneNote = (env: NodeJS.ProcessEnv): string =>
	readRecord(env).phone === undefined
		? " Its part for a phone could not be added, so it shows on this computer only (Windows needs Developer Mode for that part)."
		: "";

/** `litcodex tern …`. Install and remove show their plan and ask; `--yes` does it at once, and no terminal only shows it. */
export async function ternCommand(
	args: readonly string[],
	io: {
		readonly env: NodeJS.ProcessEnv;
		readonly stdout: NodeJS.WritableStream;
		readonly stderr: NodeJS.WritableStream;
	},
	prompt: ExtensionsPrompt,
	deps: TernDeps = {},
): Promise<number> {
	const { env } = io;
	const [verb, ...flags] = args;
	const known = verb === "status" ? flags.length === 0 : flags.every((flag) => flag === "--yes");
	if ((verb !== "install" && verb !== "remove" && verb !== "status") || !known) {
		io.stderr.write(`${USAGE}\n`);
		return 64;
	}
	const tern = findTern(env, deps);
	if (tern === null) {
		(verb === "status" ? io.stdout : io.stderr).write(NO_TERN);
		return verb === "status" ? 0 : 1;
	}
	try {
		const place = findPlace(tern, env);
		if (verb === "status") {
			io.stdout.write(
				place.kind === "absent"
					? `The LIT card is not in Tern. Add it with ${ADD_LATER}.\n`
					: place.kind === "ours"
						? `The LIT card is in Tern: ${place.path}\n`
						: keptLine(place),
			);
			const there = place.kind === "ours" ? windowsPlace(env, deps)?.place : undefined;
			if (there !== undefined)
				io.stdout.write(
					there.kind === "absent"
						? `The LIT card is not in Tern for Windows, whose window shows your WSL chats. Add it with ${ADD_LATER}.\n`
						: there.kind === "ours"
							? `The LIT card is in Tern for Windows: ${there.path}\n`
							: windowsKept(there),
				);
			return 0;
		}
		if (place.kind === "theirs") {
			io.stderr.write(keptLine(place));
			return 1;
		}
		if (verb === "remove" && place.kind === "absent") {
			io.stdout.write("The LIT card is not in Tern. Nothing to remove.\n");
			return 0;
		}
		io.stdout.write(
			verb === "install"
				? `Copies the LIT card plugin into ${place.path} with \`tern plugin install\`. It reads ${panesFolder(env)} and runs inside Tern with your rights: the card in each Codex chat, and a list of the chats in the sidebar. A second small plugin, ${PHONE_ID}, shows the cards on a phone that is connected to this computer. No Tern setting changes.\n`
				: `Removes ${place.path}, and the phone's part beside it, with \`tern plugin remove\`. Nothing else in Tern changes.\n`,
		);
		const beside = verb === "install" ? windowsPlace(env, deps)?.place : undefined;
		if (beside?.kind === "absent")
			io.stdout.write(
				`This is WSL, so it also goes into Tern for Windows, whose window shows your chats: ${beside.path}\n`,
			);
		if (!flags.includes("--yes")) {
			if (!prompt.interactive) {
				io.stdout.write(`Nothing was changed. Run \`litcodex tern ${verb} --yes\` to do it.\n`);
				return 0;
			}
			const answer = await prompt.ask(verb === "install" ? "Add the LIT card to Tern? [y/N] " : "Remove it? [y/N] ");
			if (!/^y(es)?$/iu.test(answer.trim())) {
				io.stdout.write("Nothing was changed.\n");
				return 0;
			}
		}
		// The answer may have taken a while; what stands there now decides.
		const now = findPlace(tern, env);
		if (now.kind === "theirs") {
			io.stderr.write(keptLine(now));
			return 1;
		}
		if (verb === "install") {
			const changed = putIn(tern, env, deps, now, panesFolder(env));
			io.stdout.write(
				changed
					? `The LIT card is in Tern. ${WHERE}${phoneNote(env)}\n`
					: "The LIT card in Tern is already up to date.\n",
			);
			io.stdout.write(putInWindows(env, deps, panesFolder(env), true));
		} else {
			if (now.kind === "ours") takeOut(tern, env);
			const line = takeOutOfWindows(env, deps);
			writeRecord(env, { declined: true });
			io.stdout.write(`The LIT card is out of Tern. ${ADD_LATER} brings it back.\n${line}`);
		}
		return 0;
	} catch (error) {
		io.stderr.write(`litcodex tern ${verb}: ${(error as Error).message}\n`);
		return 1;
	}
}

export type TernOfferOutcome =
	| "no-tern"
	| "kept"
	| "current"
	| "updated"
	| "remembered"
	| "not-asked"
	| "declined"
	| "installed"
	| "failed";

export interface TernOfferInput {
	readonly env: NodeJS.ProcessEnv;
	/** A person at a terminal, no CI, and no --yes, --json or --dry-run: LitCodex's own --yes does not answer this. */
	readonly interactive: boolean;
	readonly write: (text: string) => void;
	/** Resolves true only for an explicit yes. */
	readonly confirm: (question: OfferQuestion) => Promise<boolean>;
}

/** At the end of an install or update: bring our own card up to date, or ask once whether to add it. */
export async function offerTernBar(input: TernOfferInput, deps: TernDeps = {}): Promise<TernOfferOutcome> {
	const { env, write } = input;
	const record = readRecord(env);
	if (record.files === undefined && (record.declined === true || !input.interactive))
		return record.declined === true ? "remembered" : "not-asked";
	const tern = findTern(env, deps);
	if (tern === null) return "no-tern";
	try {
		const place = findPlace(tern, env);
		if (place.kind === "theirs") {
			write(keptLine(place));
			return "kept";
		}
		if (place.kind === "ours") {
			// The card keeps the Codex home it was added for; `tern install` is the way to change that.
			const { dir } = JSON.parse(readFileSync(join(place.path, "config.json"), "utf8")) as { dir: string };
			const renewed = putIn(tern, env, deps, place, dir);
			if (renewed) write("The LIT card in Tern was brought up to date.\n");
			const line = putInWindows(env, deps, dir, false);
			if (line !== "") write(line);
			return renewed ? "updated" : "current";
		}
		// It was in Tern and is gone: the user took it out there.
		if (record.files !== undefined) {
			writeRecord(env, { declined: true });
			return "remembered";
		}
		const note = `Tern shows Codex chats without the LIT card and status line. Add them inside each chat, also on a phone that is connected to this computer, with a list of your chats and their helpers in the sidebar? This copies a small plugin into ${place.path} and one for the phone beside it; they run inside Tern with your rights, and no Tern setting changes.`;
		if (!(await input.confirm({ title: "LIT card in Tern", note, question: `${note} [y/N] ` }))) {
			writeRecord(env, { declined: true });
			write(`Skipped. Add it later with ${ADD_LATER}; LitCodex will not ask again here.\n`);
			return "declined";
		}
		const now = findPlace(tern, env);
		if (now.kind === "theirs") {
			write(keptLine(now));
			return "kept";
		}
		putIn(tern, env, deps, now, panesFolder(env));
		write(`The LIT card is in Tern. ${WHERE}${phoneNote(env)}\n`);
		const line = putInWindows(env, deps, panesFolder(env), false);
		if (line !== "") write(line);
		return "installed";
	} catch (error) {
		if (error instanceof CardAbort) throw error;
		write(`The LIT card in Tern was not changed. ${(error as Error).message}\n`);
		return "failed";
	}
}

/** With LitCodex itself: take out our own card. The line to show, or null when Tern has none. */
export function removeTernBar(env: NodeJS.ProcessEnv, deps: TernDeps = {}): string | null {
	if (readRecord(env).files === undefined) {
		rmSync(ternBarRecordPath(env), { force: true });
		return null;
	}
	const beside = takeOutOfWindows(env, deps).trimEnd();
	const tern = findTern(env, deps);
	if (tern === null) return beside || null;
	try {
		const place = findPlace(tern, env);
		if (place.kind === "theirs") return keptLine(place).trimEnd();
		if (place.kind === "ours") takeOut(tern, env);
		rmSync(ternBarRecordPath(env), { force: true });
		return (
			[place.kind === "ours" ? `Removed the LIT card from Tern (${place.path})` : "", beside]
				.filter(Boolean)
				.join(" ") || null
		);
	} catch (error) {
		return `The LIT card stays in Tern; remove it with \`tern plugin remove ${PLUGIN_ID}\`. ${(error as Error).message}`;
	}
}
