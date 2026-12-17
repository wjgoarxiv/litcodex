import { describe, expect, it } from "vitest";
import { dispatch } from "../cli.js";
import { InstallError } from "./errors.js";
import { parseInstallOptions } from "./install-options.js";
import { PERMISSION_MODES, permissionModeLine } from "./permission-modes.js";

const context = { env: { CODEX_HOME: "/tmp/litcodex-permission-test/.codex" }, repoRoot: "/tmp" };

describe("C14: install permission modes safe, balanced and yolo", () => {
	it("no flag leaves the mode unset: nothing is picked for the user, even with --yes", () => {
		expect(parseInstallOptions(["--yes"], context).permissionMode).toBeUndefined();
	});

	it("each named mode parses, and its line names the Codex flag and says no setting was written", () => {
		for (const mode of PERMISSION_MODES) {
			expect(parseInstallOptions(["--permission-mode", mode], context).permissionMode).toBe(mode);
		}
		expect(permissionModeLine("safe")).toContain("no Codex permission setting");
		expect(permissionModeLine("balanced")).toContain("codex --sandbox workspace-write --ask-for-approval on-request");
		expect(permissionModeLine("yolo")).toContain("--dangerously-bypass-approvals-and-sandbox");
		for (const mode of PERMISSION_MODES) expect(permissionModeLine(mode)).toContain("writes no");
	});

	it("an unknown mode is a bad flag that stops before anything is written", () => {
		expect(() => parseInstallOptions(["--permission-mode", "turbo"], context)).toThrow(InstallError);
		expect(() => parseInstallOptions(["--permission-mode"], context)).toThrow(InstallError);
	});

	it("the flag is in --help", () => {
		expect(dispatch(["--help"]).stdout).toContain("--permission-mode <safe|balanced|yolo>");
	});
});
