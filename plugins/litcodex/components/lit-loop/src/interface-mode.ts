// src/interface-mode.ts — the mode of an interface request: build, polish, audit (read-only) or harden (X16).
//
// The mode words pair with an interface noun (a page, screen, header, form, button, layout, component), so "이 문단
// 다듬어줘" or "서버 상태 점검" never reach the interface skill. Build is the default; an audit with a fix asked in the same
// breath edits (polish); polish that asks for a new layout or a rebuild is a build; negated harden wording is not
// harden. The prompt hook records the mode per session, and every prompt replaces it: while this turn's mode is audit,
// the catch-all PreToolUse hook refuses file edits, so an audit only reads and reports.

import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { normalizeSessionId } from "./state-paths.js";
import { isLitTriggerPrompt, maskRelayedText } from "./trigger.js";

export type InterfaceMode = "build" | "polish" | "audit" | "harden";

export const INTERFACE_NOUN =
	/\b(?:(?:web\s?|landing\s?|settings?\s+|home\s?)?pages?|screens?|headers?|footers?|nav(?:bar|igation)?|forms?|buttons?|modals?|dialogs?|layouts?|components?|dashboards?|websites?|ui|ux|css|stylesheets?)\b|페이지|화면|헤더|푸터|버튼|폼|입력\s?창|레이아웃|컴포넌트|대시보드|웹사이트|사이트/u;
const AUDIT = /\b(?:audit|inspect)\w*\b|점검|진단|감사해/u;
const FIX = /\b(?:fix|repair|correct|apply)\w*\b|고쳐|수정/u;
const POLISH = /\b(?:polish|refine|tidy|touch\s+up)\w*\b|다듬|손봐|정돈/u;
const REBUILD = /\bnew\s+layout\b|\b(?:rebuild|redesign|restructure)\w*\b|새\s?레이아웃|다시\s?만들|재구성/u;
const HARDEN = /\bharden\w*\b|\bedge\s+cases?\b|\bbad\s+input\b|예외\s?처리|견고하게/u;
const NOT_HARDEN = /\b(?:don'?t|do\s+not|no\s+need\s+to|without)\s+(?:\w+\s+)?harden/u;
const EDIT_TOOL =
	/^(apply_patch|write|Write|edit|Edit|multi_edit|multiedit|MultiEdit|mcp__filesystem__write_file|mcp__filesystem__edit_file)$/u;

/** The mode of an interface request, or null when the prompt names no interface. */
export function interfaceMode(prompt: string): InterfaceMode | null {
	const text = maskRelayedText(String(prompt)).toLowerCase().replace(/[-_]/gu, " ");
	if (!INTERFACE_NOUN.test(text)) return null;
	if (AUDIT.test(text)) return FIX.test(text) ? "polish" : "audit";
	if (HARDEN.test(text) && !NOT_HARDEN.test(text)) return "harden";
	if (POLISH.test(text)) return REBUILD.test(text) ? "build" : "polish";
	return "build";
}

const MODE_TEXT: Readonly<Record<InterfaceMode, string>> = {
	build: "build: make the interface",
	polish: "polish: keep the layout; refine spacing, type, colour and copy",
	audit: "audit: read and report findings only; edit no file (LitCodex refuses file edits this turn)",
	harden: "harden: add edge-case handling (empty, long, invalid and failing states)",
};

export function interfaceModeLine(mode: InterfaceMode): string {
	return `Interface mode for frontend-ui-ux: ${MODE_TEXT[mode]}.`;
}

function modePath(cwd: string, sessionId: string): string | null {
	const id = normalizeSessionId(sessionId);
	return id === null ? null : join(cwd, ".litcodex", "interface-mode", `${id}.json`);
}

/** UserPromptSubmit: keep this prompt's audit mode for the PreToolUse check, or clear an earlier one. Never throws. */
export function recordInterfaceMode(cwd: string, sessionId: string, prompt: string): void {
	try {
		const path = modePath(cwd, sessionId);
		if (path === null) return;
		const audit = isLitTriggerPrompt(prompt) && interfaceMode(prompt) === "audit";
		if (!audit) {
			rmSync(path, { force: true });
			return;
		}
		mkdirSync(join(path, ".."), { recursive: true });
		const temp = `${path}.${process.pid}.tmp`;
		writeFileSync(temp, `${JSON.stringify({ mode: "audit" })}\n`, "utf8");
		renameSync(temp, path);
	} catch {
		// Without the record the turn simply is not held to read-only.
	}
}

/** PreToolUse: the refusal for a file edit in an audit turn, else null. */
export function auditEditRefusal(cwd: string, sessionId: string, tool: string): string | null {
	if (!EDIT_TOOL.test(tool)) return null;
	try {
		const path = modePath(cwd, sessionId);
		if (path === null) return null;
		const record = JSON.parse(readFileSync(path, "utf8")) as { mode?: unknown };
		return record.mode === "audit"
			? "This turn is an interface audit: read and report the findings, and edit no file. Ask the user before fixing anything."
			: null;
	} catch {
		return null;
	}
}
