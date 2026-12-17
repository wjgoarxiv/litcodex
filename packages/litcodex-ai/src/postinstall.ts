// X41 — a global npm install prints the one install line and sets nothing up by itself.
//
// The line is the whole message: registering the plugin is the installer's job, run by the user.
// `LITCODEX_POSTINSTALL_SKIP=1` or `LITCODEX_AUTO_INSTALL=0` prints nothing. The node-pty helper
// under this package's own node_modules gets its execute bit back either way (see below).

import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ensurePtyHelperExecutable } from "./pty-helper.js";

// The same install line the agent guide prints; spelled out here because this script must not pull
// the installer's module graph into a bare global install.
export const POSTINSTALL_LINE = "npx --yes @litfamily/litcodex@latest install";

function skipped(env: NodeJS.ProcessEnv): boolean {
	return env["LITCODEX_POSTINSTALL_SKIP"] === "1" || env["LITCODEX_AUTO_INSTALL"] === "0";
}

function main(): void {
	if (process.env["npm_config_global"] !== "true") return;
	if (skipped(process.env)) return;
	process.stdout.write(`${POSTINSTALL_LINE}\n`);
}

try {
	const installedAt = fileURLToPath(new URL("..", import.meta.url));
	ensurePtyHelperExecutable(join(installedAt, "node_modules", "node-pty"), process.platform, installedAt);
} catch {
	// Never fail npm install; without the helper `litcodex run` names it in its note.
}

try {
	main();
} catch {
	// Never fail npm install.
}
