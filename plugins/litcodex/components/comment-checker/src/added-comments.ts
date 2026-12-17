import { extname } from "node:path";

import type { CheckerToolInput, CheckerToolName } from "./types.js";

const MAX_LINES = 20;
const MAX_CHARS = 200_000;

/** Whole-line comment openers per file extension; a file type not listed here yields no lines. */
const OPENERS: ReadonlyArray<readonly [readonly string[], readonly string[]]> = [
	[
		["//", "/*", "*"],
		[".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".go", ".rs", ".java", ".kt", ".swift", ".c", ".h", ".cc", ".cpp"],
	],
	[
		["//", "/*", "*"],
		[".cs", ".dart", ".zig", ".scala", ".php", ".css", ".scss"],
	],
	[["#", '"""'], [".py"]],
	[["#"], [".rb", ".sh", ".bash", ".zsh", ".yaml", ".yml", ".toml", ".ex", ".exs", ".jl", ".r", ".pl", ".tf"]],
	[["--"], [".sql", ".lua", ".hs", ".elm"]],
	[["<!--"], [".html", ".vue", ".svelte", ".xml"]],
];

function openersFor(filePath: string): readonly string[] {
	const extension = extname(filePath).toLowerCase();
	return OPENERS.filter(([, extensions]) => extensions.includes(extension)).flatMap(([openers]) => openers);
}

const lines = (text: string | undefined): string[] => (text ?? "").slice(0, MAX_CHARS).split(/\r?\n/u);

/** Lines of `next` whose trimmed text was not in `previous`. */
function newLines(previous: string | undefined, next: string | undefined): string[] {
	const before = new Set(lines(previous).map((line) => line.trim()));
	return lines(next).filter((line) => !before.has(line.trim()));
}

/**
 * The whole-line comments an edit added, trimmed, at most twenty. It only finds them; whether one is worth keeping is
 * the model's call. A comment after code on the same line is not found: telling one from a `#` or `//` inside a
 * string needs a parser.
 */
export function addedCommentLines(toolName: CheckerToolName, input: CheckerToolInput): string[] {
	const openers = openersFor(input.file_path);
	if (openers.length === 0) return [];
	const candidates =
		toolName === "Write"
			? lines(input.content)
			: toolName === "Edit"
				? newLines(input.old_string, input.new_string)
				: (input.edits ?? []).flatMap((edit) => newLines(edit.old_string, edit.new_string));
	return candidates
		.map((line) => line.trim())
		.filter(
			(line) =>
				line !== "" &&
				openers.some(
					(opener) =>
						line === opener || line.startsWith(`${opener} `) || (opener !== "*" && line.startsWith(opener)),
				),
		)
		.slice(0, MAX_LINES);
}

/** The note the hook gives the model for the lines `addedCommentLines` found. */
export function addedCommentNote(found: readonly string[]): string {
	return [
		`This edit added ${found.length === 1 ? "a comment line" : `${found.length} comment lines`}:`,
		...found.map((line) => `  ${line}`),
		"Keep a comment only when it says why, a limit or a warning the code cannot show; remove one that restates the code, narrates the change or talks to the reader.",
	].join("\n");
}
