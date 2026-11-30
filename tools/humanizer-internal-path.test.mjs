// tools/humanizer-internal-path.test.mjs: the lit-humanizer scanner skips internal files (plans, evidence, ledgers, the
// product's own state folder) judged from the project root down, so a project that merely lives under such a folder is
// still scanned. A relative name and the stdin marker are judged as the text given, never against the shell's folder.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";

import { parseRules, scanText } from "../plugins/litcodex/skills/lit-humanizer/scripts/core.mjs";

const RULES = parseRules(
	JSON.stringify({
		schema_version: 1,
		rules: [
			{
				id: "internal-path-probe",
				lang: "en",
				severity: "block",
				scope: "line",
				pattern: "probeword",
				flags: "i",
				context: [],
				fixture_ids: [],
			},
		],
	}),
);
const TEXT = "A line that carries the probeword once.\n";
const hits = (file) => (file === undefined ? scanText(TEXT, RULES) : scanText(TEXT, RULES, file)).length;

let holder;
let project;
let loose;
const startFolder = process.cwd();

before(() => {
	holder = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-internal-path-")));
	project = join(holder, "plans", ".litscratch", "evidence", "proj");
	loose = join(holder, "plans", ".litscratch", "evidence", "loose");
	for (const folder of [
		join(project, ".git"),
		join(project, "docs"),
		join(project, "plans"),
		join(project, "evidence"),
		join(project, ".litcodex"),
		join(loose, "docs"),
		join(holder, "evidence", "wt", "docs"),
		join(project, "plans", "clone", ".git"),
		join(project, "plans", "clone", "docs"),
		join(project, "plans", "clone", "plans"),
	]) {
		mkdirSync(folder, { recursive: true });
	}
	writeFileSync(join(holder, "evidence", "wt", ".git"), "gitdir: elsewhere\n");
});

after(() => {
	process.chdir(startFolder);
	rmSync(holder, { recursive: true, force: true });
});

describe("the internal-path skip reads an absolute path from the project root down", () => {
	test("a project under plans/.litscratch/evidence is scanned for docs and the README", () => {
		assert.ok(hits(join(project, "docs", "report.md")) > 0);
		assert.ok(hits(join(project, "README.md")) > 0);
	});

	test("plans, evidence, HANDOFF and the state folder inside that project stay skipped", () => {
		for (const file of ["plans/note.md", "evidence/note.md", ".litcodex/note.md", "HANDOFF.md"]) {
			assert.equal(hits(join(project, file)), 0, file);
		}
	});

	test("a loose file with no .git above is judged by its whole path, as before", () => {
		assert.equal(hits(join(loose, "docs", "a.md")), 0);
	});

	test("a worktree, whose .git is a file, is a project root too", () => {
		assert.ok(hits(join(holder, "evidence", "wt", "docs", "a.md")) > 0);
	});

	test("a .git inside an internal folder makes that folder a project of its own", () => {
		assert.ok(hits(join(project, "plans", "clone", "docs", "a.md")) > 0);
		assert.equal(hits(join(project, "plans", "clone", "plans", "x.md")), 0);
	});
});

describe("a relative name and the stdin marker are judged as the text given", () => {
	test("stdin, the dash and a relative name report their findings from a folder under plans/.litscratch", () => {
		process.chdir(loose);
		try {
			assert.ok(hits() > 0, "stdin default");
			assert.ok(hits("<stdin>") > 0, "<stdin>");
			assert.ok(hits("-") > 0, "-");
			assert.ok(hits("docs/report.md") > 0, "relative name");
			assert.equal(hits("plans/note.md"), 0, "a relative internal name is still skipped");
		} finally {
			process.chdir(startFolder);
		}
	});
});
