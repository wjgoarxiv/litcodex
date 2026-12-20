import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	chmodSync,
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import modelCatalog from "../model-catalog.json" with { type: "json" };
import { prepareAgentSources, runAgentsInstall } from "./install/agents-install.js";
import { materializeManagedMarketplace } from "./install/marketplace-payload.js";
import { officialBuild, runningOfficialBuild } from "./install/official-build.js";

const binPath = fileURLToPath(new URL("../bin/litcodex.js", import.meta.url));
const postinstallPath = fileURLToPath(new URL("../dist/postinstall.js", import.meta.url));
const agentsDir = fileURLToPath(new URL("../../../plugins/litcodex/components/lit-loop/agents", import.meta.url));

const homes: string[] = [];
afterEach(() => {
	for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

function tempHome(): string {
	const home = mkdtempSync(join(tmpdir(), "litcodex-part3-"));
	homes.push(home);
	return home;
}

function runBin(args: readonly string[], env: NodeJS.ProcessEnv): { stdout: string; stderr: string; code: number } {
	const child = spawnSync(process.execPath, [binPath, ...args], { encoding: "utf8", env });
	return { stdout: child.stdout ?? "", stderr: child.stderr ?? "", code: child.status ?? 1 };
}

describe("X36 mistyped --dry-run value", () => {
	it("stops before installing and writes nothing into the Codex home", () => {
		const home = tempHome();
		const codexHome = join(home, ".codex");
		const result = runBin(["install", "--dry-run=yes", "--no-tui"], {
			...process.env,
			HOME: home,
			CODEX_HOME: codexHome,
			HTTP_PROXY: "",
			HTTPS_PROXY: "",
			http_proxy: "",
			https_proxy: "",
		});
		expect(result.code).toBe(64);
		expect(result.stderr).toContain("not a valid --dry-run");
		expect(existsSync(codexHome) ? readdirSync(codexHome) : []).toEqual([]);
	});
});

describe("X40 official build", () => {
	it("prints OFFICIAL_BUILD for the official name and repository, with no warning", () => {
		const build = officialBuild({ name: "@litfamily/litcodex", repository: "wjgoarxiv/litcodex" });
		expect(build.line).toBe("OFFICIAL_BUILD @litfamily/litcodex (wjgoarxiv/litcodex)");
		expect(build.warning).toBeNull();
	});

	it("warns when the copy names another package or repository", () => {
		expect(officialBuild({ name: "someone/litcodex-fork", repository: "wjgoarxiv/litcodex" }).warning).toContain(
			"OFFICIAL_BUILD_WARNING",
		);
		expect(
			officialBuild({
				name: "@litfamily/litcodex",
				repository: { type: "git", url: "git+https://github.com/someone/fork.git" },
			}).warning,
		).toContain("OFFICIAL_BUILD_WARNING");
		expect(officialBuild({ name: "@litfamily/litcodex" }).warning).toContain("OFFICIAL_BUILD_WARNING");
	});

	it("recognizes scp-style and ssh repository URLs as the official repository", () => {
		for (const repository of [
			"git@github.com:wjgoarxiv/litcodex.git",
			"git@github.com:wjgoarxiv/litcodex",
			"ssh://git@github.com/wjgoarxiv/litcodex.git",
		]) {
			expect(officialBuild({ name: "@litfamily/litcodex", repository }).warning, repository).toBeNull();
		}
	});

	it("a manifest that cannot be read warns instead of throwing", () => {
		const build = runningOfficialBuild(() => {
			throw new Error("manifest gone");
		});
		expect(build.line).toContain("OFFICIAL_BUILD");
		expect(build.warning).toContain("OFFICIAL_BUILD_WARNING");
	});
});

describe("X41 postinstall", () => {
	function runPostinstall(env: NodeJS.ProcessEnv): { stdout: string; code: number } {
		const dir = tempHome();
		const child = spawnSync(process.execPath, [postinstallPath], {
			encoding: "utf8",
			cwd: dir,
			env: { ...process.env, HTTP_PROXY: "", HTTPS_PROXY: "", http_proxy: "", https_proxy: "", ...env },
		});
		expect(readdirSync(dir)).toEqual([]);
		return { stdout: child.stdout ?? "", code: child.status ?? 1 };
	}

	it("prints only the install line on a global install and writes nothing", () => {
		const result = runPostinstall({ npm_config_global: "true" });
		expect(result.code).toBe(0);
		expect(result.stdout).toBe("npx --yes @litfamily/litcodex@latest install\n");
	});

	it("prints nothing when the skip switches are set", () => {
		expect(runPostinstall({ npm_config_global: "true", LITCODEX_POSTINSTALL_SKIP: "1" }).stdout).toBe("");
		expect(runPostinstall({ npm_config_global: "true", LITCODEX_AUTO_INSTALL: "0" }).stdout).toBe("");
	});

	it("its only package-tree write is the node-pty helper execute bit", () => {
		if (process.platform !== "darwin") return;
		const pkg = tempHome();
		const distDir = join(pkg, "dist");
		mkdirSync(distDir, { recursive: true });
		copyFileSync(fileURLToPath(new URL("../dist/postinstall.js", import.meta.url)), join(distDir, "postinstall.js"));
		copyFileSync(fileURLToPath(new URL("../dist/pty-helper.js", import.meta.url)), join(distDir, "pty-helper.js"));
		const helper = join(pkg, "node_modules", "node-pty", "prebuilds", `darwin-${process.arch}`, "spawn-helper");
		mkdirSync(join(pkg, "node_modules", "node-pty", "prebuilds", `darwin-${process.arch}`), { recursive: true });
		writeFileSync(helper, "helper\n", "utf8");
		chmodSync(helper, 0o644);
		writeFileSync(join(pkg, "package.json"), '{"name":"fixture"}\n', "utf8");

		const snapshot = (root: string): Map<string, string> => {
			const out = new Map<string, string>();
			const walk = (at: string): void => {
				for (const name of readdirSync(at).sort()) {
					const path = join(at, name);
					const rel = path.slice(root.length);
					const stat = statSync(path);
					if (stat.isDirectory()) walk(path);
					else
						out.set(
							rel,
							`${stat.mode.toString(8)}:${createHash("sha256").update(readFileSync(path)).digest("hex")}`,
						);
				}
			};
			walk(root);
			return out;
		};
		const before = snapshot(pkg);
		const work = tempHome();
		const child = spawnSync(process.execPath, [join(distDir, "postinstall.js")], {
			encoding: "utf8",
			cwd: work,
			env: {
				...process.env,
				npm_config_global: "true",
				HTTP_PROXY: "",
				HTTPS_PROXY: "",
				http_proxy: "",
				https_proxy: "",
			},
		});
		expect(child.stdout).toBe("npx --yes @litfamily/litcodex@latest install\n");
		expect(readdirSync(work)).toEqual([]);
		const after = snapshot(pkg);
		for (const [rel, value] of before) {
			if (rel.endsWith("spawn-helper")) {
				expect(after.get(rel)).not.toBe(value);
				expect(statSync(helper).mode & 0o100).toBe(0o100);
			} else {
				expect(after.get(rel), rel).toBe(value);
			}
		}
		expect([...after.keys()].sort()).toEqual([...before.keys()].sort());
	});
});

describe("X38 ownership conflict", () => {
	it("refuses an unmanaged marketplace root with INSTALL_OWNERSHIP_CONFLICT and guidance", () => {
		const home = tempHome();
		expect(() =>
			materializeManagedMarketplace({
				sourceRoot: join(home, "source"),
				targetRoot: join(home, "elsewhere", "not-managed"),
			}),
		).toThrow(/INSTALL_OWNERSHIP_CONFLICT/u);
	});
});

describe("X46 path and run", () => {
	it("path prints the install line and fails before install, then prints the plugin folder", () => {
		const home = tempHome();
		const codexHome = join(home, ".codex");
		const env = {
			...process.env,
			HOME: home,
			CODEX_HOME: codexHome,
			HTTP_PROXY: "",
			HTTPS_PROXY: "",
			http_proxy: "",
			https_proxy: "",
		};
		const before = runBin(["path"], env);
		expect(before.code).toBe(1);
		expect(before.stderr).toContain("npx --yes @litfamily/litcodex@latest install");

		const pluginDir = join(codexHome, "marketplaces", "litcodex", "plugins", "litcodex");
		mkdirSync(pluginDir, { recursive: true });
		// An empty or foreign folder at the plugin path is not an install.
		expect(runBin(["path"], env).code).toBe(1);
		mkdirSync(join(pluginDir, ".codex-plugin"), { recursive: true });
		writeFileSync(join(pluginDir, ".codex-plugin", "plugin.json"), "{}\n", "utf8");
		const after = runBin(["path"], env);
		expect(after.code).toBe(0);
		expect(after.stdout).toBe(`${pluginDir}\n`);
	});

	it("run --dry-run prints the codex command and starts nothing", () => {
		const home = tempHome();
		const result = runBin(["--dry-run", "run", "--", "--version"], {
			...process.env,
			HOME: home,
			CODEX_HOME: join(home, ".codex"),
			HTTP_PROXY: "",
			HTTPS_PROXY: "",
			http_proxy: "",
			https_proxy: "",
		});
		expect(result.code).toBe(0);
		// The plan names the resolved program: `codex` here, `...\\codex.cmd` where the shim is a command file.
		expect(result.stdout).toMatch(/codex(?:\.cmd)? --version/u);
	});
});

describe("K02 bundled agents", () => {
	const NEW_ROLES = [
		"qa-runner",
		"korean-style-analyzer",
		"korean-prose-editor",
		"meaning-preservation-auditor",
		"native-flow-reviewer",
		"polish-orchestrator",
	];

	it("installs roles for qa-runner and the five Korean prose lanes", () => {
		const home = tempHome();
		const codexHome = join(home, ".codex");
		const prepared = prepareAgentSources({ now: () => 0, repoRoot: home, agentsSourceDir: agentsDir });
		const result = runAgentsInstall(
			{ kind: "agents-install", title: "Install agent roles", command: null, skippable: false },
			{ now: () => 0, repoRoot: home, codexHome, agentsSourceDir: agentsDir, preparedAgentSources: prepared },
		);
		expect(result.status).toBe("ok");
		for (const role of NEW_ROLES) {
			const installed = join(codexHome, "agents", `litcodex-${role}.toml`);
			expect(existsSync(installed), role).toBe(true);
			expect(readFileSync(installed, "utf8")).toContain(`name = "litcodex-${role}"`);
		}
	});

	it("the model catalog pins match the six new TOML headers", () => {
		const roles = (modelCatalog as { roles: Record<string, { model: string; model_reasoning_effort: string }> })
			.roles;
		for (const role of NEW_ROLES) {
			const route = roles[role];
			expect(route, role).toBeDefined();
			const body = readFileSync(join(agentsDir, `litcodex-${role}.toml`), "utf8");
			const header = body.split('developer_instructions = """', 1)[0] ?? "";
			expect(header).toContain(`model = "${route?.model}"`);
			expect(header).toContain(`model_reasoning_effort = "${route?.model_reasoning_effort}"`);
		}
	});
});
