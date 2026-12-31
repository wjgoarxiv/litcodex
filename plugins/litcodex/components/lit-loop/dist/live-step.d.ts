export interface LiveStep {
    readonly tool: string | null;
    readonly toolUseId: string | null;
    readonly startedAt: number | null;
    readonly endedAt: number | null;
    readonly turnStartedAt: number | null;
    readonly turnEndedAt: number | null;
    /** The tool that finished last in this turn; most steps end between two card polls. */
    readonly lastTool: string | null;
    /** Why the session waits on the user: "question", "blocked", or null (no reason detected). */
    readonly waitReason?: string | null;
}
export interface ThreadPointer {
    readonly cwd: string;
    readonly updatedAt: number;
    readonly cardOfferedAt: number | null;
    /** When the `lit_card` tool last opened a card in this thread; the newest card is the live one. */
    readonly cardOpenedAt: number | null;
}
export interface ToolRef {
    readonly tool: string;
    readonly toolUseId: string | null;
}
/**
 * Open a regular file for reading, or return null. The type is checked before the open, so a symlink,
 * a named pipe or a device is never opened (opening a pipe would wait for a writer and freeze a hook);
 * the open itself refuses a symlink swapped in since, and callers check the type again with `fstat`.
 */
export declare function openRegularFile(path: string): number | null;
/** Parse a small regular file opened without following a symlink; null on any failure. */
export declare function readSmallJson(path: string, maxBytes?: number): unknown;
/** True when every folder of `rel` under `base` is missing or a real directory (no symlink on the way). */
export declare function plainDirsOrMissing(base: string, rel: string): boolean;
/** `plainDirsOrMissing` for a path that starts with `litcodex/` under a Codex home (see `homeRoot`). */
export declare function homeDirsOrMissing(home: string, rel: string): boolean;
/** A record only its owner may read, in the `litcodex/…` folder `rel` of a Codex home; false when it was not written. */
export declare function writeHomeRecord(home: string, rel: string, name: string, value: unknown): boolean;
/**
 * Replace a record only its owner may read by `change(what it holds)`, one hook at a time: hooks of a chat and its helpers
 * run side by side. A null answer leaves the file alone. Throws when it cannot.
 */
export declare function changeHomeRecord(home: string, rel: string, name: string, maxBytes: number, change: (record: unknown) => unknown): void;
/** Remove the plain `.json` files in the `litcodex/…` folder `rel` that nobody wrote for `maxAgeMs`. Never throws. */
export declare function sweepHomeRecords(home: string, rel: string, maxAgeMs: number, now?: number): void;
/**
 * Write `text` to `path` through a new temp file beside it and a rename. The temp name is random and
 * opened exclusively, so a file or symlink planted at a guessable name is never written through.
 */
export declare function writeFileAtomic(path: string, text: string, mode?: number): void;
export declare function liveStepPath(repoRoot: string, sessionId: string): string | null;
/** True when every folder of `rel` under `base` is a real directory (no symlink on the way). */
export declare function plainDirs(base: string, rel: string): boolean;
export declare function readLiveStep(repoRoot: string, sessionId: string): LiveStep | null;
/**
 * Open a turn: a LIT prompt arrived, so the model is working until Stop says otherwise. A tool that is
 * still running (a message typed while it runs) keeps its step.
 */
export declare function recordTurnStart(repoRoot: string, sessionId: string, now?: number): void;
export declare function recordLiveStepStart(repoRoot: string, sessionId: string, ref: ToolRef, now?: number): void;
/** Clear the step when this call is the one shown; a newer parallel call keeps its record. */
export declare function recordLiveStepEnd(repoRoot: string, sessionId: string, ref: ToolRef, now?: number): void;
/**
 * End whatever step this session still shows, since no tool runs once Stop fires, and close the turn
 * unless a Stop guard is sending the model back to work (`closeTurn` false).
 */
export declare function endLiveStep(repoRoot: string, sessionId: string, now?: number, closeTurn?: boolean, waitReason?: string | null): void;
/** Detect why the session waits on the user from the last assistant message, or null. */
export declare function detectWaitReason(lastMessage: string | null): string | null;
/**
 * The question lines among the last words of a reply, or null: a question may be followed by its option list. A
 * Markdown heading that ends in a question mark asks nothing.
 */
export declare function closingQuestion(lastMessage: string | null): string | null;
/** `$CODEX_HOME`, else `$HOME/.codex`, read from the given environment only; null when neither is set. */
export declare function codexHomeFrom(env: NodeJS.ProcessEnv): string | null;
export declare function threadPointerPath(env: NodeJS.ProcessEnv, threadId: string): string | null;
export declare function readThreadPointer(env: NodeJS.ProcessEnv, threadId: string): ThreadPointer | null;
/** Point the thread at `cwd`, keeping the card times it already holds; skips the write when nothing changes. */
export declare function writeThreadPointer(env: NodeJS.ProcessEnv, threadId: string, cwd: string, now?: number, options?: {
    readonly cardOffered?: boolean;
    readonly cardOpened?: boolean;
}): void;
/**
 * Remember that a card opened in this thread now, so every poll can tell the older cards to fold. Only a
 * thread the hooks already pointed at a workspace is recorded; returns the time recorded, or null.
 */
export declare function recordCardOpened(env: NodeJS.ProcessEnv, threadId: string, now?: number): number | null;
