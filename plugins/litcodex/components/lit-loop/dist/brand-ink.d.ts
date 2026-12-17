/** Tokyo Night stops, as 0xRRGGBB: #7dcfff → #7aa2f7 → #bb9af7 → #f7768e. */
export declare const BRAND_STOPS: readonly number[];
/** WCAG 2 contrast between two colours. */
export declare function contrastRatio(a: number, b: number): number;
/** The entry of the 256-colour palette nearest to a colour; the 16 a theme owns are left out. */
export declare function nearest256(red: number, green: number, blue: number): number;
/**
 * The letter ink for a pill cell: the cell's own hue at lightness `start`, deepened until it reads at 4.5:1, both
 * as drawn and as a 256-colour terminal draws the pair.
 */
export declare function toneInk(fill: number, start?: number): number;
