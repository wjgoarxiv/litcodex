import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
/** The start-work CLI of the same plugin copy; the hooks of both components run from the one folder. */
const START_WORK_CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "start-work-continuation", "dist", "cli.js");
/**
 * The user's `yes`, `yes goal` or `go` to lit-plan's approval question starts the plan's run through the same route as a
 * typed `start-work <slug>`, but the start-work hook only ever sees the literal answer. This hands the plan over so the
 * same typed-start consent is recorded for it, which makes the run user-started (zero-touch unless a stored setting says
 * otherwise), and so a run whose rows are all ticked is recorded as finished first, by the start-work component's own
 * rule. `settleOnly` (a `go` after a brief) does the second and records no consent. Returns the sentence saying an
 * earlier run was recorded as finished, else null. Never throws and never blocks the answer: without the consent the run
 * is `ask`.
 */
export function recordPlanApproval(start, cwd, sessionId, env, options = {}) {
    const selector = /^start-work (\S+)$/u.exec(start)?.[1];
    if (selector === undefined || sessionId === null || !existsSync(START_WORK_CLI))
        return null;
    try {
        const child = spawnSync(process.execPath, [START_WORK_CLI, "record-start"], {
            input: JSON.stringify({
                cwd,
                session_id: sessionId,
                selector,
                ...(options.turnId === undefined ? {} : { turn_id: options.turnId }),
                ...(options.settleOnly === true ? { settle_only: true } : {}),
            }),
            env,
            encoding: "utf8",
            timeout: 3_000,
            stdio: ["pipe", "pipe", "ignore"],
            windowsHide: true,
        });
        const settled = JSON.parse(child.stdout).settled;
        return typeof settled === "string" ? settled : null;
    }
    catch {
        // A consent that could not be recorded leaves the run in `ask`.
        return null;
    }
}
