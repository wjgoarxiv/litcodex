/** Kept in `staticDedup` next to the rule keys, like the shell-awareness key. */
export declare const LIT_SESSION_DEDUP_KEY = "__litcodex_lit_session__";
/** Bundled rules that belong to a lit session, by their path under the rules root. */
export declare const LIT_GATED_BUNDLED_RULES: ReadonlySet<string>;
/** True when the prompt carries a lit trigger token. */
export declare function promptNamesLit(prompt: string): boolean;
