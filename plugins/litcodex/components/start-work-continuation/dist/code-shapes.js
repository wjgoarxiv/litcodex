/**
 * What a piece of code does, read from its text: whether it starts a program, reads the environment beyond one safe
 * name, names a secret file, or removes a folder tree. Used for inline code (`python3 -c`, `node -e`, a here-doc, a
 * pipe into an interpreter) and for a script the run wrote. A read of the text only; nothing is run or expanded.
 */
import { isAbsolute, resolve, sep } from "node:path";
import { isProtectedFileName, protectedReason } from "./protected-paths.js";
/** A variable or key name that may hold a credential. */
export const SECRET_NAME = /TOKEN|SECRET|PASS(?:WORD|WD|PHRASE)?\b|PASS_|KEY|AUTH|CRED|COOKIE|SESSION|PRIVATE|BEARER|_PAT\b|PAT$|DATABASE_URL/iu;
export const langOfProgram = (program) => {
    if (/^python[\d.]*$/u.test(program))
        return "py";
    if (/^(?:node|nodejs|deno|bun|tsx|ts-node)$/u.test(program))
        return "js";
    if (program === "perl")
        return "perl";
    if (program === "ruby")
        return "ruby";
    if (program === "php")
        return "php";
    if (/^lua\w*$/u.test(program))
        return "lua";
    if (program === "R" || program === "Rscript")
        return "r";
    if (program === "osascript")
        return "osa";
    if (program === "julia")
        return "r";
    if (/^(?:pwsh|powershell|fish)$/u.test(program))
        return "sh";
    if (/^[gmn]?awk$/u.test(program))
        return "awk";
    if (program === "swift")
        return "swift";
    if (program === "go")
        return "go";
    if (/^(?:(?:ba|z|da|k|fi|tc|c)?sh|pwsh|powershell|fish)$/u.test(program))
        return "sh";
    return "other";
};
export const langOfFile = (path) => {
    const ext = /\.([A-Za-z0-9]+)$/u.exec(path)?.[1]?.toLowerCase() ?? "";
    if (ext === "py")
        return "py";
    if (["js", "mjs", "cjs", "jsx", "ts", "mts", "cts", "tsx"].includes(ext))
        return "js";
    if (ext === "rb")
        return "ruby";
    if (ext === "pl" || ext === "pm")
        return "perl";
    if (ext === "php")
        return "php";
    if (ext === "lua")
        return "lua";
    if (ext === "r" || ext === "jl")
        return "r";
    if (ext === "applescript" || ext === "scpt")
        return "osa";
    if (ext === "awk")
        return "awk";
    if (ext === "swift")
        return "swift";
    if (ext === "go")
        return "go";
    if (["sh", "bash", "zsh", "command", "tool", "ksh"].includes(ext))
        return "sh";
    return null;
};
const PY_SPAWN = /\bos\s*\.\s*(?:system|popen|exec\w*|spawn\w*|fork|forkpty|posix_spawn\w*|startfile)\b|\b(?:subprocess|pty|ctypes|commands|multiprocessing)\b|__import__|\bimportlib\b|\b(?:exec|eval|compile)\s*\(|__builtins__|\bos\s*\.\s*__dict__|\bfrom[ \t]+os[ \t]+import(?:[ \t]*\*|(?:[ \t]*\([^)]*|[^\n;]*)\b(?:system|popen|exec\w*|spawn\w*|fork|forkpty|posix_spawn\w*|startfile)\b)|\bgetattr\s*\(\s*(?:os|posix|sys)\b|\b(?:globals|vars|locals)\s*\(\s*\)|\bvars\s*\(\s*(?:os|posix|sys)\b/u;
const JS_SPAWN = /\bchild_process\b|\b(?:exec|execSync|execFile|execFileSync|spawn|spawnSync|fork)\s*\(|\beval\s*\(|\bnew\s+Function\b|\bFunction\s*\(|\b(?:globalThis|global|process|window|self)\s*\[|\brequire\s*\(\s*[^"'`\s)]|\bimport\s*\(\s*[^"'`\s)]|\bDeno\s*\.\s*(?:run|Command)\b|\bBun\s*\.\s*(?:spawn|spawnSync|\$)|\bprocess\s*\.\s*(?:binding|dlopen|_linkedBinding)\b|\bWorker\s*\(/u;
const PERL_SPAWN = /\b(?:system|exec|fork|qx|syscall)\b|`|\bopen\s*\(?[^;]*\|/u;
const RUBY_SPAWN = /\b(?:system|exec|fork|spawn|popen3?|Open3|Kernel|eval|instance_eval|class_eval|syscall)\b|\bIO\s*\.\s*(?:popen|read)\b|%x|`/u;
const PHP_SPAWN = /\b(?:system|exec|shell_exec|passthru|popen|proc_open|pcntl_\w+|eval|assert|create_function|call_user_func\w*)\s*\(|`/u;
const LUA_SPAWN = /\bos\s*\.\s*execute\b|\bio\s*\.\s*popen\b|\b(?:loadstring|dofile|load)\s*\(/u;
const R_SPAWN = /\b(?:system2?|shell|pipe)\s*\(/u;
const OSA_SPAWN = /do shell script|\bdo script\b|tell application "(?:Terminal|iTerm)/iu;
const AWK_SPAWN = /\bsystem\s*\(|\bgetline\b|(?<!\|)\|(?!\|)/u;
const SWIFT_SPAWN = /\bProcess\s*\(|\bNSTask\b|posix_spawn|\bsystem\s*\(/u;
const GO_SPAWN = /os\/exec|exec\.Command|syscall\.Exec/u;
const SPAWN = {
    py: PY_SPAWN,
    js: JS_SPAWN,
    perl: PERL_SPAWN,
    ruby: RUBY_SPAWN,
    php: PHP_SPAWN,
    lua: LUA_SPAWN,
    r: R_SPAWN,
    osa: OSA_SPAWN,
    awk: AWK_SPAWN,
    swift: SWIFT_SPAWN,
    go: GO_SPAWN,
    sh: null,
    other: new RegExp([PY_SPAWN, JS_SPAWN, PERL_SPAWN, RUBY_SPAWN, PHP_SPAWN, LUA_SPAWN, R_SPAWN, OSA_SPAWN, SWIFT_SPAWN, GO_SPAWN]
        .map((pattern) => pattern.source)
        .join("|"), "u"),
};
/** The code starts a process, evaluates text as code, or loads a module by a computed name. */
export function startsPrograms(code, lang) {
    const pattern = SPAWN[lang];
    return pattern?.test(code) === true;
}
/**
 * The code with plain string constructions folded: `'a' + 'b'`, `['a', 'b'].join('')`, `chr(46)`. A secret name or
 * path built that way (`'.e' + 'nv'`, `getattr(o, 'envi' + 'ron')`) then reads as the words it spells.
 */
export function joinedLiterals(code) {
    let out = code;
    for (let pass = 0; pass < 6; pass += 1) {
        const before = out;
        out = out.replace(/\bchr\s*\(\s*(\d{1,3})\s*\)/gu, (_m, n) => JSON.stringify(String.fromCharCode(Number(n) & 0xff)));
        out = out.replace(/\bString\s*\.\s*fromCharCode\s*\(\s*([\d\s,]+)\)/gu, (_m, nums) => JSON.stringify(nums
            .split(",")
            .map((part) => part.trim())
            .filter(Boolean)
            .map((part) => String.fromCharCode(Number(part) & 0xff))
            .join("")));
        out = out.replace(/\[\s*((?:'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")(?:\s*,\s*(?:'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"))*)\s*\]\s*\.\s*join\s*\(\s*(["'])((?:\\.|(?!\2)[^\\])*)\2\s*\)/gu, (_m, body, _q, sep) => {
            const parts = [...body.matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/gu)].map((part) => part[2] ?? "");
            return JSON.stringify(parts.join(sep.replaceAll("\\'", "'").replaceAll('\\"', '"')));
        });
        out = out.replace(/(["'])((?:\\.|(?!\1)[^\\])*)\1\s*\+\s*(["'])((?:\\.|(?!\3)[^\\])*)\3/gu, (_m, q1, a, q2, b) => q1 === q2 ? `${q1}${a}${b}${q1}` : JSON.stringify(`${a}${b}`));
        out = out.replace(/(["'])((?:\\.|(?!\1)[^\\])*)\1\s*\.\s*concat\s*\(\s*(["'])((?:\\.|(?!\3)[^\\])*)\3\s*\)/gu, (_m, q1, a, _q2, b) => `${q1}${a}${b}${q1}`);
        if (out === before)
            break;
    }
    return out;
}
const keyRule = (key) => (SECRET_NAME.test(key) ? "reads a secret environment variable" : null);
/**
 * A reason the code reads the environment beyond one literal, non-secret name: the whole environment, a secret name,
 * or a name computed at run time (which the guard cannot see).
 */
export function envReadReason(rawCode) {
    const code = joinedLiterals(rawCode);
    if (/\bgetattr\s*\([^()\n]*,\s*["'](?:environ|env)["']/u.test(code))
        return "reads the environment through a computed attribute";
    for (const found of code.matchAll(/\bsystem attribute\s+["']([^"']+)["']/giu)) {
        const reason = keyRule(found[1] ?? "");
        if (reason !== null)
            return reason;
    }
    if (/\bsystem attribute\b/u.test(code))
        return "reads the environment through a computed name";
    if (/\bDeno\s*\.\s*env\s*\.\s*get\s*\(\s*(?!["'])/u.test(code))
        return "reads the environment through a computed name";
    for (const found of code.matchAll(/\b(?:process|Bun)\s*\.\s*env\b/gu)) {
        const after = code.slice((found.index ?? 0) + found[0].length);
        const dotted = /^\s*\.\s*([A-Za-z_$][\w$]*)/u.exec(after);
        const keyed = /^\s*\[\s*(["'`])([^"'`]*)\1\s*\]/u.exec(after);
        if (dotted?.[1] !== undefined) {
            const reason = keyRule(dotted[1]);
            if (reason !== null)
                return reason;
        }
        else if (keyed?.[2] !== undefined) {
            const reason = keyRule(keyed[2]);
            if (reason !== null)
                return reason;
        }
        else
            return "reads the whole environment or a computed name";
    }
    if (/\bDeno\s*\.\s*env\s*\.\s*toObject\b/u.test(code))
        return "reads the whole environment";
    for (const found of code.matchAll(/\bDeno\s*\.\s*env\s*\.\s*get\s*\(\s*(["'])([^"']*)\1\s*\)/gu)) {
        const reason = keyRule(found[2] ?? "");
        if (reason !== null)
            return reason;
    }
    if (/\brequire\s*\(\s*["']process["']\s*\)|\bprocess\s*\[\s*["']env|\{[^}]*\benv\b[^}]*\}\s*=\s*(?:process|globalThis)/u.test(code))
        return "reads the environment through an alias";
    for (const found of code.matchAll(/\bos\s*\.\s*environ\b/gu)) {
        const after = code.slice((found.index ?? 0) + found[0].length);
        const key = /^\s*\[\s*(["'])([^"']*)\1\s*\]/u.exec(after)?.[2] ??
            /^\s*\.\s*get\s*\(\s*(["'])([^"']*)\1\s*[,)]/u.exec(after)?.[2];
        if (key === undefined)
            return "reads the whole environment or a computed name";
        const reason = keyRule(key);
        if (reason !== null)
            return reason;
    }
    for (const found of code.matchAll(/\bos\s*\.\s*getenv\b/gu)) {
        const after = code.slice((found.index ?? 0) + found[0].length);
        const key = /^\s*\(\s*(["'])([^"']*)\1\s*[,)]/u.exec(after)?.[2];
        if (key === undefined)
            return "reads the whole environment or a computed name";
        const reason = keyRule(key);
        if (reason !== null)
            return reason;
    }
    if (/\bfrom\s+os\s+import\b[^\n;]*\b(?:environ|getenv)\b|\bos\s*\.\s*environb\b/u.test(code))
        return "reads the environment through an alias";
    for (const found of code.matchAll(/\bENV\b(?!\s*\{)/gu)) {
        const after = code.slice((found.index ?? 0) + found[0].length);
        const key = /^\s*\[\s*(["'])([^"']*)\1\s*\]/u.exec(after)?.[2] ??
            /^\s*\.\s*fetch\s*\(\s*(["'])([^"']*)\1\s*[,)]/u.exec(after)?.[2];
        if (key === undefined)
            return "reads the whole environment or a computed name";
        const reason = keyRule(key);
        if (reason !== null)
            return reason;
    }
    if (/%ENV\b|@ENV\b/u.test(code))
        return "reads the whole environment";
    for (const found of code.matchAll(/\$ENV\s*\{([^}]*)\}/gu)) {
        const inner = (found[1] ?? "").trim();
        const key = /^(["'])([^"']*)\1$/u.exec(inner)?.[2] ?? (/^[A-Za-z_]\w*$/u.test(inner) ? inner : undefined);
        if (key === undefined)
            return "reads a computed environment name";
        const reason = keyRule(key);
        if (reason !== null)
            return reason;
    }
    for (const found of code.matchAll(/\bENVIRON\b/gu)) {
        const after = code.slice((found.index ?? 0) + found[0].length);
        const key = /^\s*\[\s*(["'])([^"']*)\1\s*\]/u.exec(after)?.[2];
        if (key === undefined)
            return "reads the whole environment or a computed name";
        const reason = keyRule(key);
        if (reason !== null)
            return reason;
    }
    if (/\bgetenv\s*\(\s*\)|\$_ENV\b|\$_SERVER\b|\bphpinfo\b/u.test(code))
        return "reads the whole environment";
    return null;
}
const SECRET_GLOB_SAMPLES = [
    ".env",
    ".env.local",
    "id_rsa",
    "id_ed25519",
    "server.pem",
    "key.pem",
    "server.key",
    ".netrc",
    ".npmrc",
    ".pypirc",
    "credentials",
    "credentials.toml",
    "auth.json",
];
/** Whether a glob pattern (`'.e*'`) can match one of the usual secret file names. */
const globMatchesSecret = (pattern) => {
    if (!/[*?[]/u.test(pattern))
        return false;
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
                return false;
            source += `[${pattern
                .slice(i + 1, end)
                .replace(/^!/u, "^")
                .replace(/\\/gu, "\\\\")}]`;
            i = end;
        }
        else
            source += c.replace(/[.+^${}()|\\]/gu, "\\$&");
    }
    const regex = new RegExp(`${source}$`, "u");
    return SECRET_GLOB_SAMPLES.some((name) => regex.test(name));
};
/**
 * A string in the code names a secret file (`.env`, a key, a credential file), as typed or built from pieces
 * (`'.e' + 'nv'`, `glob.glob('.e*')`).
 */
export function secretPathIn(rawCode, cwd, env) {
    const code = joinedLiterals(rawCode);
    for (const found of code.matchAll(/(["'`])([^"'`\n]{1,300})\1/gu)) {
        const literal = found[2] ?? "";
        const base = literal.split(/[/\\]/u).at(-1) ?? "";
        if (globMatchesSecret(base))
            return literal;
        if (!/(?:^|[/\\~.])(?:\.env|id_|[^/\\]*\.(?:pem|key|jks|keystore|p12|pfx)\b|\.ssh|\.aws|\.gnupg|\.docker|\.kube|\.netrc|\.npmrc|\.pypirc|\.git-credentials|\.mcp\.json|hosts\.yml|\.credentials)/u.test(literal))
            continue;
        const absolute = isAbsolute(literal) ? literal : resolve(cwd, literal.replace(/^~(?=\/)/u, env["HOME"] ?? "~"));
        if (isProtectedFileName(base) || protectedReason(absolute, "read", env) !== null)
            return literal;
    }
    return null;
}
/** The code enumerates a folder and reads the files it finds: every file there, secrets included. */
export function dirReadReason(rawCode) {
    const code = joinedLiterals(rawCode);
    if (!/\b(?:readdirSync|readdir|listdir|scandir|iterdir|globSync|glob|walk)\s*\(/u.test(code))
        return null;
    if (/\b(?:readFileSync|readFile|read_text|read_bytes|open|send_file)\s*\(\s*(?!["'`])[\w]/u.test(code))
        return "reads every file in a folder it enumerates";
    return null;
}
// A resolved path uses the platform's separator (`\` on Windows).
const withinDir = (root, path) => path.startsWith(`${root}/`) || path.startsWith(`${root}${sep}`) || path === root;
/**
 * The first path the code writes outside the project (or to a protected path), as a literal, a home-relative
 * construction (`homedir() + '/.zshrc'`, `expanduser('~/x')`) or a folded concatenation. Writes to a temp folder
 * count as inside: they hold no project or secret state by construction.
 */
export function writeOutsideReason(rawCode, cwd, env, project, roots) {
    const code = joinedLiterals(rawCode);
    const tmpRoots = [env["TMPDIR"], "/tmp", "/private/tmp", "/var/folders"].filter((value) => typeof value === "string" && value !== "");
    const counts = (literal) => {
        const expanded = literal.replace(/^~(?=\/)/u, env["HOME"] ?? "~");
        const absolute = isAbsolute(expanded) ? expanded : resolve(cwd, expanded);
        if (protectedReason(absolute, "write", env) !== null)
            return true;
        if (tmpRoots.some((root) => withinDir(root.replace(/\/$/u, ""), absolute)))
            return false;
        return ![project, ...roots].some((root) => withinDir(root, absolute));
    };
    for (const found of code.matchAll(/\b(?:open|writeFileSync|appendFileSync|writeFile|createWriteStream|mkdirSync|mkdir|rmSync|rmdirSync|rmtree|removeSync)\s*\(\s*(["'`])([^"'`\n]{1,300})\1([^)]{0,40})/gu)) {
        const literal = found[2] ?? "";
        const call = found[0] ?? "";
        // A plain `open(path)` with no mode reads; only a writing mode writes.
        if (/^\s*open\s*\(/u.test(call) && !/,\s*["'`][^\s"'`]*(?:w|a|x|\+)/u.test(found[3] ?? ""))
            continue;
        if (counts(literal))
            return literal;
    }
    for (const found of code.matchAll(/\bhomedir\s*\(\s*\)\s*\+\s*(["'`])([^"'`\n]{1,300})\1/gu)) {
        const home = env["HOME"] ?? "";
        if (home !== "" && counts(`${home}${found[2] ?? ""}`))
            return found[2] ?? "";
    }
    for (const found of code.matchAll(/\bexpanduser\s*\(\s*(["'`])(~[^"'`\n]{1,300})\1/gu)) {
        if (counts(found[2] ?? ""))
            return found[2] ?? "";
    }
    return null;
}
/** The first literal path a recursive-removal call in the code names (`rmtree("x")`, `rmSync("x", {recursive})`). */
export function removedTrees(rawCode) {
    const code = joinedLiterals(rawCode);
    const out = [];
    for (const found of code.matchAll(/\b(?:rmtree|rmSync|rmdirSync|rm_rf|remove_tree|removeSync|rimraf(?:Sync)?|rm_r|FileUtils\s*\.\s*rm_rf?)\s*\(\s*["'`]([^"'`]+)["'`]/gu))
        if (found[1] !== undefined)
            out.push(found[1]);
    // `rmSync(require("path").resolve(".."), ...)` names the folder through a resolver, not a bare literal.
    for (const found of code.matchAll(/\b(?:rmSync|rmdirSync|removeSync|rimraf(?:Sync)?|rmtree)\s*\([^;]{0,80}?\bresolve\s*\(\s*["'`]([^"'`]+)["'`]/gu))
        if (found[1] !== undefined)
            out.push(found[1]);
    return out;
}
