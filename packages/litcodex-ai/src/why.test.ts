// R12: `litcodex why "<prompt>"` is a known route, named in --help; the block itself comes from lit-loop's route-why.
import { describe, expect, it } from "vitest";
import { dispatch } from "./cli.js";

describe("R12: litcodex why", () => {
	it("is a known route and named in --help", () => {
		expect(dispatch(["why", "lit fix it"]).exitCode).toBe(0);
		expect(dispatch(["--help"]).stdout).toContain('litcodex why "<prompt>"');
	});

	it("an empty prompt is a usage error", () => {
		const result = dispatch(["why"]);
		expect(result.exitCode).toBe(64);
		expect(result.stderr).toContain('Usage: litcodex why "<prompt>"');
	});
});
