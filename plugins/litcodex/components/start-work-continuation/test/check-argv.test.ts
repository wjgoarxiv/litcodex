// Backlog 9.189: the run's Done-when check accepts `python3 -m unittest` (as the goal list does) and refuses inline
// interpreter code such as `python3 -c` or `node -e`, which would run any program.

import { describe, expect, it } from "vitest";
import { checkArgv } from "../src/autopilot.js";

describe("9.189: the run check list", () => {
	it.each(["python3 -m unittest", "python -m unittest discover tests"])("accepts %s", (command) => {
		expect(checkArgv(command)).not.toBeNull();
	});

	it.each(["python3 -c pass", "node -e 1", "node --eval 1", "python3 -m http.server"])("refuses %s", (command) => {
		expect(checkArgv(command)).toBeNull();
	});
});
