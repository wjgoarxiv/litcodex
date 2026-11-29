// src/sunset-mark.ts — the small mono sunset mark (size B-S) for the activation banner.
//
// A copy of `MONO_ROWS["B-S"]` from packages/litcodex-ai/src/synthwave-data.ts: the plugin ships on its own
// (the marketplace channel copies only the plugin), so it cannot import the CLI package. lit-mark.test.ts proves
// the two are equal; change the rows only by regenerating them from that file.
export const SUNSET_SMALL = [
    " ·     ·    ·         ·",
    "    ██   ▀██▀ ██████",
    "  · ██░ ░░██░░░░██░",
    "    ██▄▄░░██░░░░██░   ·",
    "    ▀▀▀▀ ▀▀▀▀░░░▀▀░",
    "━━━━━━━━━━━━━━━━━━━━━━━━",
    "     ╱╱ ╱╱╱ │╲╲╲ ╲╲",
    "─┼─┼─┼─┼─┼──┼─┼─┼─┼─┼─┼─",
];
/** The horizon row: the letters and the sun sit above it, the grid below. */
export const SUNSET_HORIZON = 5;
