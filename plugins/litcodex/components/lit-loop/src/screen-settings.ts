// src/screen-settings.ts — screen and card preferences saved in `<CODEX_HOME>/litcodex/settings.json`.
//
// Reads motion, accent, appearance, look, band, notify, club and spinner with environment-variable overrides.
// Never writes, refuses symlinks, and falls back to defaults on any unreadable or unknown value.

import { closeSync, fstatSync, readSync } from "node:fs";
import { join } from "node:path";
import { codexHomeFrom, openRegularFile, plainDirs } from "./live-step.js";

export const SCREEN_SETTING_CHOICES = Object.freeze({
	motion: Object.freeze(["full", "subtle", "off"] as const),
	accent: Object.freeze(["sunset", "amber", "lime", "violet", "rose"] as const),
	appearance: Object.freeze(["auto", "dark", "light"] as const),
	look: Object.freeze(["on", "still", "off"] as const),
	band: Object.freeze(["always", "auto", "off"] as const),
	notify: Object.freeze(["off", "finish", "finish+sound"] as const),
	club: Object.freeze(["on", "off"] as const),
	spinner: Object.freeze(["on", "off"] as const),
});

export type MotionChoice = (typeof SCREEN_SETTING_CHOICES.motion)[number];
export type AccentChoice = (typeof SCREEN_SETTING_CHOICES.accent)[number];
export type AppearanceChoice = (typeof SCREEN_SETTING_CHOICES.appearance)[number];
export type LookChoice = (typeof SCREEN_SETTING_CHOICES.look)[number];
export type BandChoice = (typeof SCREEN_SETTING_CHOICES.band)[number];
export type NotifyChoice = (typeof SCREEN_SETTING_CHOICES.notify)[number];
export type ClubChoice = (typeof SCREEN_SETTING_CHOICES.club)[number];
export type SpinnerChoice = (typeof SCREEN_SETTING_CHOICES.spinner)[number];

export interface ScreenSettings {
	readonly motion: MotionChoice;
	readonly accent: AccentChoice;
	readonly appearance: AppearanceChoice;
	readonly look: LookChoice;
	readonly band: BandChoice;
	readonly notify: NotifyChoice;
	readonly club: ClubChoice;
	readonly spinner: SpinnerChoice;
}

export const DEFAULT_SCREEN_SETTINGS: ScreenSettings = Object.freeze({
	motion: "full",
	accent: "sunset",
	appearance: "auto",
	look: "on",
	band: "always",
	notify: "off",
	club: "on",
	spinner: "on",
});

const ACCENT_HEX: Readonly<Record<AccentChoice, number>> = Object.freeze({
	sunset: 0xff9b5e,
	amber: 0xffaf3c,
	lime: 0xa3e635,
	violet: 0xb48cff,
	rose: 0xff6fae,
});

/** 24-bit RGB colour for one named accent. */
export function accentColor(accent: AccentChoice): number {
	return ACCENT_HEX[accent] ?? ACCENT_HEX.sunset;
}

const MAX_BYTES = 16 * 1024;

function readSettingsJson(env: NodeJS.ProcessEnv): Record<string, unknown> {
	const home = codexHomeFrom(env);
	if (home === null || !plainDirs(home, "litcodex")) return {};
	let fd: number | null = null;
	try {
		fd = openRegularFile(join(home, "litcodex", "settings.json"));
		if (fd === null) return {};
		const stat = fstatSync(fd);
		if (!stat.isFile() || stat.size > MAX_BYTES) return {};
		const buf = Buffer.alloc(stat.size);
		const read = readSync(fd, buf, 0, stat.size, 0);
		const parsed: unknown = JSON.parse(buf.subarray(0, read).toString("utf8"));
		return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: {};
	} catch {
		return {};
	} finally {
		if (fd !== null) closeSync(fd);
	}
}

function pick<T extends string>(envVal: string | undefined, savedVal: unknown, choices: readonly T[], fallback: T): T {
	const fromEnv = envVal?.trim().toLowerCase();
	if (fromEnv !== undefined && (choices as readonly string[]).includes(fromEnv)) return fromEnv as T;
	if (typeof savedVal === "string" && (choices as readonly string[]).includes(savedVal)) return savedVal as T;
	return fallback;
}

/** The accent named in the env or the settings file, or undefined when neither names one. */
export function chosenAccent(env: NodeJS.ProcessEnv): AccentChoice | undefined {
	const fromEnv = env["LITCODEX_HUD_ACCENT"]?.trim().toLowerCase();
	if (fromEnv !== undefined && (SCREEN_SETTING_CHOICES.accent as readonly string[]).includes(fromEnv)) {
		return fromEnv as AccentChoice;
	}
	const saved = readSettingsJson(env)["accent"];
	if (typeof saved === "string" && (SCREEN_SETTING_CHOICES.accent as readonly string[]).includes(saved)) {
		return saved as AccentChoice;
	}
	return undefined;
}

/** Read all screen settings from `<CODEX_HOME>/litcodex/settings.json` with env overrides. Read-only. */
export function readScreenSettings(env: NodeJS.ProcessEnv): ScreenSettings {
	const saved = readSettingsJson(env);
	return {
		motion: pick(env["LITCODEX_HUD_MOTION"], saved["motion"], SCREEN_SETTING_CHOICES.motion, "full"),
		accent: pick(env["LITCODEX_HUD_ACCENT"], saved["accent"], SCREEN_SETTING_CHOICES.accent, "sunset"),
		appearance: pick(env["LITCODEX_HUD_APPEARANCE"], saved["appearance"], SCREEN_SETTING_CHOICES.appearance, "auto"),
		look: pick(env["LITCODEX_HUD_LOOK"], saved["look"], SCREEN_SETTING_CHOICES.look, "on"),
		band: pick(env["LITCODEX_HUD_BAND"], saved["band"], SCREEN_SETTING_CHOICES.band, "always"),
		notify: pick(env["LITCODEX_HUD_NOTIFY"], saved["notify"], SCREEN_SETTING_CHOICES.notify, "off"),
		club: pick(env["LITCODEX_HUD_CLUB"], saved["club"], SCREEN_SETTING_CHOICES.club, "on"),
		spinner: pick(env["LITCODEX_HUD_SPINNER"], saved["spinner"], SCREEN_SETTING_CHOICES.spinner, "on"),
	};
}

/** Whether the card should stay hidden for this `band` setting and card state (`Y03`). */
export function shouldHideCard(band: BandChoice, state: "ready" | "ignited" | "complete" | null): boolean {
	if (band === "off") return true;
	if (band === "auto") return state === null || state === "ready";
	return false;
}
