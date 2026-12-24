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
    /** Folders left out because the project is over the limits. */
    readonly left_out: readonly string[];
    /** Folders of files over 5 MB, named when only leaving those files out made the project fit. */
    readonly large_in: readonly string[];
} | {
    readonly ok: false;
    readonly reason: string;
};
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
export declare class SnapshotError extends Error {
}
interface Options {
    readonly limits?: SnapshotLimits;
    readonly env?: NodeJS.ProcessEnv;
}
/** Records `project` as `refs/runs/<workId>` in the store under `stateRoot`. Never throws. */
export declare function takeSnapshot(project: string, stateRoot: string, workId: string, options?: Options): SnapshotResult;
/**
 * Writes the files of the snapshot of `workId` back into `project` where they differ; `exact` also takes away files made
 * since. Both kinds are first moved to the folder in `saved_in`. A file older than the snapshot was never saved or was
 * moved, so it stays and is named in `kept_older`. Throws SnapshotError.
 */
export declare function restoreSnapshot(project: string, stateRoot: string, workId: string, options?: {
    readonly exact?: boolean;
    readonly env?: NodeJS.ProcessEnv;
}): RestoreResult;
export {};
