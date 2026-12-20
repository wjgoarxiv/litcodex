export declare const AUTO_HANDOFF_FLAG_ENV = "LITCODEX_AUTO_HANDOFF";
export declare const AUTO_HANDOFF_PERCENT_ENV = "LITCODEX_AUTO_HANDOFF_PERCENT";
export declare const AUTO_HANDOFF_DIR = ".litcodex/auto-handoff";
export declare const AUTO_HANDOFF_SETTINGS_FILE = "settings.json";
/** Chosen below Codex's own automatic compaction point, so the handoff is written before the host compacts. */
export declare const DEFAULT_AUTO_HANDOFF_PERCENT = 80;
export declare const HOST_COMPACT_KEY = "model_post_turn_compact_threshold_percent";
export declare const HOST_COMPACT_BEGIN = "# litcodex automatic handoff (managed by `lit-handoff auto`; `lit-handoff auto off` removes it)";
export interface StoredAutoHandoff {
    readonly enabled: boolean;
    readonly percent: number | null;
}
/** `user` is the default chosen at install; it holds in every project that has no setting of its own. */
export type AutoHandoffSource = "default" | "user" | "command" | "environment";
/** The sources nobody typed into this project: a project that only has them is left untouched. */
export declare const inheritedSource: (source: AutoHandoffSource) => boolean;
export interface AutoHandoffState {
    /** True only when the feature is on AND has a valid percent. */
    readonly active: boolean;
    /** The percent in force, or null when there is none. */
    readonly percent: number | null;
    /** Where the on/off decision came from. */
    readonly source: AutoHandoffSource;
    /** Plain-language problems the doctor and `status` show. */
    readonly warnings: readonly string[];
}
/** The user-level default: on at a percent, or off for every project. */
export interface UserAutoHandoff {
    readonly enabled: boolean;
    readonly percent: number | null;
}
/** A whole number from 1 to 99 written as plain digits, else null. */
export declare function parsePercent(raw: string | undefined): number | null;
export declare function settingsPath(repoRoot: string): string;
/** Read a small regular file; null when missing, a symlink, too large, or unreadable. */
export declare function readSmallFile(path: string): string | null;
/**
 * The stored choice; a missing file reads as the default (on), a malformed or hand-edited one as "off, no percent".
 * `present` is false only when there is no file, which is the one case the user default can fill in.
 */
export declare function readStoredAutoHandoff(repoRoot: string): {
    stored: StoredAutoHandoff;
    warning: string | null;
    present: boolean;
};
/**
 * Combine the environment, the project's stored choice and the user default. The environment wins when it is
 * set: `=1` turns the feature on and `=0` turns it off. A project file wins over the user default, an explicit
 * off included; without one the user default decides. The percent comes from the environment variable first, then
 * the project value, then the user default, then the product default. An invalid percent variable keeps the
 * feature off.
 */
export declare function resolveAutoHandoff(env: NodeJS.ProcessEnv, stored: StoredAutoHandoff, storedWarning?: string | null, layers?: {
    readonly projectFile?: boolean;
    readonly user?: UserAutoHandoff | null;
}): AutoHandoffState;
export declare function loadAutoHandoffState(repoRoot: string, env: NodeJS.ProcessEnv): AutoHandoffState;
/** Atomic write that refuses to go through a symlink (in any component below `root`) or replace anything but a regular file. */
export declare function writeSmallFile(path: string, text: string, root: string): boolean;
export declare function writeStoredAutoHandoff(repoRoot: string, stored: StoredAutoHandoff): boolean;
/** `<CODEX_HOME>/litcodex/auto-handoff.json`: the default percent for every project. */
export declare function userSettingsPath(env: NodeJS.ProcessEnv): string;
/**
 * The saved user default. A missing file is `{ user: null }` with no warning. A file that is a link, sits behind a
 * link, is too large, is not JSON or does not have the exact shape is ignored with one warning, so the product
 * default applies.
 */
export declare function readUserAutoHandoff(env: NodeJS.ProcessEnv): {
    user: UserAutoHandoff | null;
    warning: string | null;
};
/** Save the user default atomically. False, with nothing written, when a link or a folder is in the way. */
export declare function writeUserAutoHandoff(env: NodeJS.ProcessEnv, user: UserAutoHandoff): boolean;
/** Forget the user default; a link, a folder or a missing file stays as it is. Never throws. */
export declare function removeUserAutoHandoff(env: NodeJS.ProcessEnv): void;
export declare function projectConfigPath(repoRoot: string): string;
export type ProjectCompaction = {
    readonly kind: "managed";
    readonly percent: number;
} | {
    readonly kind: "user-set";
    readonly percent: number;
} | {
    readonly kind: "absent";
};
/** What the project's `.codex/config.toml` says about compacting after a turn. */
export declare function readProjectCompaction(repoRoot: string): ProjectCompaction;
/**
 * True when `$CODEX_HOME/config.toml` marks this project trusted. Codex ignores a project's own
 * `.codex/config.toml` until then, so an untrusted project never gets the compaction setting applied.
 */
export declare function projectTrusted(repoRoot: string, env: NodeJS.ProcessEnv): boolean;
/** True when Codex itself will compact once a turn ends with usage at or above `percent`. */
export declare function hostCompactsAt(repoRoot: string, percent: number, env: NodeJS.ProcessEnv): boolean;
export type ProjectConfigResult = "written" | "unchanged-user-key" | "failed" | "removed" | "nothing-to-remove";
/** Write (or update) the marked block. A key the user wrote by hand stays as it is. */
export declare function writeProjectCompaction(repoRoot: string, percent: number): ProjectConfigResult;
/** Remove only the marked block; delete the file (and an empty `.codex`) when nothing else is left. */
export declare function removeProjectCompaction(repoRoot: string): ProjectConfigResult;
/**
 * Remove the managed block when the feature is effectively off, however it got there: `lit-handoff auto
 * off`, `LITCODEX_AUTO_HANDOFF=0`, or a percent that is not valid. A deleted settings file puts the feature
 * back on its default percent, which the block no longer matches, so it goes too. Without this the block
 * outlives the switch and Codex keeps compacting at that percent with no handoff. Only the marked
 * block goes; a key the user wrote by hand is never touched. Never throws.
 */
export declare function clearManagedCompactionWhenOff(repoRoot: string, env: NodeJS.ProcessEnv): ProjectConfigResult;
export type AutoHandoffRoute = {
    readonly action: "on";
    readonly argument: string | null;
    readonly compact?: boolean;
} | {
    readonly action: "off";
} | {
    readonly action: "status";
} | {
    readonly action: "usage";
};
/** Only the complete prompt `lit-handoff auto ...` (case-insensitive, edge whitespace allowed) is a route. */
export declare function parseAutoHandoffRoute(prompt: string): AutoHandoffRoute | null;
/**
 * What happens to a start-work run or lit-loop goal at the handoff, with the host limit as its reason. The doctor
 * prints a short form of it, kept in the installer because the installer never imports hook code.
 */
export declare const RUN_RESUME_NOTE = "During a start-work run or lit-loop goal the handoff turn goes on with the work; when Codex compacts inside that turn the run reloads the handoff and continues by itself, but after a compaction between turns (/compact) it waits for your next prompt, because Codex hooks cannot send a prompt or ask Codex to compact.";
export declare function describeAutoHandoff(repoRoot: string, state: AutoHandoffState, env: NodeJS.ProcessEnv): string;
/** Apply a parsed route and return the one message the user sees. Never throws. */
export declare function applyAutoHandoffRoute(repoRoot: string, env: NodeJS.ProcessEnv, route: AutoHandoffRoute): string;
