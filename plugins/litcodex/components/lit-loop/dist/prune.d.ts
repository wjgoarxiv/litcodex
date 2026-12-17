export interface FlaggedLine {
    readonly line: number;
    readonly text: string;
    readonly reason: string;
}
export interface PruneFile {
    readonly path: string;
    readonly scope: "global" | "project";
    readonly tokens: number;
    readonly lines: number;
    readonly flagged: readonly FlaggedLine[];
    readonly unreadable?: string;
}
export interface PruneReport {
    readonly root: string;
    readonly files: readonly PruneFile[];
    readonly totalTokens: number;
}
/** One token per CJK character, one per four other characters, rounded up; no tokenizer. */
export declare function estimateTokens(text: string): number;
/** Build the report. Reads only. */
export declare function pruneReport(options: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    root?: string;
}): PruneReport;
export declare function renderPrune(report: PruneReport): string;
/** True only for the whole prompt `lit prune`. */
export declare function isPruneRoute(prompt: string): boolean;
/** What the model gets for `lit prune`: the report as data and the instruction to show it and edit nothing. */
export declare function pruneContext(cwd: string, env: NodeJS.ProcessEnv): string;
export interface PruneIo {
    readonly cwd: string;
    readonly env: NodeJS.ProcessEnv;
    readonly stdout: NodeJS.WritableStream;
    readonly stderr: NodeJS.WritableStream;
}
export declare const PRUNE_HELP_TEXT = "litcodex prune [--json] [--root <dir>]\n  Report the AGENTS.md text Codex loads every session, with token estimates and lines that restate the repository. Read-only.\n";
/** `litcodex prune [--json] [--root <dir>]`. */
export declare function pruneCommand(args: readonly string[], io: PruneIo): number;
