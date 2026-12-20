// src/turn-usage.ts — turn weight, cache rate (H03), quota run-out & window formatting (H01),
// and auto-handoff status badge (X31). Pure helpers over host-reported usage only.

import { loadAutoHandoffState } from "./auto-handoff-settings.js";
import { clean, clipped } from "./control-chars.js";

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

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

function safeInt(value: unknown): number | null {
	return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Format a real context window size as `1m` or `<n>k`; null when unknown. */
export function formatContextWindow(tokens: number | null | undefined): string | null {
	if (typeof tokens !== "number" || !Number.isFinite(tokens) || tokens <= 0) return null;
	if (tokens >= 1_000_000) {
		const millions = tokens / 1_000_000;
		return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}m`;
	}
	return `${Math.round(tokens / 1000)}k`;
}

/**
 * Milliseconds until a quota window runs out at its average pace so far; null when it will last
 * until its reset or when any host-reported input is missing.
 */
export function estimateRunOutMs(
	usedPercent: number | null | undefined,
	windowMinutes: number | null | undefined,
	resetsAtMs: number | null | undefined,
	now: number,
): number | null {
	if (
		typeof usedPercent !== "number" ||
		!Number.isFinite(usedPercent) ||
		usedPercent <= 0 ||
		usedPercent >= 100 ||
		typeof windowMinutes !== "number" ||
		!Number.isFinite(windowMinutes) ||
		windowMinutes <= 0 ||
		typeof resetsAtMs !== "number" ||
		!Number.isFinite(resetsAtMs) ||
		resetsAtMs <= now
	) {
		return null;
	}
	const windowMs = windowMinutes * 60_000;
	const leftUntilReset = resetsAtMs - now;
	const elapsed = windowMs - leftUntilReset;
	if (elapsed <= 0) return null;
	const remainingMs = ((100 - usedPercent) * elapsed) / usedPercent;
	return remainingMs < leftUntilReset ? remainingMs : null;
}

/** Rough whole-hour or whole-day run-out string (`~2h`, `~1d`), never a ticking clock; null when none. */
export function formatRunOut(ms: number | null | undefined): string | null {
	if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return null;
	if (ms >= DAY_MS) return `~${Math.max(1, Math.round(ms / DAY_MS))}d`;
	return `~${Math.max(1, Math.round(ms / HOUR_MS))}h`;
}

/** Clip the last prompt for a status line and replace control bytes with spaces. */
export function clipLastPrompt(raw: string | null | undefined, maxChars = 48): string | null {
	if (typeof raw !== "string") return null;
	const blanked = clean(raw.replace(/[\x00-\x1f\x7f]+/gu, " "))
		.replace(/\s+/gu, " ")
		.trim();
	if (blanked === "") return null;
	if (blanked.length <= maxChars) return blanked;
	return `${clipped(blanked, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

/** Compact token count: `950`, `12.3k`, `1.2M`. */
export function formatTokens(count: number): string {
	const n = Math.max(0, Math.round(count));
	if (n >= 1_000_000) {
		const m = Math.round(n / 100_000) / 10;
		return `${m}M`;
	}
	if (n >= 1_000) {
		const k = Math.round(n / 100) / 10;
		return `${k}k`;
	}
	return String(n);
}

/**
 * Sum turn weight and cache rate over one turn's model requests.
 * Returns null when total input is 0. Leaves `cachePercent` null when no request carried a cache field.
 */
export function sumTurnUsage(events: readonly TurnUsageEvent[]): TurnUsage | null {
	if (events.length === 0) return null;
	let added = 0;
	let read = 0;
	let total = 0;
	let hasCacheField = false;

	for (const event of events) {
		const input = safeInt(event.input_tokens) ?? 0;
		const hasExplicitSplit =
			event.cache_read_input_tokens !== undefined || event.cache_creation_input_tokens !== undefined;
		const hasCodexCached = event.cached_input_tokens !== undefined;

		if (hasExplicitSplit) {
			const created = safeInt(event.cache_creation_input_tokens) ?? 0;
			const cacheRead = safeInt(event.cache_read_input_tokens);
			if (cacheRead !== null) hasCacheField = true;
			const r = cacheRead ?? 0;
			added += input + created;
			read += r;
			total += input + created + r;
		} else if (hasCodexCached) {
			const cached = safeInt(event.cached_input_tokens);
			if (cached !== null) hasCacheField = true;
			const clamped = Math.min(input, cached ?? 0);
			added += Math.max(0, input - clamped);
			read += clamped;
			total += input;
		} else {
			added += input;
			total += input;
		}
	}

	if (total <= 0) return null;
	const cachePercent = hasCacheField ? Math.round((read / total) * 100) : null;
	return { added, read: hasCacheField ? read : null, total, cachePercent };
}

/** `turn +1.7k · cache 91%`, or `turn +1.5k` when no cache field was present; null when empty. */
export function formatTurnUsage(usage: TurnUsage | null | undefined): string | null {
	if (usage == null || usage.total <= 0) return null;
	const weight = `turn +${formatTokens(usage.added)}`;
	return usage.cachePercent === null ? weight : `${weight} · cache ${usage.cachePercent}%`;
}

/** Sum the current turn's `token_count` events from a Codex rollout tail (resets at `user_message`). */
export function turnUsageFromRollout(text: string): TurnUsage | null {
	const lines = text.split("\n");
	const events: TurnUsageEvent[] = [];
	for (let index = lines.length - 1; index >= 0; index--) {
		const line = lines[index] ?? "";
		if (!line.includes('"token_count"') && !line.includes('"user_message"')) continue;
		let record: unknown;
		try {
			record = JSON.parse(line);
		} catch {
			continue;
		}
		const payload = isRecord(record) && isRecord(record["payload"]) ? record["payload"] : null;
		if (payload === null) continue;
		if (payload["type"] === "user_message") break;
		if (payload["type"] !== "token_count") continue;
		const info = isRecord(payload["info"]) ? payload["info"] : null;
		const last = info !== null && isRecord(info["last_token_usage"]) ? info["last_token_usage"] : null;
		if (last !== null) events.push(last as TurnUsageEvent);
	}
	return sumTurnUsage(events.reverse());
}

/** `handoff@60%` when a stored or env percent is on, `handoff ⚠` when invalid, else null (`X31`). */
export function handoffBadge(cwd: string, env: NodeJS.ProcessEnv): string | null {
	const state = loadAutoHandoffState(cwd, env);
	if (state.warnings.length > 0) return "handoff ⚠";
	// The unset default (80) is not a host-sent threshold, so the mark stays hidden; a default the user chose shows.
	if (state.source === "default") return null;
	if (state.active && state.percent !== null) return `handoff@${state.percent}%`;
	return null;
}

/** The percent of a `handoff@N%` mark, for the ctx colours; null when the handoff is off or invalid. */
export function handoffPercent(badge: string | null | undefined): number | null {
	const match = /^handoff@(\d{1,2})%$/u.exec(badge ?? "");
	const percent = match === null ? 0 : Number(match[1]);
	return percent >= 1 && percent <= 99 ? percent : null;
}
