/**
 * The shape rules of a run: what the word-level rules cannot see because the command is hidden inside something
 * else. The command is read as a shell reads it (shell-words.ts): quoting is removed, a `bash -c`, `eval`, `env -S`,
 * `flock -c`, `find -exec`, `xargs`, launcher (`npx`, `pnpm dlx`) or wrapper (`time`, `nice`, `timeout`, `xcrun`) body
 * is judged as the command it runs, inline and piped code is read for process starts and environment reads, and a
 * script or makefile the run wrote (newer than the run's start) is read before it runs. Program-picking settings
 * (`GIT_SSH_COMMAND`, `NODE_OPTIONS=--require`, `--script-shell`) and a shape the reader cannot resolve (an expansion
 * where the program, the verb or the script should be, a flag the wrapper table does not know) fail closed.
 *
 * Zero-touch refuses a hit and lists it in the end report; the ask guard parks it as tier X (a secret is refused
 * there too). The reader follows only what is written in the command and the files named in it. In zero-touch a
 * script the run wrote earlier has each program it starts collected (`ctx.started`) and judged as a typed command;
 * a script a script imports is read no more than a static import is.
 */
export interface ShapeContext {
    readonly cwd: string;
    readonly project: string;
    readonly roots: readonly string[];
    readonly env: NodeJS.ProcessEnv;
    /** When the run started; a file changed at or after it counts as written by the run. */
    readonly sinceMs: number;
    /**
     * Where the starts of a script the run wrote are collected, to be judged as typed commands by the caller.
     * Absent in the ask guard, which keeps refusing such a script outright.
     */
    readonly started?: Array<{
        command: string;
        cwd: string;
        writes?: ReadonlyMap<string, string | null>;
        taint?: boolean;
    }>;
    /** Files an earlier step of the typed command wrote, when judging a command a script starts. */
    readonly startedWrites?: ReadonlyMap<string, string | null> | undefined;
    readonly startedTaint?: boolean | undefined;
    /** True when the command being judged is one a script starts, not the typed one. */
    readonly judgingStarted?: boolean | undefined;
    /** Leave a name the command sets unfilled: its plain forms already filled in every name whose value is sure. */
    readonly namesOpen?: boolean;
    /** True when a recursive delete of the path (globs and braces as typed) takes something no restore brings back. */
    readonly uncovered?: ((path: string) => boolean) | undefined;
}
export interface ShapeHit {
    readonly rule: string;
    readonly why: string;
}
/** Judge a command text read as shell. Never throws. */
export declare function shapeHit(command: string, ctx: ShapeContext): ShapeHit | null;
