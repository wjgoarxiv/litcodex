// src/workflow-gate.ts — `lit workflow <task>` and `lit ultracode <task>` (X18).
//
// Codex's multi-agent feature is its `multi_agent_v1` subagents (and LitCodex's lit-team on top of them). These route
// words ask for it, so the prompt hook adds one line: propose the lanes and ask, start nothing until the user's yes,
// never claim a start the host did not confirm, and when this Codex has no spawn_agent tool, say so and fall back to
// normal planning. A casual "workflow" (the CI workflow, a GitHub workflow file) and quoted or relayed text get nothing.
import { maskRelayedText } from "./trigger.js";
const ROUTE = /(?:^|\s)lit\s+(?:workflow|ultracode)\b|(?:^|\s)lit\b[^\n]{0,40}\b(?:run|use|start)\s+(?:a|the)\s+(?:multi-agent\s+)?workflow\b|워크플로(?:우)?로\s*(?:돌려|진행|해)/iu;
export function workflowGateLine(prompt) {
    if (!ROUTE.test(maskRelayedText(String(prompt))))
        return "";
    return [
        "The user asked for a multi-agent workflow. Propose it first and start no subagent this turn: name each lane (a `multi_agent_v1` subagent with its agent role, or lit-team), what it waits for and how its result comes back, then end with `Start this workflow? (yes / no)`.",
        "Start it only on the user's next `yes`, and say it started only after spawn_agent returned an agent id.",
        "When this Codex has no spawn_agent tool, multi_agent is off here (`[features] multi_agent` in the Codex config): say so in one line and go on with normal planning and work in this session.",
    ].join(" ");
}
