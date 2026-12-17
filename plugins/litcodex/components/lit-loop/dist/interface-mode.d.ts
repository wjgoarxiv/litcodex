export type InterfaceMode = "build" | "polish" | "audit" | "harden";
export declare const INTERFACE_NOUN: RegExp;
/** The mode of an interface request, or null when the prompt names no interface. */
export declare function interfaceMode(prompt: string): InterfaceMode | null;
export declare function interfaceModeLine(mode: InterfaceMode): string;
/** UserPromptSubmit: keep this prompt's audit mode for the PreToolUse check, or clear an earlier one. Never throws. */
export declare function recordInterfaceMode(cwd: string, sessionId: string, prompt: string): void;
/** PreToolUse: the refusal for a file edit in an audit turn, else null. */
export declare function auditEditRefusal(cwd: string, sessionId: string, tool: string): string | null;
