import type { CardStatus } from "./card-status.js";
/** How long after a toast the next one waits. */
export declare const TOAST_GAP_MS = 3000;
/** The change lines between two card statuses. Empty on the first status and when nothing changed. */
export declare function diffCardToasts(previous: CardStatus | null, next: CardStatus): string[];
export interface ToastTracker {
    update(status: CardStatus, now: number): string | null;
}
/** At most one toast per gap. Extra changes in the same read are `+N more`. */
export declare function createToastTracker(): ToastTracker;
