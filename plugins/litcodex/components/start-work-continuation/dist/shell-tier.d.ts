/**
 * How the start-work guard reads one shell command while a run is active.
 *
 * Codex already runs every command under its own sandbox and approval policy, so this guard does not try to
 * allow-list the shell. It refuses only what a long unattended run must not do on its own: anything outward or
 * irreversible (push, tag, publish, reset, a network tool, a delete outside the project), a write that leaves the
 * run's granted roots, a commit without a matching `Run charter:`, and any shape that hides which program runs
 * (an expansion, a glob that feeds anything but a reader, a nested shell, a prefix such as `time` or `NAME=value`).
 * Such a call is parked: denied, recorded with its exact text, and the model is told to continue with the next row.
 * Secrets and settings are refused and never stored. Everything else passes untouched.
 *
 * Reads pass by what they do, not by how they are spelled: a glob feeding a reader is expanded and every name it
 * matches is checked like a typed path, a `$` with nothing to expand after it is a plain character, and a flat `for`
 * loop over plain words passes when each step it unrolls to only reads. A `cd` is followed only through `&&`; after
 * any other joiner the later steps are checked from both folders. A `touch`, `mkdir`, `cp` or `mv` inside the
 * grants runs without asking and is logged in the run's autopilot state.
 *
 * A parked step has a tier. `B` is an allow-list and nothing else: `cd`, `touch`, `mkdir`, `cp`, `mv` and
 * `git add <named files>` whose every path resolves inside the project, outside `.git`, onto nothing that exists
 * yet for `cp`/`mv`. Plain `lit approve` replays B steps. Everything else parked is `X` and replays only on the
 * exact prompt `lit approve x`. A step with a `held` reason is listed but never replayed by any answer.
 */
export type Tier = "B" | "X";
export type Assessment = 
/** `local`: a `touch`, `mkdir`, `cp` or `mv` step inside the grants runs without asking; the guard logs it. */
{
    readonly kind: "pass";
    readonly local?: true;
} | {
    readonly kind: "refused";
    readonly reason: string;
} | {
    readonly kind: "park";
    readonly tier: Tier;
    /** Why the command cannot be checked, or null when it can. A held step is never replayed. */
    readonly held: string | null;
    /** May reach outside the machine or the project, or cannot be undone: keeps a finished run open. */
    readonly outward: boolean;
    readonly why: string;
};
export interface ShellContext {
    /** Folder the command runs in. */
    readonly cwd: string;
    /** Canonical project root: the run's worktree, or the folder holding its state. */
    readonly project: string;
    /** Canonical roots the run may write: its authority roots and granted roots. */
    readonly roots: readonly string[];
    readonly env: NodeJS.ProcessEnv;
    /** Host scratch folders a redirect or writer may write without parking (none when the project sits in one). */
    readonly scratch?: readonly string[];
    /** True when a commit in `cwd`'s repository on its current branch is covered by a consented charter. */
    readonly commitAllowed?: (repoRoot: string, branch: string) => boolean;
    /** When the run started (ms): a script or config changed at or after it was written by the run. Unset reads as "all of it". */
    readonly sinceMs?: number;
}
export interface Word {
    readonly value: string;
    readonly raw: string;
    /** Unquoted `$`, backtick, glob, brace, backslash or `~` the word parser does not resolve. */
    readonly flag: string | null;
    readonly tildeUser: boolean;
    /** The only flag is an unquoted glob in a word typed without quotes or escapes, so it can be expanded here. */
    readonly glob?: boolean;
}
export interface Segment {
    readonly words: readonly Word[];
    readonly writes: readonly Word[];
    readonly reads: readonly Word[];
    /** The separator that joined this step to the one before it, or "" for the first. */
    readonly before: string;
}
export type Parsed = {
    readonly segments: readonly Segment[];
    readonly held: string | null;
};
/** Assess one command for an active run. Never throws. */
export declare function assessCommand(command: string, context: ShellContext): Assessment;
/**
 * The tier a command gets when it is parked, whether or not the guard would refuse it now. Replay runs this again,
 * so a stored step that was edited, or whose folder moved, is checked against the files as they are.
 */
export declare function parkedTier(command: string, context: ShellContext): {
    readonly kind: "refused";
    readonly reason: string;
} | {
    readonly kind: "tier";
    readonly tier: Tier;
    readonly held: string | null;
    readonly outward: boolean;
};
/** True for a command that only reads: every step a plain reader or a git read, nothing held, no redirect. */
export declare function readsOnlyCommand(command: string): boolean;
/** Why a command that holds `git ls-remote <name>` parks as B; the guard's reply keys on it. */
export declare const REMOTE_READ_WHY = "it only asks the remote which refs it holds, so go on with the next step of the row (for example the push)";
export declare function commitAllowedHere(rest: readonly Word[], dir: string | null, context: ShellContext): {
    readonly ok: true;
} | {
    readonly ok: false;
    readonly reason: string;
};
/** The repository holding `dir`: its work-tree root and Git folder (a linked worktree's `.git` file is followed). */
export declare function repoOf(dir: string): {
    readonly root: string;
    readonly gitDir: string;
} | null;
/** The branch `HEAD` names, read from the file at call time; null for a detached or unreadable HEAD. */
export declare function headBranch(gitDir: string): string | null;
/** Split a command into `&&`/`||`/`;`/`|` segments of words, with redirect targets apart. */
export declare function parse(command: string): Parsed;
