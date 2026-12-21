import { existsSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { gitSub, RULE, segmentsOf } from "./zero-touch-rules.js";
/**
 * The path rules of zero-touch start-work: (b) a secret or a settings file, and (c) a write inside `.git`, the run's
 * state folder, or outside the project and the temp folders. They read every path-like word of a command; only a
 * command that can write is held to rule (c), so reading a file outside the project stays free.
 */
const READERS = new Set([
    "cat",
    "head",
    "tail",
    "less",
    "more",
    "ls",
    "wc",
    "grep",
    "egrep",
    "fgrep",
    "rg",
    "ag",
    "find",
    "stat",
    "file",
    "diff",
    "cmp",
    "comm",
    "sed",
    "awk",
    "jq",
    "yq",
    "sort",
    "uniq",
    "cut",
    "tr",
    "nl",
    "column",
    "echo",
    "printf",
    "date",
    "pwd",
    "which",
    "whereis",
    "type",
    "true",
    "false",
    "test",
    "[",
    "[[",
    "basename",
    "dirname",
    "realpath",
    "readlink",
    "du",
    "df",
    "tree",
    "id",
    "whoami",
    "uname",
    "hostname",
    "sleep",
    "seq",
    "md5",
    "md5sum",
    "shasum",
    "sha256sum",
    "cd",
    "for",
    "in",
    "case",
    "export",
    "local",
    "declare",
    "unset",
    "shift",
    "return",
    "break",
    "continue",
    "exit",
    "set",
    "wait",
    "read",
    ":",
    "git",
]);
const GIT_READS = new Set([
    "status",
    "diff",
    "log",
    "show",
    "rev-parse",
    "ls-files",
    "grep",
    "blame",
    "describe",
    "shortlog",
    "branch",
    "remote",
    "cat-file",
    "ls-tree",
]);
const WRITE_REDIRECT = />>?(?!\s*(?:&|\/dev\/(?:null|stdout|stderr|tty)\b))/u;
const WHOLE_DISK_WRITERS = new Set([
    "rm",
    "rmdir",
    "unlink",
    "shred",
    "mv",
    "cp",
    "chmod",
    "chown",
    "chgrp",
    "ln",
    "tee",
    "find",
    "truncate",
    "dd",
    "install",
    "rsync",
]);
const DEVICES = /^\/dev\/(?:null|stdout|stderr|tty|fd\/\d+)$/u;
const URL = /[a-z][\w+.-]*:\/\/\S*/giu;
const SYSTEM_BIN = /^\/(?:usr|bin|sbin|opt|nix|System)\//u;
function canWrite(command) {
    if (WRITE_REDIRECT.test(command.replace(/\d?>&\d/gu, "")))
        return true;
    return segmentsOf(command).some((words) => {
        const [program = "", ...args] = words;
        if (!READERS.has(program))
            return true;
        if (program === "find")
            return args.some((word) => /^-(?:delete|exec|execdir|ok|okdir|fprint\w*|fls)$/u.test(word));
        if (program === "sed")
            return args.some((word) => /^-[a-zA-Z]*i/u.test(word) || word.startsWith("--in-place"));
        if (program === "git")
            return !GIT_READS.has(gitSub(words).sub);
        return false;
    });
}
function expandHome(word, home) {
    if (word === "~" || word.startsWith("~/"))
        return `${home}${word.slice(1)}`;
    if (word.startsWith("~"))
        return "/";
    return word.replace(/^\$\{?HOME\}?(?=\/|$)/u, home);
}
const WINDOWS = process.platform === "win32";
/** On Windows, the colon of a drive path (`C:\x`, `C:/x`), which must not split the word. */
const DRIVE_COLON = /(?<![\w.-])([A-Za-z]):(?=[\\/])/gu;
const DRIVE_PATH = /^[A-Za-z]:[\\/]/u;
const POSIX_TOP = /^\/(?:etc|tmp|usr|bin|sbin|var|dev|home|opt|mnt|proc|root|lib\w*)(?:\/|$)/u;
const SCRIPT_RUNNERS = /^(?:\S*\/)?(?:python[\d.]*|node|nodejs|deno|bun|ruby|perl|php|tsx|ts-node|ba?sh|zsh|dash|ksh)$/u;
/** Every path-like word of a command, and the ones it may write (the script a runner starts is only read). */
function pathWords(command, cwd, home) {
    const words = [];
    const reads = [];
    let scripted = false;
    let here = cwd;
    for (const segment of segmentsOf(command.replace(URL, " "))) {
        const tokens = segment
            .flatMap((word) => (WINDOWS ? word.replace(DRIVE_COLON, "$1\u0000") : word).split(/[\s'"=,:<>{}[\]]+/u))
            .filter(Boolean)
            .map((token) => (WINDOWS ? token.replaceAll("\u0000", ":") : token));
        if (tokens[0] === "cd") {
            // The folder it moves into is a path word of its own: whatever writes next runs there.
            here = resolve(here, expandHome(tokens[1] ?? "~", home));
            words.push(here);
            continue;
        }
        // A segment's program is not a target (a bare name or a system binary); a path that opens a segment cut at a
        // parenthesis is (`open('~/.zshrc')`). `ln` writes only its last word; the others are link targets.
        scripted = SCRIPT_RUNNERS.test(tokens[0] ?? "");
        const checked = tokens[0] === "ln"
            ? tokens.slice(-1)
            : tokens.filter((token, index) => index > 0 || (/[/~]/u.test(token) && !SYSTEM_BIN.test(token)));
        for (const token of checked) {
            const expanded = expandHome(token, home);
            if (/^\/+$/u.test(expanded)) {
                if (WHOLE_DISK_WRITERS.has(tokens[0] ?? ""))
                    words.push("/");
                continue;
            }
            if (DEVICES.test(expanded) || expanded.startsWith("-"))
                continue;
            const script = scripted;
            scripted = false;
            // An absolute word whose top folder does not exist (a regex literal such as `/a/g`) names nothing writable.
            // On Windows a POSIX system folder (`/etc/hosts`) is a path even though the drive has none: Git Bash maps it
            // into its own install, outside the project.
            if (expanded.startsWith("/") &&
                !(WINDOWS && POSIX_TOP.test(expanded)) &&
                !existsSync(resolve(here, `/${expanded.split("/")[1]}`)))
                continue;
            const pathy = expanded.startsWith("/") ||
                (WINDOWS && DRIVE_PATH.test(expanded)) ||
                expanded.startsWith(".") ||
                expanded.includes("/") ||
                /^id_|\.pem$|\.key$|^\.env/u.test(expanded);
            if (!pathy)
                continue;
            // The first operand after a script runner is the script it starts: read, not written.
            (script ? reads : words).push(resolve(here, expanded));
        }
    }
    return { all: [...words, ...reads], targets: words };
}
/** The rules (b) and (c) for one command: its secret path words, and, when it can write, the protected and outside ones. */
export function deniedByPaths(command, cwd, checks) {
    const { all, targets } = pathWords(command, cwd, checks.home);
    if (all.some((path) => checks.secret(path)))
        return RULE.secret;
    if (!canWrite(command))
        return null;
    if (targets.some((path) => checks.protectedPath(path)))
        return RULE.protected;
    if (targets.some((path) => !checks.writable(path)))
        return RULE.outside;
    return null;
}
const PROTECTED_STATE = new Set(["start-work", "snapshots.git"]);
/**
 * `.git` anywhere, the `.litcodex` folder as a whole, and its `start-work` state and `snapshots.git` store. The other
 * subfolders (plans, evidence, scratch and the folders each skill writes) stay writable. `path` is folded and absolute.
 */
export function insideProtected(path) {
    const parts = path.split(/[\\/]/u);
    if (parts.includes(".git"))
        return true;
    const at = parts.lastIndexOf(".litcodex");
    return at >= 0 && (at === parts.length - 1 || PROTECTED_STATE.has(parts[at + 1] ?? ""));
}
export function covers(root, path) {
    const rel = relative(root.normalize("NFC"), path.normalize("NFC"));
    return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}
