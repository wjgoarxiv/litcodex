// src/lit-adhd-content.test.ts — lit-adhd content and enrollment invariants.
//
// Guards the installed skill, its references and the neighbouring skills against a placeholder rewrite or an orphaned
// route. The status words are read by now-question.ts and answered by now-route.ts; the skill body loads on demand.

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nowOutput } from "./now-route.js";
import { ROUTE_HEADS } from "./route-heads.js";

const read = (relative: string): string => readFileSync(new URL(relative, import.meta.url), "utf8");

const skill = read("../../../skills/lit-adhd/SKILL.md");
const answer = read("../../../skills/lit-adhd/references/lit-now.md");
const metadata = read("../../../skills/lit-adhd/agents/openai.yaml");
const loopSkill = read("../../../skills/lit-loop/SKILL.md");
const startWorkSkill = read("../../../skills/start-work/SKILL.md");
const flat = (text: string): string => text.replace(/\s+/gu, " ");
const words = (text: string): number => text.trim().split(/\s+/u).length;

describe("lit-adhd skill", () => {
	it("stays a dense workflow rather than a placeholder", () => {
		expect(words(skill)).toBeGreaterThanOrEqual(1_800);
	});

	it("declares its frontmatter, the one banner name, its alias and explicit-only invocation", () => {
		expect(skill).toMatch(/^name:\s*lit-adhd\s*$/mu);
		expect(skill).toContain("🔥 **LIT IGNITED · lit-now** 🔥");
		expect(skill).not.toContain("LIT IGNITED · lit-adhd");
		expect(skill).toContain('skill_name: "lit-adhd"');
		expect(skill).toContain("lit-rewind");
		expect(metadata).toContain('default_prompt: "Use $litcodex:lit-adhd');
		expect(metadata).toMatch(/allow_implicit_invocation:\s*false/u);
	});

	it("keeps the read-only boundary, the collector and the no-guess rule", () => {
		expect(skill).toContain("rewind <--card|--detail> --lang <ko|en>");
		expect(skill).toContain("BLOCKED:");
		expect(skill).toContain("READ-ONLY");
		expect(flat(skill)).toMatch(/does not start the next step itself/u);
		expect(flat(skill)).toMatch(/Never a guess, never an estimate/u);
		expect(flat(skill)).toContain("lit approve");
	});

	it("keeps its references, and each one is named by the skill", () => {
		const folder = new URL("../../../skills/lit-adhd/references/", import.meta.url);
		const files = ["card-examples.md", "lit-now.md", "status-taxonomy.md"];
		expect(readdirSync(folder).sort()).toEqual(files);
		for (const file of files) expect(skill).toContain(`references/${file}`);
	});

	it("gives every status word one meaning and knows no recap view", () => {
		for (const word of ["lit now", "lit 지금", "lit 현황", "lit 어디까지", "lit adhd", "lit rewind"])
			expect(skill).toContain(`\`${word}\``);
		for (const text of [skill, metadata, answer]) expect(text).not.toMatch(/recap|리캡/iu);
	});

	it("keeps host and source vocabulary out of the shipped text", () => {
		const shipped = [
			skill,
			answer,
			read("../../../skills/lit-adhd/references/card-examples.md"),
			read("../../../skills/lit-adhd/references/status-taxonomy.md"),
		].join("\n");
		for (const banned of ["CLAUDE_PLUGIN_ROOT", ".litclaude", "Claude Code", "LitClaude", "herdr", "claude -p"]) {
			expect(shipped).not.toContain(banned);
		}
	});
});

describe("lit-adhd is reachable from its own repo surfaces", () => {
	it("is answered by the status matcher, while the size-budgeted lit-loop head stays unchanged", () => {
		expect(nowOutput("lit adhd", null, {})).toContain("LIT IGNITED · lit-now");
		expect(ROUTE_HEADS["lit-loop"]).not.toMatch(/lit-adhd|lit now/u);
	});

	it("is named by the lit-loop skill, with lit continue and go", () => {
		expect(flat(loopSkill)).toMatch(/lit continue/u);
		expect(loopSkill).toContain("lit now");
		expect(flat(loopSkill)).toMatch(/workflow stack/u);
	});

	it("defers a boundary answer to start-work", () => {
		expect(startWorkSkill).toContain("lit approve");
		expect(startWorkSkill).toContain("lit deny");
		expect(flat(startWorkSkill)).toMatch(/`go` after a `lit-adhd` brief never approves a parked step/u);
	});
});
