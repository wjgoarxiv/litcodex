/** True when the whole prompt, typed without `lit`, asks where things stand or what the user does now. */
export declare function isStatusQuestion(prompt: string): boolean;
/** What a typed status word asks for beyond the word itself. */
export interface StatusWord {
    /** A detail word stands in it: the board over the recent sessions, with one entry per session. */
    readonly board: boolean;
    /** The collector's own options, written out in full. */
    readonly options: readonly string[];
    /** What is left of the prompt to tell its language from; "" when nothing shows one. */
    readonly words: string;
}
/**
 * The status word a prompt is made of, or null. After `lit now`, `lit adhd` and the like only a status question, words
 * about language or form, a detail word or the collector's options may follow; any other word makes it a task.
 */
export declare function matchStatusWord(prompt: string): StatusWord | null;
export declare const isNowRoute: (prompt: string) => boolean;
