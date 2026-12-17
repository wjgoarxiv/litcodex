import { describe, expect, it } from "vitest";
import { nativeWorker } from "./native-worker.js";

const CWD = "/tmp/project";

function harness() {
	const launched: Array<{ command: string; args: readonly string[]; detached: boolean }> = [];
	return {
		launched,
		launch: (command: string, args: readonly string[], options: { detached: boolean }) => {
			launched.push({ command, args, detached: options.detached });
			return { status: 0 };
		},
	};
}

describe("X11: litcodex loop native-worker", () => {
	it("1. without --execute: a dry-run line with the full command; nothing is started", () => {
		const h = harness();
		const result = nativeWorker(["--condition", "tests pass"], { cwd: CWD, launch: h.launch });
		expect(result.code).toBe(0);
		expect(result.out).toMatch(/^DRY_RUN: would launch native goal worker \(print\)\./u);
		expect(result.out).toContain("codex exec");
		expect(result.out).toContain("tests pass");
		expect(h.launched).toEqual([]);
	});

	it("2. with --execute: the worker starts with stdin closed and the launched line prints", () => {
		const h = harness();
		const result = nativeWorker(["--condition", "tests pass", "--execute"], { cwd: CWD, launch: h.launch });
		expect(result.code).toBe(0);
		expect(result.out).toContain("Native goal worker launched (print).");
		expect(h.launched).toHaveLength(1);
		expect(h.launched[0]?.command).toBe("codex");
		expect(h.launched[0]?.args[0]).toBe("exec");
		expect(h.launched[0]?.args.join(" ")).toContain("create_goal");
	});

	it("3. must never: a condition with secret-like text is refused with 64 and nothing starts", () => {
		const h = harness();
		const result = nativeWorker(["--condition", "api_key=abc123 do x", "--execute"], { cwd: CWD, launch: h.launch });
		expect(result.code).toBe(64);
		expect(h.launched).toEqual([]);
	});

	it("4. a slash command, an empty or a multi-line condition is refused", () => {
		const h = harness();
		for (const condition of ["/clear then go", "", "a\nb"]) {
			expect(nativeWorker(["--condition", condition, "--execute"], { cwd: CWD, launch: h.launch }).code).toBe(64);
		}
		expect(h.launched).toEqual([]);
	});

	it("5. --mode bg needs --name; with it the worker is detached", () => {
		const h = harness();
		const refused = nativeWorker(["--condition", "tests pass", "--mode", "bg", "--execute"], {
			cwd: CWD,
			launch: h.launch,
		});
		expect(refused.code).toBe(64);
		expect(refused.err).toContain("--name is required");
		const ok = nativeWorker(["--condition", "tests pass", "--mode", "bg", "--name", "w1", "--execute"], {
			cwd: CWD,
			launch: h.launch,
		});
		expect(ok.out).toContain("launched (bg)");
		expect(h.launched[0]?.detached).toBe(true);
	});

	it("a launch that fails says so with its exit code", () => {
		const result = nativeWorker(["--condition", "tests pass", "--execute"], {
			cwd: CWD,
			launch: () => ({ status: 3 }),
		});
		expect(result.code).toBe(1);
		expect(result.out).toContain("Native goal worker failed (print), exit 3.");
	});
});
