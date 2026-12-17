export interface TurnUsageEvent {
    readonly input_tokens?: unknown;
    readonly cache_creation_input_tokens?: unknown;
    readonly cache_read_input_tokens?: unknown;
    /** Codex rollout field: cached tokens included inside `input_tokens`. */
    readonly cached_input_tokens?: unknown;
}
export interface TurnUsage {
    readonly added: number;
    readonly read: number | null;
    readonly total: number;
    readonly cachePercent: number | null;
}
/** Format a real context window size as `1m` or `<n>k`; null when unknown. */
export declare function formatContextWindow(tokens: number | null | undefined): string | null;
/**
 * Milliseconds until a quota window runs out at its average pace so far; null when it will last
 * until its reset or when any host-reported input is missing.
 */
export declare function estimateRunOutMs(usedPercent: number | null | undefined, windowMinutes: number | null | undefined, resetsAtMs: number | null | undefined, now: number): number | null;
/** Rough whole-hour or whole-day run-out string (`~2h`, `~1d`), never a ticking clock; null when none. */
export declare function formatRunOut(ms: number | null | undefined): string | null;
/** Clip the last prompt for a status line and replace control bytes with spaces. */
export declare function clipLastPrompt(raw: string | null | undefined, maxChars?: number): string | null;
/** Compact token count: `950`, `12.3k`, `1.2M`. */
export declare function formatTokens(count: number): string;
/**
 * Sum turn weight and cache rate over one turn's model requests.
 * Returns null when total input is 0. Leaves `cachePercent` null when no request carried a cache field.
 */
export declare function sumTurnUsage(events: readonly TurnUsageEvent[]): TurnUsage | null;
/** `turn +1.7k · cache 91%`, or `turn +1.5k` when no cache field was present; null when empty. */
export declare function formatTurnUsage(usage: TurnUsage | null | undefined): string | null;
/** Sum the current turn's `token_count` events from a Codex rollout tail (resets at `user_message`). */
export declare function turnUsageFromRollout(text: string): TurnUsage | null;
/** `handoff@60%` when a stored or env percent is on, `handoff ⚠` when invalid, else null (`X31`). */
export declare function handoffBadge(cwd: string, env: NodeJS.ProcessEnv): string | null;
/** The percent of a `handoff@N%` mark, for the ctx colours; null when the handoff is off or invalid. */
export declare function handoffPercent(badge: string | null | undefined): number | null;
