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
 * otherwise). It records nothing else, never throws and never blocks the answer: without the consent the run is `ask`.
 */
export function recordPlanApproval(start, cwd, sessionId, env) {
    const selector = /^start-work (\S+)$/u.exec(start)?.[1];
    if (selector === undefined || sessionId === null || !existsSync(START_WORK_CLI))
        return;
    try {
        spawnSync(process.execPath, [START_WORK_CLI, "record-start"], {
            input: JSON.stringify({ cwd, session_id: sessionId, selector }),
            env,
            timeout: 3_000,
            stdio: ["pipe", "ignore", "ignore"],
            windowsHide: true,
        });
    }
    catch {
        // A consent that could not be recorded leaves the run in `ask`.
    }
}
