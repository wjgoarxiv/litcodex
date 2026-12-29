// scripts/qa-tern-card.mjs — draws the LIT card of `plugins/litcodex/tern/` in a headless Tern and keeps the pictures.
//
// Usage: node scripts/qa-tern-card.mjs <out folder>. Draws every scene in the light and the dark theme on a copy of
// the plugin, with its own settings folder and daemon socket. Exits with Tern's code, or 2 when this computer has no Tern.

import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
const file = (look, at = now) => {
	const { stages, tool, ...facts } = looks[look];
	return JSON.stringify({
		version: 1,
		session: "s",
		at,
		...facts,
		stages: stages.map(([name, state]) => ({ name, state })),
		...(tool === undefined ? {} : { tool: { name: tool.name, at: now - tool.ago * 1000 } }),
		foot: FOOT,
		plugin: "1.1.23",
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

/** Draw one scene; `state` is what the pane files hold from the start, `seed` what the scene copies there itself. */
function scene(name, { seed = {}, state = {}, look = "", other } = {}) {
	// Tern's sockets sit below this folder and a socket path must stay short.
	const dir = mkdtempSync("/tmp/lcq-");
	try {
		write(join(dir, "seed"), seed);
		write(join(dir, "state"), state);
		mkdirSync(join(dir, "tern"));
		plugin(join(dir, "both/litcodex"), join(dir, "state"));
		if (other !== undefined) {
			write(join(dir, "other"), other);
			plugin(join(dir, "both/other"), join(dir, "other"), "other");
		}
		const script = join(dir, `${name}.txt`);
		const text = readFileSync(join(fixtures, `${name}.txt`), "utf8");
		const values = { dir, name: look, look: looks[look]?.look ?? "" };
		writeFileSync(
			script,
			text.replace(/\{(dir|name|look)\}/gu, (_, key) => values[key]),
		);
		const command =
			other === undefined
				? ["plugin", "test", join(dir, "both/litcodex"), script]
				: ["shot", script, "--theme", "both"];
		const run = spawnSync(tern, [...command, "--out", resolve(out)], {
			env: { ...env, TERN_CONFIG_DIR: join(dir, "tern"), TERN_DAEMON_SOCKET: join(dir, "d.sock") },
			stdio: "inherit",
		});
		return run.status ?? 1;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

// Tern numbers the panes of a fresh window 2, 4, 6.
const codes = [
	...Object.keys(looks).map((look) => scene("look", { look, state: { "2.json": file(look) } })),
	scene("low", { state: { "2.json": file("turn") } }),
	scene("fold", { state: { "2.json": file("work") } }),
	scene("split", { seed: { "2.json": file("work"), "4.json": file("turn") } }),
	scene("beside", { look: "work", state: { "2.json": file("work") } }),
	scene("late", { seed: { "2.json": file("work") } }),
	scene("bad-files", {
		state: {
			"2.json": "{not json",
			"4.json": file("work", now - 25 * 60 * 60 * 1000),
			"6.json": JSON.stringify({ version: 1, at: now, look: 7, state: ["x"], stages: "no", foot: { ctx: 1 } }),
		},
	}),
	scene("two-products", { state: { "4.json": file("work") }, other: { "6.json": file("turn") } }),
];
process.exit(Math.max(...codes));
