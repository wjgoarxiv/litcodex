// scripts/qa-hud-shots.mjs: the judge and the picture side of `qa-real-host.mjs --hud`. No product knowledge lives here.
//   judgeCapture   decides PASS, FAIL for one saved capture from its ANSI text.
//   renderPng      draws one capture as a PNG with headless Chrome; renderSheet puts every PNG on one labelled sheet.
// Chrome gets a throwaway profile and --use-mock-keychain --password-store=basic, so it never asks the keychain.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const ANSI_SEQUENCE = /\u001b\[[0-9;:?]*[A-Za-z]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/gu;
const PRIVATE_USE = /[-]|[\u{F0000}-\u{10FFFD}]/u;
/** The `38;2;` and `48;2;` forms, wherever they stand inside one SGR sequence. */
const TRUECOLOR = /\u001b\[(?:[0-9;:]*;)?[34]8[;:]2[;:]/u;
const PALETTE_256 = /\u001b\[(?:[0-9;:]*;)?[34]8[;:]5[;:]/u;
const BACKGROUND_256 = /\u001b\[(?:[0-9;:]*;)?48[;:]5[;:]/u;

export const stripAnsi = (text) => String(text).replace(ANSI_SEQUENCE, "");

/**
 * One capture against what its surface must show. `fields` are patterns the plain text must match.
 * Mode `truecolor` needs 24-bit sequences. Mode `256color` needs 256-colour sequences and no 24-bit ones: a surface that
 * falls back to plain text or bold and dim there, silently, FAILs, because the colour a 256-colour terminal can show is
 * then missing without a word. Mode `basic-glyphs` is the "no icon font" mode: the truecolor rule plus no private-use
 * glyph in the text. Mode `below-limit` only asks for something drawn with the fields. A surface with `fill` draws pills
 * or a frame, so its 256-colour capture also needs a 48;5 background: a tint on plain lines is a silent fallback too.
 */
export function judgeCapture({ ansi, mode, fields, fill = false }) {
	const text = stripAnsi(ansi);
	if (text.trim() === "") return { verdict: "FAIL", reason: "draws nothing: the capture is empty" };
	const missing = fields.filter((field) => !field.test(text)).map((field) => String(field));
	if (missing.length > 0) return { verdict: "FAIL", reason: `expected text missing: ${missing.join(", ")}` };
	const hasTruecolor = TRUECOLOR.test(ansi);
	const has256 = PALETTE_256.test(ansi);
	if (mode === "below-limit") return { verdict: "PASS", reason: "drawn below the size limit, expected text present" };
	if (mode === "256color") {
		if (hasTruecolor)
			return { verdict: "FAIL", reason: "a 256-colour terminal got 24-bit colour sequences (38;2 / 48;2)" };
		if (!has256) {
			return {
				verdict: "FAIL",
				reason:
					"a 256-colour terminal got no 38;5 / 48;5 sequences (a silent fallback to plain or bold and dim text)",
			};
		}
		if (fill && !BACKGROUND_256.test(ansi)) {
			return {
				verdict: "FAIL",
				reason: "256-colour text only, no 48;5 background: the pills and the frame of the card are missing",
			};
		}
		return { verdict: "PASS", reason: "256-colour sequences, no 24-bit ones" };
	}
	if (!hasTruecolor) {
		return { verdict: "FAIL", reason: "a truecolor terminal got no 38;2 / 48;2 sequences" };
	}
	if (mode === "basic-glyphs" && PRIVATE_USE.test(text)) {
		return {
			verdict: "FAIL",
			reason: "icon-font (private-use) glyphs drawn although the basic glyph switch was set",
		};
	}
	return {
		verdict: "PASS",
		reason:
			mode === "basic-glyphs"
				? "truecolor and no private-use glyphs"
				: "truecolor sequences present, expected text present",
	};
}

// ---------------------------------------------------------------------------------------------------------------------
// ANSI -> HTML -> PNG
// ---------------------------------------------------------------------------------------------------------------------

const BASE16 = [
	"#2b2039",
	"#ff5c8a",
	"#4fe0a5",
	"#ffcc66",
	"#7aa2ff",
	"#d18cff",
	"#5fe1ff",
	"#d9cfe6",
	"#6f5d86",
	"#ff86a8",
	"#82f3c6",
	"#ffe08a",
	"#a3c0ff",
	"#e3b0ff",
	"#93efff",
	"#ffffff",
];
const CUBE = [0, 95, 135, 175, 215, 255];
const hex = (r, g, b) =>
	`#${[r, g, b].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("")}`;
function palette(n) {
	if (n < 16) return BASE16[n];
	if (n < 232) {
		const i = n - 16;
		return hex(CUBE[Math.floor(i / 36)], CUBE[Math.floor(i / 6) % 6], CUBE[i % 6]);
	}
	const v = 8 + (n - 232) * 10;
	return hex(v, v, v);
}

/** Terminal cells a character takes: emoji and East Asian wide characters two, combining marks none. */
export function cellWidth(codePoint) {
	if (
		(codePoint >= 0x300 && codePoint <= 0x36f) ||
		codePoint === 0x200d ||
		(codePoint >= 0xfe00 && codePoint <= 0xfe0f)
	)
		return 0;
	if (
		(codePoint >= 0x1100 && codePoint <= 0x115f) ||
		(codePoint >= 0x2e80 && codePoint <= 0xa4cf) ||
		(codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
		(codePoint >= 0xf900 && codePoint <= 0xfaff) ||
		(codePoint >= 0xff00 && codePoint <= 0xff60) ||
		(codePoint >= 0x1f300 && codePoint <= 0x1f64f) ||
		(codePoint >= 0x1f680 && codePoint <= 0x1f6ff) ||
		(codePoint >= 0x1f900 && codePoint <= 0x1f9ff)
	) {
		return 2;
	}
	return 1;
}

const escapeHtml = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** Lines of runs `{ text, style }` from SGR-coloured text; only SGR is understood, other sequences are dropped. */
export function parseSgr(ansi) {
	const lines = [[]];
	let style = {};
	const apply = (params) => {
		const p = params === "" ? [0] : params.split(/[;:]/u).map((v) => (v === "" ? 0 : Number(v)));
		for (let i = 0; i < p.length; i += 1) {
			const c = p[i];
			if (c === 0) style = {};
			else if (c === 1) style = { ...style, bold: true };
			else if (c === 2) style = { ...style, dim: true };
			else if (c === 3) style = { ...style, italic: true };
			else if (c === 4) style = { ...style, underline: true };
			else if (c === 7) style = { ...style, inverse: true };
			else if (c === 22) style = { ...style, bold: false, dim: false };
			else if (c === 27) style = { ...style, inverse: false };
			else if (c >= 30 && c <= 37) style = { ...style, fg: BASE16[c - 30] };
			else if (c >= 90 && c <= 97) style = { ...style, fg: BASE16[c - 90 + 8] };
			else if (c >= 40 && c <= 47) style = { ...style, bg: BASE16[c - 40] };
			else if (c >= 100 && c <= 107) style = { ...style, bg: BASE16[c - 100 + 8] };
			else if (c === 39) style = { ...style, fg: undefined };
			else if (c === 49) style = { ...style, bg: undefined };
			else if (c === 38 || c === 48) {
				let value;
				if (p[i + 1] === 5) {
					value = palette(p[i + 2] ?? 0);
					i += 2;
				} else if (p[i + 1] === 2) {
					value = hex(p[i + 2] ?? 0, p[i + 3] ?? 0, p[i + 4] ?? 0);
					i += 4;
				}
				style = c === 38 ? { ...style, fg: value } : { ...style, bg: value };
			}
		}
	};
	const text = String(ansi).replaceAll("\r\n", "\n");
	for (let i = 0; i < text.length; ) {
		if (text[i] === "\u001b") {
			const sequence = /^\u001b\[([0-9;:?]*)([A-Za-z])/u.exec(text.slice(i));
			if (sequence !== null) {
				if (sequence[2] === "m") apply(sequence[1]);
				i += sequence[0].length;
				continue;
			}
			const osc = /^\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/u.exec(text.slice(i));
			i += osc === null ? 2 : osc[0].length;
			continue;
		}
		if (text[i] === "\n") {
			lines.push([]);
			i += 1;
			continue;
		}
		const code = text.codePointAt(i);
		const char = String.fromCodePoint(code);
		i += char.length;
		if (code < 0x20) continue;
		const line = lines.at(-1);
		const last = line.at(-1);
		if (
			last !== undefined &&
			JSON.stringify(last.style) === JSON.stringify(style) &&
			cellWidth(code) === 1 &&
			!last.wide
		) {
			last.text += char;
		} else line.push({ text: char, style, wide: cellWidth(code) === 2 });
	}
	while (lines.length > 1 && lines.at(-1).length === 0) lines.pop();
	return lines;
}

function runHtml(run, dark) {
	const style = run.style;
	let fg = style.fg ?? dark.fg;
	let bg = style.bg;
	if (style.inverse) [fg, bg] = [bg ?? dark.bg, fg];
	const css = [`color:${fg}`];
	if (bg !== undefined) css.push(`background:${bg}`);
	if (style.bold) css.push("font-weight:700");
	if (style.dim) css.push("opacity:.6");
	if (style.italic) css.push("font-style:italic");
	if (style.underline) css.push("text-decoration:underline");
	if (run.wide) css.push("display:inline-block", "width:2ch", "text-align:center");
	return `<span style="${css.join(";")}">${escapeHtml(run.text)}</span>`;
}

const THEME = { bg: "#1a1124", fg: "#e9e0f5", bar: "#231732", edge: "#3b2953", title: "#a593bd" };
const FONT_PX = 15;
const LINE_PX = 21;
const CELL_PX = 9.03;
const PAD = 16;
const BAR_PX = 32;

export function findChrome(env = process.env) {
	const candidates = [
		env["SHOT_CHROME"],
		"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
		"/Applications/Chromium.app/Contents/MacOS/Chromium",
	].filter(Boolean);
	return candidates.find((path) => existsSync(path)) ?? null;
}

function fontFaces(env = process.env) {
	const dir = env["SHOT_FONT_DIR"] || join(homedir(), "Library/Fonts");
	const file = join(dir, "JetBrainsMonoNerdFontMono-Regular.ttf");
	return existsSync(file) ? `@font-face{font-family:TermMono;src:url("${pathToFileURL(file).href}")}` : "";
}

/** The page of one capture: a window with a title bar around the terminal text. Returns the page and its pixel size. */
export function captureHtml({ ansi, title, columns }) {
	const lines = parseSgr(ansi);
	const cols = Math.max(
		columns ?? 0,
		...lines.map((line) => line.reduce((sum, run) => sum + [...run.text].length * (run.wide ? 2 : 1), 0)),
	);
	const width = Math.ceil(cols * CELL_PX + 2 * PAD) + 2;
	const height = BAR_PX + lines.length * LINE_PX + 2 * PAD + 2;
	const body = lines
		.map((line) => `<div class="l">${line.map((run) => runHtml(run, THEME)).join("") || " "}</div>`)
		.join("");
	const html = `<!doctype html><html><head><meta charset="utf-8"><style>
${fontFaces()}
html,body{margin:0;background:${THEME.bg}}
.win{width:${width - 2}px;height:${height - 2}px;border:1px solid ${THEME.edge};background:${THEME.bg};overflow:hidden}
.bar{height:${BAR_PX}px;background:${THEME.bar};border-bottom:1px solid ${THEME.edge};color:${THEME.title};font:600 12px/${BAR_PX}px TermMono,Menlo,monospace;text-align:center}
.term{padding:${PAD}px;font:${FONT_PX}px/${LINE_PX}px TermMono,Menlo,"Apple Color Emoji",monospace;color:${THEME.fg};font-variant-ligatures:none}
.l{white-space:pre;height:${LINE_PX}px}
</style></head><body><div class="win"><div class="bar">${escapeHtml(title)}</div><div class="term">${body}</div></div></body></html>`;
	return { html, width, height };
}

/** Headless Chrome on a local page; `{ ok, reason }`. The profile is throwaway and never touches a keychain. */
function chromeShot({ chrome, htmlPath, png, width, height, scale = 2 }) {
	const profile = mkdtempSync(join(tmpdir(), "litcodex-qa-chrome-"));
	try {
		const result = spawnSync(
			chrome,
			[
				"--headless=new",
				"--disable-gpu",
				"--hide-scrollbars",
				"--use-mock-keychain",
				"--password-store=basic",
				`--user-data-dir=${profile}`,
				`--force-device-scale-factor=${scale}`,
				`--window-size=${width},${height}`,
				"--virtual-time-budget=3000",
				`--screenshot=${png}`,
				pathToFileURL(htmlPath).href,
			],
			{ encoding: "utf8", timeout: 60_000, stdio: ["ignore", "ignore", "pipe"] },
		);
		return existsSync(png)
			? { ok: true }
			: {
					ok: false,
					reason: `Chrome wrote no PNG (exit ${result.status}): ${String(result.stderr).trim().slice(-160)}`,
				};
	} finally {
		rmSync(profile, { recursive: true, force: true });
	}
}

/** One capture as a PNG at `png`; `{ ok, reason }`. */
export function renderPng({ ansi, title, columns, png, chrome, work }) {
	if (chrome === null) return { ok: false, reason: "no Chrome found (set SHOT_CHROME)" };
	const { html, width, height } = captureHtml({ ansi, title, columns });
	mkdirSync(dirname(png), { recursive: true });
	const htmlPath = join(work, `${Math.random().toString(36).slice(2)}.html`);
	writeFileSync(htmlPath, html);
	return chromeShot({ chrome, htmlPath, png, width, height });
}

/** Width and height of a PNG file from its header; null when it is none. */
export function pngSize(path) {
	try {
		const head = readFileSync(path).subarray(0, 24);
		if (head.toString("latin1", 1, 4) !== "PNG") return null;
		return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
	} catch {
		return null;
	}
}

/** Every capture on one labelled sheet, two columns. `items`: `{ label, verdict, png }`. */
export function renderSheet({ items, png, chrome, work }) {
	if (chrome === null) return { ok: false, reason: "no Chrome found (set SHOT_CHROME)" };
	const shown = items.filter((item) => item.png !== null && pngSize(item.png) !== null);
	if (shown.length === 0) return { ok: false, reason: "no PNG to put on the sheet" };
	const column = 640;
	const gap = 16;
	const label = 26;
	const cell = (item) => {
		const size = pngSize(item.png);
		return { item, height: Math.round((column * size.height) / size.width) + label };
	};
	const cells = shown.map(cell);
	const rows = [];
	for (let at = 0; at < cells.length; at += 2) rows.push(cells.slice(at, at + 2));
	const total = rows.reduce((sum, row) => sum + Math.max(...row.map((entry) => entry.height)) + gap, gap);
	const width = 2 * column + 3 * gap;
	const figures = cells
		.map(
			({ item }) =>
				`<figure><figcaption style="color:${item.verdict === "PASS" ? "#82f3c6" : item.verdict === "FAIL" ? "#ff86a8" : "#ffe08a"}">${escapeHtml(item.label)}  ${escapeHtml(item.verdict)}</figcaption><img src="${pathToFileURL(item.png).href}" width="${column}"></figure>`,
		)
		.join("");
	const html = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;background:#120a1c}
body{width:${width}px;padding:${gap}px;box-sizing:border-box;display:grid;grid-template-columns:${column}px ${column}px;gap:${gap}px;align-items:start}
figure{margin:0}figcaption{font:600 13px/${label}px Menlo,monospace;height:${label}px}
img{display:block}
</style></head><body>${figures}</body></html>`;
	const htmlPath = join(work, "sheet.html");
	writeFileSync(htmlPath, html);
	mkdirSync(dirname(png), { recursive: true });
	return chromeShot({ chrome, htmlPath, png, width, height: total, scale: 1 });
}
