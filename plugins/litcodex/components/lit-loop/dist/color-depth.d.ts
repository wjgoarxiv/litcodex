/** `truecolor` (alias `24bit`) or `256` forces the card at that depth; anything else leaves the terminal's own announcement in charge. */
export declare const COLORS_ENV = "LITCODEX_HUD_COLORS";
/** `unknown`: the terminal announces neither, so each surface keeps what it drew before. */
export type Depth = "truecolor" | "256" | "unknown" | "none";
export interface ColorChoice {
    readonly depth: Depth;
    /** The ground is taken as light until the terminal says otherwise. */
    readonly assumeLight: boolean;
    /** One line for `litcodex doctor`: what is drawn here, why, and the one thing that changes it. */
    readonly reason: string;
}
export declare function colorChoice(env: NodeJS.ProcessEnv): ColorChoice;
