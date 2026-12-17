/** The largest single core. */
export declare const CORE_MAX_BYTES = 900;
/** The largest inlined set of cores, all companions together. */
export declare const CORES_MAX_BYTES = 2400;
export declare const SKILL_CORES: Readonly<Record<string, string>>;
/** The ids among `ids` that have a core, in order. */
export declare function coredIds(ids: readonly string[]): string[];
/** The inlined cores for a plan's companions, in plan order, within the total byte budget. */
export declare function coresFor(ids: readonly string[]): string[];
