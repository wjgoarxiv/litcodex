/** Has this session been asked for anything but its status? True also when its record cannot settle it. */
export declare function sessionHasWork(transcriptPath: string | null): boolean;
/**
 * At the Stop of a turn that only asked where things stand: why the turn before it waits on the user, or null. That
 * wait is still open, so this turn may end the way that one did. Null for every other turn.
 */
export declare function standingWait(transcriptPath: string | null): string | null;
