/**
 * The text rules of zero-touch start-work: (a) a forbidden action (push, publish, tag, version bump, reset, clean,
 * config, a release) or a git verb that destroys history, and (d) a download piped into a shell, or `sudo`. They judge
 * the command that actually runs: text only becomes a command through a shell (a here-doc body fed to a shell, a `-c`
 * or `eval` body); interpreter code runs a forbidden verb only through a process call; anything else (a here-doc to
 * `cat`, a quoted word) is data. Where data can turn into a command again (a substitution, a pipe into a shell,
 * `eval`, `xargs`) the text is read whole.
 */
export declare const RULE: Readonly<{
    forbidden: "a: forbidden action";
    history: "a: git history";
    charter: "a: commit outside the run charter";
    secret: "b: secret or settings";
    protected: "c: .git or the state folder";
    outside: "c: outside the project";
    uncovered: "c: a folder the restore point leaves out";
    download: "d: download piped into a shell";
    sudo: "d: sudo";
    expansion: "a: command built from shell expansion";
    send: "a: outward send of a local file";
    spawn: "a: inline code that starts programs";
    written: "a: a script this run wrote starts programs";
    preload: "a: a preload hook on the command line";
    shape: "a: a command shape the guard cannot check";
}>;
/** Rough shell segments: split at operators, subshells, substitutions and the loop and branch keywords. */
export declare function segmentsOf(command: string): string[][];
/** The git subcommand and its arguments, past the global options. */
export declare function gitSub(words: readonly string[]): {
    readonly sub: string;
    readonly rest: readonly string[];
    readonly at: number;
};
/** The rule a decoded command (program and arguments) breaks by its verb: a git history change, a release or a send. */
export declare function verbRule(words: readonly string[]): string | null;
type Feeder = "shell" | "code" | "data";
interface Body {
    readonly feeder: Feeder;
    readonly body: string;
}
/** Here-doc bodies apart from the command: `text` keeps each opening line and its end marker. */
export declare function splitHeredocs(command: string): {
    readonly text: string;
    readonly bodies: Body[];
};
/** The command with its data taken out (non-shell here-doc bodies, quoted words), or whole when data could run. */
export declare function dataBlanked(command: string): string;
/** Whether any running segment, shell body or interpreter body of `command` prints a credential. Both run modes refuse it. */
export declare function printsCredential(command: string): boolean;
/** The text rules (a) and (d): the running segments, shell bodies (`-c`, eval, here-docs) and interpreter process calls. */
export declare function deniedByText(raw: string): string | null;
/** Whether a command carries code the text rules do not read: a here-doc, `-c`/`-e` code, or `eval`. */
export declare function carriesCode(command: string): boolean;
export {};
