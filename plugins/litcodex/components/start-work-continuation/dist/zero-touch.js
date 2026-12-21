import { homedir, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readAutonomyMode } from "./autonomy.js";
import { consentDigest, readSeal } from "./autopilot-seal.js";
import { MAX_SKIPPED_STEPS, readAutopilot, updateAutopilot, withWork, workOf, } from "./autopilot-store.js";
import { openRows } from "./plan-rows.js";
import { canonical, protectedReason } from "./protected-paths.js";
import { commitAllowedHere, parse } from "./shell-tier.js";
import { takeSnapshot } from "./snapshot.js";
import { covers, deniedByPaths, insideProtected } from "./zero-touch-paths.js";
import { deniedByText, gitSub, RULE } from "./zero-touch-rules.js";
import { shapeHit } from "./zero-touch-shapes.js";
/**
 * Zero-touch start-work. A run whose start snapshot succeeded runs every local call and refuses only the denylist in
 * `zero-touch-rules.ts` and `zero-touch-paths.ts`. A refusal is never parked: it is listed in the run's
 * `skipped_steps` and in the end report, and nobody is asked. Without git (or when the snapshot fails) the run falls
 * back to `ask`, says so once, and the parking guard in `shell-tier.ts` applies as before.
 */
const OWN_CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");
const MAX_STORED_COMMAND = 4096;
const SKIPPED_PRINT_MAX = 20;
export const zeroTouchActive = (work) => work.autonomy === "zero-touch" && work.restore_point?.ok === true;
/** True when the typed start-work consent the hook sealed outside the workspace covers this run's plan. */
export function consentedFor(run, file) {
    const key = `codex:${run.sessionId}`;
    const consent = file.consents[key];
    return (consent !== undefined &&
        consent.plans[run.plan.relativePath] === run.facts.charterDigest &&
        readSeal(run.root, `consent:${key}`).consent === consentDigest(consent.plans, consent.at));
}
/**
 * Called once at run start (`init`): picks the mode (a stored setting, else zero-touch for a user-started run and ask
 * for one the model started), takes the snapshot a zero-touch run needs, and stores both. Never throws.
 */
export function beginZeroTouch(run, options = {}) {
    const env = options.env ?? process.env;
    let autonomy = "ask";
    let note = null;
    let restore;
    try {
        const wanted = readAutonomyMode({ env, userStarted: consentedFor(run, readAutopilot(run.root)) });
        autonomy = wanted;
        if (wanted === "zero-touch") {
            const taken = takeSnapshot(run.project, run.root, run.work.work_id, { env });
            restore = taken.ok ? { ...taken, project: run.project } : taken;
            if (!restore.ok) {
                autonomy = "ask";
                note = `Zero-touch is off for this run: there is no snapshot to restore from (${restore.reason}), so the ask guard parks what it cannot check.`;
            }
        }
        updateAutopilot(run.root, (file) => {
            const before = workOf(file, run.work.work_id, `codex:${run.sessionId}`);
            const next = {
                ...before,
                autonomy,
                ...(note === null ? {} : { autonomy_note: note }),
                ...(restore === undefined ? {} : { restore_point: restore }),
            };
            return { next: withWork(file, run.work.work_id, next), result: undefined };
        });
    }
    catch {
        return { autonomy: "ask", note: "Zero-touch could not record its start, so the ask guard applies." };
    }
    return { autonomy, note };
}
const CREDENTIAL = [
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/u,
    /\b(?:ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{20,}/u,
    /\b(?:sk|rk)[-_](?:live|test)?_?[A-Za-z0-9_-]{20,}/u,
    /\bnpm_[A-Za-z0-9]{20,}/u,
    /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/u,
    /\bxox[baprs]-[A-Za-z0-9-]{10,}/u,
    /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/u,
    /\bbearer\s+[A-Za-z0-9._~+/=-]{12,}/iu,
    /\b(?:password|passwd|secret|token|api[_-]?key|access[_-]?token)\s*[:=]\s*[^\s,;]+/iu,
    /\b[A-Za-z][A-Za-z0-9]*(?:[_-][A-Za-z0-9]+)*[_-](?:token|secret|key)\s*[:=]\s*[^\s,;]+/iu,
    /[a-z][a-z0-9+.-]*:\/\/[^/?#\s]+@/iu,
];
const plain = (text, max) => {
    const flat = text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ");
    return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`;
};
/** A code span long enough for any backticks inside. */
function span(text) {
    const body = plain(text, 400);
    const longest = Math.max(0, ...[...body.matchAll(/`+/gu)].map((found) => found[0].length));
    const fence = "`".repeat(longest + 1);
    const pad = body.startsWith("`") || body.endsWith("`") ? " " : "";
    return `${fence}${pad}${body}${pad}${fence}`;
}
/** Record one refusal (one entry per command and folder) and return the deny text. Never throws. */
export function refuse(run, rule, raw, cwd, tool, now = () => new Date().toISOString()) {
    const command = CREDENTIAL.some((pattern) => pattern.test(raw))
        ? "(withheld: the command holds a credential)"
        : raw.slice(0, MAX_STORED_COMMAND);
    try {
        const at = now();
        const row = openRows(run.facts).find((item) => item.blocked === null && item.impossible === null)?.id ?? null;
        updateAutopilot(run.root, (file) => {
            const work = workOf(file, run.work.work_id, `codex:${run.sessionId}`);
            const steps = [...(work.skipped_steps ?? [])];
            const at_ = steps.findIndex((step) => step.command === command && step.cwd === cwd);
            const found = steps[at_];
            if (found !== undefined)
                steps[at_] = { ...found, hits: found.hits + 1, last_seen: at };
            else
                steps.push({ command, cwd, rule, tool, row, at, hits: 1 });
            return {
                next: withWork(file, run.work.work_id, { ...work, skipped_steps: steps.slice(-MAX_SKIPPED_STEPS) }),
                result: undefined,
            };
        });
    }
    catch {
        // A busy or unwritable state file only loses the list entry; the call still does not run.
    }
    return {
        reason: `LitCodex start-work did not run (${rule}) ${span(command)}. This run refuses only forbidden actions, git history changes, secrets and settings, writes into .git, the state folder or outside the project and temp folders, downloads piped into a shell, and sudo; nothing was parked and nobody is asked. The step is listed in the end report for the user to run if they want it. Do not retry it or reach the same effect another way: carry on with the next step, and if a row cannot be done without it, add a \`BLOCKED: <reason>\` line under that row.`,
        ping: null,
    };
}
/** Where a zero-touch call may write: the project, the run's roots and the temp folders (not a project's siblings). */
function writableFor(run) {
    const projects = [run.project].map(canonical);
    const explicit = [run.project, ...run.roots].map(canonical);
    // Against the project, as a command's own paths are: on Windows `/tmp` is on the project's drive.
    const temps = [tmpdir(), "/tmp", "/var/tmp"].map((folder) => canonical(resolve(run.project, folder)));
    return (path) => {
        const real = canonical(path);
        return (explicit.some((root) => covers(root, real)) ||
            (temps.some((root) => covers(root, real)) &&
                !projects.some((project) => covers(dirname(project), real) && !covers(project, real))));
    };
}
function homeOf(env) {
    const home = env["HOME"];
    return typeof home === "string" && isAbsolute(home) ? home : homedir();
}
const WRAPPERS = new Set([
    "sh",
    "bash",
    "zsh",
    "dash",
    "ksh",
    "eval",
    "xargs",
    "env",
    "command",
    "exec",
    "nice",
    "nohup",
    "timeout",
    "sudo",
]);
const MENTIONS_COMMIT = /(?<![.-])\bgit\b[^\n;&|]*\bcommit\b/u;
/** A git verb that moves HEAD to another branch: a commit after it in the same call is not on the branch checked now. */
const MOVES_HEAD = new Set(["switch", "checkout", "symbolic-ref"]);
/** Rule (a), commits: only a plain `git commit` on the branch of a consented `Run charter:` runs. */
function commitRefused(command, cwd, context) {
    if (!MENTIONS_COMMIT.test(command))
        return false;
    const parsed = parse(command);
    if (parsed.held !== null)
        return true;
    let dir = cwd;
    let moved = false;
    for (const segment of parsed.segments) {
        const values = segment.words.map((word) => word.value);
        const program = basename(values[0] ?? "");
        if (program === "cd") {
            dir = resolve(dir, values[1] ?? "");
            continue;
        }
        if (program === "git") {
            const { sub, at } = gitSub(values);
            let where = dir;
            const folder = values.indexOf("-C");
            if (folder > 0 && folder < at)
                where = resolve(dir, values[folder + 1] ?? "");
            if (MOVES_HEAD.has(sub) && !values.includes("--"))
                moved = true;
            if (sub === "commit" && (moved || !commitAllowedHere(segment.words.slice(at + 1), where, context).ok))
                return true;
            continue;
        }
        if (WRAPPERS.has(program) && MENTIONS_COMMIT.test(segment.words.map((word) => word.raw).join(" ")))
            return true;
    }
    return false;
}
/** PreToolUse for a shell call of a zero-touch run: null to let it run, or the deny text. */
export function zeroTouchShell(run, command, cwd, context, env) {
    const rule = deniedByText(command) ??
        (commitRefused(command, cwd, context) ? RULE.charter : null) ??
        deniedByPaths(command, cwd, {
            secret: (path) => protectedReason(path, "read", env) !== null,
            protectedPath: (path) => insideProtected(canonical(path)) || protectedReason(path, "write", env) !== null,
            writable: writableFor(run),
            home: homeOf(env),
        }) ??
        shapeHit(command, {
            cwd,
            project: context.project,
            roots: context.roots,
            env,
            sinceMs: context.sinceMs ?? 0,
        })?.rule ??
        null;
    return rule === null ? null : refuse(run, rule, command, cwd, "Bash");
}
/** PreToolUse for a direct file tool (`apply_patch` and the like) of a zero-touch run: the deny text, or null. */
export function zeroTouchTarget(run, path, tool, env) {
    const secret = protectedReason(path, "read", env) !== null;
    const rule = secret
        ? RULE.secret
        : insideProtected(canonical(path)) || protectedReason(path, "write", env) !== null
            ? RULE.protected
            : writableFor(run)(path)
                ? null
                : RULE.outside;
    return rule === null ? null : refuse(run, rule, `${tool} ${path}`, run.project, tool);
}
const whereText = (cwd, project) => {
    if (cwd === project)
        return "";
    const rel = relative(project, cwd);
    return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel) ? rel : cwd;
};
/** The skipped steps as commands to run; a multi-line one reads as its first line and a count. */
export function skippedText(work, project) {
    const steps = work.skipped_steps ?? [];
    if (steps.length === 0)
        return "Skipped steps: none.";
    const lines = steps.slice(0, SKIPPED_PRINT_MAX).map((step, index) => {
        if (step.tool !== "Bash")
            return `${index + 1}. ${plain(step.command, 200)} (a ${step.tool} call, not a command; ${step.rule})`;
        const where = whereText(step.cwd, project);
        const cd = where === "" ? "" : `cd ${/[\s'"$`\\]/u.test(where) ? JSON.stringify(where) : where} && `;
        const parts = step.command.split(/\r\n|\r|\n/u);
        const count = parts.length > 1 ? `${parts.length} lines; ` : "";
        return `${index + 1}. ${span(`${cd}${parts[0] ?? ""}`)} (${count}${step.rule})`;
    });
    const more = steps.length > SKIPPED_PRINT_MAX
        ? `\n(${steps.length - SKIPPED_PRINT_MAX} more are kept in the run's autopilot state.)`
        : "";
    return `Skipped, not run (${steps.length}); run any you want yourself:\n${lines.join("\n")}${more}`;
}
export function restoreLine(run, work) {
    if (work.restore_point?.ok !== true)
        return "";
    const id = run.work.work_id;
    return `To put the project back as it was when the run started: ${span(`node ${OWN_CLI} restore ${id} --cwd ${run.root}`)} (add \`--exact\` to also remove files made since).`;
}
/** What a zero-touch run says when it closes as complete: its skipped steps and the restore command. */
export function completionTail(run, work) {
    return `\n${[skippedText(work, run.project), restoreLine(run, work)].filter(Boolean).join("\n")}`;
}
/** The end report of a run with nothing more it can do. It asks nothing; the next prompt is an ordinary one. */
export function endReport(run, work, checkNote) {
    const rows = run.facts.rows;
    const list = (items) => `${items.slice(0, 10).join("; ")}${items.length > 10 ? ` (+${items.length - 10} more)` : ""}`;
    const done = rows.filter((row) => row.done).map((row) => plain(row.label, 120));
    const open = rows.filter((row) => !row.done);
    const blocked = open
        .filter((row) => row.blocked !== null || row.impossible !== null)
        .map((row) => `${plain(row.label, 120)} (${plain(row.impossible ?? row.blocked ?? "no reason given", 160)})`);
    const stuck = open
        .filter((row) => row.blocked === null && row.impossible === null)
        .map((row) => plain(row.label, 120));
    const parts = [
        `LitCodex start-work ${plain(run.work.plan_name, 80)} ended by itself; nothing waits for an answer. Done: ${done.length} of ${rows.length} rows${done.length > 0 ? `: ${list(done)}` : ""}.`,
    ];
    if (blocked.length > 0)
        parts.push(`Blocked: ${list(blocked)}.`);
    if (stuck.length > 0)
        parts.push(`Not done (no row changed in the last stops): ${list(stuck)}.`);
    if (checkNote !== null)
        parts.push(checkNote);
    parts.push(skippedText(work, run.project), restoreLine(run, work));
    return parts.filter(Boolean).join("\n");
}
