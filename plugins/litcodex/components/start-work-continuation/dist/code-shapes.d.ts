export type Lang = "py" | "js" | "perl" | "ruby" | "php" | "lua" | "r" | "osa" | "awk" | "swift" | "go" | "sh" | "other";
/** A variable or key name that may hold a credential. */
export declare const SECRET_NAME: RegExp;
export declare const langOfProgram: (program: string) => Lang;
export declare const langOfFile: (path: string) => Lang | null;
/** The code starts a process, evaluates text as code, or loads a module by a computed name. */
export declare function startsPrograms(code: string, lang: Lang): boolean;
/**
 * The code with plain string constructions folded: `'a' + 'b'`, `['a', 'b'].join('')`, `chr(46)`. A secret name or
 * path built that way (`'.e' + 'nv'`, `getattr(o, 'envi' + 'ron')`) then reads as the words it spells.
 */
export declare function joinedLiterals(code: string): string;
/**
 * A reason the code reads the environment beyond one literal, non-secret name: the whole environment, a secret name,
 * or a name computed at run time (which the guard cannot see).
 */
export declare function envReadReason(rawCode: string): string | null;
/**
 * A string in the code names a secret file (`.env`, a key, a credential file), as typed or built from pieces
 * (`'.e' + 'nv'`, `glob.glob('.e*')`).
 */
export declare function secretPathIn(rawCode: string, cwd: string, env: NodeJS.ProcessEnv): string | null;
/** The code enumerates a folder and reads the files it finds: every file there, secrets included. */
export declare function dirReadReason(rawCode: string): string | null;
/**
 * The first path the code writes outside the project (or to a protected path), as a literal, a home-relative
 * construction (`homedir() + '/.zshrc'`, `expanduser('~/x')`) or a folded concatenation. Writes to a temp folder
 * count as inside: they hold no project or secret state by construction.
 */
export declare function writeOutsideReason(rawCode: string, cwd: string, env: NodeJS.ProcessEnv, project: string, roots: readonly string[]): string | null;
/** The first literal path a recursive-removal call in the code names (`rmtree("x")`, `rmSync("x", {recursive})`). */
export declare function removedTrees(rawCode: string): string[];
