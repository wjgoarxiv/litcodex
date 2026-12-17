// Q05: without the optional outside engine the hook still checks comments. LitCodex's own extractor lists the
// whole-line comment lines an edit added and hands them to the model to judge; an edit that adds none passes.

import { describe, expect, it } from "vitest";
import { addedCommentLines } from "../src/added-comments.ts";
import { runCommentCheckerPostToolUse } from "../src/codex-hook.ts";
import { runCommentChecker } from "../src/runner.ts";

const base = {
	session_id: "session-1",
	transcript_path: "",
	cwd: "/repo",
	hook_event_name: "PostToolUse" as const,
};
const noEngine = { resolveBinary: () => undefined };

describe("Q05: the added-comment check works without the outside engine", () => {
	it("an edit that adds a comment line is flagged with that line", async () => {
		const result = await runCommentChecker(
			{
				...base,
				tool_name: "Edit",
				tool_input: {
					file_path: "src/example.ts",
					old_string: "const value = 1;\n",
					new_string: "// set the value to two\nconst value = 2;\n",
				},
			},
			noEngine,
		);
		expect(result.status).toBe("warning");
		expect(result.message).toContain("// set the value to two");
	});

	it("an edit with no new comment passes", async () => {
		const result = await runCommentChecker(
			{ ...base, tool_name: "Write", tool_input: { file_path: "src/example.ts", content: "const value = 1;\n" } },
			noEngine,
		);
		expect(result.status).toBe("pass");
	});

	it("keeps only new whole-line comments for the file's language and ignores code and old comments", () => {
		expect(
			addedCommentLines("Edit", {
				file_path: "tool.py",
				old_string: "# old note\nx = 1\n",
				new_string: "# old note\n# new note\nx = 2  # trailing\nurl = 'http://a'\n",
			}),
		).toEqual(["# new note"]);
		expect(addedCommentLines("Write", { file_path: "notes.txt", content: "// not code\n" })).toEqual([]);
	});

	it("the real hook, with no engine installed, blocks once with the added lines", async () => {
		const output = await runCommentCheckerPostToolUse({
			...base,
			transcript_path: null,
			turn_id: "t1",
			model: "gpt",
			permission_mode: "default",
			tool_use_id: "u1",
			tool_name: "write",
			tool_input: { file_path: "src/example.ts", content: "// explains value\nconst value = 1;\n" },
			tool_response: "ok",
		} as never);
		expect(output).toContain('"decision":"block"');
		expect(output).toContain("// explains value");
	});
});
