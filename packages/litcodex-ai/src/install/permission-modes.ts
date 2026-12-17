// `install --permission-mode safe|balanced|yolo`. LitCodex writes no Codex permission setting for any mode: the
// sandbox and approval policy stay the user's own config.toml choice. The installer prints the Codex flags that start
// a session in the picked mode, so the mode changes only when the user starts Codex with them.

export const PERMISSION_MODES = ["safe", "balanced", "yolo"] as const;
export type PermissionMode = (typeof PERMISSION_MODES)[number];

const FLAGS: Readonly<Record<PermissionMode, string | null>> = {
	safe: null,
	balanced: "codex --sandbox workspace-write --ask-for-approval on-request",
	yolo: "codex --dangerously-bypass-approvals-and-sandbox (only inside a sandbox of your own)",
};

/** The one line the install prints for the picked mode. */
export function permissionModeLine(mode: PermissionMode): string {
	const flags = FLAGS[mode];
	return flags === null
		? "PERMISSIONS: safe; LitCodex writes no Codex permission setting and Codex keeps asking as it does now."
		: `PERMISSIONS: ${mode}; LitCodex writes no Codex permission setting. Start Codex in this mode with: ${flags}`;
}
