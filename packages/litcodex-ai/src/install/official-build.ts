// X40 — name the official build from this package's own manifest, offline.
//
// Doctor prints one `OFFICIAL_BUILD` line naming the package and repository this copy claims to be.
// A copy that names another package, or another (or no) repository, adds an `OFFICIAL_BUILD_WARNING`
// so a renamed or forked install cannot pass as the official one by silence.

import { createRequire } from "node:module";

export const OFFICIAL_PACKAGE_NAME = "@litfamily/litcodex" as const;
export const OFFICIAL_REPOSITORY = "wjgoarxiv/litcodex" as const;

export interface OfficialBuild {
	readonly name: string;
	readonly repository: string;
	readonly line: string;
	readonly warning: string | null;
}

function repositoryOf(value: unknown): string {
	let raw = "";
	if (typeof value === "string") {
		raw = value;
	} else if (typeof value === "object" && value !== null) {
		const url = (value as { url?: unknown }).url;
		if (typeof url === "string") raw = url;
	}
	return raw
		.trim()
		.replace(/^git\+/u, "")
		.replace(/^github:/u, "")
		.replace(/^[^@\s/:]+@github\.com:/u, "")
		.replace(/^ssh:\/\/(?:[^@/]+@)?github\.com\//u, "")
		.replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//u, "")
		.replace(/\.git$/u, "")
		.replace(/\/+$/u, "")
		.trim();
}

export function officialBuild(pkg: { readonly name?: unknown; readonly repository?: unknown }): OfficialBuild {
	const name = typeof pkg.name === "string" && pkg.name.trim() !== "" ? pkg.name.trim() : "<unnamed>";
	const repository = repositoryOf(pkg.repository);
	const line = `OFFICIAL_BUILD ${name} (${repository === "" ? "no repository" : repository})`;
	const warning =
		name === OFFICIAL_PACKAGE_NAME && repository === OFFICIAL_REPOSITORY
			? null
			: `OFFICIAL_BUILD_WARNING: this copy names itself ${name} (${repository === "" ? "no repository" : repository}), not the official ${OFFICIAL_PACKAGE_NAME} (${OFFICIAL_REPOSITORY}). Reinstall the official package to be sure what is running.`;
	return { name, repository, line, warning };
}

/**
 * The running package's own identity, read from the manifest beside this build. A manifest that
 * cannot be read or parsed warns (`officialBuild({})`) instead of throwing into doctor.
 */
export function runningOfficialBuild(
	readManifest: () => { readonly name?: unknown; readonly repository?: unknown } = () =>
		createRequire(import.meta.url)("../../package.json") as { name?: unknown; repository?: unknown },
): OfficialBuild {
	try {
		return officialBuild(readManifest());
	} catch {
		return officialBuild({});
	}
}
