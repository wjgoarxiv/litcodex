/** After a hook of a chat in a Tern pane: write what the card shows, when it changed. Never throws. */
export declare function recordTernPane(event: unknown, env: NodeJS.ProcessEnv, now?: number): void;
/** Before a tool of a LIT thread runs: name it on the card, without reading anything else, so the tool is not held up. */
export declare function recordTernTool(event: unknown, tool: string, env: NodeJS.ProcessEnv, now?: number): void;
/** A helper takes a tool of its own; the same one again is news only now and then. */
export declare function recordTernHelperTool(event: unknown, tool: string, env: NodeJS.ProcessEnv, now?: number): void;
/** A helper began or ended: its rows change even while the chat only waits for it. */
export declare function recordTernHelpers(event: unknown, kind: "start" | "stop", env: NodeJS.ProcessEnv, now?: number): void;
