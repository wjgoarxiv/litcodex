import {
	chmodSync,
	cpSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readlinkSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { synthwaveRows } from "../synthwave.js";
import { PIXEL_ROWS } from "../synthwave-data.js";
import { managedMarketplaceRoot } from "./marketplace.js";
import { offerTernBar, removeTernBar, type TernDeps, ternCommand, ternEnvironment, ternFiles } from "./tern-bar.js";
import { findWindowsTern } from "./tern-windows.js";

const SOURCE = fileURLToPath(new URL("../../../../plugins/litcodex/tern", import.meta.url));

it("the picture in Tern has the pixels and the colours of the terminal's small one", () => {
	const source = readFileSync(join(SOURCE, "mark.luau"), "utf8");
	expect([...source.matchAll(/^\t"(.{24})",$/gmu)].map((row) => row[1])).toEqual([...PIXEL_ROWS["B-S"]]);
	const drawn = synthwaveRows({ columns: 24, mode: "truecolor" }).join("");
	const table = source.slice(source.indexOf("local COLOURS"), source.indexOf("local NAME_INKS"));
	const colours = [...table.matchAll(/\["(.)"\] = "(#[0-9a-f]{6})"/gu)];
	expect(new Set(colours.map((one) => one[1]))).toEqual(new Set(PIXEL_ROWS["B-S"].join("")));
	for (const [, , hex = ""] of colours)
		expect(drawn).toContain([1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)).join(";"));
});

/** Stands in for Tern's own command: the plugins folder, install with --force, remove, and a failure on request. */
const FAKE = `#!${process.execPath}
const fs = require("node:fs"), path = require("node:path");
const [, verb, ...rest] = process.argv.slice(2);
const dir = path.join(process.env.TERN_CONFIG_DIR, "plugins");
if (verb === "dir") { console.log(JSON.stringify({ dir })); process.exit(0); }
fs.appendFileSync(process.env.TERN_CONFIG_DIR + "/calls", verb + " " + rest.filter((a) => !a.startsWith("/")).join(" ") + "\\n");
const id = verb === "install" ? /^id = "(.+)"$/m.exec(fs.readFileSync(path.join(rest[0], "plugin.toml"), "utf8"))[1] : "";
if (process.env.FAKE_FAIL === "1" || (id && process.env.FAKE_FAIL === id)) { console.error("tern plugin: no room"); process.exit(1); }
if (verb === "install") {
	const own = path.join(dir, id);
	if (fs.existsSync(own) && !rest.includes("--force")) process.exit(1);
	fs.rmSync(own, { recursive: true, force: true });
	fs.cpSync(rest[0], own, { recursive: true });
}
if (verb === "remove") fs.rmSync(path.join(dir, rest[0]), { recursive: true });
`;

function program(path: string, body = FAKE): string {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, body);
	chmodSync(path, 0o755);
	return path;
}

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

interface World {
	readonly env: NodeJS.ProcessEnv;
	readonly deps: TernDeps;
	readonly plugin: string;
	readonly phone: string;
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
		deps: { source: SOURCE, app: join(root, "no-app"), platform: "darwin" },
		plugin: join(root, "config", "plugins", "litcodex"),
		phone: join(root, "config", "plugins", "litcodex-phone"),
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
		expect(existsSync(w.phone)).toBe(false);
		expect(w.calls()).toEqual(["install ", "install ", "remove litcodex-phone", "remove litcodex"]);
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
		const found: World = { ...app, deps: { ...app.deps, app: path } };
		expect((await tern(found, ["install", "--yes"])).code).toBe(0);
		expect(existsSync(found.plugin)).toBe(true);
	});

	it.each([
		["darwin", "home/Applications/Tern.app/Contents/MacOS/tern"],
		["linux", "home/.local/bin/tern"],
		["linux", "home/.local/share/tern/build/tern"],
		["win32", "local/Programs/Tern/tern.exe"],
		["win32", "local/Programs/Tern/tern.com"],
		["win32", "bin/tern.exe"],
	] as [NodeJS.Platform, string][])("finds Tern on %s at %s", async (platform, place) => {
		const w = world({ tern: false });
		const path = program(join(w.root, place));
		// A copy of the environment on Windows spells it `Path`.
		const { PATH, ...rest } = w.env;
		const env =
			platform === "win32" ? { ...rest, Path: `${w.root};${PATH}`, LOCALAPPDATA: join(w.root, "local") } : w.env;
		const deps = { ...w.deps, platform };
		expect(ternFiles(env, deps)).toEqual([path]);
		expect((await tern({ ...w, deps }, ["install", "--yes"], null, env)).code).toBe(0);
		expect(existsSync(w.plugin)).toBe(true);
	});

	it("leaves the Tern of Windows alone from Linux, where its folder is on PATH too", () => {
		const w = world({ tern: false });
		program(join(w.root, "bin", "tern.exe"));
		expect(ternFiles(w.env, { ...w.deps, platform: "linux" })).toEqual([]);
	});

	it.each([
		["does not know the words", "process.exit(1);"],
		["answers with something else", 'console.log("tern 0.24");'],
		["names no whole path", 'console.log(JSON.stringify({ dir: "plugins" }));'],
	])("goes past another program called tern that %s", async (_name, body) => {
		const w = world({ tern: false });
		program(join(w.root, "bin", "tern"), `#!${process.execPath}\n${body}\n`);
		const none = await tern(w, ["install", "--yes"]);
		expect(none.code).toBe(1);
		expect(none.text).toContain("did not find Tern");
		expect(await offer(w, true)).toEqual({ outcome: "no-tern", asked: 0, text: "" });
		const app = program(join(w.root, "app-tern"));
		expect((await tern({ ...w, deps: { ...w.deps, app } }, ["install", "--yes"])).code).toBe(0);
		expect(existsSync(w.plugin)).toBe(true);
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

describe("the second plugin, for a phone", () => {
	const config = (w: World) => JSON.parse(readFileSync(join(w.plugin, "config.json"), "utf8"));

	it("reads its sheet through a link to a private file beside the pane files, and a card drawn there is no change", async () => {
		const w = world();
		await tern(w, ["install", "--yes"]);
		const sheet = join(w.root, "home", ".codex", "litcodex", "tern", "phone.css");
		expect(readlinkSync(join(w.phone, "phone.css"))).toBe(sheet);
		expect(lstatSync(sheet).mode & 0o777).toBe(0o600);
		expect(config(w)).toMatchObject({
			version: expect.stringMatching(/^\d+\.\d+/u),
			phone: sheet,
			tern: join(w.root, "bin", "tern"),
		});
		writeFileSync(sheet, ".card {}");
		const calls = w.calls().length;
		expect((await tern(w, ["install", "--yes"])).text).toContain("up to date");
		expect(w.calls()).toHaveLength(calls);
		rmSync(w.phone, { recursive: true });
		expect((await tern(w, ["install", "--yes"])).code).toBe(0);
		expect(existsSync(join(w.phone, "plugin.toml"))).toBe(true);
	});

	it("comes from the same release as the card when the LitCodex in this Codex home is older than it", async () => {
		const w = world();
		const older = join(managedMarketplaceRoot(w.env["CODEX_HOME"] as string), "plugins", "litcodex", "tern");
		cpSync(SOURCE, older, { recursive: true });
		rmSync(join(older, "phone.luau"));
		writeFileSync(join(older, "host.luau"), "-- an older release\n");
		const said = await tern({ ...w, deps: { app: join(w.root, "no-app"), platform: "darwin" } }, [
			"install",
			"--yes",
		]);
		expect(said.code).toBe(0);
		expect(existsSync(w.phone)).toBe(true);
		expect(readFileSync(join(w.plugin, "host.luau"), "utf8")).toBe(readFileSync(join(SOURCE, "host.luau"), "utf8"));
	});

	it("leaves one of the user's own alone, and the card on this computer goes in without it", async () => {
		const w = world();
		mkdirSync(w.phone);
		writeFileSync(join(w.phone, "plugin.toml"), 'schema = 1\nid = "litcodex-phone"\n');
		expect((await tern(w, ["install", "--yes"])).code).toBe(0);
		expect(config(w)).toEqual({ dir: paneFolder(w), version: expect.any(String) });
		expect((await tern(w, ["remove", "--yes"])).code).toBe(0);
		expect(existsSync(w.plugin)).toBe(false);
		expect(existsSync(w.phone)).toBe(true);
	});

	it("does not stand in the way of the card when Tern refuses it, nor stay alone when Tern refuses the card", async () => {
		const without = world();
		const said = await tern(without, ["install", "--yes"], null, { ...without.env, FAKE_FAIL: "litcodex-phone" });
		expect(said.code).toBe(0);
		expect(said.text).toContain("on this computer only");
		expect(config(without)).toEqual({ dir: paneFolder(without), version: expect.any(String) });
		const alone = world();
		expect((await tern(alone, ["install", "--yes"], null, { ...alone.env, FAKE_FAIL: "litcodex" })).code).toBe(1);
		expect(existsSync(alone.phone)).toBe(false);
	});
});

it("gives Tern the two Windows folders that an update in the background does not pass on", () => {
	const home = "C:\\Users\\me";
	const given = { PATH: "p", USERPROFILE: home };
	expect(ternEnvironment(given, "win32", home)).toEqual({
		...given,
		APPDATA: `${home}\\AppData\\Roaming`,
		LOCALAPPDATA: `${home}\\AppData\\Local`,
	});
	expect(ternEnvironment({ ...given, APPDATA: "D:\\roam" }, "win32", home)["APPDATA"]).toBe("D:\\roam");
	expect(ternEnvironment(given, "darwin", home)).toBe(given);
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
			"grid.luau",
			"mark.luau",
			"phone.luau",
			"room.luau",
		])
			writeFileSync(join(newer, name), `${readFileSync(join(SOURCE, name), "utf8")}\n`);
		cpSync(`${SOURCE}-phone`, `${newer}-phone`, { recursive: true });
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

/**
 * A WSL with Tern for Windows beside the Linux one. `tern.exe` and `wslpath` stand in for the real ones: they take and give
 * Windows paths only.
 */
function wslWorld(): World & { readonly there: string; touched(): boolean } {
	const w = world();
	const windows = join(w.root, "windows");
	mkdirSync(join(windows, "plugins"), { recursive: true });
	const used = `echo used >> '${w.root}/used'`;
	program(
		join(w.root, "bin", "wslpath"),
		`#!/bin/sh\n${used}\ncase "$1" in -w) printf '%s\\n' "//wsl.localhost/Test$2" | /usr/bin/tr / '\\\\' ;; -u) printf '%s\\n' "$2" ;; esac\n`,
	);
	program(
		join(w.root, "bin", "tern.exe"),
		`#!/bin/sh\n${used}\nfor x in "$@"; do case "$x" in //wsl.localhost/Test/*) x="\${x#//wsl.localhost/Test}" ;; /*) echo 'no such folder in Windows' >&2; exit 1 ;; esac; set -- "$@" "$x"; shift; done\nTERN_CONFIG_DIR='${windows}' exec '${join(w.root, "bin", "tern")}' "$@"\n`,
	);
	return {
		...w,
		deps: { ...w.deps, windows: { wsl: true } },
		there: join(windows, "plugins", "litcodex"),
		touched: () => existsSync(join(w.root, "used")),
	};
}
const configOf = (plugin: string) => JSON.parse(readFileSync(join(plugin, "config.json"), "utf8"));
async function updated(w: World): Promise<string> {
	let text = "";
	const write = (line: string) => {
		text += line;
	};
	await offerTernBar({ env: w.env, interactive: false, write, confirm: async () => false }, w.deps);
	return text;
}

describe.skipIf(process.platform === "win32")("the LIT card from WSL in Tern for Windows", () => {
	it("goes into both, and the Windows copy reads the same folder over the network path", async () => {
		const w = wslWorld();
		expect((await tern(w, ["install"])).text).toContain(w.there);
		expect(existsSync(w.there)).toBe(false);
		const yes = await tern(w, ["install", "--yes"]);
		expect(yes).toMatchObject({ code: 0 });
		expect(yes.text).toContain("in Tern for Windows too");
		expect(configOf(w.there)).toMatchObject({
			dir: `//wsl.localhost/Test${join(w.root, "home", ".codex", "litcodex", "tern")}`,
			wsl: true,
		});
		expect(configOf(w.plugin)).not.toHaveProperty("wsl");
		expect((await tern(w, ["status"])).text).toContain(`in Tern for Windows: ${w.there}`);
		expect(await updated(w)).toBe("");
		expect((await tern(w, ["remove", "--yes"])).text).toContain("out of Tern for Windows too");
		expect([w.there, w.plugin].some((path) => existsSync(path))).toBe(false);
	});

	it("comes with an update for those who have the card, and stays out once it was taken out there", async () => {
		const w = wslWorld();
		expect(await updated(w)).toBe("");
		expect(existsSync(w.there)).toBe(false);
		await tern({ ...w, deps: { ...w.deps, windows: { wsl: false } } }, ["install", "--yes"]);
		expect(await updated(w)).toContain("in Tern for Windows too");
		rmSync(w.there, { recursive: true });
		expect(await updated(w)).toBe("");
		expect(existsSync(w.there)).toBe(false);
		await tern(w, ["install", "--yes"]);
		expect(existsSync(w.there)).toBe(true);
		expect(removeTernBar(w.env, w.deps)).toContain("out of Tern for Windows too");
		expect([w.there, w.plugin].some((path) => existsSync(path))).toBe(false);
	});

	it("leaves a plugin of that name alone that it did not put there", async () => {
		const w = wslWorld();
		mkdirSync(w.there, { recursive: true });
		writeFileSync(join(w.there, "plugin.toml"), 'id = "litcodex"\n');
		const said = await tern(w, ["install", "--yes"]);
		expect(said.code).toBe(0);
		expect(said.text).toContain("Tern for Windows already has a plugin of the same name");
		expect(existsSync(join(w.there, "config.json"))).toBe(false);
		expect(existsSync(w.plugin)).toBe(true);
	});

	it("looks at nothing, says nothing and records nothing outside WSL", async () => {
		const w = wslWorld();
		const elsewhere = { ...w, deps: { ...w.deps, windows: { wsl: false } } };
		const text = (await tern(elsewhere, ["install", "--yes"])).text + (await tern(elsewhere, ["status"])).text;
		expect(text + (await updated(elsewhere))).not.toMatch(/for Windows/u);
		const record = JSON.parse(readFileSync(join(w.root, "home", ".litcodex", "tern-bar.json"), "utf8"));
		expect(Object.keys(record)).toEqual(["schemaVersion", "files", "phone"]);
		if (process.platform !== "linux") expect(findWindowsTern(w.env)).toBeNull();
		expect(w.touched()).toBe(false);
	});
});
