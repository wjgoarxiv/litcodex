import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { dispatch } from "../cli.js";
import { runConfigAutonomyCli } from "./autonomy-setting.js";

const homes: string[] = [];
afterEach(() => {
	for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

function codexHome(): string {
	const home = mkdtempSync(join(tmpdir(), "litcodex-autonomy-"));
	homes.push(home);
	return home;
}

function sink(): { stream: NodeJS.WritableStream; text: () => string } {
	let text = "";
	const write = (chunk: string): boolean => {
		text += chunk;
		return true;
	};
	const stream = { write } as unknown as NodeJS.WritableStream;
	return { stream, text: () => text };
}

function run(home: string, ...rest: string[]) {
	const out = sink();
	const err = sink();
	const code = runConfigAutonomyCli(rest, { out: out.stream, err: err.stream, codexHome: home });
	return { code, out: out.text(), err: err.text() };
}

describe("S02: `litcodex config autonomy` changes the start-work mode without a hand edit", () => {
	it("`ask` and `zero-touch` write the file start-work reads, and `status` reports it", () => {
		const home = codexHome();
		const file = join(home, "litcodex", "autonomy.json");
		expect(run(home, "status").out).toContain("not set");
		expect(run(home, "ask").code).toBe(0);
		expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ autonomy: "ask" });
		expect(run(home, "status").out).toContain("autonomy ask");
		expect(run(home, "zero-touch").code).toBe(0);
		expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ autonomy: "zero-touch" });
	});

	it("an unknown value writes nothing and prints the usage", () => {
		const home = codexHome();
		const result = run(home, "yolo");
		expect(result.code).toBe(64);
		expect(result.err).toContain("Usage: litcodex config autonomy <zero-touch|ask|status>");
		expect(existsSync(join(home, "litcodex", "autonomy.json"))).toBe(false);
	});

	it("the route is known and named in --help", () => {
		expect(dispatch(["config", "autonomy", "ask"]).exitCode).toBe(0);
		expect(dispatch(["--help"]).stdout).toContain("litcodex config autonomy zero-touch|ask|status");
	});
});
