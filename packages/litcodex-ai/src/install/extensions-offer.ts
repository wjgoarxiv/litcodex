// The skill-pack offer at the end of `litcodex install` and `litcodex update`.
//
// In a terminal it asks one y/N question; yes installs every missing extension through the same code as
// `litcodex extensions install --yes`, and no (or Enter) is remembered in ~/.litcodex/extensions-offer.json so the next
// update does not ask again. Without a terminal it asks nothing and prints one line. LitCodex's own --yes is not
// consent to the pack. A same-name skill of the user's is never replaced and never shadowed: it is left out and named.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { checkExtensions, type ExtensionsDeps, type ExtensionsIo, runExtensionsCli } from "./extensions.js";
import { familyLabel } from "./extensions-catalogue.js";
import { EXTENSIONS_ONE_LINE, EXTENSIONS_REPO_URL, extensionsNoticePath } from "./extensions-notice.js";

const OFFER_SCHEMA_VERSION = 1;

export type OfferOutcome = "installed" | "declined" | "failed" | "remembered" | "nothing-missing" | "not-asked";

export interface OfferQuestion {
	readonly title: string;
	readonly note: string;
	/** The whole question for a plain prompt, ending in the `[y/N]` hint. */
	readonly question: string;
}

export interface OfferInput {
	readonly env: NodeJS.ProcessEnv;
	readonly cwd: string;
	/** A person at a terminal, no CI, and no --yes, --json or --dry-run on the command that got here. */
	readonly interactive: boolean;
	readonly write: (text: string) => void;
	/** Resolves true only for an explicit yes; Enter and anything unclear is false. */
	readonly confirm: (question: OfferQuestion) => Promise<boolean>;
	readonly from?: string;
	readonly git?: ExtensionsDeps["git"];
}

export function extensionsOfferPath(env: NodeJS.ProcessEnv): string {
	return join(dirname(extensionsNoticePath(env)), "extensions-offer.json");
}

function declined(env: NodeJS.ProcessEnv): boolean {
	try {
		return (JSON.parse(readFileSync(extensionsOfferPath(env), "utf8")) as { declined?: unknown }).declined === true;
	} catch {
		return false;
	}
}

function rememberNo(env: NodeJS.ProcessEnv): void {
	try {
		const path = extensionsOfferPath(env);
		mkdirSync(dirname(path), { recursive: true });
		const temporary = `${path}.tmp-${process.pid}`;
		writeFileSync(
			temporary,
			`${JSON.stringify({ schemaVersion: OFFER_SCHEMA_VERSION, declined: true, at: new Date().toISOString() })}\n`,
		);
		renameSync(temporary, path);
	} catch {
		// Only the memory is lost: the next run asks once more.
	}
}

const ADD_LATER = "`litcodex extensions install --all`";

/**
 * Offers the extension pack. Returns what happened; `installed`, `declined` and `failed` mean the person was asked,
 * so the caller leaves out its own extensions notice.
 */
export async function offerExtensionPack(input: OfferInput): Promise<OfferOutcome> {
	const report = checkExtensions({ env: input.env, cwd: input.cwd });
	const missing = report.entries.filter((entry) => entry.state === "not-installed" && entry.competing.length === 0);
	const leftOut = report.entries.filter((entry) => entry.state !== "installed" && !missing.includes(entry));
	if (missing.length === 0) return "nothing-missing";
	if (!input.interactive) {
		if (declined(input.env)) return "remembered";
		input.write(`${EXTENSIONS_ONE_LINE}\n`);
		return "not-asked";
	}
	if (declined(input.env)) return "remembered";
	const skills = dirname(report.entries[0]?.path ?? "");
	const left =
		leftOut.length === 0
			? ""
			: ` Left out because you already have a same-name skill: ${leftOut.map((entry) => entry.id).join(", ")}.`;
	// Only what is missing is offered: someone who has the first ten is asked about the 3D scenes alone.
	const families = [...new Set(missing.map((entry) => familyLabel(entry.family)))].join(", ");
	const note = `Install the ${missing.length} skills (${families}) from ${EXTENSIONS_REPO_URL} into ${skills}? Nothing else changes, and a same-name skill of yours is never replaced.${left}`;
	if (!(await input.confirm({ title: "LitFamily extensions", note, question: `${note} [y/N] ` }))) {
		rememberNo(input.env);
		input.write(`Skipped. Add them later with ${ADD_LATER}; it asks first, and LitCodex will not ask again here.\n`);
		return "declined";
	}
	let stdout = "";
	let stderr = "";
	const io: ExtensionsIo = {
		stdout: {
			write: (chunk: string) => {
				stdout += chunk;
				return true;
			},
		} as unknown as NodeJS.WritableStream,
		stderr: {
			write: (chunk: string) => {
				stderr += chunk;
				return true;
			},
		} as unknown as NodeJS.WritableStream,
		env: input.env,
		cwd: input.cwd,
	};
	const ids = missing.map((entry) => entry.id);
	const code = runExtensionsCli(
		["install", ...ids, ...(input.from === undefined ? [] : ["--from", input.from]), "--yes"],
		io,
		{ ...(input.git === undefined ? {} : { git: input.git }) },
	);
	input.write(stdout + stderr);
	if (code === 0) return "installed";
	input.write(`Nothing was reported as installed. Try again later with ${ADD_LATER}.\n`);
	return "failed";
}
