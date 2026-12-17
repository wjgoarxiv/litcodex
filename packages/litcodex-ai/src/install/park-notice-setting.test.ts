import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { dispatch } from "../cli.js";
import { runConfigParkNoticeCli } from "./park-notice-setting.js";

const homes: string[] = [];
afterEach(() => {
	for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

function codexHome(): string {
	const home = mkdtempSync(join(tmpdir(), "litcodex-park-notice-"));
	homes.push(home);
	return home;
}

function sink(): { stream: NodeJS.WritableStream; text: () => string } {
	let text = "";
	const stream = {
		write: (chunk: string): boolean => {
			text += chunk;
			return true;
		},
	} as unknown as NodeJS.WritableStream;
	return { stream, text: () => text };
}

function run(home: string, ...rest: string[]) {
	const out = sink();
	const err = sink();
	const code = runConfigParkNoticeCli(rest, { out: out.stream, err: err.stream, codexHome: home });
	return { code, out: out.text(), err: err.text() };
}

describe("S16: `litcodex config park-notice` switches the in-thread park notice", () => {
	it("`off` and `on` write the file start-work reads, and `status` reports it", () => {
		const home = codexHome();
		const file = join(home, "litcodex", "park-notice.json");
		expect(run(home, "status").out).toContain("park-notice on (default)");
		expect(run(home, "off").code).toBe(0);
		expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ park_notice: "off" });
		expect(run(home, "status").out).toContain("park-notice off");
		expect(run(home, "on").code).toBe(0);
		expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ park_notice: "on" });
	});

	it("an unknown value writes nothing and prints the usage", () => {
		const home = codexHome();
		const result = run(home, "loud");
		expect(result.code).toBe(64);
		expect(result.err).toContain("Usage: litcodex config park-notice <on|off|status>");
		expect(existsSync(join(home, "litcodex", "park-notice.json"))).toBe(false);
	});

	it("the route is known and named in --help", () => {
		expect(dispatch(["config", "park-notice", "off"]).exitCode).toBe(0);
		expect(dispatch(["--help"]).stdout).toContain("litcodex config park-notice on|off|status");
	});
});
