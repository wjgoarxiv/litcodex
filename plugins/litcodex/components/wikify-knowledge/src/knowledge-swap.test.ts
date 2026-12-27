import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

const openHook = vi.hoisted(() => ({
	path: undefined as string | undefined,
	swap: undefined as (() => void) | undefined,
	noDevice: false,
}));

vi.mock("node:fs", async () => {
	const actual = await vi.importActual<typeof import("node:fs")>("node:fs");
	return {
		...actual,
		lstatSync(...args: Parameters<typeof actual.lstatSync>) {
			const stat = actual.lstatSync(...args);
			if (stat && openHook.noDevice) Object.assign(stat, { dev: typeof stat.dev === "bigint" ? 0n : 0 });
			return stat;
		},
		openSync(path: string | Buffer | URL, flags: string | number, mode?: number): number {
			if (openHook.path !== undefined && String(path) === openHook.path) {
				const swap = openHook.swap;
				openHook.path = undefined;
				openHook.swap = undefined;
				swap?.();
			}
			return mode === undefined ? actual.openSync(path, flags) : actual.openSync(path, flags, mode);
		},
	};
});

const fs = await vi.importActual<typeof import("node:fs")>("node:fs");
const { captureKnowledgeEvent } = await import("./knowledge.js");

const NOW = "2026-08-09T12:00:00.000Z";

describe("Wikify knowledge on a Windows Node whose lstat names no device", () => {
	it("captures there, and still fails closed elsewhere", () => {
		const root = fs.mkdtempSync(join(tmpdir(), "litcodex-knowledge-device-"));
		const real = Object.getOwnPropertyDescriptor(process, "platform") as PropertyDescriptor;
		const capture = (platform: NodeJS.Platform, text: string) => {
			Object.defineProperty(process, "platform", { ...real, value: platform });
			openHook.noDevice = true;
			try {
				return captureKnowledgeEvent(
					{ kind: "fact", text, source: "wikify", evidenceRef: "tests/knowledge-device" },
					{ root, now: () => NOW },
				).outcome;
			} finally {
				openHook.noDevice = false;
				Object.defineProperty(process, "platform", real);
			}
		};
		try {
			expect(capture("win32", "The build needs a lockfile.")).toBe("captured");
			// The file exists now, so its path and its open handle are compared.
			expect(() => capture("linux", "The build needs Node 20.")).toThrow(/same regular file/);
			expect(capture("win32", "The build needs Node 22.")).toBe("captured");
		} finally {
			fs.rmSync(root, { recursive: true, force: true });
		}
	});
});

describe("Wikify knowledge authority races", () => {
	it("fails closed when the knowledge parent swaps during the authority open", () => {
		const projectRoot = fs.mkdtempSync(join(tmpdir(), "litcodex-knowledge-swap-project-"));
		const outsideRoot = fs.mkdtempSync(join(tmpdir(), "litcodex-knowledge-swap-outside-"));
		const knowledgeParent = join(projectRoot, ".litcodex", "knowledge");
		const displacedParent = join(projectRoot, ".litcodex", "knowledge-original");
		const projectClaims = join(knowledgeParent, "claims.jsonl");
		const outsideClaims = join(outsideRoot, "claims.jsonl");
		fs.mkdirSync(knowledgeParent, { recursive: true });
		captureKnowledgeEvent(
			{
				kind: "fact",
				text: "Keep the original knowledge authority inside the project.",
				source: "wikify",
				evidenceRef: "tests/knowledge-parent-seed",
			},
			{ root: projectRoot, now: () => NOW },
		);
		fs.copyFileSync(projectClaims, outsideClaims);
		const outsideBefore = fs.readFileSync(outsideClaims, "utf8");

		let swapped = false;
		openHook.path = join(knowledgeParent, "claims.jsonl");
		openHook.swap = () => {
			swapped = true;
			fs.renameSync(knowledgeParent, displacedParent);
			fs.symlinkSync(outsideRoot, knowledgeParent, "dir");
		};

		try {
			let outcome: string | undefined;
			let errorMessage: string | undefined;
			try {
				outcome = captureKnowledgeEvent(
					{
						kind: "decision",
						text: "Reject a knowledge parent swap before persistence.",
						source: "wikify",
						evidenceRef: "tests/knowledge-parent-swap",
					},
					{ root: projectRoot, now: () => NOW },
				).outcome;
			} catch (error) {
				errorMessage = error instanceof Error ? error.message : String(error);
			}

			expect({
				outcome,
				errorMessage,
				outsideWrite: fs.readFileSync(outsideClaims, "utf8") !== outsideBefore,
				swapped,
			}).toEqual({
				outcome: undefined,
				errorMessage: "Knowledge authority parent changed before read.",
				outsideWrite: false,
				swapped: true,
			});
		} finally {
			openHook.path = undefined;
			openHook.swap = undefined;
			fs.rmSync(projectRoot, { recursive: true, force: true });
			fs.rmSync(outsideRoot, { recursive: true, force: true });
		}
	});
});
