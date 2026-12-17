// src/finish-notice.ts — one notice when LIT work finishes or a long turn ends.
//
// `notify` is off unless the user turns it on. The plain text is what the Stop hook shows in the
// thread (Codex reads hook stdout as JSON, so that line is the notice the session can show).
// `formatOsc9` is the same text as a terminal notification sequence, for a writer that owns the terminal.

export const LONG_TURN_MS = 3 * 60_000;

export interface FinishNotice {
	readonly text: string;
	readonly osc9: string;
}

/** OSC 9 whose body starts with a letter and holds no control byte. */
export function formatOsc9(text: string): string {
	const blanked = text
		.replace(/[\u0000-\u001f\u007f]/gu, " ")
		.replace(/\s+/gu, " ")
		.trim();
	const body = /^[A-Za-z]/u.test(blanked) ? blanked : `LIT ${blanked}`.trim();
	return `\u001b]9;${body}\u0007`;
}

function minutes(ms: number): number {
	return Math.max(1, Math.round(ms / 60_000));
}

/**
 * The finish notice, or null when `notify` is off, the turn is still short, and the work is not done.
 * `finish+sound` is the same text: no sound is played.
 */
export function buildFinishNotice(input: {
	readonly setting: "off" | "finish" | "finish+sound";
	readonly completed: boolean;
	readonly title: string;
	readonly durationMs: number;
}): FinishNotice | null {
	if (input.setting === "off") return null;
	const title =
		input.title
			.replace(/[\u0000-\u001f\u007f]/gu, " ")
			.replace(/\s+/gu, " ")
			.trim() || "LIT";
	const text = input.completed
		? `LIT complete · ${title}`
		: input.durationMs >= LONG_TURN_MS
			? `LIT turn finished · ${title} · ${minutes(input.durationMs)}m`
			: null;
	return text === null ? null : { text, osc9: formatOsc9(text) };
}
