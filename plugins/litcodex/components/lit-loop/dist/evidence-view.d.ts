import { type AutoloopStatus } from "./loop-guards.js";
export interface EvidenceCriterion {
    readonly text: string;
    readonly status: string;
    readonly evidence: string;
}
export interface EvidenceLane {
    readonly name: string;
    readonly quiet: boolean;
    readonly note: string;
}
export interface EvidenceGates {
    readonly receiptGate: string | null;
    readonly verifyNudge: string | null;
    readonly autoloop: AutoloopStatus | null;
}
export interface EvidenceView {
    readonly criteria: readonly EvidenceCriterion[];
    readonly lanes: readonly EvidenceLane[];
    readonly gates: EvidenceGates;
}
/** The three sections. Reads only. */
export declare function readEvidenceView(cwd: string, sessionId: string, env: NodeJS.ProcessEnv, now?: number): EvidenceView;
/** The three sections as plain text. */
export declare function renderEvidenceView(view: EvidenceView): string;
/** `litcodex evidence`. Prints the view and writes nothing. */
export declare function evidenceCommand(args: readonly string[], io: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    stdout: NodeJS.WritableStream;
    stderr: NodeJS.WritableStream;
}): number;
