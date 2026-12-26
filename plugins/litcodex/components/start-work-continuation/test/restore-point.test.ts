// The zero-touch restore point: what it saves in a project over the limits, what a restore writes and takes away, and
// where the files it replaces go. A restore never deletes a file.

import { execFileSync, spawnSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

import { autonomyPath } from "../src/autonomy.js";
import { loadRun } from "../src/autopilot.js";
import { type RestorePoint, readAutopilot, updateAutopilot, withWork } from "../src/autopilot-store.js";
import { runStopHook } from "../src/codex-hook.js";
import { runPreToolUseHook } from "../src/pre-tool-hook.js";
import { restoreSnapshot, type SnapshotLimits, takeSnapshot } from "../src/snapshot.js";
import { beginZeroTouch } from "../src/zero-touch.js";
import { cleanupProjects, PLAN, type Project, project, startRun } from "./autopilot-fixture.js";

const folders: string[] = [];
afterEach(() => {
	cleanupProjects();
	for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

const LIMITS: SnapshotLimits = {
	fileBytes: 5 * 1024 * 1024,
	totalBytes: 500 * 1024 * 1024,
	files: 50_000,
	keep: 5,
	timeoutMs: 20_000,
};

/** A project of a few small files: `src/app.py`, `docs/a.md`, `notes/p.md`, `.litcodex/plans/plan.md`. */
function files(): string {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "restore-")));
	folders.push(root);
	write(root, "src/app.py", "x = 1\n");
	write(root, "docs/a.md", "a\n");
	write(root, "notes/p.md", "p\n");
	write(root, ".litcodex/plans/plan.md", "plan\n");
	return root;
}
function write(root: string, rel: string, text: string | Buffer): void {
	mkdirSync(join(root, rel, ".."), { recursive: true });
	writeFileSync(join(root, rel), text);
}
/** A folder of `count` one-line files. */
function pile(root: string, name: string, count: number): void {
	for (let at = 0; at < count; at += 1) write(root, `${name}/${at}.txt`, "x\n");
}
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");
const take = (root: string, id: string, limits: Partial<SnapshotLimits> = {}) => {
	const taken = takeSnapshot(root, root, id, { limits: { ...LIMITS, ...limits } });
	if (!taken.ok) throw new Error(taken.reason);
	return taken;
};
const storeOf = (root: string): string => join(root, ".litcodex", "snapshots.git");
const saved = (root: string, ref: string): string[] =>
	execFileSync("git", ["--git-dir", storeOf(root), "ls-tree", "-r", "--name-only", ref], { encoding: "utf8" })
		.trim()
		.split("\n");

describe("restore point: a project over the limits", () => {
	it("leaves its largest folders out and still gets a snapshot", () => {
		const root = files();
		pile(root, "notes/old/raw", 40);
		pile(root, "notes/small", 3);
		const taken = take(root, "big", { files: 30 });
		expect(taken.left_out).toEqual(["notes/old/raw"]);
		const names = saved(root, taken.ref);
		expect(names).toEqual(
			expect.arrayContaining(["notes/p.md", "notes/small/0.txt", "src/app.py", ".litcodex/plans/plan.md"]),
		);
		expect(names.filter((name) => name.startsWith("notes/old/"))).toEqual([]);
	});

	it("can leave out a folder of plans in the state folder", () => {
		const root = files();
		pile(root, ".litcodex/plans/old", 40);
		const taken = take(root, "plans", { files: 30 });
		expect(taken.left_out).toEqual([".litcodex/plans/old"]);
		expect(saved(root, taken.ref)).toContain(".litcodex/plans/plan.md");
		expect(restoreSnapshot(root, root, "plans", { exact: true }).removed).toEqual([]);
		expect(readdirSync(join(root, ".litcodex/plans/old"))).toHaveLength(40);
	});

	it("restore --exact never takes away a file inside a left-out folder", () => {
		const root = files();
		pile(root, "notes/old", 40);
		take(root, "big", { files: 30 });
		write(root, "later.txt", "new\n");
		expect(restoreSnapshot(root, root, "big", { exact: true }).removed).toEqual(["later.txt"]);
		expect(existsSync(join(root, "notes/old/39.txt"))).toBe(true);
	});

	it("does not count a file over the size limit, which is never saved", () => {
		const root = files();
		write(root, "docs/big.bin", Buffer.alloc(4096));
		const taken = take(root, "large", { fileBytes: 2048, totalBytes: 4096 });
		expect(taken.left_out).toEqual([]);
		expect(saved(root, taken.ref)).not.toContain("docs/big.bin");
	});

	it("names the folders of large files when only leaving them out made the project fit", () => {
		const root = files();
		for (const name of ["a", "b"]) write(root, `results/${name}.bin`, Buffer.alloc(4096));
		expect(take(root, "lg", { fileBytes: 2048, totalBytes: 4096 }).large_in).toEqual(["results"]);
		expect(take(root, "ok", { fileBytes: 2048, totalBytes: 100_000 }).large_in).toEqual([]);
	});

	it("keeps a partial snapshot where an older version does not find it, and one id has one snapshot", () => {
		const root = files();
		pile(root, "notes/old", 40);
		expect(take(root, "one").ref).toBe("refs/runs/one");
		write(root, "src/app.py", "second\n");
		expect(take(root, "one", { files: 30 }).ref).toBe("refs/partial/one");
		rmSync(join(root, "src/app.py"));
		expect(restoreSnapshot(root, root, "one").left_out).toEqual(["notes/old"]);
		expect(read(root, "src/app.py")).toBe("second\n");
	});

	it("counts both kinds when it keeps the last five", () => {
		const root = files();
		pile(root, "notes/old", 40);
		for (const id of ["r1", "r2", "r3", "r4", "r5", "r6"]) take(root, id, id === "r2" ? { files: 30 } : {});
		const refs = execFileSync("git", ["--git-dir", storeOf(root), "for-each-ref", "--format=%(refname)"], {
			encoding: "utf8",
		});
		expect(refs.trim().split("\n")).toEqual([
			"refs/partial/r2",
			"refs/runs/r3",
			"refs/runs/r4",
			"refs/runs/r5",
			"refs/runs/r6",
		]);
	});

	it("keeps what it takes after a clock that ran ahead was put right", () => {
		const root = files();
		const ids = (kind: string): string[] =>
			execFileSync("git", ["--git-dir", storeOf(root), "for-each-ref", "--format=%(refname:lstrip=2)"], {
				encoding: "utf8",
			})
				.split("\n")
				.filter((id) => id.startsWith(kind));
		const now = Date.now;
		const ahead = vi.spyOn(Date, "now").mockImplementation(() => now() + 86_400_000);
		try {
			for (const id of ["fast1", "fast2", "fast3", "fast4", "fast5"]) take(root, id);
		} finally {
			ahead.mockRestore();
		}
		for (const id of ["true1", "true2"]) take(root, id);
		expect(ids("fast")).toEqual(["fast1", "fast2", "fast3", "fast4", "fast5"]);
		expect(ids("true")).toEqual(["true1", "true2"]);
		expect(restoreSnapshot(root, root, "true1").ok).toBe(true);
		for (const id of ["true3", "true4", "true5", "true6"]) take(root, id);
		expect(ids("true")).toEqual(["true2", "true3", "true4", "true5", "true6"]);
	});

	it("names thousands of folders to leave out by the folders that hold them", () => {
		const root = files();
		for (let at = 0; at < 1200; at += 1) pile(root, `notes/runs/g${at % 3}/r${at}`, 1);
		const { left_out: names } = take(root, "many", { files: 20 });
		expect(names.length).toBeLessThan(1000);
		expect(names.every((name) => name.startsWith("notes/runs"))).toBe(true);
	});

	it("gives no snapshot when too many files stand directly in the project folder", () => {
		const root = files();
		pile(root, ".", 5);
		const taken = takeSnapshot(root, root, "flat", { limits: { ...LIMITS, files: 3 } });
		expect(taken.ok === false && taken.reason).toMatch(/over/u);
	});
});

describe("restore point: what --exact takes away", () => {
	for (const form of ["NFC", "NFD"]) {
		it(`keeps a left-out folder and a saved one with Korean names (${form})`, () => {
			const root = files();
			pile(root, "실험 자료".normalize(form), 40);
			pile(root, "보고서".normalize(form), 2);
			const taken = take(root, "ko", { files: 30 });
			expect(taken.left_out.map((name) => name.normalize("NFC"))).toEqual(["실험 자료"]);
			expect(restoreSnapshot(root, root, "ko", { exact: true }).removed).toEqual([]);
			expect(readdirSync(join(root, "실험 자료".normalize(form)))).toHaveLength(40);
			expect(readdirSync(join(root, "보고서".normalize(form)))).toHaveLength(2);
		});
	}

	it("leaves a file older than the snapshot alone, and names it", () => {
		const root = files();
		pile(root, "notes/old", 40);
		write(root, " lead.txt", "x\n");
		write(root, "docs/big.bin", Buffer.alloc(4096));
		take(root, "mv", { files: 30, fileBytes: 2048 });
		renameSync(join(root, "notes/old"), join(root, "notes/renamed"));
		write(root, "docs/big.bin", "cut short\n");
		write(root, "later.txt", "new\n");
		const done = restoreSnapshot(root, root, "mv", { exact: true });
		expect(done.removed).toEqual(["later.txt"]);
		expect(done.kept_older).toHaveLength(41);
		expect(readdirSync(join(root, "notes/renamed"))).toHaveLength(40);
		expect(existsSync(join(root, " lead.txt"))).toBe(true);
	});

	it("keeps a large file that a save by rename made small, and a folder renamed only in case", () => {
		const root = files();
		write(root, "docs/big.csv", Buffer.alloc(4096));
		write(root, "Notebook/a.md", "a\n");
		take(root, "case", { fileBytes: 2048 });
		write(root, "docs/tmp", "trimmed\n");
		renameSync(join(root, "docs/tmp"), join(root, "docs/big.csv"));
		renameSync(join(root, "Notebook"), join(root, "notebook"));
		const done = restoreSnapshot(root, root, "case", { exact: true });
		expect(done.kept_older).toContain("docs/big.csv");
		expect(read(root, "docs/big.csv")).toBe("trimmed\n");
		expect(read(root, "Notebook/a.md")).toBe("a\n");
	});

	it("moves the files it takes away into the folder it names", () => {
		const root = files();
		take(root, "moved");
		write(root, "made/later.txt", "new\n");
		const done = restoreSnapshot(root, root, "moved", { exact: true });
		expect(done.removed).toEqual(["made/later.txt"]);
		expect(existsSync(join(root, "made"))).toBe(false);
		expect(read(done.saved_in ?? "", "made/later.txt")).toBe("new\n");
	});
});

describe("restore point: what a restore writes over", () => {
	it("keeps everything that stood in the way, in a folder it names", () => {
		const root = files();
		write(root, "docs/deep/a.md", "saved\n");
		write(root, "note.txt", "saved\n");
		take(root, "over");
		write(root, "src/app.py", "newer\n");
		rmSync(join(root, "note.txt"));
		write(root, "note.txt/mine.txt", "mine\n");
		rmSync(join(root, "docs/deep"), { recursive: true });
		write(root, "docs/deep", "a file now\n");
		const done = restoreSnapshot(root, root, "over");
		expect([...(done.overwritten ?? [])].sort()).toEqual(["docs/deep", "note.txt", "src/app.py"]);
		const kept = done.saved_in ?? "";
		expect(kept.startsWith(join(root, ".litcodex", "restored-over", "over-"))).toBe(true);
		expect(read(root, "src/app.py")).toBe("x = 1\n");
		expect(read(root, "note.txt")).toBe("saved\n");
		expect(read(root, "docs/deep/a.md")).toBe("saved\n");
		expect(read(kept, "src/app.py")).toBe("newer\n");
		expect(read(kept, "note.txt/mine.txt")).toBe("mine\n");
		expect(read(kept, "docs/deep")).toBe("a file now\n");
		const again = restoreSnapshot(root, root, "over");
		expect([again.overwritten, again.saved_in]).toEqual([undefined, undefined]);
	});

	it("writes only the files that changed", () => {
		const root = files();
		chmodSync(join(root, "docs/a.md"), 0o600);
		take(root, "same");
		const before = lstatSync(join(root, "docs/a.md"));
		rmSync(join(root, "src/app.py"));
		restoreSnapshot(root, root, "same");
		const after = lstatSync(join(root, "docs/a.md"));
		expect([after.mode, after.ino]).toEqual([before.mode, before.ino]);
		expect(existsSync(join(root, "src/app.py"))).toBe(true);
	});

	it("writes the same bytes back, whatever .gitattributes says", () => {
		const root = files();
		write(root, ".gitattributes", "* text=auto\n*.txt text eol=lf\n");
		write(root, "crlf.txt", "a\r\nb\r\n");
		take(root, "crlf");
		rmSync(join(root, "crlf.txt"));
		restoreSnapshot(root, root, "crlf");
		expect(read(root, "crlf.txt")).toBe("a\r\nb\r\n");
	});

	it("sends a snapshot from an older version back through the filters it came in by", () => {
		const root = files();
		write(root, ".gitattributes", "*.txt text eol=crlf\n");
		write(root, "crlf.txt", "a\r\nb\r\n");
		take(root, "new");
		const store = storeOf(root);
		rmSync(join(store, "info", "attributes"));
		const git = storeGit(root);
		git("--work-tree", root, "-c", "core.autocrlf=false", "add", "-A", "--force", "--", ".gitattributes", "crlf.txt");
		git(
			"update-ref",
			"refs/runs/old",
			git("commit-tree", git("write-tree"), "-m", `litcodex snapshot old at ${Date.now()}`),
		);
		for (const id of ["old", "new"]) {
			rmSync(join(root, "crlf.txt"));
			restoreSnapshot(root, root, id);
			expect(read(root, "crlf.txt")).toBe("a\r\nb\r\n");
		}
	});

	it.skipIf(process.platform === "win32")("does not write over a file saved while the restore runs", () => {
		const root = files();
		write(root, "n.txt", "old\n");
		take(root, "race");
		rmSync(join(root, "src"), { recursive: true });
		rmSync(join(root, "n.txt"));
		const bin = mkdtempSync(join(tmpdir(), "restore-git-"));
		folders.push(bin);
		const real = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
		writeFileSync(
			join(bin, "git"),
			`#!/bin/sh\ncase " $* " in *" checkout-index "*) echo mine > ${JSON.stringify(join(root, "n.txt"))};; esac\nexec ${JSON.stringify(real)} "$@"\n`,
			{ mode: 0o755 },
		);
		const env = { ...process.env, PATH: `${bin}:${process.env["PATH"]}` };
		expect(() => restoreSnapshot(root, root, "race", { env })).toThrow(/n\.txt/u);
		expect(read(root, "n.txt")).toBe("mine\n");
	});

	it("does not wait for ever for a lock a stopped run left behind", () => {
		const root = files();
		take(root, "lock");
		const lock = join(storeOf(root), "index-restore-lock.lock");
		writeFileSync(lock, "");
		expect(() => restoreSnapshot(root, root, "lock")).toThrow(/git failed/u);
		const old = new Date(Date.now() - 3_600_000);
		utimesSync(lock, old, old);
		expect(restoreSnapshot(root, root, "lock").ok).toBe(true);
	});

	it("does not write through a state folder that is a link", () => {
		const root = files();
		take(root, "link");
		const away = mkdtempSync(join(tmpdir(), "restore-away-"));
		folders.push(away);
		symlinkSync(away, join(root, ".litcodex", "restored-over"), "junction");
		write(root, "src/app.py", "newer\n");
		expect(() => restoreSnapshot(root, root, "link")).toThrow(/link/u);
		expect(readdirSync(away)).toEqual([]);
		expect(read(root, "src/app.py")).toBe("newer\n");
	});
});

/** git on the private store with an index of its own. */
function storeGit(root: string): (...args: string[]) => string {
	const store = storeOf(root);
	const who = { NAME: "t", EMAIL: "t@t.invalid" };
	const env = {
		...process.env,
		GIT_INDEX_FILE: join(store, "index-test"),
		GIT_AUTHOR_NAME: who.NAME,
		GIT_AUTHOR_EMAIL: who.EMAIL,
		GIT_COMMITTER_NAME: who.NAME,
		GIT_COMMITTER_EMAIL: who.EMAIL,
	};
	return (...args) => execFileSync("git", ["--git-dir", store, ...args], { cwd: root, encoding: "utf8", env }).trim();
}

describe("restore point: a repository inside the project", () => {
	it("is left alone, also one without a commit", () => {
		const root = files();
		execFileSync("git", ["init", "-q", join(root, "inner")]);
		write(root, "inner/a.txt", "a\n");
		const taken = take(root, "inner");
		expect(saved(root, taken.ref).filter((name) => name.startsWith("inner"))).toEqual([]);
		write(root, "inner/a.txt", "newer\n");
		expect(restoreSnapshot(root, root, "inner", { exact: true }).removed).toEqual([]);
		expect(read(root, "inner/a.txt")).toBe("newer\n");
	});

	it("a folder with a broken `.git` is an ordinary folder: it is saved and comes back", () => {
		const root = files();
		write(root, "copied/code.js", "copied\n");
		write(root, "copied/.git", "gitdir: ../nowhere/x\n");
		write(root, "empty/code.js", "empty\n");
		mkdirSync(join(root, "empty", ".git"));
		take(root, "broken");
		for (const name of ["copied", "empty"]) rmSync(join(root, name), { recursive: true });
		restoreSnapshot(root, root, "broken");
		for (const name of ["copied", "empty"]) expect(read(root, name, "code.js")).toBe(`${name}\n`);
	});

	it("an older snapshot that names one does not touch what stands there now", () => {
		const root = files();
		take(root, "nested");
		const git = storeGit(root);
		const head = git("rev-parse", "refs/runs/nested");
		git("read-tree", head);
		for (const name of ["sub", "a/inner"]) git("update-index", "--add", "--cacheinfo", `160000,${head},${name}`);
		git(
			"update-ref",
			"refs/runs/nested",
			git("commit-tree", git("write-tree"), "-m", "litcodex snapshot nested at 1"),
		);
		write(root, "sub", "a file now\n");
		write(root, "a", "a file too\n");
		expect(restoreSnapshot(root, root, "nested").ok).toBe(true);
		expect(read(root, "sub")).toBe("a file now\n");
		expect(read(root, "a")).toBe("a file too\n");
	});
});

/** A started zero-touch run whose restore point says it left `left_out` (and the large files of `large_in`) out. */
function run(leftOut: readonly string[], largeIn: readonly string[] = [], plan = "- [ ] 1. First"): Project {
	const p = project(PLAN);
	pile(p.root, "notes/old", 4);
	pile(p.root, "notes/old/raw", 1);
	pile(p.root, "notes/smaller", 1);
	pile(p.root, "results/raw", 1);
	write(p.root, "docs/a.md", "a\n");
	startRun(p);
	write(p.root, ".litcodex/plans/plan.md", `## Todos\n${plan}\n`);
	mkdirSync(join(p.codexHome, "litcodex"), { recursive: true });
	writeFileSync(autonomyPath(p.codexHome), '{"autonomy":"zero-touch"}\n');
	const view = loadRun(p.root, "s1");
	if (view === null) throw new Error("no run");
	beginZeroTouch(view, { env: p.env });
	updateAutopilot(p.root, (file) => {
		const work = file.works["w1"];
		if (work?.restore_point?.ok !== true) throw new Error("no restore point");
		const point: RestorePoint = { ...work.restore_point, left_out: leftOut, large_in: largeIn };
		return { next: withWork(file, "w1", { ...work, restore_point: point }), result: undefined };
	});
	return p;
}
const reason = (p: Project, command: string): string => {
	const out = runPreToolUseHook(
		{
			hook_event_name: "PreToolUse",
			session_id: "s1",
			turn_id: "t",
			cwd: p.real,
			tool_name: "Bash",
			tool_input: { command },
		},
		p.options,
	);
	return out === "" ? "" : JSON.parse(out).hookSpecificOutput.permissionDecisionReason;
};

describe("restore point: the run around it", () => {
	it("a run may not delete a left-out folder it did not make, alone or with its parent", () => {
		const p = run(["notes/old"], ["results/raw"]);
		const refused = [
			"rm -rf notes/old",
			"rm -rf notes",
			"rm -r notes/old/",
			"rm -r notes/old/raw",
			"find notes/old -name '*.txt' -delete",
			"cd notes && rm -rf old",
			"(cd notes; rm -rf old)",
			"rm -rf notes/old/*",
			"rm -rf notes/*",
			"rm -rf not*",
			"rm -rf *",
			"find notes/old -type f -exec rm {} +",
			"cd notes/old && find . -delete",
			"rm -rf notes/{old,x}",
			"rm -rf -- notes/old",
			"rm -rf results",
			`rm -rf ${p.real.replaceAll("\\", "/")}/notes/old`,
			"python3 -c \"import shutil; shutil.rmtree('notes/old')\"",
			...(existsSync(join(p.root, "NOTES")) ? ["rm -rf Notes/Old"] : []),
		];
		expect(refused.filter((command) => !/restore point leaves out/u.test(reason(p, command)))).toEqual([]);
		mkdirSync(join(p.root, "notes/old/made-by-the-run"));
		const allowed = [
			"rm -rf docs",
			"rm notes/old/0.txt",
			"rm -rf notes/old/made-by-the-run",
			"rm -rf notes/small* docs/*.md",
			"find notes/old -name '*.txt'",
		];
		expect(allowed.filter((command) => reason(p, command) !== "")).toEqual([]);
		expect(reason(p, "rm -rf .litcodex/restored-over")).not.toBe("");
	});

	it("a restore point that left nothing out refuses none of these deletes", () => {
		const p = run([]);
		expect(["rm -rf notes/old", "rm -rf notes/*"].filter((command) => reason(p, command) !== "")).toEqual([]);
	});

	it("the end report names what the restore point leaves out", () => {
		const p = run(["notes/old"], ["results"], "- [x] 1. First\n- [ ] 2. Second\n  BLOCKED: needs a push");
		const out = runStopHook({
			hook_event_name: "Stop",
			session_id: "s1",
			turn_id: "t1",
			transcript_path: null,
			cwd: p.root,
			model: "gpt",
			permission_mode: "default",
			stop_hook_active: false,
		});
		const message = (JSON.parse(out) as { systemMessage: string }).systemMessage;
		expect(message).toContain("The restore point leaves out `notes/old`, files over 5 MB in `results`");
		expect(message).toContain("cannot be undone");
		expect(message).toContain("restored-over");
	});

	it("the start names the left-out folders, keeps them in the run record and stays zero-touch", () => {
		const p = project(PLAN);
		pile(p.root, "notes/old", 40);
		startRun(p);
		mkdirSync(join(p.codexHome, "litcodex"), { recursive: true });
		writeFileSync(autonomyPath(p.codexHome), '{"autonomy":"zero-touch"}\n');
		const view = loadRun(p.root, "s1");
		if (view === null) throw new Error("no run");
		const begun = beginZeroTouch(view, { env: p.env, limits: { ...LIMITS, files: 30 } });
		expect(begun.autonomy).toBe("zero-touch");
		expect(begun.note).toContain("`notes/old`");
		expect(begun.note).toContain("cannot be undone");
		const point = readAutopilot(p.root).works["w1"]?.restore_point;
		expect(point?.ok === true && point.left_out).toEqual(["notes/old"]);
		expect(reason(p, "rm -rf notes/old")).toMatch(/restore point leaves out/u);
	});

	it("the restore command restores a run's project and refuses an unknown id", () => {
		const p = run([]);
		rmSync(join(p.root, "docs"), { recursive: true });
		write(p.root, "later.txt", "new\n");
		const cli = join(fileURLToPath(new URL("..", import.meta.url)), "dist", "cli.js");
		const restore = (...args: string[]) =>
			spawnSync(process.execPath, [cli, "restore", ...args, "--cwd", p.root], { encoding: "utf8" });
		const plain = restore("w1");
		expect(plain.stdout + plain.stderr).toMatch(/"ok":true/u);
		expect(read(p.root, "docs/a.md")).toBe("a\n");
		expect(existsSync(join(p.root, "later.txt"))).toBe(true);
		const exact = JSON.parse(restore("w1", "--exact").stdout) as { saved_in: string };
		expect(existsSync(join(p.root, "later.txt"))).toBe(false);
		expect(exact.saved_in).toContain(`restored-over${sep}w1-`);
		expect(restore("nope").status).not.toBe(0);
	});
});
