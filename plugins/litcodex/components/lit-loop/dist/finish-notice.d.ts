export declare const LONG_TURN_MS: number;
export interface FinishNotice {
    readonly text: string;
    readonly osc9: string;
}
/** OSC 9 whose body starts with a letter and holds no control byte. */
export declare function formatOsc9(text: string): string;
/**
 * The finish notice, or null when `notify` is off, the turn is still short, and the work is not done.
 * `finish+sound` is the same text: no sound is played.
 */
export declare function buildFinishNotice(input: {
    readonly setting: "off" | "finish" | "finish+sound";
    readonly completed: boolean;
    readonly title: string;
    readonly durationMs: number;
}): FinishNotice | null;
