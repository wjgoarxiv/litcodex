/** True for the whole prompt being a go word; `go ahead and fix it` is an ordinary request. */
export declare function isGoPrompt(prompt: string): boolean;
export type GoDecision = {
    readonly kind: "run";
    readonly prompt: string;
    readonly note: string;
} | {
    readonly kind: "hint";
    readonly text: string;
};
/**
 * What a go-word prompt means in this session. Null when the session has no note (the prompt is then an
 * ordinary one); a hint when a note existed but cannot run; otherwise the prompt to route in its place.
 */
export declare function takeGo(cwd: string, sessionId: string, now: number): GoDecision | null;
/**
 * `go` with nothing waiting for it (no plan question of this session, no brief): the model shows one line naming what
 * to type, and starts nothing. The plan named is the newest open plan of the nearest project folder at or above `cwd`;
 * work this session already has under way is named as `lit continue` instead.
 */
export declare function goWithNothingWaiting(cwd: string, sessionId: string): string;
/**
 * True for the whole prompt `lit approve`, `lit approve x`, `lit deny`, `lit clear`, `lit cancel`, `lit skip-row [N]`,
 * `lit pause`, `lit resume`, `lit check-back` or a Korean form of one. The start-work lifecycle hook owns these words; this hook
 * stays silent for them so a bare `lit` never starts a loop on top of an answer or a cancel.
 */
export declare function isBoundaryAnswer(prompt: string): boolean;
