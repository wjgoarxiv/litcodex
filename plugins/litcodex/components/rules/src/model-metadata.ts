import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { win32 } from "node:path";

export interface ModelMetadata {
	readonly slug: string;
	readonly contextWindow: number;
}

export type ModelMetadataResult =
	| { readonly state: "available"; readonly metadata: ModelMetadata }
	| { readonly state: "unavailable"; readonly reason: "model-not-found" | "malformed-metadata" | "host-probe-failed" };

/**
 * `live` is the list of the user's account and can be narrow; `bundled` is the one built into Codex, read offline. Together
 * they stay under the hook's 5 s; a busy computer can need over 750 ms to start Codex at all.
 */
const CATALOG_PROBES = {
	live: { args: ["debug", "models"], timeout: 1500 },
	bundled: { args: ["debug", "models", "--bundled"], timeout: 1000 },
} as const;

const memoizedCatalogs = new Map<keyof typeof CATALOG_PROBES, string | null>();

export function resetModelMetadataCacheForTests(): void {
	memoizedCatalogs.clear();
}

export function resolveModelMetadata(model: string, structuredCatalog?: string): ModelMetadataResult {
	if (structuredCatalog !== undefined) {
		return resolveFromCatalog(model, structuredCatalog);
	}
	const live = resolveFromCatalog(model, readCatalogOnce("live"));
	if (live.state === "available" || live.reason === "malformed-metadata") {
		return live;
	}
	const bundled = resolveFromCatalog(model, readCatalogOnce("bundled"));
	return bundled.state === "available" ? bundled : live;
}

function resolveFromCatalog(model: string, raw: string | null): ModelMetadataResult {
	if (raw === null) {
		return { state: "unavailable", reason: "host-probe-failed" };
	}
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!isRecord(parsed) || !Array.isArray(parsed["models"])) {
			return { state: "unavailable", reason: "malformed-metadata" };
		}
		const slug = managedGpt56Slug(model) ?? listedSlug(model, parsed["models"]);
		if (slug === null) {
			return { state: "unavailable", reason: "model-not-found" };
		}
		if (slug === "gpt-5.6") {
			return resolveAliasMetadata(parsed["models"]);
		}
		for (const entry of parsed["models"]) {
			if (!isRecord(entry) || entry["slug"] !== slug) continue;
			const contextWindow = positiveContextWindow(entry);
			return contextWindow === null
				? { state: "unavailable", reason: "malformed-metadata" }
				: { state: "available", metadata: { slug, contextWindow } };
		}
		return { state: "unavailable", reason: "model-not-found" };
	} catch (error) {
		if (error instanceof SyntaxError) {
			return { state: "unavailable", reason: "malformed-metadata" };
		}
		throw error;
	}
}

export type ManagedModelSlug =
	| "gpt-6.3-astra"
	| "gpt-6.2-astra"
	| "gpt-6.2-sol"
	| "gpt-6-astra"
	| "gpt-6.1-sol"
	| "gpt-6-sol"
	| "gpt-6-luna"
	| "gpt-5.6"
	| "gpt-5.6-sol"
	| "gpt-5.6-terra"
	| "gpt-5.6-luna";

export function managedGpt56Slug(model: string): ManagedModelSlug | null {
	for (const slug of [
		"gpt-6.3-astra",
		"gpt-6.2-astra",
		"gpt-6.2-sol",
		"gpt-6-astra",
		"gpt-6.1-sol",
		"gpt-6-sol",
		"gpt-6-luna",
		"gpt-5.6-sol",
		"gpt-5.6-terra",
		"gpt-5.6-luna",
		"gpt-5.6",
	] as const) {
		if (modelNamesSlug(model, slug)) {
			return slug;
		}
	}
	return null;
}

/** Whether `model` is `slug` itself or `slug` behind a provider prefix (`provider/slug`, `provider.slug`). */
export function modelNamesSlug(model: string, slug: string): boolean {
	const normalized = model.trim().toLowerCase();
	const name = slug.toLowerCase();
	return normalized === name || normalized.endsWith(`.${name}`) || normalized.endsWith(`/${name}`);
}

/** The listed slug that `model` names; the longest one when a shorter slug also ends it. */
function listedSlug(model: string, models: readonly unknown[]): string | null {
	let found: string | null = null;
	for (const entry of models) {
		const slug = isRecord(entry) ? entry["slug"] : undefined;
		if (typeof slug !== "string" || slug === "" || !modelNamesSlug(model, slug)) continue;
		if (found === null || slug.length > found.length) found = slug;
	}
	return found;
}

function resolveAliasMetadata(models: readonly unknown[]): ModelMetadataResult {
	const aliasRows = matchingRows(models, "gpt-5.6");
	const explicitSolRows = matchingRows(models, "gpt-5.6-sol");
	if (aliasRows.length === 0 && explicitSolRows.length === 0) {
		return { state: "unavailable", reason: "model-not-found" };
	}
	if (aliasRows.length > 1 || explicitSolRows.length > 1) {
		return { state: "unavailable", reason: "malformed-metadata" };
	}
	const aliasRow = aliasRows[0];
	const explicitSolRow = explicitSolRows[0];
	const aliasContext = aliasRow === undefined ? undefined : positiveContextWindow(aliasRow);
	const explicitSolContext = explicitSolRow === undefined ? undefined : positiveContextWindow(explicitSolRow);
	if (aliasContext === null || explicitSolContext === null) {
		return { state: "unavailable", reason: "malformed-metadata" };
	}
	if (aliasContext !== undefined && explicitSolContext !== undefined && aliasContext !== explicitSolContext) {
		return { state: "unavailable", reason: "malformed-metadata" };
	}
	const contextWindow = aliasContext ?? explicitSolContext;
	if (contextWindow === undefined) {
		return { state: "unavailable", reason: "model-not-found" };
	}
	return {
		state: "available",
		metadata: { slug: "gpt-5.6", contextWindow },
	};
}

function matchingRows(models: readonly unknown[], slug: string): Record<string, unknown>[] {
	return models.filter((entry): entry is Record<string, unknown> => isRecord(entry) && entry["slug"] === slug);
}

function positiveContextWindow(entry: Readonly<Record<string, unknown>>): number | null {
	const contextWindow = entry["context_window"];
	return typeof contextWindow === "number" && Number.isFinite(contextWindow) && contextWindow > 0
		? contextWindow
		: null;
}

function readCatalogOnce(source: keyof typeof CATALOG_PROBES): string | null {
	const memoized = memoizedCatalogs.get(source);
	if (memoized !== undefined) {
		return memoized;
	}
	const catalog = readCatalog(source);
	memoizedCatalogs.set(source, catalog);
	return catalog;
}

function readCatalog(source: keyof typeof CATALOG_PROBES): string | null {
	const { args, timeout } = CATALOG_PROBES[source];
	let codex: ShellFreeCommand;
	try {
		codex = shellFreeCommand("codex", args);
	} catch {
		return null;
	}
	const result = spawnSync(codex.command, [...codex.args], {
		encoding: "utf8",
		timeout,
		// The list carries every model's instructions: 1 MB on Codex 0.180.
		maxBuffer: 64 * 1024 * 1024,
		stdio: ["ignore", "pipe", "ignore"],
	});
	return result.status === 0 && result.error === undefined ? result.stdout : null;
}

export interface ShellFreeCommand {
	readonly command: string;
	readonly args: readonly string[];
}

export interface ShellFreeOptions {
	readonly env?: NodeJS.ProcessEnv;
	readonly platform?: NodeJS.Platform;
	readonly exists?: (file: string) => boolean;
	readonly read?: (file: string) => string;
}

/**
 * How to spawn a user-installed CLI without a shell. On Windows npm installs Codex as a codex.cmd
 * shim, which Node refuses to spawn without a shell (CVE-2024-27980) and a bare "codex" never finds,
 * so the shim is unwrapped to the script or binary it launches; no argument passes through cmd.exe.
 */
export function shellFreeCommand(
	name: string,
	args: readonly string[],
	{
		env = process.env,
		platform = process.platform,
		exists = existsSync,
		read = (file) => readFileSync(file, "utf8"),
	}: ShellFreeOptions = {},
): ShellFreeCommand {
	if (platform !== "win32") return { command: name, args };
	const extensions = (env["PATHEXT"] || ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean);
	const found = (env["PATH"] ?? env["Path"] ?? "")
		.split(";")
		.filter(Boolean)
		.flatMap((dir) => extensions.map((ext) => win32.join(dir, name + ext)))
		.find((file) => exists(file));
	if (found === undefined) return { command: name, args };
	if (!/\.(?:cmd|bat)$/iu.test(found)) return { command: found, args };
	const target = [...read(found).matchAll(/"%~?dp0%?\\([^"\r\n]+)"\s+%\*/gu)].at(-1)?.[1];
	if (target === undefined) throw new Error(`${found} is not an npm shim; it cannot be run without a shell`);
	const resolved = win32.join(win32.dirname(found), target);
	return /\.[cm]?js$/iu.test(resolved)
		? { command: process.execPath, args: [resolved, ...args] }
		: { command: resolved, args };
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
