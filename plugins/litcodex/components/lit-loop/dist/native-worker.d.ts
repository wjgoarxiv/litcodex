export type Launch = (command: string, args: readonly string[], options: {
    readonly cwd: string;
    readonly detached: boolean;
    readonly log: string | null;
}) => {
    readonly status: number | null;
};
export declare function workerPrompt(condition: string): string;
export declare function nativeWorker(argv: readonly string[], deps: {
    readonly cwd: string;
    readonly launch: Launch;
}): {
    readonly code: number;
    readonly out: string;
    readonly err: string;
};
/** The real launcher: stdin closed; print waits for the session, bg detaches it with its output in the log. */
export declare const launchCodex: Launch;
