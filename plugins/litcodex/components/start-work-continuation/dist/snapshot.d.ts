/**
 * The zero-touch snapshot: at run start the project's files are recorded in a private bare git store,
 * `.litcodex/snapshots.git`, as the commit `refs/runs/<work-id>`, through a private index, so the project's own git
 * (its index, refs and hooks) is never touched. `add -A --force` takes ignored files too. Left out: `.git`, the state
 * folder (only `.litcodex/plans` is kept), `node_modules`, `.env*`, `*.pem`, `*.key`, `id_*` and any file over 5 MB.
 * A project over 500 MB or 50,000 files gets no snapshot. The last five run refs are kept. A folder holding its own
 * `.git` is recorded by git as a link, not its files, so it is not counted here and `--exact` never removes inside it.
 */
export declare const SNAPSHOT_STORE: string;
export interface SnapshotLimits {
    readonly fileBytes: number;
    readonly totalBytes: number;
    readonly files: number;
    readonly keep: number;
    readonly timeoutMs: number;
}
export declare const SNAPSHOT_LIMITS: SnapshotLimits;
export type SnapshotResult = {
    readonly ok: true;
    readonly ref: string;
    readonly commit: string;
    readonly files: number;
    readonly bytes: number;
    readonly taken_at: string;
} | {
    readonly ok: false;
    readonly reason: string;
};
export declare class SnapshotError extends Error {
}
interface Options {
    readonly limits?: SnapshotLimits;
    readonly env?: NodeJS.ProcessEnv;
}
/** Records `project` as `refs/runs/<workId>` in the store under `stateRoot`. Never throws. */
export declare function takeSnapshot(project: string, stateRoot: string, workId: string, options?: Options): SnapshotResult;
/**
 * Writes the files of `refs/runs/<workId>` back into `project`, leaving newer files alone; `exact` also removes files
 * the snapshot did not have (outside the snapshot's own exclusions). Throws SnapshotError.
 */
export declare function restoreSnapshot(project: string, stateRoot: string, workId: string, options?: {
    readonly exact?: boolean;
    readonly env?: NodeJS.ProcessEnv;
}): {
    readonly ok: true;
    readonly work_id: string;
    readonly restored: number;
    readonly removed: readonly string[];
};
export {};
