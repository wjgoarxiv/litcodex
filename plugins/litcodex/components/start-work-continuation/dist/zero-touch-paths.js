import { existsSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { commandWords, fromGitBash, pathFolders, pathFrom, readShell, typedPath, WINDOWS, } from "./zero-touch-plain-forms.js";
import { gitSub, RULE, segmentsOf, splitHeredocs } from "./zero-touch-rules.js";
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
    "sysctl",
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
const ASSIGN = /^[A-Za-z_]\w*\+?=/u;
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
const QUOTED = /'[^']*'|"(?:[^"\\]|\\[\s\S])*"/gu;
const SETS_PATH = /(?:^|[\n;&|(){}`]|\b(?:do|then|else|elif|if|while|until|time|command|builtin)\s)[ \t]*(?:![ \t]+)?(?:(?:export|declare|local)\s(?:[^\n;&|]*\s)?|(?:\w+\+?=[^\s;&|]*[ \t]+)*)(?:PATH|path)(?:\[\w+\])?(\+?)=([^\s;&|()`]*)/gu;
const LOSES_PATH = /(?:^|[\n;&|(){}`]|\b(?:do|then|else|elif|if|while|until|time|command|builtin)\s)[ \t]*(?:![ \t]+)?(?:(?:\w+\+?=[^\s;&|]*[ \t]+)*(?:read|unset)\s[^\n;&|]*\bPATH\b|(?:export|declare|local|read|unset)\s(?:[^\n;&|()`]*\s)?[$`]|for\s+PATH\b|set\s+-A\s+(?:PATH|path)\b|printf\s+-v\s*PATH\b)|\$\{(?:PATH|path):?:?=/u;
const PROGRAM_FOLDER = /^(?:\$\{?(?:PATH|path)\}?|(?:(?:\$PWD|\$\{PWD\}|\.)\/)?node_modules\/\.bin|(?:\/(?:usr|bin|sbin|nix|System|Library)|\/opt\/(?:homebrew|local)|(?:~|\$HOME|\$\{HOME\})\/\.(?:local|cargo|bun|deno|volta|pyenv|rbenv|nvm|npm-global))(?:\/(?!\.\.?(?:\/|$))[\w.@+-]+)*)$/u;
const WINDOWS_PROGRAM_FOLDER = /^(?:[A-Za-z]:|\/[A-Za-z])\/(?:Windows|Program Files(?: \(x86\))?|ProgramData)(?:\/(?!\.\.?(?:\/|$))[\w.@+ ()-]+)*$/u;
const isProgramFolder = (folder) => PROGRAM_FOLDER.test(folder) || (WINDOWS && WINDOWS_PROGRAM_FOLDER.test(folder.replaceAll("\0", " ")));
/**
 * Whether PATH may lead to a folder the run can fill (`PATH=$PWD/bin:$PATH`): `ls` is then no sure reader. The old
 * PATH and the folders of the system or of a tool installer are fine.
 */
function pathLeadsToRun(command) {
    const text = command
        .replace(QUOTED, (piece) => {
        const inner = piece.slice(1, -1);
        // A substitution inside double quotes runs; other spaces and operators in quotes are text.
        return /^".*(?:\$\(|`)/su.test(piece) ? inner : inner.replace(/[\s;&|()`]/gu, "\0");
    })
        .replaceAll("\\", "");
    if (LOSES_PATH.test(text))
        return true;
    return [...text.matchAll(SETS_PATH)].some(([, plus, value = ""]) => {
        const folders = pathFolders(plus ? value.replace(/^:/u, "") : value);
        return folders.some((folder) => !isProgramFolder(folder));
    });
}
// `export PATH="/opt/homebrew/bin:$PATH"` writes to no folder: such a step names no target when every folder is a program
// folder. A command that names PATH again, or zsh's `$path`, may hand those folders on, so it is read whole.
const PATH_STATEMENT = /(^|[\n;&|(){}])[ \t]*(?:export[ \t]+)?PATH=((?:"[^"\n]*"|'[^'\n]*'|[^\s;&|()<>"'`])+)(?=[ \t]*(?:$|[\n;&|]))/gu;
function withoutPathLine(command) {
    const rest = command.replace(PATH_STATEMENT, (step, lead, value) => pathFolders(value.replace(/["']/gu, "")).every(isProgramFolder) ? `${lead} : ` : step);
    return /\bPATH\b|\$(?:\{[^}]*|\S*)path\b/u.test(rest) ? command : rest;
}
function canWrite(command) {
    if (WRITE_REDIRECT.test(command.replace(/\d?>&\d/gu, "")) || pathLeadsToRun(command))
        return true;
    return commandsOf(command).some((words) => {
        const [program = "", ...args] = words;
        if (!READERS.has(program))
            return true;
        if (program === "find")
            return args.some((word) => /^-(?:delete|exec|execdir|ok|okdir|fprint\w*|fls)$/u.test(word));
        if (program === "sed")
            return args.some((word) => /^-[a-zA-Z]*i/u.test(word) || word.startsWith("--in-place"));
        if (program === "git")
            return !GIT_READS.has(gitSub(words).sub);
        if (program === "sysctl")
            return args.some((word) => /^-\w*[wfp]/u.test(word) || word.includes("="));
        return false;
    });
}
/**
 * The commands of a text as word lists. Where the shell reader follows the text its words are used, so a quoted or
 * escaped bracket (`find . \( -name x \)`) stays an argument; any other text is split roughly.
 */
function commandsOf(command) {
    const shell = readShell(command);
    if (shell === null || shell.bodies.length > 0)
        return segmentsOf(command);
    return shell.segments
        .map((segment) => commandWords(segment).map((word) => word.text))
        .map((words) => {
        const first = words.findIndex((word) => !ASSIGN.test(word));
        return first < 0 ? [] : words.slice(first);
    })
        .filter((words) => words.length > 0);
}
const MAX_FOLDERS = 16;
const LOOPS = new Set(["for", "while", "until", "select", "repeat"]);
const BLOCKS = new Set(["if", "case", "{"]);
const BLOCK_ENDS = new Set(["fi", "done", "esac", "}"]);
const isFolder = (path) => {
    try {
        return statSync(path).isDirectory();
    }
    catch {
        return false;
    }
};
/**
 * Every folder the shell may stand in while a command with a `cd` runs, or null when each `cd` surely moves it (or the
 * text is not followed). A `cd` in a subshell moves only that subshell; one in a pipe, a branch, a block or after a
 * step that can fail may not run; one into a folder that is not there, or that an earlier step may have taken away,
 * may fail. A later `cd ..` then starts from either folder.
 */
function possibleFolders(command, cwd, home) {
    const steps = stepFolders(command, cwd, home);
    return steps === null ? null : [...new Set([cwd, ...steps.flatMap(({ folders }) => folders)])];
}
/** The same walk, step by step: each step's text with every folder it may run in; a `cd` lists where it may lead. */
export function stepFolders(command, cwd, home) {
    if (!/\b(?:cd|pushd|popd)\b/u.test(command))
        return null;
    const shell = readShell(command);
    if (shell === null)
        return null;
    const steps = [];
    const seen = new Set([cwd]);
    // Past the limit it may stand anywhere, which the root says.
    const joined = (left, right) => {
        const all = [...new Set([...left, ...right])];
        return all.length <= MAX_FOLDERS ? all : [...all.slice(0, MAX_FOLDERS), resolve(cwd, "/")];
    };
    const same = (left, right) => left.join("\0") === right.join("\0");
    const outer = [];
    const blocks = [];
    let here = [cwd];
    // Where the shell stands when an earlier part of this `&&` chain stopped it.
    let stopped = [];
    let listStart = here;
    let unsure = /\bCDPATH\b/u.test(command);
    let wrote = false;
    const leaveTo = (depth) => {
        while (outer.length > depth)
            here = outer.pop() ?? here;
    };
    for (const segment of shell.segments) {
        // The `)` of a `case` pattern closes nothing, so the count can fall below zero; a later `(` is then not seen.
        const depth = Math.max(0, segment.depth);
        if (segment.depth < 0)
            unsure = true;
        if (segment.before !== "&&") {
            here = joined(here, stopped);
            stopped = [];
        }
        // A list that ends in `&` ran in a shell of its own.
        if (segment.before === "&" && !same(here, listStart)) {
            unsure = true;
            here = joined(here, listStart);
        }
        if (!/^(?:&&|\|\||\|)$/u.test(segment.before))
            listStart = here;
        // A new `(` at the same depth is another subshell.
        leaveTo(segment.before === "(" ? Math.max(0, depth - 1) : depth);
        while (outer.length < depth)
            outer.push(here);
        for (const { text } of segment.words) {
            if (LOOPS.has(text))
                blocks.push(true);
            else if (BLOCKS.has(text))
                blocks.push(false);
            else if (BLOCK_ENDS.has(text))
                blocks.pop();
            else if (!/^(?:do|then|else|elif|!|time)$/u.test(text))
                break;
        }
        const words = commandWords(segment).filter(({ text }) => !ASSIGN.test(text));
        const text = command.slice(segment.words[0]?.start ?? 0, segment.words.at(-1)?.end ?? 0);
        if (words[0]?.text === "popd") {
            here = [...seen];
            unsure = true;
        }
        if (words[0]?.text !== "cd" && words[0]?.text !== "pushd") {
            steps.push({ text, folders: here, moves: false });
            wrote ||= canWrite(text);
            continue;
        }
        const operands = words.slice(1).filter(({ text }) => !/^(?:-[LPq]+|--)$|^\d*[<>]/u.test(text));
        const to = expandHome(operands[0]?.text ?? "~", home);
        const moved = to === "-" ? [...seen] : [...new Set(here.map((folder) => resolve(folder, to)))];
        const up = /^\.\.(?:\/\.\.)*\/?$/u.test(to);
        const mayNotRun = segment.before === "||" ||
            [segment.before, segment.after].some((operator) => operator === "|" || operator === "&") ||
            blocks.length > 0;
        const mayFail = operands.length > 1 || (wrote && !up) || !moved.every(isFolder);
        if (depth > 0)
            unsure = true;
        if (mayNotRun || mayFail || segment.before === "&&") {
            unsure = true;
            stopped = joined(stopped, here);
        }
        // A loop may move the shell any number of times.
        if (blocks.includes(true) && !isAbsolute(to))
            here = joined(here, [...moved, resolve(cwd, "/")]);
        else
            here = mayNotRun ? joined(here, moved) : moved;
        for (const folder of here)
            seen.add(folder);
        steps.push({ text, folders: here, moves: true });
    }
    return unsure ? steps : null;
}
function expandHome(word, home) {
    if (word === "~" || word.startsWith("~/"))
        return `${home}${word.slice(1)}`;
    if (word.startsWith("~"))
        return "/";
    return fromGitBash(word.replace(/^\$\{?HOME\}?(?=\/|$)/u, home));
}
/** On Windows, the colon of a drive path (`C:\x`, `C:/x`), which must not split the word. */
const DRIVE_COLON = /(?<![\w.-])([A-Za-z]):(?=[\\/])/gu;
const DRIVE_PATH = /^[A-Za-z]:[\\/]/u;
const POSIX_TOP = /^\/(?:etc|tmp|usr|bin|sbin|var|dev|home|opt|mnt|proc|root|lib\w*)(?:\/|$)/u;
const SCRIPT_RUNNERS = /^(?:\S*\/)?(?:python[\d.]*|node|nodejs|deno|bun|ruby|perl|php|tsx|ts-node|ba?sh|zsh|dash|ksh)$/u;
/**
 * The command with each folder of the run whose name the words below would be cut at (`/x/a b`) as one mark, where it
 * stands escaped or opens a quoted piece, and the way back from a word to its path.
 */
function withRootsMarked(command, folders) {
    const roots = [...new Set(folders.map((folder) => pathFrom(folder, ".")))].filter((root) => typedPath(root) !== root);
    let text = command;
    for (const [index, root] of roots.entries()) {
        const mark = String.fromCharCode(0xe000 + index);
        const names = WINDOWS ? [root, root.replace(/^([A-Z]):/u, (_, drive) => `/${drive.toLowerCase()}`)] : [root];
        for (const name of names) {
            text = text
                .split(typedPath(name))
                .reduce((before, after) => before + (/^(?:[/\s;&|()'"]|$)/u.test(after) ? mark : typedPath(name)) + after)
                .replace(QUOTED, (piece) => piece.startsWith(name, 1) && /^[/'"]/u.test(piece.slice(name.length + 1))
                ? piece.slice(0, 1) + mark + piece.slice(name.length + 1)
                : piece);
        }
    }
    return [text, (word) => word.replace(/[\ue000-\uf8ff]/gu, (mark) => roots[mark.charCodeAt(0) - 0xe000] ?? mark)];
}
/** Every path-like word of a command, and the ones it may write (the script a runner starts is only read). */
function pathWords(command, cwd, { home, roots }) {
    const folders = possibleFolders(command, cwd, home) ?? [];
    const words = [...folders];
    const reads = [];
    let scripted = false;
    let here = cwd;
    const [marked, pathOf] = withRootsMarked(command.replace(URL, " "), [cwd, ...roots]);
    for (const segment of segmentsOf(marked)) {
        const tokens = segment
            .flatMap((word) => (WINDOWS ? word.replace(DRIVE_COLON, "$1\u0000") : word).split(/[\s'"=,:<>{}[\]]+/u))
            .filter(Boolean)
            .map((token) => pathOf(WINDOWS ? token.replaceAll("\u0000", ":") : token));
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
            (script ? reads : words).push(...[here, ...folders].map((folder) => resolve(folder, expanded)));
        }
    }
    return { all: [...words, ...reads], targets: words };
}
const TOKEN = /'[^']*'|"(?:[^"\\`$]|\\[\s\S]|\$\{\w+\}|\$(?![({]))*"|\d?>&\d|&>|&&|\|\||\|&|\$\{\w+\}|\$(?![({'"])|<(?![<(])|(?<=[^\s;&|])#|[^'"\\`(){}#$<]/guy;
const LOOK = /^(?:\/(?:usr\/)?bin\/)?(?:ls|cat|head|tail|wc|stat|du|grep)(?=\s|$)/u;
const LEAD = /^\s*(?:(?:command|builtin)\s+(?:-\w+\s+)*|\w+\+?=\S*\s+)*/u;
const CHANGES_SHELL = /^(?:\S*[\0$]|\w*aliases\[|functions\[|(?:alias|hash|enable|autoload|eval|source|exec|trap|function|coproc|declare|typeset|local|for|while|until|if|case|select|repeat|do|then|else|elif|fi|done|esac|time|!|\.)(?=\s|$))/u;
const TO_NULL = /[\d&]?>>?\s*\/dev\/null(?![^\s|])/gu;
/** The statements of a flat command line, or null when it holds a substitution, a group, a here-doc or a comment. */
function statementsOf(command) {
    const tokens = command.match(TOKEN) ?? [];
    if (tokens.join("").length !== command.length)
        return null;
    const statements = [];
    let text = "";
    let bare = "";
    for (const token of tokens) {
        // A line that ends in a pipe goes on in the next one.
        if (/^(?:&&|\|\||[;&\n])$/u.test(token) && !(token === "\n" && /\|\s*$/u.test(bare))) {
            statements.push({ text, bare, operator: token });
            text = "";
            bare = "";
            continue;
        }
        text += token;
        if (/^['"]/u.test(token))
            bare += "\0";
        else if (/^\d?>&\d$/u.test(token))
            bare += " ";
        else
            bare += token === "|&" ? "|" : token;
    }
    return [...statements, { text, bare, operator: "" }];
}
/**
 * The command without the statements that only look (`ls ~/notes`, `cat a.md | head -5`): beside a step that may write,
 * what they name is still no write target. Unchanged when a later step could take the names up (`$_`, a loop) or when
 * `ls` may have another meaning by then.
 */
function withoutLooks(command) {
    const statements = /\$_(?!\w)|\$\{_\}|(?<![$\w{])(?:PATH\b|path\+?=)/u.test(command) ? null : statementsOf(command);
    if (statements === null || statements.some(({ bare }) => CHANGES_SHELL.test(bare.replace(LEAD, ""))))
        return command;
    const looks = ({ bare }) => !/[<>]/u.test(bare.replace(TO_NULL, "")) && bare.split("|").every((part) => LOOK.test(part.trim()));
    return statements.map((one) => (looks(one) ? " : " : one.text) + one.operator).join("");
}
// A script handed to an interpreter (a here-doc, `python3 -c "…"`) may keep a path in a variable: `p='/x/a.md'`. The word
// readers drop a leading `NAME=value` as the shell's own, so inside such a script the name is set apart from its value.
const SCRIPT_STRING = /((?:^|[\s;&|(])(?:\S*\/)?(?:python[\d.]*|node|nodejs|deno|bun|ruby|perl|php|osascript|lua)(?:\s+[^\s;&|'"]+){0,8}?\s+(?:-[A-Za-z]*[cepr]|--eval|--print|eval)[\s=]*\$?)('[^']*'|"(?:[^"\\]|\\[\s\S])*")/gu;
const SCRIPT_VARIABLE = /(^|[\n;(|&`'"{])([ \t]*[A-Za-z_]\w*\+?)=(?!=)/gu;
function withScriptValues(command) {
    const apart = (script) => script.replace(SCRIPT_VARIABLE, "$1$2 = ");
    let text = command.replace(SCRIPT_STRING, (_, start, script) => start + apart(script));
    for (const { feeder, body } of splitHeredocs(text).bodies)
        if (feeder === "code" && body.includes("="))
            text = text.split(body).join(apart(body));
    return text;
}
/** The rules (b) and (c) for one command: its secret path words, and, when it can write, the protected and outside ones. */
export function deniedByPaths(command, cwd, checks) {
    const read = withScriptValues(command);
    const { all } = pathWords(read, cwd, checks);
    if (all.some((path) => checks.secret(path)))
        return RULE.secret;
    if (!canWrite(command))
        return null;
    const { targets } = pathWords(withoutLooks(withoutPathLine(read)), cwd, checks);
    if (targets.some((path) => checks.protectedPath(path)))
        return RULE.protected;
    if (targets.some((path) => !checks.writable(path)))
        return RULE.outside;
    return null;
}
const PROTECTED_STATE = new Set(["start-work", "snapshots.git", "restored-over"]);
/**
 * `.git` anywhere, the `.litcodex` folder as a whole, and its `start-work` state, `snapshots.git` store and
 * `restored-over` copies. The other subfolders (plans, evidence, scratch and the folders each skill writes) stay
 * writable. `path` is folded and absolute.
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
    return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}
