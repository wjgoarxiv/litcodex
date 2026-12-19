// `lit invite @<github-id>` and `litcodex invite`: who invited this person, kept on this machine only in
// <CODEX_HOME>/litcodex/invite.json. Honour system and cosmetic: the card may show its club look afterwards
// (`litcodex config club off` hides it), nothing is sent anywhere, and the first inviter is never replaced.
// A linked state folder or record file is refused; the record is written to a fresh temporary file and renamed.
import {
	closeSync,
	constants,
	lstatSync,
	mkdirSync,
	openSync,
	readFileSync,
	renameSync,
	rmSync,
	writeSync,
} from "node:fs";
import { join } from "node:path";
import { codexHomeFrom } from "./live-step.js";

export const DISCUSSIONS_URL = "https://github.com/wjgoarxiv/litfamily/discussions";

const ID = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/u;
const MAX_BYTES = 4096;

export interface InviteRecord {
	readonly version: 1;
	readonly invitedBy: string;
	readonly at: string;
}

export type InviteResult =
	| { readonly status: "recorded" | "same"; readonly record: InviteRecord }
	| { readonly status: "kept"; readonly record: InviteRecord; readonly requested: string }
	| { readonly status: "invalid"; readonly input: string }
	| { readonly status: "failed"; readonly reason: string };

/** The id without one leading `@`, or null when it is not a GitHub id. */
export function parseInviteId(raw: string): string | null {
	const id = raw.startsWith("@") ? raw.slice(1) : raw;
	return ID.test(id) ? id : null;
}

/** `{ id }` (null for a bare `lit invite`) when the whole prompt is an invite, else null. */
export function invitePrompt(prompt: string): { id: string | null } | null {
	if (prompt.length > 512) return null;
	const match = /^lit[ \t]+invite(?:[ \t]+(\S+))?$/iu.exec(prompt.trim());
	return match === null ? null : { id: match[1] ?? null };
}

function stateDir(env: NodeJS.ProcessEnv): string | null {
	const home = codexHomeFrom(env);
	return home === null ? null : join(home, "litcodex");
}

function realFolder(path: string): boolean {
	return lstatSync(path, { throwIfNoEntry: false })?.isDirectory() === true;
}

export function readInvite(env: NodeJS.ProcessEnv): InviteRecord | null {
	const dir = stateDir(env);
	if (dir === null || !realFolder(dir)) return null;
	const path = join(dir, "invite.json");
	try {
		const stat = lstatSync(path);
		if (!stat.isFile() || stat.size > MAX_BYTES) return null;
		const value = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
		const by = typeof value["invitedBy"] === "string" ? value["invitedBy"] : "";
		return value["version"] === 1 && parseInviteId(by) === by && typeof value["at"] === "string"
			? { version: 1, invitedBy: by, at: value["at"] }
			: null;
	} catch {
		return null;
	}
}

function writeRecord(dir: string, record: InviteRecord): void {
	const parent = join(dir, "..");
	if (!realFolder(parent)) mkdirSync(parent, { recursive: true });
	try {
		mkdirSync(dir, { mode: 0o700 });
	} catch (error) {
		if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
	}
	if (!realFolder(dir)) throw new Error("the LitCodex state folder is not a real folder");
	const target = join(dir, "invite.json");
	const existing = lstatSync(target, { throwIfNoEntry: false });
	if (existing !== undefined && !existing.isFile()) throw new Error("invite.json is not a regular file");
	const temporary = join(dir, `.invite.json.${process.pid}.${Date.now()}.tmp`);
	const fd = openSync(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
	try {
		try {
			writeSync(fd, `${JSON.stringify(record)}\n`);
		} finally {
			closeSync(fd);
		}
		renameSync(temporary, target);
	} catch (error) {
		rmSync(temporary, { force: true });
		throw error;
	}
}

/** Record `raw` as this machine's inviter; the first one stays. */
export function recordInvite(raw: string, env: NodeJS.ProcessEnv, now: () => Date = () => new Date()): InviteResult {
	const id = parseInviteId(raw);
	if (id === null) return { status: "invalid", input: raw };
	const existing = readInvite(env);
	if (existing !== null) {
		return existing.invitedBy.toLowerCase() === id.toLowerCase()
			? { status: "same", record: existing }
			: { status: "kept", record: existing, requested: id };
	}
	const dir = stateDir(env);
	if (dir === null) return { status: "failed", reason: "no CODEX_HOME or HOME" };
	const record: InviteRecord = { version: 1, invitedBy: id, at: now().toISOString() };
	try {
		writeRecord(dir, record);
	} catch (error) {
		return { status: "failed", reason: (error as NodeJS.ErrnoException).code ?? (error as Error).message };
	}
	return { status: "recorded", record };
}

export const SHARE_LINE = `Invite a friend: ask them to type \`lit invite @<your GitHub id>\` in Codex with LitCodex. They get the club look on the LIT card, and you can both say hi in ${DISCUSSIONS_URL}`;

export function inviteMessage(result: InviteResult): string {
	switch (result.status) {
		case "recorded":
			return `Thanks for joining through @${result.record.invitedBy}. The club look is on for your LIT card (\`litcodex config club off\` hides it). Nothing was sent anywhere; if you like, post "invited by @${result.record.invitedBy}" in ${DISCUSSIONS_URL}`;
		case "same":
			return `@${result.record.invitedBy} already invited you; nothing changed. The thread: ${DISCUSSIONS_URL}`;
		case "kept":
			return `@${result.record.invitedBy} already invited you, and the first invite stays; @${result.requested} was not recorded. The thread: ${DISCUSSIONS_URL}`;
		case "invalid":
			return "That is not a GitHub id: letters, digits and hyphens, up to 39 characters, not starting with a hyphen (for example `lit invite @octocat`). Nothing was recorded.";
		default:
			return `The invite could not be saved (${result.reason}): the LitCodex state folder or invite.json is not a plain, writable file. Nothing was recorded.`;
	}
}

/** `litcodex invite [@<github-id>] [--json]`; exit 2 for a bad id, 1 when it could not be saved. */
export function inviteCommand(
	args: readonly string[],
	io: { env: NodeJS.ProcessEnv; stdout: NodeJS.WritableStream; stderr: NodeJS.WritableStream },
): number {
	const json = args.includes("--json");
	const ids = args.filter((token) => token !== "--json");
	if (ids.length === 0) {
		io.stdout.write(json ? `${JSON.stringify({ share: SHARE_LINE })}\n` : `${SHARE_LINE}\n`);
		return 0;
	}
	if (ids.length > 1 || ids[0] === "--help" || ids[0] === "-h") {
		io.stderr.write("Usage: litcodex invite [@<github-id>] [--json]\n");
		return ids[0] === "--help" || ids[0] === "-h" ? 0 : 2;
	}
	const result = recordInvite(ids[0] as string, io.env);
	const code = result.status === "invalid" ? 2 : result.status === "failed" ? 1 : 0;
	if (json) io.stdout.write(`${JSON.stringify(result)}\n`);
	else (code === 0 ? io.stdout : io.stderr).write(`${inviteMessage(result)}\n`);
	return code;
}
