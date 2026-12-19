/** `dropped` (or `abandoned`, `superseded`, `cancelled`) when a plan's first 40 lines hold such a `Status:` line. */
export declare function droppedStatusOf(text: string): string | null;
/** A plan's `Summary-ko: …` line within its first 40 lines, or null. */
export declare function summaryKoOf(text: string): string | null;
export interface NorthMeasure {
    readonly name: string;
    readonly bar: string;
    /** The plan row that measures it (`row N`), or null when none is named. */
    readonly row: string | null;
    /** True when that row is ticked, false when it is open, null when no row is named or found. */
    readonly met: boolean | null;
}
export interface NorthStar {
    readonly heading: string;
    readonly measures: readonly NorthMeasure[];
    readonly notes: readonly {
        readonly row: string;
        readonly date: string | null;
        readonly text: string;
    }[];
}
/**
 * A plan's north-star section (a heading naming "north star" or "북극성") read from its first table: each measure,
 * its bar, the plan row that measures it (`row N`) and whether that row is ticked, plus the last
 * NOT MET / BLOCKED / PASS line under each open measuring row. Null without such a table.
 */
export declare function parseNorthStar(text: string): NorthStar | null;
export interface HandoffLane {
    readonly id: string;
    readonly work: string;
    /** The report path as the table wrote it, resolved against an earlier full path; null when none is named. */
    readonly report: string | null;
}
export interface HandoffStep {
    readonly n: number;
    readonly text: string;
    readonly done: boolean;
}
export interface HandoffJourney {
    readonly title: string | null;
    readonly lanes: readonly HandoffLane[];
    readonly steps: readonly HandoffStep[];
    /** The plan file name a `north-star: plans/<file>.md` line names (a `.litcodex/` prefix is accepted). */
    readonly northStarPointer: string | null;
}
/**
 * What the journey reads from a HANDOFF note: its title line (date stripped), the lanes table under
 * `## Current State` (a table with a Report column; a `.../` report path borrows the prefix of an earlier full path in
 * the same table), the top-level `## Next Steps` items, and a `north-star:` pointer.
 */
export declare function parseHandoffJourney(text: string): HandoffJourney;
