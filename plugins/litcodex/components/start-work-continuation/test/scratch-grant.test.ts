// S10: ask mode grants the host scratch folders (the system temp folder, /tmp, /var/tmp) for writes, as zero-touch
// does, unless the project itself sits inside one; then only the project is granted, so its siblings stay outside.

import { realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { type RunView, shellContextFor } from "../src/autopilot.js";
import { assessCommand } from "../src/shell-tier.js";

// A real folder outside every temp folder; the guard only reads it, nothing is written.
const OUTSIDE_TMP = resolve(fileURLToPath(new URL("..", import.meta.url)));
const TMP = realpathSync(tmpdir());
/** A path as a POSIX shell word: the guard reads a Windows path's backslashes as escapes, as `sh` does. */
const posix = (path: string): string => path.replaceAll("\\", "/");

const viewAt = (project: string): RunView =>
	({ root: project, sessionId: "s1", project, roots: [project], facts: { charters: [] } }) as unknown as RunView;

const file = { version: 1, works: {}, consents: {} } as never;

describe("S10: host scratch folders in ask mode", () => {
	it("a project outside the temp folders may write a scratch folder there", () => {
		const context = shellContextFor(viewAt(OUTSIDE_TMP), OUTSIDE_TMP, file, { HOME: "/nonexistent-home" });
		expect(context.scratch).toContain(TMP);
		expect(assessCommand(`mkdir -p ${posix(join(TMP, "litcodex-s10-scratch"))}`, context)).toMatchObject({
			kind: "pass",
		});
	});

	it("a project inside a temp folder gets no temp grant, so its siblings stay outside", () => {
		const project = join(TMP, "some-project");
		const context = shellContextFor(viewAt(project), project, file, { HOME: "/nonexistent-home" });
		expect(context.scratch).not.toContain(TMP);
		expect(assessCommand(`mkdir -p ${posix(join(TMP, "sibling"))}`, context)).toMatchObject({ kind: "park" });
	});
});
