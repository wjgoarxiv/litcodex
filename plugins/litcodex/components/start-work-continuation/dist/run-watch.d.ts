import { type WorkStateEntry } from "./lifecycle-store.js";
/** When an owner of `work` last did something, in epoch ms (0 when nothing says). Never throws. */
export declare function ownerActiveMs(root: string, work: WorkStateEntry): number;
/** The owner's idle time when the run still limits other sessions, else null. */
export declare function liveIdleMs(root: string, work: WorkStateEntry, nowMs: number): number | null;
export declare function idleText(ms: number): string;
/** The refusal a second session sees for a write or run step. */
export declare function watchRefusal(idleMs: number): string;
