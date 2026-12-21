import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { dispatch } from "./cli.js";
import { updateCommand } from "./update-command.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

/** A stand-in updater that records its arguments and prints the receipt it is given. */
function helper(receipt: object): { path: string; args: () => string[] } {
	const root = mkdtempSync(join(tmpdir(), "litcodex-update-"));
	roots.push(root);
	const path = join(root, "helper.mjs");
	const seen = join(root, "seen.json");
	writeFileSync(
		path,
		`import { writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(seen)}, JSON.stringify(process.argv.slice(2)));\nprocess.stdout.write(${JSON.stringify(`${JSON.stringify(receipt)}\n`)});\n`,
	);
	return { path, args: () => JSON.parse(readFileSync(seen, "utf8")) as string[] };
}

function capture(): { stream: NodeJS.WritableStream; text: () => string } {
	let text = "";
	return {
		stream: {
			write: (chunk: string) => {
				text += chunk;
				return true;
			},
		} as unknown as NodeJS.WritableStream,
		text: () => text,
	};
}

describe("a typed update is named to the updater, which never throttles it (9.213)", () => {
	it("passes the command name as the first argument", async () => {
		const seen = helper({ status: "updated", latestVersion: "9.9.9" });
		await updateCommand([], {
			stdout: capture().stream,
			stderr: capture().stream,
			env: {},
			current: "1.0.0",
			helperPath: seen.path,
		});
		const argv = seen.args().find((arg) => arg.startsWith("--argv-json="));
		expect(JSON.parse(argv?.slice("--argv-json=".length) ?? "[]")).toEqual(["update"]);
	});
});

describe("update ends with the extension pack offer", () => {
	const run = (receipt: object, calls: string[]): number | Promise<number> =>
		updateCommand([], {
			stdout: capture().stream,
			stderr: capture().stream,
			env: {},
			current: "1.0.0",
			helperPath: helper(receipt).path,
			afterUpdated: async () => {
				calls.push("offer");
			},
		});

	it("offers once after a successful update and still exits 0", async () => {
		const calls: string[] = [];
		expect(await run({ status: "updated", latestVersion: "9.9.9", verifiedVersion: "9.9.9" }, calls)).toBe(0);
		expect(calls).toEqual(["offer"]);
	});

	it("offers nothing when already current or when the update failed", async () => {
		const calls: string[] = [];
		expect(await run({ status: "up-to-date" }, calls)).toBe(0);
		expect(await run({ status: "failed", reason: "registry unreachable" }, calls)).toBe(3);
		expect(calls).toEqual([]);
	});
});

describe("C13: `litcodex update` checks the registry now and installs the newest version", () => {
	it("runs the updater even without a terminal, and reports the new version", async () => {
		const h = helper({ status: "updated", latestVersion: "9.9.9", verifiedVersion: "9.9.9" });
		const out = capture();
		const code = await updateCommand([], {
			stdout: out.stream,
			stderr: capture().stream,
			env: {},
			current: "1.0.0",
			helperPath: h.path,
		});
		expect(code).toBe(0);
		expect(h.args()).toContain("run-management");
		expect(out.text()).toContain("1.0.0");
		expect(out.text()).toContain("9.9.9");
	});

	it("up to date says so and exits 0", async () => {
		const h = helper({ status: "up-to-date" });
		const out = capture();
		expect(
			await updateCommand([], {
				stdout: out.stream,
				stderr: capture().stream,
				env: {},
				current: "1.0.0",
				helperPath: h.path,
			}),
		).toBe(0);
		expect(out.text()).toContain("newest");
	});

	it("up to date but the managed payload is older: reinstalls the payload instead of claiming nothing to do", async () => {
		const h = helper({ status: "up-to-date" });
		const out = capture();
		let reinstalls = 0;
		const code = await updateCommand([], {
			stdout: out.stream,
			stderr: capture().stream,
			env: {},
			current: "1.1.3",
			helperPath: h.path,
			payloadVersion: () => "1.1.0",
			reinstall: async () => {
				reinstalls += 1;
				return 0;
			},
		});
		expect(code).toBe(0);
		expect(reinstalls).toBe(1);
		expect(out.text()).toContain("1.1.0");
		expect(out.text()).not.toContain("is the newest version");
	});

	it("a failed payload reinstall exits non-zero and says what is stale", async () => {
		const h = helper({ status: "up-to-date" });
		const err = capture();
		const code = await updateCommand([], {
			stdout: capture().stream,
			stderr: err.stream,
			env: {},
			current: "1.1.3",
			helperPath: h.path,
			payloadVersion: () => "1.1.0",
			reinstall: async () => 1,
		});
		expect(code).toBe(1);
		expect(err.text()).toContain("1.1.0");
		expect(err.text()).toContain("litcodex install");
	});

	it("up to date with a matching or absent payload does not reinstall", async () => {
		for (const payload of ["1.1.3", null]) {
			const h = helper({ status: "up-to-date" });
			let reinstalls = 0;
			const out = capture();
			const code = await updateCommand([], {
				stdout: out.stream,
				stderr: capture().stream,
				env: {},
				current: "1.1.3",
				helperPath: h.path,
				payloadVersion: () => payload,
				reinstall: async () => {
					reinstalls += 1;
					return 0;
				},
			});
			expect(code).toBe(0);
			expect(reinstalls).toBe(0);
			expect(out.text()).toContain("newest");
		}
	});

	it("an unreachable registry is a clear error and nothing changed", async () => {
		const h = helper({ status: "failed", reason: "registry unreachable" });
		const err = capture();
		expect(
			await updateCommand([], {
				stdout: capture().stream,
				stderr: err.stream,
				env: {},
				current: "1.0.0",
				helperPath: h.path,
			}),
		).toBe(3);
		expect(err.text()).toContain("registry unreachable");
		expect(err.text()).toContain("Nothing was changed");
	});

	it("--dry-run runs nothing, and an unknown option exits 64", async () => {
		const h = helper({ status: "updated" });
		const out = capture();
		expect(
			await updateCommand(["--dry-run"], {
				stdout: out.stream,
				stderr: capture().stream,
				env: {},
				current: "1.0.0",
				helperPath: h.path,
			}),
		).toBe(0);
		expect(() => h.args()).toThrow();
		expect(
			await updateCommand(["--force"], {
				stdout: capture().stream,
				stderr: capture().stream,
				env: {},
				current: "1.0.0",
				helperPath: h.path,
			}),
		).toBe(64);
	});

	it("the route is known and named in --help", () => {
		expect(dispatch(["update"]).exitCode).toBe(0);
		expect(dispatch(["--help"]).stdout).toContain("litcodex update");
	});
});

describe("update adds the icon font when none is here, with no question", () => {
	const run = async (
		receipt: object,
		line: string | null,
		calls: string[],
	): Promise<{ code: number; out: string }> => {
		const out = capture();
		const code = await updateCommand([], {
			stdout: out.stream,
			stderr: capture().stream,
			env: {},
			current: "1.0.0",
			helperPath: helper(receipt).path,
			iconFont: async () => {
				calls.push("font");
				return line;
			},
		});
		return { code, out: out.text() };
	};

	it("looks once after an update and when already current, and prints the line it is given", async () => {
		const calls: string[] = [];
		const added = await run({ status: "updated", latestVersion: "9.9.9" }, "ICON_FONT: added X.ttf to /fonts", calls);
		expect(added.code).toBe(0);
		expect(added.out).toContain("ICON_FONT: added X.ttf to /fonts\n");
		const current = await run({ status: "up-to-date" }, "ICON_FONT: not added (the download failed)", calls);
		expect(current.code).toBe(0);
		expect(current.out).toContain("ICON_FONT: not added (the download failed)\n");
		expect(calls).toEqual(["font", "font"]);
	});

	it("prints nothing when a font is already here, and a failed font never fails the update", async () => {
		const calls: string[] = [];
		expect((await run({ status: "updated", latestVersion: "9.9.9" }, null, calls)).out).not.toContain("ICON_FONT");
		expect((await run({ status: "up-to-date" }, "ICON_FONT: not added (offline)", calls)).code).toBe(0);
	});

	it("does nothing when the update failed", async () => {
		const calls: string[] = [];
		expect((await run({ status: "failed", reason: "registry unreachable" }, null, calls)).code).toBe(3);
		expect(calls).toEqual([]);
	});
});
