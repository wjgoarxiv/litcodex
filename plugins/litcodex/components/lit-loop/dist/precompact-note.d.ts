export declare function notePath(root: string, sessionId: string): string | null;
/**
 * A body note that holds its row, read as the start-work Stop reader reads it: with inline code removed, the line
 * starts with `BLOCKED:`/`IMPOSSIBLE:` (after an optional bullet) or has it right after a finished sentence.
 */
export declare function heldNote(line: string): boolean;
/** Write the note for `sessionId`. Never throws; a failure only leaves no note. */
export declare function writePrecompactNote(root: string, sessionId: string, now?: number): void;
/** The reload text once (the note is removed as it is taken), or null when there is none or it is stale. */
export declare function takePrecompactNote(root: string, sessionId: string, now?: number): string | null;
