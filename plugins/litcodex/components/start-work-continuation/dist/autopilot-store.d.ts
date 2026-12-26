import type { Tier } from "./shell-tier.js";
/**
 * The autopilot's own small state beside the lifecycle state: parked commands, the inbox snapshot, the block budget
 * per plan state, the paused flag, a stored check timeout and the typed start-work consents that bind a
 * `Run charter:`. The lifecycle store stays the authority for a run's status; this file only remembers what the
 * guard parked and what the user was shown. Only the hooks write it, under its own lock, by atomic rename.
 */
export declare const MAX_B_STEPS = 32;
export declare const MAX_X_STEPS = 16;
export declare const MAX_HELD_STEPS = 32;
export declare const MAX_REFUSED = 64;
export declare const MAX_OFFERED = 64;
/** A parked step nobody asked for again in this long belongs to work that moved on: it expires on load. */
export declare const PARKED_STEP_TTL_MS: number;
export interface ParkedStep {
    readonly id: string;
    readonly command: string;
    readonly cwd: string;
    readonly tier: Tier;
    readonly held: string | null;
    readonly outward: boolean;
    /** The next open row when it was parked, or null when every row was ticked. */
    readonly row: string | null;
    readonly parked_at: string;
    /** When the model last ran the same command again and the guard counted one more ask. */
    readonly last_seen?: string;
    /** The Codex turn that parked it; a failed replay holds back only the later steps of the same turn. */
    readonly turn?: string;
    readonly asked: number;
    readonly last_result?: string;
    /** The files the step names as they were when it parked; an answer drops the step when one changed since. */
    readonly targets?: readonly ParkedTarget[];
    /** When it was parked again because one of `targets` had changed: only a list drawn after that shows this step. */
    readonly renewed_at?: string;
}
/** A file a parked step names: its size and change time then, or `absent` for a destination not there yet. */
export interface ParkedTarget {
    readonly path: string;
    readonly size?: number;
    readonly mtime_ms?: number;
    readonly absent?: true;
}
export interface SnapshotStep {
    readonly id: string;
    readonly command: string;
    readonly cwd: string;
    readonly tier: Tier;
    /** For a `git push` or `git tag`: a digest of the refs and remote settings it would use, when the list was drawn. */
    readonly refs?: string;
}
export interface Snapshot {
    readonly list_id: string;
    readonly steps: readonly SnapshotStep[];
    /** Every step parked when the list was drawn, so an answer can tell a step parked after it. */
    readonly parked_ids?: readonly string[];
    /** When the list was drawn; an answer to an older list than 30 minutes shows it again, unless it is unchanged. */
    readonly shown_at?: string;
}
export interface Budget {
    readonly state: string;
    readonly blocks: number;
    readonly inbox: boolean;
    readonly turn: string | null;
    readonly last: string;
    /** sha256 of the plan text at the last spend, so the LIT card line can tell an unchanged plan without the state digest. */
    readonly plan?: string;
}
export interface WorkAutopilot {
    readonly session: string;
    readonly steps: readonly ParkedStep[];
    readonly refused: readonly {
        readonly command: string;
        readonly cwd: string;
    }[];
    readonly snapshot: Snapshot | null;
    readonly budget: Budget | null;
    readonly paused: boolean;
    /** The last Done-when check that did not pass: it timed out (`timeout`) or exited non-zero (`fail`). */
    readonly check: {
        readonly state: string;
        readonly turn: string;
        readonly outcome: "timeout" | "fail";
    } | null;
    readonly overflow: number;
    /** How many parked steps expired unanswered after `PARKED_STEP_TTL_MS`. */
    readonly expired?: number;
    /** Rows whose parked step an approved replay ran; the Stop driver tells the model to clear their BLOCKED line. */
    readonly released?: readonly {
        readonly row: string;
        readonly command: string;
    }[];
    /** Local file steps (`touch`, `mkdir`, `cp`, `mv` inside the grants) the guard let run without asking, newest last. */
    readonly unasked?: readonly UnaskedStep[];
    /** The mode the run started in; absent means `ask`. Only `zero-touch` with a good `restore_point` skips the parking. */
    readonly autonomy?: "zero-touch" | "ask";
    /** Said once when zero-touch was asked for but the run fell back to `ask`. */
    readonly autonomy_note?: string;
    /** The snapshot taken at the start of a zero-touch run, or why none could be taken. */
    readonly restore_point?: RestorePoint;
    /** The clock was seen before the run's start, so it was set back: no file counts as older than the run any more. */
    readonly clock_back?: true;
    /** Calls the zero-touch denylist refused, newest last. They are listed in the end report, never parked. */
    readonly skipped_steps?: readonly SkippedStep[];
    /** Rows already offered lit-crucible's mid-run check by the second nudge, so each row is offered it once. */
    readonly crucible_offered?: readonly string[];
    /** Set when the run closed by itself with rows left. */
    readonly ended?: {
        readonly at: string;
        readonly done: number;
        readonly total: number;
    };
}
export type RestorePoint = {
    readonly ok: true;
    readonly ref: string;
    readonly commit: string;
    readonly files: number;
    readonly bytes: number;
    readonly taken_at: string;
    /** The folder that was recorded; `restore` writes back into it. */
    readonly project?: string;
    /** Folders of a project over the limits that the snapshot does not hold; absent in a run an older version began. */
    readonly left_out?: readonly string[];
    /** Folders of files over 5 MB, when only leaving those files out made the project fit. */
    readonly large_in?: readonly string[];
} | {
    readonly ok: false;
    readonly reason: string;
};
export interface SkippedStep {
    readonly command: string;
    readonly cwd: string;
    readonly rule: string;
    readonly tool: string;
    readonly row: string | null;
    readonly at: string;
    readonly hits: number;
    readonly last_seen?: string;
}
export declare const MAX_SKIPPED_STEPS = 64;
export interface UnaskedStep {
    readonly command: string;
    readonly cwd: string;
    readonly at: string;
}
export declare const MAX_UNASKED = 32;
/** Log a step that ran without asking; the oldest entries go once the log holds `MAX_UNASKED`. */
export declare function logUnasked(work: WorkAutopilot, step: UnaskedStep): WorkAutopilot;
export interface Consent {
    readonly plans: Readonly<Record<string, string>>;
    readonly at: string;
}
export interface AutopilotFile {
    readonly version: 1;
    readonly works: Readonly<Record<string, WorkAutopilot>>;
    readonly consents: Readonly<Record<string, Consent>>;
}
export declare function autopilotPathFor(root: string): string;
export declare function emptyWork(session: string): WorkAutopilot;
/** The file as stored, or an empty one when it is missing, too large, a link or unreadable. */
export declare function readAutopilot(root: string): AutopilotFile;
export declare function workOf(file: AutopilotFile, workId: string, session: string): WorkAutopilot;
/**
 * Read, change and write the file under its lock. `change` returns the next file, or null to write nothing. It must not
 * act outside the file: when this caller was so slow that another one took its lock over, nothing is written and
 * `change` runs again on the newest file.
 */
export declare function updateAutopilot<T>(root: string, change: (file: AutopilotFile) => {
    readonly next: AutopilotFile | null;
    readonly result: T;
}): T;
export declare function withWork(file: AutopilotFile, workId: string, work: WorkAutopilot): AutopilotFile;
/**
 * Park `step`, or count one more ask when the same command in the same folder is already parked. When a file it names
 * changed since, the parked step takes the file as it is now, and the next answer shows it before anything runs.
 */
export declare function parkStep(work: WorkAutopilot, step: Omit<ParkedStep, "id" | "asked" | "parked_at">, at: string): {
    readonly work: WorkAutopilot;
    readonly outcome: "parked" | "again" | "full";
    readonly asked: number;
};
