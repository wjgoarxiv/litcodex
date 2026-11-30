import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, it } from "node:test";
import { fileURLToPath } from "node:url";
import { captureHtml, judgeCapture, parseSgr, pngSize, stripAnsi } from "./qa-hud-shots.mjs";
import { withSeed } from "./qa-real-host.mjs";

const script = join(dirname(fileURLToPath(import.meta.url)), "qa-real-host.mjs");
const roots = [];

after(() => {
	for (const root of roots) rmSync(root, { recursive: true, force: true });
});

const TRUE = "\u001b[1;38;2;255;155;94m🔥 LIT · lit-loop\u001b[0m\u001b[2m  ● work\u001b[0m";
const P256 = "\u001b[1;38;5;208m🔥 LIT · lit-loop\u001b[0m  ● work";
const FIELDS = [/LIT · lit-loop/u];

it("a capture that draws nothing is a FAIL, not a quiet pass", () => {
	for (const ansi of ["", "   \n\n", "\u001b[0m\u001b[2m\n"]) {
		const verdict = judgeCapture({ ansi, mode: "truecolor", fields: FIELDS });
		assert.equal(verdict.verdict, "FAIL");
		assert.match(verdict.reason, /draws nothing/u);
	}
});

it("the expected text and the colour depth of the mode decide the verdict", () => {
	assert.equal(judgeCapture({ ansi: TRUE, mode: "truecolor", fields: FIELDS }).verdict, "PASS");
	assert.match(judgeCapture({ ansi: "LIT only", mode: "truecolor", fields: FIELDS }).reason, /expected text missing/u);
	assert.match(judgeCapture({ ansi: P256, mode: "truecolor", fields: FIELDS }).reason, /no 38;2/u);
	assert.equal(judgeCapture({ ansi: P256, mode: "256color", fields: FIELDS }).verdict, "PASS");
	assert.match(judgeCapture({ ansi: TRUE, mode: "256color", fields: FIELDS }).reason, /24-bit colour sequences/u);
	assert.match(judgeCapture({ ansi: "🔥 LIT · lit-loop", mode: "256color", fields: FIELDS }).reason, /no 38;5/u);
});

it("a silent fallback on a 256-colour terminal (plain text, or bold and dim only) is a FAIL, never a pass by design", () => {
	for (const ansi of ["🔥 LIT · lit-loop", "\u001b[1m🔥 LIT · lit-loop\u001b[0m\u001b[2m · working\u001b[0m"]) {
		const verdict = judgeCapture({ ansi, mode: "256color", fields: FIELDS });
		assert.equal(verdict.verdict, "FAIL");
		assert.match(verdict.reason, /silent fallback/u);
	}
});

it("a card surface in 256 colours needs a background fill: a tint on plain lines is a silent fallback", () => {
	const filled = "\u001b[38;5;16;48;5;215m🔥 LIT\u001b[0m · lit-loop";
	assert.match(stripAnsi(filled), /LIT · lit-loop/u);
	assert.equal(judgeCapture({ ansi: filled, mode: "256color", fields: FIELDS, fill: true }).verdict, "PASS");
	const tint = judgeCapture({ ansi: P256, mode: "256color", fields: FIELDS, fill: true });
	assert.equal(tint.verdict, "FAIL");
	assert.match(tint.reason, /no 48;5 background/u);
	assert.equal(judgeCapture({ ansi: P256, mode: "256color", fields: FIELDS }).verdict, "PASS");
});

it("a capture whose seed command failed is a FAIL that keeps the seed's own reason", () => {
	const kept = withSeed("the product command that seeds this capture (litcodex screen-status on) exited 1: boom", {
		verdict: "PASS",
		reason: "truecolor sequences present",
	});
	assert.equal(kept.verdict, "FAIL");
	assert.match(kept.reason, /litcodex screen-status on\) exited 1: boom/u);
	assert.match(kept.reason, /the capture itself judged PASS/u);
	assert.deepEqual(withSeed(null, { verdict: "PASS", reason: "ok" }), { verdict: "PASS", reason: "ok" });
});

it("the card and the panel are drawn with the product's own detection, not options this script picks", async () => {
	const { readFileSync } = await import("node:fs");
	const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "qa-real-host.mjs"), "utf8");
	const card = /const CARD_DRAWER = `([\s\S]*?)`;/u.exec(source)[1];
	const panel = /const PANEL_DRAWER = `([\s\S]*?)`;/u.exec(source)[1];
	assert.match(card, /screenLook\(process\.env\)/u);
	assert.ok(!/depth:\s*256/u.test(source), "no forced depth: the 256 mode goes through `screen-status 256`");
	assert.match(panel, /colorChoice\(env\)/u);
	assert.match(panel, /createRunScene\(env/u);
	assert.match(panel, /cardCaps\(env\)/u);
	assert.ok(!/color:\s*mode/u.test(source), "the panel's colour is not switched by the script");
});

it("the no-icon-font mode wants truecolor and no private-use glyph", () => {
	const round = `\u001b[38;2;255;155;94m\u{e0b6}LIT · lit-loop\u{e0b4}\u001b[0m`;
	assert.match(judgeCapture({ ansi: round, mode: "basic-glyphs", fields: FIELDS }).reason, /private-use/u);
	assert.equal(judgeCapture({ ansi: round, mode: "truecolor", fields: FIELDS }).verdict, "PASS");
	assert.equal(judgeCapture({ ansi: TRUE, mode: "basic-glyphs", fields: FIELDS }).verdict, "PASS");
});

it("below the size limit something must still be drawn with its fields, whatever the colour", () => {
	assert.equal(judgeCapture({ ansi: "LIT · lit-loop", mode: "below-limit", fields: FIELDS }).verdict, "PASS");
	assert.equal(judgeCapture({ ansi: "", mode: "below-limit", fields: FIELDS }).verdict, "FAIL");
});

it("SGR text becomes coloured runs and a PNG page of the right size; other escapes are dropped", () => {
	assert.equal(stripAnsi(`${TRUE}\u001b]8;;http://x\u0007`), "🔥 LIT · lit-loop  ● work");
	const lines = parseSgr(`${TRUE}\n\u001b[48;5;17mplain\u001b[0m`);
	assert.equal(lines.length, 2);
	assert.equal(lines[0][0].style.fg, "#ff9b5e");
	assert.equal(lines[0][0].style.bold, true);
	assert.equal(lines[1][0].style.bg, "#00005f");
	const { html, width, height } = captureHtml({ ansi: TRUE, title: "litcodex · statusline", columns: 120 });
	assert.match(html, /litcodex · statusline/u);
	assert.ok(width > 120 * 9 && height > 21);
	assert.equal(pngSize(join(tmpdir(), "no-such-file.png")), null);
});

it("--dry lists every HUD surface, its modes and which one needs the host program, with no model turn", () => {
	const cwd = mkdtempSync(join(tmpdir(), "qa-hud-test-"));
	roots.push(cwd);
	const result = spawnSync(process.execPath, [script, "--dry", "--surface", "statusline,footer"], {
		cwd,
		encoding: "utf8",
		env: { PATH: "", HOME: cwd },
	});
	assert.equal(result.status, 0, result.stderr);
	const hud = JSON.parse(result.stdout).hud;
	assert.deepEqual(
		hud.surfaces.map((surface) => [surface.surface, surface.needsHost, surface.modelTurns]),
		[
			["statusline", false, 0],
			["footer", true, 0],
		],
	);
	assert.equal(hud.captures, 8);
	assert.deepEqual(hud.surfaces[0].modes, ["truecolor", "256color", "basic-glyphs", "below-limit"]);
	assert.deepEqual(readdirSync(cwd), [], "--dry writes nothing");
	const all = JSON.parse(
		spawnSync(process.execPath, [script, "--dry"], { cwd, encoding: "utf8", env: { PATH: "" } }).stdout,
	).hud;
	assert.deepEqual(
		all.surfaces.map((surface) => surface.surface),
		["statusline", "hud", "card", "panel", "banner", "footer"],
	);
	const unknown = spawnSync(process.execPath, [script, "--hud", "--out", join(cwd, "x"), "--surface", "nope"], {
		cwd,
		encoding: "utf8",
		env: { PATH: "" },
	});
	assert.equal(unknown.status, 64);
});
