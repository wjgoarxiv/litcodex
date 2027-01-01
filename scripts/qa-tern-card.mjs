// scripts/qa-tern-card.mjs — draws the LIT card and the status line of `plugins/litcodex/tern/` in a
// headless Tern, keeps the pictures and checks how high they stand in each chat.
//
// Usage: node scripts/qa-tern-card.mjs <out folder> [scene ...]. Draws every scene, or the named ones, in the light and the
// dark theme on a copy of the plugin, with its own settings folder and daemon socket. Exits 1 when a scene fails, 2 when this
// computer has no Tern.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
	chmodSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";

const repo = resolve(fileURLToPath(import.meta.url), "..", "..");
const fixtures = join(repo, "plugins/litcodex/components/lit-loop/test/fixtures/tern");
const APP = "/Applications/Tern.app/Contents/MacOS/tern";

const [out, ...only] = process.argv.slice(2);
if (out === undefined) {
	console.error("usage: node scripts/qa-tern-card.mjs <out folder> [scene ...]");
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
		plugin: "1.1.33",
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
function plugin(to, panes, id = "litcodex", config = {}) {
	cpSync(join(repo, "plugins/litcodex/tern"), to, { recursive: true });
	for (const name of readdirSync(to)) {
		const path = join(to, name);
		writeFileSync(path, readFileSync(path, "utf8").replaceAll("litcodex", id));
	}
	writeFileSync(join(to, "config.json"), JSON.stringify({ dir: panes, ...config }));
}

/** Makes the copy in `to` keep every sheet it gives to Tern in `sheets`, numbered from the first to the last. */
function kept(to, sheets) {
	mkdirSync(sheets);
	const path = join(to, "window.luau");
	const code = readFileSync(path, "utf8").replaceAll("tern.css(", "give(");
	const give = `local count = 1000
local function give(name, css)
	count += 1
	tern.css(name, css)
	tern.fs.write(string.format("${sheets}/%d-%s.css", count, name), css)
end`;
	writeFileSync(
		path,
		code.replace('local tern = require("tern")', (line) => `${line}\n${give}`),
	);
}

/** Changes a file of the copy in `to`; fails when it no longer has the text to change. */
function patch(to, name, from, by) {
	const path = join(to, name);
	const code = readFileSync(path, "utf8");
	assert.ok(code.includes(from), `${name} has no ${from}`);
	writeFileSync(
		path,
		code.replace(from, () => by),
	);
}

/** Makes the copy in `to` write what the list shows to `dir/model.json`, and every change of its marks to `dir/marks`. */
function told(to, dir) {
	mkdirSync(join(dir, "marks"));
	patch(to, "window.luau", "list.text = text\n", `list.text = text\n\ttern.fs.write("${dir}/model.json", text)\n`);
	const keep = `function(key, value)
	tern.kv.set(key, value)
	local folder = "${dir}/marks"
	tern.fs.write(string.format("%s/%d.json", folder, 1000 + #tern.fs.list(folder)), tern.json.encode(value or {}))
end`;
	patch(to, "marks.luau", "pcall(tern.kv.set,", `pcall(${keep},`);
}
const json = (...path) => JSON.parse(readFileSync(join(...path), "utf8"));

/** The pictures in a sheet, as SVG. */
const drawings = (css) =>
	[...css.matchAll(/url\("data:image\/svg\+xml,([^"]*)"\)/gu)].map(([, svg]) => decodeURIComponent(svg));

/** The words of the pictures in a sheet that do not stand in the middle of their cells, which are 7.8 px wide. */
function besideTheGrid(css) {
	return drawings(css).flatMap((svg) => {
		const letters = [...svg.matchAll(/<text x='([^']*)'[^>]*>([^<]*)</gu)].flatMap(([, places, words]) => {
			const signs = [...words.replace(/&\w+;/gu, "&")];
			return places.split(" ").map((x, k) => {
				const wide = /[\u1100-\u115f\uac00-\ud7a3\u{1f000}-\u{1faff}]/u.test(signs[k]) ? 2 : 1;
				return { sign: signs[k], cell: x / 7.8 - wide / 2 };
			});
		});
		const off = (cell) => cell - letters[0].cell - Math.round(cell - letters[0].cell);
		return letters.filter(({ cell }) => Math.abs(off(cell)) > 0.02).map(({ sign }) => sign);
	});
}

/** How high the input's part of each chat is in a picture, from left to right and from top to bottom. */
function heights(folder, shot) {
	const { elements } = JSON.parse(readFileSync(join(resolve(out), folder, `${shot}.layout.json`), "utf8"));
	return elements
		.filter(({ path, visible }) => visible && /\.sf-dock[^>]*$/u.test(path))
		.sort((a, b) => a.rect[0] - b.rect[0] || a.rect[1] - b.rect[1])
		.map(({ rect }) => Math.round(rect[3]));
}

/** The names of the elements in Tern's sidebar whose path fits `mark`, from top to bottom. */
function inSidebar(folder, shot, mark) {
	const { elements } = JSON.parse(readFileSync(join(resolve(out), folder, `${shot}.layout.json`), "utf8"));
	return elements
		.filter(({ path, visible }) => visible && path.startsWith("aside#sidebar") && mark.test(path))
		.sort((a, b) => a.rect[1] - b.rect[1])
		.map(({ path }) => path.split(">").at(-1));
}

/** One row of a picture's pixels, `[red, green, blue]` each. Tern's pictures have 8 bits a colour, some of them with alpha. */
function pixels(png, row) {
	const [width, size] = [png.readUInt32BE(16), png[25] === 6 ? 4 : 3];
	const data = [];
	for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) {
		if (png.toString("latin1", at + 4, at + 8) === "IDAT")
			data.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
	}
	const bytes = inflateSync(Buffer.concat(data));
	const length = width * size;
	let line = Buffer.alloc(length);
	for (let y = 0; y <= row; y += 1) {
		const up = line;
		const filter = bytes[y * (length + 1)];
		line = Buffer.from(bytes.subarray(y * (length + 1) + 1, (y + 1) * (length + 1)));
		for (let k = 0; k < length; k += 1) {
			const left = k < size ? 0 : line[k - size];
			const corner = k < size ? 0 : up[k - size];
			if (filter === 1) line[k] += left;
			else if (filter === 2) line[k] += up[k];
			else if (filter === 3) line[k] += (left + up[k]) >> 1;
			else if (filter === 4) {
				const [dl, du, dc] = [up[k] - corner, left - corner, left + up[k] - 2 * corner].map(Math.abs);
				line[k] += dl <= du && dl <= dc ? left : du <= dc ? up[k] : corner;
			}
		}
	}
	return Array.from({ length: width }, (_, x) => [...line.subarray(x * size, x * size + 3)]);
}

/**
 * Where the card, the input and the status line of the only chat in a picture begin and end, in px of the page: the line at
 * so many rows from its end. `under` tells how much of the input's part is below the input.
 */
function edges(folder, shot, rows = 0.5) {
	const { elements, viewport } = JSON.parse(readFileSync(join(resolve(out), folder, `${shot}.layout.json`), "utf8"));
	const find = (path) => elements.findLast((element) => element.visible && path.test(element.path));
	const dock = find(/\.sf-dock[^>]*$/u);
	const [, y, , high] = dock.rect;
	const [left, , wide] = find(/\.tn-body[^>]*$/u).rect;
	const box = find(/\.sf-dock[^>]*>div\.sf\.sf-col\.gap-none[^>]*$/u).rect;
	// In Console the box is as wide as the chat, and the input is the row in it.
	const input = find(/\.sf-chat-console[^>]*>div\.sf\.sf-col\.gap-none[^>]*>div\.sf\.sf-row[^>]*$/u)?.rect ?? box;
	const png = readFileSync(join(resolve(out), folder, `${shot}.png`));
	const scale = png.readUInt32BE(16) / viewport.width;
	const zoom = Number.parseFloat(dock.fontSize) / 13;
	// What is drawn at one height of the chat. The chat itself has a frame.
	const at = (height) => {
		const [from, to] = [left + 4, left + wide - 4].map((x) => Math.round(x * scale));
		const row = pixels(png, Math.round(height * scale)).slice(from, to);
		const drawn = row.flatMap((colour, k) => (colour.some((part, c) => Math.abs(part - row[0][c]) > 12) ? [k] : []));
		return [from + drawn[0], from + drawn.at(-1) + 1].map((k) => k / scale);
	};
	return {
		chat: [left, left + wide],
		card: at(y + 50), // where it has its frame at both ends
		input: [input[0], input[0] + input[2]],
		line: at(y + high - rows * ROW * zoom),
		under: (y + high - box[1] - box[3]) / zoom,
		zoom,
	};
}
const middle = ([from, to]) => (from + to) / 2;

/** Stands in for the command the plugin asks who is connected, and says that a phone is. */
const STAND_IN = `#!/bin/sh
echo "$@" >> "$0.log"
# The last sheet with a new chat in it.
[ "$1" = plugin ] && grep -q "codex cli" "$(dirname "$0")/phone.css" && cp "$(dirname "$0")/phone.css" "$0.new"
echo '{"clients":[{"kind":"remote","identity":{"hops":[{"method":"local"}]}}]}'
`;

/**
 * Draw one scene; `state` is what the pane files hold from the start, `seed` what the scene copies there itself. With `phone`,
 * the sheet for phones, only the small phone plugin runs. `change` changes the copy of the plugin.
 */
function scene(name, { seed = {}, state = {}, look = "", other, phone, sheets, change, check }) {
	if (only.length > 0 && !only.includes(name)) return true;
	// Tern's sockets sit below this folder and a socket path must stay short.
	const dir = mkdtempSync("/tmp/lcq-");
	try {
		write(join(dir, "seed"), seed);
		write(join(dir, "state"), state);
		mkdirSync(join(dir, "tern"));
		for (const chat of ["chat.sh", "composer.sh"]) cpSync(join(fixtures, chat), join(dir, chat));
		if (phone === undefined) {
			const program = join(dir, "tern-command");
			writeFileSync(program, STAND_IN);
			chmodSync(program, 0o755);
			plugin(join(dir, "both/litcodex"), join(dir, "state"), "litcodex", {
				phone: join(dir, "phone.css"),
				tern: program,
				version: "9.9.9",
			});
			if (sheets) kept(join(dir, "both/litcodex"), join(dir, "sheets"));
			change?.(join(dir, "both/litcodex"), dir);
		} else {
			cpSync(join(repo, "plugins/litcodex/tern-phone"), join(dir, "both/litcodex"), { recursive: true });
			writeFileSync(join(dir, "both/litcodex/phone.css"), phone);
		}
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
		for (const theme of ["", "-dark"]) check((shot) => heights(folder, `${shot}${theme}`), dir, theme, folder);
		return true;
	} catch (error) {
		console.error(`qa-tern-card: ${name} ${look}: ${error.message}`);
		return false;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

const BARE = 69; // px, the input's part of the stand-in chat without us
const ROW = 16.5; // px, a row of the card: the height of a terminal's cell at 13 px, and no gap between two rows
/** On a phone Tern has no room to give back, and 8 px more stand between the card and what is above it. */
const onPhone = (rows, lines) => Math.floor(rows * ROW + 14 + 6 + lines * ROW + 8);
/** The same with a card of `rows` rows above and `lines` lines below; Tern's own room above it (16 px) goes. */
const withCard = (rows, lines = 3) => Math.floor(BARE + rows * ROW + 14 + 6 + lines * ROW - 16);
const LOW = withCard(1, 1);

const KOREAN =
	"지금 가입 화면의 이메일 확인 단계를 먼저 고치고 나서 비밀번호 재설정 화면과 로그인 화면도 같은 방식으로 한꺼번에 바꾸는 순서로 진행해도 괜찮을까요?";
/** Last answers, and the question the list shows of each. */
const QUESTIONS = {
	"": "",
	"All done.": "",
	"Two folders.\n\n**Shall I delete `build/old` and [the cache](https://x.test/?a=1)?**\n- yes\n- no":
		"Shall I delete build/old and the cache?",
	"Is it red? It is.\n\nWhich one do you want, the *first* or the __second__?":
		"Which one do you want, the first or the second?",
	"Look at https://x.test/?a=1 first.": "",
	"What is it?\n```sh\necho really?\n```": "What is it?",
	"Run `ls ?` now.": "",
	"- [ ] Keep snake_case_name and 2 * 3 * 4?": "Keep snake_case_name and 2 * 3 * 4?",
	"> 2. Use a library, e.g. React?": "Use a library, e.g. React?",
	"## Why?\nBecause.": "",
	"変更しました。進めますか？": "進めますか?",
	"다 했습니다. 올릴까요？ 아니면 기다릴까요?": "아니면 기다릴까요?",
	[`방법이 둘입니다. ${KOREAN}`]: `${[...KOREAN].slice(0, 79).join("")}…`,
	[`${"🔥".repeat(100)}?`]: `${"🔥".repeat(79)}…`,
	[`Shall I?${"\nMore words.".repeat(12)}`]: "",
	[`${"long ".repeat(9000)}\nShall\tI go on ?`]: "Shall I go on ?",
	"Shall I\u0007 go on?\r\n\r\nSay \u201cyes\u201d or \u201cno\u201d.": "Shall I go on?",
	"한글 \u2018이름\u2019을 쓸까요? \u201c네\u201d": "한글 '이름'을 쓸까요?",
};
/** Stands in for the window's half and asks the modules themselves. */
const PROBE = `local tern = require("tern")
local question = require("./question")
local marks = require("./marks")
local questions = {}
for k, text in tern.json.decode(tern.fs.read("cases.json", 256 * 1024)) do
	questions[k] = question(text) or ""
end
local function panes(now)
	local found = {}
	for pane in marks.all(now) do
		table.insert(found, pane)
	end
	return found
end
local now = os.time()
local day = 24 * 60 * 60
marks.put(4, { ended = "done", at = now - day - 60 }, now - day - 60)
local old = #panes(now)
for _ = 1, 3 do
	marks.put(8, { ended = "failed", at = now }, now)
end
local after = panes(now)
marks.put(8, nil, now)
marks.put(12, nil, now)
local found = { questions = questions, marks = { old = old, after = after, gone = tern.kv.get("chats-marks") == nil } }
tern.fs.write("{dir}/probe.json", tern.json.encode(found))
`;

/** Writes the sheet of the card for each pane file of cases.json, as wide as a chat can be and on a phone. */
const SHEETS = `local tern = require("tern")
local card, facts, room = require("./card"), require("./facts"), require("./room")
local now = {now}
local function draw(k, raw, phone)
	local m = facts.read(raw, now)
	m.room, m.phone = if phone then nil else room.of("Reader", "Full"), phone or nil
	local line = facts.status(m, function()
		return {}
	end, now)
	local css = card.sheet(":scope", m, line, "litcodex-4-1", {})
	tern.fs.write(string.format("{dir}/%s-%d.css", if phone then "phone" else "chat", k), css)
end
for k, raw in tern.json.decode(tern.fs.read("cases.json", 256 * 1024)) do
	for n, phone in { false, true } do
		tern.timer(60 * (2 * k + n), function()
			draw(k, raw, phone)
		end)
	end
end
`;
/** Pane files with 18 of 22 rows blocked, and what the card has besides. */
const HELD = [
	{},
	{ tool: undefined },
	{ next: "Draw it" },
	{ next: null },
	{ next: null, waiting: "`lit approve` runs 2 steps · `lit deny` drops them" },
	{ helpers: looks.helpers.helpers },
];
/** Counts no card may show as blocked rows. */
const ODD = [0, -1, 20, "18", null];
/** What the sheet of a card says of the row of the task in a chat of so many px. */
function placesAt(css, width) {
	const found = {};
	const told = (text) => {
		for (const [, name, value] of text.matchAll(/--litcodex-(sun|tool|words|w3): ([^;]*)/gu)) found[name] = value;
	};
	told(css.slice(0, css.indexOf("\n")));
	for (const [, limit, text] of css.matchAll(
		/@container litcodex \(width < (\d+)px\) \{ :scope \.tv-dock \{ ([^}]*) \}/gu,
	))
		if (width < Number(limit)) told(text);
	return found;
}
/** The letters of the row that begins with `task` in a card's picture, without the spaces; "" when it has none. */
function taskOf(svg) {
	const letters = [...svg.matchAll(/<text x='([^']*)' y='([^']*)'[^>]*>([^<]*)</gu)].flatMap(
		([, places, y, words]) => {
			const signs = [...words.replace(/&\w+;/gu, "&")];
			return places.split(" ").map((x, k) => ({ x: Number(x), y, sign: signs[k] }));
		},
	);
	const rows = [...new Set(letters.map(({ y }) => y))].map((row) =>
		letters
			.filter(({ y }) => y === row)
			.sort((a, b) => a.x - b.x)
			.map(({ sign }) => sign)
			.join(""),
	);
	return rows.find((row) => row.startsWith("task")) ?? "";
}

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
			assert.deepEqual(high("two"), [withCard(8, 4), withCard(5, 3)], "each chat shows its own file");
			assert.deepEqual(high("from-the-shell"), high("two"), "nothing jumps when the focus moves");
			assert.deepEqual(high("broken"), [withCard(8, 4), LOW, BARE], "a broken file draws nothing");
			const [work, , bare] = high("large");
			assert.ok(
				Math.abs(bare - (BARE * 15) / 13) <= 2 && Math.abs(work - (withCard(8) * 15) / 13) <= 2,
				`the card grows with the font as the input does: ${work}, ${bare}`,
			);
		},
	}),
	scene("console", {
		state: { "4.json": file("work") },
		check: (_high, _dir, theme, folder) => {
			for (const shot of ["wide", "narrow", "large"]) {
				const { card, input } = edges(folder, `console-${shot}${theme}`);
				assert.ok(
					card.every((end, k) => Math.abs(end - input[k]) <= 3),
					`${shot}: the card stands from ${card.join(" to ")}, the input from ${input.join(" to ")}`,
				);
			}
		},
	}),
	...["reader", "spine", "console"].flatMap((look) => [
		scene("tray", {
			look,
			state: { "4.json": file("work") },
			check: (_high, _dir, theme, folder) => {
				for (const [shot, rows] of [
					["", 2],
					["-low", 1],
				]) {
					const { under } = edges(folder, `${look}${shot}${theme}`);
					assert.ok(
						under >= 6 + rows * ROW,
						`tray ${look}${shot}: the status line is below the input, not over it: ${under}`,
					);
				}
				const { card, line } = edges(folder, `${look}${theme}`, 1.5);
				assert.ok(line[0] <= card[0] + 2, `tray ${look}: the line is there: ${line[0]}, ${card[0]}`);
			},
		}),
		scene("long", {
			look,
			state: {
				"4.json": file("work", {
					foot: [
						...FOOT.slice(0, 3),
						{ kind: "git", text: "feat/a-long-branch-name" },
						{ kind: "model", text: "gpt-6-astra-with-a-very-long-name" },
					],
				}),
			},
			check: (_high, _dir, theme, folder) => {
				for (const shot of ["wide", "tight", "large"]) {
					// The facts and the last request.
					const { chat, input, line, under, zoom } = edges(folder, `${look}-${shot}${theme}`, 1.5);
					const where = `long ${look}-${shot}: the facts stand from ${line.join(" to ")}, the input from ${input.join(" to ")}`;
					assert.ok(under < 6 + 3 * ROW, `${where}: they are in one row`);
					assert.ok(Math.abs(middle(line) - middle(input)) <= 2, `${where}: they have one middle`);
					const [request] = edges(folder, `${look}-${shot}${theme}`, 0.7).line; // its sign has nothing further down
					assert.ok(
						Math.abs(request - line[0]) <= 6 * zoom,
						`${where}: the last request begins there: ${request}`,
					);
					assert.ok(
						line[0] >= chat[0] + 16 * zoom && line[1] <= chat[1] - 16 * zoom,
						`${where}: they end in the chat`,
					);
				}
				const { card, line, under } = edges(folder, `${look}-under${theme}`, 2.5);
				assert.ok(under >= 6 + 3 * ROW, `long ${look}-under: two rows of facts`);
				assert.ok(Math.abs(line[0] - card[0]) <= 2, `long ${look}-under: they begin where the card does`);
			},
		}),
	]),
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
	scene("font", {
		state: { "4.json": file("helpers", { at: now - 31 * 60 * 1000, title: "가입 화면 signup" }) },
		sheets: true,
		check: (_high, dir, theme) => {
			if (theme !== "") return;
			const all = readdirSync(join(dir, "sheets")).sort();
			// The sheets with the font of each picture of the scene: what the card has, and its evening.
			const given = (part) =>
				all.filter((name) => name.includes(part)).map((name) => readFileSync(join(dir, "sheets", name), "utf8"));
			const cards = given("-chats.css").filter((css) => css.includes("font-family"));
			for (const [what, sheets] of [
				["the card and the status line", cards],
				["the evening", given("-evening-")],
			]) {
				const fonts = sheets.map((css) => [
					...new Set(drawings(css).map((svg) => /font-family='([^']*)'/u.exec(svg)[1])),
				]);
				assert.ok(
					fonts.every((one) => one.length === 1),
					`all pictures of ${what} have one font`,
				);
				const [own, changed, odd, ...more] = new Set(fonts.flat());
				assert.deepEqual(more, []);
				assert.ok(!own.includes("Courier New"));
				assert.match(changed, /^&apos;Courier New&apos;, Menlo, .*monospace$/u, `${what}: the user's font`);
				assert.match(
					odd,
					/^&apos;ABCD\) &lt;x&gt; &amp; 50% #1&apos;, .*monospace$/u,
					`${what}: a name that is none`,
				);
			}
			for (const css of cards) assert.deepEqual(besideTheGrid(css), []);
		},
	}),
	scene("list", {
		state: {
			"8.json": file("work", {
				last: null,
				turn: now - 700_000,
				asked: { kind: "start-work", at: now - 700_000 },
				left: [600, 1300],
				blocked: 1,
				crew: ["fix the words", "check the form", null, ...Array(5).fill("read the docs")].map((task, k) => ({
					id: `h${k}`,
					name: "Popper",
					kind: k === 0 ? "worker" : null,
					task,
					tool: "Bash",
					state: k === 2 ? "back" : "running",
					at: now - 100_000 * k,
					// The end of the last one was never told.
					seen: k === 7 ? now - 31 * 60 * 1000 : now,
				})),
			}),
			"12.json": file("idle", { asks: "answer its question" }),
			"16.json": file("idle", { asks: false }),
		},
		check: (_high, _dir, theme, folder) => {
			const seen = (shot, mark) => inSidebar(folder, `${shot}${theme}`, mark);
			const chats = />div\.chat[^>]*$/u;
			assert.deepEqual(
				seen("list", chats),
				["div.chat.ask", "div.chat.work", "div.chat.rest.here"],
				"who waits for you stands first, and a chat of another program is not there",
			);
			assert.deepEqual(
				[/>div\.helper\.runs$/u, />div\.helper\.back$/u, />div\.more$/u].map((mark) => seen("list", mark).length),
				[6, 0, 1],
				"six helpers, the working ones first, and the rest as a number",
			);
			assert.equal(seen("list", />span\.usual$/u).length, 1);
			assert.equal(seen("list", />span\.held$/u).length, 1, "only the chat with a blocked row says so");
			assert.deepEqual(
				seen("jumped", chats),
				["div.chat.ask.here", "div.chat.work", "div.chat.rest"],
				"a click on a chat goes to it",
			);
			assert.deepEqual([seen("folded", chats).length, seen("folded", />button\.head$/u).length], [0, 1]);
			assert.equal(seen("open", chats).length, 3);
			assert.deepEqual(seen("other", />button\.head$/u), [], "no Codex chat, no list");
			const wide = (shot) => {
				const text = readFileSync(join(resolve(out), folder, `${shot}${theme}.layout.json`), "utf8");
				return JSON.parse(text).elements.find(({ path }) => />span\.count$/u.test(path)).rect[2];
			};
			const [own, set] = [wide("open"), wide("font")];
			assert.ok(Math.abs(own - set) > 1, `the count of a chat has the user's font: ${own}, ${set}`);
		},
	}),
	scene("words", {
		change: (to, dir) => {
			writeFileSync(join(to, "cases.json"), JSON.stringify(Object.keys(QUESTIONS)));
			told(to, dir);
			writeFileSync(join(to, "window.luau"), PROBE.replaceAll("{dir}", dir));
		},
		check: (_high, dir) => {
			const found = json(dir, "probe.json");
			assert.deepEqual(found.questions, Object.values(QUESTIONS));
			assert.ok(found.questions.every((one) => [...one].length <= 80));
			assert.deepEqual(found.marks, { old: 0, after: ["8"], gone: true });
			const names = readdirSync(join(dir, "marks"));
			assert.equal(names.length % 3, 0, `the same mark again is not written: ${names.length}`);
		},
	}),
	scene("held", {
		change: (to, dir) => {
			const of = (facts, blocked) => file("work", { done: 3, total: 22, next: KOREAN, ...facts, blocked });
			const cases = [...HELD.flatMap((facts) => [of(facts), of(facts, 18)]), ...ODD.map((odd) => of({}, odd))];
			writeFileSync(join(to, "cases.json"), JSON.stringify(cases));
			writeFileSync(join(to, "window.luau"), SHEETS.replaceAll("{dir}", dir).replace("{now}", String(now)));
		},
		check: (_high, dir) => {
			const sheet = (kind, k) => readFileSync(join(dir, `${kind}-${k}.css`), "utf8");
			HELD.forEach((facts, k) => {
				const [bare, told] = [sheet("chat", 2 * k + 1), sheet("chat", 2 * k + 2)];
				let least = 0; // from here on the row always says it
				for (let width = 300; width < 1800; width += 1) {
					const [before, after] = [placesAt(bare, width), placesAt(told, width)];
					const says = after.words === "var(--litcodex-told)";
					if (!says) least = width + 1;
					const { words, ...rest } = after;
					if (!says) assert.deepEqual(rest, before, `${JSON.stringify(facts)} at ${width}`);
					assert.equal(after.tool, before.tool);
					assert.equal(after.sun === "-9999px", before.sun === "-9999px", `the sun stays at ${width}`);
				}
				assert.ok(least < 1200, `said in a wide chat: ${least}`);
				const [plain] = drawings(bare).map(taskOf).filter(Boolean);
				const [same, full] = drawings(told).map(taskOf).filter(Boolean);
				assert.equal(same, plain);
				assert.match(full, /^task3\/22·18blocked/u);
				assert.equal(full.replace("·18blocked", ""), plain);
				const high = (css) => /::before \{ content: ""[^}]*? height: ([^;]*);/u.exec(css)[1];
				assert.equal(high(told), high(bare));
			});
			for (const [k, odd] of ODD.entries()) {
				const at = 2 * HELD.length + 1 + k;
				for (const kind of ["chat", "phone"])
					assert.equal(sheet(kind, at), sheet(kind, 1), `${JSON.stringify(odd)} is no count`);
			}
			HELD.forEach((facts, k) => {
				const [bare, told] = [sheet("phone", 2 * k + 1), sheet("phone", 2 * k + 2)];
				const room = facts.next === null && facts.waiting === undefined;
				assert.equal(
					drawings(told).some((svg) => svg.includes("blocked")),
					room,
					"on a phone only with room",
				);
				if (!room) assert.equal(told, bare);
			});
		},
	}),
	scene("asks", {
		state: {
			"4.json": file("idle", {
				asks: "answer its question",
				at: now - 5 * 60_000,
				foot: [{ kind: "ctx", percent: 84 }],
			}),
			"8.json": file("turn", {
				asks: "answer its question",
				waiting: "answer the question above",
				parked: "`lit approve` runs 2 steps · `lit deny` drops them",
			}),
			"12.json": file("idle", { asks: "answer its question" }),
			"16.json": file("idle", { asks: "blocked, needs your help" }),
			"20.json": file("work", { turn: now }),
			"24.json": file("work", { turn: now, blocked: 1, foot: [{ kind: "ctx", percent: 80 }] }),
		},
		change: told,
		check: (_high, dir, theme, folder) => {
			const { chats } = json(dir, "model.json");
			assert.deepEqual(
				chats.map(({ name, mood, line }) => [name, mood, line]),
				[
					["clean the build", "ask", "Shall I delete build/old and the cache?"],
					["ship the page", "ask", "lit approve runs 2 steps · lit deny drops them"],
					["가입 화면", "ask", `${[...KOREAN].slice(0, 79).join("")}…`],
					["fetch the data", "ask", "blocked, needs your help"],
					["run the tests", "ask", "it asks you something"],
					["write the docs", "work", chats[5].line],
				],
			);
			assert.match(chats[0].time, /^\d+m$/u, "it waits since its answer");
			assert.deepEqual(
				chats.map(({ full }) => full ?? null),
				[84, null, null, null, null, 80],
				"a context that is nearly full, in every tab",
			);
			for (const shot of ["asks", "asks-wide", "asks-narrow"]) {
				const seen = (mark) => inSidebar(folder, `${shot}${theme}`, mark).length;
				assert.deepEqual([seen(/>span\.full$/u), seen(/>span\.ago$/u)], [2, 5], shot);
				const text = readFileSync(join(resolve(out), folder, `${shot}${theme}.layout.json`), "utf8");
				const { elements } = JSON.parse(text);
				const [left, , wide] = elements.find(({ path }) => />div\.list$/u.test(path)).rect;
				for (const { path, rect } of elements.filter((one) => />span\.(full|ago|count)$/u.test(one.path)))
					assert.ok(rect[2] > 0 && rect[0] + rect[2] <= left + wide, `${shot}: ${path} stands in the list`);
			}
		},
	}),
	scene("needs", {
		seed: {
			"4.json": file("idle", { title: "ready", last: null }),
			"8.json": file("idle", { title: "ready", last: null }),
			"12.json": file("idle", { asks: "answer its question" }),
		},
		change: told,
		check: (_high, dir, theme, folder) => {
			const ended = json(dir, "ended.json").chats;
			assert.deepEqual(
				ended.map(({ name, mood, line }) => [name, mood, line]),
				[
					["third job", "ask", "Shall I go on?"],
					["second job", "failed", "its last turn failed"],
					["first job", "done", "finished"],
				],
			);
			assert.ok(ended.every(({ time }) => /^(<1|\d+)m$/u.test(time)));
			const same = json(dir, "reloaded.json").chats;
			assert.deepEqual(
				same.map(({ name, mood }) => [name, mood]),
				ended.map(({ name, mood }) => [name, mood]),
				"the marks are there after a reload",
			);
			const chats = (shot) => inSidebar(folder, `${shot}${theme}`, />div\.chat[^>]*$/u).map((one) => one.slice(9));
			assert.deepEqual(chats("reloaded"), ["ask", "failed", "done"]);
			assert.deepEqual(chats("next-1"), ["ask", "failed", "rest.here"], "from the last tab round to the first");
			assert.deepEqual(chats("next-2"), ["ask", "rest", "rest.here"]);
			assert.deepEqual(chats("next-3"), ["ask.here", "rest", "rest"]);
			assert.deepEqual(chats("next-none"), ["ask.here", "rest", "rest"], "no other chat needs the user");
			assert.deepEqual(chats("again"), ["ask", "failed", "rest"]);
			assert.deepEqual(chats("at-work"), ["ask", "work", "rest"], "a chat that works again has no mark");
			assert.deepEqual(chats("looked"), ["ask", "rest", "rest"], "nor has one the user looked at");
			assert.deepEqual(chats("closed"), ["rest", "rest"]);
			const names = readdirSync(join(dir, "marks")).sort();
			assert.ok(names.length <= 30, `marks are written when they change: ${names.length}`);
			assert.deepEqual(json(dir, "marks", names.at(-1)), {}, "a closed pane leaves no mark");
		},
	}),
	scene("broken", {
		seed: { "4.json": file("idle"), "broken.json": file("idle", { title: "broken" }) },
		change: (to) =>
			patch(
				to,
				"chats.luau",
				"text = SIGN[chat.mood] })\n",
				// In the middle of a row: a failure before the first part is drawn would hide that the view is spent.
				`text = SIGN[chat.mood] })
	if chat.line == "broken" then
		error("broken")
	end
`,
			),
		check: (_high, _dir, theme, folder) => {
			const heads = ["whole", "gone", "back", "away"].map(
				(shot) => inSidebar(folder, `${shot}${theme}`, />button\.head$/u).length,
			);
			assert.deepEqual(heads, [1, 0, 1, 0], "one more try after a minute, and only one");
		},
	}),
	scene("two-products", {
		state: { "4.json": file("work") },
		other: { "6.json": file("helpers") },
		check: (high) => assert.deepEqual(high("two-products"), [withCard(5, 4), withCard(8, 4)]),
	}),
];

/** The LIT picture over the card: rows of pixels, the words under them and the gap. */
const [START, BEGAN] = [14 * 8 + 15 + 21 + 8, 12 * 8 + 15 + 5 + 8];
let firstSheet = "";
done.push(
	scene("new", {
		seed: {
			"4.json": file("work", { lit: { name: "lit-loop", at: 0 } })
				.replaceAll(String(now), "NOW")
				.replace('"at":0', '"at":NOW'),
			"began.sh":
				'cd "$(dirname "$0")" && { [ -n "$1" ] || exec rm ../state/4.json; } && sed "s/NOW/$(( ($(date +%s) - $1) * 1000 ))/g" 4.json > ../state/4.json\n',
		},
		check: (high, dir) => {
			firstSheet = readFileSync(join(dir, "tern-command.new"), "utf8");
			assert.deepEqual(
				high("new"),
				[withCard(5, 1) + START],
				"a chat without a prompt has the picture, without any file",
			);
			assert.deepEqual(high("new-narrow"), [withCard(5, 2) + START]);
			assert.deepEqual(high("new-low"), [withCard(5, 1)], "a low window has no room for it");
			assert.deepEqual(high("began"), [withCard(5) + BEGAN], "a lit prompt shows it");
			assert.deepEqual(high("after"), [withCard(5)], "for a moment");
			assert.deepEqual(high("other").at(-1), BARE - 24, "the empty chat of another program is left alone");
		},
	}),
);

// The sheet for phones, as the host half writes it, and then a phone that has nothing but that.
let sheet = "";
done.push(
	scene("chats", {
		state: {
			"4.json": file("work", { foot: [FOOT[0]], turn: now, left: [600, 1300] }),
			"6.json": file("idle", { last: null }),
			"8.json": "{ broken",
		},
		check: (_high, dir) => {
			sheet = readFileSync(join(dir, "phone.css"), "utf8");
			const asked = readFileSync(join(dir, "tern-command.log"), "utf8").split("\n");
			assert.ok(asked.filter((line) => line === "plugin reload litcodex-phone").length > 1, "news goes out at once");
			assert.ok(sheet.includes("12%") || sheet.includes("12%25"), "the limits come from the chat's input");
			assert.ok(sheet.includes("2h10m") && sheet.includes("3d6h"), "and so does the time until each is reset");
			assert.ok(sheet.length < 80 * 1024, `the sheet stays small: ${sheet.length}`);
		},
	}),
);
done.push(
	scene("phone", {
		phone: sheet,
		check: (high) => {
			const bare = high("broken")[0];
			assert.deepEqual(
				high("phone"),
				[bare + onPhone(7, 4)],
				"the chat in front has its card, with two rows of stages, the time left in a row of its own and three status rows",
			);
			assert.deepEqual(high("typing"), [bare + onPhone(1, 1)], "over the keyboard one row of each is left");
			assert.deepEqual(high("second"), [bare + onPhone(5, 4)], "the next chat has its own");
		},
	}),
);
done.push(
	scene("phone-new", {
		phone: firstSheet,
		check: (high) =>
			assert.ok(
				high("new")[0] > BARE + onPhone(5, 1) + START - 12,
				"a phone shows the picture above the card of a new chat",
			),
	}),
);
process.exit(done.includes(false) ? 1 : 0);
