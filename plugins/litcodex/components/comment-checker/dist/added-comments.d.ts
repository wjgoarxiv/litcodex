import type { CheckerToolInput, CheckerToolName } from "./types.js";
/**
 * The whole-line comments an edit added, trimmed, at most twenty. It only finds them; whether one is worth keeping is
 * the model's call. A comment after code on the same line is not found: telling one from a `#` or `//` inside a
 * string needs a parser.
 */
export declare function addedCommentLines(toolName: CheckerToolName, input: CheckerToolInput): string[];
/** The note the hook gives the model for the lines `addedCommentLines` found. */
export declare function addedCommentNote(found: readonly string[]): string;
