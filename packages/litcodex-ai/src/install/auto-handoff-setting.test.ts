import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { dispatch } from "../cli.js";
import {
	handoffInForce,
	handoffProblem,
	parseHandoffChoice,
	runConfigAutoHandoffCli,
	saveHandoffChoice,
} from "./auto-handoff-setting.js";

const homes: string[] = [];
afterEach(() => {
	for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

function codexHome(): string {
	const home = mkdtempSync(join(tmpdir(), "litcodex-handoff-setting-"));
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
	const code = runConfigAutoHandoffCli(rest, { out: out.stream, err: err.stream, codexHome: home });
	return { code, out: out.text(), err: err.text() };
}

describe("the auto handoff choice", () => {
	it.each([
		["80", 80],
		["1", 1],
		["99", 99],
		[" 65 ", 65],
		["off", "off"],
		["OFF", "off"],
		["0", null],
		["100", null],
		["007", null],
		["5.5", null],
		["60%", null],
		["on", null],
		["", null],
		[undefined, null],
	])("%j reads as %j", (raw, choice) => {
		expect(parseHandoffChoice(raw)).toBe(choice);
	});

	it("is in force as the saved user default, else the product's 80", () => {
		const home = codexHome();
		const env = { CODEX_HOME: home };
		expect(handoffInForce(env)).toEqual({ percent: 80, saved: false });
		expect(saveHandoffChoice(env, 60)).toBe(true);
		expect(handoffInForce(env)).toEqual({ percent: 60, saved: true });
		expect(saveHandoffChoice(env, "off")).toBe(true);
		expect(handoffInForce(env)).toEqual({ percent: null, saved: true });
	});

	it("is never saved through a link", () => {
		const home = codexHome();
		const elsewhere = codexHome();
		symlinkSync(elsewhere, join(home, "litcodex"));
		expect(handoffProblem({ CODEX_HOME: home })).toContain("is a link");
		expect(saveHandoffChoice({ CODEX_HOME: home }, 60)).toBe(false);
		expect(existsSync(join(elsewhere, "auto-handoff.json"))).toBe(false);
	});
});

describe("`litcodex config auto-handoff` changes the default without reinstalling", () => {
	it("writes the file the hooks read, and `status` says where the value comes from", () => {
		const home = codexHome();
		const file = join(home, "litcodex", "auto-handoff.json");
		expect(run(home, "status").out).toContain("auto-handoff 80% (the default;");
		expect(run(home, "70").code).toBe(0);
		expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ version: 1, enabled: true, percent: 70 });
		expect(run(home, "status").out).toContain("auto-handoff 70% (your default for every project;");
		expect(run(home, "off").code).toBe(0);
		expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ version: 1, enabled: false, percent: null });
		expect(run(home, "status").out).toContain("auto-handoff off (your default for every project;");
	});

	it("a wrong value exits 64 and writes nothing", () => {
		const home = codexHome();
		for (const word of ["100", "0", "maybe", "60%"]) {
			const result = run(home, word);
			expect(result.code).toBe(64);
			expect(result.err).toContain("Usage: litcodex config auto-handoff <percent from 1 to 99|off|status>");
		}
		expect(run(home).code).toBe(64);
		expect(run(home, "70", "80").code).toBe(64);
		expect(existsSync(join(home, "litcodex"))).toBe(false);
	});

	it("exits 3 and keeps the old file when it cannot be saved", () => {
		const home = codexHome();
		mkdirSync(join(home, "litcodex", "auto-handoff.json"), { recursive: true });
		const result = run(home, "70");
		expect(result.code).toBe(3);
		expect(result.err).toContain("could not be saved");
	});

	it("is a known route, named in --help, and the settings list names it", () => {
		expect(dispatch(["config", "auto-handoff", "70"]).exitCode).toBe(0);
		expect(dispatch(["config", "auto-handoff", "off"]).exitCode).toBe(0);
		expect(dispatch(["config", "auto-handoff", "status"]).exitCode).toBe(0);
		expect(dispatch(["config", "auto-handoff", "100"]).exitCode).not.toBe(0);
		expect(dispatch(["--help"]).stdout).toContain("litcodex config auto-handoff <percent|off|status>");
		expect(dispatch(["--help"]).stdout).toContain("--auto-handoff <percent|off>");
	});
});
