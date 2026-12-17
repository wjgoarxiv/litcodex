import { type Engine } from "./rules/engine.js";
interface RulesEngineFactoryOptions {
    env?: NodeJS.ProcessEnv;
    platform?: NodeJS.Platform;
}
export declare function createRulesEngine(options: RulesEngineFactoryOptions, config?: import("./rules/types.js").PiRulesConfig): Engine;
export {};
