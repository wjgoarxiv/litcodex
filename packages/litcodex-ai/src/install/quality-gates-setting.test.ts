import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { dispatch } from "../cli.js";
import { runConfigQualityGateCli } from "./quality-gates-setting.js";

const homes: string[] = [];
afterEach(() => {
	for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

function codexHome(): string {
	const home = mkdtempSync(join(tmpdir(), "litcodex-quality-"));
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

function run(home: string, key: "receipt-gate" | "verify-nudge", ...rest: string[]) {
	const out = sink();
	const err = sink();
	const code = runConfigQualityGateCli(key, rest, { out: out.stream, err: err.stream, codexHome: home });
	return { code, out: out.text(), err: err.text() };
}

describe("Q01 Q02: `litcodex config receipt-gate` and `config verify-nudge`", () => {
	it("status shows the defaults: receipt gate shadow, verify nudge off", () => {
		const home = codexHome();
		expect(run(home, "receipt-gate", "status")).toMatchObject({ code: 0, out: "receipt-gate shadow (default)\n" });
		expect(run(home, "verify-nudge", "status")).toMatchObject({ code: 0, out: "verify-nudge off (default)\n" });
		expect(existsSync(join(home, "litcodex"))).toBe(false);
	});

	it("both keys share the file the Stop hook reads and keep each other", () => {
		const home = codexHome();
		const file = join(home, "litcodex", "quality-gates.json");
		expect(run(home, "receipt-gate", "enforce").code).toBe(0);
		expect(run(home, "verify-nudge", "on").code).toBe(0);
		expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ receipt_gate: "enforce", verify_nudge: "on" });
		expect(run(home, "receipt-gate", "status").out).toBe("receipt-gate enforce\n");
		expect(run(home, "receipt-gate", "off").code).toBe(0);
		expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ receipt_gate: "off", verify_nudge: "on" });
	});

	it("refuses an unknown value and writes nothing", () => {
		const home = codexHome();
		const bad = run(home, "receipt-gate", "loud");
		expect(bad.code).toBe(64);
		expect(bad.err).toContain("off|shadow|enforce|status");
		expect(run(home, "verify-nudge", "enforce").code).toBe(64);
		expect(existsSync(join(home, "litcodex"))).toBe(false);
	});

	it("the config dispatcher accepts both subcommands", () => {
		expect(dispatch(["config", "receipt-gate", "enforce"]).exitCode).toBe(0);
		expect(dispatch(["config", "verify-nudge", "on"]).exitCode).toBe(0);
		expect(dispatch(["config", "verify-nudge", "loud"]).exitCode).not.toBe(0);
	});
});
