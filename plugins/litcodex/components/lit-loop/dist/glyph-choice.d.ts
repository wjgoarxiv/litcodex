export declare const GLYPHS_ENV = "LITCODEX_HUD_GLYPHS";
export type GlyphChoice = "auto" | "square";
/** The choice a word of the environment names: `square` or `auto`; null when it names none. */
export declare function glyphsWord(value: string | undefined): GlyphChoice | null;
/** Where an older install saved a choice; only uninstall still looks at it. */
export declare function glyphsPath(env: NodeJS.ProcessEnv): string | null;
/** Why a state file is not to be written: it or its folder is a link, or something else stands in its place. */
export declare function stateFileProblem(path: string): string | null;
/** Forgets the choice an older install saved; a link or anything that is no regular file stays. */
export declare function removeGlyphs(env: NodeJS.ProcessEnv): void;
/** `square` when the environment says so, else auto: a choice an older install saved reads as auto. */
export declare function chosenGlyphs(env: NodeJS.ProcessEnv): GlyphChoice;
