// M12 / T17 — installer shared types (S12 §Public-contract types.ts).
//
// Pure type declarations only. The installer is self-contained: the ONLY child process it ever
// spawns is `codex`; no exec-wrapper, no forwarder. `--dry-run` performs zero spawns and zero writes.

/** Parsed, typed install options (parse-don't-validate boundary out of argv). */
export interface InstallOptions {
	readonly dryRun: boolean;
	readonly noTui: boolean;
	readonly autonomous: boolean;
	readonly force: boolean;
	readonly json: boolean;
	readonly yes: boolean;
	readonly noAgentFile: boolean;
	readonly profile: import("../config-migration/gpt56-policy.js").Gpt56Profile;
	/** Explicit lead model id (e.g. "gpt-5.6-sol", "gpt-5.6", "gpt-5.6-luna"). */
	readonly leadModel: string;
	readonly effort: import("../config-migration/gpt56-policy.js").ReasoningEffort;
	/** Selected helper route (Codex 0.144.0 has no global helper-default key). */
	readonly subagentModel: string;
	readonly subagentEffort: import("../config-migration/gpt56-policy.js").ReasoningEffort;
	readonly style?: string;
	/** Add the icon font when none is here. */
	readonly round?: boolean;
	/** The pill ends to save; a run without it keeps the saved choice. */
	readonly glyphs?: import("@litcodex/lit-loop/dist/glyph-choice.js").GlyphChoice;
	/** Turn the LIT sunset footer on without asking. */
	readonly sunsetFooter?: boolean;
	/** The default percent of the context window for the automatic handoff, or off, for every project. */
	readonly autoHandoff?: number | "off";
	/** The permission mode the user named; never set for them. LitCodex prints its Codex flags and writes nothing. */
	readonly permissionMode?: import("./permission-modes.js").PermissionMode;
	readonly reconfigure: boolean;
	/** Resolved absolute Codex home (never relative). */
	readonly codexHome: string;
	/** Stable local marketplace path, or an explicit developer `--repo` override. */
	readonly repoUrl: string;
	/** Absolute repo root used to resolve the bundled marketplace metadata / hooks. */
	readonly repoRoot: string;
}

export type InstallStepKind =
	| "marketplace-add"
	| "plugin-add"
	| "hooks-register"
	| "agents-install"
	| "config-update"
	| "verify";

export interface InstallStep {
	readonly kind: InstallStepKind;
	/** Human one-line label (LitCodex-native; no legacy tokens). */
	readonly title: string;
	/** argv to spawn (always `codex …`), or null for an in-process step. */
	readonly command: readonly string[] | null;
	/** True when a prior identical state makes this a probe-gated no-op. */
	readonly skippable: boolean;
}

export type InstallStepStatus = "ok" | "skipped" | "failed";

export type InstallPreflightStage = "host-capabilities" | "config-dry-run" | "marketplace-payload";

export interface InstallPreflightResult {
	readonly stage: InstallPreflightStage;
	readonly status: Exclude<InstallStepStatus, "failed">;
	readonly detail: string;
}

export interface InstallStepResult {
	readonly kind: InstallStepKind;
	readonly status: InstallStepStatus;
	readonly detail: string;
	/** Clean child-process lines captured for decorated, post-spinner receipts. */
	readonly receipts?: readonly string[];
	readonly agentRoutes?: readonly AgentRoute[];
}

export interface AgentRoute {
	readonly file: string;
	readonly role: string;
	readonly model: string;
	readonly effort: string;
}

export interface AgentRoutingReport {
	readonly healthy: boolean;
	readonly issues: readonly string[];
	readonly desiredConfig: string;
	readonly installedTomls: string;
	/** Safe user-owned route differences retained during an ordinary reinstall. */
	readonly preservedRoutes: string;
	readonly spawnOverride: string;
	readonly effectiveChild: string;
}

export interface InstallResult {
	readonly ok: boolean;
	readonly steps: readonly InstallStepResult[];
	readonly codexHome: string;
	readonly capabilities?: import("./host-capabilities.js").HostCapabilities;
}

export interface DoctorReport {
	readonly ok: boolean;
	/** Present only for the short check an automatic update runs right after its own install. */
	readonly scope?: "post-install";
	readonly marketplaceRegistered: boolean;
	readonly pluginInstalled: boolean;
	readonly hooksWired: boolean;
	readonly configManaged: boolean;
	readonly effectiveConfig: EffectiveConfigReport;
	readonly agentRouting: AgentRoutingReport;
	readonly codexBinaryFound: boolean;
	readonly agentsInstalled: boolean;
	readonly skillCatalogComplete: boolean;
	readonly missingSkillIds: readonly string[];
	readonly missingSkillResourcePaths: readonly string[];
	/** `off` when the stored switch is off, else the global AGENTS.md section state. */
	readonly agentFile: string;
	/** `keep` or `off`: whether the block asks the model not to add AI attribution. */
	readonly attribution: string;
	readonly handoffInstalled: boolean;
	readonly capabilities: import("./host-capabilities.js").HostCapabilities;
	readonly issues: readonly string[];
	readonly warnings: readonly string[];
	/** Read-only foreground update barrier state; the updater owns the receipt/journal files. */
	readonly autoUpdate?: AutoUpdateDoctorReport;
	/** Approval recorded in Codex for every LitCodex hook; absent when the hooks file or config cannot be read. */
	readonly hooksApproval?: HooksApproval;
	/** Opt-in automatic handoff: off by default; the percent comes from the user. */
	readonly autoHandoff?: AutoHandoffDoctorReport;
	/** Built-in Codex status line / terminal title snippet; null when the config already sets both. */
	readonly tuiSuggestion?: TuiSuggestion | null;
	/** The LIT card MCP server: present in the installed plugin or not. Read-only; never touches `[features]`. */
	readonly statusCard?: { readonly serverInstalled: boolean };
	/** What this copy calls itself (X40): the OFFICIAL_BUILD line and any warning. */
	readonly officialBuild?: import("./official-build.js").OfficialBuild;
}

export type TuiSuggestionKey = "status_line" | "terminal_title";

export interface TuiSuggestion {
	readonly missing: readonly TuiSuggestionKey[];
	/** Where the snippet goes: a new `[tui]` table, under the existing one, or as root `tui.` keys. */
	readonly placement: "new-table" | "existing-table" | "root-dotted";
	readonly configPath: string;
	readonly snippet: string;
}

export interface AutoHandoffDoctorReport {
	readonly state: "on" | "off";
	readonly percent: number | null;
	readonly source: "default" | "user" | "command" | "environment";
	/** Who compacts once the handoff is saved; null while off. */
	readonly compaction: "codex-after-handoff-turn" | "run-compact" | null;
	readonly warnings: readonly string[];
}

export interface AutoUpdateDoctorReport {
	readonly enabled: boolean;
	readonly status: string | null;
	readonly receiptPath: string;
	readonly detail: string;
	/** One thing the user can do about the recorded state; absent when nothing is needed. */
	readonly remedy?: string;
	/** Whether Codex has an approval recorded for the SessionStart updater hook; absent when unknown. */
	readonly hookReview?: AutoUpdateHookReview;
}

export type AutoUpdateHookReview = "approved" | "not-approved" | "turned-off";

/** How many of the plugin's hooks Codex has an approval recorded for; it cannot say whether a recorded hash still matches. */
export interface HooksApproval {
	readonly expected: number;
	/** Hooks with a `trusted_hash` line in Codex's config: a stale hash counts too, so this is not "approved now". */
	readonly recorded: number;
	readonly missing: number;
	readonly turnedOff: number;
}

export interface EffectiveConfigReport {
	readonly state: "applied" | "preserved" | "unavailable";
	readonly detail: string;
}
