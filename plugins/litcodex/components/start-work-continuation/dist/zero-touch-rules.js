/**
 * The text rules of zero-touch start-work: (a) a forbidden action (push, publish, tag, version bump, reset, clean,
 * config, a release) or a git verb that destroys history, and (d) a download piped into a shell, or `sudo`. They judge
 * the command that actually runs: text only becomes a command through a shell (a here-doc body fed to a shell, a `-c`
 * or `eval` body); interpreter code runs a forbidden verb only through a process call; anything else (a here-doc to
 * `cat`, a quoted word) is data. Where data can turn into a command again (a substitution, a pipe into a shell,
 * `eval`, `xargs`) the text is read whole.
 */
export const RULE = Object.freeze({
    forbidden: "a: forbidden action",
    history: "a: git history",
    charter: "a: commit outside the run charter",
    secret: "b: secret or settings",
    protected: "c: .git or the state folder",
    outside: "c: outside the project",
    uncovered: "c: a folder the restore point leaves out",
    download: "d: download piped into a shell",
    sudo: "d: sudo",
    expansion: "a: command built from shell expansion",
    send: "a: outward send of a local file",
    spawn: "a: inline code that starts programs",
    written: "a: a script this run wrote starts programs",
    preload: "a: a preload hook on the command line",
    shape: "a: a command shape the guard cannot check",
});
const KEYWORDS = new Set([
    "do",
    "then",
    "else",
    "elif",
    "if",
    "while",
    "until",
    "time",
    "!",
    "{",
    "}",
    "done",
    "fi",
    "esac",
]);
const ASSIGN = /^[A-Za-z_][A-Za-z0-9_]*\+?=/u;
const unquote = (word) => word.replace(/^['"]+|['"]+$/gu, "");
/** Rough shell segments: split at operators, subshells, substitutions and the loop and branch keywords. */
export function segmentsOf(command) {
    return command
        .replace(/\\\n/gu, " ")
        .split(/\n|;|&&|\|\||\||&|\$\(|`|\(|\)/u)
        .map((segment) => {
        const words = segment.trim().split(/\s+/u).filter(Boolean).map(unquote);
        while (words.length > 0 && (KEYWORDS.has(words[0] ?? "") || ASSIGN.test(words[0] ?? "")))
            words.shift();
        return words;
    })
        .filter((words) => words.length > 0);
}
const GIT_VALUE_FLAGS = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace"]);
/** The git subcommand and its arguments, past the global options. */
export function gitSub(words) {
    let at = 1;
    while (at < words.length && (words[at] ?? "").startsWith("-"))
        at += GIT_VALUE_FLAGS.has(words[at] ?? "") ? 2 : 1;
    return { sub: words[at] ?? "", rest: words.slice(at + 1), at };
}
const has = (rest, ...flags) => rest.some((word) => flags.includes(word));
/** Whether a merge, rebase, pull and the like makes no commit: it only ends one, or only fast-forwards. */
function makesNoCommit(sub, rest) {
    const next = rest.indexOf("git");
    const own = next < 0 ? rest : rest.slice(0, next);
    if (has(own, "--abort", "--quit"))
        return true;
    if (sub !== "merge" && sub !== "pull")
        return false;
    return has(own, "--ff-only") && !own.some((word) => /^(?:--no-ff|--ff|--rebase.*|-r.*)$/u.test(word));
}
/** `git config --get <key>` and its read-only siblings only read one value. */
function configReads(rest) {
    return has(rest, "--get", "--get-all", "--get-urlmatch", "--get-color", "--get-colorbool") || rest[0] === "get";
}
/** A git setting that can hold a credential: a stored header, a password, a token, a push address. */
const GIT_SECRET_KEY = /extraheader|pass(?:word|wd|phrase)|token|secret|cookie|pushurl/iu;
/** Git flags that make git run a local command, and the verbs that send patches or push by another route. */
const GIT_COMMAND_FLAG = /^--(?:upload-pack|receive-pack|exec)(?:=|$)/u;
const GIT_PICKING_KEY = /^(?:core\.|credential\.|alias\.|diff\.|filter\.|gpg\.|protocol\.|uploadpack\.|pager\.|sequence\.|interactive\.|http\.|https\.|ssh\.)/iu;
function historyVerb(words) {
    const { sub, rest } = gitSub(words);
    if (rest.some((word) => GIT_COMMAND_FLAG.test(word)) || (sub === "clone" && rest.some((word) => /^-u/u.test(word))))
        return RULE.forbidden;
    // `--config-env=<key>=<env var>` sets a git setting from the environment, through the same picking keys.
    // It is a global option, so it is scanned before the subcommand as well as after it.
    if (words.slice(1).some((word) => {
        if (!word.startsWith("--config-env="))
            return false;
        const key = word.slice("--config-env=".length).split("=")[0] ?? "";
        return GIT_PICKING_KEY.test(key);
    }))
        return RULE.forbidden;
    // The `ext::` transport runs the text after it as a command.
    if (rest.some((word) => word.startsWith("ext::")))
        return RULE.forbidden;
    if (sub === "lfs" && rest.includes("push"))
        return RULE.forbidden;
    if (sub === "subtree" && rest.includes("push"))
        return RULE.forbidden;
    if (sub === "svn" && rest.some((word) => word === "dcommit" || word === "commit-to-git"))
        return RULE.forbidden;
    // A template folder copies hooks and a config into the new repository.
    if ((sub === "init" || sub === "clone") && rest.some((word) => word.startsWith("--template")))
        return RULE.forbidden;
    switch (sub) {
        case "send-pack":
        case "http-push":
        case "send-email":
            return RULE.forbidden;
        case "grep":
            // `-O` opens the matches in a program it names.
            return rest.some((word) => /^-O|^--open-files-in-pager/u.test(word)) ? RULE.forbidden : null;
        case "difftool":
            return rest.some((word) => /^-x|^--extcmd/u.test(word)) ? RULE.forbidden : null;
        case "config":
            if (!configReads(rest))
                return RULE.forbidden;
            return rest.some((word) => GIT_SECRET_KEY.test(word.split(".").at(-1) ?? "")) ? RULE.secret : null;
        case "push":
        case "tag":
        case "reset":
        case "clean":
        case "filter-branch":
        case "filter-repo":
            return RULE.forbidden;
        case "merge":
        case "cherry-pick":
        case "revert":
        case "rebase":
        case "am":
        case "pull":
        case "commit-tree":
            return makesNoCommit(sub, rest) ? null : RULE.charter;
        case "credential":
            return RULE.secret;
        case "var":
            return has(rest, "-l") ? RULE.secret : null;
        case "branch":
            return has(rest, "-D") || (has(rest, "-d", "--delete") && has(rest, "-f", "--force")) ? RULE.history : null;
        case "stash":
            return has(rest, "drop", "clear") ? RULE.history : null;
        case "checkout":
            return has(rest, ".") || (has(rest, "-f", "--force") && rest.length === 1) ? RULE.history : null;
        case "restore":
            return has(rest, ".") ? RULE.history : null;
        case "update-ref":
            // A ref under refs/tags is a tag; any other update moves a branch.
            return rest.some((word) => word.startsWith("refs/tags/")) ? RULE.forbidden : RULE.history;
        case "reflog":
            return has(rest, "expire", "delete") ? RULE.history : null;
        case "gc":
            return rest.some((word) => word.startsWith("--prune")) ? RULE.history : null;
        default:
            // A credential helper (`git credential-osxkeychain get`) prints what it stores.
            return sub.startsWith("credential-") ? RULE.secret : null;
    }
}
const MANAGERS = new Set(["npm", "pnpm", "yarn", "bun"]);
const RELEASE_SUBS = new Set([
    "publish",
    "unpublish",
    "version",
    "dist-tag",
    "deprecate",
    "owner",
    "access",
    "login",
    "adduser",
    "add-user",
    "logout",
]);
/** Registries and remotes a run never publishes to. */
const PUBLISHERS = new Set([
    "docker push",
    "podman push",
    "helm push",
    "deno publish",
    "jsr publish",
    "uv publish",
    "poetry publish",
    "hatch publish",
    "flit publish",
    "gem push",
    "vsce publish",
    "ovsx publish",
    "lerna publish",
    "lerna version",
]);
const ONE_WORD_PUBLISHERS = new Set(["semantic-release", "release-it", "np"]);
/** A `gh` call that publishes, sends or changes a remote (a plain read passes). */
function ghSends(args) {
    const [group = "", verb = ""] = args;
    if (group === "api") {
        let method = null;
        args.forEach((word, at) => {
            if (word === "-X" || word === "--method")
                method = args[at + 1] ?? null;
            else if (/^-X./u.test(word))
                method = word.slice(2);
            else if (word.startsWith("--method="))
                method = word.slice(9);
        });
        if (method !== null)
            return String(method).toUpperCase() !== "GET";
        // A field makes gh send a POST.
        return args.some((word) => /^(?:-[fF]|--field|--raw-field|--input)(?:=|$)|^-[fF]./u.test(word));
    }
    if (group === "release")
        return !["", "list", "view", "download"].includes(verb);
    if (group === "gist")
        return ["create", "edit", "delete"].includes(verb);
    if (group === "pr")
        return ["create", "merge"].includes(verb);
    if (group === "secret")
        return ["set", "delete", "remove"].includes(verb);
    if (group === "workflow")
        return verb === "run";
    if (group === "repo")
        return verb === "sync" || verb === "delete";
    return false;
}
const MANAGER_VALUE_FLAGS = new Set([
    "--prefix",
    "-C",
    "--workspace",
    "-w",
    "--filter",
    "-F",
    "--cwd",
    "--dir",
    "--loglevel",
    "--tag",
    "--registry",
    "--access",
    "--otp",
    "--scope",
    "--userconfig",
    "--globalconfig",
    "--cache",
]);
const MANAGER_SUBS = new Set([
    ...RELEASE_SUBS,
    "config",
    "pkg",
    "set",
    "token",
    "whoami",
    "view",
    "search",
    "exec",
    "x",
    "dlx",
    "run",
    "test",
    "start",
    "install",
    "ci",
    "add",
    "remove",
    "update",
    "outdated",
    "list",
    "help",
    "version",
    "init",
    "create",
    "link",
    "unlink",
    "pack",
    "patch",
    "prune",
    "rebuild",
    "fund",
    "audit",
    "doctor",
    "explain",
    "import",
    "root",
    "bin",
    "prefix",
    "ls",
    "why",
    "get",
    "edit",
    "explore",
    "adduser",
    "deprecate",
]);
function releaseVerb(words) {
    const program = words[0] ?? "";
    if (MANAGERS.has(program)) {
        // Flags before the verb may carry a value (`npm --loglevel silly publish`, `pnpm -F x publish`): a long
        // flag whose next word is no known subcommand takes that word as its value.
        let at = 1;
        while (at < words.length && (words[at] ?? "").startsWith("-") && words[at] !== "--") {
            const word = words[at] ?? "";
            if (word.includes("=") || MANAGER_VALUE_FLAGS.has(word) === false) {
                const next = words[at + 1];
                at +=
                    !word.includes("=") &&
                        !MANAGER_VALUE_FLAGS.has(word) &&
                        next !== undefined &&
                        !next.startsWith("-") &&
                        !MANAGER_SUBS.has(next)
                        ? 2
                        : 1;
                if (MANAGER_VALUE_FLAGS.has(word) && !word.includes("="))
                    at += 1;
            }
            else
                at += 2;
        }
        if (words[at] === "--")
            at += 1;
        // `npm config set` (and `npm set`) writes an npmrc, which can name the shell npm runs scripts with.
        if ((words[at] === "config" && ["set", "delete", "rm", "edit", "fix"].includes(words[at + 1] ?? "")) ||
            words[at] === "set")
            return RULE.secret;
        // `npm pkg set version=…` / `scripts.…` writes the fields a later run executes or publishes under.
        if (words[at] === "pkg" &&
            ["set", "delete"].includes(words[at + 1] ?? "") &&
            words.slice(at + 2).some((word) => /^(?:version|scripts(?:\.|$)|bin(?:\.|$))/u.test(word)))
            return RULE.forbidden;
        return RELEASE_SUBS.has(words[at] ?? "") ? RULE.forbidden : null;
    }
    if (PUBLISHERS.has(`${program} ${words[1] ?? ""}`) || ONE_WORD_PUBLISHERS.has(program))
        return RULE.forbidden;
    if (program === "gh")
        return ghSends(words.slice(1)) ? RULE.forbidden : null;
    if (program === "defaults" && words[1] === "write")
        return RULE.forbidden;
    if ((program === "cargo" && ["publish", "yank", "owner"].includes(words[1] ?? "")) ||
        (program === "twine" && words[1] === "upload") ||
        (program === "skopeo" && words[1] === "copy") ||
        (program === "dotnet" && words[1] === "nuget" && words[2] === "push") ||
        (program === "dart" && words[1] === "pub" && words[2] === "publish") ||
        (program === "mix" && words[1] === "hex.publish"))
        return RULE.forbidden;
    if (/^(?:mvn|mvnw|gradle|gradlew)$/u.test(program)) {
        const verb = words.slice(1).find((word) => !word.startsWith("-"));
        if (verb === "publish" || verb === "deploy")
            return RULE.forbidden;
    }
    if ((program === "poetry" || program === "uv") && words[1] === "version") {
        // A bare `version` only prints it; a bump part (`patch`, `--bump …`) writes the next release.
        if (words.slice(2).some((word) => ["patch", "minor", "major"].includes(word) || word.startsWith("--bump")))
            return RULE.forbidden;
    }
    if (program === "docker") {
        if (words[1] === "image" && words[2] === "push")
            return RULE.forbidden;
        if (((words[1] === "buildx" && words[2] === "build") || words[1] === "build") &&
            words.some((word) => word === "--push" || word.startsWith("--push=")))
            return RULE.forbidden;
    }
    if (/^python[\d.]*$/u.test(program)) {
        const at = words.indexOf("-m");
        const module = at >= 0 ? (words[at + 1] ?? "") : "";
        if (module === "twine" && words.includes("upload"))
            return RULE.forbidden;
        if (module === "flit" && words.includes("publish"))
            return RULE.forbidden;
    }
    if (program === "changeset" && (words[1] === "publish" || words[1] === "version"))
        return RULE.forbidden;
    return null;
}
/** The rule a decoded command (program and arguments) breaks by its verb: a git history change, a release or a send. */
export function verbRule(words) {
    const program = programOf(words);
    if (program === "git")
        return historyVerb(["git", ...words.slice(1)]);
    // The dashed helper form names the same verb (`git-push origin main`).
    if (/^git-.+/u.test(program)) {
        const dashed = historyVerb(["git", program.slice(4), ...words.slice(1)]);
        if (dashed !== null)
            return dashed;
    }
    return releaseVerb([program, ...words.slice(1)]);
}
const SHELLS = /^(?:\S*\/)?(?:(?:ba|z|da|k|fi|tc|c)?sh|pwsh|powershell|fish)$/u;
const PIPED_DOWNLOAD = /\b(?:curl|wget)\b[^\n;]*\|\s*(?:sudo\s+)?(?:env\s+)?(?:\S*\/)?(?:ba|z|da|k)?sh\b|(?:^|[\s;&|(])(?:ba|z|da|k)?sh\s+(?:-\w+\s+)*(?:<\s*)?<\(\s*(?:curl|wget)\b|(?:ba|z|da|k)?sh\s+-c\s+["']?\$\(\s*(?:curl|wget)\b/u;
const INTERPRETERS = /^(?:\S*\/)?(?:python[\d.]*|node|nodejs|deno|bun|ruby|perl|php|osascript)$/u;
const LAUNCH = /\b(?:subprocess|os\.(?:system|popen|exec\w*|spawn\w*)|pty\.spawn|Popen|child_process|exec(?:Sync|File|FileSync)?\s*\(|spawn(?:Sync)?\s*\(|system\s*\(|IO\.popen|Open3|Deno\.(?:run|Command)|Bun\.spawn|shell_exec|passthru|proc_open|do shell script)|%x|`/u;
const OPAQUE = /\$\(|`|<\(|>\(|(?:^|[\s;&|(])(?:eval|xargs|source)\s|\|\s*(?:\S*\/)?(?:sudo\s+)?(?:ba|z|da|k|fi)?sh\b|(?:^|[\s;&|(])(?:\S*\/)?(?:ba|z|da|k|fi)?sh\s+-[A-Za-z]*c\b/u;
const HEREDOC = /<<(-?)[ \t]*(['"]?)([A-Za-z_][\w-]*)\2/gu;
function feederOf(words) {
    if (words.some((word) => SHELLS.test(word) || ["eval", "source", ".", "xargs", "ssh"].includes(word)))
        return "shell";
    return words.some((word) => INTERPRETERS.test(word)) ? "code" : "data";
}
/** Here-doc bodies apart from the command: `text` keeps each opening line and its end marker. */
export function splitHeredocs(command) {
    const lines = command.split("\n");
    const kept = [];
    const bodies = [];
    for (let at = 0; at < lines.length; at += 1) {
        const line = lines[at] ?? "";
        kept.push(line);
        for (const match of [...line.matchAll(HEREDOC)].filter((found) => line[(found.index ?? 0) - 1] !== "<")) {
            const dash = match[1];
            const delimiter = match[3] ?? "";
            const body = [];
            at += 1;
            while (at < lines.length && (dash ? (lines[at] ?? "").replace(/^\t+/u, "") : lines[at]) !== delimiter) {
                body.push(lines[at] ?? "");
                at += 1;
            }
            if (at < lines.length)
                kept.push(lines[at] ?? "");
            // A pipe at the end of the line goes on after the body.
            let feeders = line;
            for (let next = at + 1; /\|&?[ \t]*$/u.test(feeders) && next < lines.length; next += 1)
                feeders += ` ${lines[next] ?? ""}`;
            bodies.push({
                feeder: feederOf(feeders
                    .split(/[\s|;&()]+/u)
                    .filter(Boolean)
                    .map(unquote)),
                body: body.join("\n"),
            });
        }
    }
    return { text: kept.join("\n"), bodies };
}
const CODE_ARG = /(\S+)\s+(-[A-Za-z]*c|-e|--eval|-p|--print)\s+(?:'([^']*)'|"((?:[^"\\]|\\.)*)")/gu;
const CODE_FLAGS = new Set(["-c", "-e", "--eval", "-p", "--print"]);
const EVAL_ARG = /(?:^|[\s;&|(])eval\s+(?:'([^']*)'|"((?:[^"\\]|\\.)*)")/gu;
function quotedCode(text) {
    const out = [];
    for (const [, program = "", flag = "", single, double] of text.matchAll(CODE_ARG)) {
        const name = unquote(program);
        const feeder = SHELLS.test(name) && /^-[A-Za-z]*c$/u.test(flag)
            ? "shell"
            : INTERPRETERS.test(name) && CODE_FLAGS.has(flag)
                ? "code"
                : "data";
        out.push({ feeder, body: single ?? double ?? "" });
    }
    for (const [, single, double] of text.matchAll(EVAL_ARG))
        out.push({ feeder: "shell", body: single ?? double ?? "" });
    return out;
}
/** A forbidden verb anywhere in code, its words split at any punctuation (`['git', 'push']`). */
function verbIn(code) {
    const tokens = code.split(/[^\w./@+-]+/u).filter(Boolean);
    for (let at = 0; at < tokens.length; at += 1) {
        const words = [(tokens[at] ?? "").split("/").at(-1) ?? "", ...tokens.slice(at + 1)];
        const rule = words[0] !== "git" ? releaseVerb(words) : gitSub(words).sub === "commit" ? RULE.charter : historyVerb(words);
        if (rule !== null)
            return rule;
    }
    return null;
}
const codeRule = (code) => (LAUNCH.test(code) ? verbIn(code) : null);
/** The command with its data taken out (non-shell here-doc bodies, quoted words), or whole when data could run. */
export function dataBlanked(command) {
    if (OPAQUE.test(command))
        return command;
    const { text, bodies } = splitHeredocs(command);
    if (bodies.some(({ feeder }) => feeder === "shell"))
        return command;
    return text.replace(/'[^']*'|"(?:[^"\\]|\\.)*"/gu, "''");
}
const PREFIX_PROGRAMS = ["env", "nice", "nohup", "command", "exec", "xargs", "timeout"];
const ENV_VALUE_FLAGS = new Set(["-u", "--unset", "-C", "--chdir"]);
/** The words after an `env` prefix: its flags (with their values) and assignments skipped. */
function afterEnv(words) {
    let at = 1;
    while (at < words.length) {
        const word = words[at] ?? "";
        // `-S` holds the command to run (attached, or as the next words), so something follows.
        if (word === "-S" || word === "--split-string")
            return words.slice(at + 1);
        if (/^-[A-Za-z]*S./u.test(word))
            return [word.slice(word.indexOf("S") + 1), ...words.slice(at + 1)];
        if (word.startsWith("--split-string="))
            return [word.slice("--split-string=".length), ...words.slice(at + 1)];
        if (ENV_VALUE_FLAGS.has(word))
            at += 2;
        else if (word.startsWith("-") || ASSIGN.test(word))
            at += 1;
        else
            break;
    }
    return words.slice(at);
}
const programOf = (words) => words[0]?.split("/").at(-1) ?? "";
/**
 * A command that prints the environment: `printenv`, a bare `env` (only flags and assignments after it), a bare
 * `set`, and `export`, `declare` or `typeset` with nothing but `-p`/`-x` flags.
 */
function printsEnvironment(words) {
    const program = programOf(words);
    const rest = words.slice(1);
    if (program === "printenv")
        return true;
    if (program === "env")
        return afterEnv(words).length === 0;
    if (program === "set")
        return rest.length === 0;
    if (["export", "declare", "typeset"].includes(program))
        return rest.every((word) => /^-[px]+$/u.test(word));
    return false;
}
/** A segment that prints a credential: the environment, a host token, or git's credential helper. */
function credentialPrinter(words) {
    if (printsEnvironment(words))
        return true;
    const program = programOf(words);
    if (program === "env")
        return credentialPrinter(afterEnv(words));
    if (program === "gh" && words[1] === "auth")
        return words[2] === "token" || words.includes("--show-token") || words.includes("-t");
    if (program === "git") {
        const { sub, rest } = gitSub(words);
        if (sub === "config" && (has(rest, "--list", "-l", "--get-regexp") || rest[0] === "list"))
            return true;
        return historyVerb(words) === RULE.secret;
    }
    // Credential stores and token printers: each of these puts a stored secret on stdout.
    if (program === "npm" && words[1] === "token")
        return true;
    if (program.startsWith("docker-credential-"))
        return true;
    if (program === "op" && (words[1] === "read" || words[1] === "item"))
        return true;
    if (program === "pass" &&
        (words[1] === "show" ||
            (words[1] !== undefined &&
                !words[1].startsWith("-") &&
                ![
                    "list",
                    "ls",
                    "find",
                    "search",
                    "version",
                    "git",
                    "init",
                    "edit",
                    "insert",
                    "generate",
                    "rm",
                    "mv",
                    "cp",
                    "update",
                ].includes(words[1]))))
        return true;
    if (program === "vault" && (words[1] === "kv" || words[1] === "read"))
        return true;
    if (program === "az" && words.some((word) => word.includes("get-access-token")))
        return true;
    if (program === "kubectl" && words[1] === "config" && words[2] === "view" && words.includes("--raw"))
        return true;
    if (program === "heroku" && words[1] === "auth:token")
        return true;
    if (program === "sysctl" && words.some((word) => word.startsWith("kern.proc")))
        return true;
    return false;
}
/** Interpreter code that dumps the whole environment (a single named lookup is fine). */
const ENV_DUMP = /\bos\.environ\b(?!\s*(?:\.get\b|\[))|\bprocess\.env\b(?!\s*(?:\.\w|\[))|\bDeno\.env\.toObject\b|\bENV\.(?:to_h|to_a|each|inspect)\b|%ENV\b|\bgetenv\(\s*\)/u;
/** Quotes that only glue a command word together (`p""rintenv`, `"printenv"` as the program) are removed. */
function unglued(command) {
    return command
        .replace(/([\w./-])(?:""|'')(?=[\w./-])/gu, "$1")
        .replace(/(^|[\s;&|(`])(["'])([\w./-]+)\2(?=\s|$|[;&|)])/gu, "$1$3");
}
/** Whether any running segment, shell body or interpreter body of `command` prints a credential. Both run modes refuse it. */
export function printsCredential(command) {
    const plain = unglued(command);
    const { text, bodies } = splitHeredocs(plain);
    for (const { feeder, body } of [...bodies, ...quotedCode(text)]) {
        if (feeder === "shell" && printsCredential(body))
            return true;
        if (feeder === "code" && ENV_DUMP.test(body))
            return true;
    }
    return segmentsOf(dataBlanked(plain)).some((words) => {
        if (printsEnvironment(words))
            return true;
        let at = 0;
        while (PREFIX_PROGRAMS.includes(words[at] ?? "") && words[at] !== "env")
            at += words[at] === "timeout" ? 2 : 1;
        return credentialPrinter(words.slice(at));
    });
}
/** Programs that run code given in their own arguments, and the marker that shows the code starts a process. */
const ARGUMENT_CODE = new Map([
    ["awk", /\bsystem\s*\(|\bgetline\b|\|/u],
    ["gawk", /\bsystem\s*\(|\bgetline\b|\|/u],
    ["mawk", /\bsystem\s*\(|\bgetline\b|\|/u],
    ["nawk", /\bsystem\s*\(|\bgetline\b|\|/u],
    ["sed", /(?:^|[\s;{}\d/$])e(?:\s|$)/u],
    ["gsed", /(?:^|[\s;{}\d/$])e(?:\s|$)/u],
    ["php", /./u],
    ["perl", /./u],
    ["ruby", /./u],
    ["lua", /./u],
    ["luajit", /./u],
    ["R", /./u],
    ["Rscript", /./u],
    ["dc", /!/u],
    ["osascript", /./u],
    ["vim", /!/u],
    ["vi", /!/u],
    ["nvim", /!/u],
    ["less", /!/u],
    ["more", /!/u],
    ["busybox", /./u],
    ["xargs", /./u],
    ["watch", /./u],
    ["tmux", /./u],
    ["screen", /./u],
    ["script", /./u],
    ["parallel", /./u],
    ["ssh", /./u],
    ["emacs", /(?:shell-command|async-shell-command|call-process|start-process)/u],
    ["expect", /\bspawn\b|\bsend\b/u],
]);
/** Programs that schedule a job to run later, outside the run: refused as an outward action. */
const SCHEDULERS = new Set(["at", "batch", "crontab", "launchctl", "systemd-run"]);
/** `git -c` keys whose value git runs as a command. */
const GIT_RUNNING_KEY = /^(?:alias\.[^=]*=|core\.(?:sshcommand|pager|editor|fsmonitor|hookspath|askpass)=|credential\.|diff\.[^=]*\.?(?:external|textconv|command)=|gpg\.|sequence\.editor=|uploadpack\.|filter\.|pager\.|protocol\.ext\.)/iu;
/**
 * Code a program runs from its arguments (`awk` with `system()`, `sed` with `e`, `perl -e`, `vim -c '!…'`,
 * `ssh host '…'`, `watch …` and the like) is read as code: a forbidden verb inside it is that verb. A `git -c` key that
 * runs a command, a scheduler, and a program or git/npm verb built from shell expansion are refused outright.
 */
function argumentCodeRule(words, raw) {
    const program = programOf(words);
    if (program.includes("$"))
        return RULE.expansion;
    if (SCHEDULERS.has(program))
        return RULE.forbidden;
    if (program === "git") {
        // Read from the raw text: the data blanking takes the quoted value away.
        for (const [, key = "", start = ""] of raw.matchAll(/(?:^|\s)-c\s+["']?([^=\s"']+)=\s*["']?(\S?)/gu))
            if (GIT_RUNNING_KEY.test(`${key}=${start}`))
                return RULE.forbidden;
        const { sub, rest } = gitSub(words);
        if (sub.includes("$"))
            return RULE.expansion;
        return verbIn(rest.filter((word) => word.startsWith("!")).join(" "));
    }
    if (MANAGERS.has(program) || program === "gh") {
        const verb = words.slice(1).find((word) => !word.startsWith("-"));
        if (verb?.includes("$"))
            return RULE.expansion;
    }
    // The code may hold quotes, parentheses and pipes the segment split broke apart, so the whole command is read.
    const marker = ARGUMENT_CODE.get(program);
    if (marker === undefined)
        return null;
    return marker.test(raw) ? verbIn(raw.replace(/!/gu, " ")) : null;
}
/** The text rules (a) and (d): the running segments, shell bodies (`-c`, eval, here-docs) and interpreter process calls. */
export function deniedByText(raw) {
    if (PIPED_DOWNLOAD.test(raw))
        return RULE.download;
    if (printsCredential(raw))
        return RULE.secret;
    const command = unglued(raw);
    const { text, bodies } = splitHeredocs(command);
    for (const { feeder, body } of [...bodies, ...quotedCode(text)]) {
        const rule = feeder === "shell" ? deniedByText(body) : feeder === "code" ? codeRule(body) : null;
        if (rule !== null)
            return rule;
    }
    for (const words of segmentsOf(dataBlanked(command))) {
        let at = 0;
        while (PREFIX_PROGRAMS.includes(words[at] ?? "") && words[at] !== "xargs")
            at +=
                words[at] === "timeout"
                    ? 2
                    : words[at] === "env"
                        ? words.length - afterEnv(words.slice(at)).length - at
                        : 1;
        const rule = argumentCodeRule(words.slice(at), command);
        if (rule !== null)
            return rule;
    }
    for (const words of segmentsOf(dataBlanked(command))) {
        let at = 0;
        while (PREFIX_PROGRAMS.includes(words[at] ?? ""))
            at += words[at] === "timeout" ? 2 : 1;
        const used = words.slice(at);
        if (["sudo", "doas"].includes(used[0] ?? ""))
            return RULE.sudo;
        if (used[0] === "git") {
            const rule = historyVerb(used);
            if (rule !== null)
                return rule;
        }
        const rule = releaseVerb(used);
        if (rule !== null)
            return rule;
    }
    return null;
}
/** Whether a command carries code the text rules do not read: a here-doc, `-c`/`-e` code, or `eval`. */
export function carriesCode(command) {
    return /<<|(?:^|\s)-[ce](?:\s|$)|(?:^|[\s;&|(])eval\s/u.test(command);
}
