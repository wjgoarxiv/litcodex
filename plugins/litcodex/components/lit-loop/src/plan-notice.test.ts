import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough, Writable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { runSessionStartHookCli } from "./hook-cli.js";
import { newestPlanNotice } from "./plan-notice.js";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
const SESSION = "11111111-2222-4333-8444-555555555555";
const OPEN = "## Todos\n- [ ] 1. First\n- [x] 2. Second\n\n## Final verification wave\n- [ ] F1. Verify\n";

function project(): string {
	const root = mkdtempSync(join(tmpdir(), "lc-plan-notice-"));
	roots.push(root);
	mkdirSync(join(root, ".litcodex", "plans"), { recursive: true });
	mkdirSync(join(root, "src", "deep"), { recursive: true });
	return root;
}
function plan(root: string, name: string, text: string, mtime: number): void {
	const path = join(root, ".litcodex", "plans", `${name}.md`);
	writeFileSync(path, text);
	utimesSync(path, mtime, mtime);
}

describe("X23: session start names the newest valid plan", () => {
	it("1. a session started in a nested folder is told the plan and its open rows", () => {
		const root = project();
		plan(root, "a", OPEN, 1000);
		const notice = newestPlanNotice(join(root, "src", "deep"), SESSION);
		expect(notice).toContain(".litcodex/plans/a.md");
		expect(notice).toContain("2 open rows");
		expect(notice).toContain("lit start work a");
	});

	it("2. the newer of two plans is named", () => {
		const root = project();
		plan(root, "a", OPEN, 1000);
		plan(root, "b", OPEN, 2000);
		expect(newestPlanNotice(root, SESSION)).toContain(".litcodex/plans/b.md");
	});

	it("3. must never: a session that runs plan a is not pointed at a newer plan b", () => {
		const root = project();
		plan(root, "a", OPEN, 1000);
		plan(root, "b", OPEN, 2000);
		mkdirSync(join(root, ".litcodex", "start-work"), { recursive: true });
		writeFileSync(
			join(root, ".litcodex", "start-work", "state.json"),
			JSON.stringify({
				active_work_id: "w1",
				works: {
					w1: {
						work_id: "w1",
						status: "active",
						session_ids: [`codex:${SESSION}`],
						active_plan: ".litcodex/plans/a.md",
					},
				},
			}),
		);
		expect(newestPlanNotice(root, SESSION)).toBeNull();
		expect(newestPlanNotice(root, "other-session")).toContain("b.md");
	});

	it("4 and 5. a symlinked or malformed plan is skipped; the older valid one is named", () => {
		const root = project();
		plan(root, "a", OPEN, 1000);
		plan(root, "broken", "# no rows here\n", 3000);
		writeFileSync(join(root, "elsewhere.md"), OPEN);
		symlinkSync(join(root, "elsewhere.md"), join(root, ".litcodex", "plans", "x.md"));
		expect(newestPlanNotice(root, SESSION)).toContain(".litcodex/plans/a.md");
	});

	it("no plans folder or no open plan: no notice and no error", () => {
		const bare = mkdtempSync(join(tmpdir(), "lc-plan-notice-bare-"));
		roots.push(bare);
		expect(newestPlanNotice(bare, SESSION)).toBeNull();
		const root = project();
		plan(root, "done", "## Todos\n- [x] 1. First\n", 1000);
		expect(newestPlanNotice(root, SESSION)).toBeNull();
	});

	it("the SessionStart hook carries the notice at startup", async () => {
		const root = project();
		plan(root, "a", OPEN, 1000);
		const stdin = new PassThrough();
		let text = "";
		const out = new Writable({
			write(chunk, _enc, cb) {
				text += String(chunk);
				cb();
			},
		});
		const done = runSessionStartHookCli(stdin, out, new Writable({ write: (_c, _e, cb) => cb() }), root, { env: {} });
		stdin.end(
			JSON.stringify({
				hook_event_name: "SessionStart",
				source: "startup",
				session_id: SESSION,
				cwd: join(root, "src"),
			}),
		);
		await done;
		expect(text).toContain(".litcodex/plans/a.md");
	});
});
