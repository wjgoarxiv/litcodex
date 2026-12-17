import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SKILLS_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "skills");
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

// The 43 family skill ids: every one ships here, full or as a pointer stub.
const EXPECTED_IDS = [
	"autoconference",
	"autoresearch",
	"browser-drive",
	"comment-checker",
	"debugging",
	"deep-interview",
	"frontend-ui-ux",
	"lit-adhd",
	"lit-brainstorm",
	"lit-burnoff",
	"lit-burnoff-file",
	"lit-code",
	"lit-commit",
	"lit-comprehend",
	"lit-crucible",
	"lit-diagram-drawer",
	"lit-docx",
	"lit-handoff",
	"lit-hijack",
	"lit-humanizer",
	"lit-init",
	"lit-loop",
	"lit-plan",
	"lit-pptx",
	"lit-schematic",
	"lit-scientific-visualization",
	"lit-team",
	"lit-typographic-motion",
	"lit-xlsx",
	"litgoal",
	"litresearch",
	"litwork",
	"lsp",
	"lsp-setup",
	"readme-studio",
	"refactor",
	"review-work",
	"rules",
	"start-work",
	"structural-search",
	"ultra-brainstorm",
	"visual-qa",
	"wikify",
];

describe("K01 skill inventory", () => {
	it("every family skill id ships a folder with a SKILL.md", () => {
		for (const id of EXPECTED_IDS) {
			expect(existsSync(join(SKILLS_ROOT, id, "SKILL.md")), id).toBe(true);
		}
	});

	it("lit-xlsx is a pointer stub with the install line", () => {
		const text = readFileSync(join(SKILLS_ROOT, "lit-xlsx", "SKILL.md"), "utf8");
		expect(text).toContain("wjgoarxiv-skills");
		expect(text).toContain("extensions install lit-xlsx");
	});

	it("every concrete references/ or scripts/ file a SKILL.md names exists in its folder", () => {
		const missing: string[] = [];
		for (const id of readdirSync(SKILLS_ROOT, { withFileTypes: true })
			.filter((entry) => entry.isDirectory())
			.map((entry) => entry.name)) {
			const skillPath = join(SKILLS_ROOT, id, "SKILL.md");
			if (!existsSync(skillPath)) continue;
			const text = readFileSync(skillPath, "utf8");
			for (const match of text.matchAll(/[^\s"'`()<>]*(?:references|scripts)\/[A-Za-z0-9._/-]+\.[A-Za-z0-9]+/gu)) {
				// A <placeholder>/scripts/... path belongs to whichever skill the text loaded, not this folder.
				if (match[0].startsWith("/")) continue;
				const rel = match[0].replace(/^[^A-Za-z0-9.]+/u, "");
				if (/^[A-Z][A-Z0-9_]*_DIR\//u.test(rel)) continue;
				if (!existsSync(resolve(SKILLS_ROOT, id, rel)) && !existsSync(resolve(REPO_ROOT, rel)))
					missing.push(`${id}: ${rel}`);
			}
		}
		expect(missing).toEqual([]);
	});
});
