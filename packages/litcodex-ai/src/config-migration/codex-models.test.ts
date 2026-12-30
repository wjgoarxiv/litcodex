import { afterEach, describe, expect, it } from "vitest";
import {
	acceptedModelIds,
	FALLBACK_CATALOG,
	learnModels,
	type ModelSource,
	modelDefinition,
	setModelSources,
} from "./catalog.js";
import { parseConfigMigrateArgs } from "./cli.js";
import { selectedModel, unsafeEffectiveRoute } from "./gpt56-policy.js";

afterEach(() => setModelSources([]));

/** One answer of `codex debug models`; `asked` counts how often it was read. */
function answer(...models: readonly unknown[]): { readonly source: ModelSource; asked: number } {
	const made = {
		asked: 0,
		source: () => {
			made.asked += 1;
			return JSON.stringify({ models });
		},
	};
	return made;
}

const row = (slug: unknown, efforts: readonly unknown[], over: Record<string, unknown> = {}) => ({
	slug,
	display_name: "ignored",
	visibility: "list",
	priority: 1,
	default_reasoning_level: "low",
	supported_reasoning_levels: efforts.map((effort) => ({ effort, description: "" })),
	...over,
});

describe("models and efforts from the installed Codex", () => {
	it("adds a model only Codex lists, and forgets it on reset", () => {
		setModelSources([answer(row("gpt-7-astra", ["low", "hyper"])).source]);
		expect(modelDefinition("gpt-7-astra")).toBeUndefined();
		expect(learnModels()).toBe(true);
		expect(learnModels()).toBe(false);
		expect(modelDefinition("gpt-7-astra")?.configurableEfforts).toEqual(["low", "hyper"]);
		expect(acceptedModelIds()).toContain("gpt-7-astra");
		expect(FALLBACK_CATALOG.models.some((model) => model.id === "gpt-7-astra")).toBe(false);
		setModelSources([]);
		expect(modelDefinition("gpt-7-astra")).toBeUndefined();
	});

	it("takes xhigh as the default effort when Codex lists it, else Codex's own default", () => {
		setModelSources([
			answer(
				row("gpt-7-a", ["low", "xhigh", "hyper"]),
				row("gpt-7-b", ["low", "hyper"], { default_reasoning_level: "hyper" }),
				row("gpt-7-c", ["low", "hyper"], { default_reasoning_level: "gone" }),
			).source,
		]);
		learnModels();
		expect(["a", "b", "c"].map((id) => modelDefinition(`gpt-7-${id}`)?.recommendedEffort)).toEqual([
			"xhigh",
			"hyper",
			"low",
		]);
	});

	it("joins the efforts of both lists for a model LitCodex knows, and keeps the recommended row first", () => {
		setModelSources([
			answer(row("gpt-6.3-astra", ["low", "medium", "high", "xhigh", "max", "ultra", "hyper"])).source,
		]);
		learnModels();
		const astra = modelDefinition("astra");
		expect(astra?.id).toBe("gpt-6.3-astra");
		expect(astra?.recommendedEffort).toBe("xhigh");
		expect(astra?.installerMenu.lead).toEqual(["xhigh", "low", "medium", "high", "max", "ultra", "hyper"]);
		expect(astra?.installerMenu.helper).toEqual(["low", "medium", "high", "xhigh", "max", "ultra", "hyper"]);
		// An effort Codex leaves out stays accepted: our list is still the fallback.
		setModelSources([answer(row("gpt-6.3-astra", ["low"])).source]);
		learnModels();
		expect(modelDefinition("astra")?.configurableEfforts).toEqual(["low", "medium", "high", "xhigh", "max"]);
	});

	it("does not widen a model whose efforts LitCodex limits on purpose", () => {
		const before = ["gpt-5.5", "gpt-5.6", "gpt-5.6-terra", "gpt-5.6-luna"].map((id) => modelDefinition(id));
		setModelSources([
			answer(...before.map((model) => row(model?.id, ["low", "medium", "high", "xhigh", "max", "ultra", "hyper"])))
				.source,
		]);
		learnModels();
		expect(before.map((model) => modelDefinition(model?.id))).toEqual(before);
		expect(unsafeEffectiveRoute({ model: "gpt-5.6-luna", model_reasoning_effort: "ultra" })).toMatch(/requires/);
	});

	it.each([
		["nothing", ""],
		["no JSON", "error: unknown command"],
		["another shape", '{"models":{"slug":"gpt-7-astra"}}'],
		["null", "null"],
	])("keeps our own list when Codex answers with %s", (_name, text) => {
		setModelSources([() => text]);
		expect(() => learnModels()).not.toThrow();
		expect(acceptedModelIds()).toEqual(FALLBACK_CATALOG.models.flatMap((model) => [model.id, ...model.aliases]));
	});

	it("skips bad, hidden and clashing rows and keeps the good ones", () => {
		setModelSources([
			answer(
				null,
				"gpt-7-text",
				row('gpt-7"\nmodel = "x', ["low"]),
				row("gpt-7-\u001b[31m", ["low"]),
				row("GPT-7", ["low"]),
				row("../gpt-7", ["low"]),
				row(`gpt-7-${"x".repeat(80)}`, ["low"]),
				row("gpt-7-none", []),
				row("gpt-7-broken", ['low"\n', 7, null]),
				row("gpt-7-levels", [], { supported_reasoning_levels: "low" }),
				row("gpt-7-hidden", ["low"], { visibility: "hide" }),
				row("astra", ["low"]),
				row("gpt-7-good", ["low", 'bad"', "low", "hyper"]),
				row("gpt-7-good", ["max"]),
			).source,
		]);
		learnModels();
		const shipped = FALLBACK_CATALOG.models.flatMap((model) => [model.id, ...model.aliases]);
		expect(acceptedModelIds().filter((id) => !shipped.includes(id))).toEqual(["gpt-7-good"]);
		expect(modelDefinition("gpt-7-good")?.configurableEfforts).toEqual(["low", "hyper"]);
	});

	it("reads one list at a time, and only while our own list has no answer", () => {
		const bundled = answer(row("gpt-7-astra", ["low"]));
		const live = answer(row("gpt-7-astra", ["low", "hyper"]), row("gpt-8-astra", ["xhigh"]));
		setModelSources([bundled.source, live.source]);
		parseConfigMigrateArgs(["--model", "gpt-6.2-sol", "--effort", "ultra"]);
		expect([bundled.asked, live.asked]).toEqual([0, 0]);
		parseConfigMigrateArgs(["--model", "gpt-7-astra", "--effort", "low"]);
		expect([bundled.asked, live.asked]).toEqual([1, 0]);
		expect(parseConfigMigrateArgs(["--model", "gpt-7-astra", "--effort", "hyper"]).effort).toBe("hyper");
		expect(parseConfigMigrateArgs(["--model", "gpt-8-astra"])).toMatchObject({
			model: "gpt-8-astra",
			effort: "xhigh",
		});
		expect(() => parseConfigMigrateArgs(["--model", "gpt-9"])).toThrow(/gpt-8-astra.*update Codex/i);
		expect([bundled.asked, live.asked]).toEqual([1, 1]);
	});

	it("asks before it calls a GPT-6 effort unsafe, and still refuses one Codex does not list", () => {
		setModelSources([answer(row("gpt-6.3-astra", ["low", "ultra"]), row("gpt-6-luna", ["low", "max"])).source]);
		expect(unsafeEffectiveRoute({ model: "gpt-6.3-astra", model_reasoning_effort: "ultra" })).toBeNull();
		expect(unsafeEffectiveRoute({ model: "gpt-6-luna", model_reasoning_effort: "ultra" })).toMatch(/requires/);
		expect(selectedModel("gpt-6.3-astra", "ultra")).toEqual({
			model: "gpt-6.3-astra",
			model_reasoning_effort: "ultra",
		});
		setModelSources([]);
		expect(unsafeEffectiveRoute({ model: "gpt-6.3-astra", model_reasoning_effort: "ultra" })).toMatch(/requires/);
	});
});
