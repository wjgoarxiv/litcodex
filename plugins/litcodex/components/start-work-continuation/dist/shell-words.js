/**
 * A shell reader for the zero-touch shape rules: it turns one command into steps of decoded words, the way a POSIX
 * shell would read them. Quotes are removed, adjacent pieces join (`'git pu'sh` is `git push`), an ANSI-C `$'...'`
 * piece is decoded (and ends at its first NUL), a backslash before a character drops, and a here-doc, here-string,
 * redirect or substitution is kept apart from the words. A variable reference stays in the word as a marker so a later
 * known assignment can fill it in; anything the reader cannot know (`$(...)`, backticks, `${x:-y}`, `${!x}`) is the
 * unknown marker. It never expands, never touches the file system, and never throws.
 */
/** Opens and closes a variable-reference marker inside `Tok.text`. */
export const REF_OPEN = "\u0001";
export const REF_CLOSE = "\u0002";
/** A part the reader cannot know: a command substitution, a backtick, a parameter expansion with an operator. */
export const UNKNOWN = "\u0003";
const ANSI_PLAIN = {
    a: "\u0007",
    b: "\b",
    e: "\u001b",
    E: "\u001b",
    f: "\f",
    n: "\n",
    r: "\r",
    t: "\t",
    v: "\v",
    "\\": "\\",
    "'": "'",
    '"': '"',
    "?": "?",
};
/** The text of an ANSI-C `$'...'` body. The shell ends the string at the first NUL it decodes. */
export function decodeAnsiC(body) {
    let out = "";
    for (let i = 0; i < body.length; i += 1) {
        const c = body[i] ?? "";
        if (c !== "\\") {
            out += c;
            continue;
        }
        const next = body[i + 1] ?? "";
        const hex = /^x([0-9A-Fa-f]{1,2})/u.exec(body.slice(i + 1, i + 4));
        const wide = /^[uU]([0-9A-Fa-f]{1,8})/u.exec(body.slice(i + 1, i + 10));
        const octal = /^([0-7]{1,3})/u.exec(body.slice(i + 1, i + 4));
        let piece;
        if (hex?.[1] !== undefined) {
            piece = String.fromCharCode(Number.parseInt(hex[1], 16));
            i += hex[0].length;
        }
        else if (wide?.[1] !== undefined && (next === "u" || next === "U")) {
            const point = Number.parseInt(wide[1].slice(0, next === "u" ? 4 : 8), 16);
            piece = point <= 0x10ffff ? String.fromCodePoint(point) : "";
            i += 1 + Math.min(wide[1].length, next === "u" ? 4 : 8);
        }
        else if (octal?.[1] !== undefined) {
            piece = String.fromCharCode(Number.parseInt(octal[1], 8) & 0xff);
            i += octal[1].length;
        }
        else if (next === "c" && body[i + 2] !== undefined) {
            piece = String.fromCharCode((body[i + 2] ?? "").charCodeAt(0) & 0x1f);
            i += 2;
        }
        else {
            piece = ANSI_PLAIN[next] ?? `\\${next}`;
            i += 1;
        }
        if (piece === "\u0000")
            break;
        out += piece;
    }
    return out;
}
/** The text a word shows a person or a nested read: markers turned back into `$name` and `$(…)`. */
export function showText(text) {
    return text
        .replace(new RegExp(`${REF_OPEN}([^${REF_CLOSE}]*)${REF_CLOSE}`, "gu"), "$$$1")
        .replaceAll(UNKNOWN, "$(…)");
}
/** The names of the variables a word refers to. */
export function refsOf(text) {
    return [...text.matchAll(new RegExp(`${REF_OPEN}([^${REF_CLOSE}]*)${REF_CLOSE}`, "gu"))].map((found) => found[1] ?? "");
}
export const isOpen = (text) => text.includes(REF_OPEN) || text.includes(UNKNOWN);
const NAME = /^[A-Za-z_][A-Za-z0-9_]*/u;
/** The index of the `)` that closes the `(` before `from` (quotes and nesting followed), or -1. */
function closeParen(text, from) {
    let depth = 1;
    for (let i = from; i < text.length; i += 1) {
        const c = text[i] ?? "";
        if (c === "\\")
            i += 1;
        else if (c === "'") {
            const end = text.indexOf("'", i + 1);
            if (end < 0)
                return -1;
            i = end;
        }
        else if (c === '"') {
            for (i += 1; i < text.length && text[i] !== '"'; i += 1)
                if (text[i] === "\\")
                    i += 1;
        }
        else if (c === "(")
            depth += 1;
        else if (c === ")") {
            depth -= 1;
            if (depth === 0)
                return i;
        }
    }
    return -1;
}
export function lex(command) {
    const steps = [];
    const subs = [];
    let words = [];
    let inFiles = [];
    let outFiles = [];
    let procSubs = [];
    let heredoc = null;
    let herestring = null;
    let before = "";
    let text = "";
    let started = false;
    let glob = false;
    let split = false;
    let bad = null;
    let redirect = null;
    const pending = [];
    const endWord = () => {
        if (!started)
            return;
        const tok = { text, glob, split };
        if (redirect === "in")
            inFiles.push(tok);
        else if (redirect === "out")
            outFiles.push(tok);
        else if (redirect === "herestring")
            herestring = tok;
        else
            words.push(tok);
        redirect = null;
        text = "";
        started = false;
        glob = false;
        split = false;
    };
    const endStep = (op) => {
        endWord();
        const ended = words.length > 0 || outFiles.length > 0 || inFiles.length > 0 || heredoc !== null || herestring !== null;
        if (ended) {
            steps.push({ words, before, heredoc, herestring, inFiles, outFiles, procSubs });
        }
        words = [];
        inFiles = [];
        outFiles = [];
        procSubs = [];
        heredoc = null;
        herestring = null;
        // A newline after an operator (`ls |`, `a &&`) goes on with the same list.
        if (op !== "\n" || ended || before === "")
            before = op;
    };
    const addSub = (inner) => {
        subs.push(inner);
        text += UNKNOWN;
        started = true;
    };
    const ref = (name) => {
        text += `${REF_OPEN}${name}${REF_CLOSE}`;
        started = true;
    };
    for (let i = 0; i < command.length; i += 1) {
        const c = command[i] ?? "";
        const two = command.slice(i, i + 2);
        if (c === "\\") {
            if (command[i + 1] === "\n") {
                i += 1;
                continue;
            }
            text += command[i + 1] ?? "";
            started = true;
            i += 1;
            continue;
        }
        if (c === "'") {
            const end = command.indexOf("'", i + 1);
            if (end < 0) {
                bad = "the quotes do not pair";
                break;
            }
            text += command.slice(i + 1, end);
            started = true;
            i = end;
            continue;
        }
        if (c === "$" && command[i + 1] === "'") {
            let end = i + 2;
            while (end < command.length && command[end] !== "'")
                end += command[end] === "\\" ? 2 : 1;
            if (end >= command.length) {
                bad = "the quotes do not pair";
                break;
            }
            text += decodeAnsiC(command.slice(i + 2, end));
            started = true;
            i = end;
            continue;
        }
        if (c === '"' || (c === "$" && command[i + 1] === '"')) {
            if (c === "$")
                i += 1;
            started = true;
            let closed = false;
            for (i += 1; i < command.length; i += 1) {
                const d = command[i] ?? "";
                if (d === '"') {
                    closed = true;
                    break;
                }
                if (d === "\\") {
                    const e = command[i + 1] ?? "";
                    if (e === "\n") {
                        i += 1;
                        continue;
                    }
                    if ('$`"\\'.includes(e))
                        text += e;
                    else
                        text += `\\${e}`;
                    i += 1;
                    continue;
                }
                if (d === "`") {
                    const end = command.indexOf("`", i + 1);
                    if (end < 0)
                        break;
                    addSub(command.slice(i + 1, end));
                    i = end;
                    continue;
                }
                if (d === "$") {
                    const after = command[i + 1] ?? "";
                    if (after === "(") {
                        const end = closeParen(command, i + 2);
                        if (end < 0)
                            break;
                        addSub(command.slice(i + 2, end));
                        i = end;
                        continue;
                    }
                    if (after === "{") {
                        const end = command.indexOf("}", i + 2);
                        if (end < 0)
                            break;
                        const inner = command.slice(i + 2, end);
                        if (/^[A-Za-z_][A-Za-z0-9_]*$/u.test(inner))
                            ref(inner);
                        else {
                            text += UNKNOWN;
                            // `${!name}` and `${(P)name}` read another variable by its value.
                            if (/^(?:!|\(P\))[A-Za-z_][A-Za-z0-9_]*$/u.test(inner))
                                text += `${REF_OPEN}!${inner}${REF_CLOSE}`;
                            // An operator form still names its variable (`${GH_TOKEN:0:9}`, `${#GH_TOKEN}`): keep
                            // the name readable so a secret name is seen, without letting a known value fill it in.
                            else if (/^#?[A-Za-z_][A-Za-z0-9_]*/u.test(inner))
                                ref(inner);
                        }
                        i = end;
                        continue;
                    }
                    const name = NAME.exec(command.slice(i + 1))?.[0];
                    if (name !== undefined) {
                        ref(name);
                        i += name.length;
                        continue;
                    }
                    if (/[0-9@*#?!$-]/u.test(after)) {
                        text += `$${after}`;
                        i += 1;
                        continue;
                    }
                }
                text += d;
            }
            if (!closed) {
                bad = "the quotes do not pair";
                break;
            }
            continue;
        }
        if (c === "`") {
            const end = command.indexOf("`", i + 1);
            if (end < 0) {
                bad = "a backtick does not close";
                break;
            }
            addSub(command.slice(i + 1, end));
            i = end;
            continue;
        }
        if (c === "$") {
            const after = command[i + 1] ?? "";
            if (after === "(") {
                const arith = command[i + 2] === "(";
                const end = closeParen(command, i + 2);
                if (end < 0) {
                    bad = "a substitution does not close";
                    break;
                }
                if (arith) {
                    text += UNKNOWN;
                    started = true;
                }
                else
                    addSub(command.slice(i + 2, end));
                i = end;
                continue;
            }
            if (after === "{") {
                const end = command.indexOf("}", i + 2);
                if (end < 0) {
                    bad = "a parameter expansion does not close";
                    break;
                }
                const inner = command.slice(i + 2, end);
                if (/^[A-Za-z_][A-Za-z0-9_]*$/u.test(inner)) {
                    ref(inner);
                    split = true;
                }
                else {
                    text += UNKNOWN;
                    // `${!name}` and `${(P)name}` read another variable by its value.
                    if (/^(?:!|\(P\))[A-Za-z_][A-Za-z0-9_]*$/u.test(inner))
                        text += `${REF_OPEN}!${inner}${REF_CLOSE}`;
                    // An operator form still names its variable; keep the name readable (see the quoted form).
                    else if (/^#?[A-Za-z_][A-Za-z0-9_]*/u.test(inner))
                        ref(inner);
                    started = true;
                }
                i = end;
                continue;
            }
            const name = NAME.exec(command.slice(i + 1))?.[0];
            if (name !== undefined) {
                ref(name);
                split = true;
                i += name.length;
                continue;
            }
            if (/[0-9@*#?!$-]/u.test(after)) {
                text += `$${after}`;
                started = true;
                i += 1;
                continue;
            }
            text += "$";
            started = true;
            continue;
        }
        if ((two === "<(" || two === ">(") && !started) {
            const end = closeParen(command, i + 2);
            if (end < 0) {
                bad = "a substitution does not close";
                break;
            }
            const inner = command.slice(i + 2, end);
            subs.push(inner);
            procSubs.push(inner);
            text += UNKNOWN;
            started = true;
            i = end;
            continue;
        }
        if (c === " " || c === "\t") {
            endWord();
            continue;
        }
        if (c === "#" && !started) {
            const end = command.indexOf("\n", i);
            if (end < 0)
                break;
            i = end - 1;
            continue;
        }
        if (c === "\n") {
            endStep("\n");
            // Here-doc bodies start on the next line.
            if (pending.length > 0) {
                const lines = command.slice(i + 1).split("\n");
                let used = 0;
                for (const item of pending.splice(0)) {
                    const body = [];
                    while (used < lines.length) {
                        const line = lines[used] ?? "";
                        used += 1;
                        if ((item.dash ? line.replace(/^\t+/u, "") : line) === item.delim)
                            break;
                        body.push(line);
                    }
                    const target = steps[item.at];
                    if (target !== undefined)
                        steps[item.at] = { ...target, heredoc: { body: body.join("\n"), quoted: item.quoted } };
                }
                i += lines.slice(0, used).join("\n").length + 1;
            }
            continue;
        }
        if (c === ";" || c === "&" || c === "|" || c === "(" || c === ")") {
            if (c === "&" && (command[i + 1] === ">" || (command[i - 1] === ">" && started))) {
                // `&>` redirects both streams; `>&` is handled with `>`.
                if (command[i + 1] === ">") {
                    endWord();
                    redirect = "out";
                    i += command[i + 2] === ">" ? 2 : 1;
                }
                continue;
            }
            const op = two === "&&" || two === "||" || two === "|&" || two === ";;" ? two : c;
            endStep(c === "(" || c === ")" ? ";" : op);
            if (op.length === 2)
                i += 1;
            continue;
        }
        if (c === "<" || c === ">") {
            // A file descriptor number right before the operator belongs to it.
            if (started && /^\d+$/u.test(text) && !glob) {
                text = "";
                started = false;
            }
            else
                endWord();
            if (two === "<<" && command[i + 2] === "<") {
                redirect = "herestring";
                i += 2;
                continue;
            }
            if (two === "<<") {
                const dash = command[i + 2] === "-";
                let at = i + (dash ? 3 : 2);
                while (command[at] === " " || command[at] === "\t")
                    at += 1;
                let delim = "";
                let quoted = false;
                for (; at < command.length && !/[\s;&|()<>]/u.test(command[at] ?? ""); at += 1) {
                    const d = command[at] ?? "";
                    if (d === "'" || d === '"') {
                        quoted = true;
                        continue;
                    }
                    if (d === "\\") {
                        quoted = true;
                        continue;
                    }
                    delim += d;
                }
                // The step this here-doc feeds is the one being read now; it is pushed at the next newline or separator.
                pending.push({ delim, dash, quoted, at: steps.length });
                i = at - 1;
                continue;
            }
            if (two === ">&" || two === "<&") {
                // `2>&1` and `>&2` duplicate a descriptor; a word after `>&` is a file, which `&>` covers.
                const target = /^\d+|^-/u.exec(command.slice(i + 2));
                if (target !== null) {
                    i += 1 + target[0].length;
                    continue;
                }
                redirect = c === ">" ? "out" : "in";
                i += 1;
                continue;
            }
            redirect = c === "<" ? "in" : "out";
            if (two === ">>" || two === ">|")
                i += 1;
            continue;
        }
        if (c === "*" || c === "?" || c === "[")
            glob = true;
        text += c;
        started = true;
    }
    endStep("");
    return { steps, subs, bad };
}
