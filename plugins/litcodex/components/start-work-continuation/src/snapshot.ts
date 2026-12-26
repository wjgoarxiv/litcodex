import { execFileSync } from "node:child_process";
import {
	existsSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";

/**
 * The zero-touch snapshot: at run start the project's files are recorded in a private bare git store,
 * `.litcodex/snapshots.git`, as the commit `refs/runs/<work-id>`, through a private index, so the project's own git
 * (its index, refs and hooks) is never touched. Files the project ignores are saved too. Left out: `.git`, the state
 * folder (only `.litcodex/plans` is kept), `node_modules`, `.env*`, `*.pem`, `*.key`, `id_*`, any file over 5 MB and
 * any folder that is a repository of its own. In a project over 500 MB or 50,000 files the largest folders are left out
 * until the rest fits. Their names go into the commit message and the run record, and the ref is `refs/partial/<work-id>`,
 * so a version that does not know left-out folders finds no snapshot instead of removing them. The last five are kept.
 *
 * A restore deletes nothing: what it writes over, and with `--exact` what it takes away, is first moved to
 * `.litcodex/restored-over/<work-id>-<time>/` under the same names.
 */
const STATE = ".litcodex";
export const SNAPSHOT_STORE = join(STATE, "snapshots.git");

export interface SnapshotLimits {
	readonly fileBytes: number;
	readonly totalBytes: number;
	readonly files: number;
	readonly keep: number;
	readonly timeoutMs: number;
}

export const SNAPSHOT_LIMITS: SnapshotLimits = {
	fileBytes: 5 * 1024 * 1024,
	totalBytes: 500 * 1024 * 1024,
	files: 50_000,
	keep: 5,
	timeoutMs: 60_000,
};
const RESTORE_MS = 10 * SNAPSHOT_LIMITS.timeoutMs;

export type SnapshotResult =
	| {
			readonly ok: true;
			readonly ref: string;
			readonly commit: string;
			readonly files: number;
			readonly bytes: number;
			readonly taken_at: string;
			/** Folders left out because the project is over the limits. */
			readonly left_out: readonly string[];
			/** Folders of files over 5 MB, named when only leaving those files out made the project fit. */
			readonly large_in: readonly string[];
	  }
	| { readonly ok: false; readonly reason: string };

export interface RestoreResult {
	readonly ok: true;
	readonly work_id: string;
	readonly restored: number;
	/** What `--exact` took away. */
	readonly removed: readonly string[];
	readonly overwritten?: readonly string[];
	/** The folder that now holds everything in `removed` and `overwritten`. */
	readonly saved_in?: string;
	/** Files `--exact` left alone: they are older than the snapshot, or were too large for it. */
	readonly kept_older?: readonly string[];
	readonly left_out?: readonly string[];
}

export class SnapshotError extends Error {}

interface Options {
	readonly limits?: SnapshotLimits;
	readonly env?: NodeJS.ProcessEnv;
}

const SKIPPED_DIRS = new Set([".git", "node_modules"]);
const SECRET_NAME = /^\.env|\.pem$|\.key$|^id_/u;
const WORK_ID = /^[A-Za-z0-9._-]{1,80}$/u;
const TOO_SLOW = "the snapshot took longer than 60 s";
/** More left-out folders than this, or longer names, are named by the folders that hold them: the run state is small. */
const MAX_LEFT_OUT = 1000;
const MAX_LEFT_OUT_CHARS = 24_000;

interface SavedFile {
	readonly rel: string;
	readonly size: number;
}

/** One folder: its own files, the ones over the size limit apart (never saved, so never counted), and its subfolders. */
interface Folder {
	readonly rel: string;
	readonly files: SavedFile[];
	readonly large: SavedFile[];
	readonly dirs: Folder[];
	count: number;
	bytes: number;
}

/** True for a folder git takes for a repository. One whose `.git` leads nowhere (a copied submodule) is an ordinary folder. */
function isRepository(folder: string): boolean {
	let store = join(folder, ".git");
	const dot = lstatSync(store, { throwIfNoEntry: false });
	if (dot === undefined) return false;
	if (dot.isFile()) {
		const to = /^gitdir:\s*(.+?)\s*$/mu.exec(readFileSync(store, "utf8"))?.[1];
		if (to === undefined) return false;
		store = resolve(folder, to);
	}
	return existsSync(join(store, "HEAD")) && ["objects", "commondir"].some((name) => existsSync(join(store, name)));
}

interface Walk {
	readonly fileBytes: number;
	readonly deadline: number;
	/** Folders not entered. */
	readonly skip?: ReadonlySet<string>;
}

/** The project as the snapshot sees it. Links are not followed; of the state folder only the plans count. */
function readFolder(root: string, dir: string, walk: Walk): Folder {
	if (Date.now() > walk.deadline) throw new SnapshotError(TOO_SLOW);
	const relOf = (path: string): string => relative(root, path).split(sep).join("/");
	const folder: Folder = { rel: relOf(dir), files: [], large: [], dirs: [], count: 0, bytes: 0 };
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		const rel = relOf(path);
		if (folder.rel === STATE && !(entry.name === "plans" && entry.isDirectory())) continue;
		if (entry.isDirectory()) {
			if (SKIPPED_DIRS.has(entry.name) || walk.skip?.has(rel) === true) continue;
			if (!isRepository(path)) folder.dirs.push(readFolder(root, path, walk));
			continue;
		}
		// `.git` is a file in a git worktree.
		if (entry.name === ".git" || SECRET_NAME.test(entry.name)) continue;
		// A socket, a pipe or a device has no content to save.
		if (!entry.isFile() && !entry.isSymbolicLink()) continue;
		const size = entry.isFile() ? lstatSync(path).size : 0;
		(size > walk.fileBytes ? folder.large : folder.files).push({ rel, size });
	}
	folder.count = folder.files.length + folder.dirs.reduce((sum, { count }) => sum + count, 0);
	folder.bytes = sizeOf(folder.files) + folder.dirs.reduce((sum, { bytes }) => sum + bytes, 0);
	return folder;
}

const sizeOf = (files: readonly SavedFile[]): number => files.reduce((sum, { size }) => sum + size, 0);
const filesIn = (folder: Folder, kind: "files" | "large" = "files"): SavedFile[] => [
	...folder[kind],
	...folder.dirs.flatMap((dir) => filesIn(dir, kind)),
];

/** Whether `rel` lies inside one of the folders. */
function isUnder(rel: string, dirs: ReadonlySet<string>): boolean {
	for (let at = rel.lastIndexOf("/"); at > 0; at = rel.lastIndexOf("/", at - 1))
		if (dirs.has(rel.slice(0, at))) return true;
	return false;
}

/**
 * The folders to leave out so that the rest fits what is `left`: a folder that fits is kept whole; else its own files
 * are kept, then its subfolders from the smallest up, and only the first one that does not fit is opened further.
 */
function foldersLeftOut(folder: Folder, left: { files: number; bytes: number }, limits: SnapshotLimits): string[] {
	const fits = (count: number, bytes: number): boolean => count <= left.files && bytes <= left.bytes;
	const take = (count: number, bytes: number): void => {
		left.files -= count;
		left.bytes -= bytes;
	};
	if (fits(folder.count, folder.bytes)) {
		take(folder.count, folder.bytes);
		return [];
	}
	const own = sizeOf(folder.files);
	if (!fits(folder.files.length, own)) return [folder.rel];
	take(folder.files.length, own);
	const weight = ({ count, bytes }: Folder): number => Math.max(count / limits.files, bytes / limits.totalBytes);
	let opened = false;
	return [...folder.dirs]
		.sort((a, b) => weight(a) - weight(b))
		.flatMap((dir) => {
			const whole = fits(dir.count, dir.bytes);
			if (opened && !whole) return [dir.rel];
			opened ||= !whole;
			return foldersLeftOut(dir, left, limits);
		});
}

const tooMany = (dirs: readonly string[]): boolean =>
	dirs.length > MAX_LEFT_OUT || dirs.reduce((sum, dir) => sum + dir.length, 0) > MAX_LEFT_OUT_CHARS;

/** The left-out folders, named by the folders that hold them until the list is short enough. */
function gathered(dirs: readonly string[]): string[] {
	let list = [...dirs];
	while (tooMany(list)) {
		if (list.every((dir) => !dir.includes("/")))
			throw new SnapshotError("too many folders would have to be left out");
		const up = new Set(list.map((dir) => (dir.includes("/") ? posix.dirname(dir) : dir)));
		list = [...up].filter((dir) => !isUnder(dir, up));
	}
	return list.sort();
}

type Git = (args: readonly string[], input?: string) => string;

/** One git call against the private store, the project as work tree; `init` takes the store as its argument. */
function gitRunner(root: string, store: string, index: string, deadline: number, base: NodeJS.ProcessEnv): Git {
	const env = Object.fromEntries(Object.entries(base).filter(([key]) => !key.startsWith("GIT_")));
	const settings = ["core.autocrlf=false", "core.fsmonitor=false", "core.hooksPath=/dev/null"];
	return (args, input = "") => {
		const left = deadline - Date.now();
		if (left <= 0) throw new SnapshotError(TOO_SLOW);
		const scope = args[0] === "init" ? [] : ["--git-dir", store, "--work-tree", root];
		return execFileSync("git", [...scope, ...settings.flatMap((setting) => ["-c", setting]), ...args], {
			cwd: root,
			encoding: "utf8",
			input,
			timeout: left,
			maxBuffer: 64 * 1024 * 1024,
			stdio: ["pipe", "pipe", "pipe"],
			env: {
				...env,
				GIT_INDEX_FILE: index,
				GIT_AUTHOR_NAME: "LitCodex",
				GIT_AUTHOR_EMAIL: "snapshot@litcodex.invalid",
				GIT_COMMITTER_NAME: "LitCodex",
				GIT_COMMITTER_EMAIL: "snapshot@litcodex.invalid",
			},
			// Only the newline at the end goes: a file name may start with a space.
		}).replace(/\n+$/u, "");
	};
}

function failure(error: unknown): string {
	const e = error as { code?: string; signal?: string; stderr?: unknown; message?: string };
	if (e?.code === "ENOENT") return "git is not installed";
	if (e?.code === "ETIMEDOUT" || e?.signal === "SIGTERM") return TOO_SLOW;
	if (error instanceof SnapshotError) return error.message;
	const text =
		String(e?.stderr || e?.message || error)
			.trim()
			.split("\n")[0] ?? "";
	return `git failed: ${text.slice(0, 160)}`;
}

/** Files are saved and written back byte for byte: this file wins over the project's own `.gitattributes`. */
function keepBytesAsTheyAre(store: string, raw: boolean): void {
	const file = join(store, "info", "attributes");
	if (!raw) {
		rmSync(file, { force: true });
		return;
	}
	mkdirSync(join(store, "info"), { recursive: true });
	writeFileSync(file, "* -text -filter -ident -working-tree-encoding\n");
}

/** A git that was stopped leaves its lock behind; past the time any call here may take, nobody holds it. */
function dropStaleLock(index: string): void {
	const lock = lstatSync(`${index}.lock`, { throwIfNoEntry: false });
	if (lock !== undefined && Date.now() - lock.mtimeMs > RESTORE_MS) rmSync(`${index}.lock`, { force: true });
}

/** `folders` below the state root, each made when missing; a link or a file in the place of one is never followed. */
function stateFolder(stateRoot: string, ...folders: readonly string[]): string {
	let path = stateRoot;
	for (const name of [STATE, ...folders]) {
		path = join(path, name);
		const there = lstatSync(path, { throwIfNoEntry: false });
		if (there === undefined) mkdirSync(path, { recursive: true, mode: 0o700 });
		else if (!there.isDirectory()) throw new SnapshotError(`${path} is a link or not a folder`);
	}
	return path;
}

const RUN_REFS = ["refs/runs/", "refs/partial/"];

/**
 * Keeps the newest `keep` run refs (by the time in their message) and drops the rest. Refs dated after `takenAt`, the
 * snapshot just taken, are from a clock that ran ahead and have a limit of their own, so the new one stays.
 */
function pruneRuns(git: Git, keep: number, takenAt: number): void {
	const listed = git(["for-each-ref", "--format=%(refname) %(contents:subject)", ...RUN_REFS])
		.split("\n")
		.filter(Boolean);
	const runs = listed
		.map((line) => {
			const [ref = "", ...subject] = line.split(" ");
			return { ref, at: Number(/at (\d+)/u.exec(subject.join(" "))?.[1] ?? 0) };
		})
		.sort((a, b) => b.at - a.at);
	const later = runs.filter(({ at }) => at > takenAt);
	const rest = runs.filter(({ at }) => at <= takenAt);
	for (const { ref } of [...later.slice(keep), ...rest.slice(keep)]) git(["update-ref", "-d", ref]);
}

/** ASCII only: git gives a message back in another Unicode form than the names on disk. */
const asciiJson = (value: unknown): string =>
	JSON.stringify(value).replace(/[^\x20-\x7e]/gu, (char) =>
		char
			.split("")
			.map((unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`)
			.join(""),
	);

interface About {
	readonly left_out: readonly string[];
	readonly large: readonly string[];
	/** The bytes went in unfiltered. */
	readonly raw: boolean;
}

/** What a snapshot says about itself. One from an older version says nothing and went through the project's filters. */
function aboutOf(git: Git, ref: string): About {
	const body = git(["show", "-s", "--format=%b", ref]);
	return { left_out: [], large: [], raw: false, ...(body === "" ? {} : (JSON.parse(body) as Partial<About>)) };
}

/** Records `project` as `refs/runs/<workId>` in the store under `stateRoot`. Never throws. */
export function takeSnapshot(
	project: string,
	stateRoot: string,
	workId: string,
	options: Options = {},
): SnapshotResult {
	if (!WORK_ID.test(workId)) return { ok: false, reason: "invalid work id" };
	const limits = options.limits ?? SNAPSHOT_LIMITS;
	const deadline = Date.now() + limits.timeoutMs;
	const store = join(stateRoot, SNAPSHOT_STORE);
	const index = join(store, `index-${workId}`);
	try {
		const all = readFolder(project, project, { fileBytes: limits.fileBytes, deadline });
		const leftOut = gathered(foldersLeftOut(all, { files: limits.files, bytes: limits.totalBytes }, limits));
		if (leftOut.includes("")) {
			return {
				ok: false,
				reason: `the files directly in the project folder are over ${limits.totalBytes / 1024 / 1024} MB or ${limits.files} files`,
			};
		}
		stateFolder(stateRoot, "snapshots.git");
		const git = gitRunner(project, store, index, deadline, options.env ?? process.env);
		if (!existsSync(join(store, "HEAD"))) git(["init", "--bare", "-q", store]);
		keepBytesAsTheyAre(store, true);
		dropStaleLock(index);
		const leftOutSet = new Set(leftOut);
		const covered = ({ rel }: SavedFile): boolean => !isUnder(rel, leftOutSet);
		const large = filesIn(all, "large").filter(covered);
		const kept = filesIn(all).filter(covered);
		// Exactly the files read above, by name on stdin: ignore rules play no part, and one deleted meanwhile is skipped.
		git(["update-index", "--add", "--remove", "-z", "--stdin"], kept.map(({ rel }) => `${rel}\0`).join(""));
		const tree = git(["write-tree"]);
		const at = Date.now();
		const about: About = { left_out: leftOut, large: large.map(({ rel }) => rel), raw: true };
		const commit = git(
			["commit-tree", tree, "-F", "-"],
			`litcodex snapshot ${workId} at ${at}\n\n${asciiJson(about)}\n`,
		);
		const [kind, other] = leftOut.length > 0 ? ["partial", "runs"] : ["runs", "partial"];
		const ref = `refs/${kind}/${workId}`;
		git(["update-ref", ref, commit]);
		git(["update-ref", "-d", `refs/${other}/${workId}`]);
		pruneRuns(git, limits.keep, at);
		const bytes = sizeOf(kept);
		const largeIn =
			bytes + sizeOf(large) > limits.totalBytes
				? [...new Set(large.map(({ rel }) => (rel.includes("/") ? posix.dirname(rel) : "")))].sort()
				: [];
		while (tooMany(largeIn)) largeIn.pop();
		return {
			ok: true,
			ref,
			commit,
			files: kept.length,
			bytes,
			taken_at: new Date(at).toISOString(),
			left_out: leftOut,
			large_in: largeIn,
		};
	} catch (error) {
		return { ok: false, reason: failure(error) };
	} finally {
		rmSync(index, { force: true });
	}
}

/**
 * Writes the files of the snapshot of `workId` back into `project` where they differ; `exact` also takes away files made
 * since. Both kinds are first moved to the folder in `saved_in`. A file older than the snapshot was never saved or was
 * moved, so it stays and is named in `kept_older`. Throws SnapshotError.
 */
export function restoreSnapshot(
	project: string,
	stateRoot: string,
	workId: string,
	options: { readonly exact?: boolean; readonly env?: NodeJS.ProcessEnv } = {},
): RestoreResult {
	if (!WORK_ID.test(workId)) throw new SnapshotError("invalid work id");
	const store = join(stateRoot, SNAPSHOT_STORE);
	if (!existsSync(join(store, "HEAD"))) throw new SnapshotError(`no snapshot store in ${stateRoot}`);
	const index = join(store, `index-restore-${workId}`);
	const git = gitRunner(project, store, index, Date.now() + RESTORE_MS, options.env ?? process.env);
	const at = (rel: string): string => join(project, ...rel.split("/"));
	const statOf = (rel: string) => lstatSync(at(rel), { throwIfNoEntry: false });
	const run = `${workId}-${Date.now()}`;
	const savedIn = join(stateRoot, STATE, "restored-over", run);
	let moved = 0;
	/** A rename, so the bytes, the mode and the dates stay as they are. */
	const setAside = (rel: string): void => {
		const to = join(stateFolder(stateRoot, "restored-over", run), ...rel.split("/"));
		mkdirSync(dirname(to), { recursive: true });
		renameSync(at(rel), to);
		moved += 1;
	};
	/** What stands where a saved file goes: the file itself, or the first thing on the way there that is no folder. */
	const inTheWay = (rel: string): string | null => {
		const parts = rel.split("/");
		for (let depth = 1; depth <= parts.length; depth += 1) {
			const here = parts.slice(0, depth).join("/");
			const stats = statOf(here);
			if (stats === undefined) return null;
			if (depth === parts.length || !stats.isDirectory()) return here;
		}
		return null;
	};
	const holds = (ref: string): boolean => {
		try {
			return git(["rev-parse", "--verify", "-q", `${ref}^{commit}`]) !== "";
		} catch {
			return false;
		}
	};
	try {
		const ref = RUN_REFS.map((kind) => `${kind}${workId}`).find(holds);
		if (ref === undefined)
			throw new SnapshotError(`no snapshot for ${workId}; the last ${SNAPSHOT_LIMITS.keep} runs are kept`);
		const about = aboutOf(git, ref);
		keepBytesAsTheyAre(store, about.raw);
		dropStaleLock(index);
		git(["read-tree", ref]);
		const entries = git(["ls-files", "-s", "-z"])
			.split("\0")
			.filter(Boolean)
			.map((line) => ({ nested: line.startsWith("160000 "), rel: line.slice(line.indexOf("\t") + 1) }));
		// An older version recorded a repository inside the project as a link: whatever stands there now stays.
		const nested = entries.filter((entry) => entry.nested);
		if (nested.length > 0) {
			const drop = nested.map(({ rel }) => `0 ${"0".repeat(40)}\t${rel}\0`).join("");
			git(["update-index", "-z", "--index-info"], drop);
		}
		const names = entries.filter((entry) => !entry.nested).map(({ rel }) => rel);
		const saved = new Set(names);
		// A file that did not change is not written again, so it keeps its mode and dates. Exit 1: some files differ.
		try {
			git(["update-index", "-q", "--refresh"]);
		} catch (error) {
			if ((error as { status?: number }).status !== 1) throw error;
		}
		const overwritten: string[] = [];
		for (const rel of git(["diff-files", "--name-only", "-z"]).split("\0")) {
			const there = saved.has(rel) ? inTheWay(rel) : null;
			if (there === null) continue;
			setAside(there);
			overwritten.push(there);
		}
		// Without `-f`: a file that appeared since then is somebody's new work, so it stays and the restore says so.
		git(["checkout-index", "-a"]);
		const removed: string[] = [];
		const older: string[] = [];
		if (options.exact === true) {
			const keptNames = new Set(names.map((rel) => rel.normalize("NFC")));
			// A folder renamed only in case holds the saved files under another spelling.
			const idOf = (rel: string): string => {
				const stats = statOf(rel);
				return stats === undefined ? "" : `${stats.dev}:${stats.ino}`;
			};
			const keptIds = new Set(names.map(idOf));
			const large = new Set(about.large);
			const takenAt = Number(/ at (\d+)$/u.exec(git(["show", "-s", "--format=%s", ref]))?.[1] ?? 0);
			const now = readFolder(project, project, {
				fileBytes: SNAPSHOT_LIMITS.fileBytes,
				deadline: Number.POSITIVE_INFINITY,
				skip: new Set(about.left_out),
			});
			for (const { rel } of filesIn(now)) {
				if (keptNames.has(rel.normalize("NFC")) || keptIds.has(idOf(rel))) continue;
				if (large.has(rel) || (statOf(rel)?.birthtimeMs ?? 0) < takenAt) {
					older.push(rel);
					continue;
				}
				setAside(rel);
				removed.push(rel);
			}
			for (const rel of removed) {
				for (let dir = posix.dirname(rel); dir !== "."; dir = posix.dirname(dir)) {
					try {
						rmdirSync(at(dir));
					} catch {
						break;
					}
				}
			}
		}
		return {
			ok: true,
			work_id: workId,
			restored: names.length,
			removed,
			...(overwritten.length > 0 ? { overwritten } : {}),
			...(moved > 0 ? { saved_in: savedIn } : {}),
			...(older.length > 0 ? { kept_older: older } : {}),
			...(about.left_out.length > 0 ? { left_out: about.left_out } : {}),
		};
	} catch (error) {
		const reason = failure(error);
		throw new SnapshotError(moved > 0 ? `${reason}; the files moved so far are in ${savedIn}` : reason);
	} finally {
		rmSync(index, { force: true });
	}
}
