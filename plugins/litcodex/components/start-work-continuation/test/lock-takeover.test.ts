// Two callers can judge the same abandoned lock. The quicker one removes it and a new holder makes its own; the slower
// one still acts on the old judgement. These tests force that moment through `node:fs` instead of waiting for it.

import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const hook = vi.hoisted(() => ({
	path: undefined as string | undefined,
	swap: undefined as (() => void) | undefined,
	/** Runs once, just before a waiter looks at the watched lock. */
	look: undefined as (() => void) | undefined,
}));

vi.mock("node:fs", async () => {
	const actual = await vi.importActual<typeof import("node:fs")>("node:fs");
	/** Runs the swap once, just before the first call that claims the watched path or takes it away. */
	const before = (path: unknown): void => {
		if (hook.path === undefined || ![hook.path, `${hook.path}.takeover`].includes(String(path))) return;
		const swap = hook.swap;
		hook.path = undefined;
		hook.swap = undefined;
		swap?.();
	};
	return {
		...actual,
		lstatSync(...args: Parameters<typeof actual.lstatSync>) {
			if (hook.look !== undefined && String(args[0]) === hook.path && args[1]?.bigint === true) {
				const look = hook.look;
				hook.look = undefined;
				hook.path = undefined;
				look();
			}
			return actual.lstatSync(...args);
		},
		openSync(...args: Parameters<typeof actual.openSync>): number {
			if (String(args[0]).endsWith(".takeover")) before(args[0]);
			return actual.openSync(...args);
		},
		renameSync(from: string, to: string): void {
			before(from);
			actual.renameSync(from, to);
		},
		rmSync(path: string, options?: import("node:fs").RmOptions): void {
			before(path);
			actual.rmSync(path, options);
		},
		unlinkSync(path: string): void {
			before(path);
			actual.unlinkSync(path);
		},
	};
});

const fs = await vi.importActual<typeof import("node:fs")>("node:fs");
const { autopilotPathFor, readAutopilot, updateAutopilot } = await import("../src/autopilot-store.js");
const { initializeWork, statePathFor } = await import("../src/lifecycle-store.js");

const GONE_PID = 999_999_999;
const roots: string[] = [];

afterEach(() => {
	hook.path = undefined;
	hook.swap = undefined;
	hook.look = undefined;
	for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function folder(): string {
	const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "litcodex-lock-takeover-")));
	roots.push(root);
	fs.mkdirSync(join(root, ".litcodex", "start-work"), { recursive: true });
	fs.mkdirSync(join(root, ".litcodex", "plans"), { recursive: true });
	return root;
}

/** The file with one more consent, so each writer's change is visible in the record. */
function consent(name: string) {
	return (file: ReturnType<typeof readAutopilot>) => ({
		next: { ...file, consents: { ...file.consents, [name]: { plans: {}, at: "2026-12-22T00:00:00.000Z" } } },
		result: undefined,
	});
}

function initRequest(root: string) {
	return {
		initId: "init-1",
		expectedRevision: 0,
		workId: "w1",
		plan: ".litcodex/plans/plan.md",
		planName: "Plan",
		sessionId: "s1",
		worktreePath: root,
		authority: {
			authorityId: "a1",
			allowedRoots: [root],
			allowedActions: ["start-work"],
			forbiddenActions: ["publish"],
		},
	};
}

function litter(lock: string): string[] {
	return fs.readdirSync(join(lock, "..")).filter((name) => name.endsWith(".takeover"));
}

describe("an abandoned lock is taken over once", () => {
	it("autopilot state: a waiter that judged an old lock leaves the new holder's lock in place", () => {
		const root = folder();
		const lock = `${autopilotPathFor(root)}.lock`;
		fs.writeFileSync(lock, "");
		fs.utimesSync(lock, 1, 1);
		hook.path = lock;
		hook.swap = () => {
			fs.unlinkSync(lock);
			fs.writeFileSync(lock, "new-holder");
		};
		expect(() => updateAutopilot(root, consent("waiter"))).toThrow(/busy/u);
		expect(fs.readFileSync(lock, "utf8")).toBe("new-holder");
		expect(litter(lock)).toEqual([]);
	});

	it("autopilot state: a holder whose lock was taken over neither overwrites the record nor frees that lock", () => {
		const root = folder();
		const lock = `${autopilotPathFor(root)}.lock`;
		let calls = 0;
		expect(() =>
			updateAutopilot(root, (file) => {
				calls += 1;
				fs.rmSync(lock);
				fs.writeFileSync(lock, "new-holder");
				return consent("slow")(file);
			}),
		).toThrow(/busy/u);
		expect(calls).toBe(1);
		expect(readAutopilot(root).consents).toEqual({});
		expect(fs.readFileSync(lock, "utf8")).toBe("new-holder");
	});

	it("autopilot state: a holder that lost its lock makes its change again on the newest record", () => {
		const root = folder();
		const lock = `${autopilotPathFor(root)}.lock`;
		let calls = 0;
		updateAutopilot(root, (file) => {
			calls += 1;
			if (calls === 1) {
				fs.rmSync(lock);
				updateAutopilot(root, consent("quick"));
			}
			return consent("slow")(file);
		});
		expect(calls).toBe(2);
		expect(Object.keys(readAutopilot(root).consents).sort()).toEqual(["quick", "slow"]);
		expect(fs.existsSync(lock)).toBe(false);
	});

	it("run state: a waiter that judged an old lock leaves the new holder's lock in place", () => {
		const root = folder();
		fs.writeFileSync(
			join(root, ".litcodex", "plans", "plan.md"),
			"# Plan\n\n## Todos\n- [ ] 1. First\n\n## Final verification wave\n- [ ] F1. Verify\n",
		);
		const lock = `${statePathFor(root)}.lock`;
		const fresh = JSON.stringify({ token: "new-holder", createdAt: Date.now(), pid: process.pid });
		fs.writeFileSync(lock, JSON.stringify({ token: "gone", createdAt: 0, pid: GONE_PID }));
		hook.path = lock;
		hook.swap = () => {
			fs.unlinkSync(lock);
			fs.writeFileSync(lock, fresh);
		};
		expect(() => initializeWork(root, initRequest(root))).toThrow(/lock is busy/iu);
		expect(fs.readFileSync(lock, "utf8")).toBe(fresh);
		expect(litter(lock)).toEqual([]);
	});

	it("run state: a lock freed while a waiter looks at it is simply taken", () => {
		const root = folder();
		fs.writeFileSync(
			join(root, ".litcodex", "plans", "plan.md"),
			"# Plan\n\n## Todos\n- [ ] 1. First\n\n## Final verification wave\n- [ ] F1. Verify\n",
		);
		const lock = `${statePathFor(root)}.lock`;
		fs.writeFileSync(lock, JSON.stringify({ token: "other", createdAt: Date.now(), pid: process.pid }));
		hook.path = lock;
		hook.look = () => fs.unlinkSync(lock);
		expect(initializeWork(root, initRequest(root)).changed).toBe(true);
	});
});
