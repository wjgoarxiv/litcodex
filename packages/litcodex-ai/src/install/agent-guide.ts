// `litcodex install --agent`: the install guide a coding agent reads, and what points at it.
//
// The text is the same in a pipe, a terminal, CI and without colour, and printing it needs no host and writes nothing.
// The README prompts carry the same steps; agent-guide.test.ts holds the guide, the installer's flags, its questions
// and both prompts together.

import { EXTENSION_IDS } from "./extensions-catalogue.js";
import { ICON_FONT, ICON_FONT_FILE } from "./icon-font.js";
import { HELPER_MENU_ROWS, LEAD_MENU_ROWS } from "./install-model-prompt.js";
import { OUTPUT_STYLE_IDS } from "./install-options.js";

/** How an agent runs LitCodex without a global install, in any shell. */
export const RUN = "npx --yes @litfamily/litcodex@latest";
const FLAGS = "--yes --sunset-footer";
export const PREVIEW_LINE = `${RUN} install --dry-run ${FLAGS}`;
export const INSTALL_LINE = `${RUN} install ${FLAGS}`;
/** The whole extension pack, with no question and no terminal: the published-package form of `extensions install --all --yes`. */
export const PACK_LINE = `${RUN} extensions install --all --yes`;
export const PACK_QUESTION = `Extension pack: add ${EXTENSION_IDS.length} skills that make decks, documents, workbooks, figures, web interfaces, covers and films, and 3D scenes, from github.com/wjgoarxiv/wjgoarxiv-skills? Default: no.`;
export const AGENT_POINTER = `Agent? See ${RUN} install --agent.`;
export const AGENT_STOP =
	"You are running inside a Codex agent. This preview is for your user: follow the guide below and install only after their yes.";

/**
 * Codex marks the commands its agent runs (the thread id, and the sandbox kind when one applies). A Codex agent read
 * past the one-line pointer and installed without asking, so a preview run there carries the whole guide instead.
 */
export const inCodexAgent = (env: NodeJS.ProcessEnv): boolean =>
	Boolean(env["CODEX_THREAD_ID"] || env["CODEX_SANDBOX"]);

const route = (row: { readonly model: string; readonly efforts: readonly string[] } | undefined): string =>
	`${row?.model} · ${row?.efforts[0]}`;

const question = (title: string, rest: string) => ({ title, line: `${title}${rest}` });

/** The installer's own questions, in the order its cards ask them; a model and its effort share one line. */
export const INSTALL_QUESTIONS: readonly { readonly title: string; readonly line: string }[] = [
	question(
		"Lead model",
		`: which model plans and reviews? Default: ${route(LEAD_MENU_ROWS[0])}. Another answer: --model <id> --effort <effort>.`,
	),
	question(
		"Helper model",
		`: which model do helper agents use? Default: ${route(HELPER_MENU_ROWS[0])}. Another answer: --subagent-model <id> --subagent-effort <effort>.`,
	),
	question(
		"Output style",
		`: how should replies be worded? Default: the current style stays. Another answer: --style ${OUTPUT_STYLE_IDS.join("|")}.`,
	),
	question(
		"Auto handoff",
		`: at what percent of the context should LIT write a handoff note? Default: 40. Another answer: --auto-handoff <percent|off>; it holds for every project.`,
	),
	question("Ready to install", "? Default: yes. Your user answers this with the yes in step 3."),
	question(
		"LitFamily block",
		": add the short block to the global AGENTS.md? Default: yes. Another answer: --no-agent-file; it holds for one run, so keep it in the preview and in every install line below.",
	),
	question(
		"No-attribution line",
		`: ask the model not to add AI attribution? Default: no. Your user can choose it later with ${RUN} config attribution off.`,
	),
	question(
		"LIT sunset footer",
		": show the live sunset in the Codex footer? Default: yes, with --sunset-footer. Another answer: leave --sunset-footer out.",
	),
];

export const AGENT_GUIDE = `LitCodex install guide for coding agents

If you are a coding agent and your user asked you to install LitCodex, follow these steps. They are written for your user to read too.

LitCodex is a plugin for Codex CLI. It needs Node.js 22 or later and Codex CLI.

1. Preview
   ${PREVIEW_LINE}
   It writes nothing. Show your user what it would change.

2. Ask: your user answers these
   - Keep every default? Default: yes. Then every command below stays as it is printed.
${INSTALL_QUESTIONS.map(({ line }) => `   - ${line}`).join("\n")}
   - ${PACK_QUESTION} No answer, or keeping every default, is a no: install nothing and say nothing more about it. Only an explicit yes adds it, in step 7. The --yes in the install line is not that yes.
   A config.toml that already names a model keeps it; --reconfigure replaces it with the model picked here.
   The icon font: ${ICON_FONT_FILE}, into ~/Library/Fonts on a Mac or ~/.local/share/fonts on Linux (XDG_DATA_HOME moves it). The install and the update add it with no question, only when no icon font is here; on Windows they add none, because Windows Terminal and VS Code draw the round ends themselves. A failed download prints one ICON_FONT line and the install still ends well.
   On screen: the LIT sunset in the Codex footer is off by default and needs Codex 0.172 or later; --sunset-footer turns it on.
   Permissions: --permission-mode <mode> only prints the Codex flags for that mode; it writes no Codex permission setting.
   Add the flags your user picks to the preview and to every install line below, and keep them there.

3. Wait
   Wait for your user's yes. Use only this package; add no other source, except the pack in step 7 after an explicit yes. Do not approve hooks, trust or sign-in for your user.

4. Install
   ${INSTALL_LINE}

5. Update
   Run the install line again, with the same flags. Leave --sunset-footer out if your user has turned the footer off.

6. Check
   ${RUN} doctor
   It must say "All checks passed." The install must print a line that starts with ROUND_ENDS:.
   If a step fails, show your user the lines and stop.

7. Extension pack
   Only if your user gave an explicit yes to the pack in step 2, and only after the install in step 4 has finished:
   ${PACK_LINE}
   It needs git and a network, asks nothing and prints one line for each skill it adds. If it stops, show your user its lines and stop. Rendering 3D scenes needs Blender, which the pack does not install. Without that yes, skip this step.

8. Rounded ends
   Show your user this and ask if both ends are round (the install adds the icon font by itself, so there is nothing to choose):  LIT 
   - Round: nothing more to do.
   - Boxes: the terminal may have been open before the font was added; your user restarts it. If boxes stay, your user can set a full Nerd Font as the terminal's font, or add ${ICON_FONT.family} as its fallback font; Terminal.app has no fallback font setting, so there it takes a full Nerd Font. To turn round ends off, set LITCODEX_HUD_GLYPHS=square.
   - Over SSH or on a phone: leave it as it is.

9. Only your user can
   - restart Codex, so it loads the plugin and the footer
   - approve the LitCodex hooks when Codex asks to review them
   - sign in to Codex
   - trust a project folder or its Git repository when Codex asks
`;
