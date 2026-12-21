export declare const FONT_TRY_FILE = "icon-font-try.json";
export declare const FONT_TRY_MS: number;
export declare const FONT_CHILD_LIMIT_MS = 60000;
export interface FontChild {
    on(event: "error", listener: () => void): unknown;
    unref(): void;
}
export interface FontStartDeps {
    readonly env: NodeJS.ProcessEnv;
    readonly now?: number;
    readonly platform?: NodeJS.Platform;
    readonly hasIconFont?: (env: NodeJS.ProcessEnv, platform: NodeJS.Platform) => boolean;
    readonly spawn?: (command: string, args: readonly string[], options: Record<string, unknown>) => FontChild;
    /** The script the child runs; the built `icon-font-cli.js` beside this file by default. */
    readonly script?: string;
}
export type FontStart = "started" | "present" | "throttled" | "skipped" | "failed";
/** Forgets the time of the last look, for uninstall; a link or anything that is no regular file stays. */
export declare function forgetFontTry(env: NodeJS.ProcessEnv): void;
/** Starts the background font install when this machine has no icon font and none was asked for today. Never throws. */
export declare function startIconFontInstall(deps: FontStartDeps): FontStart;
