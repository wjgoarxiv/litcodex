#!/usr/bin/env node
// The detached child of a session start (icon-font-start.ts): one font install, no output, always exit 0.
import { addIconFont } from "./icon-font.js";
import { codexHomeFrom } from "./live-step.js";
const codexHome = codexHomeFrom(process.env);
if (codexHome !== null) {
    try {
        await addIconFont({ env: process.env, codexHome });
    }
    catch {
        // addIconFont reports its own failures; nothing here is worth a crash
    }
}
