import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { EXTENSION_IDS } from "./extensions.js";
import { extensionsOfferPath, type OfferInput, type OfferOutcome, offerExtensionPack } from "./extensions-offer.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

interface World {
	readonly root: string;
	readonly home: string;
	readonly codexHome: string;
	readonly project: string;
	readonly clone: string;
	readonly env: NodeJS.ProcessEnv;
}

function world(): World {
	const root = mkdtempSync(join(tmpdir(), "litcodex-offer-"));
	roots.push(root);
	const home = join(root, "home");
	const clone = join(root, "clone");
	const project = join(root, "project");
	mkdirSync(join(project, ".git"), { recursive: true });
	for (const id of EXTENSION_IDS) {
		const dir = join(clone, "variants", "litcodex", id);
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, "SKILL.md"), `---\nname: ${id}\ndescription: test\n---\n`);
	}
	return {
		root,
		home,
		codexHome: join(home, ".codex"),
		project,
		clone,
		env: {
			HOME: home,
			CODEX_HOME: join(home, ".codex"),
			XDG_CACHE_HOME: join(home, ".cache"),
			LITCODEX_DATA_ROOT: join(home, ".litcodex"),
			PATH: process.env["PATH"] ?? "",
		},
	};
}

interface Run {
	readonly outcome: OfferOutcome;
	readonly written: string;
	readonly questions: string[];
}

async function offer(
	w: World,
	opts: { interactive: boolean; answer?: boolean; git?: OfferInput["git"] },
): Promise<Run> {
	let written = "";
	const questions: string[] = [];
	const outcome = await offerExtensionPack({
		env: w.env,
		cwd: w.project,
		interactive: opts.interactive,
		write: (text) => {
			written += text;
		},
		confirm: async (question) => {
			questions.push(question.question);
			return opts.answer ?? false;
		},
		from: w.clone,
		...(opts.git === undefined ? {} : { git: opts.git }),
	});
	return { outcome, written, questions };
}

const installed = (w: World, id: string): boolean => existsSync(join(w.codexHome, "skills", id, "SKILL.md"));

describe("the extension pack offer at the end of install and update", () => {
	it("asks one question in a terminal, says what it installs and from where, and a yes installs every missing extension", async () => {
		const w = world();
		const run = await offer(w, { interactive: true, answer: true });
		expect(run.outcome).toBe("installed");
		expect(run.questions).toHaveLength(1);
		const [question] = run.questions;
		expect(question).toContain("https://github.com/wjgoarxiv/wjgoarxiv-skills");
		expect(question).toContain(join(w.codexHome, "skills"));
		expect(question).toContain("never replaced");
		expect(question).toMatch(/\[y\/N\]/u);
		expect(question).toContain(
			`Install the ${EXTENSION_IDS.length} skills (decks, documents, sheets, figures, design, video-covers, 3D scenes)`,
		);
		for (const id of EXTENSION_IDS) expect(installed(w, id), id).toBe(true);
		expect(run.written).toContain("lit-pptx: installed");
		expect(existsSync(extensionsOfferPath(w.env))).toBe(false);
	});

	it("a no (also Enter) installs nothing and is remembered, so the next run does not ask", async () => {
		const w = world();
		const no = await offer(w, { interactive: true, answer: false });
		expect(no.outcome).toBe("declined");
		expect(no.questions).toHaveLength(1);
		expect(no.written).toContain("litcodex extensions install --all");
		expect(existsSync(join(w.codexHome, "skills"))).toBe(false);
		expect(JSON.parse(readFileSync(extensionsOfferPath(w.env), "utf8"))).toMatchObject({ declined: true });
		const again = await offer(w, { interactive: true, answer: true });
		expect(again.outcome).toBe("remembered");
		expect(again.questions).toEqual([]);
		expect(existsSync(join(w.codexHome, "skills"))).toBe(false);
	});

	it("without a terminal it asks nothing, installs nothing and prints one line", async () => {
		const w = world();
		const run = await offer(w, { interactive: false, answer: true });
		expect(run.outcome).toBe("not-asked");
		expect(run.questions).toEqual([]);
		expect(run.written.trimEnd().split("\n")).toHaveLength(1);
		expect(run.written).toContain("litcodex extensions install --all");
		expect(existsSync(join(w.codexHome, "skills"))).toBe(false);
		expect(existsSync(extensionsOfferPath(w.env))).toBe(false);
	});

	it("a failed install shows the real error, is never reported installed and is not remembered as a no", async () => {
		const w = world();
		let written = "";
		const run = await offerExtensionPack({
			env: w.env,
			cwd: w.project,
			interactive: true,
			write: (text) => {
				written += text;
			},
			confirm: async () => true,
			git: () => ({ status: 128, stderr: "fatal: unable to access the shelf\n" }),
		});
		expect(run).toBe("failed");
		expect(written).toContain("unable to access the shelf");
		expect(written).toContain("Nothing was installed.");
		expect(written).not.toMatch(/: installed /u);
		expect(written).toContain("litcodex extensions install --all");
		expect(existsSync(extensionsOfferPath(w.env))).toBe(false);
		expect(existsSync(join(w.codexHome, "skills"))).toBe(false);
	});

	it("leaves out a same-name skill of the user's and names it, instead of replacing or shadowing it", async () => {
		const w = world();
		const mine = join(w.codexHome, "skills", "lit-docx");
		mkdirSync(mine, { recursive: true });
		writeFileSync(join(mine, "my-notes.md"), "mine\n");
		const elsewhere = join(w.home, ".agents", "skills", "lit-xlsx");
		mkdirSync(elsewhere, { recursive: true });
		writeFileSync(join(elsewhere, "SKILL.md"), "---\nname: lit-xlsx\n---\n");
		const run = await offer(w, { interactive: true, answer: true });
		expect(run.outcome).toBe("installed");
		expect(run.questions[0]).toContain("lit-docx");
		expect(run.questions[0]).toContain("lit-xlsx");
		expect(readFileSync(join(mine, "my-notes.md"), "utf8")).toBe("mine\n");
		expect(existsSync(join(mine, "SKILL.md"))).toBe(false);
		expect(installed(w, "lit-pptx")).toBe(true);
		expect(installed(w, "lit-xlsx")).toBe(false);
	});

	it("offers only the missing 3D scenes to someone who has the first ten and never said no", async () => {
		const w = world();
		const first = EXTENSION_IDS.filter((id) => !id.startsWith("3d-"));
		const added = new Date(2026, 10, 12, 10, 0, 0);
		expect(first).toHaveLength(10);
		for (const id of first) {
			const dir = join(w.codexHome, "skills", id);
			mkdirSync(dir, { recursive: true });
			writeFileSync(join(dir, "SKILL.md"), `---\nname: ${id}\n---\n`);
			writeFileSync(
				join(dir, ".litfamily-extension.json"),
				`${JSON.stringify({ id, source: w.clone, variant: "litcodex", installed_at: added.toISOString() })}\n`,
			);
		}
		const run = await offer(w, { interactive: true, answer: true });
		expect(run.outcome).toBe("installed");
		expect(run.questions).toHaveLength(1);
		expect(run.questions[0]).toContain("Install the 7 skills (3D scenes)");
		expect(run.questions[0]).not.toContain("decks");
		expect(run.written).toContain("3d-director: installed");
		expect(run.written).not.toContain("lit-pptx");
		for (const id of EXTENSION_IDS) expect(installed(w, id), id).toBe(true);
	});

	it("does not ask a person who said no before, not even about the 3D scenes added later", async () => {
		const w = world();
		expect((await offer(w, { interactive: true, answer: false })).outcome).toBe("declined");
		const again = await offer(w, { interactive: true, answer: true });
		expect(again.outcome).toBe("remembered");
		expect(again.questions).toEqual([]);
		expect(existsSync(join(w.codexHome, "skills"))).toBe(false);
	});

	it("asks nothing when every extension is already installed", async () => {
		const w = world();
		expect((await offer(w, { interactive: true, answer: true })).outcome).toBe("installed");
		const again = await offer(w, { interactive: true, answer: true });
		expect(again.outcome).toBe("nothing-missing");
		expect(again.questions).toEqual([]);
		expect(again.written).toBe("");
	});
});
