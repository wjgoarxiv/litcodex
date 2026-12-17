import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkPlanOrchestration } from "./plan-check.js";
import { draftPath, scaffoldCommand, scaffoldPlan } from "./plan-scaffold.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function project(): string {
	const root = mkdtempSync(join(tmpdir(), "lc-scaffold-"));
	roots.push(root);
	return root;
}

describe("Q09 the draft generator", () => {
	it("writes a draft skeleton with numbered rows, the final wave, Done when and the orchestration line", () => {
		const cwd = project();
		const result = scaffoldPlan({ cwd, slug: "move-settings" });
		expect(result.code).toBe(0);
		const text = readFileSync(draftPath(cwd, "move-settings"), "utf8");
		expect(text).toMatch(/^## Todos\n- \[ \] 1\. /mu);
		expect(text).toContain("## Final verification wave\n- [ ] F1. ");
		expect(text).toContain("## Done when\n- check: `");
		expect(text).toContain("Orchestration: single lane");
		expect(checkPlanOrchestration(text).ok).toBe(true);
	});

	it("--unclear adds the interview question block; a bad slug is refused", () => {
		const cwd = project();
		scaffoldPlan({ cwd, slug: "vague", clarity: "unclear" });
		expect(readFileSync(draftPath(cwd, "vague"), "utf8")).toMatch(/^Q1\. .+\?$/mu);
		expect(scaffoldPlan({ cwd, slug: "../escape" }).code).toBe(64);
	});
});

describe("X25 the generator never overwrites a hand-edited plan", () => {
	it("a plain re-run over its own output is a no-op success", () => {
		const cwd = project();
		scaffoldPlan({ cwd, slug: "a" });
		const first = readFileSync(draftPath(cwd, "a"), "utf8");
		const again = scaffoldPlan({ cwd, slug: "a" });
		expect(again.code).toBe(0);
		expect(again.message).toMatch(/unchanged/u);
		expect(readFileSync(draftPath(cwd, "a"), "utf8")).toBe(first);
	});

	it("must never: --reset over a hand-edited draft is refused and the file is unchanged; --reset --force replaces it", () => {
		const cwd = project();
		scaffoldPlan({ cwd, slug: "a" });
		const edited = `${readFileSync(draftPath(cwd, "a"), "utf8")}\nMy own note.\n`;
		writeFileSync(draftPath(cwd, "a"), edited);
		const plain = scaffoldPlan({ cwd, slug: "a" });
		expect(plain.code).toBe(1);
		const reset = scaffoldPlan({ cwd, slug: "a", reset: true });
		expect(reset.code).toBe(1);
		expect(reset.message).toMatch(/--force/u);
		expect(readFileSync(draftPath(cwd, "a"), "utf8")).toBe(edited);
		expect(scaffoldPlan({ cwd, slug: "a", reset: true, force: true }).code).toBe(0);
		expect(readFileSync(draftPath(cwd, "a"), "utf8")).not.toContain("My own note.");
	});

	it("a draft written by hand with no generator record counts as hand-edited", () => {
		const cwd = project();
		scaffoldPlan({ cwd, slug: "b" });
		rmSync(`${draftPath(cwd, "b")}.scaffold`);
		expect(scaffoldPlan({ cwd, slug: "b", reset: true }).code).toBe(1);
	});

	it("two sessions on one slug: the one that finds the lock reports busy and writes nothing", () => {
		const cwd = project();
		scaffoldPlan({ cwd, slug: "c" });
		writeFileSync(`${draftPath(cwd, "c")}.lock`, "other");
		const busy = scaffoldPlan({ cwd, slug: "c", reset: true, now: Date.now() });
		expect(busy.code).toBe(75);
		expect(busy.message).toMatch(/busy/u);
		rmSync(`${draftPath(cwd, "c")}.lock`);
		expect(scaffoldPlan({ cwd, slug: "c" }).code).toBe(0);
		expect(existsSync(`${draftPath(cwd, "c")}.lock`)).toBe(false);
	});

	it("the CLI route parses its flags and `--check` runs the plan check", () => {
		const cwd = project();
		let out = "";
		let err = "";
		const io = {
			cwd,
			stdout: {
				write: (s: string) => {
					out += s;
					return true;
				},
			} as unknown as NodeJS.WritableStream,
			stderr: {
				write: (s: string) => {
					err += s;
					return true;
				},
			} as unknown as NodeJS.WritableStream,
		};
		expect(scaffoldCommand(["d", "--clear"], io)).toBe(0);
		expect(out).toContain(".litcodex/drafts/d.md");
		expect(scaffoldCommand(["--check", ".litcodex/drafts/d.md"], io)).toBe(0);
		expect(scaffoldCommand(["d", "--force"], io)).toBe(64);
		expect(err).toContain("--force needs --reset");
	});
});
