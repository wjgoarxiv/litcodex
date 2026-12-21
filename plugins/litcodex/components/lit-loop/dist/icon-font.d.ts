export interface IconFontPins {
    readonly family: string;
    readonly release: string;
    readonly url: string;
    readonly archiveSha256: string;
    readonly archiveMaxBytes: number;
    readonly files: readonly {
        readonly entry: string;
        readonly name: string;
        readonly sha256: string;
        readonly font: boolean;
    }[];
}
export declare const ICON_FONT: IconFontPins;
export declare const ICON_FONT_FILE = "SymbolsNerdFontMono-Regular.ttf";
export declare const ICON_FONT_SOURCE_ENV = "LITCODEX_ICON_FONT_SOURCE";
export interface IconFontDeps {
    readonly env: NodeJS.ProcessEnv;
    readonly codexHome: string;
    readonly platform?: NodeJS.Platform;
    readonly pins?: IconFontPins;
    readonly fetchImpl?: typeof fetch;
    readonly limitMs?: number;
    readonly spawn?: (command: string, args: readonly string[]) => unknown;
    /** The product's own rule, asked for the font folder. */
    readonly hasIconFont?: (dir: string) => boolean;
}
export interface IconFontResult {
    readonly status: "added" | "present" | "unsupported" | "failed";
    readonly line: string;
    /** Why nothing was added, for the ROUND_ENDS line. */
    readonly why?: string;
}
/** The per-user font folder; null on Windows, where LitCodex adds no font. */
export declare function iconFontDir(deps: Pick<IconFontDeps, "env" | "platform">): string | null;
/** Adds the icon font unless one is here. Never throws: a failure is the line it returns. */
export declare function addIconFont(deps: IconFontDeps): Promise<IconFontResult>;
/** What an install would do about the font, for a dry run: reads the font folder, downloads and writes nothing. */
export declare function iconFontPlanLine(deps: IconFontDeps): string;
/** Removes the recorded files that still hold the recorded bytes; the line to show, null when there was none. */
export declare function removeIconFont(deps: IconFontDeps): string | null;
