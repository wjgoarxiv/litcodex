import type { Journey } from "./rewind-journey.js";
export type Lang = "ko" | "en";
export type ColorDepth = "truecolor" | "256";
export type Glyphs = "unicode" | "ascii";
export interface RenderOptions {
    readonly lang?: Lang;
    /** The terminal's width: 100 columns or more draws the 100-column map, anything narrower the vertical route. */
    readonly width?: number;
    readonly color?: boolean;
    readonly depth?: ColorDepth;
    readonly glyphs?: Glyphs;
}
/**
 * The journey as text. No line is wider than `width`. `color` adds the LIT colours (`depth` `truecolor` or `256`) as
 * escapes around laid-out characters only; `glyphs: "ascii"` swaps every box and status glyph for ASCII of the same width.
 */
export declare function renderJourney(journey: Journey, options?: RenderOptions): string;
/**
 * The journey as markdown the Codex terminal draws: bold section lines (it prints `#` heading marks, `>` quotes and
 * HTML tags literally), a fenced route, tables and lists. Every record string is escaped, so it cannot open markup.
 */
export declare function renderJourneyMarkdown(journey: Journey, options?: {
    readonly lang?: Lang;
}): string;
