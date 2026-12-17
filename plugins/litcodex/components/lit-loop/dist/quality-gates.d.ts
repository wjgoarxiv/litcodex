export declare const QUALITY_DIR = ".litcodex/quality";
export type ReceiptGate = "off" | "shadow" | "enforce";
export interface QualitySettings {
    readonly receiptGate: ReceiptGate;
    readonly verifyNudge: "on" | "off";
}
/** `<CODEX_HOME>/litcodex/quality-gates.json`, written by `litcodex config receipt-gate|verify-nudge`. */
export declare function qualitySettings(codexHome: string | null): QualitySettings;
/** The exit status in a Codex tool response (`Exit code: N`, `Process exited with code N`, or a field); else null. */
export declare function toolExit(response: unknown): number | null;
/** PostToolUse: note a code or interface edit, or a check or probe run with its exit status. Never throws. */
export declare function recordQualityToolUse(event: unknown, now: number): void;
/**
 * X22: the checks one edit earned, as one short note for the model, or null when it earned none. Code earns the code
 * check, a file a browser renders earns the interface probe; a doc edit earns nothing. Added comments are named by the
 * comment checker's own hook. A large edit gets a count instead of the file list.
 */
export declare function earnedChecksNote(event: unknown, cwd: string): string | null;
export interface QualityStopInput {
    readonly cwd: string;
    readonly sessionId: string;
    readonly turnId: string | null;
    /** The LIT workflow of this session's turn, or null for an ordinary session. */
    readonly mode: string | null;
    readonly turnStartedAt: number | null;
    readonly lastMessage: string | null;
    readonly codexHome: string | null;
    readonly now: number;
}
export interface QualityStopResult {
    /** A reason to hold the turn, or null. */
    readonly block: string | null;
    /** One-line warnings shown with the turn's end. */
    readonly notes: string[];
    /** Set when the receipt gate used up its holds: the turn ends and the session says why. */
    readonly stopReason: string | null;
}
/** Stop: the receipt gate, the verify nudge and the interface-probe gate, in that order. Fails open. */
export declare function evaluateQualityStop(input: QualityStopInput): QualityStopResult;
