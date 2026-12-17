import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { inviteCommand, invitePrompt, readInvite, recordInvite } from "./invite.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function home(): { codexHome: string; env: NodeJS.ProcessEnv; root: string } {
	const root = mkdtempSync(join(tmpdir(), "litcodex-invite-"));
	roots.push(root);
	const codexHome = join(root, ".codex");
	mkdirSync(codexHome);
	return { root, codexHome, env: { CODEX_HOME: codexHome } };
}

function capture(): { stream: NodeJS.WritableStream; text: () => string } {
	let text = "";
	return {
		stream: {
			write: (chunk: string) => {
				text += chunk;
				return true;
			},
		} as unknown as NodeJS.WritableStream,
		text: () => text,
	};
}

describe("C05: `litcodex invite` keeps the first inviter on this machine and sends nothing", () => {
	it("records an id on a clean home", () => {
		const h = home();
		const result = recordInvite("@alice", h.env);
		expect(result.status).toBe("recorded");
		expect(readInvite(h.env)?.invitedBy).toBe("alice");
		expect(JSON.parse(readFileSync(join(h.codexHome, "litcodex", "invite.json"), "utf8"))).toMatchObject({
			version: 1,
			invitedBy: "alice",
		});
	});

	it("a second id is kept out and the record bytes stay the same", () => {
		const h = home();
		recordInvite("@alice", h.env);
		const file = join(h.codexHome, "litcodex", "invite.json");
		const before = readFileSync(file, "utf8");
		expect(recordInvite("@bob", h.env).status).toBe("kept");
		expect(recordInvite("@Alice", h.env).status).toBe("same");
		expect(readFileSync(file, "utf8")).toBe(before);
	});

	it("a bad id exits 2 and writes nothing", () => {
		const h = home();
		const err = capture();
		expect(inviteCommand(["@not a valid id!"], { env: h.env, stdout: capture().stream, stderr: err.stream })).toBe(2);
		expect(inviteCommand(["@-bad"], { env: h.env, stdout: capture().stream, stderr: capture().stream })).toBe(2);
		expect(existsSync(join(h.codexHome, "litcodex", "invite.json"))).toBe(false);
	});

	it("only a whole prompt counts; a quoted mention keeps its ordinary route", () => {
		expect(invitePrompt("lit invite @carol")).toEqual({ id: "@carol" });
		expect(invitePrompt("lit invite")).toEqual({ id: null });
		expect(invitePrompt('my friend said "lit invite @carol"')).toBeNull();
		expect(invitePrompt("lit invite @carol please")).toBeNull();
	});

	it("a linked state folder fails and nothing is written", () => {
		const h = home();
		const elsewhere = join(h.root, "elsewhere");
		mkdirSync(elsewhere);
		symlinkSync(elsewhere, join(h.codexHome, "litcodex"));
		expect(recordInvite("@alice", h.env).status).toBe("failed");
		expect(existsSync(join(elsewhere, "invite.json"))).toBe(false);
	});

	it("bare invite prints the line to share, --json gives the result", () => {
		const h = home();
		const out = capture();
		expect(inviteCommand([], { env: h.env, stdout: out.stream, stderr: capture().stream })).toBe(0);
		expect(out.text()).toContain("lit invite @<your GitHub id>");
		const json = capture();
		expect(inviteCommand(["@dana", "--json"], { env: h.env, stdout: json.stream, stderr: capture().stream })).toBe(0);
		expect(JSON.parse(json.text())).toMatchObject({ status: "recorded" });
	});
});
