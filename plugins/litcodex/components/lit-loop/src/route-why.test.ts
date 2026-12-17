// R12: `why "<prompt>"` shows which route a prompt takes and why, over the same router the prompt hook uses, with no
// model call and no state write, and never more than 80 characters of the prompt.

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { routeWhy, whyCommand } from "./route-why.js";

const CLI = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const dirs: string[] = [];
afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function io() {
	const text = { out: "", err: "" };
	const sink = (key: "out" | "err") =>
		({
			write: (chunk: string): boolean => {
				text[key] += chunk;
				return true;
			},
		}) as unknown as NodeJS.WritableStream;
	return { stdout: sink("out"), stderr: sink("err"), out: () => text.out, err: () => text.err };
}

describe("R12: why", () => {
	it("`lit fix the flaky test` goes to lit-loop by the bare-lit rule, with a runner-up", () => {
		const text = routeWhy("lit fix the flaky test");
		expect(text).toContain("Route: lit-loop");
		expect(text).toContain("Rule: the word `lit`");
		expect(text).toMatch(/Runner-up: \S/u);
		expect(text).toContain("Bare-lit plan: lit-loop");
	});

	it("a named workflow wins over bare `lit`; the runner-up is the next match", () => {
		const text = routeWhy("lit-plan then lit-loop");
		expect(text).toContain("Route: lit-plan");
		expect(text).toContain("Runner-up: lit-loop");
	});

	it("a prompt with no trigger names the suggestion tier or a plain turn", () => {
		expect(routeWhy("what time is it")).toContain("Route: none (a plain Codex turn)");
	});

	it("shows at most 80 characters of the prompt, control characters blanked", () => {
		const long = `lit ${"x".repeat(300)}`;
		const line = routeWhy(long).split("\n")[0] ?? "";
		expect(line.length).toBeLessThanOrEqual("Prompt: ".length + 81);
		expect(routeWhy("lit a\u001b[2Jb").split("\n")[0]).not.toMatch(/[\u0000-\u001f]/u);
	});

	it("the built CLI prints the block and writes nothing to the working folder", () => {
		const dir = mkdtempSync(join(tmpdir(), "litcodex-why-"));
		dirs.push(dir);
		mkdirSync(join(dir, ".litcodex"));
		const before = statSync(join(dir, ".litcodex")).mtimeMs;
		const result = spawnSync(process.execPath, [CLI, "why", "lit fix it"], { cwd: dir, encoding: "utf8" });
		expect(result.status).toBe(0);
		expect(result.stdout).toContain("Route: lit-loop");
		expect(readdirSync(dir)).toEqual([".litcodex"]);
		expect(readdirSync(join(dir, ".litcodex"))).toEqual([]);
		expect(statSync(join(dir, ".litcodex")).mtimeMs).toBe(before);
	});

	it("an empty prompt is a usage error", () => {
		const streams = io();
		expect(whyCommand([""], streams)).toBe(64);
		expect(streams.err()).toContain('Usage: why "<prompt>"');
		expect(whyCommand([], io())).toBe(64);
	});
});
