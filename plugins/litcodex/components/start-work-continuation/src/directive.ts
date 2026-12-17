import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const START_WORK_CONTINUATION_DIRECTIVE: string = readFileSync(
	new URL("../directive.md", import.meta.url),
	"utf8",
).replace("{{START_WORK_SKILL}}", () => fileURLToPath(new URL("../../../skills/start-work/SKILL.md", import.meta.url)));
