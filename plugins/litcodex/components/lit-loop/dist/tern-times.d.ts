export declare function noteTime(home: string, kind: string, seconds: number): void;
/** From when to when the middle half of the known times lies, in seconds; null while too few are known. */
export declare function usualTime(home: string, kind: string): readonly [number, number] | null;
