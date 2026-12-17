import { describe, expect, it } from "vitest";
import { runUserPromptSubmitHook } from "./codex-hook.js";
import { workflowGateLine } from "./workflow-gate.js";

const contextOf = (prompt: string): string => {
	const decision = runUserPromptSubmitHook({ hook_event_name: "UserPromptSubmit", prompt });
	return decision.kind === "inject" ? decision.stdout : "";
};

describe("X18: lit workflow / lit ultracode propose the multi-agent workflow and start it only after opt-in", () => {
	it("1. must never: `lit workflow <task>` proposes and asks; nothing is started this turn", () => {
		const line = workflowGateLine("lit workflow refactor the parser");
		expect(line).toContain("Propose");
		expect(line).toContain("Start this workflow? (yes / no)");
		expect(line).toMatch(/start no subagent/u);
		expect(contextOf("lit workflow refactor the parser")).toContain("Start this workflow? (yes / no)");
		expect(workflowGateLine("lit ultracode port the CLI to Rust")).not.toBe("");
		expect(workflowGateLine("lit run a workflow for the migration")).not.toBe("");
	});

	it("2. it never claims a start the host did not confirm", () => {
		expect(workflowGateLine("lit workflow refactor the parser")).toMatch(/only after spawn_agent returned/u);
	});

	it("3 and 5. a Codex without multi-agent tools is named, with the fallback", () => {
		expect(workflowGateLine("lit workflow refactor the parser")).toMatch(/multi_agent.*off.*normal planning/su);
	});

	it("4. a casual mention of workflow is an ordinary route", () => {
		expect(workflowGateLine("the CI workflow is broken, lit fix it")).toBe("");
		expect(workflowGateLine("lit fix the GitHub workflow file")).toBe("");
		expect(contextOf("the CI workflow is broken, lit fix it")).not.toContain("Start this workflow?");
		expect(workflowGateLine("> lit workflow quoted from a report")).toBe("");
	});
});
