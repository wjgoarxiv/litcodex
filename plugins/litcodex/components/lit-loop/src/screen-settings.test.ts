import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { accentColor, readScreenSettings, SCREEN_SETTING_CHOICES, shouldHideCard } from "./screen-settings.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function envWithSettings(data: Record<string, unknown> | null, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
	const root = mkdtempSync(join(tmpdir(), "litcodex-screen-settings-"));
	roots.push(root);
	const codexHome = join(root, ".codex");
	mkdirSync(join(codexHome, "litcodex"), { recursive: true });
	if (data !== null) {
		writeFileSync(join(codexHome, "litcodex", "settings.json"), `${JSON.stringify(data)}\n`, "utf8");
	}
	return { HOME: root, CODEX_HOME: codexHome, ...extra };
}

describe("screen settings (H04, H06, X33, Y03, C05)", () => {
	it("returns defaults when settings.json is absent", () => {
		const settings = readScreenSettings(envWithSettings(null));
		expect(settings).toEqual({
			motion: "full",
			accent: "sunset",
			appearance: "auto",
			look: "on",
			band: "always",
			notify: "off",
			club: "on",
			spinner: "on",
		});
	});

	it("reads saved values and falls back on unknown values", () => {
		const settings = readScreenSettings(
			envWithSettings({
				motion: "off",
				accent: "lime",
				appearance: "light",
				look: "still",
				band: "auto",
				notify: "finish",
				club: "off",
				spinner: "off",
			}),
		);
		expect(settings).toEqual({
			motion: "off",
			accent: "lime",
			appearance: "light",
			look: "still",
			band: "auto",
			notify: "finish",
			club: "off",
			spinner: "off",
		});

		const bad = readScreenSettings(envWithSettings({ motion: "turbo", band: "sometimes", notify: "loud" }));
		expect(bad.motion).toBe("full");
		expect(bad.band).toBe("always");
		expect(bad.notify).toBe("off");
	});

	it("lets env vars override saved values", () => {
		const settings = readScreenSettings(
			envWithSettings(
				{ motion: "full", look: "on", band: "always", appearance: "dark" },
				{
					LITCODEX_HUD_MOTION: "off",
					LITCODEX_HUD_LOOK: "off",
					LITCODEX_HUD_BAND: "off",
					LITCODEX_HUD_APPEARANCE: "light",
					LITCODEX_HUD_ACCENT: "violet",
					LITCODEX_HUD_NOTIFY: "finish+sound",
					LITCODEX_HUD_CLUB: "off",
					LITCODEX_HUD_SPINNER: "off",
				},
			),
		);
		expect(settings).toEqual({
			motion: "off",
			accent: "violet",
			appearance: "light",
			look: "off",
			band: "off",
			notify: "finish+sound",
			club: "off",
			spinner: "off",
		});
	});

	it("hides card between tasks when band is auto, and always when band is off (Y03)", () => {
		expect(shouldHideCard("always", "ready")).toBe(false);
		expect(shouldHideCard("always", null)).toBe(false);
		expect(shouldHideCard("auto", "ready")).toBe(true);
		expect(shouldHideCard("auto", null)).toBe(true);
		expect(shouldHideCard("auto", "ignited")).toBe(false);
		expect(shouldHideCard("auto", "complete")).toBe(false);
		expect(shouldHideCard("off", "ignited")).toBe(true);
		expect(shouldHideCard("off", "ready")).toBe(true);
	});

	it("maps each accent choice to a 24-bit color", () => {
		for (const choice of SCREEN_SETTING_CHOICES.accent) {
			const color = accentColor(choice);
			expect(color).toBeGreaterThan(0);
			expect(color).toBeLessThanOrEqual(0xffffff);
		}
	});
});
