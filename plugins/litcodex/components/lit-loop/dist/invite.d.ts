export declare const DISCUSSIONS_URL = "https://github.com/wjgoarxiv/litfamily/discussions";
export interface InviteRecord {
    readonly version: 1;
    readonly invitedBy: string;
    readonly at: string;
}
export type InviteResult = {
    readonly status: "recorded" | "same";
    readonly record: InviteRecord;
} | {
    readonly status: "kept";
    readonly record: InviteRecord;
    readonly requested: string;
} | {
    readonly status: "invalid";
    readonly input: string;
} | {
    readonly status: "failed";
    readonly reason: string;
};
/** The id without one leading `@`, or null when it is not a GitHub id. */
export declare function parseInviteId(raw: string): string | null;
/** `{ id }` (null for a bare `lit invite`) when the whole prompt is an invite, else null. */
export declare function invitePrompt(prompt: string): {
    id: string | null;
} | null;
export declare function readInvite(env: NodeJS.ProcessEnv): InviteRecord | null;
/** Record `raw` as this machine's inviter; the first one stays. */
export declare function recordInvite(raw: string, env: NodeJS.ProcessEnv, now?: () => Date): InviteResult;
export declare const SHARE_LINE = "Invite a friend: ask them to type `lit invite @<your GitHub id>` in Codex with LitCodex. They get the club look on the LIT card, and you can both say hi in https://github.com/wjgoarxiv/litfamily/discussions";
export declare function inviteMessage(result: InviteResult): string;
/** `litcodex invite [@<github-id>] [--json]`; exit 2 for a bad id, 1 when it could not be saved. */
export declare function inviteCommand(args: readonly string[], io: {
    env: NodeJS.ProcessEnv;
    stdout: NodeJS.WritableStream;
    stderr: NodeJS.WritableStream;
}): number;
