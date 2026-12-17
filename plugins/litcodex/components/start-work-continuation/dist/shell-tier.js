import { lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { userInfo } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { ancestorReason, containedReason, isProtectedFileName, protectedReason, resolveLinks, } from "./protected-paths.js";
import { printsCredential, RULE } from "./zero-touch-rules.js";
import { shapeHit } from "./zero-touch-shapes.js";
const READERS = new Set([
    "pmset",
    "awk",
    "gawk",
    "mawk",
    "nawk",
    "ps",
    "cat",
    "head",
    "tail",
    "wc",
    "grep",
    "egrep",
    "fgrep",
    "rg",
    "ls",
    "find",
    "sed",
    "jq",
    "sort",
    "uniq",
    "cut",
    "diff",
    "cmp",
    "stat",
    "file",
    "echo",
    "printf",
    "pwd",
    "which",
    "type",
    "true",
    "false",
    "test",
    "[",
    "date",
    "basename",
    "dirname",
    "realpath",
    "readlink",
    "tree",
    "du",
    "df",
    "whoami",
    "uname",
    "hostname",
    "id",
    "less",
    "more",
    "nl",
    "od",
    "hexdump",
    "strings",
    "shasum",
    "sha256sum",
    "md5",
    "md5sum",
    "tr",
    "column",
    "paste",
    "comm",
    "fold",
    "expand",
    "rev",
    "seq",
    "sleep",
    "wait",
]);
const RUNNERS = new Set([
    "node",
    "npm",
    "npx",
    "pnpm",
    "yarn",
    "bun",
    "bunx",
    "deno",
    "tsx",
    "ts-node",
    "python",
    "python3",
    "pytest",
    "uv",
    "pip",
    "pip3",
    "perl",
    "ruby",
    "php",
    "make",
    "just",
    "cargo",
    "go",
    "rustc",
    "gcc",
    "cc",
    "clang",
    "tsc",
    "vitest",
    "jest",
    "biome",
    "eslint",
    "prettier",
    "bash",
    "sh",
    "zsh",
    "java",
    "javac",
    "mvn",
    "gradle",
    "dotnet",
    "swift",
]);
const OUTWARD_TOOLS = new Set([
    "curl",
    "wget",
    "ssh",
    "scp",
    "sftp",
    "rsync",
    "ftp",
    "nc",
    "ncat",
    "telnet",
    "gh",
    "hub",
    "glab",
    "docker",
    "podman",
    "kubectl",
    "helm",
    "aws",
    "gcloud",
    "gsutil",
    "az",
    "terraform",
    "pulumi",
    "heroku",
    "vercel",
    "netlify",
    "fly",
    "flyctl",
    "firebase",
    "wrangler",
    "twine",
    "gem",
    "brew",
    "apt",
    "apt-get",
    "yum",
    "dnf",
    "port",
    "launchctl",
    "systemctl",
    "crontab",
    "defaults",
    "osascript",
    "open",
    "shutdown",
    "reboot",
    "killall",
    "pkill",
    "kill",
    "security",
    "diskutil",
    "mount",
    "umount",
]);
/** Prefixes that run another program: the inner verb is still checked, and the step is held. */
const PREFIXES = new Set([
    "time",
    "nice",
    "nohup",
    "timeout",
    "stdbuf",
    "ionice",
    "chroot",
    "doas",
    "sudo",
    "command",
    "builtin",
    "exec",
    "env",
    "caffeinate",
    "!",
]);
/** Verbs whose effect the word parser cannot follow; always held. */
const HIDDEN = new Set([
    "eval",
    "source",
    ".",
    "xargs",
    "pushd",
    "popd",
    "alias",
    "unalias",
    "set",
    "shopt",
    "trap",
    "enable",
    "export",
    "unset",
    "declare",
    "typeset",
    "local",
    "readonly",
    "function",
    "exit",
    "return",
    "base64",
    "xxd",
    "openssl",
    "uudecode",
    "parallel",
    "watch",
    "script",
]);
const WRITERS = new Set([
    "touch",
    "mkdir",
    "cp",
    "mv",
    "ln",
    "rm",
    "rmdir",
    "unlink",
    "tee",
    "truncate",
    "chmod",
    "chown",
    "chgrp",
    "install",
    "dd",
    "shred",
    "patch",
]);
const DELETERS = new Set(["rm", "rmdir", "unlink", "shred"]);
/** Writers whose effect the guard does not follow (links, modes, sizes, raw copies, archives, patches): always parked. */
const ALWAYS_PARKED = new Set(["ln", "truncate", "chmod", "chown", "chgrp", "install", "dd", "shred", "patch", "tar"]);
/** The repo's own test and check scripts or targets, which run without parking inside the run's roots. */
const OWN_CHECK = /^(?:test|check|lint|build|typecheck|type-check|vet|clippy|fmt|format)(?::[\w:.-]+)?$/u;
/** Test runners and checkers that run without parking inside the run's roots. */
const TEST_RUNNERS = new Set(["vitest", "jest", "pytest", "tsc", "biome", "eslint", "prettier"]);
/** Interpreters whose first operand is the script file they run. */
const SCRIPT_RUNNERS = new Set([
    "node",
    "tsx",
    "ts-node",
    "python",
    "python3",
    "perl",
    "ruby",
    "php",
    "bash",
    "sh",
    "zsh",
]);
const GIT_READS = new Set([
    "status",
    "diff",
    "log",
    "show",
    "blame",
    "ls-files",
    "rev-parse",
    "grep",
    "describe",
    "shortlog",
    "ls-tree",
    "cat-file",
    "show-ref",
    "merge-base",
    "rev-list",
    "whatchanged",
    "name-rev",
    "for-each-ref",
    "check-ignore",
    "version",
    "help",
]);
const GIT_LOCAL = new Set([
    "add",
    "commit",
    "checkout",
    "switch",
    "restore",
    "stash",
    "branch",
    "merge",
    "rebase",
    "cherry-pick",
    "revert",
    "rm",
    "mv",
    "apply",
    "am",
    "notes",
    "worktree",
    "init",
    "bisect",
]);
const PACKAGE_RELEASE = new Set([
    "publish",
    "unpublish",
    "deprecate",
    "version",
    "dist-tag",
    "owner",
    "access",
    "adduser",
    "login",
    "logout",
    "token",
    "team",
    "org",
    "star",
    "hook",
]);
const RELEASE_SCRIPT = /publish|release|deploy|ship|bump|version|tag|push|upload|clean|reset|nuke|purge/iu;
const NAME_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/u;
/** Assess one command for an active run. Never throws. */
export function assessCommand(command, context) {
    const result = assessSafely(command, context);
    if (result.kind === "refused")
        return result;
    if (!result.mustPark)
        return result.local ? { kind: "pass", local: true } : { kind: "pass" };
    return { kind: "park", tier: result.tier, held: result.held, outward: result.outward, why: result.why };
}
/**
 * The tier a command gets when it is parked, whether or not the guard would refuse it now. Replay runs this again,
 * so a stored step that was edited, or whose folder moved, is checked against the files as they are.
 */
export function parkedTier(command, context) {
    const result = assessSafely(command, context);
    if (result.kind === "refused")
        return result;
    return { kind: "tier", tier: result.tier, held: result.held, outward: result.outward };
}
/**
 * Rules the ask guard's own word tiers already decide, so a shape hit with one of them leaves that decision alone.
 * `RULE.forbidden` is deliberately absent: the shape reader also judges programs the word tiers do not know at
 * all (a `./gradlew publish`), and for those the hit is the only verdict there is. A plain forbidden verb the
 * word tiers park as tier X never reaches the shape reader.
 */
const WORD_RULES = new Set([
    RULE.history,
    RULE.charter,
    RULE.sudo,
    RULE.download,
    RULE.protected,
    RULE.outside,
]);
function assessSafely(command, context) {
    try {
        if (printsCredential(command))
            return { kind: "refused", reason: "the command prints a credential" };
        const base = assess(command, context);
        if (base.kind === "refused" || (base.mustPark && base.tier === "X"))
            return base;
        // A command whose real program, script or setting is hidden is read as the shell reads it. The word tiers above
        // already decide a plain forbidden verb, `sudo` and a download; the shape rules add the hidden ones as tier X.
        const shape = shapeHit(command, {
            cwd: context.cwd,
            project: context.project,
            roots: context.roots,
            env: context.env,
            sinceMs: context.sinceMs ?? 0,
        });
        if (shape === null || WORD_RULES.has(shape.rule))
            return base;
        return { kind: "assessed", mustPark: true, tier: "X", held: null, outward: true, why: shape.why, local: false };
    }
    catch {
        const held = "the command could not be read";
        return { kind: "assessed", mustPark: true, tier: "X", held, outward: true, why: held, local: false };
    }
}
/**
 * Read a command by what it does. A flat `for NAME in WORDS; do …; done` whose every unrolled step only reads passes
 * as those steps would, and so does a flat `while|until LIST; do LIST; done` wait loop whose condition and body only
 * read (or sleep); any other loop is read as typed (and parks, since `for` is not a command the guard knows).
 */
function assess(command, context) {
    for (const loop of [unrolledLoop(command, context), waitLoop(command)]) {
        if (loop === null)
            continue;
        const unrolled = assessFolders(loop, context);
        if (unrolled.kind === "assessed" && !unrolled.mustPark && readsOnly(parse(loop).segments))
            return unrolled;
    }
    // `caffeinate` with only its own flags keeps the machine awake and runs nothing else.
    if (/^\s*caffeinate(?:\s+(?:-[dimsu]+|-[tw]\s+\d+))*\s*$/u.test(command))
        return { kind: "assessed", mustPark: false, tier: "B", held: null, outward: false, why: "", local: false };
    const inert = inertHeredocs(command);
    if (inert !== null)
        return assess(inert, context);
    const expanded = plainExpansions(command, context);
    if (expanded !== null) {
        const read = assessFolders(expanded, context);
        if (read.kind === "refused" || (!read.mustPark && readsOnly(parse(expanded).segments)))
            return read;
    }
    return assessFolders(command, context);
}
/**
 * A one-line `cat` or `tee` that takes a quoted here-doc (`<<'EOF'`, `<<"EOF"`): the body is never expanded or run, so
 * it is data (9.186 a). Returns the command with the body read from `/dev/null`, or null for any other shape.
 */
function inertHeredocs(command) {
    const lines = command.split("\n");
    const opening = /^\s*(?:cat|tee)\b[^<'"`$|;&]*<<-?\s*(['"])([A-Za-z_]\w*)\1([^<'"`$|;&]*)$/u.exec(lines[0] ?? "");
    if (opening === null || lines.length < 2)
        return null;
    const end = lines.findIndex((line, index) => index > 0 && line.replace(/^\t+/u, "") === opening[2]);
    if (end !== lines.length - 1)
        return null;
    return (lines[0] ?? "").replace(/<<-?\s*(['"])[A-Za-z_]\w*\1/u, "< /dev/null");
}
/** A variable name that may hold a credential: never expanded, so its use stays parked. */
const SENSITIVE_NAME = /TOKEN|SECRET|PASS|KEY|AUTH|CRED|COOKIE|SESSION|PRIVATE/iu;
const PLAIN_VALUE = /^[\w./@:+,=-]*$/u;
/**
 * The command with each `$NAME` or `${NAME}` written out from the environment the hook sees, when every one is a set,
 * plain-valued, non-secret variable the command does not assign itself; null when there is none or one is not. Only a
 * command that then reads (`echo $HOME`, `cat "$FILE"`) passes on this reading; anything else is read as typed.
 */
function plainExpansions(command, context) {
    const pattern = /\$(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))/gu;
    // Outside `echo`/`printf`, a value that names a path must stay inside the run's folders: the shell may see another
    // environment than the hook, so a path outside is never trusted on this reading.
    const printOnly = /^\s*(?:echo|printf)\s/u.test(command) && !/[;&|<>`(]/u.test(command);
    const inside = (value) => {
        if (!value.includes("/") && !value.startsWith("~"))
            return true;
        const path = resolve(context.cwd, value);
        return [context.project, ...context.roots].some((root) => path === root || path.startsWith(`${root}${sep}`));
    };
    let found = false;
    let refused = false;
    const out = command.replace(pattern, (_match, braced, bare) => {
        const name = braced ?? bare ?? "";
        const value = context.env[name];
        const assigned = new RegExp(`(?:^|[\\s;&|(])${name}=`, "u").test(command);
        if (value === undefined || !PLAIN_VALUE.test(value) || SENSITIVE_NAME.test(name) || assigned)
            refused = true;
        else if (!printOnly && !inside(value))
            refused = true;
        found = true;
        return value ?? "";
    });
    if (!found || refused || /\$/u.test(out.replace(/\$\?/gu, "")))
        return null;
    return out;
}
/** At most this many `cd` steps whose folder is unsure (2^n readings); past it the command is held. */
const MAX_UNSURE_CD = 3;
/**
 * A `cd` is followed only through `&&`: when a later step may run whether or not the `cd` worked (after `;`, `||`,
 * `&`, a newline, or a pipe straight after the `cd`), the command is read once with each such `cd` taken and once
 * with it failed, and the strictest reading wins.
 */
function assessFolders(command, context) {
    const parsed = parse(command);
    const unsure = unsureCds(parsed.segments);
    if (unsure.length > MAX_UNSURE_CD) {
        const held = "too many `cd` steps outside an `&&` chain to follow";
        return { kind: "assessed", mustPark: true, tier: "X", held, outward: true, why: held, local: false };
    }
    let merged = null;
    for (let mask = 0; mask < 2 ** unsure.length; mask += 1) {
        const skipped = new Set(unsure.filter((_, bit) => (mask >> bit) & 1));
        const result = assessVariant(command, parsed, context, skipped);
        if (result.kind === "refused")
            return result;
        merged = merged === null ? result : mergeReadings(merged, result);
    }
    return merged ?? assessVariant(command, parsed, context, new Set());
}
const TIGHT_JOIN = new Set(["&&", "|", "|&"]);
/** The `cd` steps a later step may run without (see `assessFolders`). */
function unsureCds(segments) {
    const out = [];
    segments.forEach((segment, index) => {
        if (index === segments.length - 1 || basename(peel(segment.words).verb?.value ?? "") !== "cd")
            return;
        const later = segments.slice(index + 1);
        const loose = later[0]?.before !== "&&" ||
            later.some((step) => !TIGHT_JOIN.has(step.before)) ||
            segments.slice(1, index + 1).some((step) => step.before === "||");
        if (loose)
            out.push(index);
    });
    return out;
}
function mergeReadings(a, b) {
    const tier = a.tier === "B" && b.tier === "B" ? "B" : "X";
    return {
        kind: "assessed",
        mustPark: a.mustPark || b.mustPark,
        tier,
        held: a.held ?? b.held,
        outward: tier === "X" && (a.outward || b.outward),
        why: a.mustPark || !b.mustPark ? a.why : b.why,
        local: a.local || b.local,
    };
}
function assessVariant(command, parsed, context, skipped) {
    const homes = homesOf(context.env);
    let dir = context.cwd;
    let held = parsed.held;
    let outward = held !== null;
    let mustPark = held !== null;
    let why = held ?? "";
    let tierB = held === null;
    let remoteRead = false;
    let local = false;
    const note = (reason, isOutward, isHeld = false, park = true) => {
        if (park)
            mustPark = true;
        // A local note (a write outside the granted roots but inside the project) leaves a B-shaped step B.
        if (isOutward || isHeld)
            tierB = false;
        if (isOutward)
            outward = true;
        if (isHeld && held === null)
            held = reason;
        if (why === "")
            why = reason;
    };
    for (const [at, typed] of parsed.segments.entries()) {
        // A glob that only feeds a reader is expanded here, and each name it matches is checked like a typed one.
        const segment = expandReaderGlobs(typed, dir);
        // Refusals first: a protected path, `~user`, or a bare `cd` is refused whatever else the command does.
        for (const word of [...segment.words, ...segment.writes, ...segment.reads]) {
            if (word.tildeUser)
                return { kind: "refused", reason: "it names another account's home folder (`~user`)" };
            const refusal = protectedWord(word.value, dir, homes, context.env);
            if (refusal !== null)
                return { kind: "refused", reason: refusal };
        }
        const redirected = refuseWrites(segment.writes, dir, homes, context.env);
        if (redirected !== null)
            return redirected;
        const { verb, args, prefixHeld } = peel(segment.words);
        if (prefixHeld !== null)
            note(prefixHeld, true, true);
        const flagged = [...segment.words, ...segment.writes, ...segment.reads].find((word) => word.flag !== null);
        if (flagged !== undefined)
            note(`${flagged.flag} (${flagged.raw}) is not read by the word parser`, true, true);
        if (verb === null)
            continue;
        const name = basename(verb.value);
        if (name === "cd") {
            const target = args.filter((word) => !word.value.startsWith("-") || word.value === "-");
            if (target.length === 0)
                return { kind: "refused", reason: "a bare `cd` moves to the home folder" };
            if (target[0]?.value === "-") {
                note("`cd -` returns to a folder the parser cannot know", true, true);
                dir = null;
                continue;
            }
            // The reading where this `cd` failed keeps the folder it started in.
            if (skipped.has(at))
                continue;
            // `cd` itself changes nothing; the folder it leaves is what the next segments are checked against.
            dir = resolveIn(dir, target[0]?.value ?? "", homes);
            if (!bPathOk(dir, context.project)) {
                tierB = false;
                outward = true;
            }
            continue;
        }
        if (HIDDEN.has(name)) {
            note(`\`${name}\` runs code or moves the shell in a way the guard cannot follow`, true, true);
            continue;
        }
        if (name === "git") {
            // `REV:path` (and `:path`) names a file inside a commit or the index; it is checked like a path.
            for (const word of args) {
                const spec = /^[^-:][^:]*:(?!\/\/)(.+)$|^:(?:[0-3]:)?(.+)$/u.exec(word.value);
                const inner = spec?.[1] ?? spec?.[2];
                if (inner === undefined)
                    continue;
                if (isProtectedFileName(basename(inner)))
                    return { kind: "refused", reason: `${word.value} names a secret file inside the repository` };
                const refusal = protectedWord(inner.includes("/") ? inner : `./${inner}`, dir, homes, context.env);
                if (refusal !== null)
                    return { kind: "refused", reason: refusal };
            }
            // `git -C <folder> <sub>` is judged by its own subcommand, in that folder.
            const movedTo = args[0]?.value === "-C" ? movedFolder(args[1], dir, homes) : null;
            const own = movedTo === null ? args : args.slice(2);
            const gitForm = gitWritingForm(own);
            if (movedTo !== null && GIT_READS.has(own[0]?.value ?? "") && !insideAny(movedTo, context.roots)) {
                return {
                    kind: "refused",
                    reason: `\`git -C\` reads ${movedTo}, outside the run's granted folders (a read there is never stored, so read inside the granted folders instead)`,
                };
            }
            if (gitForm !== null) {
                const refusal = refuseWrites(args, dir, homes, context.env);
                if (refusal !== null)
                    return refusal;
                tierB = false;
                note(gitForm, true);
                continue;
            }
            assessGit(args, dir, context, homes, note, () => {
                tierB = false;
            }, () => {
                remoteRead = true;
            });
            continue;
        }
        if (name === "gh" && ghRead(args)) {
            tierB = false;
            for (const write of segment.writes)
                writeCheck(write, dir, context, homes, note, false);
            continue;
        }
        if (name === "docker" && dockerListing(args)) {
            tierB = false;
            continue;
        }
        if (OUTWARD_TOOLS.has(name)) {
            note(`\`${name}\` may reach outside this machine or change it`, true);
            continue;
        }
        if (!verb.value.includes("/") && isNodeSyntaxCheck(name, args)) {
            // Only parses the file and never runs it: a read of that file, judged like any reader.
            tierB = false;
            for (const write of segment.writes)
                writeCheck(write, dir, context, homes, note, false);
            continue;
        }
        if (RUNNERS.has(name) || verb.value.includes("/")) {
            assessRunner(verb.value.includes("/") ? verb.value : name, args, dir, context, homes, note, parsed.segments.length === 1);
            tierB = false;
            for (const write of segment.writes)
                writeCheck(write, dir, context, homes, note, false);
            continue;
        }
        const inPlace = sedInPlace(name, args);
        const kind = inPlace ? "writer" : READERS.has(name) ? "reader" : WRITERS.has(name) ? "writer" : "unknown";
        const writingForm = kind === "reader" ? readerWritingForm(name, args) : null;
        if (writingForm !== null || ALWAYS_PARKED.has(name) || kind === "unknown") {
            // A verb that writes or runs something the guard does not follow: every operand is a possible write target.
            const refusal = refuseWrites(args, dir, homes, context.env) ??
                (ALWAYS_PARKED.has(name) ? refuseContaining(name, args, dir, homes, context) : null) ??
                (name === "find" && args.some((word) => word.value === "-delete")
                    ? refuseContaining(name, findRoots(args), dir, homes, context)
                    : null);
            if (refusal !== null)
                return refusal;
            tierB = false;
            if (writingForm !== null)
                note(writingForm, true);
            else if (ALWAYS_PARKED.has(name))
                note(`\`${name}\` changes files in a way the guard does not follow`, false);
            else
                note(`\`${name}\` is not a command the guard knows`, true);
            for (const write of segment.writes)
                writeCheck(write, dir, context, homes, note, false);
            continue;
        }
        if (kind === "reader") {
            tierB = false;
            const recursive = refuseRecursiveRead(name, args, dir, homes, context);
            if (recursive !== null)
                return recursive;
            const patterns = patternFiles(name, args);
            for (const file of patterns) {
                const path = resolveIn(dir, file, homes);
                if (path === null || !insideAny(path, context.roots))
                    note(`\`${name}\` reads its patterns from ${file}, outside the run's granted roots`, true);
            }
            for (const write of segment.writes)
                writeCheck(write, dir, context, homes, note, false);
            if (segment.writes.length > 0 && dir !== null && !insideAny(dir, [context.project])) {
                note("a write from a folder outside the project", true);
            }
            continue;
        }
        const refusal = refuseWrites(args, dir, homes, context.env) ??
            refuseContaining(name, args, dir, homes, context) ??
            refuseRecursiveRead(name, args, dir, homes, context);
        if (refusal !== null)
            return refusal;
        if (inPlace) {
            const files = args.filter((word, index) => index > 0 && !word.value.startsWith("-"));
            for (const file of files)
                writeCheck(file, dir, context, homes, note, true);
            tierB = false;
            continue;
        }
        if (LOCAL_STEPS.has(name))
            local = true;
        const targets = writeTargets(name, args);
        for (const target of targets)
            writeCheck(target, dir, context, homes, note, !DELETERS.has(name));
        for (const write of segment.writes)
            writeCheck(write, dir, context, homes, note, false);
        if (DELETERS.has(name)) {
            const outside = targets.some((target) => {
                const path = resolveIn(dir, target.value, homes);
                return path === null || !insideAny(path, [context.project]) || inGit(path, context.project);
            });
            if (outside)
                note(`\`${name}\` deletes outside the project or inside .git`, true);
        }
        if (!bWriter(name, args, dir, context))
            tierB = false;
    }
    // `git ls-remote <name>` among plain reads only asks the remote which refs it holds: parked, but B and not outward.
    // Beside any other step it keeps its old verdict, outward.
    let remoteChain = false;
    if (remoteRead) {
        if (held === null && !mustPark && !outward && !command.includes("\n") && isReadChain(parsed.segments)) {
            remoteChain = true;
            mustPark = true;
            why = REMOTE_READ_WHY;
        }
        else
            note("`git ls-remote` may push, rewrite or reach outside", true);
    }
    const tier = (tierB && held === null && parsed.segments.length > 0) || remoteChain ? "B" : "X";
    return { kind: "assessed", mustPark, tier, held, outward: tier === "X" ? outward : false, why, local };
}
/** Steps that make or move files inside the grants: they run without asking, and the guard logs them. */
const LOCAL_STEPS = new Set(["touch", "mkdir", "cp", "mv"]);
function sedInPlace(name, args) {
    return (name === "sed" && args.some((word) => /^-[a-zA-Z]*i/u.test(word.value) || word.value.startsWith("--in-place")));
}
/** The most names one glob may expand to; past it the glob stays unread. */
const GLOB_LIMIT = 256;
/**
 * The segment with each glob replaced by the names it matches, when the segment is a plain reader (no prefix, no
 * writing form, no in-place `sed`) and every other word is plain. Otherwise the segment as typed, globs still flagged.
 * A match that starts with `-` would read as an option, so it keeps the glob unread too.
 */
function expandReaderGlobs(segment, dir) {
    const all = [...segment.words, ...segment.writes, ...segment.reads];
    if (dir === null || !segment.words.some((word) => word.glob === true))
        return segment;
    if (all.some((word) => word.flag !== null && (word.glob !== true || !segment.words.includes(word))))
        return segment;
    const { verb, args, prefixHeld } = peel(segment.words);
    if (verb === null || prefixHeld !== null || verb.flag !== null)
        return segment;
    const name = basename(verb.value);
    if (!READERS.has(name) || sedInPlace(name, args))
        return segment;
    const words = [];
    for (const word of segment.words) {
        if (word.glob !== true) {
            words.push(word);
            continue;
        }
        const matches = expandGlob(dir, word.value);
        if (matches === null || matches.some((match) => match.startsWith("-")))
            return segment;
        // No match: the shell passes the pattern on as it is (or fails the command), so it is read as a plain word.
        const names = matches.length === 0 ? [word.value] : matches;
        for (const value of names)
            words.push({ value, raw: value, flag: null, tildeUser: false });
    }
    const expanded = peel(words);
    if (readerWritingForm(name, expanded.args) !== null)
        return segment;
    return { ...segment, words };
}
/** The names a glob matches from `dir`, in order; null when it holds more than `GLOB_LIMIT` or cannot be read. */
function expandGlob(dir, pattern) {
    const parts = pattern.split("/");
    let found = [
        pattern.startsWith("/") ? { path: sep, shown: "/" } : { path: dir, shown: "" },
    ];
    const joined = (shown, part) => shown === "" ? part : shown.endsWith("/") ? `${shown}${part}` : `${shown}/${part}`;
    for (const [index, part] of parts.entries()) {
        if (part === "") {
            // A trailing slash keeps folders only.
            if (index === parts.length - 1 && index > 0)
                found = found.filter((item) => isFolder(item.path)).map((item) => ({ ...item, shown: `${item.shown}/` }));
            continue;
        }
        if (!/[*?[]/u.test(part)) {
            found = found.map((item) => ({ path: join(item.path, part), shown: joined(item.shown, part) }));
            continue;
        }
        const match = globPattern(part);
        if (match === null)
            return null;
        const next = [];
        for (const item of found) {
            let names;
            try {
                names = readdirSync(item.path).sort();
            }
            catch {
                continue;
            }
            for (const entry of names) {
                // As in the shell, a leading dot is matched only by a pattern that starts with one.
                if ((entry.startsWith(".") && !part.startsWith(".")) || !match.test(entry))
                    continue;
                next.push({ path: join(item.path, entry), shown: joined(item.shown, entry) });
                if (next.length > GLOB_LIMIT)
                    return null;
            }
        }
        found = next;
    }
    return found.filter((item) => present(item.path)).map((item) => item.shown);
}
/** One path part of a glob as a regular expression: `*`, `?` and `[…]` (`[!…]` negated); null when it will not compile. */
function globPattern(part) {
    let out = "";
    for (let i = 0; i < part.length; i += 1) {
        const c = part[i] ?? "";
        if (c === "*")
            out += "[^/]*";
        else if (c === "?")
            out += "[^/]";
        else if (c === "[" && part.indexOf("]", i + 2) > 0) {
            const close = part.indexOf("]", i + 2);
            let body = part.slice(i + 1, close);
            const negate = body.startsWith("!") || body.startsWith("^");
            if (negate)
                body = body.slice(1);
            out += `[${negate ? "^" : ""}${body.replace(/[\\\]^[]/gu, "\\$&")}]`;
            i = close;
        }
        else
            out += c.replace(/[.*+?^${}()|[\]\\/]/gu, "\\$&");
    }
    try {
        return new RegExp(`^${out}$`, "u");
    }
    catch {
        return null;
    }
}
const LOOP = /^\s*for\s+([A-Za-z_][A-Za-z0-9_]*)\s+in\s+([^;\n]*?)\s*[;\n]\s*do\s+([\s\S]+?)\s*[;\n]\s*done\s*$/u;
const LOOP_ITEM = /^[\w./@%+,:=-]+$/u;
const LOOP_ITEMS = 32;
/**
 * A flat `for NAME in WORDS; do BODY; done` written out once per word, with `$NAME` and `${NAME}` replaced by it, or
 * null. Only plain words (globs expanded from the run's folder) of path-safe letters unroll, at most 32, and a body
 * holding another loop or a condition does not.
 */
function unrolledLoop(command, context) {
    const [, name, list, body] = LOOP.exec(command) ?? [];
    if (name === undefined || list === undefined || body === undefined)
        return null;
    if (/\b(?:for|while|until|do|done|if|then|elif|else|fi|case|esac|select|function)\b/u.test(body))
        return null;
    const parsed = parse(list);
    const segment = parsed.segments[0];
    if (parsed.held !== null || parsed.segments.length !== 1 || segment === undefined)
        return null;
    if (segment.writes.length > 0 || segment.reads.length > 0)
        return null;
    const items = [];
    for (const word of segment.words) {
        if (word.flag !== null && word.glob !== true)
            return null;
        const values = word.glob === true ? expandGlob(context.cwd, word.value) : [word.value];
        if (values === null)
            return null;
        items.push(...(values.length === 0 ? [word.value] : values));
    }
    if (items.length === 0 || items.length > LOOP_ITEMS)
        return null;
    if (!items.every((item) => LOOP_ITEM.test(item) && !item.startsWith("-")))
        return null;
    const variable = new RegExp(`\\$(?:\\{${name}\\}|${name}(?![A-Za-z0-9_]))`, "gu");
    return items.map((item) => body.replace(variable, () => item)).join("\n");
}
const WAIT_LOOP = /^\s*(?:while|until)\s+([\s\S]+?)\s*[;\n]\s*do\s+([\s\S]+?)\s*[;\n]\s*done\s*$/u;
/**
 * A flat `while|until COND; do BODY; done` written out once as its condition's and body's steps, or null; a lone `&`
 * (a background step) keeps it unread. The caller lets it pass only when every step only reads, so a nested loop or
 * condition (its keyword is read as an unknown command), a write, a program, a redirect to a file and every
 * expansion still park.
 */
function waitLoop(command) {
    const [, condition, body] = WAIT_LOOP.exec(command) ?? [];
    if (condition === undefined || body === undefined)
        return null;
    const steps = `${condition}\n${body}`;
    if (/&/u.test(steps.replace(/&&|[0-9]?>&[0-9]/gu, "")))
        return null;
    return steps;
}
/** True for a command that only reads: every step a plain reader or a git read, nothing held, no redirect. */
export function readsOnlyCommand(command) {
    const parsed = parse(command);
    return parsed.held === null && parsed.segments.length > 0 && readsOnly(parsed.segments);
}
/** Every step is a plain reader or a git read, with no redirect (but to `/dev/null`) and no in-place edit. */
function readsOnly(segments) {
    return segments.every((segment) => {
        const { verb, args, prefixHeld } = peel(segment.words);
        if (verb === null || prefixHeld !== null)
            return false;
        if (segment.writes.some((word) => word.value !== "/dev/null"))
            return false;
        const name = basename(verb.value);
        if (name === "git")
            return GIT_READS.has(args[0]?.value ?? "") && gitWritingForm(args) === null;
        return READERS.has(name) && !sedInPlace(name, args) && readerWritingForm(name, args) === null;
    });
}
function assessGit(args, dir, context, homes, note, notB, remote) {
    const first = args[0];
    if (first === undefined)
        return;
    // `git -C <folder> add|commit|<read>` is the same call made in that folder, so it is checked there; any other `-C` form
    // (a second global option, another subcommand, an empty or missing folder) stays unfollowed.
    const moved = first.value === "-C" ? movedFolder(args[1], dir, homes) : null;
    const movedSub = args[2]?.value;
    if (moved !== null && (movedSub === "add" || movedSub === "commit" || GIT_READS.has(movedSub ?? ""))) {
        assessGit(args.slice(2), moved, context, homes, note, notB, remote);
        return;
    }
    if (first.value.startsWith("-")) {
        note("git with a global option (`-C`, `-c`, …) is not followed", true);
        notB();
        return;
    }
    const sub = first.value;
    const rest = args.slice(1);
    if (GIT_READS.has(sub)) {
        notB();
        return;
    }
    if (sub === "branch" && isBranchList(rest)) {
        notB();
        return;
    }
    if (sub === "worktree" && rest[0]?.value === "list") {
        notB();
        return;
    }
    // `git remote`, `-v` and `get-url` only print the local config; `show`, `update` and `prune` reach the remote
    // and the other subcommands change the config, so those stay outward.
    if (sub === "remote" && isRemoteRead(rest)) {
        notB();
        return;
    }
    // `git ls-remote <name>` reaches the network. It is judged with the other steps of the command once all are read.
    if (sub === "ls-remote" && isRemoteNameRead(rest)) {
        notB();
        remote();
        return;
    }
    if (sub === "add") {
        const files = rest.filter((word) => !word.value.startsWith("-"));
        const flags = rest.filter((word) => word.value.startsWith("-") && word.value !== "--");
        // A glob or a pathspec magic (`:(top)`, `:/`) stages more than the words name.
        const wide = flags.length > 0 ||
            files.length === 0 ||
            files.some((word) => word.value === "." || /[*?[]/u.test(word.value) || word.value.startsWith(":"));
        if (wide) {
            note("`git add` without named files", false);
            notB();
            return;
        }
        const charteredRepo = dir === null ? null : charteredRepoOf(dir, context);
        for (const file of files) {
            const path = resolveIn(dir, file.value, homes);
            // A consented charter grants its own repository: a named file in its work tree is staged there.
            if (charteredRepo !== null &&
                path !== null &&
                !file.value.startsWith(":") &&
                insideAny(path, [charteredRepo]) &&
                !inGit(path, charteredRepo))
                continue;
            if (path === null || !insideAny(path, [context.project]) || inGit(path, context.project)) {
                note("`git add` names a path outside the project", true);
                notB();
                return;
            }
            if (!insideAny(path, context.roots))
                note("`git add` names a path outside the run's granted roots", false);
        }
        return;
    }
    notB();
    if (sub === "commit") {
        const allowed = commitAllowedHere(rest, dir, context);
        if (!allowed.ok)
            note(allowed.reason, false);
        return;
    }
    if (GIT_LOCAL.has(sub)) {
        note(`\`git ${sub}\` changes the repository`, false);
        return;
    }
    note(`\`git ${sub}\` may push, rewrite or reach outside`, true);
}
const isBranchList = (rest) => rest.every((word) => /^(?:--list|-l|--show-current|-a|-r|-v|-vv|--all)$/u.test(word.value));
const isRemoteRead = (rest) => rest.every((word) => /^(?:-v|--verbose)$/u.test(word.value)) ||
    (rest[0]?.value === "get-url" &&
        rest.slice(1).every((word) => /^(?:--push|--all)$/u.test(word.value) || !word.value.startsWith("-")));
/** `git ls-remote [--heads|--tags|--refs|-q|--exit-code] <name>`: one plain remote name, never a URL, path or `ext::`. */
function isRemoteNameRead(rest) {
    const operands = rest.filter((word) => !word.value.startsWith("-"));
    return (operands.length === 1 &&
        /^[A-Za-z0-9][\w.-]*$/u.test(operands[0]?.value ?? "") &&
        rest
            .filter((word) => word.value.startsWith("-"))
            .every((word) => /^(?:--heads|--tags|--refs|-q|--exit-code)$/u.test(word.value)));
}
/** Why a command that holds `git ls-remote <name>` parks as B; the guard's reply keys on it. */
export const REMOTE_READ_WHY = "it only asks the remote which refs it holds, so go on with the next step of the row (for example the push)";
/** A step of a read chain that may hold a `git ls-remote <name>`: a plain read, an `echo`, or that call itself. */
function plainReadStep(segment) {
    if (segment.writes.length > 0 || segment.reads.length > 0 || segment.words.some((word) => word.flag !== null))
        return false;
    const { verb, args, prefixHeld } = peel(segment.words);
    if (verb === null || prefixHeld !== null)
        return false;
    // The parser lets `$?` through unflagged, so only the exact label step (see `isReadChain`) may carry one.
    if (verb.value === "echo")
        return args.every((word) => !word.value.includes("$"));
    if (verb.value !== "git")
        return false;
    const sub = args[0]?.value ?? "";
    const rest = args.slice(1);
    if (sub === "status" || sub === "rev-parse")
        return true;
    if (sub === "branch")
        return isBranchList(rest);
    if (sub === "remote")
        return isRemoteRead(rest);
    return sub === "ls-remote" && isRemoteNameRead(rest);
}
/** `echo "<label>:$?"`: a literal word label, `$?` the only `$`, nothing after the closing quote. */
const STATUS_LABEL = /^"[A-Za-z][A-Za-z0-9_-]*:\$\?"$/u;
function isStatusLabel(segment) {
    return (segment.writes.length === 0 &&
        segment.reads.length === 0 &&
        segment.words.length === 2 &&
        segment.words[0]?.raw === "echo" &&
        STATUS_LABEL.test(segment.words[1]?.raw ?? ""));
}
/**
 * A chain of plain reads joined by `&&`, where a read part may be followed by `; echo "<label>:$?"` (the exit code
 * labelled, which models like to add). Any other separator, a label that is not exact, a label first or after another
 * label, and every other step keep the call out. A `cd` is not a plain read, so a chain holding one before or after
 * the label never qualifies: a failing `cd` would skip only up to the `;` and the later steps would run in the start
 * folder while the guard judged them in the folder `cd` names. Keep it that way if a plain read is ever added.
 */
function isReadChain(segments) {
    return segments.every((segment, index) => {
        if (isStatusLabel(segment)) {
            const before = segments[index - 1];
            return index > 0 && segment.before === ";" && before !== undefined && !isStatusLabel(before);
        }
        return (index === 0 || segment.before === "&&") && plainReadStep(segment);
    });
}
/**
 * A GitHub CLI call that only reads: `gh api <path>` (a GET: no method, field or input flag), `gh pr list`,
 * `gh pr view [N]` and `gh run view [N]`, with only output-shaping flags. Anything else stays outward.
 */
function ghRead(args) {
    const values = args.map((word) => word.value);
    const [group, verb] = values;
    const form = group === "api"
        ? { operands: 1, start: 1 }
        : (group === "pr" && (verb === "list" || verb === "view")) || (group === "run" && verb === "view")
            ? { operands: verb === "list" ? 0 : 1, start: 2 }
            : null;
    if (form === null)
        return false;
    const valued = group === "api" ? ["--jq", "-q"] : ["--jq", "-q", "--json", "-R", "--repo"];
    let operands = 0;
    for (let index = form.start; index < values.length; index += 1) {
        const value = values[index] ?? "";
        if (valued.includes(value)) {
            if (index + 1 >= values.length)
                return false;
            index += 1;
            continue;
        }
        if (valued.some((flag) => flag.startsWith("--") && value.startsWith(`${flag}=`)))
            continue;
        if (value.startsWith("-"))
            return false;
        operands += 1;
    }
    // GraphQL always posts, so `gh api graphql` is never a plain read.
    return group === "api" ? operands === 1 && values[1] !== "graphql" : operands <= form.operands;
}
/** A docker filter value: `key=value` where both sides are path-safe word characters. */
const DOCKER_FILTER_RE = /^[\w.-]+=[\w.:/@-]*$/u;
/** A docker last/num value: a plain integer. */
const DOCKER_NUM_RE = /^\d+$/u;
/**
 * A `docker ps` or `docker images` call with only listing flags and no operand. A `--format` Go template
 * prints fields and starts nothing. Every other docker verb stays outward.
 */
function dockerListing(args) {
    const verb = args[0]?.value;
    if (verb !== "ps" && verb !== "images")
        return false;
    for (let index = 1; index < args.length; index += 1) {
        const value = args[index]?.value ?? "";
        if (value === "-a" ||
            value === "-q" ||
            value === "--all" ||
            value === "--quiet" ||
            value === "--no-trunc" ||
            value === "--digests")
            continue;
        if (value === "--format") {
            if (index + 1 >= args.length)
                return false;
            index += 1;
            continue;
        }
        if (value === "--filter" || value === "-f") {
            if (index + 1 >= args.length)
                return false;
            if (!DOCKER_FILTER_RE.test(args[index + 1]?.value ?? ""))
                return false;
            index += 1;
            continue;
        }
        if (value === "--last" || value === "-n") {
            if (index + 1 >= args.length)
                return false;
            if (!DOCKER_NUM_RE.test(args[index + 1]?.value ?? ""))
                return false;
            index += 1;
            continue;
        }
        if (value.startsWith("--format="))
            continue;
        if (value.startsWith("--filter=") && DOCKER_FILTER_RE.test(value.slice("--filter=".length)))
            continue;
        return false;
    }
    return true;
}
/** The existing folder a `git -C <folder>` word names, or null for a missing, empty or unresolved word. */
function movedFolder(word, dir, homes) {
    if (word === undefined || word.flag !== null || word.value === "")
        return null;
    const path = resolveIn(dir, word.value, homes);
    if (path === null)
        return null;
    try {
        return lstatSync(canonicalOf(path)).isDirectory() ? path : null;
    }
    catch {
        return null;
    }
}
/** The root of `dir`'s repository when a consented charter covers it on its checked-out branch, else null. */
function charteredRepoOf(dir, context) {
    if (context.commitAllowed === undefined)
        return null;
    const repo = repoOf(dir);
    if (repo === null)
        return null;
    const branch = headBranch(repo.gitDir);
    return branch !== null && context.commitAllowed(repo.root, branch) ? repo.root : null;
}
export function commitAllowedHere(rest, dir, context) {
    const no = (reason) => ({ ok: false, reason });
    const messageFiles = [];
    for (let index = 0; index < rest.length; index += 1) {
        const value = rest[index]?.value ?? "";
        if (value === "-F" || value === "--file")
            messageFiles.push(rest[index + 1]?.value ?? "");
        if (value === "-m" || value === "-F" || value === "--message" || value === "--file") {
            index += 1;
            continue;
        }
        if (value.startsWith("--file="))
            messageFiles.push(value.slice("--file=".length));
        if (/^--(?:message|file)=/u.test(value))
            continue;
        if (/^-[aq]+$/u.test(value) || value === "--all" || value === "--quiet")
            continue;
        if (/^-[aq]*m./u.test(value))
            continue;
        return no(`\`git commit ${value}\` is not a plain charter commit`);
    }
    if (context.commitAllowed === undefined || dir === null)
        return no("a commit needs a consented `Run charter:` line");
    const repo = repoOf(dir);
    if (repo === null)
        return no("a commit outside a Git repository");
    const branch = headBranch(repo.gitDir);
    if (branch === null)
        return no("a commit on a detached HEAD");
    for (const file of messageFiles) {
        // Git reads `-F` relative to the folder it runs in; the message must come from the repository being committed.
        const path = file === "" ? null : resolveIn(dir, file, []);
        if (path === null || !insideAny(path, [repo.root]) || inGit(path, repo.root))
            return no(`the commit message file ${file} is outside the repository ${repo.root}`);
    }
    return context.commitAllowed(repo.root, branch)
        ? { ok: true }
        : no(`a commit on \`${branch}\` in ${repo.root} is not covered by a consented \`Run charter:\` line`);
}
/**
 * Runners. Only the repo's own test and check commands, an npm script the project's package.json declares (see
 * `npmScriptVerdict`), the known test runners and a script runner on a file inside the run's roots run without
 * parking; anything else a runner does (install, fetch, `go run`, a script outside the project, an undeclared or
 * releasing package script) parks as X. A script inside the project can still do anything its author
 * wrote: that indirection is the documented residual.
 */
function assessRunner(name, args, dir, context, homes, note, alone) {
    if (name === "npm" && args.some(isNpmPrefix)) {
        const prefixed = npmPrefixed(args, dir, homes);
        if (typeof prefixed === "string")
            note(prefixed, true);
        else
            assessRunner(name, prefixed.args, prefixed.dir, context, homes, note, alone);
        return;
    }
    const first = args.find((word) => !word.value.startsWith("-"))?.value ?? "";
    const inRoots = (value) => {
        if (value.startsWith("-"))
            return false;
        const path = resolveIn(dir, value, homes);
        return path !== null && insideAny(path, context.roots);
    };
    if (isOwnReadOnlyHelper(name, args, dir, homes, context, alone) || isVersionRead(name, args)) {
        if (dir === null || !insideAny(dir, context.roots))
            note(`\`${name}\` runs outside the run's granted roots`, true);
        return;
    }
    if (name.includes("/")) {
        if (!inRoots(name))
            note(`the script ${name} is outside the run's granted roots`, true);
        else if (dir === null || !insideAny(dir, context.roots))
            note(`\`${name}\` runs outside the run's granted roots`, true);
        return;
    }
    // A real file (or, with `dirOk`, a folder) inside the roots: never `-`, a link, a FIFO or a device.
    const isEntry = (value, dirOk = false) => {
        if (value === "-" || !inRoots(value))
            return false;
        const path = resolveIn(dir, value, homes);
        try {
            const stat = path === null ? null : lstatSync(path);
            return stat !== null && (stat.isFile() || (dirOk && stat.isDirectory()));
        }
        catch {
            return false;
        }
    };
    const npmNote = name === "npm" ? npmScriptVerdict(args, dir, inRoots) : undefined;
    const runnerNote = npmNote !== undefined ? npmNote : assessRunnerForm(name, first, args, inRoots, isEntry, note);
    if (runnerNote !== null) {
        note(runnerNote, true);
        return;
    }
    if (dir === null || !insideAny(dir, context.roots))
        note(`\`${name}\` runs outside the run's granted roots`, true);
}
const isNpmPrefix = (word) => word.value === "--prefix" || word.value.startsWith("--prefix=");
/**
 * `npm --prefix <folder>` (or `--prefix=<folder>`) is the same call made in that folder, so the rest of it is judged
 * there: the folder must hold a `package.json`, and the roots decide as they do for any folder. Returns the call without
 * the prefix and its folder, or why it parks.
 */
function npmPrefixed(args, dir, homes) {
    const rest = [];
    const folders = [];
    for (let index = 0; index < args.length; index += 1) {
        const word = args[index];
        if (word.value === "--prefix") {
            const value = args[index + 1];
            folders.push(value === undefined || value.flag !== null ? undefined : value.value);
            index += 1;
        }
        else if (word.value.startsWith("--prefix=")) {
            folders.push(word.flag === null ? word.value.slice("--prefix=".length) : undefined);
        }
        else
            rest.push(word);
    }
    const folder = folders.length === 1 ? folders[0] : undefined;
    if (folder === undefined || folder === "" || folder.startsWith("-"))
        return "`npm --prefix` needs exactly one plain folder";
    const path = dir === null ? null : resolveIn(dir, folder, homes);
    try {
        if (path !== null && lstatSync(join(path, "package.json")).isFile())
            return { args: rest, dir: path };
    }
    catch {
        // No readable package.json: the call parks below.
    }
    return `\`npm --prefix ${folder}\` names a folder without its own package.json`;
}
/**
 * `npm test|t [-- ARGS]` and `npm run|run-script NAME [-- ARGS]`, judged against the nearest package.json above the
 * folder the call runs in: undefined when the call is not this form (the older runner rules judge it), null when it
 * runs, or why it parks. It runs when the name is one of the repo's own checks, or is declared in a package.json inside
 * the run's roots, and neither the script, its pre/post hooks nor a script they call releases (`scriptReleases`). Every
 * argument after `--` that reads as a path must lie inside the roots.
 */
function npmScriptVerdict(args, dir, inRoots) {
    const values = args.map((word) => word.value);
    const verb = values[0];
    const named = verb === "test" || verb === "t" ? "test" : verb === "run" || verb === "run-script" ? values[1] : undefined;
    if (named === undefined || named.startsWith("-") || dir === null || args.some((word) => word.flag !== null))
        return undefined;
    const extra = values.slice(verb === "test" || verb === "t" ? 1 : 2);
    const found = packageScripts(dir);
    if (found !== null && (found.scripts === null || scriptReleases(found.scripts, named, 0)))
        return `the package script \`${named}\`, its pre/post hooks or a script it runs may publish, tag or push, or cannot be followed`;
    if (RELEASE_SCRIPT.test(named))
        return `the package script \`${named}\` may release, push or delete`;
    if (extra.length > 0 && extra[0] !== "--")
        return undefined;
    for (const value of extra.slice(1)) {
        const operand = value.startsWith("-") ? value.slice(value.indexOf("=") + 1 || value.length) : value;
        if (/^[./~]|\//u.test(operand) && !inRoots(operand))
            return `the argument ${value} names a path outside the run's granted roots`;
    }
    if (verb === "t" || OWN_CHECK.test(named))
        return null;
    if (found !== null && found.scripts !== null && Object.hasOwn(found.scripts, named) && inRoots(found.folder))
        return null;
    return `\`npm run ${named}\` is not a script this project's package.json declares`;
}
/** The `scripts` of the nearest package.json at or above `dir` (null when it cannot be read), or null with none. */
function packageScripts(dir) {
    for (let folder = dir;; folder = dirname(folder)) {
        const file = join(folder, "package.json");
        if (present(file)) {
            try {
                const scripts = JSON.parse(readFileSync(file, "utf8")).scripts ?? {};
                return {
                    folder,
                    scripts: typeof scripts === "object" && scripts !== null ? scripts : null,
                };
            }
            catch {
                return { folder, scripts: null };
            }
        }
        if (dirname(folder) === folder)
            return null;
    }
}
/** A script step outside the package managers that commits, pushes, tags, resets, cleans, configures or cuts a release. */
const RELEASE_BODY = /\bgit\b[^\n;&|]*\b(?:commit|push|tag|reset|clean|config)\b|\bgh\b[^\n;&|]*\brelease\b|\bchangeset\b[^\n;&|]*\b(?:publish|version)\b|\b(?:semantic-release|release-it)\b/iu;
/** Each package-manager step of a script body: the words after `npm`, `pnpm`, `yarn` or `bun` up to `;`, `&` or `|`. */
const MANAGER_STEP = /(?:^|[\s;&|(])(?:npm|pnpm|yarn|bun)(?=[ \t])([^\n;&|]*)/gu;
const MANAGER_RELEASE = new Set(["publish", "version", "dist-tag"]);
/**
 * A package-manager step that publishes, bumps a version or moves a dist-tag: any whole word of it (quotes stripped)
 * is `publish`, `version` or `dist-tag`. That covers the subcommand however many flags and values come before it
 * (`npm --registry <url> publish`, `yarn npm publish`), while `--version`, `-v`, `check:version` and `version:check`
 * are other words and still run.
 */
function managerReleases(body) {
    for (const [, rest] of body.matchAll(MANAGER_STEP)) {
        const words = (rest ?? "").split(/\s+/u).map((word) => word.replace(/^["']+|["']+$/gu, ""));
        if (words.some((word) => MANAGER_RELEASE.has(word)))
            return true;
    }
    return false;
}
/** A call that runs a script of another package, or through a variable: the guard cannot follow it. */
const UNFOLLOWED_CALL = /\b(?:npm|pnpm|yarn|bun)\b[^\n;&|]*\s(?:--prefix|--workspaces?|-w|-ws|-C|--dir|--filter|--cwd)\b|\$\{?npm_execpath\b/iu;
/** `npm run NAME` (any of the four managers), `npm test|t|start|stop|restart`, and `npm-run-all`/`run-s`/`run-p` lists. */
const SCRIPT_CALL = /\b(?:npm|pnpm|yarn|bun)[ \t]+(?:run(?:-script)?[ \t]+([^\s;&|]+)|(test|t|start|stop|restart)\b)|\b(?:npm-run-all|run-s|run-p)((?:[ \t]+[^\s;&|]+)*)/gu;
/** How many script calls deep `scriptReleases` follows; a call past it counts as a release. */
const SCRIPT_DEPTH = 3;
/**
 * Whether running `name` (with its `pre`/`post` hooks) reaches a release step. Every script it calls is followed to its
 * own body, up to `SCRIPT_DEPTH` calls deep; a body that is not a string, and a call that names an undeclared script,
 * holds a glob or a quote, or lies deeper, count as one.
 */
function scriptReleases(scripts, name, depth) {
    for (const key of [`pre${name}`, name, `post${name}`]) {
        if (!Object.hasOwn(scripts, key))
            continue;
        const body = scripts[key];
        if (typeof body !== "string" || RELEASE_BODY.test(body) || managerReleases(body) || UNFOLLOWED_CALL.test(body))
            return true;
        for (const [, run, verb, list] of body.matchAll(SCRIPT_CALL)) {
            const called = run !== undefined
                ? [run]
                : verb !== undefined
                    ? [verb === "t" ? "test" : verb]
                    : (list ?? "")
                        .trim()
                        .split(/[ \t]+/u)
                        .filter((word) => word !== "" && !word.startsWith("-"));
            for (const next of called) {
                if (!/^[\w.:-]+$/u.test(next) || !Object.hasOwn(scripts, next) || depth >= SCRIPT_DEPTH)
                    return true;
                if (scriptReleases(scripts, next, depth + 1))
                    return true;
            }
        }
    }
    return false;
}
/**
 * This package's own CLI: `dist/cli.js` next to the folder this module sits in (the hooks run from the same
 * plugin copy, so the model's `<plugin-root>/components/start-work-continuation/dist/cli.js` is this file).
 */
const OWN_CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");
/** The lit-loop CLI of the same plugin copy, whose `stage` route only records the LIT card's stage for this session. */
const LOOP_CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "lit-loop", "dist", "cli.js");
/**
 * `node <own cli.js> analyze-plan`, or the lit-loop CLI's `stage` marker and `plan check <plan>.md`: `analyze-plan` only reads
 * a plan on stdin and prints a progress object, so it runs without parking. `init`, `transition`, `publish-plan` and `doctor` write or report
 * lifecycle state and stay parked, and a `cli.js` anywhere else is just a script outside the roots.
 */
function isOwnReadOnlyHelper(name, args, dir, homes, context, alone) {
    if (interpreterKey(name) !== "node")
        return false;
    const script = resolveIn(dir, args[0]?.value ?? "-", homes);
    if (script === null)
        return false;
    const route = args[1]?.value;
    if (route === "analyze-plan" && args.length === 2)
        return fold(canonicalOf(script)) === fold(canonicalOf(OWN_CLI));
    // `publish-plan --cwd <the run's project> --slug <slug>` only creates `.litcodex/plans/<slug>.md` there and never
    // overwrites one; lit-plan uses it, so it runs inside a run (9.184). Any other folder or flag shape parks.
    if (route === "publish-plan" && args.length === 6 && fold(canonicalOf(script)) === fold(canonicalOf(OWN_CLI))) {
        const [, , cwdFlag, folder, slugFlag, slug] = args.map((word) => word.value);
        if (cwdFlag !== "--cwd" || slugFlag !== "--slug" || dir === null || folder === undefined)
            return false;
        if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u.test(slug ?? ""))
            return false;
        const target = resolveIn(dir, folder, homes);
        return target !== null && fold(canonicalOf(target)) === fold(canonicalOf(context.project));
    }
    // `stage` writes one record under the project's own `.litcodex/workflow-stack/`; review-work asks for it.
    if (route === "stage")
        return fold(canonicalOf(script)) === fold(canonicalOf(LOOP_CLI));
    // `plan check <plan>.md` only reads the plan and prints whether its orchestration is complete: it writes nothing and
    // never runs the plan's `## Done when` check, so the plan need only sit inside the run's granted roots.
    if (route === "plan" && args.length === 4 && args[2]?.value === "check") {
        if (fold(canonicalOf(script)) !== fold(canonicalOf(LOOP_CLI)))
            return false;
        const plan = args[3];
        if (dir === null || plan === undefined || plan.flag !== null || plan.value.startsWith("-"))
            return false;
        if (!plan.value.endsWith(".md"))
            return false;
        const path = resolveIn(dir, plan.value, homes);
        // `insideAny` resolves every link first, so a `.md` link inside the roots that points outside parks.
        return path !== null && insideAny(path, context.roots);
    }
    // `goal propose <plan>.md` (nothing else) writes the project's own litgoal state and dry-runs the plan's `check:`;
    // `goal set`, `goal clear`, `--loop` and free text stay parked.
    if (route === "goal" &&
        args.length === 4 &&
        args[2]?.value === "propose" &&
        fold(canonicalOf(script)) === fold(canonicalOf(LOOP_CLI))) {
        const plan = args[3];
        // Alone in its call: a chained step could rewrite the plan after it was read here.
        if (!alone || dir === null)
            return false;
        if (plan === undefined || plan.flag !== null || plan.value.startsWith("-") || !plan.value.endsWith(".md"))
            return false;
        const path = resolveIn(dir, plan.value, homes);
        if (path === null || !insideAny(path, context.roots))
            return false;
        return planCheckRunsUnparked(path, { ...context, cwd: dir });
    }
    return false;
}
/**
 * The dry run of `goal propose` executes the plan's `## Done when` `check:` once. The call is exempt only when that
 * check would itself run unparked here; a plan that cannot be read, or whose check parks or is refused, parks the call.
 * A plan with no `check:` runs nothing.
 */
function planCheckRunsUnparked(planPath, context) {
    let text;
    try {
        if (lstatSync(planPath).size > 1_000_000)
            return false;
        text = readFileSync(planPath, "utf8");
    }
    catch {
        return false;
    }
    const lines = text.split(/\r?\n/u);
    const start = lines.findIndex((line) => /^##\s+Done when\s*$/iu.test(line));
    if (start === -1)
        return true;
    for (const line of lines.slice(start + 1)) {
        if (/^##\s/u.test(line))
            break;
        const match = /^\s*(?:[-*]\s+)?check:\s*`([^`\n]+)`\s*$/u.exec(line);
        if (match?.[1] !== undefined)
            return assessCommand(match[1].trim(), context).kind === "pass";
    }
    return true;
}
/** `node -v|--version` and `python -V|--version` only print the version. */
function isVersionRead(name, args) {
    const key = interpreterKey(name);
    const value = args[0]?.value;
    if (args.length !== 1 || value === undefined)
        return false;
    if (key === "node")
        return value === "-v" || value === "--version";
    return key === "python" && (value === "-V" || value === "--version");
}
/** `node --check <file>` and `node -c <file>`: one plain file operand, which node parses and never runs. */
function isNodeSyntaxCheck(name, args) {
    const file = args[1];
    return (interpreterKey(name) === "node" &&
        args.length === 2 &&
        (args[0]?.value === "--check" || args[0]?.value === "-c") &&
        file !== undefined &&
        file.flag === null &&
        file.value !== "" &&
        !file.value.startsWith("-"));
}
/** Why a runner call parks, or null when it is one of the forms that run; may note a hold itself. */
function assessRunnerForm(name, first, args, inRoots, isEntry, note) {
    const key = interpreterKey(name);
    if (key !== null) {
        const verdict = interpreterVerdict(name, key, args, isEntry);
        if (verdict?.held !== undefined)
            note(verdict.held, true, true);
        return verdict === null ? null : (verdict.held ?? verdict.reason ?? null);
    }
    const held = runnerHeld(name, args);
    if (held !== null) {
        note(held, true, true);
        return held;
    }
    if (["npm", "pnpm", "yarn", "bun"].includes(name)) {
        if (PACKAGE_RELEASE.has(first))
            return `\`${name} ${first}\` changes a registry or an account`;
        if (args.some((word) => word.value === "-g" || word.value === "--global" || word.value === "--location=global"))
            return `\`${name}\` with a global install writes outside the project`;
        const script = first === "run" || first === "run-script"
            ? (args.find((w, i) => i > 0 && !w.value.startsWith("-") && w.value !== first)?.value ?? "")
            : first;
        if (RELEASE_SCRIPT.test(script))
            return `the package script \`${script}\` may release, push or delete`;
        if (first === "t" || OWN_CHECK.test(script))
            return null;
        if (name === "bun" && first !== "run" && /\.[cm]?[jt]sx?$/u.test(first)) {
            return inRoots(first) ? null : `the script ${first} is outside the run's granted roots`;
        }
        return `\`${name} ${first}\` is not one of the repo's own test or check commands`;
    }
    if (name === "make" || name === "just") {
        const targets = args.filter((word) => !word.value.startsWith("-") && !NAME_ASSIGNMENT.test(word.value));
        if (targets.some((word) => RELEASE_SCRIPT.test(word.value)))
            return `the \`${name}\` target may release, push or delete`;
        if (targets.length > 0 && targets.every((word) => OWN_CHECK.test(word.value)))
            return null;
        return `the \`${name}\` target is not one of the repo's own test or check targets`;
    }
    if (["cargo", "go", "deno", "swift", "dotnet", "mvn", "gradle"].includes(name)) {
        if (OWN_CHECK.test(first))
            return null;
        return `\`${name} ${first}\` is not one of the repo's own test or check commands`;
    }
    if (TEST_RUNNERS.has(name))
        return null;
    if (SCRIPT_RUNNERS.has(name)) {
        const script = scriptOperand(args);
        if (script === null)
            return `\`${name}\` without a script file`;
        if (shellFlags(args).some((value) => value.startsWith("--") && value !== "--"))
            return `\`${name}\` with a long option may load code the guard does not follow`;
        return isEntry(script) ? null : `the script ${script} is not a file inside the run's granted roots`;
    }
    return `\`${name}\` runs code the guard does not follow`;
}
/** A nested shell, or inline code for `deno` and `bun`: the hold reason, or null. */
function runnerHeld(name, args) {
    if ((name === "bash" || name === "sh" || name === "zsh") &&
        args.some((word) => /^-[A-Za-z]*c[A-Za-z]*$/u.test(word.value))) {
        return `a nested shell (\`${name} -c\`) hides the command it runs`;
    }
    // With no script, the shell reads its commands from stdin, which hides them as `-c` does.
    if ((name === "bash" || name === "sh" || name === "zsh") && scriptOperand(args) === null) {
        return `a shell with no script file (\`${name}\` reading stdin) hides the commands it runs`;
    }
    // Any option before the script (`-s`, `-Bs`, `--rcfile`) may change what runs; only a bare script is followed.
    if ((name === "bash" || name === "sh" || name === "zsh") && shellFlags(args).length > 0) {
        return `a shell option before the script (\`${name} ${shellFlags(args).join(" ")}\`) may change what it runs`;
    }
    if ((name === "deno" || name === "bun") && args.some((word) => looksLikeInlineCode("ecpr", word.value)))
        return `\`${name}\` with inline code hides what it runs`;
    return null;
}
/** `--eval`, `--print`, or a short cluster holding one of the code letters anywhere. Used only to pick held over X. */
function looksLikeInlineCode(code, value) {
    if (/^--(?:eval|print)(?:=|$)/u.test(value))
        return true;
    return /^-[^-]/u.test(value) && [...value.slice(1)].some((letter) => code.includes(letter));
}
const NUMBER = (value) => /^\d+$/u.test(value);
const NAME = (value) => /^[\w.:-]+$/u.test(value);
const ANY_TEXT = (value) => value !== "";
/** A folder added to the module search path: only one inside the run's roots, or a module there would load. */
const ROOT_FOLDER = (value, isEntry) => isEntry(value, true);
/** A node test reporter is imported as code: a built-in name or a real file inside the roots, never a URL or package. */
const TEST_REPORTER = (value, isEntry) => ["spec", "tap", "dot", "junit", "lcov"].includes(value) || (/^\.{0,2}\//u.test(value) && isEntry(value));
/** A python warning filter imports a dotted category, so the category field must be a bare built-in name. */
const WARNING_FILTER = (value) => /^[\w]*(?::[^:]*(?::\w*(?::[^:]*(?::\d*)?)?)?)?$/u.test(value);
/** Python `-X` options that load nothing. */
const PYTHON_X = (value) => /^(?:dev|utf8(?:=[01])?|importtime|tracemalloc(?:=\d+)?|faulthandler|warn_default_encoding|no_debug_ranges|frozen_modules=(?:on|off)|int_max_str_digits=\d+)$/u.test(value);
const INTERPRETER_FLAGS = {
    node: {
        long: [
            "--test",
            "--no-warnings",
            "--no-deprecation",
            "--enable-source-maps",
            "--trace-warnings",
            "--trace-uncaught",
            "--experimental-vm-modules",
            "--experimental-strip-types",
        ],
        longValue: {
            "--title": ANY_TEXT,
            "--input-type": (value) => value === "module" || value === "commonjs",
            "--conditions": NAME,
            "--stack-size": NUMBER,
            "--max-old-space-size": NUMBER,
            "--test-reporter": TEST_REPORTER,
            "--test-name-pattern": ANY_TEXT,
            "--test-concurrency": NUMBER,
            "--test-timeout": NUMBER,
        },
        short: "",
        shortValue: { C: NAME },
        code: "ecpr",
    },
    python: { long: [], longValue: {}, short: "BIEsSuOPq", shortValue: { W: WARNING_FILTER, X: PYTHON_X }, code: "c" },
    perl: { long: [], longValue: {}, short: "wWTt", shortValue: { I: ROOT_FOLDER }, code: "ecpnlE0" },
    ruby: {
        long: [],
        longValue: { "--encoding": NAME },
        short: "w",
        shortValue: { I: ROOT_FOLDER, E: NAME },
        code: "ecpnl0",
    },
    php: { long: [], longValue: {}, short: "nq", shortValue: {}, code: "ecprBRE" },
    // tsx and ts-node read flags of their own (`ts-node -C <compiler>` loads a module), so they get none: a script only.
    ts: { long: [], longValue: {}, short: "", shortValue: {}, code: "ecpr" },
};
/**
 * The arguments `python -m pytest` and `python -m unittest` may take: they load plugins, configs and test folders,
 * so every word is checked. Paths (and a pytest node id's file part) must be files or folders inside the roots.
 */
const TEST_MODULE_FLAGS = {
    pytest: {
        long: ["--quiet", "--verbose", "--exitfirst", "--lf", "--ff", "--no-header", "--strict-markers"],
        longValue: {
            "--tb": (value) => /^(?:auto|long|short|line|native|no)$/u.test(value),
            "--maxfail": NUMBER,
            "--durations": NUMBER,
        },
        short: "qvxsl",
        shortValue: {
            k: ANY_TEXT,
            m: ANY_TEXT,
            r: (value) => /^[a-zA-Z]+$/u.test(value),
            // `-p name` imports a plugin; only switching one off is allowed.
            p: (value) => /^no:[\w.-]+$/u.test(value),
        },
        code: "",
    },
    unittest: {
        long: ["--verbose", "--quiet", "--failfast", "--buffer", "--catch"],
        longValue: {},
        short: "vqfbc",
        shortValue: { k: ANY_TEXT, s: ROOT_FOLDER, t: ROOT_FOLDER, p: (value) => /^[\w.*?-]+$/u.test(value) },
        code: "",
    },
};
/** The words after `python -m pytest|unittest`, read against that module's allow-list. */
function testModuleArgsSafe(module, args, isEntry) {
    const spec = TEST_MODULE_FLAGS[module];
    for (let index = 0; index < args.length; index += 1) {
        const value = args[index]?.value ?? "";
        if (!value.startsWith("-") || value === "-") {
            if (module === "unittest" && value === "discover" && index === 0)
                continue;
            // unittest names test modules by dotted name; pytest names files, folders or `file::test` ids.
            if (module === "unittest" && /^[A-Za-z_][\w.]*$/u.test(value))
                continue;
            if (!isEntry(value.split("::")[0] ?? "", true))
                return false;
            continue;
        }
        if (value.startsWith("--")) {
            const equals = value.indexOf("=");
            const flag = equals < 0 ? value : value.slice(0, equals);
            const check = spec.longValue[flag];
            if (check !== undefined) {
                const given = equals < 0 ? args[index + 1]?.value : value.slice(equals + 1);
                if (given === undefined || !check(given, isEntry))
                    return false;
                if (equals < 0)
                    index += 1;
                continue;
            }
            if (equals < 0 && spec.long.includes(flag))
                continue;
            return false;
        }
        const letters = value.slice(1);
        for (let at = 0; at < letters.length; at += 1) {
            const letter = letters[at] ?? "";
            const check = spec.shortValue[letter];
            if (check !== undefined) {
                const attached = letters.slice(at + 1);
                const given = attached === "" ? args[index + 1]?.value : attached;
                if (given === undefined || !check(given, isEntry))
                    return false;
                if (attached === "")
                    index += 1;
                break;
            }
            if (!spec.short.includes(letter))
                return false;
        }
    }
    return true;
}
/** Python modules whose `-m` form runs the repo's own tests: everything after the module is its own argument. */
const PYTHON_TEST_MODULES = new Set(["pytest", "unittest"]);
function interpreterKey(name) {
    if (name.startsWith("python"))
        return "python";
    if (name === "node")
        return "node";
    if (name === "tsx" || name === "ts-node")
        return "ts";
    return name === "perl" || name === "ruby" || name === "php" ? name : null;
}
/**
 * Read an interpreter call against its allow-list. It runs only when every word before the script is a listed flag
 * (with its value) and the script is a real file inside the run's roots; the words after the script are its own
 * arguments. `node --test` runs with no script, on paths inside the roots; `python -m pytest|unittest` runs too.
 * Returns null to run, `{ held }` for a word that looks like inline code, or `{ reason }` to park as X.
 */
function interpreterVerdict(name, key, args, isEntry) {
    const spec = INTERPRETER_FLAGS[key];
    // An unknown flag may take the next word as its value, so any later word may be the inline code.
    const unknown = (word) => args.some((arg) => looksLikeInlineCode(spec.code, arg.value))
        ? { held: `\`${name}\` with inline code hides what it runs` }
        : { reason: `\`${name}\` with the flag \`${word}\`, which the guard does not know` };
    const badValue = (flag) => args.some((arg) => looksLikeInlineCode(spec.code, arg.value))
        ? { held: `\`${name}\` with inline code hides what it runs` }
        : { reason: `\`${name} ${flag}\` with a value the guard does not accept (it may load code)` };
    let testMode = false;
    for (let index = 0; index < args.length; index += 1) {
        const value = args[index]?.value ?? "";
        if (value === "--" || !value.startsWith("-") || value === "-") {
            // `-` is standard input, never a script file, even when a file of that name exists.
            const script = value === "--" ? (args[index + 1]?.value ?? "") : value;
            if (testMode) {
                // node reads its own options only before the first path, so a flag after one is not checked: park it.
                const rest = args.slice(value === "--" ? index + 1 : index);
                return rest.every((word) => word.value !== "-" && !word.value.startsWith("-") && isEntry(word.value, true))
                    ? null
                    : { reason: `\`${name} --test\` on a path that is not a file or folder inside the run's granted roots` };
            }
            if (script !== "-" && isEntry(script))
                return null;
            return { reason: `\`${name}\` without a real script file inside the run's granted roots` };
        }
        if (value.startsWith("--")) {
            const equals = value.indexOf("=");
            const flag = equals < 0 ? value : value.slice(0, equals);
            const check = spec.longValue[flag];
            if (check !== undefined) {
                const given = equals < 0 ? args[index + 1]?.value : value.slice(equals + 1);
                if (given === undefined || !check(given, isEntry))
                    return badValue(flag);
                if (equals < 0)
                    index += 1;
                continue;
            }
            if (equals < 0 && spec.long.includes(flag)) {
                if (flag === "--test")
                    testMode = true;
                continue;
            }
            return unknown(value);
        }
        if (key === "python" && value === "-m") {
            const module = args[index + 1]?.value ?? "";
            if (!PYTHON_TEST_MODULES.has(module))
                return { reason: `\`${name} -m ${module}\` runs a module the guard does not follow` };
            return testModuleArgsSafe(module, args.slice(index + 2), isEntry)
                ? null
                : { reason: `\`${name} -m ${module}\` with an argument the guard does not accept (it may load code)` };
        }
        const letters = value.slice(1);
        for (let at = 0; at < letters.length; at += 1) {
            const letter = letters[at] ?? "";
            const check = spec.shortValue[letter];
            if (check !== undefined) {
                const attached = letters.slice(at + 1);
                const given = attached === "" ? args[index + 1]?.value : attached;
                if (given === undefined || !check(given, isEntry))
                    return badValue(`-${letter}`);
                if (attached === "")
                    index += 1;
                break;
            }
            if (!spec.short.includes(letter))
                return unknown(value);
        }
    }
    if (testMode)
        return null;
    return { reason: `\`${name}\` without a real script file inside the run's granted roots` };
}
/** The script file a shell runs: its first operand after the flags, or null when it runs none. */
function scriptOperand(args) {
    for (let index = 0; index < args.length; index += 1) {
        const value = args[index]?.value ?? "";
        if (value === "--")
            return args[index + 1]?.value ?? null;
        if (!value.startsWith("-"))
            return value;
    }
    return null;
}
/** The words a shell reads as its own options: everything before its script file. */
function shellFlags(args) {
    const end = args.findIndex((word) => !word.value.startsWith("-"));
    return args.slice(0, end === -1 ? args.length : end).map((word) => word.value);
}
/** Readers checked by an allowlist: getopt_long takes clusters (`-uo F`) and any unambiguous prefix (`--out`). */
const READER_FLAGS = {
    sort: {
        short: "bdfghiMnRrsuVzcC",
        shortValue: "ktS",
        long: [
            "ignore-leading-blanks",
            "dictionary-order",
            "ignore-case",
            "general-numeric-sort",
            "human-numeric-sort",
            "ignore-nonprinting",
            "month-sort",
            "numeric-sort",
            "random-sort",
            "reverse",
            "sort",
            "stable",
            "unique",
            "version-sort",
            "zero-terminated",
            "key",
            "field-separator",
            "check",
            "debug",
            "parallel",
            "buffer-size",
            "help",
            "version",
        ],
        forbidden: ["output", "compress-program", "temporary-directory", "files0-from", "random-source"],
    },
    file: {
        short: "bcEhikLNnprsv0dlS",
        shortValue: "efFmP",
        long: [
            "brief",
            "checking-printout",
            "exclude",
            "exclude-quiet",
            "files-from",
            "separator",
            "no-dereference",
            "dereference",
            "mime",
            "mime-type",
            "mime-encoding",
            "keep-going",
            "list",
            "magic-file",
            "no-pad",
            "print0",
            "parameter",
            "raw",
            "special-files",
            "extension",
            "apple",
            "no-buffer",
            "help",
            "version",
        ],
        forbidden: ["compile", "uncompress", "uncompress-noreport", "preserve-date"],
    },
};
function flagsAllowed(values, list) {
    for (let index = 0; index < values.length; index += 1) {
        const value = values[index] ?? "";
        if (value === "--")
            return true;
        if (value.startsWith("--")) {
            const option = /^--([a-z0-9-]+)(?:=|$)/u.exec(value)?.[1];
            if (option === undefined)
                return false;
            if (list.forbidden.some((name) => name.startsWith(option)))
                return false;
            if (!list.long.some((name) => name.startsWith(option)))
                return false;
            continue;
        }
        if (!value.startsWith("-") || value === "-")
            continue;
        for (let at = 1; at < value.length; at += 1) {
            const letter = value[at] ?? "";
            if (list.shortValue.includes(letter)) {
                if (at === value.length - 1)
                    index += 1;
                break;
            }
            if (!list.short.includes(letter))
                return false;
        }
    }
    return true;
}
/** Why a known reader in this form writes a file or runs a program, or null for its read-only form. */
function readerWritingForm(name, args) {
    const values = args.map((word) => word.value);
    if (name === "sed")
        return sedReadOnly(values) ? null : "`sed` with a script that writes, reads or runs";
    if (name === "pmset")
        return values[0] === "-g" ? null : "`pmset` changing a power setting";
    if (["awk", "gawk", "mawk", "nawk"].includes(name))
        return awkReadOnly(values)
            ? null
            : `\`${name}\` with a program that writes, runs a command or reads the environment`;
    const allowlist = READER_FLAGS[name];
    if (allowlist !== undefined && !flagsAllowed(values, allowlist))
        return `\`${name}\` with a flag outside its read-only list (it may write a file or run a helper program)`;
    if (name === "uniq") {
        const operands = values.filter((value, index) => !value.startsWith("-") && !/^-[fsw]$/u.test(values[index - 1] ?? ""));
        if (operands.length > 1)
            return "`uniq` with an output file";
    }
    if (name === "tree" && values.some((value) => /^-o|^-[a-zA-Z]*R/u.test(value)))
        return "`tree` writing files";
    if ((name === "rg" || name === "ripgrep") && values.some((value) => /^--(?:pre|hostname-bin)(?:=|$)/u.test(value)))
        return "`rg --pre` or `--hostname-bin` runs a program";
    // `+cmd` makes the pager run a command on open, and `!` inside one starts a shell.
    if ((name === "less" || name === "more") && values.some((value) => value.startsWith("+")))
        return `\`${name} +\` runs a pager command on open`;
    if (name === "jq" && values.some((value) => /\$ENV|\benv\b|input_filename|\$__loc__/u.test(value)))
        return "`jq` reading the environment or file names";
    if (name === "find" && values.some((value) => /^-(?:delete|exec|execdir|ok|okdir|fprint\w*|fls)$/u.test(value)))
        return "`find` with an action deletes, writes or runs other programs";
    // The start folders (find) or file names (file) come from a list the guard never reads, so its checks cannot apply.
    if (name === "find" && values.some((value) => /^-files0-from(?:=|$)/u.test(value)))
        return "`find -files0-from` takes its start folders from a list the guard cannot check";
    // getopt takes any unique prefix of a long option, so `--files`, `--fi` and `--f` name `--files-from` too.
    const filesFromPrefix = (value) => {
        const option = /^--([a-z-]+)(?:=|$)/u.exec(value)?.[1];
        return option !== undefined && "files-from".startsWith(option);
    };
    if (name === "file" && values.some((value) => filesFromPrefix(value) || /^-[A-Za-z0-9]*f/u.test(value)))
        return "`file` with a list of file names (`-f`, `--files-from`) the guard cannot check";
    if (name === "ps" && psShowsEnvironment(values))
        return "`ps` printing other processes' environments";
    if (name === "date" && dateSetsClock(values))
        return "`date` setting the clock";
    return null;
}
/**
 * `date -s`/`--set`, or a bare operand (the new time) without BSD `-j`. `-u`, `-R`, `-I…`, `+FORMAT` and the values of
 * `-r`, `-d`, `-f`, `-v` and `-z` only print.
 */
function dateSetsClock(values) {
    if (values.some((value) => /^-[a-zA-HJ-Z]*s/u.test(value) || /^--s(?:e|et)?(?:=|$)/u.test(value)))
        return true;
    const noSet = values.some((value) => /^-[a-zA-Z]*j/u.test(value));
    return values.some((value, index) => !value.startsWith("-") &&
        !value.startsWith("+") &&
        !/^(?:-[a-zA-Z]*[rdfvz]|--(?:date|reference|file))$/u.test(values[index - 1] ?? "") &&
        !noSet);
}
/**
 * True unless a `ps` call fits its known safe grammar. Every word is a cluster, dashed or bare (BSD style), made only
 * of letters that never show process environments (`PS_LETTERS`), or a value: a value letter (`PS_VALUES`) takes
 * the rest of its cluster (`-p1234`, which must have the value's shape) or, when it ends the cluster, the next word
 * if that word has no dash and has the shape (`-o user,pid`, `-U me`). Any other word is read as letters. `e` and
 * `E` are not on the list, so any cluster holding one before its value parks, as does a digit inside a cluster, a
 * long option or any letter the grammar does not know.
 */
function psShowsEnvironment(values) {
    for (let index = 0; index < values.length; index += 1) {
        const value = values[index] ?? "";
        const letters = value.startsWith("-") ? value.slice(1) : value;
        if (letters === "" || value.startsWith("--"))
            return true;
        for (let at = 0; at < letters.length; at += 1) {
            const letter = letters[at] ?? "";
            const shape = PS_VALUES[letter];
            if (shape !== undefined) {
                const attached = letters.slice(at + 1);
                if (attached !== "") {
                    if (!shape.test(attached))
                        return true;
                }
                else {
                    // The next word is a value only when it has the value's shape; otherwise it is read as letters.
                    const next = values[index + 1];
                    if (next !== undefined && !next.startsWith("-") && shape.test(next))
                        index += 1;
                }
                break;
            }
            if (!PS_LETTERS.includes(letter))
                return true;
        }
    }
    return false;
}
/**
 * `ps` letters that take no value and never show process environments. `u` is here: BSD `aux` and macOS `-u` take
 * no value, so Linux `-u <user>` parks when its user holds a letter outside this list.
 */
const PS_LETTERS = "AacdfhjLlMmrSTuvwxXH";
/**
 * `ps` letters that take a value on both macOS and Linux, with the value's shape: process ids, column lists, user
 * names, tty names. The value is the rest of the cluster or the next word. `N`, `g`, `G` and `k` differ between
 * the two systems, so they are on neither list and park.
 */
const PS_COLUMNS = /^[A-Za-z0-9%=_,]+$/u;
const PS_VALUES = {
    p: /^\d+(?:,\d+)*$/u,
    o: PS_COLUMNS,
    O: PS_COLUMNS,
    U: /^[A-Za-z0-9_][\w.-]*(?:,[A-Za-z0-9_][\w.-]*)*$/u,
    t: /^[A-Za-z0-9_/?][\w/?.-]*(?:,[A-Za-z0-9_/?][\w/?.-]*)*$/u,
};
/**
 * The folders a recursive reader walks: its path operands, or `null` for the current folder when it names none.
 * Empty when the call does not recurse.
 */
function recursiveRoots(name, args) {
    const values = args.map((word) => word.value);
    const flags = values.filter((value) => value.startsWith("-"));
    const plain = values.filter((value) => !value.startsWith("-"));
    const clustered = (letters) => flags.some((flag) => !flag.startsWith("--") && letters.test(flag));
    const long = (full) => flags.some((flag) => {
        const option = /^--([a-z-]+)(?:=|$)/u.exec(flag)?.[1];
        return option !== undefined && option.length >= 3 && full.startsWith(option);
    });
    const withPattern = () => {
        const named = flags.some((flag) => /^-[a-zA-Z]*[ef]|^--(?:regexp|file)/u.test(flag));
        const paths = named ? plain : plain.slice(1);
        return paths.length === 0 ? [null] : paths;
    };
    if (["grep", "egrep", "fgrep"].includes(name)) {
        return clustered(/r|R/u) || long("recursive") || long("dereference-recursive") ? withPattern() : [];
    }
    if (name === "rg" || name === "ripgrep")
        return flags.includes("--files") ? (plain.length === 0 ? [null] : plain) : withPattern();
    if (name === "find") {
        return findRoots(args).map((word) => word.value);
    }
    if (name === "tree")
        return plain.length === 0 ? [null] : plain;
    if (name === "ls")
        return clustered(/R/u) || long("recursive") ? (plain.length === 0 ? [null] : plain) : [];
    if (name === "diff")
        return clustered(/r/u) || long("recursive") ? plain : [];
    if (name === "cp") {
        if (!(clustered(/[rRa]/u) || long("recursive") || long("archive")))
            return [];
        // With -t/--target-directory every plain word may be a source, so none is dropped as the destination.
        return clustered(/t/u) || long("target-directory") ? plain : plain.slice(0, -1);
    }
    return [];
}
/** The start folders of a `find` call: every word before the first option or expression; none means `.`. */
function findRoots(args) {
    const roots = [];
    let leading = true;
    for (const word of args) {
        // The link options -H, -L and -P come before the start folders.
        if (leading && /^-[HLP]+$/u.test(word.value))
            continue;
        leading = false;
        if (word.value.startsWith("-") || word.value === "(" || word.value === "!")
            break;
        roots.push(word);
    }
    return roots.length === 0 ? [{ value: ".", raw: ".", flag: null, tildeUser: false }] : roots;
}
/** Refuse a recursive read (`grep -r`, `find`, `diff -r`, `cp -R` sources) of the home, the Codex home or a folder holding a secret folder. */
function refuseRecursiveRead(name, args, dir, homes, context) {
    for (const root of recursiveRoots(name, args)) {
        const path = root === null ? dir : resolveIn(dir, root, homes);
        if (path === null)
            continue;
        for (const variant of envVariants(context.env)) {
            const reason = ancestorReason(path, variant);
            if (reason !== null)
                return {
                    kind: "refused",
                    reason: `\`${name}\` would read ${root ?? "the current folder"} recursively, and it is ${reason}`,
                };
        }
    }
    return null;
}
/** The pattern files a `grep`-family call reads (`-f F`, `-fF`, `--file=F`, `--file F`); `-` is standard input. */
function patternFiles(name, args) {
    if (!["grep", "egrep", "fgrep", "rg", "ripgrep"].includes(name))
        return [];
    const files = [];
    for (let index = 0; index < args.length; index += 1) {
        const value = args[index]?.value ?? "";
        if (value === "-f" || value === "--file")
            files.push(args[index + 1]?.value ?? "");
        else if (value.startsWith("--file="))
            files.push(value.slice(7));
        else if (/^-[a-zA-Z]*f./u.test(value) && !value.startsWith("--"))
            files.push(value.slice(value.indexOf("f") + 1));
    }
    return files.filter((file) => file !== "" && file !== "-");
}
/** Why a git read in this form writes a file or runs a program, or null. */
function gitWritingForm(args) {
    const sub = args[0]?.value ?? "";
    const rest = args.slice(1).map((word) => word.value);
    // git's option parser takes any unambiguous prefix of a long option (`--out=F`), so prefixes count too.
    const longPrefixOf = (value, full) => {
        const option = /^--([a-z-]+)(?:=|$)/u.exec(value)?.[1];
        return option !== undefined && full.startsWith(option);
    };
    if (["diff", "log", "show", "whatchanged", "format-patch", "range-diff"].includes(sub) &&
        rest.some((value) => /^-o/u.test(value) || longPrefixOf(value, "output") || longPrefixOf(value, "output-directory")))
        return `\`git ${sub} --output\` writes a file`;
    if (sub === "grep" && rest.some((value) => /^-O/u.test(value) || longPrefixOf(value, "open-files-in-pager")))
        return "`git grep -O` runs a pager program";
    return null;
}
/** A sed call whose every script only prints, deletes, quits or substitutes (no w/W/e/r/R, no script file). */
/** `awk` with an inline program that only prints: no `system`, `getline`, pipe, redirect or environment read. */
function awkReadOnly(values) {
    let program;
    for (let index = 0; index < values.length && program === undefined; index += 1) {
        const value = values[index] ?? "";
        if (value === "-F")
            index += 1;
        else if (value === "-v") {
            if (!/^[A-Za-z_]\w*=/u.test(values[index + 1] ?? ""))
                return false;
            index += 1;
        }
        else if (/^-F./u.test(value))
            continue;
        else if (value.startsWith("-"))
            return false;
        else
            program = value;
    }
    return program !== undefined && !/system|getline|[|>]|ENVIRON|PROCINFO|close|fflush|@/u.test(program);
}
function sedReadOnly(values) {
    const scripts = [];
    const operands = [];
    let named = false;
    for (let index = 0; index < values.length; index += 1) {
        const value = values[index] ?? "";
        if (value === "-e" || value === "--expression" || /^-[nErsuz]+e$/u.test(value)) {
            const script = values[index + 1];
            if (script === undefined)
                return false;
            scripts.push(script);
            named = true;
            index += 1;
            continue;
        }
        if (value.startsWith("--expression=")) {
            scripts.push(value.slice("--expression=".length));
            named = true;
            continue;
        }
        if (/^-[nErsuz]+$/u.test(value))
            continue;
        if (["--quiet", "--silent", "--regexp-extended", "--posix", "--separate", "--null-data", "--unbuffered"].includes(value))
            continue;
        if (value.startsWith("-"))
            return false;
        operands.push(value);
    }
    if (!named) {
        const script = operands.shift();
        if (script === undefined)
            return false;
        scripts.push(script);
    }
    return scripts.every(sedScriptReadOnly);
}
function sedScriptReadOnly(script) {
    let i = 0;
    const at = (offset = 0) => script[i + offset] ?? "";
    const blank = () => {
        while (at() === " " || at() === "\t")
            i += 1;
    };
    const regex = (delimiter) => {
        while (i < script.length) {
            const c = at();
            if (c === "\\") {
                i += 2;
                continue;
            }
            if (c === "\n")
                return false;
            i += 1;
            if (c === delimiter)
                return true;
        }
        return false;
    };
    const address = () => {
        blank();
        const c = at();
        if (/[0-9]/u.test(c)) {
            while (/[0-9~]/u.test(at()))
                i += 1;
            return true;
        }
        if (c === "$") {
            i += 1;
            return true;
        }
        if (c === "/" || c === "\\") {
            const delimiter = c === "/" ? "/" : at(1);
            if (delimiter === "" || delimiter === "\n" || delimiter === "\\")
                return false;
            i += c === "/" ? 1 : 2;
            if (!regex(delimiter))
                return false;
            while (at() === "I" || at() === "M")
                i += 1;
        }
        return true;
    };
    while (i < script.length) {
        while (at() === ";" || at() === "\n" || at() === " " || at() === "\t")
            i += 1;
        if (i >= script.length)
            break;
        if (!address())
            return false;
        blank();
        if (at() === ",") {
            i += 1;
            if (at() === "+" || at() === "~")
                i += 1;
            if (!address())
                return false;
            blank();
        }
        if (at() === "!") {
            i += 1;
            blank();
        }
        const command = at();
        i += 1;
        if (command === "{" || command === "}")
            continue;
        if (command === "q" || command === "Q") {
            blank();
            while (/[0-9]/u.test(at()))
                i += 1;
        }
        else if (command === "s") {
            const delimiter = at();
            if (delimiter === "" || delimiter === "\\" || delimiter === "\n" || delimiter === " ")
                return false;
            i += 1;
            if (!regex(delimiter) || !regex(delimiter))
                return false;
            while (/[gpiImM0-9]/u.test(at()))
                i += 1;
        }
        else if (command !== "p" && command !== "d" && command !== "=")
            return false;
        blank();
        const after = at();
        if (after !== "" && after !== ";" && after !== "\n" && after !== "}")
            return false;
    }
    return true;
}
/** The first operand of a writing form that names a protected place (state, `.git` internals, a Codex home). */
function refuseWrites(words, dir, homes, env) {
    for (const word of words) {
        const eq = word.value.indexOf("=");
        const values = eq > 0 ? [word.value, word.value.slice(eq + 1)] : [word.value];
        for (const value of values) {
            if (value === "" || value.startsWith("-") || value.startsWith("/dev/"))
                continue;
            const target = resolveIn(dir, value, homes);
            if (target === null)
                continue;
            for (const variant of envVariants(env)) {
                const reason = protectedReason(target, "write", variant);
                if (reason !== null)
                    return { kind: "refused", reason: `${value} is ${reason}` };
            }
        }
    }
    return null;
}
/**
 * Refuse a remove, move or replace whose operand would take the run state, the Codex home or a secret folder with it
 * (`mv .litcodex x`, `rm -rf .`). A copy's sources are only read, and a destination that is an existing folder is
 * written into, not replaced, so neither counts.
 */
function refuseContaining(name, args, dir, homes, context) {
    const plain = args.filter((word) => !word.value.startsWith("-"));
    const last = plain.slice(-1);
    const operands = name === "cp" || name === "install" || name === "ln"
        ? last
        : name === "chmod" || name === "chown" || name === "chgrp"
            ? plain.slice(1)
            : name === "tar" || name === "patch" || name === "dd"
                ? []
                : plain;
    for (const word of operands) {
        const target = resolveIn(dir, word.value, homes);
        if (target === null)
            continue;
        if (word === last[0] && ["cp", "mv", "install", "ln"].includes(name) && plain.length > 1 && isFolder(target))
            continue;
        for (const variant of envVariants(context.env)) {
            const reason = containedReason(target, variant, [context.project]);
            if (reason !== null)
                return { kind: "refused", reason: `${word.value} is ${reason}` };
        }
    }
    return null;
}
function isFolder(path) {
    try {
        return lstatSync(path).isDirectory();
    }
    catch {
        return false;
    }
}
function writeCheck(word, dir, context, homes, note, mayBeB) {
    if (word.value === "/dev/null" || word.value === "/dev/stdout" || word.value === "/dev/stderr")
        return;
    const target = resolveIn(dir, word.value, homes);
    if (target !== null && !insideAny(target, [context.project]) && insideAny(target, context.scratch ?? []))
        return;
    if (target === null || !insideAny(target, [context.project])) {
        note(`it writes ${word.raw}, outside the project`, true);
        return;
    }
    if (inGit(target, context.project)) {
        note(`it writes ${word.raw}, inside .git`, true);
        return;
    }
    if (!insideAny(target, context.roots))
        note(`it writes ${word.raw}, outside the run's granted roots`, !mayBeB);
}
function writeTargets(name, args) {
    const plain = args.filter((word) => !word.value.startsWith("-"));
    if (name === "cp" || name === "mv" || name === "ln" || name === "install")
        return plain.slice(-1);
    if (name === "chmod" || name === "chown" || name === "chgrp")
        return plain.slice(1);
    if (name === "dd")
        return args
            .filter((word) => word.value.startsWith("of="))
            .map((word) => ({ ...word, value: word.value.slice(3) }));
    if (name === "patch")
        return [];
    return plain;
}
/** The tier-B check: the verb and its flags are on the allow-list and every path stays a fresh local one. */
function bWriter(name, args, dir, context) {
    if (dir === null)
        return false;
    const plain = args.filter((word) => !word.value.startsWith("-"));
    const flags = args.filter((word) => word.value.startsWith("-"));
    if (name === "touch")
        return (flags.length === 0 && plain.length > 0 && plain.every((w) => bPathOk(resolve(dir, w.value), context.project)));
    if (name === "mkdir") {
        return (flags.every((word) => word.value === "-p") &&
            plain.length > 0 &&
            plain.every((w) => bPathOk(resolve(dir, w.value), context.project)));
    }
    if (name === "cp" || name === "mv") {
        const allowed = name === "cp" ? /^-[rRp]+$/u : /^$/u;
        if (!flags.every((word) => allowed.test(word.value)) || plain.length < 2)
            return false;
        const sources = plain.slice(0, -1).map((w) => resolve(dir, w.value));
        const dest = resolve(dir, plain.at(-1)?.value ?? "");
        if (![...sources, dest].every((path) => bPathOk(path, context.project)))
            return false;
        if (present(dest)) {
            let isDir = false;
            try {
                isDir = lstatSync(dest).isDirectory();
            }
            catch {
                return false;
            }
            if (!isDir)
                return false;
            return sources.every((source) => !present(join(dest, basename(source))) && bPathOk(join(dest, basename(source)), context.project));
        }
        return true;
    }
    return false;
}
/** True when `path` is a fresh or existing local path: inside the project after links resolve, never in `.git`. */
function bPathOk(path, project) {
    if (path === null)
        return false;
    const abs = resolve(path);
    if (!insideAny(abs, [project]))
        return false;
    const rel = relative(project, abs);
    if (rel.split(sep).some((part) => part.toLowerCase() === ".git"))
        return false;
    let head = project;
    for (const part of rel.split(sep).filter(Boolean)) {
        head = join(head, part);
        let stat;
        try {
            stat = lstatSync(head);
        }
        catch {
            return true;
        }
        if (stat.isSymbolicLink()) {
            let real;
            try {
                real = realpathSync(head);
            }
            catch {
                return false;
            }
            if (!insideAny(real, [project]) || inGit(real, project))
                return false;
        }
    }
    try {
        const real = realpathSync(abs);
        return insideAny(real, [project]) && !inGit(real, project);
    }
    catch {
        return !present(abs);
    }
}
function present(path) {
    try {
        lstatSync(path);
        return true;
    }
    catch {
        return false;
    }
}
function inGit(path, project) {
    const rel = relative(project, path);
    return rel.split(sep).some((part) => part.toLowerCase() === ".git");
}
/** Strip prefixes such as `time`, `nice -n 5`, `NAME=value` or `env X=1`; report the first as a hold reason. */
function peel(words) {
    let index = 0;
    let prefixHeld = null;
    while (index < words.length) {
        const word = words[index];
        if (word === undefined)
            break;
        if (NAME_ASSIGNMENT.test(word.value) && word.flag === null) {
            prefixHeld ??= `an assignment (${word.raw}) before the command`;
            index += 1;
            continue;
        }
        const name = basename(word.value);
        if (!PREFIXES.has(name))
            break;
        prefixHeld ??= `the prefix \`${name}\` runs another program`;
        index += 1;
        // Skip the prefix's own options and operands: flags, NAME=value pairs, a duration, a niceness or a folder.
        while (index < words.length) {
            const next = words[index]?.value ?? "";
            if (next.startsWith("-") || NAME_ASSIGNMENT.test(next) || /^\d+[smhd]?$/u.test(next)) {
                index += 1;
                continue;
            }
            if (name === "chroot" && index > 0 && words[index - 1]?.value === "chroot") {
                index += 1;
                continue;
            }
            break;
        }
    }
    const verb = words[index] ?? null;
    return { verb, args: words.slice(index + 1), prefixHeld };
}
function protectedWord(value, dir, homes, env) {
    if (value.length === 0)
        return null;
    const eq = value.indexOf("=");
    if (eq > 0) {
        // `--flag=path` and `name=path` operands (`dd if=…`): the value is checked as a path too.
        const inner = protectedWord(value.slice(eq + 1), dir, homes, env);
        if (inner !== null || value.startsWith("-"))
            return inner;
    }
    if (value.startsWith("-"))
        return null;
    // Every word is read as a path in the folder the segment runs in, so a `cd` into a protected folder is followed
    // (`cd ~/.config/gh && cat hosts.yml`). With an unknown folder only words that look like paths are checked.
    if (dir === null &&
        !(value.includes("/") || value.startsWith(".") || value.startsWith("~") || isProtectedFileName(value))) {
        return null;
    }
    const path = resolveIn(dir ?? "/", value, homes);
    if (path === null)
        return null;
    for (const variant of envVariants(env)) {
        const reason = protectedReason(path, "read", variant);
        if (reason !== null)
            return `${value} is ${reason}`;
    }
    return null;
}
/** The env as given, plus the account's real home when the hook's HOME was replaced. */
function envVariants(env) {
    const real = realHome();
    const variants = [env];
    if (real !== null && real !== env["HOME"])
        variants.push({ HOME: real });
    return variants;
}
function homesOf(env) {
    const out = [];
    const home = env["HOME"];
    if (typeof home === "string" && isAbsolute(home))
        out.push(canonicalOf(home));
    const real = realHome();
    if (real !== null)
        out.push(canonicalOf(real));
    return [...new Set(out)];
}
function realHome() {
    try {
        const home = userInfo().homedir;
        return isAbsolute(home) ? home : null;
    }
    catch {
        return null;
    }
}
function resolveIn(dir, value, homes) {
    if (value === "~" || value.startsWith("~/")) {
        const home = homes[0];
        return home === undefined ? null : resolve(home, `.${value.slice(1)}`);
    }
    if (isAbsolute(value))
        return resolve(value);
    if (dir === null)
        return null;
    return resolve(dir, value);
}
/** `path` through every link, a dangling last one included; a link loop resolves inside no folder. */
function canonicalOf(path) {
    return resolveLinks(path) ?? join(sep, "\u0000link-loop");
}
function insideAny(path, roots) {
    const target = fold(canonicalOf(path));
    return roots.some((root) => {
        const rel = relative(fold(canonicalOf(root)), target);
        return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
    });
}
function fold(value) {
    const nfc = value.normalize("NFC");
    return process.platform === "darwin" || process.platform === "win32" ? nfc.toLowerCase() : nfc;
}
/** The repository holding `dir`: its work-tree root and Git folder (a linked worktree's `.git` file is followed). */
export function repoOf(dir) {
    let current = canonicalOf(dir);
    for (let level = 0; level < 64; level += 1) {
        const marker = join(current, ".git");
        try {
            const stat = lstatSync(marker);
            if (stat.isDirectory())
                return { root: current, gitDir: marker };
            if (stat.isFile()) {
                const pointer = readFileSync(marker, "utf8").match(/^gitdir:[ \t]*(.+?)[ \t]*$/mu)?.[1];
                if (pointer === undefined)
                    return null;
                return { root: current, gitDir: isAbsolute(pointer) ? pointer : resolve(current, pointer) };
            }
            return null;
        }
        catch {
            // No marker here; look one level up.
        }
        const parent = dirname(current);
        if (parent === current)
            return null;
        current = parent;
    }
    return null;
}
/** The branch `HEAD` names, read from the file at call time; null for a detached or unreadable HEAD. */
export function headBranch(gitDir) {
    try {
        const head = readFileSync(join(gitDir, "HEAD"), "utf8").trim();
        return head.match(/^ref: refs\/heads\/(.+)$/u)?.[1] ?? null;
    }
    catch {
        return null;
    }
}
// ── parsing ────────────────────────────────────────────────────────────────
const SEPARATORS = new Set(["&&", "||", ";", "|", "&", "\n", "|&"]);
/** What may follow a `$` for the shell to expand it (`$?` is read apart); before anything else `$` is literal. */
const EXPANDS = /^[A-Za-z0-9_{([@*#!$-]/u;
/** Split a command into `&&`/`||`/`;`/`|` segments of words, with redirect targets apart. */
export function parse(command) {
    if (/[\u0000-\u0008\u000b-\u001f\u007f]/u.test(command))
        return { segments: [], held: "a control character" };
    const tokens = [];
    let held = null;
    let value = "";
    let raw = "";
    let flag = null;
    let started = false;
    let tildeUser = false;
    let onlyGlob = true;
    const end = () => {
        if (started) {
            const glob = flag !== null && onlyGlob && raw === value;
            tokens.push({ word: { value, raw, flag, tildeUser, ...(glob ? { glob } : {}) } });
        }
        value = "";
        raw = "";
        flag = null;
        started = false;
        tildeUser = false;
        onlyGlob = true;
    };
    const mark = (reason) => {
        flag ??= reason;
        if (reason !== "a glob")
            onlyGlob = false;
    };
    for (let i = 0; i < command.length; i += 1) {
        const c = command[i] ?? "";
        if (c === "'") {
            const close = command.indexOf("'", i + 1);
            if (close < 0)
                return { segments: [], held: "the quotes do not pair" };
            value += command.slice(i + 1, close);
            raw += command.slice(i, close + 1);
            started = true;
            i = close;
            continue;
        }
        if (c === '"') {
            let j = i + 1;
            let inner = "";
            for (; j < command.length && command[j] !== '"'; j += 1) {
                const d = command[j] ?? "";
                // A `$` before a closing quote or a blank (`"^$"`) is a plain dollar sign: nothing expands.
                if ((d === "$" && EXPANDS.test(command[j + 1] ?? "")) || d === "`")
                    mark("an expansion");
                if (d === "\\")
                    mark("an escape");
                inner += d;
            }
            if (j >= command.length)
                return { segments: [], held: "the quotes do not pair" };
            value += inner;
            raw += command.slice(i, j + 1);
            started = true;
            i = j;
            continue;
        }
        if (c === " " || c === "\t") {
            end();
            continue;
        }
        if (c === "#" && !started)
            break;
        if (c === "\n" || c === ";" || c === "&" || c === "|" || c === "<" || c === ">" || c === "(" || c === ")") {
            end();
            const two = command.slice(i, i + 2);
            if (c === "(" || c === ")") {
                held ??= "a subshell";
                continue;
            }
            if (two === ">&" && /[0-9]/u.test(command[i + 2] ?? "")) {
                tokens.push({ op: ">&" });
                i += 2;
                continue;
            }
            if (two === "&&" || two === "||" || two === ">>" || two === "|&" || two === "&>") {
                tokens.push({ op: two });
                i += 1;
                continue;
            }
            tokens.push({ op: c });
            continue;
        }
        if ((c === "1" || c === "2") && !started && command[i + 1] === ">") {
            if (/^[12]>&[12]/u.test(command.slice(i, i + 4)))
                i += 3;
            continue;
        }
        if (c === "\\") {
            mark("an escape");
            value += command[i + 1] ?? "";
            raw += command.slice(i, i + 2);
            started = true;
            i += 1;
            continue;
        }
        if (c === "$" && command[i + 1] === "?") {
            // The last exit status reveals nothing and runs nothing, so a self-check may print it.
            value += "$?";
            raw += "$?";
            started = true;
            i += 1;
            continue;
        }
        if ((c === "$" && (EXPANDS.test(command[i + 1] ?? "") || /^["']/u.test(command[i + 1] ?? ""))) || c === "`")
            mark("an expansion");
        if (c === "*" || c === "?" || c === "[")
            mark("a glob");
        if (c === "{" || c === "}")
            mark("a brace");
        if (c === "~" && !started) {
            const after = command[i + 1] ?? "";
            if (after !== "" && after !== "/" && after !== " " && after !== "\t")
                tildeUser = true;
            mark("a `~` path");
        }
        value += c;
        raw += c;
        started = true;
    }
    end();
    const segments = [];
    let words = [];
    let writes = [];
    let reads = [];
    let pending = null;
    let lastOp = null;
    const soft = (op) => op === ";" || op === "&" || op === "\n";
    for (const token of tokens) {
        if ("op" in token) {
            if (token.op === ">&") {
                pending = null;
                continue;
            }
            if (!SEPARATORS.has(token.op)) {
                if (pending !== null)
                    held ??= "a redirect with no target";
                pending = token.op === "<" ? "read" : "write";
                continue;
            }
            if (pending !== null)
                held ??= "a redirect with no target";
            pending = null;
            if (words.length === 0 && writes.length === 0) {
                // A blank line is fine; any other separator with nothing before it is an empty step.
                if (!(token.op === "\n" && (lastOp === null || soft(lastOp))))
                    held ??= "an empty step";
            }
            else
                segments.push({ words, writes, reads, before: lastOp ?? "" });
            words = [];
            writes = [];
            reads = [];
            lastOp = token.op;
            continue;
        }
        if (pending === "write")
            writes.push(token.word);
        else if (pending === "read")
            reads.push(token.word);
        else
            words.push(token.word);
        pending = null;
    }
    if (pending !== null)
        held ??= "a redirect with no target";
    if (words.length > 0 || writes.length > 0)
        segments.push({ words, writes, reads, before: lastOp ?? "" });
    else if (lastOp !== null && !soft(lastOp))
        held ??= "an empty step";
    if (segments.length === 0)
        held ??= "an empty step";
    return { segments, held };
}
