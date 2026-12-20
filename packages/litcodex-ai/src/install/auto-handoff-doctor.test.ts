import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { codexBin, codexHome, doctorDeps, sentinelPath } from "../../test/install-doctor-fixtures.js";
import {
	AUTO_HANDOFF_RESUME_NOTE,
	autoHandoffLine,
	autoHandoffResumeLine,
	inspectAutoHandoff,
} from "./auto-handoff-doctor.js";
import type { ReadonlyFsLike } from "./codex.js";
import { renderDoctorText, runDoctor } from "./doctor.js";

const PROJECT = resolve("/work/project");
const ON_55 = { LITCODEX_AUTO_HANDOFF: "1", LITCODEX_AUTO_HANDOFF_PERCENT: "55" };

function fsOf(files: Record<string, string>): ReadonlyFsLike {
	return {
		existsSync: (path) => Object.hasOwn(files, path),
		readFileSync: (path) => files[path] ?? "",
	};
}

const trustedProject = (level = "trusted"): Record<string, string> => ({
	[join(codexHome, "config.toml")]: `[projects."${PROJECT}"]\ntrust_level = "${level}"\n`,
});

const settings = (value: unknown): Record<string, string> => ({
	[join(PROJECT, ".litcodex", "auto-handoff", "settings.json")]: JSON.stringify(value),
});

describe("doctor: automatic handoff", () => {
	it("is on at the default percent with no setting and says nothing more", () => {
		const report = inspectAutoHandoff(fsOf({}), {}, PROJECT, codexHome);
		expect(report).toEqual({ state: "on", percent: 40, source: "default", compaction: "run-compact", warnings: [] });
		expect(autoHandoffLine(report)).toBe(
			"on at 40% (default; you run /compact after the handoff, or send `lit-handoff auto on compact` so Codex does it)",
		);
	});

	it("names `lit-handoff auto on` only on the default, the one source where nobody chose a percent yet", () => {
		const environment = inspectAutoHandoff(
			fsOf({}),
			{ LITCODEX_AUTO_HANDOFF: "1", LITCODEX_AUTO_HANDOFF_PERCENT: "55" },
			PROJECT,
			codexHome,
		);
		expect(autoHandoffLine(environment)).not.toContain("lit-handoff auto on");
		const stored = inspectAutoHandoff(
			fsOf(settings({ version: 1, enabled: true, percent: 70 })),
			{},
			PROJECT,
			codexHome,
		);
		expect(autoHandoffLine(stored)).not.toContain("lit-handoff auto on");
	});

	it("prints the same default line, and the same offer, that the handoff page and the reference pages print", () => {
		const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
		const line = autoHandoffLine(inspectAutoHandoff(fsOf({}), {}, PROJECT, codexHome));
		const offer = "To let Codex do this itself, send `lit-handoff auto on compact`.";
		for (const page of ["docs/auto-handoff.md", "docs/auto-handoff-Ko-KR.md"]) {
			const text = readFileSync(join(root, page), "utf8");
			expect(text, `${page} quotes the doctor line`).toContain(line);
			expect(text, `${page} quotes the saved-line offer`).toContain(offer);
		}
		for (const page of ["docs/reference.md", "docs/reference-Ko-KR.md"]) {
			expect(readFileSync(join(root, page), "utf8"), `${page} names the command`).toContain(
				"`lit-handoff auto on compact`",
			);
		}
	});

	it("is off after `lit-handoff auto off`, the environment off switch, or a settings file it cannot read", () => {
		const stored = inspectAutoHandoff(
			fsOf(settings({ version: 1, enabled: false, percent: null })),
			{},
			PROJECT,
			codexHome,
		);
		expect(stored).toMatchObject({ state: "off", percent: null, warnings: [] });
		expect(autoHandoffLine(stored)).toBe("off");
		const env = inspectAutoHandoff(fsOf({}), { LITCODEX_AUTO_HANDOFF: "0" }, PROJECT, codexHome);
		expect(env.state).toBe("off");
		const unreadable = inspectAutoHandoff(
			fsOf({ [join(PROJECT, ".litcodex", "auto-handoff", "settings.json")]: "{not json" }),
			{},
			PROJECT,
			codexHome,
		);
		expect(unreadable.state).toBe("off");
		expect(unreadable.warnings.join(" ")).toContain("could not be read");
	});

	it("shows the environment-chosen percent and the manual compaction it leaves to the user", () => {
		const report = inspectAutoHandoff(
			fsOf({}),
			{ LITCODEX_AUTO_HANDOFF: "1", LITCODEX_AUTO_HANDOFF_PERCENT: "55" },
			PROJECT,
			codexHome,
		);
		expect(report).toMatchObject({ state: "on", percent: 55, source: "environment", compaction: "run-compact" });
		expect(autoHandoffLine(report)).toBe("on at 55% (environment; you run /compact after the handoff)");
	});

	it("reads the command-set choice and the compaction Codex does after the handoff turn", () => {
		const report = inspectAutoHandoff(
			fsOf({
				...settings({ version: 1, enabled: true, percent: 60 }),
				...trustedProject(),
				[join(PROJECT, ".codex", "config.toml")]: "# x\nmodel_post_turn_compact_threshold_percent = 60\n",
			}),
			{},
			PROJECT,
			codexHome,
		);
		expect(report).toMatchObject({
			state: "on",
			percent: 60,
			source: "command",
			compaction: "codex-after-handoff-turn",
		});
		expect(autoHandoffLine(report)).toContain("Codex compacts after the handoff turn");
	});

	it.each(["0", "100", "abc", "5.5"])("keeps the feature off for the invalid percent %j and warns", (raw) => {
		const report = inspectAutoHandoff(
			fsOf(settings({ version: 1, enabled: true, percent: 40 })),
			{ LITCODEX_AUTO_HANDOFF_PERCENT: raw },
			PROJECT,
			codexHome,
		);
		expect(report.state).toBe("off");
		expect(report.warnings.join(" ")).toContain("LITCODEX_AUTO_HANDOFF_PERCENT");
	});

	it("warns when the chosen percent reaches Codex's own automatic compaction point", () => {
		const home = join(codexHome, "config.toml");
		const low = inspectAutoHandoff(
			fsOf({ [home]: "model_context_window = 400000\nmodel_auto_compact_token_limit = 200000\n" }),
			{ LITCODEX_AUTO_HANDOFF: "1", LITCODEX_AUTO_HANDOFF_PERCENT: "40" },
			PROJECT,
			codexHome,
		);
		expect(low.warnings).toEqual([]);
		const atPoint = inspectAutoHandoff(
			fsOf({ [home]: "model_context_window = 400000\nmodel_auto_compact_token_limit = 200000\n" }),
			{ LITCODEX_AUTO_HANDOFF: "1", LITCODEX_AUTO_HANDOFF_PERCENT: "50" },
			PROJECT,
			codexHome,
		);
		expect(atPoint.warnings.join(" ")).toContain("at or above Codex's own automatic compaction point (50%");
	});

	it("does not promise Codex compaction when the project is not trusted", () => {
		const files = { [join(PROJECT, ".codex", "config.toml")]: "model_post_turn_compact_threshold_percent = 60\n" };
		for (const extra of [{}, trustedProject("untrusted")]) {
			const report = inspectAutoHandoff(
				fsOf({ ...files, ...extra }),
				{ LITCODEX_AUTO_HANDOFF: "1", LITCODEX_AUTO_HANDOFF_PERCENT: "60" },
				PROJECT,
				codexHome,
			);
			expect(report.compaction).toBe("run-compact");
			expect(report.warnings.join(" ")).toContain("only in a trusted project");
			expect(autoHandoffLine(report)).toContain("you run /compact after the handoff");
		}
	});

	it("warns when the project config already compacts below the chosen percent", () => {
		const report = inspectAutoHandoff(
			fsOf({
				...trustedProject(),
				[join(PROJECT, ".codex", "config.toml")]: "model_post_turn_compact_threshold_percent = 45\n",
			}),
			{ LITCODEX_AUTO_HANDOFF: "1", LITCODEX_AUTO_HANDOFF_PERCENT: "60" },
			PROJECT,
			codexHome,
		);
		expect(report.warnings.join(" ")).toContain("compacts at 45%");
	});

	describe("a managed compaction block left behind while the feature is off", () => {
		const managed = [
			"# litcodex automatic handoff (managed by `lit-handoff auto`; `lit-handoff auto off` removes it)",
			"model_post_turn_compact_threshold_percent = 60",
			"",
		].join("\n");
		const config = { [join(PROJECT, ".codex", "config.toml")]: managed };

		it("warns when the environment turned the feature off", () => {
			const report = inspectAutoHandoff(
				fsOf({ ...settings({ version: 1, enabled: true, percent: 60 }), ...config }),
				{ LITCODEX_AUTO_HANDOFF: "0" },
				PROJECT,
				codexHome,
			);
			expect(report.state).toBe("off");
			expect(report.warnings.join(" ")).toContain("keeps compacting at 60%");
			expect(report.warnings.join(" ")).toContain("lit-handoff auto off");
		});

		it("warns when the settings are stored off", () => {
			const report = inspectAutoHandoff(
				fsOf({ ...settings({ version: 1, enabled: false, percent: 60 }), ...config }),
				{},
				PROJECT,
				codexHome,
			);
			expect(report.state).toBe("off");
			expect(report.warnings.join(" ")).toContain("keeps compacting at 60%");
		});

		it("stays quiet while the feature is on, for a hand-written key, and with no config", () => {
			const on = inspectAutoHandoff(fsOf({ ...config, ...trustedProject() }), ON_55, PROJECT, codexHome);
			expect(on.warnings.join(" ")).not.toContain("keeps compacting");
			const mine = inspectAutoHandoff(
				fsOf({ [join(PROJECT, ".codex", "config.toml")]: "model_post_turn_compact_threshold_percent = 60\n" }),
				{ LITCODEX_AUTO_HANDOFF: "0" },
				PROJECT,
				codexHome,
			);
			expect(mine.warnings).toEqual([]);
			expect(inspectAutoHandoff(fsOf({}), {}, PROJECT, codexHome).warnings).toEqual([]);
		});

		it("reaches the doctor warning list", () => {
			const deps = doctorDeps([codexBin, sentinelPath]);
			const path = join(deps.repoRoot, ".codex", "config.toml");
			const report = runDoctor({
				...deps,
				env: { ...deps.env, LITCODEX_AUTO_HANDOFF: "0" },
				fs: {
					...deps.fs,
					existsSync: (file) => file === path || deps.fs.existsSync(file),
					readFileSync: (file, encoding) => (file === path ? managed : deps.fs.readFileSync(file, encoding)),
				},
			});
			expect(report.warnings.some((warning) => warning.includes("keeps compacting at 60%"))).toBe(true);
		});
	});

	it("is part of the doctor text and of the warning list", () => {
		const deps = doctorDeps([codexBin, sentinelPath]);
		const report = runDoctor({
			...deps,
			env: { ...deps.env, LITCODEX_AUTO_HANDOFF: "1", LITCODEX_AUTO_HANDOFF_PERCENT: "0" },
		});
		expect(report.autoHandoff?.state).toBe("off");
		expect(report.warnings.some((warning) => warning.includes("LITCODEX_AUTO_HANDOFF_PERCENT"))).toBe(true);
		expect(renderDoctorText(report)).toContain("automatic handoff: off");
		const on = runDoctor({
			...deps,
			env: { ...deps.env, LITCODEX_AUTO_HANDOFF: "1", LITCODEX_AUTO_HANDOFF_PERCENT: "60" },
		});
		expect(renderDoctorText(on)).toContain("automatic handoff: on at 60%");
	});

	it("says, with the host reason, that a run resumes by itself only after a compaction inside a turn", () => {
		const deps = doctorDeps([codexBin, sentinelPath]);
		const on = renderDoctorText(
			runDoctor({ ...deps, env: { ...deps.env, LITCODEX_AUTO_HANDOFF: "1", LITCODEX_AUTO_HANDOFF_PERCENT: "60" } }),
		);
		expect(on).toContain(`    → run resume after compaction: ${AUTO_HANDOFF_RESUME_NOTE}`);
		expect(AUTO_HANDOFF_RESUME_NOTE).toContain("Codex hooks cannot send a prompt or ask to compact");
		const off = renderDoctorText(runDoctor({ ...deps, env: { ...deps.env, LITCODEX_AUTO_HANDOFF: "0" } }));
		expect(off).not.toContain("run resume after compaction");
		expect(autoHandoffResumeLine(inspectAutoHandoff(fsOf({}), {}, PROJECT, codexHome))).toContain(
			AUTO_HANDOFF_RESUME_NOTE,
		);
	});

	it("gives the same host reason as the hook's status sentence", () => {
		const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
		const hook = readFileSync(
			join(root, "plugins/litcodex/components/lit-loop/src/auto-handoff-settings.ts"),
			"utf8",
		);
		expect(hook).toContain("because Codex hooks cannot send a prompt or ask Codex to compact.");
	});
});

describe("doctor: the default chosen at install", () => {
	const userFile = (value: unknown): Record<string, string> => ({
		[join(codexHome, "litcodex", "auto-handoff.json")]: typeof value === "string" ? value : JSON.stringify(value),
	});

	it("reads the percent and says where it comes from", () => {
		const report = inspectAutoHandoff(
			fsOf(userFile({ version: 1, enabled: true, percent: 65 })),
			{},
			PROJECT,
			codexHome,
		);
		expect(report).toMatchObject({ state: "on", percent: 65, source: "user", warnings: [] });
		expect(autoHandoffLine(report)).toBe(
			"on at 65% (your default; you run /compact after the handoff, or send `lit-handoff auto on compact` so Codex does it)",
		);
		const off = inspectAutoHandoff(
			fsOf(userFile({ version: 1, enabled: false, percent: null })),
			{},
			PROJECT,
			codexHome,
		);
		expect(off).toMatchObject({ state: "off", source: "user" });
	});

	it("gives way to a project setting, an explicit off included, and to the environment", () => {
		const user = userFile({ version: 1, enabled: true, percent: 65 });
		const project = inspectAutoHandoff(
			fsOf({ ...user, ...settings({ version: 1, enabled: false, percent: null }) }),
			{},
			PROJECT,
			codexHome,
		);
		expect(project).toMatchObject({ state: "off", source: "command" });
		const own = inspectAutoHandoff(
			fsOf({ ...user, ...settings({ version: 1, enabled: true, percent: 50 }) }),
			{},
			PROJECT,
			codexHome,
		);
		expect(own).toMatchObject({ state: "on", percent: 50, source: "command" });
		expect(inspectAutoHandoff(fsOf(user), ON_55, PROJECT, codexHome)).toMatchObject({
			percent: 55,
			source: "environment",
		});
	});

	it.each([
		["not JSON", "{nope"],
		["another version", { version: 2, enabled: true, percent: 50 }],
		["a percent out of range", { version: 1, enabled: true, percent: 100 }],
	])("ignores a file that is %s, with a warning", (_name, value) => {
		const report = inspectAutoHandoff(fsOf(userFile(value)), {}, PROJECT, codexHome);
		expect(report).toMatchObject({ state: "on", percent: 40, source: "default" });
		expect(report.warnings.join(" ")).toContain("litcodex/auto-handoff.json");
	});
});
