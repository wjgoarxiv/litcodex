import { type HudView } from "./hud.js";
import { type Cell } from "./hud-paint.js";
import { type AccentChoice, type BandChoice, type MotionChoice } from "./screen-settings.js";
export interface CardOptions {
    /** Cells the card takes, frame included. */
    readonly width: number;
    readonly rows: number;
    /** The terminal draws round caps itself. */
    readonly caps: boolean;
    readonly now: number;
    /** Drawn under Codex in Codex's own window: exactly `rows` high, and it never says to start Codex. */
    readonly docked?: boolean;
    readonly motion?: MotionChoice;
    readonly accent?: AccentChoice;
    readonly band?: BandChoice;
    /** Transient change toast shown on the card (`X29`). */
    readonly toast?: string | null;
    /** Light ground, only when appearance is light. */
    readonly light?: boolean;
    /** The running version, inside the LIT pill as `v<version>` while the whole title still fits beside it. */
    readonly version?: string | null;
}
export interface HudCard {
    /** Whether the card moves by itself: LIT is working. */
    readonly moving: boolean;
    /** Every row as cells, `seconds` into the motion; `burst` runs 0 to 1 while a completion is celebrated. */
    paint(seconds: number, burst?: number | null): Cell[][];
}
/** Past this many cells the card stops growing, so a wide window does not stretch it thin. */
export declare const CARD_MAX = 120;
/** A quarter ring of a rate window's share used: ◔ up to 25 %, ◑ to 50 %, ◕ to 75 %, ● past that. */
export declare function rateRing(percent: number): string;
/** The card and its scene, laid out once for this view and window. */
export declare function composeCard(view: HudView, options: CardOptions): HudCard;
