export declare const SESSION_ARCHIVE_AFTER_MS: number;
/**
 * Move session folders unused for 7 days into `archive/`. The current session and the archive
 * folder itself stay; symlinks are never followed. Returns the ids moved, oldest name first.
 */
export declare function archiveStaleSessions(repoRoot: string, currentSessionId: string | null, now: number): string[];
/**
 * Write `*` into `.litcodex/.gitignore` when the state folder exists and has none yet. An existing
 * file (symlink included) and a symlinked state folder are left alone; the user's own `.gitignore`
 * is never touched. Returns true only when the file was written.
 */
export declare function ensureStateGitignore(repoRoot: string): boolean;
/** Session-start housekeeping: archive stale sessions, then mark the state folder ignored. Never throws. */
export declare function sweepSessionState(repoRoot: string, currentSessionId: string | null, now: number): void;
