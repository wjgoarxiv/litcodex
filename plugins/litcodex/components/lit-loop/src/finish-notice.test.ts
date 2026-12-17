import { describe, expect, it } from "vitest";
import { buildFinishNotice, formatOsc9, LONG_TURN_MS } from "./finish-notice.js";

describe("H06: finish notification", () => {
	it("emits a turn-finished notice when notify is finish and turn lasted >= 3 minutes", () => {
		const notice = buildFinishNotice({
			setting: "finish",
			completed: false,
			title: "lit-loop",
			durationMs: 4 * 60_000,
		});
		expect(notice).not.toBeNull();
		expect(notice?.text).toBe("LIT turn finished · lit-loop · 4m");
		expect(notice?.osc9).toBe("\x1b]9;LIT turn finished · lit-loop · 4m\x07");
	});

	it("returns null when notify is off (default) or turn is short and incomplete", () => {
		expect(
			buildFinishNotice({ setting: "off", completed: true, title: "lit-loop", durationMs: 4 * 60_000 }),
		).toBeNull();
		expect(
			buildFinishNotice({ setting: "finish", completed: false, title: "lit-loop", durationMs: LONG_TURN_MS - 1 }),
		).toBeNull();
	});

	it("emits LIT complete when work completes, even on a short turn", () => {
		const notice = buildFinishNotice({
			setting: "finish+sound",
			completed: true,
			title: "plan done",
			durationMs: 20_000,
		});
		expect(notice?.text).toBe("LIT complete · plan done");
	});

	it("replaces control bytes with spaces in OSC 9 output", () => {
		const seq = formatOsc9("LIT\x1b[31m complete\x07\nnow");
		expect(seq.startsWith("\x1b]9;")).toBe(true);
		expect(seq.endsWith("\x07")).toBe(true);
		const body = seq.slice(4, -1);
		expect(body).not.toMatch(/[\x00-\x1f\x7f]/u);
		expect(body).toContain("LIT");
		expect(body).toContain("complete");
	});
});
