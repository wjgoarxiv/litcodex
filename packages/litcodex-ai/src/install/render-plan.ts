// M12 / T17 — dry-run plan renderer (S12 §render-plan.ts).
//
// `renderInstallPlan` is the exact stdout text for `install --dry-run`: a fixed LitCodex header,
// numbered step titles in execution order, and the planned agent routes. No exec-wrapper line,
// no legacy token, no trailing blank line (the caller appends the final "\n").

import { desiredAgentRoutes, NATIVE_DEFAULT_AGENT_FILE } from "./agent-routing.js";
import type { InstallOptions, InstallStep } from "./types.js";

export const INSTALL_PLAN_HEADER = "litcodex install plan (Codex)" as const;

/** `chosen` names the helper route of this run; without it the default route is shown. */
export function renderInstallPlan(
	steps: readonly InstallStep[],
	chosen?: Pick<InstallOptions, "subagentModel" | "subagentEffort">,
): string {
	const routes = desiredAgentRoutes().map((route) =>
		chosen === undefined || route.file !== NATIVE_DEFAULT_AGENT_FILE
			? route
			: { ...route, model: chosen.subagentModel, effort: chosen.subagentEffort },
	);
	const lines = [
		INSTALL_PLAN_HEADER,
		...steps.map((step, i) => `${i + 1}. ${step.title}`),
		"Agent routes (model/effort):",
		...routes.map((route) => `  - ${route.role}=${route.model}/${route.effort}`),
	];
	return lines.join("\n");
}
