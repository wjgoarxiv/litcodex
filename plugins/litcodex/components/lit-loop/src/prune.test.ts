import { createHash } from "node:crypto";
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { estimateTokens, isPruneRoute, pruneCommand, pruneContext, pruneReport } from "./prune.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function world() {
	const root = mkdtempSync(join(tmpdir(), "litcodex-prune-"));
	roots.push(root);
	const project = join(root, "project");
	const codexHome = join(root, "home", ".codex");
	mkdirSync(join(project, ".git"), { recursive: true });
	mkdirSync(join(project, "src"), { recursive: true });
	mkdirSync(codexHome, { recursive: true });
	writeFileSync(join(project, "src", "main.ts"), "export const x = 1;\n");
	const body = Array.from({ length: 200 }, (_, at) => `Line ${at} of the project guide.`);
	body.push("- `src/main.ts` holds the entry point.", "The entry point lives in src/main.ts for now.");
	body.push("| file | role |", "| src/main.ts | entry |");
	writeFileSync(join(project, "AGENTS.md"), `${body.join("\n")}\n`);
	writeFileSync(join(codexHome, "AGENTS.md"), "# Global\n\nKeep answers short.\n");
	return { root, project, codexHome, env: { HOME: join(root, "home"), CODEX_HOME: codexHome } };
}

function hashes(dir: string): Record<string, string> {
	const out: Record<string, string> = {};
	const walk = (at: string): void => {
		for (const name of readdirSync(at)) {
			const path = join(at, name);
			if (statSync(path).isDirectory()) walk(path);
			else out[relative(dir, path)] = createHash("sha256").update(readFileSync(path)).digest("hex");
		}
	};
	walk(dir);
	return out;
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

describe("C01: `litcodex prune` reports the always-loaded text and changes no file", () => {
	it("lists the project and global AGENTS.md with token estimates, and every file hash is unchanged", () => {
		const w = world();
		const before = hashes(w.root);
		const report = pruneReport({ cwd: w.project, env: w.env });
		expect(report.files.map((file) => file.scope)).toEqual(["global", "project"]);
		for (const file of report.files) expect(file.tokens).toBeGreaterThan(0);
		const out = capture();
		expect(pruneCommand([], { cwd: w.project, env: w.env, stdout: out.stream, stderr: capture().stream })).toBe(0);
		expect(out.text()).toContain("AGENTS.md");
		expect(out.text()).toMatch(/~\d+ tokens/u);
		expect(out.text()).toMatch(/A\/B\/C/u);
		expect(hashes(w.root)).toEqual(before);
	});

	it("flags a path in a list item or table row, not the same path in running prose", () => {
		const w = world();
		const project = pruneReport({ cwd: w.project, env: w.env }).files.find((file) => file.scope === "project");
		const flagged = project?.flagged.map((line) => line.text) ?? [];
		expect(flagged).toContain("- `src/main.ts` holds the entry point.");
		expect(flagged).toContain("| src/main.ts | entry |");
		expect(flagged).not.toContain("The entry point lives in src/main.ts for now.");
	});

	it("--json gives one entry per file and exits 0", () => {
		const w = world();
		const out = capture();
		expect(
			pruneCommand(["--json"], { cwd: w.project, env: w.env, stdout: out.stream, stderr: capture().stream }),
		).toBe(0);
		const parsed = JSON.parse(out.text()) as { files: { path: string }[] };
		expect(parsed.files).toHaveLength(2);
	});

	it("only the whole prompt `lit prune` takes the route", () => {
		expect(isPruneRoute("lit prune")).toBe(true);
		expect(isPruneRoute("  LIT prune  ")).toBe(true);
		expect(isPruneRoute("please lit prune my notes")).toBe(false);
		expect(isPruneRoute('he said "lit prune"')).toBe(false);
		const w = world();
		const context = pruneContext(w.project, w.env);
		expect(context).toContain("edit nothing");
		expect(context).toContain("AGENTS.md");
	});

	it("a linked memory file is listed as unreadable, the report still prints, and nothing is written", () => {
		const w = world();
		rmSync(join(w.codexHome, "AGENTS.md"));
		writeFileSync(join(w.root, "elsewhere.md"), "outside\n");
		symlinkSync(join(w.root, "elsewhere.md"), join(w.codexHome, "AGENTS.md"));
		const before = hashes(w.project);
		const report = pruneReport({ cwd: w.project, env: w.env });
		expect(report.files.find((file) => file.scope === "global")?.unreadable).toBeTruthy();
		expect(hashes(w.project)).toEqual(before);
	});

	it("estimates one token per CJK character and one per four others", () => {
		expect(estimateTokens("abcd")).toBe(1);
		expect(estimateTokens("가나다")).toBe(3);
	});

	it("an unknown option exits 64", () => {
		const w = world();
		expect(
			pruneCommand(["--apply"], { cwd: w.project, env: w.env, stdout: capture().stream, stderr: capture().stream }),
		).toBe(64);
	});
});
