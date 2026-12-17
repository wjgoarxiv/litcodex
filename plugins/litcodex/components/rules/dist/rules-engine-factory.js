import { readFileSync } from "node:fs";
import { configFromEnvironment } from "./config.js";
import { LIT_SESSION_DEDUP_KEY } from "./lit-session.js";
import { createEngine } from "./rules/engine.js";
import { findRuleCandidates } from "./rules/finder.js";
import { findProjectRoot } from "./rules/project-root.js";
export function createRulesEngine(options, config = configFromEnvironment(options.env)) {
    const platform = options.platform ?? process.platform;
    // Candidates are found after the session state was hydrated, so the lit marker read here is the session's own.
    const engine = createEngine(config, {
        findCandidates: (finderOptions) => findRuleCandidates({
            ...finderOptions,
            platform,
            litSession: engine.state.staticDedup.has(LIT_SESSION_DEDUP_KEY),
        }),
        findProjectRoot,
        readFile: (path) => {
            try {
                return readFileSync(path, "utf8");
            }
            catch {
                return null;
            }
        },
    });
    return engine;
}
