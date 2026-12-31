/** The route block for `prompt`. It reads the prompt and which skills LitCodex ships, and writes nothing. */
export declare function routeWhy(prompt: string): string;
/** `why "<prompt>"`: prints the block; an empty or missing prompt is a usage error. */
export declare function whyCommand(args: readonly string[], io: {
    readonly stdout: NodeJS.WritableStream;
    readonly stderr: NodeJS.WritableStream;
}): number;
