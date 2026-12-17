export declare const AUTONOMY_MODES: readonly ["zero-touch", "ask"];
export type AutonomyMode = (typeof AUTONOMY_MODES)[number];
/** Where the setting is stored for one Codex home, beside the other LitCodex state. */
export declare function autonomyPath(codexHome: string): string;
/**
 * A stored setting applies to every run. Without one, zero-touch is the default only for a run the user started
 * (a typed start-work): a run the model initialized by itself does not get the wider authority unasked.
 */
export declare function readAutonomyMode(options: {
    readonly env?: NodeJS.ProcessEnv;
    readonly userStarted: boolean;
}): AutonomyMode;
/** Where the park-notice switch is stored: `{"park_notice": "on" | "off"}`; missing means on. */
export declare function parkNoticePath(codexHome: string): string;
/** False only when the user turned the in-thread park notice off (`litcodex config park-notice off`). */
export declare function parkNoticeOn(env?: NodeJS.ProcessEnv): boolean;
