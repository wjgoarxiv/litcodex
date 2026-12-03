// A stdin JSON that the CLI refuses says which fields are missing or invalid, so the model fixes them in one go.

import { spawnSync } from "node:child_process";
import { execPath } from "node:process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const CLI_PATH = fileURLToPath(new URL("../dist/cli.js", import.meta.url));

function refused(args: readonly string[], input: unknown): string {
	const result = spawnSync(execPath, [CLI_PATH, ...args], {
		input: typeof input === "string" ? input : JSON.stringify(input),
		encoding: "utf8",
	});
	if (result.error !== undefined) throw result.error;
	expect(result.status).toBe(2);
	const parsed = JSON.parse(result.stderr) as { ok: boolean; error: { code: string; message: string } };
	expect(parsed.error.code).toBe("INPUT_INVALID");
	return parsed.error.message;
}

const transition = {
	cwd: "/tmp/x",
	session_id: "s1",
	expected_revision: 3,
	transition_id: "t1",
	work_id: "w1",
	reason_code: "completed",
};

describe("transition stdin errors name the fields", () => {
	it("lists every missing field in one message", () => {
		const message = refused(["transition", "complete"], { cwd: "/tmp/x", session_id: "s1" });
		for (const field of ["expected_revision", "transition_id", "work_id", "reason_code"]) {
			expect(message).toContain(field);
		}
		expect(message).not.toContain("cwd");
		expect(message).not.toContain("session_id");
		expect(message).toContain("must match the strict JSON schema");
	});

	it("names an invalid value, an unknown field and a stdin that is not an object", () => {
		expect(refused(["transition", "complete"], { ...transition, expected_revision: -1 })).toContain(
			"expected_revision",
		);
		expect(refused(["transition", "complete"], { ...transition, reason_code: "bored" })).toContain("reason_code");
		expect(refused(["transition", "complete"], { ...transition, extra: 1, other: 2 })).toMatch(
			/unknown field.*extra.*other/u,
		);
		expect(refused(["transition", "complete"], "[1]")).toContain("JSON object");
	});

	it("names the fields an action needs or may not carry", () => {
		expect(refused(["transition", "pause"], { ...transition, reason_code: "authorization_required" })).toContain(
			"boundary",
		);
		expect(
			refused(["transition", "complete"], {
				...transition,
				boundary: { boundary_id: "b", authority_id: "a", action: "edit", root: "/tmp/x" },
			}),
		).toContain("boundary");
	});
});

describe("init stdin errors name the fields", () => {
	it("lists the missing fields, and the authority fields inside authority", () => {
		const message = refused(["init"], { cwd: "/tmp/x", authority: { authority_id: "a" } });
		for (const field of [
			"init_id",
			"expected_revision",
			"work_id",
			"plan",
			"plan_name",
			"session_id",
			"worktree_path",
			"authority.allowed_roots",
			"authority.allowed_actions",
			"authority.forbidden_actions",
		]) {
			expect(message).toContain(field);
		}
	});

	it("names an unknown authority field and a missing authority object", () => {
		expect(refused(["init"], { cwd: "/tmp/x" })).toContain("authority");
		expect(refused(["init"], { cwd: "/tmp/x", authority: { bad: 1 } })).toContain("authority.bad");
	});
});
