export declare const UNCHANGED = "LIT check-back: nothing changed since the last report.";
export declare function isCheckBackPrompt(prompt: string): boolean;
/** The report for this session, or UNCHANGED when it matches the last one. Never throws. */
export declare function checkBackReport(root: string, sessionId: string): string;
