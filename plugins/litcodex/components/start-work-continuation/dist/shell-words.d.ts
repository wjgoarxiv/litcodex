/**
 * A shell reader for the zero-touch shape rules: it turns one command into steps of decoded words, the way a POSIX
 * shell would read them. Quotes are removed, adjacent pieces join (`'git pu'sh` is `git push`), an ANSI-C `$'...'`
 * piece is decoded (and ends at its first NUL), a backslash before a character drops, and a here-doc, here-string,
 * redirect or substitution is kept apart from the words. A variable reference stays in the word as a marker so a later
 * known assignment can fill it in; anything the reader cannot know (`$(...)`, backticks, `${x:-y}`, `${!x}`) is the
 * unknown marker. It never expands, never touches the file system, and never throws.
 */
/** Opens and closes a variable-reference marker inside `Tok.text`. */
export declare const REF_OPEN = "\u0001";
export declare const REF_CLOSE = "\u0002";
/** A part the reader cannot know: a command substitution, a backtick, a parameter expansion with an operator. */
export declare const UNKNOWN = "\u0003";
export interface Tok {
    /** The decoded word, with variable markers and `UNKNOWN` left in place. */
    readonly text: string;
    /** An unquoted `*`, `?` or `[` appears in it. */
    readonly glob: boolean;
    /** A variable marker outside any quotes (the shell would split the value into words). */
    readonly split: boolean;
}
export interface Step {
    readonly words: readonly Tok[];
    /** The operator that joined this step to the one before it: "", ";", "&&", "||", "|", "&" or a newline. */
    readonly before: string;
    /** The body of a here-doc that feeds this step, and whether its delimiter was quoted (no expansion). */
    readonly heredoc: {
        readonly body: string;
        readonly quoted: boolean;
    } | null;
    readonly herestring: Tok | null;
    readonly inFiles: readonly Tok[];
    readonly outFiles: readonly Tok[];
    /** Text inside `<(...)` and `>(...)` words. */
    readonly procSubs: readonly string[];
}
export interface Lexed {
    readonly steps: readonly Step[];
    /** Text inside `$(...)`, backticks and process substitutions: each runs as a command of its own. */
    readonly subs: readonly string[];
    readonly bad: string | null;
}
/** The text of an ANSI-C `$'...'` body. The shell ends the string at the first NUL it decodes. */
export declare function decodeAnsiC(body: string): string;
/** The text a word shows a person or a nested read: markers turned back into `$name` and `$(…)`. */
export declare function showText(text: string): string;
/** The names of the variables a word refers to. */
export declare function refsOf(text: string): string[];
export declare const isOpen: (text: string) => boolean;
export declare function lex(command: string): Lexed;
