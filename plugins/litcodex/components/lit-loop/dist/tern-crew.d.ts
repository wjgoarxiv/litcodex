export interface CrewMember {
    readonly id: string;
    readonly name: string;
    /** Its type, such as `explorer`; null for the default one. */
    readonly kind: string | null;
    readonly task: string | null;
    readonly state: "running" | "back";
    readonly at: number;
    /** When it was last heard of. */
    readonly seen: number;
    readonly tool: string | null;
}
/** The helpers of a pane file; anything that is not a list is none. */
export declare function crewOf(value: unknown): readonly CrewMember[];
export declare function isAtWork(one: CrewMember, now: number): boolean;
/** The crew after a hook of one of its helpers, or null when that hook told nothing new. */
export declare function changedCrew(crew: readonly CrewMember[], event: Readonly<Record<string, unknown>>, what: "start" | "stop" | {
    readonly tool: string;
}, now: number): readonly CrewMember[] | null;
