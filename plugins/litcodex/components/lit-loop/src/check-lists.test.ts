// Backlog 9.189: `python3 -m unittest` is accepted as a goal check (here) and as a run check (start-work's
// `checkArgv`); both lists change together. Interpreter code given inline (`python3 -c`) stays refused.

import { describe, expect, it } from "vitest";
import { lintCondition } from "./goal-pipeline.js";

describe("9.189: the goal check list", () => {
	it.each(["python3 -m unittest", "python -m unittest discover tests"])("accepts %s", (check) => {
		expect(lintCondition(`\`${check}\` exits 0`, check).ok).toBe(true);
	});

	it.each(["python3 -c pass", "python3 -m http.server"])("refuses %s", (check) => {
		expect(lintCondition(`\`${check}\` exits 0`, check).ok).toBe(false);
	});
});
