/** The same walk, step by step: each step's text with every folder it may run in; a `cd` lists where it may lead. */
export declare function stepFolders(command: string, cwd: string, home: string): Array<{
    readonly text: string;
    readonly folders: readonly string[];
    readonly moves: boolean;
}> | null;
export interface PathChecks {
    readonly secret: (path: string) => boolean;
    readonly writable: (path: string) => boolean;
    readonly protectedPath: (path: string) => boolean;
    readonly home: string;
    /** The project and the run's other folders. */
    readonly roots: readonly string[];
}
/** The rules (b) and (c) for one command: its secret path words, and, when it can write, the protected and outside ones. */
export declare function deniedByPaths(command: string, cwd: string, checks: PathChecks): string | null;
/**
 * `.git` anywhere, the `.litcodex` folder as a whole, and its `start-work` state, `snapshots.git` store and
 * `restored-over` copies. The other subfolders (plans, evidence, scratch and the folders each skill writes) stay
 * writable. `path` is folded and absolute.
 */
export declare function insideProtected(path: string): boolean;
export declare function covers(root: string, path: string): boolean;
