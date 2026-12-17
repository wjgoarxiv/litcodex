export interface SessionRow {
    readonly sessionId: string;
    readonly state: "alive" | "idle";
    readonly lastSeen: number;
    readonly run: string | null;
    readonly goal: string | null;
}
export declare function listSessions(repoRoot: string, now?: number): SessionRow[];
export declare const SESSIONS_HELP_TEXT = "litcodex sessions [--json]\n  List this project's live LIT sessions, newest first: state, last seen, the start-work run it owns and its open goal. Read-only.\n";
export declare function sessionsCommand(args: readonly string[], io: {
    cwd: string;
    stdout: NodeJS.WritableStream;
    stderr: NodeJS.WritableStream;
    now?: number;
}): number;
