/**
 * The plain forms of a shell command, for the zero-touch guard: what the guard judges in place of the typed command.
 * Words that are only written somewhere (a quoted here-doc to `cat`, the strings of Python code that only edits
 * files) are data, and a name set once to a plain value, or by a `for` list, stands for that value. This module never
 * makes a verdict: a command this small shell reader does not follow is given back exactly as typed.
 */
export interface PlainWord {
    text: string;
    bare: boolean;
    quotes: number;
    expands: boolean;
    start: number;
    end: number;
}
export type PlainWords = readonly PlainWord[] & {
    readonly [index: number]: PlainWord;
};
interface PlainSegment {
    words: PlainWord[];
    before: string;
    after: string;
    depth: number;
}
interface PlainBody {
    dash: string;
    quoted: boolean;
    delimiter: string;
    words: PlainWord[];
    marker: PlainWord;
    start: number;
    end: number;
    after: number;
}
interface PlainUse {
    start: number;
    end: number;
    name: string;
    odd: boolean;
}
interface PlainShell {
    segments: PlainSegment[];
    bodies: PlainBody[];
    uses: PlainUse[];
}
export declare const readShell: (command: string) => PlainShell | null;
/** The words of a segment past the loop and branch keywords before its program. */
export declare const commandWords: ({ words }: {
    words: PlainWords;
}) => PlainWord[];
/**
 * The command with each `<<WORD` that opens no here-doc (inside quotes, a comment or arithmetic) spelled `__WORD`, so a
 * rule that finds here-docs by their marker still reads the lines after it: in `echo "<<EOF"`, newline, `git push`, the
 * push runs.
 */
export declare const withoutFalseMarkers: (command: string | null | undefined) => string;
/** Whether a path lies in a folder the judged command makes with `mktemp -d`. */
export declare const inMadeFolder: (path: string) => boolean;
export declare const WINDOWS: boolean;
/** Git Bash writes `C:/x` as `/c/x`. A word whose top folder is not there (a regex such as `/c/g`) stays as typed. */
export declare const fromGitBash: (path: string) => string;
/** A path written one way: on Windows `C:\x\y`, `c:/x/y` and `/c/x/y` are all `C:/x/y`, which Git Bash and the rules read. */
export declare const pathFrom: (folder: string, path: string) => string;
/** The folders of a PATH value. On Windows the colon of a drive (`C:/x`) separates nothing. */
export declare const pathFolders: (value: string) => string[];
/** A path as it is typed in a command. Only what the shell would take for something else gets a backslash. */
export declare const typedPath: (path: string) => string;
/**
 * PATH or `hash` can give a bare name a file the run wrote (`PATH=$PWD/bin:$PATH ship`). This is the command with that
 * file in place of the name, so the shape rules open it like `bin/ship`; null when no name leads to such a file.
 */
export declare const programsAsFiles: (command: string, cwd: string, root?: string) => string | null;
/** The commands to judge in place of `command`: at least one, and the command itself when nothing can be made plainer. */
export declare const plainForms: (command: string | null | undefined) => string[];
export declare function withFolderNamed(command: string, cwd: string): string;
export {};
