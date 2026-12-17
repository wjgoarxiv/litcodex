import {
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { archiveStaleSessions, ensureStateGitignore } from "./session-archive.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function fixture(): string {
	const root = mkdtempSync(join(tmpdir(), "litcodex-archive-"));
	roots.push(root);
	return root;
}

function sessionDir(root: string, id: string, mtime: number): string {
	const dir = join(root, ".litcodex", "lit-loop", id);
	mkdirSync(dir, { recursive: true });
	const file = join(dir, "goals.json");
	writeFileSync(file, `{"session":"${id}"}\n`, "utf8");
	utimesSync(file, new Date(mtime), new Date(mtime));
	utimesSync(dir, new Date(mtime), new Date(mtime));
	return dir;
}

describe("X44 session archive", () => {
	it("archives a session folder unused for 7 days, keeps the current one, and deletes nothing", () => {
		const root = fixture();
		const now = 1_800_000_000_000;
		const stale = sessionDir(root, "old-one", now - 8 * 24 * 60 * 60 * 1000);
		const fresh = sessionDir(root, "fresh-one", now - 60_000);
		const current = sessionDir(root, "current-one", now - 8 * 24 * 60 * 60 * 1000);
		mkdirSync(join(root, ".litcodex", "lit-loop", "archive"), { recursive: true });

		const moved = archiveStaleSessions(root, "current-one", now);

		expect(moved).toEqual(["old-one"]);
		expect(existsSync(stale)).toBe(false);
		expect(existsSync(fresh)).toBe(true);
		expect(existsSync(current)).toBe(true);
		const archiveRoot = join(root, ".litcodex", "lit-loop", "archive");
		const kept = readdirSync(archiveRoot);
		expect(kept).toHaveLength(1);
		expect(readFileSync(join(archiveRoot, kept[0] as string, "goals.json"), "utf8")).toContain("old-one");
	});

	it("refuses to move a session through a symlinked archive folder", () => {
		const root = fixture();
		const now = 1_800_000_000_000;
		const stale = sessionDir(root, "old-one", now - 8 * 24 * 60 * 60 * 1000);
		const elsewhere = join(root, "elsewhere");
		mkdirSync(elsewhere, { recursive: true });
		symlinkSync(elsewhere, join(root, ".litcodex", "lit-loop", "archive"), "dir");

		expect(archiveStaleSessions(root, "someone-else", now)).toEqual([]);
		expect(existsSync(stale)).toBe(true);
		expect(readdirSync(elsewhere)).toEqual([]);
	});

	it("skips a symlinked session folder", () => {
		const root = fixture();
		const now = 1_800_000_000_000;
		const real = sessionDir(root, "real-old", now - 8 * 24 * 60 * 60 * 1000);
		symlinkSync(real, join(root, ".litcodex", "lit-loop", "linked-old"), "dir");
		expect(archiveStaleSessions(root, "someone-else", now)).toEqual(["real-old"]);
		expect(lstatSync(join(root, ".litcodex", "lit-loop", "linked-old")).isSymbolicLink()).toBe(true);
	});
});

describe("X45 project state gitignore", () => {
	it("writes * in .litcodex/.gitignore once and leaves the user's .gitignore alone", () => {
		const root = fixture();
		mkdirSync(join(root, ".litcodex"), { recursive: true });
		writeFileSync(join(root, ".gitignore"), "node_modules/\n", "utf8");

		expect(ensureStateGitignore(root)).toBe(true);
		expect(readFileSync(join(root, ".litcodex", ".gitignore"), "utf8")).toBe("*\n");
		expect(readFileSync(join(root, ".gitignore"), "utf8")).toBe("node_modules/\n");

		writeFileSync(join(root, ".litcodex", ".gitignore"), "*.local\n", "utf8");
		expect(ensureStateGitignore(root)).toBe(false);
		expect(readFileSync(join(root, ".litcodex", ".gitignore"), "utf8")).toBe("*.local\n");
	});

	it("does not follow a symlinked .litcodex folder", () => {
		const root = fixture();
		const elsewhere = join(root, "elsewhere");
		mkdirSync(elsewhere);
		symlinkSync(elsewhere, join(root, ".litcodex"), "dir");
		expect(ensureStateGitignore(root)).toBe(false);
		expect(existsSync(join(elsewhere, ".gitignore"))).toBe(false);
		expect(lstatSync(join(root, ".litcodex")).isSymbolicLink()).toBe(true);
	});
});
