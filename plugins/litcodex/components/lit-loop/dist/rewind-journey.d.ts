import { type GitRunner, type RewindResult } from "./rewind.js";
import { type HandoffStep, type NorthStar } from "./rewind-journey-read.js";
export type StationMark = "done" | "impossible" | "now" | "next";
export interface JourneyStation {
    readonly mark: StationMark;
    readonly kind: "plan" | "run" | "lanes";
    readonly plan: string | null;
    readonly title: string | null;
    readonly summaryKo: string | null;
    readonly atMs: number | null;
    readonly done: number | null;
    readonly total: number | null;
    /** For a `impossible` station: the reason its open rows carry. */
    readonly impossible?: string;
    readonly lanes?: number;
    readonly reports?: number;
    /** For the next plan: when its start-work run was cancelled. */
    readonly cancelledAtMs?: number;
}
export interface JourneyMeasure {
    readonly name: string;
    readonly bar: string;
    readonly row: string | null;
    readonly met: boolean | null;
}
export interface JourneyStar {
    readonly plan: string;
    readonly title: string;
    readonly heading: string;
    readonly measures: readonly JourneyMeasure[];
    readonly met: number;
    readonly total: number;
    readonly known: boolean;
    readonly notes: readonly {
        readonly row: string;
        readonly date: string | null;
        readonly text: string;
    }[];
}
export type JourneyNext = {
    readonly source: "ladder";
    readonly kind: string;
    readonly say: string | null;
    readonly skill: string | null;
    readonly stage: string | null;
    readonly title: string | null;
} | {
    readonly source: "wait";
    readonly lanes: number;
} | {
    readonly source: "elsewhere";
    readonly title: string | null;
} | {
    readonly source: "handoff";
    readonly step: number;
    readonly text: string;
    readonly skipped: {
        readonly step: number;
        readonly reports: number;
    } | null;
} | {
    readonly source: "none";
    readonly skipped: {
        readonly step: number;
        readonly reports: number;
    } | null;
};
export interface Journey {
    readonly version: 1;
    readonly folder: string;
    readonly generatedAt: string;
    readonly since: string;
    readonly summary: {
        readonly title: string | null;
        readonly finished: number;
        readonly nearly: number;
        readonly waiting: number;
    };
    readonly stations: readonly JourneyStation[];
    readonly stationsOmitted: number;
    readonly running: {
        readonly self: {
            readonly title: string;
            readonly skill: string | null;
            readonly stage: string | null;
        } | null;
        readonly sessions: readonly string[];
        readonly runs: readonly {
            readonly plan: string;
            readonly title: string;
            readonly summaryKo: string | null;
            readonly done: number | null;
            readonly total: number | null;
        }[];
        readonly lanes: {
            readonly total: number;
            readonly reports: number;
            readonly unknown: number;
            readonly names: readonly string[];
        } | null;
        readonly cancelled: readonly {
            readonly plan: string;
            readonly title: string;
            readonly atMs: number;
        }[];
    };
    readonly waiting: {
        readonly sessions: readonly {
            readonly title: string;
            readonly question: string | null;
        }[];
        readonly parked: readonly {
            readonly plan: string;
            readonly title: string;
            readonly count: number;
        }[];
        readonly pushes: readonly {
            readonly name: string;
            readonly ahead: number;
        }[];
        readonly asks: readonly string[];
        readonly restarts: readonly {
            readonly plan: string;
            readonly title: string;
            readonly atMs: number;
        }[];
    };
    readonly northStar: JourneyStar | null;
    readonly roadmap: {
        readonly done: number | null;
        readonly total: number | null;
    };
    readonly stalePlans: readonly {
        readonly name: string;
        readonly done: number | null;
        readonly total: number | null;
        readonly days: number;
    }[];
    readonly next: JourneyNext;
    readonly dropped: readonly {
        readonly plan: string;
        readonly title: string;
        readonly status: string;
    }[];
    /** Sources the collector could not read, by name. */
    readonly unread: readonly string[];
}
export interface JourneyPlanIn {
    readonly name: string;
    readonly title: string;
    readonly summaryKo: string | null;
    readonly done: number;
    readonly total: number;
    readonly changedMs: number | null;
    readonly complete: boolean;
    readonly impossibleOnly: boolean;
    readonly impossible: string | null;
}
export interface JourneyInput {
    readonly folder: string;
    readonly now: number;
    readonly sinceMs: number;
    readonly since: string;
    /** Plans of this folder that changed inside the window and are not dropped: open ones and finished ones. */
    readonly plans: readonly JourneyPlanIn[];
    /** Every plan of this folder, so a run or a cancel names a plan that changed before the window. */
    readonly all?: readonly JourneyPlanIn[];
    readonly dropped: readonly {
        readonly plan: string;
        readonly title: string;
        readonly status: string;
    }[];
    /** The start-work run under way (active, or paused), with its parked steps. */
    readonly runs: readonly {
        readonly plan: string;
        readonly done: number | null;
        readonly total: number | null;
        readonly parked: number;
    }[];
    /** Cancelled runs that were the last to end and whose plan has not run again. */
    readonly cancelled: readonly {
        readonly plan: string;
        readonly atMs: number;
    }[];
    readonly self: {
        readonly title: string;
        readonly skill: string | null;
        readonly stage: string | null;
    } | null;
    readonly active: readonly string[];
    /** The herdr agents the wait step counts that no session names, as `agent · title`. */
    readonly agents: readonly string[];
    readonly waitingSessions: readonly {
        readonly title: string;
        readonly question: string | null;
    }[];
    readonly handoff: {
        readonly title: string | null;
        readonly steps: readonly HandoffStep[];
        readonly lanes: readonly {
            readonly id: string;
            readonly work: string;
            readonly report: boolean | null;
        }[];
    } | null;
    readonly handoffChangedMs: number | null;
    readonly northStar: (NorthStar & {
        readonly plan: string;
        readonly title: string;
    }) | null;
    readonly pushes: readonly {
        readonly name: string;
        readonly ahead: number;
    }[];
    readonly next: RewindResult["next"];
    readonly unread: readonly string[];
}
/** The journey from records already read. */
export declare function buildJourney(input: JourneyInput): Journey;
export interface JourneyOptions {
    readonly env: NodeJS.ProcessEnv;
    readonly cwd: string;
    readonly now?: number;
    readonly sinceMs?: number;
    readonly git?: GitRunner;
}
/** The journey of the folder `options.cwd`, from what `collectRewind` already found and what this folder holds. */
export declare function collectJourney(result: RewindResult, options: JourneyOptions): Journey;
