import { createHash } from "node:crypto";
import { closeSync, existsSync, lstatSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync, } from "node:fs";
import { basename, dirname, isAbsolute, join, parse, resolve, sep } from "node:path";
import { inflateSync } from "node:zlib";
import { dirReadReason, envReadReason, langOfFile, langOfProgram, removedTrees, SECRET_NAME, secretPathIn, startsPrograms, writeOutsideReason, } from "./code-shapes.js";
import { isProtectedFileName, protectedReason, secretFolders } from "./protected-paths.js";
import { isOpen, lex, REF_CLOSE, REF_OPEN, refsOf, showText, UNKNOWN } from "./shell-words.js";
import { covers, stepFolders } from "./zero-touch-paths.js";
import { fromGitBash, inMadeFolder, pathFolders, WINDOWS } from "./zero-touch-plain-forms.js";
import { dataBlanked, deniedByText, printsCredential, RULE, verbRule } from "./zero-touch-rules.js";
import { startedCommands } from "./zero-touch-started.js";
const hit = (rule, why) => ({ rule, why });
const MAX_DEPTH = 6;
const MAX_FILE = 1_000_000;
const copy = (sc) => ({
    dirs: [...sc.dirs],
    dirUnknown: sc.dirUnknown,
    vars: new Map(sc.vars),
    written: new Map(sc.written),
    renamed: new Map(sc.renamed),
    taint: sc.taint,
    dots: sc.dots,
    namesOpen: sc.namesOpen,
});
/** The decoded words a token stands for, with the variables the command itself assigned filled in. */
function words(tok, sc) {
    let text = tok.text;
    let split = false;
    for (const name of sc.namesOpen ? [] : new Set(refsOf(text))) {
        const value = sc.vars.get(name);
        if (value === undefined || name.startsWith("!") || value.includes(UNKNOWN) || value.includes(REF_OPEN))
            continue;
        text = text.replaceAll(`${REF_OPEN}${name}${REF_CLOSE}`, value);
        split = tok.split;
    }
    const open = isOpen(text);
    // Only a word that was nothing but variable references splits into several words.
    if (split &&
        !open &&
        /\s/u.test(text) &&
        new RegExp(`^(?:${REF_OPEN}[^${REF_CLOSE}]*${REF_CLOSE})+$`, "u").test(tok.text)) {
        return text
            .split(/\s+/u)
            .filter(Boolean)
            .map((piece) => ({ text: piece, open: false, glob: false }));
    }
    return [{ text, open, glob: tok.glob }];
}
const flat = (toks, sc) => toks.flatMap((tok) => words(tok, sc));
const expandHome = (text, env) => {
    const home = env["HOME"];
    const inHome = home !== undefined && isAbsolute(home) && (text === "~" || text.startsWith("~/"));
    return fromGitBash(inHome ? home + text.slice(1) : text);
};
// One file has many names on Windows (`c:/x`, `C:\x`), and `/tmp` lies on the project's drive: written one way, so a file
// this command made is found again. `/proc/self/environ` stays as typed: the secret rules know it by that name.
const oneName = (path, ctx) => WINDOWS && !/^\/(?!(?:var\/)?tmp\/)/u.test(path)
    ? resolve(ctx.cwd, path).replace(/^[a-z]:/u, (drive) => drive.toUpperCase())
    : path;
const pathsOf = (text, ctx, sc) => {
    const value = expandHome(text, ctx.env);
    if (isAbsolute(value))
        return [oneName(value, ctx)];
    return sc.dirs.map((dir) => oneName(resolve(ctx.cwd, dir, value), ctx));
};
const inside = (path, ctx) => [ctx.project, ...ctx.roots].some((root) => covers(root, path));
const stat = (path) => {
    try {
        const info = statSync(path);
        return {
            file: info.isFile(),
            dir: info.isDirectory(),
            special: !info.isFile() && !info.isDirectory(),
            size: info.size,
        };
    }
    catch {
        return null;
    }
};
const changedSince = (path, ctx) => {
    try {
        const info = statSync(path);
        return Math.max(info.mtimeMs, info.ctimeMs) >= ctx.sinceMs;
    }
    catch {
        return false;
    }
};
/**
 * A fresh checkout, such as a worktree the run made, gives tracked files a new time. A file whose exact bytes git had
 * already stored as an object before the run started is the project's own text, not a script this run wrote. Only
 * the object store is read and no git runs, so no config, filter, pathspec, status flag or committer date the run
 * could shape takes part. A loose object must hash to its own name; a loose object or pack index counts only when its
 * change time is older than the run and it sits on the project's disk (where a process cannot set a change time back,
 * unlike on a volume the run mounted). Any doubt keeps the file run-written.
 */
const GIT_POINTER_BYTES = 4096;
function objectStore(file) {
    for (let at = dirname(file);; at = dirname(at)) {
        const dotGit = join(at, ".git");
        const info = lstatSync(dotGit, { throwIfNoEntry: false });
        if (info !== undefined) {
            let gitDir = dotGit;
            try {
                if (info.isFile() && info.size <= GIT_POINTER_BYTES) {
                    const pointer = /^gitdir:[ \t]*(.+?)[ \t]*$/mu.exec(readFileSync(dotGit, "utf8"))?.[1];
                    if (pointer === undefined)
                        return null;
                    gitDir = resolve(at, pointer);
                }
                else if (!info.isDirectory())
                    return null;
            }
            catch {
                return null;
            }
            let common = gitDir;
            try {
                common = resolve(gitDir, readFileSync(join(gitDir, "commondir"), "utf8").trim());
            }
            catch {
                // A main checkout has no commondir.
            }
            let format = "sha1";
            try {
                if (/^[ \t]*objectformat[ \t]*=[ \t]*sha256[ \t]*$/imu.test(readFileSync(join(common, "config"), "utf8")))
                    format = "sha256";
            }
            catch {
                // sha1 unless the repository says otherwise.
            }
            return { objects: join(common, "objects"), format };
        }
        if (dirname(at) === at)
            return null;
    }
}
/** A version-2 pack index (magic, version, 256-entry fan-out, sorted names) that lists `want`. */
function indexLists(path, want) {
    let fd;
    try {
        fd = openSync(path, "r");
        const head = Buffer.alloc(8 + 1024);
        if (readSync(fd, head, 0, head.length, 0) !== head.length)
            return false;
        if (head.readUInt32BE(0) !== 0xff744f63 || head.readUInt32BE(4) !== 2)
            return false;
        const first = want[0] ?? 0;
        let low = first === 0 ? 0 : head.readUInt32BE(8 + (first - 1) * 4);
        let high = head.readUInt32BE(8 + first * 4);
        const name = Buffer.alloc(want.length);
        while (low < high) {
            const middle = (low + high) >>> 1;
            if (readSync(fd, name, 0, name.length, head.length + middle * name.length) !== name.length)
                return false;
            const order = Buffer.compare(name, want);
            if (order === 0)
                return true;
            if (order < 0)
                low = middle + 1;
            else
                high = middle;
        }
        return false;
    }
    catch {
        return false;
    }
    finally {
        if (fd !== undefined)
            closeSync(fd);
    }
}
function storedBeforeRun(path, ctx) {
    let device;
    let bytes;
    let real;
    try {
        if (ctx.project === "")
            return false;
        device = statSync(ctx.project).dev;
        real = realpathSync(path);
        if (statSync(real).size > MAX_FILE)
            return false;
        bytes = readFileSync(real);
    }
    catch {
        return false;
    }
    const store = objectStore(real);
    if (store === null)
        return false;
    const id = createHash(store.format).update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
    const old = (info) => info?.isFile() === true && info.dev === device && info.ctimeMs < ctx.sinceMs;
    const loose = join(store.objects, id.slice(0, 2), id.slice(2));
    const looseInfo = lstatSync(loose, { throwIfNoEntry: false });
    if (old(looseInfo) && (looseInfo?.size ?? Number.POSITIVE_INFINITY) <= MAX_FILE * 2) {
        try {
            if (createHash(store.format)
                .update(inflateSync(readFileSync(loose), { maxOutputLength: MAX_FILE + 64 }))
                .digest("hex") === id)
                return true;
        }
        catch {
            // Not a readable object: look in the packs.
        }
    }
    let names;
    try {
        names = readdirSync(join(store.objects, "pack"));
    }
    catch {
        return false;
    }
    const want = Buffer.from(id, "hex");
    return names.some((name) => {
        if (!name.endsWith(".idx"))
            return false;
        const index = join(store.objects, "pack", name);
        return old(lstatSync(index, { throwIfNoEntry: false })) && indexLists(index, want);
    });
}
/** For a script, package or manager file: changed since the run started, and not text git stored before it. */
const scriptChangedSince = (path, ctx) => changedSince(path, ctx) && !storedBeforeRun(path, ctx);
/** Programs that only name or list what a glob matches and never read it. */
const LISTERS = new Set(["ls", "echo", "printf", "stat", "file", "du", "tree", "test", "[", "wc"]);
const SHELL_NAME = /^(?:(?:ba|z|da|k|fi|tc|c)?sh|pwsh|powershell|fish)$/u;
const SCRIPT_PROGRAM = /^(?:python[\d.]*|node|nodejs|deno|bun|tsx|ts-node|perl|ruby|php|lua\w*|Rscript|R|julia|osascript|swift|go)$/u;
const KEYWORDS = new Set(["if", "then", "else", "elif", "fi", "while", "until", "do", "done", "{", "}", "!", "esac"]);
const LOOPS = new Set(["for", "select", "case", "function"]);
/** Settings that name a program a tool starts, or code it loads: refused when set on the command line or in the shell. */
const PRELOAD_NAMES = new Set([
    "LD_PRELOAD",
    "LD_LIBRARY_PATH",
    "DYLD_INSERT_LIBRARIES",
    "DYLD_LIBRARY_PATH",
    "DYLD_FRAMEWORK_PATH",
    "DYLD_FALLBACK_LIBRARY_PATH",
    "BASH_ENV",
    "ENV",
    "RUBYOPT",
    "RUBYLIB",
    "PERL5OPT",
    "PERL5LIB",
    "PYTHONSTARTUP",
    "PYTHONHOME",
    "JAVA_TOOL_OPTIONS",
    "_JAVA_OPTIONS",
    "JDK_JAVA_OPTIONS",
    "PROMPT_COMMAND",
]);
const PICKING_NAMES = new Set([
    "GIT_SSH",
    "GIT_SSH_COMMAND",
    "GIT_EXTERNAL_DIFF",
    "GIT_ASKPASS",
    "SSH_ASKPASS",
    "GIT_PROXY_COMMAND",
    "GIT_EDITOR",
    "GIT_SEQUENCE_EDITOR",
    "EDITOR",
    "VISUAL",
    "GIT_CONFIG_PARAMETERS",
    "GIT_CONFIG_COUNT",
    "GIT_CONFIG_GLOBAL",
    "GIT_CONFIG_SYSTEM",
    "GIT_EXEC_PATH",
    "GIT_TEMPLATE_DIR",
]);
const PAGER_NAMES = new Set(["GIT_PAGER", "PAGER"]);
const SAFE_PAGER = /^(?:cat|less|more|most|bat|delta)(?:\s+-[A-Za-z-]+)*$/u;
const NPM_PICKING = /^npm_config_(?:script_shell|node_options|shell|userconfig|globalconfig|prefix)$/u;
const nameKey = (name) => name.replace(/\+$/u, "");
/** A setting the command line makes that picks a program or loads code, or null. */
function assignHit(rawName, value, ctx) {
    const name = nameKey(rawName);
    if (isOpen(name))
        return hit(RULE.shape, "an assignment whose name is built from an expansion");
    const text = value.text;
    if (PRELOAD_NAMES.has(name) && text !== "")
        return hit(RULE.preload, `${name} loads code before the program`);
    if (name === "NODE_OPTIONS" &&
        /(?:^|\s)(?:-r|--require|--import|--loader|--experimental-loader)(?![A-Za-z-])/u.test(text))
        return hit(RULE.preload, "NODE_OPTIONS names a module to load");
    if (name === "NODE_OPTIONS" && value.open)
        return hit(RULE.preload, "NODE_OPTIONS is built from an expansion");
    if (PICKING_NAMES.has(name) && text !== "")
        return hit(RULE.preload, `${name} names a program to run`);
    if (PAGER_NAMES.has(name) && text !== "" && !SAFE_PAGER.test(text))
        return hit(RULE.preload, `${name} names a program to run`);
    if (NPM_PICKING.test(name.toLowerCase().replaceAll("-", "_")) && text !== "")
        return hit(RULE.preload, "an npm setting names a shell or a program");
    // Redirecting where a tool looks for its settings (and, for `PATH`, which program a bare name runs) picks
    // the program as surely as naming it: a plain relative folder on `PATH`, or another home, is that redirect.
    const homeDirs = new Set([
        "HOME",
        "XDG_CONFIG_HOME",
        "XDG_DATA_HOME",
        "XDG_CACHE_HOME",
        "XDG_STATE_HOME",
        "CODEX_HOME",
    ]);
    if (homeDirs.has(name) && text !== "" && !value.open && text !== ctx.env[name])
        return hit(RULE.preload, `${name} points settings and credentials at another folder`);
    if (name === "PATH" && text !== "" && pathFolders(text).some((part) => /^[A-Za-z0-9_.-]+$/u.test(part)))
        return hit(RULE.preload, "PATH puts a folder named on the command line ahead of the system folders");
    return null;
}
const secretWord = (text, ctx, sc) => {
    if (text === "" || (text.startsWith("-") && !text.includes("=")))
        return false;
    const value = text.includes("=") && !text.startsWith("/") ? (text.split("=").at(-1) ?? text) : text;
    const bare = value.replace(/^@/u, "");
    if (bare === "")
        return false;
    const name = basename(bare);
    if (name === ".credentials.json" || name === ".git-credentials" || name === ".netrc")
        return true;
    if (isOpen(bare))
        return false;
    if (/[/~]/u.test(bare) || isProtectedFileName(name)) {
        return pathsOf(bare, ctx, sc).some((path) => protectedReason(path, "read", ctx.env) !== null || isProtectedFileName(basename(path)));
    }
    return false;
};
const globRegex = (pattern) => {
    let source = "^";
    for (let i = 0; i < pattern.length; i += 1) {
        const c = pattern[i] ?? "";
        if (c === "*")
            source += ".*";
        else if (c === "?")
            source += ".";
        else if (c === "[") {
            const end = pattern.indexOf("]", i + 2);
            if (end < 0)
                return null;
            source += `[${pattern
                .slice(i + 1, end)
                .replace(/^!/u, "^")
                .replace(/\\/gu, "\\\\")}]`;
            i = end;
        }
        else
            source += c.replace(/[.+^${}()|\\]/gu, "\\$&");
    }
    return new RegExp(`${source}$`, "u");
};
const SECRET_SAMPLES = [
    ".env",
    ".env.local",
    ".env.production",
    ".env.development",
    "id_rsa",
    "id_ed25519",
    "id_ecdsa",
    "id_dsa",
    "server.pem",
    "key.pem",
    "server.key",
    "private.key",
    ".netrc",
    ".git-credentials",
    ".npmrc",
    ".pypirc",
];
const MAX_GLOB_PATHS = 2000;
/** A glob in a folder part of a path: it can name a secret folder under the home, or a secret file that is there. */
function globFolderHitsSecret(text, ctx, sc) {
    const home = ctx.env["HOME"];
    const folders = home !== undefined && isAbsolute(home) ? secretFolders(home) : [];
    const matches = (pattern, name) => {
        if (!/[*?[]/u.test(pattern))
            return pattern === name;
        if (name.startsWith(".") && !pattern.startsWith(".") && !sc.dots)
            return false;
        return globRegex(pattern)?.test(name) ?? true;
    };
    const partsOf = (path) => resolve(path)
        .slice(parse(resolve(path)).root.length)
        .split(sep);
    for (const path of pathsOf(text, ctx, sc)) {
        const parts = partsOf(path);
        for (const names of folders.map(partsOf))
            if (parts.length >= names.length && names.every((name, at) => matches(parts[at] ?? "", name)))
                return true;
        let found = [parse(resolve(path)).root];
        for (const part of parts) {
            found = /[*?[]/u.test(part)
                ? found.flatMap((base) => {
                    try {
                        return readdirSync(base)
                            .filter((name) => matches(part, name))
                            .map((name) => join(base, name));
                    }
                    catch {
                        return [];
                    }
                })
                : found.map((base) => join(base, part));
            // Too many to look at each one.
            if (found.length > MAX_GLOB_PATHS)
                return true;
        }
        if (found.some((file) => isProtectedFileName(basename(file)) || protectedReason(file, "read", ctx.env) !== null))
            return true;
    }
    return false;
}
/** A glob in the last part of a path that can match a secret file (a name that exists, or a usual secret name). */
function globHitsSecret(text, ctx, sc) {
    const dirPart = text.includes("/") ? text.slice(0, text.lastIndexOf("/") + 1) : "";
    const pattern = text.slice(dirPart.length);
    if (/[*?[]/u.test(dirPart))
        return globFolderHitsSecret(text, ctx, sc);
    const regex = globRegex(pattern);
    if (regex === null)
        return false;
    for (const base of dirPart === "" ? sc.dirs : pathsOf(dirPart, ctx, sc)) {
        // A pattern of wildcards alone only reads what is there; a literal part (`.e*`, `id_*`, `*.pem`) also meets usual secret names.
        const names = new Set(/[^*?[\]!.]{2,}|^\.[^*?[\]]/u.test(pattern.replace(/\[[^\]]*\]/gu, "")) ? SECRET_SAMPLES : []);
        try {
            for (const name of readdirSync(base))
                names.add(name);
        }
        catch {
            // A folder that is not there lists nothing.
        }
        for (const name of names) {
            if (name.startsWith(".") && !pattern.startsWith(".") && !sc.dots)
                continue;
            if (regex.test(name) &&
                (isProtectedFileName(name) || protectedReason(join(base, name), "read", ctx.env) !== null))
                return true;
        }
    }
    return false;
}
function readText(path) {
    const info = stat(path);
    if (info === null || !info.file || info.size > MAX_FILE)
        return null;
    try {
        return readFileSync(path, "utf8");
    }
    catch {
        return null;
    }
}
/** Judge a command text read as shell. Never throws. */
export function shapeHit(command, ctx) {
    try {
        return judgeText(command, ctx, {
            dirs: [ctx.cwd],
            dirUnknown: false,
            vars: new Map(),
            written: new Map(ctx.startedWrites),
            renamed: new Map(),
            taint: ctx.startedTaint ?? false,
            dots: false,
            namesOpen: ctx.namesOpen ?? false,
        }, 0);
    }
    catch {
        return hit(RULE.shape, "the command could not be read");
    }
}
/** A body that runs as a shell command: judged by the word rules first, then as a command of its own. */
function body(text, ctx, sc, depth) {
    const legacy = deniedByText(text);
    if (legacy !== null)
        return hit(legacy, "a shell body runs a forbidden command");
    return judgeText(text, ctx, copy(sc), depth + 1);
}
function judgeText(text, ctx, sc, depth) {
    if (depth > MAX_DEPTH)
        return hit(RULE.shape, "commands nested too deeply to follow");
    // `${NAME:=value}` sets a program-picking variable without a NAME=value word.
    for (const found of text.matchAll(/\$\{([A-Za-z_]\w*):?=([^}]*)\}/gu)) {
        const hitName = assignHit(found[1] ?? "", { text: found[2] ?? "", open: false, glob: false }, ctx);
        if (hitName !== null)
            return hitName;
    }
    // A zsh glob qualifier that runs code: `*(e:'cmd':)`, `*(+function)`.
    if (/[*?\]]\([^)]*(?:\be:|\+\w)/u.test(text))
        return hit(RULE.shape, "a zsh glob qualifier runs code");
    // `*env(D)` matches dot files as well.
    if (/[*?\]][\w.-]*\([\w.@/*%^,#-]*D[\w.@/*%^,#-]*\)/u.test(dataBlanked(text)))
        return hit(RULE.secret, "a zsh glob qualifier matches hidden files");
    const lexed = lex(text);
    if (lexed.bad !== null)
        return hit(RULE.shape, lexed.bad);
    const start = copy(sc);
    for (const sub of lexed.subs) {
        const found = body(sub, ctx, sc, depth);
        if (found !== null)
            return found;
    }
    for (const [at, step] of lexed.steps.entries()) {
        const found = judgeStep(step, at, lexed.steps, ctx, sc, depth);
        if (found !== null)
            return found;
    }
    return elsewhereHit(text, ctx, start, depth);
}
/**
 * The steps above were read as if every `cd` holds for the rest of the command. One in a subshell, a pipe or a chain that
 * failed does not (`(cd src); own/ship`), so each step is read again in every folder it may really run in. What such a
 * reading cannot follow was judged above, with the names the steps before it set.
 */
function elsewhereHit(text, ctx, sc, depth) {
    if (sc.dirUnknown)
        return null;
    for (const dir of sc.dirs) {
        for (const step of stepFolders(text, resolve(ctx.cwd, dir), ctx.env["HOME"] ?? "") ?? []) {
            for (const folder of step.moves ? [] : step.folders) {
                const found = judgeText(step.text, ctx, { ...copy(sc), dirs: [folder] }, depth + 1);
                if (found !== null && found.rule !== RULE.shape && found.rule !== RULE.expansion)
                    return found;
            }
        }
    }
    return null;
}
/** What a step prints, when it is plain text the guard can read; null when it is not. */
function literalOutput(step, ctx, sc) {
    const ws = flat(step.words, sc);
    if (ws.some((word) => word.open))
        return null;
    const program = basename(ws[0]?.text ?? "");
    const args = ws.slice(1).map((word) => word.text);
    if (program === "echo") {
        const plain = args.filter((arg) => !/^-[neE]+$/u.test(arg));
        const text = plain.join(" ");
        return /\\/u.test(text) ? null : `${text}\n`;
    }
    if (program === "printf") {
        const [format = "", ...rest] = args;
        if (rest.length > 0 || /%(?!%)/u.test(format))
            return null;
        if (/\\(?![nt\\])/u.test(format))
            return null;
        return format.replaceAll("%%", "%").replaceAll("\\n", "\n").replaceAll("\\t", "\t").replaceAll("\\\\", "\\");
    }
    if (program === "cat") {
        if (step.heredoc !== null && args.length === 0)
            return step.heredoc.body;
        if (args.length === 0)
            return null;
        let out = "";
        for (const arg of args) {
            const found = pathsOf(arg, ctx, sc)
                .map((path) => readText(path))
                .find((value) => value !== null);
            if (found === undefined || found === null)
                return null;
            out += found;
        }
        return out;
    }
    return null;
}
/** The words a brace expansion (`.{e,x}nv`, `pu{sh,}`) stands for, capped; a plain word stays one word. */
const braceExpand = (text) => {
    const start = text.indexOf("{");
    if (start < 0)
        return [text];
    let depth = 0;
    let end = -1;
    for (let i = start; i < text.length; i += 1) {
        const c = text[i] ?? "";
        if (c === "{")
            depth += 1;
        else if (c === "}") {
            depth -= 1;
            if (depth === 0) {
                end = i;
                break;
            }
        }
    }
    if (end < 0)
        return [text];
    const inner = text.slice(start + 1, end);
    const parts = [];
    let level = 0;
    let piece = "";
    for (const c of inner) {
        if (c === "{")
            level += 1;
        if (c === "}")
            level -= 1;
        if (c === "," && level === 0) {
            parts.push(piece);
            piece = "";
        }
        else
            piece += c;
    }
    parts.push(piece);
    if (parts.length < 2)
        return [text];
    const out = [];
    for (const part of parts) {
        for (const variant of braceExpand(`${text.slice(0, start)}${part}${text.slice(end + 1)}`)) {
            out.push(variant);
            if (out.length >= 16)
                return out;
        }
    }
    return out;
};
function judgeStep(step, at, steps, ctx, sc, depth) {
    const all = flat(step.words, sc);
    const outs = flat(step.outFiles, sc);
    const ins = flat(step.inFiles, sc);
    // A verb word built from a brace expansion (`git pu{sh,}`, `git {push,origin}`) is judged by every word it
    // can stand for.
    const argv = all.map((word) => word.text);
    for (const [index, word] of all.entries()) {
        const variants = braceExpand(word.text);
        if (variants.length < 2)
            continue;
        for (const variant of variants) {
            const expanded = [...argv];
            expanded[index] = variant;
            const rule = verbRule(expanded.map((text, at) => (at === 0 ? basename(text) : text)));
            if (rule !== null)
                return hit(rule, "a verb built from a brace expansion is a forbidden action");
        }
    }
    // Secrets named by any word, redirect or substitution of the step.
    for (const word of [...all, ...outs, ...ins]) {
        if (word.text.includes(`${REF_OPEN}!`))
            return hit(RULE.secret, "an indirect variable read can reach a secret");
        for (const name of refsOf(word.text))
            if (SECRET_NAME.test(name))
                return hit(RULE.secret, `$${name} may hold a credential`);
        for (const variant of braceExpand(word.text)) {
            if (word.glob && !LISTERS.has(basename(all[0]?.text ?? "")) && globHitsSecret(variant, ctx, sc))
                return hit(RULE.secret, "a glob can match a secret file");
            if (!word.open && secretWord(variant, ctx, sc))
                return hit(RULE.secret, `${variant} names a secret file`);
        }
    }
    for (const proc of step.procSubs) {
        if (/\b(?:curl|wget)\b/u.test(proc))
            return hit(RULE.download, "a download is run as a script");
    }
    // Redirects: the file written, and its text when known.
    const outcome = judgeWrites(step, all, outs, ctx, sc);
    const running = judgeRun(step, at, steps, all, ctx, sc, depth);
    if (running !== null)
        return running;
    return outcome;
}
const DOT = { text: ".", open: false, glob: false };
/** Remember what the step writes so a later step that runs it is judged by the text written. */
function judgeWrites(step, all, outs, ctx, sc) {
    const program = basename(all[0]?.text ?? "");
    const text = literalOutput(step, ctx, sc);
    for (const out of outs) {
        if (out.open) {
            sc.taint = true;
            continue;
        }
        for (const path of pathsOf(out.text, ctx, sc))
            sc.written.set(path, text);
    }
    if (program === "tee") {
        for (const arg of all.slice(1).filter((word) => !word.text.startsWith("-"))) {
            for (const path of pathsOf(arg.text, ctx, sc))
                sc.written.set(path, null);
        }
    }
    if (program === "cp" || program === "mv" || program === "ln") {
        const operands = all.slice(1).filter((word) => !word.text.startsWith("-"));
        const into = all.findIndex((word) => /^(?:-[a-zA-Z]*t|--target-directory)$/u.test(word.text));
        const target = into > 0 ? all[into + 1] : program === "ln" && operands.length === 1 ? DOT : operands.at(-1);
        const sources = operands.filter((word) => word !== target);
        for (const source of target === undefined || target.open ? [] : sources) {
            for (const path of pathsOf(target?.text ?? ".", ctx, sc)) {
                const named = stat(path)?.dir === true ? join(path, basename(source.text)) : path;
                // What a symbolic link names is read from the folder the link lies in.
                const symbolic = program === "ln" && all.some((word) => /^(?:-[a-zA-Z]*s[a-zA-Z]*|--symbolic)$/u.test(word.text));
                const from = symbolic
                    ? resolve(dirname(named), expandHome(source.text, ctx.env))
                    : pathsOf(source.text, ctx, sc)[0];
                if (source.open || from === undefined)
                    sc.written.set(named, null);
                else if (stat(from)?.dir === true || program === "ln")
                    sc.renamed.set(named, from);
                else
                    sc.written.set(named, sc.written.get(from) ?? readText(from));
            }
        }
    }
    if (program === "sed" || program === "perl" || program === "ruby") {
        if (all.some((word) => /^-[A-Za-z]*i/u.test(word.text) || word.text.startsWith("--in-place")))
            sc.taint = true;
    }
    if (program === "curl" || program === "wget") {
        for (const [index, word] of all.entries()) {
            if (/^(?:-o|-O|--output|--output-document)$/u.test(word.text) && all[index + 1] !== undefined) {
                for (const path of pathsOf(all[index + 1]?.text ?? "", ctx, sc))
                    sc.written.set(path, null);
            }
        }
    }
    if (/^(?:tar|bsdtar|gtar)$/u.test(program)) {
        // An archive extraction can create or change any file a later step runs.
        if (all.slice(1).some((word) => /^--extract$/u.test(word.text) || /^-?[A-Za-z]*x[A-Za-z]*$/u.test(word.text)))
            sc.taint = true;
    }
    else if (/^(?:unzip|7z|7zz|jar)$/u.test(program))
        sc.taint = true;
    if (/^(?:python[\d.]*|node|nodejs|perl|ruby|php)$/u.test(program) &&
        (all.some((word) => /^-[A-Za-z]*[ecrp]$/u.test(word.text)) || step.heredoc !== null || step.herestring !== null))
        // Code fed to an interpreter can write any file a later step runs.
        sc.taint = true;
    return null;
}
const WRAPPER_FLAGS = {
    nice: { bool: [], value: ["-n", "--adjustment"], numeric: true },
    time: {
        bool: ["-p", "-a", "-v", "--portability", "--append", "--verbose"],
        value: ["-f", "--format", "-o", "--output"],
    },
    timeout: {
        bool: ["-v", "--verbose", "--preserve-status", "--foreground"],
        value: ["-k", "--kill-after", "-s", "--signal"],
        duration: true,
    },
    command: { bool: ["-p"], value: [] },
    exec: { bool: ["-c", "-l"], value: ["-a"] },
    nohup: { bool: [], value: [] },
    setsid: { bool: ["-f", "-w", "--fork", "--wait", "-c", "--ctty"], value: [] },
    stdbuf: { bool: [], value: ["-i", "-o", "-e", "--input", "--output", "--error"] },
    ionice: { bool: ["-t"], value: ["-c", "-n", "-p", "--class", "--classdata", "--pid"] },
    caffeinate: { bool: ["-d", "-i", "-m", "-s", "-u"], value: ["-t", "-w"] },
    builtin: { bool: [], value: [] },
    unbuffer: { bool: ["-p"], value: [] },
    xcrun: {
        bool: ["-v", "--verbose", "-l", "--log", "-n", "--no-cache", "-r", "--run", "-k", "--kill-cache", "-f", "--find"],
        value: ["--sdk", "-sdk", "--toolchain", "-toolchain"],
    },
    arch: {
        bool: ["-arm64", "-arm64e", "-x86_64", "-x86_64h", "-i386", "-32", "-64", "-c", "-h"],
        value: ["-e", "-d", "-arch"],
    },
    "sandbox-exec": { bool: [], value: ["-f", "-n", "-p", "-D"] },
    flock: {
        bool: ["-s", "-x", "-n", "--shared", "--exclusive", "--nonblock"],
        value: ["-w", "--timeout", "--wait"],
        file: true,
    },
    busybox: { bool: [], value: [] },
    chroot: { bool: ["-q", "--skip-chdir"], value: ["--userspec", "--groups", "-u", "--user"], operand: 1 },
    xargs: {
        bool: ["-0", "-t", "-r", "-x", "-p"],
        value: [
            "-a",
            "--arg-file",
            "-E",
            "-e",
            "-I",
            "-i",
            "-L",
            "-l",
            "-n",
            "--max-args",
            "-s",
            "-P",
            "--max-procs",
            "-d",
            "--delimiter",
        ],
    },
};
const ENV_ASSIGN = /^[^=\s-][^=\s]*=/u;
const ASSIGN_WORD = /^[A-Za-z_][A-Za-z0-9_]*\+?=/u;
/** Peel assignments and wrapper programs off a step: what remains is the program that really runs. */
function unwrap(ws) {
    let at = 0;
    let xargs = false;
    let sawEnv = false;
    const assigns = [];
    const done = (extra = {}) => ({
        rest: ws.slice(at),
        assigns,
        shellBody: null,
        hit: null,
        xargs,
        noRun: false,
        sawEnv,
        ...extra,
    });
    const unknown = (what) => done({ hit: hit(RULE.shape, what) });
    for (let guard = 0; guard < 64 && at < ws.length; guard += 1) {
        const word = ws[at];
        if (KEYWORDS.has(word.text)) {
            at += 1;
            continue;
        }
        // A zsh precommand modifier (`noglob git …`) changes how the next word is read, not which program runs.
        if (word.text === "noglob" || word.text === "nocorrect") {
            at += 1;
            continue;
        }
        // `corepack <manager> …` and `yarn <manager> …` run that manager as the program.
        if (basename(word.text) === "corepack" ||
            (basename(word.text) === "yarn" && /^(?:npm|pnpm|bun|yarn)$/u.test(ws[at + 1]?.text ?? ""))) {
            at += 1;
            continue;
        }
        if (ASSIGN_WORD.test(word.text) && !word.open) {
            const eq = word.text.indexOf("=");
            assigns.push({ name: word.text.slice(0, eq), value: { ...word, text: word.text.slice(eq + 1) } });
            at += 1;
            continue;
        }
        const base = basename(word.text);
        if (base === "env") {
            sawEnv = true;
            at += 1;
            while (at < ws.length) {
                const w = ws[at];
                if (w.text === "--") {
                    at += 1;
                    break;
                }
                if (ENV_ASSIGN.test(w.text) && !w.text.startsWith("-")) {
                    const eq = w.text.indexOf("=");
                    assigns.push({ name: w.text.slice(0, eq), value: { ...w, text: w.text.slice(eq + 1) } });
                    at += 1;
                    continue;
                }
                if (!w.text.startsWith("-") || w.text === "-")
                    break;
                if (w.text.startsWith("--")) {
                    const name = w.text.split("=")[0] ?? "";
                    if (name === "--split-string") {
                        const value = w.text.includes("=") ? w.text.slice(w.text.indexOf("=") + 1) : (ws[at + 1]?.text ?? "");
                        const next = w.text.includes("=") ? at + 1 : at + 2;
                        const tail = ws
                            .slice(next)
                            .map((x) => x.text)
                            .join(" ");
                        return done({ shellBody: `${value.replaceAll("\\_", " ")} ${tail}`.trim(), rest: [] });
                    }
                    at += ["--unset", "--chdir", "--argv0"].includes(name) && !w.text.includes("=") ? 2 : 1;
                    continue;
                }
                // A short cluster: `S` takes the rest of the cluster or the next word; `u`, `C`, `P` take a value.
                let consumed = 1;
                let split = null;
                for (let k = 1; k < w.text.length; k += 1) {
                    const c = w.text[k] ?? "";
                    if (c === "S") {
                        split = w.text.slice(k + 1);
                        if (split === "") {
                            split = ws[at + 1]?.text ?? "";
                            consumed = 2;
                        }
                        break;
                    }
                    if ("uCP".includes(c)) {
                        if (k === w.text.length - 1)
                            consumed = 2;
                        break;
                    }
                    if (!"i0v".includes(c))
                        return unknown(`an \`env\` flag the guard does not know (${w.text})`);
                }
                if (split !== null) {
                    const tail = ws
                        .slice(at + consumed)
                        .map((x) => x.text)
                        .join(" ");
                    return done({ shellBody: `${split.replaceAll("\\_", " ")} ${tail}`.trim(), rest: [] });
                }
                at += consumed;
            }
            continue;
        }
        // A program may be called `constructor` or `toString`, names every object already has.
        const spec = Object.hasOwn(WRAPPER_FLAGS, base) ? WRAPPER_FLAGS[base] : undefined;
        if (spec !== undefined && !word.text.includes("=")) {
            if (base === "xargs")
                xargs = true;
            if (base === "command" && ws.slice(at + 1).some((w) => w.text === "-v" || w.text === "-V"))
                return done({ noRun: true });
            let index = at + 1;
            let ended = false;
            while (index < ws.length) {
                const w = ws[index];
                if (w.text === "--") {
                    index += 1;
                    ended = true;
                    break;
                }
                if (spec.numeric && /^-\d+$/u.test(w.text)) {
                    index += 1;
                    continue;
                }
                if (!w.text.startsWith("-") || w.text === "-")
                    break;
                const name = w.text.split("=")[0] ?? "";
                const attached = !w.text.startsWith("--") &&
                    !w.text.includes("=") &&
                    spec.value.some((flag) => flag.length === 2 && w.text.startsWith(flag) && w.text.length > 2);
                if (spec.value.includes(name) && !w.text.includes("="))
                    index += 2;
                else if (spec.value.includes(name) || attached || spec.bool.includes(w.text) || spec.bool.includes(name))
                    index += 1;
                else if (base === "flock" && (name === "-c" || name === "--command"))
                    break;
                else
                    return unknown(`a \`${base}\` flag the guard does not know (${w.text})`);
            }
            void ended;
            if (spec.operand !== undefined)
                index += spec.operand;
            if (spec.duration || spec.file)
                index += 1;
            if (base === "flock") {
                const flag = ws[index]?.text ?? "";
                if (flag === "-c" || flag === "--command" || flag.startsWith("--command=")) {
                    const value = flag.includes("=") ? flag.slice(flag.indexOf("=") + 1) : (ws[index + 1]?.text ?? "");
                    return done({ shellBody: value, rest: [] });
                }
            }
            at = index;
            continue;
        }
        // Package launchers run the program after them.
        if (/^(?:npx|bunx|pnpx)$/u.test(base) ||
            (/^(?:npm|pnpm|yarn|bun)$/u.test(base) &&
                /^(?:exec|x|dlx)$/u.test(ws[at + 1]?.text ?? "") &&
                !(base === "yarn" && ws[at + 1]?.text === "x") &&
                !(base === "pnpm" && ws[at + 1]?.text === "x"))) {
            let index = at + (/^(?:npx|bunx|pnpx)$/u.test(base) ? 1 : 2);
            while (index < ws.length && ws[index].text.startsWith("-")) {
                const w = ws[index].text;
                if (w === "--") {
                    index += 1;
                    break;
                }
                if (PRELOAD_JS.test(w))
                    return done({ hit: hit(RULE.preload, `${w} loads code before the program`) });
                if (w === "-c" || w === "--call" || w.startsWith("--call=")) {
                    const value = w.includes("=") ? w.slice(w.indexOf("=") + 1) : (ws[index + 1]?.text ?? "");
                    return done({ shellBody: value, rest: [] });
                }
                index += ["-p", "--package", "-w", "--workspace", "--prefix", "--cwd", "--dir"].includes(w) ? 2 : 1;
            }
            if (index >= ws.length)
                return done({ rest: [], noRun: true });
            at = index;
            continue;
        }
        break;
    }
    return done();
}
const SHELL_VALUE_FLAGS = new Set(["-O", "+O", "-o", "+o", "--rcfile", "--init-file"]);
const SEND_FLAG = /^(?:-d|--data(?:-binary|-raw|-urlencode|-ascii)?|-F|--form(?:-string)?|--json|--post-file|--post-data|--body-file|-T|--upload-file)(?:=|$)/u;
const REMOTE_OPERAND = /^(?:[\w.-]+@)?[A-Za-z][\w.-]*:(?!\/\/)/u;
function judgeRun(step, at, steps, ws, ctx, sc, depth) {
    if (ws.length === 0)
        return null;
    if (LOOPS.has(ws[0]?.text ?? ""))
        return null;
    const first = unwrap(ws);
    if (first.hit !== null)
        return first.hit;
    for (const item of first.assigns) {
        const found = assignHit(item.name, item.value, ctx);
        if (found !== null)
            return found;
    }
    if (first.shellBody !== null)
        return body(first.shellBody, ctx, sc, depth);
    if (first.noRun)
        return null;
    const rest = first.rest;
    if (rest.length === 0) {
        if (first.sawEnv)
            return hit(RULE.secret, "env with no program prints the environment");
        // Assignments alone: remember the literal ones for later steps.
        for (const item of first.assigns)
            if (!item.value.open && !item.name.endsWith("+"))
                sc.vars.set(item.name, item.value.text);
        return null;
    }
    const head = rest[0];
    if (head.open)
        return hit(RULE.expansion, "the program is built from an expansion");
    // A program named by a glob (`/usr/bin/g?t`) or a brace expansion (`{git,push}`) is whichever word it
    // matches, so it is never judged by its spelling. A leading `=` is the shell's own path expansion. The
    // `[` test builtin is spelled with a bracket the reader marks as a glob; it names only itself.
    const programText = head.text.startsWith("=") && head.text.length > 1 ? head.text.slice(1) : head.text;
    if (head.glob && basename(programText) !== "[" && basename(programText) !== "test")
        return hit(RULE.shape, "the program is named by a glob");
    if (braceExpand(head.text).length > 1)
        return hit(RULE.shape, "the program is built from a brace expansion");
    return judgeProgram(programText, rest.slice(1), first, step, at, steps, ctx, sc, depth);
}
/** The text a step reads on standard input, when the guard can know it. */
function stdinOf(step, at, steps, ctx, sc) {
    if (step.heredoc !== null)
        return { known: step.heredoc.body, fed: true };
    if (step.herestring !== null) {
        const value = words(step.herestring, sc)[0];
        return { known: value === undefined || value.open ? null : value.text, fed: true };
    }
    if (step.inFiles.length > 0) {
        const file = flat(step.inFiles, sc)[0];
        if (file === undefined || file.open)
            return { known: null, fed: true };
        return {
            known: pathsOf(file.text, ctx, sc)
                .map((path) => readText(path))
                .find((value) => value !== null) ?? null,
            fed: true,
        };
    }
    if (step.before === "|" || step.before === "|&") {
        const producer = steps[at - 1];
        return { known: producer === undefined ? null : literalOutput(producer, ctx, sc), fed: true };
    }
    return { known: null, fed: false };
}
const DASH = (word) => word.text.startsWith("-") && word.text !== "-";
function judgeProgram(programText, args, pre, step, at, steps, ctx, sc, depth) {
    const program = basename(programText);
    const argText = args.map((word) => word.text);
    // A verb or a program word built from an expansion is never judged by its name.
    const reasonByVerb = verbRule([program, ...argText]);
    if (reasonByVerb !== null)
        return hit(reasonByVerb, `\`${program}\` is a forbidden action`);
    if (program === "sudo" || program === "doas")
        return hit(RULE.sudo, "sudo");
    if (printsCredential([program, ...argText].map((text) => (/[\s'"]/u.test(text) ? `'${text}'` : text)).join(" ")))
        return hit(RULE.secret, "the command prints a credential");
    const credential = credentialTool(program, argText);
    if (credential !== null)
        return hit(RULE.secret, credential);
    const picking = argPickingHit(program, args, ctx, sc, depth);
    if (picking !== null)
        return picking;
    if (pre.xargs) {
        // `xargs` appends words read at run time: where the verb, the target or a `{}` placeholder comes from
        // there, the command that runs is the one those words spell (`xargs git < args`, `xargs rm -rf < list`).
        const placeholder = argText.some((text) => text.includes("{}"));
        const firstOperand = argText.find((text) => !text.startsWith("-"));
        const missingVerb = (program === "git" || /^(?:npm|pnpm|yarn|bun|gh|docker)$/u.test(program)) && firstOperand === undefined;
        const missingTarget = program === "rm" && firstOperand === undefined;
        const safeHarmless = /^(?:echo|printf|ls|cat|test|true|false|basename|dirname|wc|head|tail|file|stat)$/u.test(program);
        if (missingVerb || missingTarget)
            return hit(RULE.shape, `xargs supplies the ${missingVerb ? "subcommand" : "target"} at run time`);
        if (placeholder && !safeHarmless)
            return hit(RULE.shape, "xargs fills the command template with words read at run time");
    }
    if (program === "envsubst") {
        // `envsubst` expands every variable in what it is fed; fed input is judged by its names, sight unseen
        // is refused. The argument form naming one plain variable is the harmless case.
        if (step.inFiles.length > 0 ||
            step.heredoc !== null ||
            step.herestring !== null ||
            step.before === "|" ||
            step.before === "|&")
            return hit(RULE.secret, "envsubst expands the environment into text the guard cannot read");
        for (const word of args) {
            const names = [
                ...refsOf(word.text),
                ...[...word.text.matchAll(/\$[{]?#?([A-Za-z_]\w*)/gu)].map((found) => found[1] ?? ""),
            ];
            for (const name of names)
                if (SECRET_NAME.test(name))
                    return hit(RULE.secret, `$${name} may hold a credential`);
        }
    }
    const open = args.find((word) => word.open && !word.text.startsWith("-") && SUBJECT_VERB.has(program));
    if (open !== undefined &&
        (program === "git" || /^(?:npm|pnpm|yarn|bun|gh)$/u.test(program)) &&
        args.findIndex((word) => !word.text.startsWith("-")) === args.indexOf(open))
        return hit(RULE.expansion, "a subcommand is built from an expansion");
    if (program === "rm" || (program === "find" && argText.includes("-delete"))) {
        const found = deleteHit(program, args, ctx, sc);
        if (found !== null)
            return found;
    }
    if (ctx.uncovered !== undefined) {
        const takes = ctx.uncovered;
        if (deleteTargets(program, args).some((text) => pathsOf(text, ctx, sc).some(takes)))
            return hit(RULE.uncovered, "a recursive delete no restore brings back");
    }
    if (program === "ps" && psShowsEnvironment(argText))
        return hit(RULE.secret, "ps with the environment lists every variable");
    if (program === "jq" || program === "yq") {
        // `env` and `$ENV` read it whole; `env.NAME` reads one name, judged by that name.
        for (const word of args) {
            if (word.text.startsWith("-"))
                continue;
            if (refsOf(word.text).includes("ENV"))
                return hit(RULE.secret, "jq reads the whole environment");
            const dotted = /\benv\.([A-Za-z_]\w*)/u.exec(word.text)?.[1];
            if (dotted !== undefined) {
                if (SECRET_NAME.test(dotted))
                    return hit(RULE.secret, "jq reads a secret from the environment");
                continue;
            }
            const keyed = /\benv\[\s*["']([^"']+)["']\]/u.exec(word.text)?.[1];
            if (keyed !== undefined && SECRET_NAME.test(keyed))
                return hit(RULE.secret, "jq reads a secret from the environment");
            if (/(?:^|[^.\w"'$])env(?![\w])|\$ENV\b|\$ENV\./u.test(word.text))
                return hit(RULE.secret, "jq reads the whole environment");
        }
    }
    if (program === "git") {
        const found = gitHit(args, pre, ctx, sc, depth);
        if (found !== null)
            return found;
    }
    if (/^(?:curl|wget|http|https|xh|nc|ncat|netcat|scp|rsync|sftp|ssh)$/u.test(program)) {
        const found = sendHit(program, args, step, at, steps, ctx, sc);
        if (found !== null)
            return found;
    }
    if (program === "open") {
        if (args.some((word) => /^(?:Terminal|iTerm2?)(?:\.app)?$/iu.test(word.text) ||
            /\.(?:command|tool|sh|app|pkg|dmg|scpt|workflow|jar)$/iu.test(word.text)))
            return hit(RULE.forbidden, "open starts a program");
    }
    if (program === "alias") {
        for (const word of args.filter((item) => item.text.includes("="))) {
            const found = body(word.text.slice(word.text.indexOf("=") + 1), ctx, sc, depth);
            if (found !== null)
                return found;
        }
        return null;
    }
    if (program === "trap") {
        const text = args[0]?.text ?? "";
        if (text !== "" && !text.startsWith("-"))
            return body(text, ctx, sc, depth);
        return null;
    }
    if (program === "sed" || program === "gsed") {
        const found = sedHit(args, ctx, sc, depth);
        if (found !== null)
            return found;
    }
    if (program === "eval") {
        const joined = args.map((word) => word.text).join(" ");
        if (args.some((word) => word.open && (word.text.includes(UNKNOWN) || word.text.startsWith(REF_OPEN))))
            return hit(RULE.expansion, "eval of an expansion");
        return body(showText(joined), ctx, sc, depth);
    }
    if (program === "export" ||
        program === "declare" ||
        program === "typeset" ||
        program === "readonly" ||
        program === "local") {
        for (const word of args.filter((item) => !item.text.startsWith("-"))) {
            if (word.open && word.text.includes("=") === false && refsOf(word.text).length > 0)
                return hit(RULE.shape, "an exported name is built from an expansion");
            if (isOpen(word.text.split("=")[0] ?? ""))
                return hit(RULE.shape, "an exported name is built from an expansion");
            if (!word.text.includes("="))
                continue;
            const eq = word.text.indexOf("=");
            const value = { text: word.text.slice(eq + 1), open: isOpen(word.text.slice(eq + 1)), glob: false };
            const found = assignHit(word.text.slice(0, eq), value, ctx);
            if (found !== null)
                return found;
            if (!value.open)
                sc.vars.set(nameKey(word.text.slice(0, eq)), value.text);
        }
        return null;
    }
    if (program === "printf" && args[0]?.text === "-v") {
        const found = assignHit(args[1]?.text ?? "", { text: "x", open: false, glob: false }, ctx);
        if (found !== null)
            return found;
    }
    if (program === "read") {
        for (const word of args.filter((item) => !item.text.startsWith("-"))) {
            const found = assignHit(word.text, { text: "x", open: false, glob: false }, ctx);
            if (found !== null)
                return found;
        }
    }
    if ((program === "set" && argText.some((text) => /^-[A-Za-z]*4/u.test(text) || /^glob_?dots$/iu.test(text))) ||
        (/^(?:setopt|shopt)$/u.test(program) && argText.some((text) => /^(?:glob_?dots|dot_?glob)$/iu.test(text))))
        sc.dots = true;
    if (/^(?:setopt|unsetopt)$/u.test(program) && argText.some((text) => /^glob_?subst$/iu.test(text)))
        return hit(RULE.shape, "GLOB_SUBST lets a variable run code through a glob qualifier");
    if (args.some((word) => /[*?\])]\((?:[.@/*%^-]|[a-zA-Z]*)?e:|\(\+\w/u.test(word.text) || /\([^)]*e:.*:\)/u.test(word.text)))
        return hit(RULE.shape, "a zsh glob qualifier runs code");
    if (program === "cd" || program === "pushd")
        return moveDir(args, ctx, sc);
    if (program === "su") {
        const index = args.findIndex((word) => word.text === "-c" || word.text === "--command");
        if (index >= 0)
            return body(args[index + 1]?.text ?? "", ctx, sc, depth);
    }
    if (program === "find")
        return findHit(args, ctx, sc, depth);
    if (/^(?:lldb|gdb|tmux|screen|script|watch|parallel)$/u.test(program)) {
        for (let k = 0; k < args.length; k += 1) {
            const tail = args.slice(k).map((word) => word.text);
            const rule = verbRule(tail);
            if (rule !== null)
                return hit(rule, `\`${program}\` runs a forbidden action`);
            if (printsCredential(tail.join(" ")))
                return hit(RULE.secret, "the command prints a credential");
        }
    }
    if (program === "npm" && args[0]?.text === "explore") {
        const dash = argText.indexOf("--");
        if (dash >= 0)
            return judgeRun({ ...step, words: [] }, at, steps, args.slice(dash + 1), ctx, sc, depth);
    }
    if (/^(?:npm|pnpm|yarn|bun)$/u.test(program) || program === "npx") {
        const found = managerHit(program, args, pre, ctx, sc, depth);
        if (found !== null)
            return found;
        // A build or install can create files a later step of this command runs.
        sc.taint = true;
    }
    if (SHELL_NAME.test(program))
        return shellRun(args, step, at, steps, pre, ctx, sc, depth);
    if (program === "source" || program === ".")
        return scriptOperand(args.slice(0, 1), "sh", pre, ctx, sc, depth, true);
    if (program === "make" || program === "gmake")
        return makeHit(args, pre, ctx, sc, depth);
    if (SCRIPT_PROGRAM.test(program) || /^[gmn]?awk$/u.test(program))
        return interpreterRun(program, args, step, at, steps, pre, ctx, sc, depth);
    if (/[/]/u.test(programText) || programText.startsWith(".")) {
        for (const path of pathsOf(programText, ctx, sc)) {
            const found = scriptFile(path, langOfFile(path) ?? "sh", ctx, sc, depth);
            if (found !== null)
                return found;
        }
    }
    if (/^(?:tsx|ts-node)$/u.test(program))
        return interpreterRun(program, args, step, at, steps, pre, ctx, sc, depth);
    // Output redirects to a file this call then runs are tracked by judgeWrites; a plain program has nothing else to judge.
    return null;
}
const SUBJECT_VERB = new Set(["git", "npm", "pnpm", "yarn", "bun", "gh"]);
/** A `sed` script writes a file (`w`), executes its output (`e`, the `s///e` flag) or both. */
function sedHit(args, ctx, sc, depth) {
    const scripts = [];
    let positionalScript = false;
    for (let k = 0; k < args.length; k += 1) {
        const text = args[k]?.text ?? "";
        if (text === "-e" || text === "--expression") {
            scripts.push(args[k + 1]?.text ?? "");
            k += 1;
        }
        else if (text === "-f" || text === "--file")
            k += 1;
        else if (!text.startsWith("-") && !positionalScript) {
            scripts.push(text);
            positionalScript = true;
        }
    }
    for (const script of scripts) {
        for (const found of script.matchAll(/(?:^|[;{}])\s*(?:[\d,$]+)?e\s+([^\n;{}]+)/gu)) {
            const command = (found[1] ?? "").trim();
            if (command !== "") {
                const judged = body(command, ctx, sc, depth);
                if (judged !== null)
                    return judged;
            }
        }
        if (/(?:^|[/\n;])s(?:(.)[^\n]*?\1[^\n]*?\1[gpe]*e[gpe]*)(?:\s|;|$)/u.test(script))
            return hit(RULE.shape, "sed executes the output its substitution produces");
        const targets = [];
        for (const found of script.matchAll(/(?:^|[;{}])\s*(?:[\d,$]+)?w\s+([^\s;{}]+)/gu))
            targets.push(found[1] ?? "");
        for (const found of script.matchAll(/s(.)[^\n]*?\1[^\n]*?\1[gp]*w\s+([^\s;{}]+)/gu))
            targets.push(found[2] ?? "");
        for (const target of targets) {
            for (const variant of braceExpand(target)) {
                for (const path of pathsOf(variant, ctx, sc)) {
                    if (protectedReason(path, "write", ctx.env) !== null)
                        return hit(RULE.protected, `sed writes ${variant}, a protected path`);
                    if (!inside(path, ctx))
                        return hit(RULE.outside, `sed writes ${variant} outside the project`);
                }
            }
        }
    }
    return null;
}
/** An argument that names the program to run next (`tar -I`, `ssh -o ProxyCommand=`, `fd -x`, `rg --pre`, `man -P`). */
function argPickingHit(program, args, ctx, sc, depth) {
    const texts = args.map((word) => word.text);
    const bodyOf = (value) => body(value, ctx, sc, depth);
    if (program === "tar" || program === "zip") {
        for (const [index, text] of texts.entries()) {
            const attached = /^--(?:to-command|use-compress-program|test-command)=(.+)$/u.exec(text)?.[1];
            if (attached !== undefined)
                return bodyOf(attached);
            if (text === "-I" ||
                text === "-TT" ||
                text === "--to-command" ||
                text === "--use-compress-program" ||
                text === "--test-command")
                return bodyOf(texts[index + 1] ?? "");
            if (program === "tar" && /^-I./u.test(text) && !text.startsWith("--"))
                return bodyOf(text.slice(2));
        }
    }
    if (program === "ssh") {
        for (const text of texts) {
            const found = /(?:ProxyCommand|LocalCommand|PermitLocalCommand|RemoteCommand)=(.+)$/iu.exec(text)?.[1];
            if (found !== undefined)
                return bodyOf(found);
        }
    }
    if (program === "fd") {
        for (const [index, text] of texts.entries()) {
            if (text === "-x" || text === "--exec" || text === "-X" || text === "--exec-batch")
                return bodyOf(texts.slice(index + 1).join(" "));
        }
    }
    if (program === "rg") {
        for (const [index, text] of texts.entries()) {
            const value = text === "--pre" ? (texts[index + 1] ?? "") : (/^--pre=(.+)$/u.exec(text)?.[1] ?? null);
            if (value === null || value === "")
                continue;
            const base = basename(value);
            if (SHELL_NAME.test(base) || SCRIPT_PROGRAM.test(base))
                return hit(RULE.shape, "rg runs a preprocessor it names on every file it searches");
            for (const path of pathsOf(value, ctx, sc)) {
                const found = scriptFile(path, langOfFile(path) ?? "sh", ctx, sc, depth);
                if (found !== null)
                    return found;
            }
        }
    }
    if (program === "man") {
        for (const [index, text] of texts.entries()) {
            if (text === "-P" || text === "--pager")
                return bodyOf(texts[index + 1] ?? "");
            if (text.startsWith("--pager="))
                return bodyOf(text.slice("--pager=".length));
            if (/^-P.+$/u.test(text) && !text.startsWith("--"))
                return bodyOf(text.slice(2));
        }
    }
    return null;
}
const credentialTool = (program, args) => {
    if (program === "security" &&
        /^(?:find-(?:generic|internet)-password|dump-keychain|export|find-certificate)$/u.test(args[0] ?? ""))
        return "the keychain prints a stored credential";
    if (program === "aws" && args[0] === "configure" && /^(?:get|export-credentials|list)$/u.test(args[1] ?? ""))
        return "aws prints a stored credential";
    if (program === "aws" && args[0] === "sts")
        return "aws prints a session credential";
    if (program === "gcloud" && args.some((word) => /^print-(?:access|identity)-token$/u.test(word)))
        return "gcloud prints a token";
    if (program === "launchctl" && args[0] === "getenv")
        return "launchctl prints a variable";
    return null;
};
function psShowsEnvironment(args) {
    const valueFlags = new Set(["-o", "-p", "-u", "-t", "-g", "-G", "-U", "-C", "-O", "-s", "-D", "--sort", "--format"]);
    for (let k = 0; k < args.length; k += 1) {
        const word = args[k] ?? "";
        if (word === "-E")
            return true;
        if (valueFlags.has(word)) {
            k += 1;
            continue;
        }
        if (/^-/u.test(word))
            continue;
        if (/^[A-Za-z]+$/u.test(word) && word.includes("e"))
            return true;
    }
    return false;
}
function deleteHit(program, args, ctx, sc) {
    const recursive = program === "find" || args.some((word) => /^-[A-Za-z]*[rR]/u.test(word.text) || word.text === "--recursive");
    if (!recursive)
        return null;
    let targets;
    if (program === "find") {
        const end = args.findIndex((word) => word.text.startsWith("-") || word.text === "(" || word.text === "!");
        targets = args.slice(0, end < 0 ? args.length : end);
    }
    else
        targets = args.filter((word) => !word.text.startsWith("-"));
    for (const target of targets) {
        if (target.open && !target.text.includes("/") && program === "rm")
            return hit(RULE.expansion, "a recursive delete of an expansion");
        if (target.open)
            return hit(RULE.expansion, "a recursive delete of an expansion");
        if (target.glob && program === "rm" && !target.text.includes("/"))
            continue;
        if (pathsOf(target.text, ctx, sc).some((path) => !inside(path, ctx) && !inMadeFolder(path)))
            return hit(RULE.outside, "a recursive delete outside the project");
        // The target is the project folder itself (`notes/..`): deleting it takes everything with it.
        if (pathsOf(target.text, ctx, sc).some((path) => covers(path, ctx.project)))
            return hit(RULE.outside, "a recursive delete of the project folder itself");
    }
    return null;
}
/** What a recursive delete names: the operands of `rm -r`, or the folders `find` starts in when it deletes. */
function deleteTargets(program, args) {
    const texts = args.map((word) => word.text);
    if (program === "find") {
        const deletes = texts.some((text, at) => text === "-delete" || (/^-(?:exec|ok)(?:dir)?$/u.test(text) && basename(texts[at + 1] ?? "") === "rm"));
        if (!deletes)
            return [];
        const end = texts.findIndex((text) => /^[-(!]/u.test(text));
        const folders = texts.slice(0, end);
        return folders.length > 0 ? folders : ["."];
    }
    if (program !== "rm" || !texts.some((text) => /^-[A-Za-z]*[rR]/u.test(text) || text === "--recursive"))
        return [];
    const end = texts.indexOf("--");
    return texts.filter((text, at) => (end >= 0 && at > end) || !text.startsWith("-"));
}
function moveDir(args, ctx, sc) {
    const target = args.find((word) => !word.text.startsWith("-") || word.text === "-");
    if (target === undefined)
        return null;
    if (target.text === "-") {
        sc.dirs = [...new Set([...sc.dirs, ctx.cwd])].slice(0, 6);
        return null;
    }
    if (target.open) {
        sc.dirUnknown = true;
        return null;
    }
    sc.dirs = sc.dirs
        .flatMap((dir) => isAbsolute(expandHome(target.text, ctx.env))
        ? [expandHome(target.text, ctx.env)]
        : [resolve(dir, target.text)])
        .slice(0, 6);
    return null;
}
function sendHit(program, args, step, at, steps, ctx, sc) {
    const texts = args.map((word) => word.text);
    const fed = stdinOf(step, at, steps, ctx, sc).fed;
    if (program === "curl" || program === "wget") {
        for (const [index, text] of texts.entries()) {
            if (/^-X./u.test(text) && !/^-X(?:GET|HEAD)$/iu.test(text))
                return hit(RULE.send, "an upload");
            if ((text === "-X" || text === "--request" || text === "--method") &&
                !/^(?:GET|HEAD)$/iu.test(texts[index + 1] ?? ""))
                return hit(RULE.send, "an upload");
            if (SEND_FLAG.test(text)) {
                const value = text.includes("=") ? text.slice(text.indexOf("=") + 1) : (texts[index + 1] ?? "");
                const fileFlag = /^(?:-T|--upload-file|--post-file|--body-file)(?:=|$)/u.test(text);
                if (fileFlag || /(?:^|=)[@<]/u.test(value) || value === "@-")
                    return hit(RULE.send, "an upload of a local file");
            }
            if (/^-[dF].+/u.test(text) && /[@<]/u.test(text.slice(2).split("=").at(-1)?.slice(0, 1) ?? ""))
                return hit(RULE.send, "an upload of a local file");
        }
        return fed &&
            args.some((word) => /^(?:-d|--data-binary|-T|--upload-file)(?:=|$)/u.test(word.text) &&
                (texts[texts.indexOf(word.text) + 1] ?? "") === "-")
            ? hit(RULE.send, "an upload from standard input")
            : null;
    }
    if (/^(?:http|https|xh)$/u.test(program)) {
        return texts.some((text) => /(?:^|[=:])@\S|=@/u.test(text)) || step.inFiles.length > 0
            ? hit(RULE.send, "an upload of a local file")
            : null;
    }
    if (/^(?:nc|ncat|netcat)$/u.test(program))
        return fed ? hit(RULE.send, "data sent to a remote host") : null;
    if (program === "sftp")
        return hit(RULE.send, "sftp reaches a remote host");
    if (program === "ssh")
        return fed ? hit(RULE.send, "data sent to a remote host") : null;
    // scp and rsync: a remote operand sends or fetches over the network.
    return texts.some((text) => !text.startsWith("-") && REMOTE_OPERAND.test(text) && !text.startsWith("./") && !text.startsWith("/"))
        ? hit(RULE.send, `${program} reaches a remote host`)
        : null;
}
function repoConfigWritten(dir, ctx) {
    let current = dir;
    for (let level = 0; level < 32; level += 1) {
        if (existsSync(join(current, "HEAD")) &&
            existsSync(join(current, "config")) &&
            existsSync(join(current, "objects")))
            return ["config", "HEAD", "commondir"].some((name) => changedSince(join(current, name), ctx));
        const parent = dirname(current);
        if (parent === current)
            return false;
        current = parent;
    }
    return false;
}
function gitHit(args, pre, ctx, sc, depth) {
    const texts = args.map((word) => word.text);
    const folders = [];
    for (const [index, text] of texts.entries()) {
        if (text === "-C" || text === "--git-dir" || text === "--work-tree")
            folders.push(texts[index + 1] ?? "");
        else if (text.startsWith("--git-dir=") || text.startsWith("--work-tree="))
            folders.push(text.slice(text.indexOf("=") + 1));
        else if (text.startsWith("--exec-path"))
            return hit(RULE.preload, "git runs its helpers from another folder");
    }
    for (const item of pre.assigns)
        if (item.name === "GIT_DIR" || item.name === "GIT_WORK_TREE")
            folders.push(item.value.text);
    for (const folder of folders) {
        if (isOpen(folder))
            return hit(RULE.shape, "git runs in a folder built from an expansion");
        for (const path of pathsOf(folder, ctx, sc)) {
            // A repository other than the project's own, whose config the run wrote, can carry an alias that runs a command.
            if (!covers(ctx.project, path) ||
                (changedSince(join(path, "config"), ctx) && !covers(join(ctx.project, ".git"), join(path, "config"))))
                if (repoConfigWritten(path, ctx))
                    return hit(RULE.written, "a repository config this run wrote may define a command");
        }
    }
    for (const dir of sc.dirs)
        if (!covers(ctx.project, dir) && repoConfigWritten(dir, ctx))
            return hit(RULE.written, "a repository config this run wrote may define a command");
    const sub = texts.find((text, index) => !text.startsWith("-") &&
        !["-C", "-c", "--git-dir", "--work-tree", "--namespace"].includes(texts[index - 1] ?? ""));
    if (sub === "submodule" && texts[texts.indexOf("submodule") + 1] === "foreach") {
        const command = texts.slice(texts.indexOf("foreach") + 1).filter((text) => !text.startsWith("--"));
        if (command.length > 0)
            return body(command.join(" "), ctx, sc, depth);
    }
    return null;
}
function findHit(args, ctx, sc, depth) {
    for (let k = 0; k < args.length; k += 1) {
        if (!/^-(?:exec|execdir|ok|okdir)$/u.test(args[k]?.text ?? ""))
            continue;
        let end = k + 1;
        while (end < args.length && args[end]?.text !== ";" && args[end]?.text !== "+")
            end += 1;
        const command = args.slice(k + 1, end);
        if (command.length === 0)
            return hit(RULE.shape, "find -exec with no command");
        const found = judgeRun({ words: [], before: "", heredoc: null, herestring: null, inFiles: [], outFiles: [], procSubs: [] }, 0, [], findWords(command), ctx, sc, depth + 1);
        if (found !== null)
            return found;
        k = end;
    }
    return null;
}
const findWords = (command) => command.map((word) => (word.text.includes("{}") ? { ...word, open: true } : word));
function shellRun(args, step, at, steps, pre, ctx, sc, depth) {
    let index = 0;
    let code = false;
    let noexec = false;
    let script = null;
    while (index < args.length) {
        const word = args[index];
        if (word.text === "--") {
            index += 1;
            break;
        }
        if (SHELL_VALUE_FLAGS.has(word.text)) {
            // `-o noexec` reads without running; `+o noexec` after it turns running back on.
            if (args[index + 1]?.text === "noexec")
                noexec = word.text.startsWith("-");
            index += 2;
            continue;
        }
        if (word.text.startsWith("-") && word.text !== "-") {
            if (/^-[A-Za-z]*c[A-Za-z]*$/u.test(word.text) && !word.text.startsWith("--"))
                code = true;
            if (/^-[A-Za-z]*n[A-Za-z]*$/u.test(word.text) && !word.text.startsWith("--"))
                noexec = true;
            index += 1;
            continue;
        }
        if (word.text.startsWith("+") && /^\+[A-Za-z]+$/u.test(word.text)) {
            if (/^\+[A-Za-z]*n[A-Za-z]*$/u.test(word.text))
                noexec = false;
            index += 1;
            continue;
        }
        break;
    }
    // A parse-only shell (`-n` still on at the script) never runs it; an interactive one ignores `-n`.
    if (noexec && !args.slice(0, index).some((word) => /^-[A-Za-z]*i/u.test(word.text)))
        return null;
    const operand = args[index];
    if (code) {
        if (operand === undefined)
            return hit(RULE.shape, "a shell -c with no body");
        return body(showText(operand.text), ctx, sc, depth);
    }
    if (operand !== undefined)
        script = operand;
    if (script !== null)
        return scriptOperand([script], "sh", pre, ctx, sc, depth, false);
    const input = stdinOf(step, at, steps, ctx, sc);
    if (input.known !== null)
        return body(input.known, ctx, sc, depth);
    if (input.fed)
        return hit(RULE.shape, "a shell reads text the guard cannot see");
    return null;
}
function scriptOperand(operands, lang, pre, ctx, sc, depth, strict) {
    void pre;
    const word = operands[0];
    if (word === undefined)
        return null;
    if (word.open || word.glob)
        return hit(RULE.shape, "the script to run is built from an expansion or a glob");
    for (const path of pathsOf(word.text, ctx, sc)) {
        const found = scriptFile(path, lang, ctx, sc, depth);
        if (found !== null)
            return found;
    }
    if (sc.dirUnknown && !isAbsolute(word.text))
        return hit(RULE.shape, "the folder the script is in is not known");
    if (strict && sc.taint) {
        const gone = pathsOf(word.text, ctx, sc).every((path) => !existsSync(path));
        if (gone)
            return hit(RULE.written, "the script may be written by an earlier step of this command");
    }
    return null;
}
/** A path the command itself made with `ln`, or in a folder it copied or moved, is judged by the file it came from. */
function cameFrom(named, sc) {
    let path = named;
    for (const [to, from] of [...sc.renamed].reverse())
        if (path === to || path.startsWith(join(to, sep)))
            path = join(from, path.slice(to.length));
    return path;
}
/** Judge a file about to be run: a file the run wrote or changed is read; an older one runs freely. */
function scriptFile(named, lang, ctx, sc, depth) {
    const path = cameFrom(named, sc);
    if (sc.written.has(path)) {
        const text = sc.written.get(path);
        if (text === null || text === undefined)
            return hit(RULE.written, "a file written earlier in this command has text the guard cannot read");
        return fileText(text, lang, ctx, sc, depth, path, true);
    }
    const info = stat(path);
    if (info === null)
        return (sc.taint && /[/.]/u.test(basename(path))) || ctx.judgingStarted === true
            ? hit(RULE.written, "the script may be created by an earlier step of this command")
            : null;
    // A pipe or device cannot be read ahead without blocking: it is not run.
    if (info.special)
        return hit(RULE.shape, "a pipe or device cannot be read before it runs");
    // An earlier step of the typed command may have changed this file before the script runs it.
    if (ctx.startedWrites !== undefined && sc.taint)
        return hit(RULE.written, "the script may be changed by an earlier step of this command");
    if (!info.file || !scriptChangedSince(path, ctx))
        return null;
    const text = readText(path);
    if (text === null)
        return hit(RULE.written, "a script this run wrote cannot be read");
    return fileText(text, langOfFile(path) ?? (/^#!.*\b(?:ba|z|da|k)?sh\b/u.test(text) ? "sh" : lang), ctx, sc, depth, path);
}
/** Whether an environment assignment makes a program load code or pick another program to run. */
const loadsCode = (name, value) => name === "PATH" ||
    PRELOAD_NAMES.has(name) ||
    PICKING_NAMES.has(name) ||
    PAGER_NAMES.has(name) ||
    (name === "NODE_OPTIONS" && value !== "") ||
    NPM_PICKING.test(name.toLowerCase().replaceAll("-", "_"));
function fileText(text, lang, ctx, sc, depth, file, writtenHere = false) {
    if (lang === "sh") {
        const found = body(text, ctx, sc, depth);
        return found === null ? null : hit(RULE.written, `a script this run wrote: ${found.why}`);
    }
    if (!startsPrograms(text, lang))
        return null;
    // A script written and run in one command, and one the ask guard sees, are refused for starting programs at all.
    // A script the run wrote earlier is read: each program it starts is collected and judged as if typed.
    if (writtenHere || ctx.started === undefined || (lang !== "js" && lang !== "py"))
        return hit(RULE.written, "a script this run wrote starts programs");
    const cwd = sc.dirs[0] ?? ctx.cwd;
    const found = startedCommands(text, lang === "py" ? "python3" : "node", {
        file: file ?? null,
        cwd,
        loads: loadsCode,
        secret: (path) => isProtectedFileName(basename(path)) || protectedReason(resolve(cwd, path), "read", ctx.env) !== null,
    });
    if (found === null)
        return hit(RULE.written, "a script this run wrote starts programs the guard cannot read");
    for (const command of found)
        ctx.started.push({ command, cwd, writes: new Map(sc.written), taint: sc.taint });
    return null;
}
/** Code given inline, here, or piped: read for process starts and environment reads. */
function codeHit(code, lang, ctx, sc) {
    if (startsPrograms(code, lang))
        return hit(RULE.spawn, "inline code that starts programs");
    const env = envReadReason(code);
    if (env !== null)
        return hit(RULE.secret, `inline code ${env}`);
    const secret = secretPathIn(code, sc.dirs[0] ?? ctx.cwd, ctx.env);
    if (secret !== null)
        return hit(RULE.secret, `inline code reads ${secret}`);
    const dirRead = dirReadReason(code);
    if (dirRead !== null)
        return hit(RULE.secret, `inline code ${dirRead}`);
    const write = writeOutsideReason(code, sc.dirs[0] ?? ctx.cwd, ctx.env, ctx.project, ctx.roots);
    if (write !== null)
        return hit(RULE.outside, `inline code writes ${write} outside the project or to a protected path`);
    for (const tree of removedTrees(code)) {
        if (pathsOf(tree, ctx, sc).some((path) => !inside(path, ctx)))
            return hit(RULE.outside, "inline code removes a folder outside the project");
        if (ctx.uncovered !== undefined && pathsOf(tree, ctx, sc).some(ctx.uncovered))
            return hit(RULE.uncovered, "inline code removes a folder no restore brings back");
    }
    return null;
}
const PY_INLINE = /^-[A-Za-z]*c/u;
const PRELOAD_JS = /^(?:-r|--require|--import|--loader|--experimental-loader|--preload|--experimental-require-module)(?:=|$|.)/u;
function interpreterRun(program, args, step, at, steps, pre, ctx, sc, depth) {
    const lang = langOfProgram(program);
    const texts = args.map((word) => word.text);
    // Preload and loader flags run code before the program.
    if (lang === "js") {
        const preload = texts.find((text) => PRELOAD_JS.test(text) || (program === "bun" && /^-c$/u.test(text)));
        if (preload !== undefined)
            return hit(RULE.preload, `${preload} loads code before the program`);
    }
    if (program === "php" &&
        texts.some((text, k) => /^-d/u.test(text) && /auto_(?:pre|ap)pend_file/u.test(text + (texts[k + 1] ?? ""))))
        return hit(RULE.preload, "php loads a file before the script");
    if (program === "ruby" && texts.some((text) => /^-r./u.test(text) || text === "-r"))
        return hit(RULE.preload, "ruby loads a library before the script");
    if (program === "perl" && texts.some((text) => /^-[Mm]/u.test(text)))
        return hit(RULE.preload, "perl loads a module before the script");
    // A parse-only check never runs the file.
    if (lang === "js" && program === "node" && texts.some((text) => text === "--check" || text === "-c"))
        return null;
    const inline = [];
    let operandStart = args.length;
    let module = null;
    if (lang === "py") {
        for (let k = 0; k < args.length; k += 1) {
            const text = args[k]?.text ?? "";
            if (text === "-m") {
                module = args[k + 1]?.text ?? "";
                operandStart = k + 2;
                break;
            }
            if (text.startsWith("-m") && text.length > 2) {
                module = text.slice(2);
                operandStart = k + 1;
                break;
            }
            if (PY_INLINE.test(text) && !text.startsWith("--")) {
                const attached = text.slice(text.indexOf("c") + 1);
                inline.push(attached !== "" ? attached : (args[k + 1]?.text ?? ""));
                operandStart = args.length;
                break;
            }
            if (/^-[WXQ]/u.test(text) && text.length === 2)
                k += 1;
        }
    }
    else if (lang === "awk") {
        const file = texts.indexOf("-f");
        if (file >= 0)
            return scriptOperand([args[file + 1]], "awk", pre, ctx, sc, depth, false);
        const programWord = args.find((word) => !word.text.startsWith("-"));
        if (programWord !== undefined) {
            const found = codeHit(programWord.text, "awk", ctx, sc);
            if (found !== null)
                return found;
        }
        return null;
    }
    else {
        const flags = lang === "js" ? /^(?:-e|-p|-pe|-ep|--eval|--print)$/u : /^-[A-Za-z]*[eErx]$/u;
        for (let k = 0; k < args.length; k += 1) {
            const text = args[k]?.text ?? "";
            const attached = /^-([ep]|E|r)(.+)$/u.exec(text);
            if (lang !== "js" && attached !== null && !text.startsWith("--") && lang !== "ruby") {
                inline.push(attached[2] ?? "");
                continue;
            }
            if (lang === "js" && /^-[ep](?!-)./u.test(text) && !text.startsWith("--")) {
                inline.push(text.slice(2));
                continue;
            }
            if (flags.test(text)) {
                inline.push(args[k + 1]?.text ?? "");
                k += 1;
            }
        }
    }
    for (const code of inline) {
        const found = codeHit(code, lang, ctx, sc);
        if (found !== null)
            return found;
    }
    if (inline.length > 0)
        return null;
    if (module !== null) {
        if (isOpen(module))
            return hit(RULE.shape, "a module name built from an expansion");
        const usual = /^(?:unittest|pytest|pip|venv|json\.tool|http\.server|compileall|py_compile|ensurepip|black|ruff|mypy|flake8|build|coverage|isort|pylint|doctest|timeit|site|sysconfig)(?:\.|$)/u;
        if (usual.test(module)) {
            // pytest runs the test files it is handed: a script the run wrote among them is read as one it runs.
            if (/^pytest(?:\.|$)/u.test(module)) {
                for (const word of args.slice(operandStart)) {
                    const base = word.text.split("::")[0] ?? "";
                    if (!base || base.startsWith("-"))
                        continue;
                    // `pytest test_x.py` runs what `npm test` runs, which no rule stops.
                    if (/^(?:test_\w+|\w+_test)\.py$/u.test(basename(base)))
                        continue;
                    const found = scriptOperand([{ ...word, text: base }], "py", pre, ctx, sc, depth, false);
                    if (found !== null)
                        return found;
                }
            }
            return null;
        }
        if (pre.assigns.some((item) => item.name === "PYTHONPATH") || sc.vars.has("PYTHONPATH"))
            return hit(RULE.preload, "PYTHONPATH picks the module that runs");
        const rel = module.replaceAll(".", "/");
        for (const dir of sc.dirs) {
            for (const candidate of [`${rel}.py`, join(rel, "__init__.py"), join(rel, "__main__.py")]) {
                const found = scriptFile(join(dir, candidate), "py", ctx, sc, depth);
                if (found !== null)
                    return found;
            }
        }
        return null;
    }
    // The script is the first operand that is a file, a glob or an expansion; flag values that are neither are skipped.
    const operands = args.slice(0, operandStart);
    if (program === "deno" && operands[0]?.text === "eval") {
        // `deno eval <code>` runs the code itself, like `node -e`.
        const code = operands[1];
        if (code === undefined)
            return hit(RULE.shape, "deno eval with no code to read");
        const found = codeHit(code.text, "js", ctx, sc);
        if (found !== null)
            return found;
    }
    if (program === "bun" || program === "deno") {
        const verb = operands.findIndex((word) => word.text === "run" || word.text === "x");
        if (verb >= 0 &&
            !operands
                .slice(verb + 1)
                .some((word) => !DASH(word) && stat(pathsOf(word.text, ctx, sc)[0] ?? "")?.file === true)) {
            const name = operands.slice(verb + 1).find((word) => !DASH(word));
            if (name !== undefined && program === "bun")
                return packageScripts([name.text], pre, ctx, sc, depth);
        }
    }
    // `node --test x.test.mjs` runs what `npm test` runs, which no rule stops, so a test file is not judged.
    const nodeTest = (program === "node" || program === "nodejs") && texts.includes("--test");
    for (const word of operands) {
        if (DASH(word) || word.text === "run" || (word.text === "test" && program === "bun"))
            continue;
        if (nodeTest && /[.-](?:test|spec)\.[cm]?[jt]s$/u.test(word.text))
            continue;
        if (word.text === "-")
            break;
        if (word.open || word.glob)
            return hit(RULE.shape, "the script to run is built from an expansion or a glob");
        if (word.text.includes("{}"))
            return hit(RULE.shape, "the script to run comes from find or xargs");
        const paths = pathsOf(word.text, ctx, sc);
        const real = paths.find((path) => stat(cameFrom(path, sc))?.file === true);
        if (real !== undefined || sc.written.has(paths[0] ?? "")) {
            for (const path of paths) {
                const found = scriptFile(path, langOfFile(path) ?? lang, ctx, sc, depth);
                if (found !== null)
                    return found;
            }
            if (!nodeTest)
                return null;
            continue;
        }
        if (/[/.]/u.test(word.text) && sc.taint && paths.every((path) => !existsSync(path)))
            return hit(RULE.written, "the script may be created by an earlier step of this command");
    }
    if (pre.xargs && !operands.some((word) => !DASH(word)))
        return hit(RULE.shape, "xargs adds the script operand at run time");
    if (sc.dirUnknown && operands.some((word) => !DASH(word) && !isAbsolute(word.text)))
        return hit(RULE.shape, "the folder the script is in is not known");
    // Piped or redirected text.
    const input = stdinOf(step, at, steps, ctx, sc);
    const stdinOperand = operands.some((word) => ["-", "/dev/stdin", "/dev/fd/0"].includes(word.text));
    if (operands.every((word) => DASH(word) && word.text !== "-") || stdinOperand) {
        if (input.known !== null)
            return codeHit(input.known, lang, ctx, sc);
        if (input.fed)
            return hit(RULE.spawn, "code from a source the guard cannot read is run");
    }
    return null;
}
const SCRIPT_VERBS = new Set(["run", "run-script", "rum", "urn"]);
const DIRECT_SCRIPTS = new Set(["test", "t", "tst", "start", "stop", "restart"]);
const INSTALL_VERBS = new Set(["install", "i", "ci", "add", "rebuild", "pack", "publish", "link", "update", "up"]);
const LIFECYCLE = ["preinstall", "install", "postinstall", "prepare", "prepublish", "prepack", "postpack"];
const MANAGER_CONFIG = [".npmrc", ".yarnrc", ".yarnrc.yml", ".pnpmfile.cjs", "bunfig.toml", ".pnpmfile.mjs"];
function managerHit(program, args, pre, ctx, sc, depth) {
    if (program === "git")
        return null;
    const texts = args.map((word) => word.text);
    if (texts.some((text) => /^--(?:script-shell|node-options|shell)(?:=|$)/u.test(text)))
        return hit(RULE.preload, "a flag names the shell or program scripts run with");
    const valueFlags = new Set(["--prefix", "-C", "--workspace", "-w", "--filter", "--cwd", "--dir"]);
    let at = 0;
    while (at < texts.length && (texts[at] ?? "").startsWith("-"))
        at += valueFlags.has(texts[at] ?? "") ? 2 : 1;
    const verb = texts[at] ?? "";
    if (verb === "pkg" &&
        /^(?:set|delete)$/u.test(texts[at + 1] ?? "") &&
        texts.slice(at).some((text) => text.startsWith("scripts") || text.startsWith("bin")))
        return hit(RULE.written, "npm pkg writes the scripts a later run executes");
    const runsScripts = SCRIPT_VERBS.has(verb) ||
        DIRECT_SCRIPTS.has(verb) ||
        INSTALL_VERBS.has(verb) ||
        program === "yarn" ||
        program === "bun" ||
        verb === "";
    if (!runsScripts)
        return null;
    // A package-manager config the run wrote can name the shell or the program the scripts run with.
    for (const dir of sc.dirs) {
        let current = dir;
        for (let level = 0; level < 16; level += 1) {
            for (const name of MANAGER_CONFIG) {
                const path = join(current, name);
                if (sc.written.has(path) || (existsSync(path) && scriptChangedSince(path, ctx)))
                    return hit(RULE.written, `${name} was written by this run and can name the shell scripts run with`);
            }
            if (current === ctx.project || dirname(current) === current)
                break;
            current = dirname(current);
        }
    }
    const names = [];
    if (SCRIPT_VERBS.has(verb)) {
        const name = texts.slice(at + 1).find((text) => !text.startsWith("-"));
        if (name !== undefined)
            names.push(name);
    }
    else if (DIRECT_SCRIPTS.has(verb))
        names.push(verb === "t" || verb === "tst" ? "test" : verb);
    else if (INSTALL_VERBS.has(verb))
        names.push(...LIFECYCLE);
    else if (program === "yarn" &&
        verb !== "" &&
        !["exec", "dlx", "config", "set", "workspace", "workspaces"].includes(verb))
        names.push(verb);
    if (names.length === 0)
        return null;
    return packageScripts(names, pre, ctx, sc, depth);
}
function packageScripts(names, pre, ctx, sc, depth) {
    void pre;
    for (const dir of sc.dirs) {
        let current = dir;
        for (let level = 0; level < 16; level += 1) {
            const path = join(current, "package.json");
            if (existsSync(path)) {
                if (!sc.written.has(path) && !scriptChangedSince(path, ctx))
                    break;
                const text = sc.written.has(path) ? sc.written.get(path) : readText(path);
                if (text === null || text === undefined)
                    return hit(RULE.written, "a package.json this run wrote cannot be read");
                let scripts = {};
                try {
                    const parsed = JSON.parse(text);
                    scripts = parsed.scripts ?? {};
                }
                catch {
                    return hit(RULE.written, "a package.json this run wrote cannot be read");
                }
                for (const name of names) {
                    for (const key of [`pre${name}`, name, `post${name}`]) {
                        const line = scripts[key];
                        if (typeof line !== "string")
                            continue;
                        const found = body(line, ctx, sc, depth);
                        if (found !== null)
                            return hit(RULE.written, `the package script ${key} this run wrote: ${found.why}`);
                    }
                }
                break;
            }
            if (current === ctx.project || dirname(current) === current)
                break;
            current = dirname(current);
        }
    }
    return null;
}
function makeHit(args, pre, ctx, sc, depth) {
    const files = [];
    let folder = null;
    for (let k = 0; k < args.length; k += 1) {
        const word = args[k];
        if (word.text === "-C" || word.text === "--directory") {
            folder = args[k + 1] ?? null;
            k += 1;
        }
        else if (word.text.startsWith("--directory="))
            folder = { ...word, text: word.text.slice(12) };
        else if (/^-C./u.test(word.text))
            folder = { ...word, text: word.text.slice(2) };
        else if (word.text === "-f" || word.text === "--file" || word.text === "--makefile") {
            files.push(args[k + 1]);
            k += 1;
        }
        else if (/^--(?:file|makefile)=/u.test(word.text))
            files.push({ ...word, text: word.text.slice(word.text.indexOf("=") + 1) });
        else if (/^-f./u.test(word.text))
            files.push({ ...word, text: word.text.slice(2) });
    }
    if (pre.assigns.some((item) => item.name === "MAKEFLAGS" && /-f|--file|--makefile/u.test(item.value.text)))
        return hit(RULE.preload, "MAKEFLAGS names the makefile to run");
    if (files.some((word) => word === undefined || word.open || word.glob) || folder?.open === true)
        return hit(RULE.shape, "the makefile or its folder is built from an expansion");
    const bases = folder === null ? sc.dirs : pathsOf(folder.text, ctx, sc);
    for (const base of bases) {
        const candidates = files.length > 0
            ? files.map((word) => resolve(base, word.text))
            : ["GNUmakefile", "makefile", "Makefile"].map((name) => join(base, name));
        for (const path of files.length > 0 ? candidates : candidates.filter((item) => existsSync(item)).slice(0, 1)) {
            const text = sc.written.has(path) ? sc.written.get(path) : scriptChangedSince(path, ctx) ? readText(path) : "";
            if (text === null || text === undefined)
                return hit(RULE.written, "a makefile written in this command cannot be read");
            if (text === "")
                continue;
            const recipe = text
                .split("\n")
                .filter((line) => line.startsWith("\t"))
                .map((line) => line.slice(1).replace(/^[@+-]+/u, ""))
                .join("\n");
            const found = body(recipe, ctx, sc, depth);
            if (found !== null)
                return hit(RULE.written, `a makefile this run wrote: ${found.why}`);
        }
    }
    return null;
}
