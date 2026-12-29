import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { offerTernBar, removeTernBar, type TernDeps, ternCommand } from "./tern-bar.js";

const SOURCE = fileURLToPath(new URL("../../../../plugins/litcodex/tern", import.meta.url));
/** Stands in for Tern's own command: the plugins folder, install with --force, remove, and a failure on request. */
const FAKE = `#!${process.execPath}
const fs = require("node:fs"), path = require("node:path");
const [, verb, ...rest] = process.argv.slice(2);
const dir = path.join(process.env.TERN_CONFIG_DIR, "plugins"), own = path.join(dir, "litcodex");
if (verb === "dir") { console.log(JSON.stringify({ dir })); process.exit(0); }
fs.appendFileSync(process.env.TERN_CONFIG_DIR + "/calls", verb + " " + rest.filter((a) => !a.startsWith("/")).join(" ") + "\\n");
if (process.env.FAKE_FAIL) { console.error("tern plugin: no room"); process.exit(1); }
if (verb === "install") {
	if (fs.existsSync(own) && !rest.includes("--force")) process.exit(1);
	fs.rmSync(own, { recursive: true, force: true });
	fs.cpSync(rest[0], own, { recursive: true });
}
if (verb === "remove") fs.rmSync(path.join(dir, rest[0]), { recursive: true });
`;

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

interface World {
	readonly env: NodeJS.ProcessEnv;
	readonly deps: TernDeps;
	readonly plugin: string;
	readonly root: string;
	calls(): string[];
}

function world(options: { tern?: boolean } = {}): World {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "litcodex-ternbar-")));
	roots.push(root);
	for (const dir of ["bin", "config/plugins", "home"]) mkdirSync(join(root, dir), { recursive: true });
	if (options.tern !== false) {
		writeFileSync(join(root, "bin", "tern"), FAKE);
		chmodSync(join(root, "bin", "tern"), 0o755);
	}
	const env = {
		HOME: join(root, "home"),
		CODEX_HOME: join(root, "home", ".codex"),
		LITCODEX_DATA_ROOT: join(root, "home", ".litcodex"),
		TERN_CONFIG_DIR: join(root, "config"),
		PATH: join(root, "bin"),
	};
	return {
		root,
		env,
		deps: { source: SOURCE, app: join(root, "no-app") },
		plugin: join(root, "config", "plugins", "litcodex"),
		calls: () => {
			const path = join(root, "config", "calls");
			return existsSync(path) ? readFileSync(path, "utf8").trim().split("\n") : [];
		},
	};
}

interface Said {
	readonly code: number;
	readonly text: string;
	readonly questions: string[];
}

/** Run `litcodex tern …`; `answer` null is a run without a terminal. */
async function tern(w: World, args: string[], answer: string | null = null, env = w.env): Promise<Said> {
	let text = "";
	const questions: string[] = [];
	const sink = {
		write: (chunk: string) => {
			text += chunk;
			return true;
		},
	} as unknown as NodeJS.WritableStream;
	const prompt = {
		interactive: answer !== null,
		ask: async (question: string) => {
			questions.push(question);
			return answer ?? "";
		},
	};
	const code = await ternCommand(args, { env, stdout: sink, stderr: sink }, prompt, w.deps);
	return { code, text, questions };
}

async function offer(w: World, answer: boolean | null, env = w.env) {
	let text = "";
	let asked = 0;
	const outcome = await offerTernBar(
		{
			env,
			interactive: answer !== null,
			write: (chunk) => {
				text += chunk;
			},
			confirm: async () => {
				asked += 1;
				return answer === true;
			},
		},
		w.deps,
	);
	return { outcome, text, asked };
}

const paneFolder = (w: World): string => JSON.parse(readFileSync(join(w.plugin, "config.json"), "utf8")).dir;

describe("litcodex tern install and remove", () => {
	it("shows what it does, asks once, and a yes puts the line into Tern for this Codex home", async () => {
		const w = world();
		const env = { ...w.env, CODEX_HOME: join(w.root, "second-codex") };
		const said = await tern(w, ["install"], "y", env);
		expect(said.code).toBe(0);
		expect(said.questions).toHaveLength(1);
		expect(said.questions[0]).toContain("[y/N]");
		expect(said.text).toContain(w.plugin);
		expect(existsSync(join(w.plugin, "plugin.toml"))).toBe(true);
		expect(paneFolder(w)).toBe(join(w.root, "second-codex", "litcodex", "tern"));
		expect((await tern(w, ["status"], null, env)).text).toContain(w.plugin);
	});

	it.each([
		["n", "a no"],
		["", "Enter"],
		[null, "a run without a terminal"],
	] as [string | null, string][])("changes nothing on %j (%s)", async (answer) => {
		const w = world();
		const said = await tern(w, ["install"], answer);
		expect(said.code).toBe(0);
		expect(said.text).toContain(w.plugin);
		expect(w.calls()).toEqual([]);
		expect(existsSync(w.plugin)).toBe(false);
		expect(existsSync(join(w.root, "home", ".litcodex"))).toBe(false);
	});

	it("--yes installs without a question, and removes what it installed", async () => {
		const w = world();
		expect((await tern(w, ["install", "--yes"])).code).toBe(0);
		expect(existsSync(w.plugin)).toBe(true);
		expect((await tern(w, ["remove", "--yes"])).code).toBe(0);
		expect(existsSync(w.plugin)).toBe(false);
		expect(w.calls()).toEqual(["install ", "remove litcodex"]);
	});

	it("says so when Tern is not on this computer, and finds the app when `tern` is not on PATH", async () => {
		const none = world({ tern: false });
		const said = await tern(none, ["install", "--yes"]);
		expect(said.code).toBe(1);
		expect(said.text).toContain("Tern");
		const app = world({ tern: false });
		const path = join(app.root, "app-tern");
		writeFileSync(path, FAKE);
		chmodSync(path, 0o755);
		const found: World = { ...app, deps: { source: SOURCE, app: path } };
		expect((await tern(found, ["install", "--yes"])).code).toBe(0);
		expect(existsSync(found.plugin)).toBe(true);
	});

	const theirs: [string, (w: World) => Promise<string>][] = [
		[
			"someone else's plugin of the same name",
			async (w) => {
				mkdirSync(w.plugin);
				writeFileSync(join(w.plugin, "plugin.toml"), 'schema = 1\nid = "litcodex"\n');
				return w.plugin;
			},
		],
		[
			"one in a folder of another name",
			async (w) => {
				const dir = join(w.plugin, "..", "mine");
				mkdirSync(dir);
				writeFileSync(join(dir, "plugin.toml"), 'schema = 1\nid = "litcodex" # mine\n');
				return dir;
			},
		],
		[
			"a linked plugin",
			async (w) => {
				const checkout = join(w.root, "checkout");
				mkdirSync(checkout);
				writeFileSync(join(checkout, "plugin.toml"), 'schema = 1\nid = "litcodex"\n');
				writeFileSync(`${w.plugin}.path`, `${checkout}\n`);
				return checkout;
			},
		],
		[
			"a symbolic link",
			async (w) => {
				const checkout = join(w.root, "checkout");
				mkdirSync(checkout);
				writeFileSync(join(checkout, "plugin.toml"), 'schema = 1\nid = "litcodex"\n');
				symlinkSync(checkout, w.plugin);
				return w.plugin;
			},
		],
		[
			"a copy the user edited",
			async (w) => {
				await tern(w, ["install", "--yes"]);
				writeFileSync(join(w.plugin, "card.luau"), "-- mine\n");
				return w.plugin;
			},
		],
		[
			"a copy the user added a file to",
			async (w) => {
				await tern(w, ["install", "--yes"]);
				writeFileSync(join(w.plugin, "notes.md"), "mine\n");
				return w.plugin;
			},
		],
	];

	it.each(theirs)("never replaces or removes %s, and names its place", async (_name, make) => {
		const w = world();
		const place = await make(w);
		const calls = w.calls();
		const before = readFileSync(join(place, "plugin.toml"), "utf8");
		for (const verb of ["install", "remove"]) {
			const said = await tern(w, [verb, "--yes"]);
			expect(said.code).toBe(1);
			expect(said.text).toContain(place);
		}
		const update = await offer(w, true);
		expect(update).toMatchObject({ outcome: "kept", asked: 0 });
		expect(update.text).toContain(place);
		removeTernBar(w.env, w.deps);
		expect(w.calls()).toEqual(calls);
		expect(readFileSync(join(place, "plugin.toml"), "utf8")).toBe(before);
	});

	it("reports Tern's own words when Tern fails, and does not count the plugin as ours", async () => {
		const w = world();
		const said = await tern(w, ["install", "--yes"], null, { ...w.env, FAKE_FAIL: "1" });
		expect(said.code).toBe(1);
		expect(said.text).toContain("no room");
		expect(existsSync(join(w.root, "home", ".litcodex"))).toBe(false);
	});

	it("refuses words it does not know before anything runs", async () => {
		const w = world();
		expect((await tern(w, ["instal", "--yes"])).code).toBe(64);
		expect((await tern(w, ["install", "--force"])).code).toBe(64);
		expect(w.calls()).toEqual([]);
	});
});

describe("the question at the end of install and update", () => {
	it("asks once, remembers a no, and `tern install` still works later", async () => {
		const w = world();
		expect(await offer(w, false)).toMatchObject({ outcome: "declined", asked: 1 });
		expect(await offer(w, true)).toMatchObject({ outcome: "remembered", asked: 0 });
		expect(w.calls()).toEqual([]);
		expect((await tern(w, ["install", "--yes"])).code).toBe(0);
	});

	it("asks nobody without a terminal or without Tern, and then asks at the next chance", async () => {
		const w = world();
		expect(await offer(w, null)).toMatchObject({ outcome: "not-asked", asked: 0 });
		expect(await offer(world({ tern: false }), true)).toMatchObject({ outcome: "no-tern", asked: 0, text: "" });
		expect(await offer(w, true)).toMatchObject({ outcome: "installed", asked: 1 });
	});

	it("an update brings the installed line up to date with no question and keeps its Codex home", async () => {
		const w = world();
		await tern(w, ["install", "--yes"]);
		expect(await offer(w, null)).toMatchObject({ outcome: "current", text: "" });
		const newer = join(w.root, "newer");
		mkdirSync(newer);
		for (const name of [
			"plugin.toml",
			"host.luau",
			"window.luau",
			"facts.luau",
			"card.luau",
			"evening.luau",
			"glow.luau",
		])
			writeFileSync(join(newer, name), `${readFileSync(join(SOURCE, name), "utf8")}\n`);
		const next: World = { ...w, deps: { ...w.deps, source: newer } };
		const other = { ...w.env, CODEX_HOME: join(w.root, "other") };
		expect(await offer(next, null, other)).toMatchObject({ outcome: "updated", asked: 0 });
		expect(readFileSync(join(w.plugin, "card.luau"), "utf8")).toBe(readFileSync(join(newer, "card.luau"), "utf8"));
		expect(paneFolder(w)).toBe(join(w.root, "home", ".codex", "litcodex", "tern"));
	});

	it("does not ask again after the user took the line out of Tern", async () => {
		const w = world();
		await tern(w, ["install", "--yes"]);
		rmSync(w.plugin, { recursive: true });
		expect(await offer(w, true)).toMatchObject({ outcome: "remembered", asked: 0 });
		await tern(w, ["install", "--yes"]);
		await tern(w, ["remove", "--yes"]);
		expect(await offer(w, true)).toMatchObject({ outcome: "remembered", asked: 0 });
	});

	it("uninstalling LitCodex takes our line out and says nothing when there is none", async () => {
		const w = world();
		expect(removeTernBar(w.env, w.deps)).toBeNull();
		await tern(w, ["install", "--yes"]);
		expect(removeTernBar(w.env, w.deps)).toContain(w.plugin);
		expect(existsSync(w.plugin)).toBe(false);
	});
});
