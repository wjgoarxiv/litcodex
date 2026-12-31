export declare const SCREEN_SETTING_CHOICES: Readonly<{
    motion: readonly ["full", "subtle", "off"];
    accent: readonly ["sunset", "amber", "lime", "violet", "rose"];
    appearance: readonly ["auto", "dark", "light"];
    look: readonly ["on", "still", "off"];
    band: readonly ["always", "auto", "off"];
    notify: readonly ["off", "finish", "finish+sound"];
    club: readonly ["on", "off"];
    spinner: readonly ["on", "off"];
}>;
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
export declare const DEFAULT_SCREEN_SETTINGS: ScreenSettings;
/** 24-bit RGB colour for one named accent. */
export declare function accentColor(accent: AccentChoice): number;
/** The accent named in the env or the settings file, or undefined when neither names one. */
export declare function chosenAccent(env: NodeJS.ProcessEnv): AccentChoice | undefined;
/** Read all screen settings from `<CODEX_HOME>/litcodex/settings.json` with env overrides. Read-only. */
export declare function readScreenSettings(env: NodeJS.ProcessEnv): ScreenSettings;
/** Whether the card should stay hidden for this `band` setting and card state (`Y03`). */
export declare function shouldHideCard(band: BandChoice, state: "ready" | "ignited" | "complete" | null): boolean;
