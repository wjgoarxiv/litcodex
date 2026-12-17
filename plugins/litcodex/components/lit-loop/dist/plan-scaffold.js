// src/plan-scaffold.ts — `plan scaffold <slug>`: the lit-plan draft generator, and `plan scaffold --check <plan>`.
//
// lit-plan runs this once before it writes a plan: it creates `.litcodex/drafts/<slug>.md` with the literal grammar
// (numbered Todos, the final verification wave, the machine-read Done when block, the orchestration line), and
// `--unclear` adds an interview block that starts with a `Q1.` question. The model fills the draft and publishes it
// through the create-only `publish-plan` route. A plain re-run over the generator's own output changes nothing; a
// draft that was edited since (or has no generator record) is replaced only with `--reset --force`, and `--reset`
// alone refuses. A lock file keeps two sessions from writing one draft at once. `--check` is `plan check`.
import { createHash } from "node:crypto";
import { closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { planCommand, SINGLE_LANE_LINE } from "./plan-check.js";
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/u;
/** A lock older than this was left by a session that died; it is taken over. */
const STALE_LOCK_MS = 60_000;
export function draftPath(cwd, slug) {
    return join(cwd, ".litcodex", "drafts", `${slug}.md`);
}
const sha = (text) => createHash("sha256").update(text).digest("hex");
function template(slug, clarity) {
    const interview = clarity === "unclear"
        ? "## Interview\nAsk these before the plan is filled; replace this block with the answers.\n\nQ1. What must be true when this is done?\n\n"
        : "";
    return `# ${slug}\n\n${interview}## Objective\n<one bounded objective; non-goals>\n\n## Todos\n- [ ] 1. <title> — action, output, verification\n\n## Final verification wave\n- [ ] F1. <verification title>\n\n## Done when\n- check: \`<one allowlisted test command, such as npm test>\`\n\n${SINGLE_LANE_LINE}\n`;
}
/** Create or reset one draft. 0 created or unchanged, 1 refused, 64 usage, 75 busy, 3 write error. */
export function scaffoldPlan(args) {
    if (!SLUG.test(args.slug))
        return { code: 64, message: `plan scaffold: "${args.slug}" is not a plan slug (a-z, 0-9, -)` };
    const path = draftPath(args.cwd, args.slug);
    const record = `${path}.scaffold`;
    const lock = `${path}.lock`;
    const now = args.now ?? Date.now();
    try {
        mkdirSync(join(args.cwd, ".litcodex", "drafts"), { recursive: true });
    }
    catch (error) {
        return { code: 3, message: `plan scaffold: ${error.message}` };
    }
    let fd;
    try {
        fd = openSync(lock, "wx");
    }
    catch {
        let stale = false;
        try {
            stale = now - statSync(lock).mtimeMs > STALE_LOCK_MS;
        }
        catch {
            stale = true;
        }
        if (!stale)
            return { code: 75, message: `plan scaffold: ${args.slug} is busy (another session is writing it)` };
        try {
            rmSync(lock, { force: true });
            fd = openSync(lock, "wx");
        }
        catch {
            return { code: 75, message: `plan scaffold: ${args.slug} is busy (another session is writing it)` };
        }
    }
    try {
        closeSync(fd);
        const next = template(args.slug, args.clarity ?? null);
        let current = null;
        try {
            current = readFileSync(path, "utf8");
        }
        catch {
            current = null;
        }
        if (current !== null) {
            let generated = null;
            try {
                generated = readFileSync(record, "utf8").trim();
            }
            catch {
                generated = null;
            }
            const own = generated === sha(current);
            if (own && args.reset !== true) {
                return {
                    code: 0,
                    message: `plan scaffold: ${relative(args.slug)} unchanged (already the generator's draft)`,
                };
            }
            if (!own && args.reset !== true) {
                return {
                    code: 1,
                    message: `plan scaffold: ${relative(args.slug)} was edited by hand; it is kept. Edit it, or pass --reset --force to replace it.`,
                };
            }
            if (!own && args.force !== true) {
                return {
                    code: 1,
                    message: `plan scaffold: ${relative(args.slug)} was edited by hand; --reset refuses to discard that without --force.`,
                };
            }
        }
        const temp = `${path}.${process.pid}.tmp`;
        writeFileSync(temp, next, "utf8");
        renameSync(temp, path);
        writeFileSync(record, `${sha(next)}\n`, "utf8");
        return { code: 0, message: `plan scaffold: wrote ${relative(args.slug)}` };
    }
    catch (error) {
        return { code: 3, message: `plan scaffold: ${error.message}` };
    }
    finally {
        rmSync(lock, { force: true });
    }
}
const relative = (slug) => `.litcodex/drafts/${slug}.md`;
const USAGE = "[lit-loop] plan scaffold: usage: plan scaffold <slug> [--clear|--unclear] [--reset [--force]] | plan scaffold --check <plan.md>\n";
/** `plan scaffold …`; the exit code of `scaffoldPlan`, or of `plan check` for `--check`. */
export function scaffoldCommand(argv, io) {
    if (argv[0] === "--check")
        return planCommand(["check", ...argv.slice(1)], io);
    const [slug, ...flags] = argv;
    const known = new Set(["--clear", "--unclear", "--reset", "--force"]);
    if (slug === undefined || slug.startsWith("--") || flags.some((flag) => !known.has(flag))) {
        io.stderr.write(USAGE);
        return 64;
    }
    if (flags.includes("--clear") && flags.includes("--unclear")) {
        io.stderr.write("[lit-loop] plan scaffold: --clear and --unclear exclude each other\n");
        return 64;
    }
    if (flags.includes("--force") && !flags.includes("--reset")) {
        io.stderr.write("[lit-loop] plan scaffold: --force needs --reset\n");
        return 64;
    }
    const result = scaffoldPlan({
        cwd: io.cwd ?? process.cwd(),
        slug,
        clarity: flags.includes("--unclear") ? "unclear" : flags.includes("--clear") ? "clear" : null,
        reset: flags.includes("--reset"),
        force: flags.includes("--force"),
    });
    (result.code === 0 ? io.stdout : io.stderr).write(`${result.message}\n`);
    return result.code;
}
