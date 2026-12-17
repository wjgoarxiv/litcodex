export declare function hasContextPressureMarker(text: string): boolean;
/** The prompt is itself a context-pressure notice, because it opens with a marker; one that only names it is not. */
export declare function isContextPressurePrompt(prompt: string): boolean;
/**
 * True when the host itself reported context pressure since the last compaction. Read from the end, so a pressure
 * that a compaction already relieved no longer counts.
 */
export declare function hostReportedContextPressure(transcript: string): boolean;
export declare function transcriptHasContextPressureMarker(transcriptPath: string | null | undefined): boolean;
