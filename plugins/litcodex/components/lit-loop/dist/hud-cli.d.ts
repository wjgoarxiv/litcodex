export declare const HUD_HELP_TEXT = "litcodex hud [--session <id>] [--once]\n\nWatch the LIT card of your newest Codex session from a second terminal window or tab.\nIt reads LIT's own records and, for the context and limit figures, the end of that session's Codex log.\nIt never writes a file and never touches Codex. Ctrl-C quits.\n\nOptions:\n  --session <id>   Follow this session (an exact id or a unique prefix) instead of the newest.\n  --once           Print one plain frame and exit.\n  --help           Show this help.\n\nPills and gauges end round where the terminal draws round ends or an icon font is installed (litcodex install adds one).\nLITCODEX_HUD_GLYPHS=square turns the round ends off for a terminal that shows boxes in their place.\nThe card is drawn in 24-bit colour where COLORTERM announces it and in 256 colours where TERM announces those.\nLITCODEX_HUD_COLORS=256|truecolor|24bit asks for it at that depth (24bit means truecolor); litcodex doctor says what this shell gets, on its HUD_COLOUR line.\n";
export interface HudOutput {
    write(text: string): unknown;
    readonly isTTY?: boolean;
    readonly columns?: number | undefined;
    readonly rows?: number | undefined;
    on?(event: "error", listener: (error: unknown) => void): unknown;
}
export interface HudLoopOptions {
    readonly env: NodeJS.ProcessEnv;
    readonly wanted: string | null;
    readonly out: HudOutput;
    readonly color: boolean;
    readonly truecolor?: boolean;
    /** Every colour goes out in the 256-colour palette. */
    readonly to256?: boolean;
    readonly light?: boolean;
    /** Draw the sunset: a dark truecolor terminal. */
    readonly scene?: boolean;
    /** The version the pill shows; the loaded plugin's when left out. */
    readonly version?: string | null;
    readonly now: () => number;
}
export interface HudLoop {
    /** Reads the records and draws; true when something was written. */
    tick(): boolean;
    /** Redraws the composed frame a moment later, reading nothing; true when something was written. */
    frame(): boolean;
    /** Whether the next `frame` would draw anything new. */
    moving(): boolean;
}
/**
 * A frame writer: each `tick` reads and renders once, and writes only when the frame text changed or the
 * terminal was resized. On a terminal the frame stays one column short of the edge, where a full line
 * followed by erase-to-end would lose its last glyph or wrap.
 */
export declare function createHudLoop(options: HudLoopOptions): HudLoop;
/** The process events the command listens to; a test passes its own emitter. */
interface HudSignals {
    on(event: string, listener: (...args: unknown[]) => void): unknown;
    off(event: string, listener: (...args: unknown[]) => void): unknown;
}
/** The keyboard; left alone where it is no terminal. */
export interface HudInput {
    readonly isTTY?: boolean;
    setRawMode?(mode: boolean): unknown;
    resume(): unknown;
    pause(): unknown;
    on(event: string, listener: (data: unknown) => void): unknown;
    removeListener(event: string, listener: (data: unknown) => void): unknown;
}
export interface HudIo {
    readonly stdin?: HudInput;
    readonly stdout: HudOutput;
    readonly stderr: {
        write(text: string): unknown;
    };
    readonly env: NodeJS.ProcessEnv;
    readonly signals?: HudSignals;
    readonly now?: () => number;
    /** Stops this job for the shell. */
    readonly suspend?: () => void;
}
export declare function hudCommand(args: readonly string[], io: HudIo): Promise<number>;
export {};
