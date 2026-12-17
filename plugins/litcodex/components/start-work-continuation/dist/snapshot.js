import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readdirSync, rmdirSync, rmSync } from "node:fs";
import { join, relative, sep } from "node:path";
/**
 * The zero-touch snapshot: at run start the project's files are recorded in a private bare git store,
 * `.litcodex/snapshots.git`, as the commit `refs/runs/<work-id>`, through a private index, so the project's own git
 * (its index, refs and hooks) is never touched. `add -A --force` takes ignored files too. Left out: `.git`, the state
 * folder (only `.litcodex/plans` is kept), `node_modules`, `.env*`, `*.pem`, `*.key`, `id_*` and any file over 5 MB.
 * A project over 500 MB or 50,000 files gets no snapshot. The last five run refs are kept. A folder holding its own
 * `.git` is recorded by git as a link, not its files, so it is not counted here and `--exact` never removes inside it.
 */
export const SNAPSHOT_STORE = join(".litcodex", "snapshots.git");
export const SNAPSHOT_LIMITS = {
    fileBytes: 5 * 1024 * 1024,
    totalBytes: 500 * 1024 * 1024,
    files: 50_000,
    keep: 5,
    timeoutMs: 20_000,
};
export class SnapshotError extends Error {
}
const SKIPPED_DIRS = new Set([".git", "node_modules"]);
const SECRET_NAME = /^\.env|\.pem$|\.key$|^id_/u;
const EXCLUDES = [
    ":(exclude,glob).litcodex/**",
    ":(exclude,glob)**/node_modules/**",
    ":(exclude,glob)**/.env*",
    ":(exclude,glob)**/*.pem",
    ":(exclude,glob)**/*.key",
    ":(exclude,glob)**/id_*",
];
const WORK_ID = /^[A-Za-z0-9._-]{1,80}$/u;
/** The files the policy covers, with sizes; null once a limit is passed. Links are not followed. */
function projectFiles(root, limits) {
    const files = [];
    let bytes = 0;
    const walk = (dir, top) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
            const path = join(dir, entry.name);
            if (entry.isDirectory()) {
                if (SKIPPED_DIRS.has(entry.name) || existsSync(join(path, ".git")))
                    continue;
                if (top && entry.name === ".litcodex") {
                    const plans = join(path, "plans");
                    if (existsSync(plans) && !walk(plans, false))
                        return false;
                    continue;
                }
                if (!walk(path, false))
                    return false;
                continue;
            }
            if (SECRET_NAME.test(entry.name))
                continue;
            const size = entry.isFile() ? lstatSync(path).size : 0;
            files.push({ rel: relative(root, path).split(sep).join("/"), size });
            bytes += size;
            if (files.length > limits.files || bytes > limits.totalBytes)
                return false;
        }
        return true;
    };
    return walk(root, true) ? { files } : null;
}
/** One git call against the private store, the project as work tree; `init` takes the store as its argument. */
function gitRunner(root, store, index, deadline, base) {
    const env = Object.fromEntries(Object.entries(base).filter(([key]) => !key.startsWith("GIT_")));
    return (args) => {
        const left = deadline - Date.now();
        if (left <= 0)
            throw new SnapshotError("the snapshot took longer than 20 s");
        const scope = args[0] === "init" ? [] : ["--git-dir", store, "--work-tree", root];
        return execFileSync("git", [...scope, "-c", "core.autocrlf=false", "-c", "core.fsmonitor=false", ...args], {
            cwd: root,
            encoding: "utf8",
            timeout: left,
            maxBuffer: 64 * 1024 * 1024,
            stdio: ["ignore", "pipe", "pipe"],
            env: {
                ...env,
                GIT_INDEX_FILE: index,
                GIT_AUTHOR_NAME: "LitCodex",
                GIT_AUTHOR_EMAIL: "snapshot@litcodex.invalid",
                GIT_COMMITTER_NAME: "LitCodex",
                GIT_COMMITTER_EMAIL: "snapshot@litcodex.invalid",
            },
        }).trim();
    };
}
function failure(error) {
    const e = error;
    if (e?.code === "ENOENT")
        return "git is not installed";
    if (e?.code === "ETIMEDOUT" || e?.signal === "SIGTERM")
        return "the snapshot took longer than 20 s";
    if (error instanceof SnapshotError)
        return error.message;
    const text = String(e?.stderr || e?.message || error)
        .trim()
        .split("\n")[0] ?? "";
    return `git failed: ${text.slice(0, 160)}`;
}
/** Keeps the newest `keep` run refs (by the time in their message) and drops the rest. */
function pruneRuns(git, keep) {
    const listed = git(["for-each-ref", "--format=%(refname) %(contents:subject)", "refs/runs/"])
        .split("\n")
        .filter(Boolean);
    const runs = listed
        .map((line) => {
        const [ref = "", ...subject] = line.split(" ");
        return { ref, at: Number(/at (\d+)/u.exec(subject.join(" "))?.[1] ?? 0) };
    })
        .sort((a, b) => b.at - a.at);
    for (const { ref } of runs.slice(keep))
        git(["update-ref", "-d", ref]);
}
/** Records `project` as `refs/runs/<workId>` in the store under `stateRoot`. Never throws. */
export function takeSnapshot(project, stateRoot, workId, options = {}) {
    if (!WORK_ID.test(workId))
        return { ok: false, reason: "invalid work id" };
    const limits = options.limits ?? SNAPSHOT_LIMITS;
    const deadline = Date.now() + limits.timeoutMs;
    const store = join(stateRoot, SNAPSHOT_STORE);
    const index = join(store, `index-${workId}`);
    try {
        const listed = projectFiles(project, limits);
        if (listed === null) {
            return {
                ok: false,
                reason: `the project is over ${limits.totalBytes / 1024 / 1024} MB or ${limits.files} files`,
            };
        }
        if (existsSync(store) && lstatSync(store).isSymbolicLink()) {
            return { ok: false, reason: "the snapshot store is a symlink" };
        }
        mkdirSync(join(stateRoot, ".litcodex"), { recursive: true, mode: 0o700 });
        const git = gitRunner(project, store, index, deadline, options.env ?? process.env);
        if (!existsSync(join(store, "HEAD")))
            git(["init", "--bare", "-q", store]);
        const large = listed.files
            .filter(({ size }) => size > limits.fileBytes)
            .map(({ rel }) => `:(exclude,literal)${rel}`);
        git(["add", "-A", "--force", "--", ".", ...EXCLUDES, ...large]);
        if (existsSync(join(project, ".litcodex", "plans")))
            git(["add", "-A", "--force", "--", ".litcodex/plans", ...large]);
        const tree = git(["write-tree"]);
        const at = Date.now();
        const commit = git(["commit-tree", tree, "-m", `litcodex snapshot ${workId} at ${at}`]);
        const ref = `refs/runs/${workId}`;
        git(["update-ref", ref, commit]);
        pruneRuns(git, limits.keep);
        const kept = listed.files.filter(({ size }) => size <= limits.fileBytes);
        return {
            ok: true,
            ref,
            commit,
            files: kept.length,
            bytes: kept.reduce((sum, { size }) => sum + size, 0),
            taken_at: new Date(at).toISOString(),
        };
    }
    catch (error) {
        return { ok: false, reason: failure(error) };
    }
    finally {
        rmSync(index, { force: true });
    }
}
/**
 * Writes the files of `refs/runs/<workId>` back into `project`, leaving newer files alone; `exact` also removes files
 * the snapshot did not have (outside the snapshot's own exclusions). Throws SnapshotError.
 */
export function restoreSnapshot(project, stateRoot, workId, options = {}) {
    if (!WORK_ID.test(workId))
        throw new SnapshotError("invalid work id");
    const store = join(stateRoot, SNAPSHOT_STORE);
    if (!existsSync(join(store, "HEAD")))
        throw new SnapshotError(`no snapshot store in ${stateRoot}`);
    const index = join(store, `index-restore-${workId}`);
    const git = gitRunner(project, store, index, Date.now() + 10 * SNAPSHOT_LIMITS.timeoutMs, options.env ?? process.env);
    const ref = `refs/runs/${workId}`;
    try {
        try {
            git(["rev-parse", "--verify", "-q", `${ref}^{commit}`]);
        }
        catch {
            throw new SnapshotError(`no snapshot for ${workId}; the last ${SNAPSHOT_LIMITS.keep} runs are kept`);
        }
        git(["read-tree", ref]);
        git(["checkout-index", "-a", "-f"]);
        const kept = new Set(git(["ls-files", "-z"]).split("\0").filter(Boolean));
        const removed = [];
        if (options.exact === true) {
            const listed = projectFiles(project, {
                files: Number.POSITIVE_INFINITY,
                totalBytes: Number.POSITIVE_INFINITY,
            });
            for (const { rel, size } of listed?.files ?? []) {
                if (kept.has(rel) || size > SNAPSHOT_LIMITS.fileBytes)
                    continue;
                rmSync(join(project, ...rel.split("/")), { force: true });
                removed.push(rel);
            }
            for (const rel of removed) {
                const parts = rel.split("/");
                for (let depth = parts.length - 1; depth > 0; depth -= 1) {
                    try {
                        rmdirSync(join(project, ...parts.slice(0, depth)));
                    }
                    catch {
                        break;
                    }
                }
            }
        }
        return { ok: true, work_id: workId, restored: kept.size, removed };
    }
    catch (error) {
        if (error instanceof SnapshotError)
            throw error;
        throw new SnapshotError(failure(error));
    }
    finally {
        rmSync(index, { force: true });
    }
}
