// Orchestration ladder: a bare-`lit` work prompt gets at most one Route line (explore, parallel, fan-out, review).
// Each helper rung reaches recall >= 0.85 and near-miss false positives <= 0.10 on the dev half and on the sealed
// held-out half (written before the rules), and small prompts stay single.

import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { runUserPromptSubmitHookCli } from "./hook-cli.js";
import { RUNGS, type Rung, routeLadderLine, routeRung } from "./route-ladder.js";

const FIXTURES = fileURLToPath(new URL("./fixtures/route-ladder/", import.meta.url));

interface Item {
	readonly prompt: string;
	readonly rung: Rung;
	readonly near_miss_of?: Rung;
}

const load = (name: string): Item[] => JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), "utf8")) as Item[];

function score(items: readonly Item[]): Record<string, { recall: number; nearMissFp: number }> & { single: number } {
	const out: Record<string, { recall: number; nearMissFp: number }> = {};
	for (const rung of RUNGS.filter((r) => r !== "single")) {
		const should = items.filter((item) => item.rung === rung);
		const near = items.filter((item) => item.near_miss_of === rung);
		out[rung] = {
			recall: should.filter((item) => routeRung(item.prompt) === rung).length / should.length,
			nearMissFp:
				near.length === 0 ? 0 : near.filter((item) => routeRung(item.prompt) === rung).length / near.length,
		};
	}
	const singles = items.filter((item) => item.rung === "single");
	const single = singles.filter((item) => routeRung(item.prompt) === "single").length / singles.length;
	return Object.assign(out, { single });
}

describe("route ladder gate", () => {
	it("the held-out half is still sealed", () => {
		const sealed = readFileSync(join(FIXTURES, "heldout.sha256"), "utf8").trim().split(/\s+/u)[0];
		expect(
			createHash("sha256")
				.update(readFileSync(join(FIXTURES, "heldout.json")))
				.digest("hex"),
		).toBe(sealed);
	});

	it.each(["dev", "heldout"])(
		"%s: every helper rung reaches recall >= 0.85 with near-miss FP <= 0.10, and small prompts stay single",
		(half) => {
			const s = score(load(half));
			for (const rung of ["explore", "parallel", "fan-out", "review"]) {
				expect(s[rung]?.recall, `${half} ${rung} recall`).toBeGreaterThanOrEqual(0.85);
				expect(s[rung]?.nearMissFp, `${half} ${rung} near-miss FP`).toBeLessThanOrEqual(0.1);
			}
			expect(s.single, `${half} single kept`).toBeGreaterThanOrEqual(0.9);
		},
	);
});

describe("route ladder probes", () => {
	const probes: readonly (readonly [string, Rung])[] = [
		[
			"Find every place in this repository that reads an environment variable and list them with file and line in ENV.md.",
			"explore",
		],
		[
			"Map how a payment notification flows from pkgs/billing to pkgs/notify across the codebase and describe the path in FLOW.md.",
			"explore",
		],
		["Audit the whole repository for functions without docstrings and list them in AUDIT.md.", "explore"],
		[
			"Add type hints to every package in pkgs/ (billing, users, search, notify), one package at a time, and keep each package's tests passing.",
			"parallel",
		],
		[
			"For each of the four packages in pkgs/, add a CHANGELOG.md and one new test for a branch that is not covered yet.",
			"parallel",
		],
		[
			"Create pkgs/common/log.py with a shared logger, then update each of the four packages in pkgs/ to log through it.",
			"parallel",
		],
		[
			"Write database migration 004 that splits users.name into first_name and last_name without losing any data, and make sure db/migrate.py still applies every migration in order.",
			"review",
		],
		["Harden auth/session.py: the token comparison and the expiry check are insecure. Fix both.", "review"],
		["What does rank in pkgs/search/search.py sort by? Write a two-line answer to ANSWER.md.", "single"],
		["Rename the variable tmp to subtotal in pkgs/billing/billing.py.", "single"],
		["Add a .gitignore that ignores __pycache__ folders.", "single"],
		["Bump the version in pyproject.toml to 0.2.0.", "single"],
		["Change the greeting in pkgs/notify/notify.py from 'Hi' to 'Hello' and update its test.", "single"],
		["Delete the unused function old_total from pkgs/billing/billing.py.", "single"],
		["Fix the typo 'recieve' in README.md.", "single"],
		["Make normalize_email in pkgs/users also strip surrounding whitespace, and add a test for it.", "single"],
	];
	it.each(probes)("%s → %s", (prompt, rung) => {
		expect(routeRung(`lit ${prompt}`)).toBe(rung);
	});

	it("explanation questions stay single", () => {
		for (const prompt of [
			"lit explain how the auth middleware checks passwords",
			"lit what is a database migration",
			"lit describe the release process",
			"lit 인증 로직이 뭔지 설명해줘",
		])
			expect(routeRung(prompt), prompt).toBe("single");
	});
});

describe("review fires on risky changes, not on risky words", () => {
	const surface = [
		"lit write the release notes for this version",
		"lit make the login button blue",
		"lit fix the typo on the password reset page",
		"lit update the deploy docs",
		"lit rename the auth folder to accounts",
		"lit 로그인 버튼 색 바꿔줘",
		"lit 배포 문서 오타 고쳐줘",
		"lit add a comment above the token check",
	];
	const risky = [
		"lit migrate the orders table to the new schema without losing rows",
		"lit harden the session handling in auth/session.py",
		"lit fix the token expiry check so expired tokens are refused",
		"lit encrypt the stored api keys",
		"lit fix the password hashing to use a salt",
		"lit 인증 로직 보안 강화해줘",
		"lit 결제 금액 계산 버그 고쳐줘",
		"lit write the database migration that splits the users table",
	];
	it.each(surface)("stays off review: %s", (prompt) => expect(routeRung(prompt)).not.toBe("review"));
	it.each(risky)("reviews: %s", (prompt) => expect(routeRung(prompt)).toBe("review"));
});

describe("review F2 cases: real prompts land on the right rung", () => {
	it.each([
		["lit bump lodash in the api, web and cli packages", "parallel"],
		["lit add a health endpoint to the orders, payments and inventory services", "parallel"],
		["lit update the core, ui and server packages to node 22", "parallel"],
		["lit fix the auth bypass in the comments api", "review"],
		["lit migrate the notes table to the new schema without losing data", "review"],
		["lit fix the security hole in the docs upload endpoint", "review"],
		["lit 검색 api 인증 우회 고쳐줘", "review"],
		["lit 색인 마이그레이션 해줘", "review"],
		["lit fix the author field parsing bug", "single"],
		["lit fix the leak where we never release the file handle", "single"],
		["lit update the 2024 test fixtures", "single"],
		["lit make the 404 pages link back home", "single"],
		["lit fix the crash when every app starts", "single"],
		["lit fix the bug where all imported modules reload twice", "single"],
	] as const)("%s -> %s", (prompt, rung) => expect(routeRung(prompt)).toBe(rung));
});

describe("a list of words is not a list of units", () => {
	it.each(["lit show users, roles, teams in the sidebar", "lit sort the search, filter, reset controls"])(
		"stays single: %s",
		(prompt) => expect(routeRung(prompt)).toBe("single"),
	);
});

describe("route line text", () => {
	it("single gets no line; every helper rung names the host tool and says `lit` is the request", () => {
		expect(routeLadderLine("single")).toBeNull();
		for (const rung of ["explore", "parallel", "fan-out", "review"] as const) {
			const line = routeLadderLine(rung) ?? "";
			expect(line).toMatch(new RegExp(`^Route: ${rung}\\.`, "u"));
			expect(line).toContain("spawn_agent");
			expect(line).toContain("Typing `lit` is the user's request for this routing, subagents included.");
		}
		expect(routeLadderLine("parallel")).toContain("worktree");
		expect(routeLadderLine("fan-out")).toContain("yes?");
		expect(routeLadderLine("review")).toContain("reviewer");
		expect(routeLadderLine("review")).toMatch(/about five minutes[^.]*no exhaustive sweeps/u);
	});
});

describe("the real prompt hook", () => {
	const temps: string[] = [];
	const temp = (prefix: string): string => {
		const path = mkdtempSync(join(tmpdir(), prefix));
		temps.push(path);
		return path;
	};
	afterAll(() => {
		for (const path of temps) rmSync(path, { recursive: true, force: true });
	});

	async function contextOf(prompt: string, index: number): Promise<string> {
		const cwd = temp("litcodex-ladder-ws-");
		const stdin = new PassThrough();
		const stdout = new PassThrough();
		let out = "";
		stdout.on("data", (chunk) => {
			out += chunk.toString();
		});
		stdin.end(
			JSON.stringify({
				hook_event_name: "UserPromptSubmit",
				session_id: `ladder-${index}`,
				turn_id: "t1",
				cwd,
				permission_mode: "default",
				prompt,
			}),
		);
		await runUserPromptSubmitHookCli(stdin, stdout, new PassThrough(), cwd, {
			env: { CODEX_HOME: temp("litcodex-ladder-home-") },
		});
		if (out === "") return "";
		return (JSON.parse(out) as { hookSpecificOutput: { additionalContext: string } }).hookSpecificOutput
			.additionalContext;
	}

	it("adds the Route line to a lit work prompt and nothing to a plain or small prompt", async () => {
		expect(await contextOf("lit audit the whole repository for functions without docstrings", 1)).toMatch(
			/^Route: explore\./mu,
		);
		expect(await contextOf("lit fix the typo in README", 2)).not.toMatch(/^Route: /mu);
		expect(await contextOf("audit the whole repository for functions without docstrings", 3)).not.toMatch(
			/^Route: /mu,
		);
	});

	it("leaves non-work routes without a Route line", async () => {
		expect(await contextOf("lit-plan audit the whole repository for functions without docstrings", 4)).not.toMatch(
			/^Route: /mu,
		);
	});
});
