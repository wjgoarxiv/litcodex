import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { resetModelMetadataCacheForTests, resolveModelMetadata } from "../src/model-metadata.js";
import { withPostCompactBudget } from "../src/post-compact-budget.js";
import type { PiRulesConfig } from "../src/rules/types.js";

const tempDirectories: string[] = [];
const CONFIG: PiRulesConfig = {
	disabled: false,
	mode: "both",
	maxRuleChars: 30_000,
	maxResultChars: 50_000,
	postCompactMaxRuleChars: 12_000,
	postCompactMaxResultChars: 20_000,
	dynamicMaxRuleChars: 4_000,
	dynamicMaxResultChars: 10_000,
	promptMaxRuleChars: 6_000,
	promptMaxResultChars: 16_000,
	enabledSources: "auto",
};

afterEach(() => {
	vi.unstubAllEnvs();
	resetModelMetadataCacheForTests();
	for (const directory of tempDirectories.splice(0)) {
		rmSync(directory, { recursive: true, force: true });
	}
});

describe("post-compact context budget", () => {
	it("#given alias-only structured metadata #when public alias resolves #then uses the exact alias row", () => {
		expect(resolveModelMetadata("gpt-5.6", '{"models":[{"slug":"gpt-5.6","context_window":372000}]}')).toEqual({
			state: "available",
			metadata: { slug: "gpt-5.6", contextWindow: 372_000 },
		});
	});

	it("#given explicit-Sol-only structured metadata #when public alias resolves #then accepts it as alias evidence", () => {
		expect(resolveModelMetadata("gpt-5.6", '{"models":[{"slug":"gpt-5.6-sol","context_window":372000}]}')).toEqual({
			state: "available",
			metadata: { slug: "gpt-5.6", contextWindow: 372_000 },
		});
	});

	it.each([
		[
			"conflicting positive rows",
			'{"models":[{"slug":"gpt-5.6","context_window":372000},{"slug":"gpt-5.6-sol","context_window":400000}]}',
		],
		[
			"malformed alias with positive explicit Sol",
			'{"models":[{"slug":"gpt-5.6","context_window":"bad"},{"slug":"gpt-5.6-sol","context_window":372000}]}',
		],
		[
			"positive alias with malformed explicit Sol",
			'{"models":[{"slug":"gpt-5.6","context_window":372000},{"slug":"gpt-5.6-sol","context_window":0}]}',
		],
	])("#given %s #when public alias resolves #then fails closed", (_label, catalog) => {
		expect(resolveModelMetadata("gpt-5.6", catalog)).toEqual({ state: "unavailable", reason: "malformed-metadata" });
	});

	it("#given both equivalent positive rows #when public alias resolves #then prefers the exact alias row", () => {
		const catalog =
			'{"models":[{"slug":"gpt-5.6-sol","context_window":372000},{"slug":"gpt-5.6","context_window":372000}]}';
		expect(resolveModelMetadata("gpt-5.6", catalog)).toEqual({
			state: "available",
			metadata: { slug: "gpt-5.6", contextWindow: 372_000 },
		});
	});

	it.each(["openai/gpt-5.6-sol", "openai.gpt-5.6-terra"])(
		"#given provider-qualified existing form %s #when resolved #then retains terminal-slug behavior",
		(model) => {
			const slug = model.endsWith("terra") ? "gpt-5.6-terra" : "gpt-5.6-sol";
			expect(resolveModelMetadata(model, `{"models":[{"slug":"${slug}","context_window":372000}]}`)).toEqual({
				state: "available",
				metadata: { slug, contextWindow: 372_000 },
			});
		},
	);

	it.each(["gpt-6.1-sol", "gpt-6-sol", "openai/gpt-6.1-sol"])(
		"#given GPT-6 Sol form %s #when resolved #then its terminal slug is managed",
		(model) => {
			const slug = model.endsWith("gpt-6.1-sol") ? "gpt-6.1-sol" : "gpt-6-sol";
			expect(resolveModelMetadata(model, `{"models":[{"slug":"${slug}","context_window":372000}]}`)).toEqual({
				state: "available",
				metadata: { slug, contextWindow: 372_000 },
			});
		},
	);

	it.each([
		["gpt-6.3-astra", "gpt-6.3-astra", 1_050_000],
		["openai/gpt-6.3-astra", "gpt-6.3-astra", 1_050_000],
		["gpt-6.2-sol", "gpt-6.2-sol", 500_000],
		["openai/gpt-6.2-sol", "gpt-6.2-sol", 500_000],
		["gpt-6.2-astra", "gpt-6.2-astra", 272_000],
		["gpt-6-astra", "gpt-6-astra", 272_000],
	] as const)(
		"#given GPT-6.2/6.3 era form %s #when resolved #then it reads the host context window for %s",
		(model, slug, contextWindow) => {
			const catalog = JSON.stringify({
				models: [
					{ slug: "gpt-6.3-astra", context_window: 1_050_000 },
					{ slug: "gpt-6.2-sol", context_window: 500_000 },
					{ slug: "gpt-6.2-astra", context_window: 272_000 },
					{ slug: "gpt-6-astra", context_window: 272_000 },
				],
			});
			expect(resolveModelMetadata(model, catalog)).toEqual({
				state: "available",
				metadata: { slug, contextWindow },
			});
		},
	);

	it("#given build-owned rules dist #when the focused suite starts #then generated metadata runtime enrolls the alias", () => {
		const built = readFileSync(new URL("../dist/model-metadata.js", import.meta.url), "utf8");
		expect(built).toContain('"gpt-5.6"');
	});
	it("#given malformed SOL metadata #when resolved #then it returns an explicit unavailable result", () => {
		// given / when
		const result = resolveModelMetadata("gpt-5.6-sol", '{"models":[{"slug":"gpt-5.6-sol"}]}');

		// then
		expect(result).toEqual({ state: "unavailable", reason: "malformed-metadata" });
	});

	it("#given a false-positive GPT-5.60 name #when resolved #then it is not classified as SOL or TERRA", () => {
		// given / when
		const result = resolveModelMetadata("gpt-5.60", '{"models":[]}');

		// then
		expect(result).toEqual({ state: "unavailable", reason: "model-not-found" });
	});

	it.each(["gpt-7-astra", "openai/gpt-7-astra", "openai.gpt-7-astra", " GPT-7-Astra "])(
		"#given %s, which only Codex's list names #when resolved #then it reads the listed context window",
		(model) => {
			const catalog = '{"models":[{"slug":"gpt-7-astra","context_window":640000}]}';
			expect(resolveModelMetadata(model, catalog)).toEqual({
				state: "available",
				metadata: { slug: "gpt-7-astra", contextWindow: 640_000 },
			});
		},
	);

	it.each(["gpt-7-astra-mini", "gpt-7", "my-gpt-7-astra", "gpt-7-astra/other", ""])(
		"#given %j beside a listed gpt-7-astra #when resolved #then it is not taken for that model",
		(model) => {
			const catalog = '{"models":[{"slug":"gpt-7-astra","context_window":640000},{"slug":"","context_window":1}]}';
			expect(resolveModelMetadata(model, catalog)).toEqual({ state: "unavailable", reason: "model-not-found" });
		},
	);

	it("#given two listed names that both end the model #when resolved #then the longer one wins", () => {
		const catalog =
			'{"models":[{"slug":"astra","context_window":1000000},{"slug":"lab.astra","context_window":300000}]}';
		expect(resolveModelMetadata("openai/lab.astra", catalog)).toEqual({
			state: "available",
			metadata: { slug: "lab.astra", contextWindow: 300_000 },
		});
	});

	it("#given known model near its context window #when resolving post-compact budget #then shrinks projected rule injection", () => {
		// given
		const transcriptPath = writeCompactedTranscript("A".repeat(760_000));

		// when
		const budget = withPostCompactBudget(CONFIG, { model: "gpt-5.5", transcriptPath });

		// then
		expect(budget.maxResultChars).toBeLessThan(1_000);
		expect(budget.maxRuleChars).toBeLessThanOrEqual(budget.maxResultChars);
	});

	it("#given unknown model near its context window #when resolving post-compact budget #then shrinks projected rule injection conservatively", () => {
		// given
		const transcriptPath = writeCompactedTranscript("A".repeat(760_000));

		// when
		const budget = withPostCompactBudget(CONFIG, { model: "unknown-model", transcriptPath, modelMetadata: null });

		// then
		expect(budget.maxResultChars).toBeLessThan(1_000);
		expect(budget.maxRuleChars).toBeLessThanOrEqual(budget.maxResultChars);
	});

	it("#given known roomy model #when resolving post-compact budget #then keeps configured post-compact cap", () => {
		// given
		const transcriptPath = writeCompactedTranscript("small compacted summary");

		// when
		const budget = withPostCompactBudget(CONFIG, { model: "openai.gpt-5.5", transcriptPath });

		// then
		expect(budget.maxRuleChars).toBe(CONFIG.postCompactMaxRuleChars);
		expect(budget.maxResultChars).toBe(CONFIG.postCompactMaxResultChars);
	});

	it("#given a long session before the last compaction #when resolving post-compact budget #then only what follows it counts", () => {
		// given
		const transcriptPath = writeCompactedTranscript("small compacted summary");
		const old = `${JSON.stringify({ type: "message", payload: { content: `Context compacted. ${"A".repeat(2_000_000)}` } })}\n`;
		writeFileSync(transcriptPath, old + readFileSync(transcriptPath, "utf8"));

		// when
		const budget = withPostCompactBudget(CONFIG, { model: "gpt-5.5", transcriptPath });

		// then
		expect(budget.maxResultChars).toBe(CONFIG.postCompactMaxResultChars);

		// and when the work after the compaction is long, it does count
		writeFileSync(
			transcriptPath,
			`${readFileSync(transcriptPath, "utf8")}${JSON.stringify({ type: "response_item", payload: { text: "B".repeat(760_000) } })}\n`,
		);
		expect(withPostCompactBudget(CONFIG, { model: "gpt-5.5", transcriptPath }).maxResultChars).toBeLessThan(1_000);
	});

	it("#given pure GPT-5.4 model near the fallback context window #when resolving post-compact budget #then treats it as non-preset metadata", () => {
		// given
		const transcriptPath = writeCompactedTranscript("A".repeat(600_000));

		// when
		const budget = withPostCompactBudget(CONFIG, { model: "gpt-5.4", transcriptPath, modelMetadata: null });

		// then
		expect(budget.maxResultChars).toBeLessThan(1_000);
		expect(budget.maxRuleChars).toBeLessThanOrEqual(budget.maxResultChars);
	});

	it("#given context pressure marker after compaction #when resolving post-compact budget #then shrinks projected rule injection", () => {
		// given
		const transcriptPath = writeCompactedPressureTranscript("small compacted summary");

		// when
		const budget = withPostCompactBudget(CONFIG, { model: "gpt-5.5", transcriptPath });

		// then
		expect(budget.maxResultChars).toBeLessThan(1_000);
		expect(budget.maxRuleChars).toBeLessThanOrEqual(budget.maxResultChars);
	});

	it("#given Codex canonical context-window marker after compaction #when resolving post-compact budget #then shrinks projected rule injection", () => {
		// given
		const transcriptPath = writeCompactedCodexContextWindowTranscript("small compacted summary");

		// when
		const budget = withPostCompactBudget(CONFIG, { model: "gpt-5.5", transcriptPath });

		// then
		expect(budget.maxResultChars).toBeLessThan(1_000);
		expect(budget.maxRuleChars).toBeLessThanOrEqual(budget.maxResultChars);
	});

	it.each(["gpt-5.6", "gpt-5.6-sol", "gpt-5.6-terra", "openai/gpt-5.6-sol"])(
		"#given %s without authoritative metadata #when resolving post-compact budget #then uses only the minimum guide",
		(model) => {
			// given
			const transcriptPath = writeCompactedTranscript("A".repeat(100_000));

			// when
			const budget = withPostCompactBudget(CONFIG, { model, transcriptPath, modelMetadata: null });

			// then
			expect(budget.maxResultChars).toBe(500);
			expect(budget.maxRuleChars).toBe(500);
		},
	);

	it.each(["gpt-5.6", "gpt-5.6-sol", "gpt-5.6-terra", "openai/gpt-5.6-terra"])(
		"#given %s with structured 372K metadata #when resolving post-compact budget #then avoids the legacy fallback",
		(model) => {
			// given
			const transcriptPath = writeCompactedTranscript("A".repeat(700_000));

			// when
			const budget = withPostCompactBudget(CONFIG, {
				model,
				transcriptPath,
				modelMetadata: {
					slug: model.endsWith("gpt-5.6-terra")
						? "gpt-5.6-terra"
						: model.endsWith("gpt-5.6-sol")
							? "gpt-5.6-sol"
							: "gpt-5.6",
					contextWindow: 372_000,
				},
			});

			// then
			expect(budget.maxResultChars).toBe(CONFIG.postCompactMaxResultChars);
			expect(budget.maxRuleChars).toBe(CONFIG.postCompactMaxRuleChars);
		},
	);

	describe.skipIf(process.platform === "win32")("with the model list of the installed Codex", () => {
		it("#given a new model Codex lists #when resolving post-compact budget #then its own context window counts", () => {
			fakeCodex({ live: [{ slug: "gpt-7-astra", context_window: 640_000 }] });
			const transcriptPath = writeCompactedTranscript("A".repeat(700_000));

			const budget = withPostCompactBudget(CONFIG, { model: "openai/gpt-7-astra", transcriptPath });

			expect(budget.maxResultChars).toBe(CONFIG.postCompactMaxResultChars);
		});

		it("#given a new model with a small context window #when resolving post-compact budget #then it gets less than the fallback", () => {
			fakeCodex({ live: [{ slug: "gpt-7-mini", context_window: 64_000 }] });
			const transcriptPath = writeCompactedTranscript("A".repeat(170_000));

			expect(withPostCompactBudget(CONFIG, { model: "gpt-7-mini", transcriptPath }).maxResultChars).toBe(500);
			expect(withPostCompactBudget(CONFIG, { model: "gpt-7-other", transcriptPath }).maxResultChars).toBe(
				CONFIG.postCompactMaxResultChars,
			);
		});

		it("#given a model neither list names #when resolving post-compact budget #then the 200K fallback stays", () => {
			fakeCodex({ live: [{ slug: "gpt-7-astra", context_window: 640_000 }] });
			const transcriptPath = writeCompactedTranscript("A".repeat(600_000));

			expect(withPostCompactBudget(CONFIG, { model: "gpt-7-astral", transcriptPath }).maxResultChars).toBe(500);
		});

		it.each(["gpt-7-astra", "gpt-6.3-astra", "gpt-5.6"])(
			"#given a live list without %s #when resolved #then Codex's built-in list answers",
			(model) => {
				fakeCodex({
					live: [{ slug: "gpt-6-luna", context_window: 272_000 }],
					bundled: [{ slug: model, context_window: 500_000 }],
				});
				expect(resolveModelMetadata(model)).toEqual({
					state: "available",
					metadata: { slug: model, contextWindow: 500_000 },
				});
			},
		);

		it("#given a model in the live list #when resolved #then the live number wins and the built-in list is not asked", () => {
			const calls = fakeCodex({
				live: [{ slug: "gpt-7-astra", context_window: 640_000 }],
				bundled: [{ slug: "gpt-7-astra", context_window: 272_000 }],
			});
			expect(resolveModelMetadata("gpt-7-astra")).toMatchObject({ metadata: { contextWindow: 640_000 } });
			expect(resolveModelMetadata("gpt-7-astra")).toMatchObject({ metadata: { contextWindow: 640_000 } });
			expect(readFileSync(calls, "utf8")).toBe("debug models\n");
		});

		it("#given a live row without a usable window #when resolved #then it fails closed", () => {
			fakeCodex({ live: [{ slug: "gpt-6-sol" }], bundled: [{ slug: "gpt-6-sol", context_window: 272_000 }] });
			expect(resolveModelMetadata("gpt-6-sol")).toEqual({ state: "unavailable", reason: "malformed-metadata" });
		});

		it("#given a Codex that cannot answer #when resolving post-compact budget #then results stay as before", () => {
			fakeCodex({});
			const transcriptPath = writeCompactedTranscript("A".repeat(100_000));

			expect(resolveModelMetadata("gpt-6-sol")).toEqual({ state: "unavailable", reason: "host-probe-failed" });
			expect(withPostCompactBudget(CONFIG, { model: "gpt-6-sol", transcriptPath }).maxResultChars).toBe(500);
			expect(withPostCompactBudget(CONFIG, { model: "gpt-7-astra", transcriptPath }).maxResultChars).toBe(
				CONFIG.postCompactMaxResultChars,
			);
		});

		it("#given a model with a preset window #when resolving post-compact budget #then Codex is not asked", () => {
			const calls = fakeCodex({ live: [{ slug: "gpt-5.5", context_window: 1 }] });
			const transcriptPath = writeCompactedTranscript("small compacted summary");

			withPostCompactBudget(CONFIG, { model: "gpt-5.5", transcriptPath });

			expect(existsSync(calls)).toBe(false);
		});
	});
});

/** Puts a `codex` first on PATH that prints these lists (a missing one fails) and logs each call's arguments. */
function fakeCodex(lists: { readonly live?: readonly unknown[]; readonly bundled?: readonly unknown[] }): string {
	const root = mkdtempSync(path.join(tmpdir(), "post-compact-codex-"));
	tempDirectories.push(root);
	for (const [name, models] of Object.entries(lists)) {
		writeFileSync(path.join(root, `${name}.json`), JSON.stringify({ models }));
	}
	const calls = path.join(root, "calls");
	const codex = path.join(root, "codex");
	writeFileSync(
		codex,
		`#!/bin/sh\necho "$*" >> "${calls}"\ncase "$*" in\n"debug models") exec cat "${root}/live.json" ;;\n"debug models --bundled") exec cat "${root}/bundled.json" ;;\nesac\nexit 2\n`,
	);
	chmodSync(codex, 0o755);
	// macOS checks a new script at its first start, which can outlast the probe's time limit on a busy computer.
	spawnSync(codex, ["warm-up"]);
	rmSync(calls, { force: true });
	vi.stubEnv("PATH", `${root}${path.delimiter}${process.env["PATH"] ?? ""}`);
	return calls;
}

function writeCompactedTranscript(retainedText: string): string {
	const root = mkdtempSync(path.join(tmpdir(), "post-compact-budget-"));
	tempDirectories.push(root);
	const transcriptPath = path.join(root, "transcript.jsonl");
	writeFileSync(
		transcriptPath,
		`${JSON.stringify({
			type: "compacted",
			payload: {
				message: "summary",
				replacement_history: [{ type: "message", role: "user", content: retainedText }],
			},
		})}\n`,
	);
	return transcriptPath;
}

function writeCompactedPressureTranscript(retainedText: string): string {
	const root = mkdtempSync(path.join(tmpdir(), "post-compact-budget-"));
	tempDirectories.push(root);
	const transcriptPath = path.join(root, "transcript-pressure.jsonl");
	writeFileSync(
		transcriptPath,
		[
			JSON.stringify({
				type: "compacted",
				payload: {
					message: "summary",
					replacement_history: [{ type: "message", role: "user", content: retainedText }],
				},
			}),
			JSON.stringify({
				type: "message",
				payload: {
					content: {
						error: {
							code: "context_too_large",
							message:
								"Your input exceeds the context window of this model. Please adjust your input and try again.",
						},
					},
				},
			}),
			"",
		].join("\n"),
	);
	return transcriptPath;
}

function writeCompactedCodexContextWindowTranscript(retainedText: string): string {
	const root = mkdtempSync(path.join(tmpdir(), "post-compact-budget-"));
	tempDirectories.push(root);
	const transcriptPath = path.join(root, "transcript-codex-context-window.jsonl");
	writeFileSync(
		transcriptPath,
		[
			JSON.stringify({
				type: "compacted",
				payload: {
					message: "summary",
					replacement_history: [{ type: "message", role: "user", content: retainedText }],
				},
			}),
			JSON.stringify({
				type: "message",
				payload: {
					content: {
						error: {
							code: "context_length_exceeded",
						},
					},
				},
			}),
			JSON.stringify({
				type: "message",
				payload: {
					content:
						"Codex ran out of room in the model's context window. Start a new thread or clear earlier history before retrying.",
				},
			}),
			"",
		].join("\n"),
	);
	return transcriptPath;
}
