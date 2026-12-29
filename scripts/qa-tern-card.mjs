// scripts/qa-tern-card.mjs — draws the LIT card and the status line of `plugins/litcodex/tern/` in a
// headless Tern, keeps the pictures and checks how high they stand in each chat.
//
// Usage: node scripts/qa-tern-card.mjs <out folder>. Draws every scene in the light and the dark theme on a copy of
// the plugin, with its own settings folder and daemon socket. Exits 1 when a scene fails, 2 when this computer has no Tern.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(fileURLToPath(import.meta.url), "..", "..");
const fixtures = join(repo, "plugins/litcodex/components/lit-loop/test/fixtures/tern");
const APP = "/Applications/Tern.app/Contents/MacOS/tern";

const out = process.argv[2];
if (out === undefined) {
	console.error("usage: node scripts/qa-tern-card.mjs <out folder>");
	process.exit(1);
}
const { TERN_PANE, TERN_PANE_SOCKET, TERN_WINDOW_KEY, ...env } = process.env;
const tern = ["tern", APP].find((bin) => spawnSync(bin, ["--version"], { env }).status === 0);
if (tern === undefined) {
	console.error("qa-tern-card: Tern is not installed here, so nothing was drawn.");
	process.exit(2);
}

const looks = JSON.parse(readFileSync(join(fixtures, "looks.json"), "utf8"));
const now = Date.now();
const FOOT = [
	{ kind: "ctx", percent: 9, size: "258k" },
	{ kind: "limit", name: "5h", percent: 20 },
	{ kind: "limit", name: "1w", percent: 53 },
	{ kind: "git", text: "main" },
	{ kind: "model", text: "gpt-6-astra" },
];
/** A pane file as the hooks write it, from one look of looks.json. */
const file = (look, facts = {}) => {
	const { stages, tool, ...rest } = looks[look];
	return JSON.stringify({
		version: 1,
		session: "s",
		at: now,
		...rest,
		stages: stages.map(([name, state]) => ({ name, state })),
		...(tool === undefined ? {} : { tool: { name: tool.name, at: now - tool.ago * 1000 } }),
		foot: FOOT,
		plugin: "1.1.23",
		handoff: 40,
		last: 'lit start work <plans/tern-hud.md> & "tell me", 끝나면 알려 줘 🔥',
		...facts,
	});
};

const write = (dir, files) => {
	mkdirSync(dir, { recursive: true });
	for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
};

/** A copy of the plugin that reads `panes`, under another id when asked. */
function plugin(to, panes, id = "litcodex") {
	cpSync(join(repo, "plugins/litcodex/tern"), to, { recursive: true });
	for (const name of readdirSync(to)) {
		const path = join(to, name);
		writeFileSync(path, readFileSync(path, "utf8").replaceAll("litcodex", id));
	}
	writeFileSync(join(to, "config.json"), JSON.stringify({ dir: panes }));
}

/** How high the input's part of each chat is in a picture, from left to right and from top to bottom. */
function heights(folder, shot) {
	const { elements } = JSON.parse(readFileSync(join(resolve(out), folder, `${shot}.layout.json`), "utf8"));
	return elements
		.filter(({ path, visible }) => visible && /\.sf-dock[^>]*$/u.test(path))
		.sort((a, b) => a.rect[0] - b.rect[0] || a.rect[1] - b.rect[1])
		.map(({ rect }) => Math.round(rect[3]));
}

/** Draw one scene; `state` is what the pane files hold from the start, `seed` what the scene copies there itself. */
function scene(name, { seed = {}, state = {}, look = "", other, check }) {
	// Tern's sockets sit below this folder and a socket path must stay short.
	const dir = mkdtempSync("/tmp/lcq-");
	try {
		write(join(dir, "seed"), seed);
		write(join(dir, "state"), state);
		mkdirSync(join(dir, "tern"));
		cpSync(join(fixtures, "chat.sh"), join(dir, "chat.sh"));
		plugin(join(dir, "both/litcodex"), join(dir, "state"));
		if (other !== undefined) {
			write(join(dir, "other"), other);
			plugin(join(dir, "both/other"), join(dir, "other"), "other");
		}
		const script = join(dir, `${name}.txt`);
		const text = readFileSync(join(fixtures, `${name}.txt`), "utf8");
		writeFileSync(
			script,
			text.replace(/\{(dir|name)\}/gu, (_, key) => ({ dir, name: look })[key]),
		);
		const command =
			other === undefined
				? ["plugin", "test", join(dir, "both/litcodex"), script]
				: ["shot", script, "--theme", "both"];
		const run = spawnSync(tern, [...command, "--out", resolve(out)], {
			env: { ...env, HOME: dir, TERN_CONFIG_DIR: join(dir, "tern"), TERN_DAEMON_SOCKET: join(dir, "d.sock") },
			stdio: "inherit",
		});
		assert.equal(run.status, 0, "Tern failed");
		// `tern plugin test` keeps a scene's pictures in a folder of its name, `tern shot` beside the others.
		const folder = existsSync(join(resolve(out), name)) ? name : ".";
		for (const theme of ["", "-dark"]) check((shot) => heights(folder, `${shot}${theme}`), dir, theme);
		return true;
	} catch (error) {
		console.error(`qa-tern-card: ${name} ${look}: ${error.message}`);
		return false;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

const BARE = 61; // px, the input's part of the stand-in chat without us
/** The same with a card of `rows` rows above and `lines` lines below; Tern's own room above it (16 px) goes. */
const withCard = (rows, lines = 2) => BARE + rows * 20 + 14 + 6 + lines * 20 - 16;
const LOW = withCard(1, 1);

// Tern numbers the panes of a fresh window 2, 4, 6; the first is a shell.
const done = [
	...Object.keys(looks).map((look) =>
		scene("look", {
			look,
			state: { "4.json": file(look) },
			check: (high) => {
				assert.deepEqual(high(look), [withCard(5 + (looks[look].helpers?.length ?? 0))]);
				assert.deepEqual(high(`${look}-low`), [LOW]);
			},
		}),
	),
	scene("chats", {
		state: {
			"2.json": file("work"),
			"4.json": file("helpers"),
			"6.json": file("idle", { last: null }),
			"8.json": JSON.stringify({ version: 1, at: now, look: 7, state: ["x"], stages: "no", foot: { ctx: 1 } }),
		},
		check: (high) => {
			assert.deepEqual(high("two"), [withCard(8), withCard(5, 1)], "each chat shows its own file");
			assert.deepEqual(high("from-the-shell"), high("two"), "nothing jumps when the focus moves");
			assert.deepEqual(high("broken"), [withCard(8), LOW, BARE], "a broken file draws nothing");
		},
	}),
	scene("column", {
		state: Object.fromEntries([4, 6, 8].map((pane) => [`${pane}.json`, file("work")])),
		check: (high) => assert.deepEqual(high("column").sort(), [BARE, BARE, LOW].sort()),
	}),
	scene("late", {
		seed: { "2.json": file("idle"), "4.json": file("work") },
		check: (high, dir) => {
			assert.deepEqual(high("before"), [BARE]);
			assert.deepEqual(high("late"), [withCard(5)]);
			assert.equal(existsSync(join(dir, "state/2.json")), false, "a pane's file goes when its command ends");
		},
	}),
	...[
		["fresh", 0, false],
		["quiet", 31 * 60 * 1000, true],
	].map(([look, age, still]) =>
		scene("motion", {
			look,
			state: { "4.json": file("work", { at: now - age }) },
			check: (_high, _dir, theme) => {
				const [one, two] = ["one", "two"].map((moment) =>
					readFileSync(join(resolve(out), "motion", `${look}-${moment}${theme}.png`)),
				);
				assert.equal(one.equals(two), still, still ? "a chat without news moves" : "a chat at work stands still");
			},
		}),
	),
	scene("two-products", {
		state: { "4.json": file("work") },
		other: { "6.json": file("helpers") },
		check: (high) => assert.deepEqual(high("two-products"), [withCard(5), withCard(8)]),
	}),
];
process.exit(done.includes(false) ? 1 : 0);
