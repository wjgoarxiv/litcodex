/**
 * Mark `sessionId` as running the brief. The workspace is the one the session's pointer already names, so a run from a
 * subfolder cannot leave state beside the wrong folder; with no pointer it is the run's own folder. A turn
 * already marked is left as it is, so that turn's Stop card still matches. Never throws.
 */
export declare function markRewindLook(cwd: string, sessionId: string, env: NodeJS.ProcessEnv, now?: number): void;
