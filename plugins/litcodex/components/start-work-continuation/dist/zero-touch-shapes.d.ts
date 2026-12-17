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
 * there too). The reader follows only what is written in the command and the files named in it: a script a script
 * imports, and a package a package script runs, are not followed.
 */
export interface ShapeContext {
    readonly cwd: string;
    readonly project: string;
    readonly roots: readonly string[];
    readonly env: NodeJS.ProcessEnv;
    /** When the run started; a file changed at or after it counts as written by the run. */
    readonly sinceMs: number;
}
export interface ShapeHit {
    readonly rule: string;
    readonly why: string;
}
/** Judge a command text read as shell. Never throws. */
export declare function shapeHit(command: string, ctx: ShapeContext): ShapeHit | null;
