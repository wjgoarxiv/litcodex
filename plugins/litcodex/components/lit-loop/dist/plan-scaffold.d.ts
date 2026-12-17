export declare function draftPath(cwd: string, slug: string): string;
export interface ScaffoldResult {
    readonly code: number;
    readonly message: string;
}
/** Create or reset one draft. 0 created or unchanged, 1 refused, 64 usage, 75 busy, 3 write error. */
export declare function scaffoldPlan(args: {
    readonly cwd: string;
    readonly slug: string;
    readonly clarity?: "clear" | "unclear" | null;
    readonly reset?: boolean;
    readonly force?: boolean;
    readonly now?: number;
}): ScaffoldResult;
/** `plan scaffold …`; the exit code of `scaffoldPlan`, or of `plan check` for `--check`. */
export declare function scaffoldCommand(argv: readonly string[], io: {
    readonly stdout: NodeJS.WritableStream;
    readonly stderr: NodeJS.WritableStream;
    readonly cwd?: string;
}): number;
