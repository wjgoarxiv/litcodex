// `litcodex update`: ask the registry now and install the newest stable LitCodex through the same updater the
// session-start update uses (backup, install, version and doctor check, rollback on failure). Unlike the automatic
// barrier after install or doctor, it runs without a terminal check because the user asked for it by name.
import { runForegroundAutoUpdate } from "./auto-update.js";

export const UPDATE_HELP =
	"litcodex update [--dry-run]\n  Check the npm registry now and install the newest LitCodex, rolling back if the new copy fails its check.\n";

export function updateCommand(
	args: readonly string[],
	io: {
		stdout: NodeJS.WritableStream;
		stderr: NodeJS.WritableStream;
		env: NodeJS.ProcessEnv;
		current: string;
		helperPath?: string;
		/** Runs after a successful update, in an interactive terminal: the one y/N offer of the extension pack. */
		afterUpdated?: () => Promise<void>;
	},
): number | Promise<number> {
	if (args.includes("--help") || args.includes("-h")) {
		io.stdout.write(UPDATE_HELP);
		return 0;
	}
	const unknown = args.find((token) => token !== "--dry-run");
	if (unknown !== undefined) {
		io.stderr.write(`litcodex update: unknown option "${unknown}". Nothing was changed.\n${UPDATE_HELP}`);
		return 64;
	}
	if (args.includes("--dry-run")) {
		io.stdout.write(
			`litcodex update (dry run: nothing was changed)\n  Ask the npm registry for the newest @litfamily/litcodex; when it is newer than ${io.current}, back up, install, check and keep it, or roll back.\n`,
		);
		return 0;
	}
	const receipt = runForegroundAutoUpdate({
		command: "update",
		argv: ["update"],
		exitCode: 0,
		stdinTty: false,
		stdoutTty: false,
		stderrTty: false,
		env: io.env,
		current: io.current,
		stderr: io.stderr,
		force: true,
		...(io.helperPath === undefined ? {} : { helperPath: io.helperPath }),
	});
	if (receipt === null) {
		io.stderr.write(
			"litcodex update: the updater is not in this install. Nothing was changed. Run litcodex doctor.\n",
		);
		return 3;
	}
	if (receipt.status === "updated") {
		io.stdout.write(
			`LitCodex ${io.current} → ${receipt.latestVersion ?? "latest"}; the new version starts in the next Codex session.\n`,
		);
		return io.afterUpdated === undefined ? 0 : io.afterUpdated().then(() => 0);
	}
	if (receipt.status === "up-to-date") {
		io.stdout.write(`LitCodex ${io.current} is the newest version.\n`);
		return 0;
	}
	if (receipt.status === "unknown-state") {
		io.stderr.write(
			`litcodex update: the install was left in an unknown state (${receipt.reason ?? "rollback failed"}). Run litcodex doctor before relying on LitCodex.\n`,
		);
		return 3;
	}
	io.stderr.write(
		`litcodex update: ${receipt.status} (${receipt.reason ?? "no reason given"}). Nothing was changed.\n`,
	);
	return 3;
}
