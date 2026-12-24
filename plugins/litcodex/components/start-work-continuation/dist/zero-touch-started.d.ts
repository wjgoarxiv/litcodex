/**
 * The programs a script the run wrote starts, each written as the shell command it amounts to. A check or test
 * helper that runs `git status` or ffmpeg is an ordinary step, so zero-touch lets such a script start a program
 * when that same command, typed, would run. This module only reads: `startedCommands` gives the commands and the
 * guard's own rules judge them. It knows JavaScript with node's child_process and Python with subprocess and
 * `os.system`. Nothing is guessed: a start this reader cannot follow gives null and the script is refused as
 * before; a word it cannot know becomes `$UNKNOWN`, which the rules read as any other expansion.
 */
export interface StartedValue {
    word?: string;
    at?: number[];
    list?: StartedValue[];
    unknown?: boolean;
    source?: string;
    range?: [number, number, unknown];
    spread?: boolean;
    missing?: boolean;
    key?: string;
    byName?: Map<string, StartedValue>;
}
export interface StartedOptions {
    readonly file?: string | null;
    readonly cwd?: string | null;
    readonly loads?: (name: string, value: string) => boolean;
    readonly secret?: (path: string) => boolean;
}
/** Starts a new tool call: what `startedCommands` read for the last one no longer counts. */
export declare const newToolCall: () => void;
/**
 * The shell commands a script starts, each to be judged as if it had been typed, or null when one cannot be read.
 * `runner` names the program that runs the script, `file` and `cwd` say where the script stands and where it runs, and
 * `loads(name, value)` whether an environment variable makes a program load or run something else, and `secret(path)`
 * whether a path names a secret file.
 */
export declare const startedCommands: (code: string, runner: string, { file, cwd, loads, secret }?: StartedOptions) => string[] | null;
