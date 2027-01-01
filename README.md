<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="./docs/assets/cover-motion-still.webp" /><img src="./docs/assets/cover-motion.webp" width="100%" alt="LitFamily motion cover: a terminal in a sunset look. LitCodex's hud card sits at the top with its stage map, task line and lanes, a pixel LITFAMILY wordmark and a striped half-sunk sun fill the middle, the row of eight product names lights CODEX, and a shell prompt with litcodex hud waits at the bottom." /></picture></p>

# LitCodex

**Keep the work lit.**

LitCodex is an add-on for Codex CLI. Put `lit` in front of a request, and Codex tests its own work and tells you what it
checked and what it could not. You can watch it on a live card in a second terminal window.

## Install

```sh
npx @litfamily/litcodex@latest install
```

Run it once, from any terminal. You need Codex CLI, and Node.js 22 or later.

- **Look first:** `npx @litfamily/litcodex@latest --dry-run install` prints every step and writes nothing.
- **Take it out:** `npx @litfamily/litcodex@latest uninstall` removes what LitCodex added to Codex.

**Then do this:**

1. Answer the installer's questions: which model leads, which one helps, how replies should read, and when to save a
   handoff note. Enter takes the marked answer. Nothing is written before you confirm the last of these cards. A few short
   questions follow:
   - Enter means yes for a short LitFamily block in your global `AGENTS.md`, and for a small card in Codex's footer.
   - Enter means **No** for a line that asks Codex to keep AI credits out of your commits, for the pack of extra skills, and
     for the card in the Tern terminal. That last one is asked only when Tern is on your computer.
   - If you have no icon font, the installer adds a small one without asking (macOS and Linux).
2. Restart Codex and approve the LitCodex hooks when it asks. Hooks are the small programs through which LitCodex works
   inside Codex. Until you approve them, `lit` does nothing.
3. Open a project and put `lit` in front of your next request.

[Every screen of the installer](./docs/install.md#what-you-will-see-on-screen) ·
[what it writes, such as its keys in `~/.codex/config.toml`](./docs/reference.md#what-the-installer-writes)

The commands to paste start with `npx`, so they work right away. Where this page uses the short form `litcodex`, write
`npx @litfamily/litcodex@latest` in its place, or run `npm install -g @litfamily/litcodex` and then `litcodex install` once.

You can also hand the job to a coding agent. Paste it the prompt below. It shows you what would change and waits for your yes.

<details>
<summary>Install prompt for a coding agent</summary>

```text
Install LitCodex, a plugin for Codex CLI, on this machine. Follow these steps in order. The command
npx --yes @litfamily/litcodex@latest install --agent prints them too.

Check first that Node.js 22 or later and Codex CLI are installed (node --version, codex --version).
If either is missing, stop and tell me what to install.

1. Preview. Run this, which writes nothing, and show me what it would change:
   npx --yes @litfamily/litcodex@latest install --dry-run --yes --sunset-footer
2. Ask me these questions, or whether to keep every default (the default is yes):
   - Lead model: which model plans and reviews? Default: gpt-6.3-astra · xhigh.
     Another answer: --model <id> --effort <effort>.
   - Helper model: which model do helper agents use? Default: gpt-6-luna · max.
     Another answer: --subagent-model <id> --subagent-effort <effort>.
   - Output style: how should replies be worded? Default: the current style stays.
     Another answer: --style off|asd-ste100|asd-ste100-ko|eli5|eli5-ko.
   - Auto handoff: at what percent of the context should LIT write a handoff note? Default: 40.
     Another answer: --auto-handoff <percent|off>; it holds for every project.
   - Ready to install? Default: yes. I answer this with my yes in step 3.
   - LitFamily block: add the short block to the global AGENTS.md? Default: yes. Another answer:
     --no-agent-file; it holds for one run, so keep it in the preview and in every install line below.
   - No-attribution line: ask the model not to add AI attribution? Default: no. I can choose it later
     with npx --yes @litfamily/litcodex@latest config attribution off.
   - LIT sunset footer: show the live sunset in the Codex footer? Default: yes, with --sunset-footer.
     Another answer: leave --sunset-footer out.
   - Extension pack: add 17 skills that make decks, documents, workbooks, figures, web interfaces, covers
     and films, and 3D scenes, from github.com/wjgoarxiv/wjgoarxiv-skills? Default: no. No answer, or
     keeping every default, is a no: install nothing and say nothing more about it. Only an explicit yes
     adds it, in step 7. The --yes in the install line is not that yes.
   A config.toml that already names a model keeps it; --reconfigure replaces it with the model picked here.
   The icon font: SymbolsNerdFontMono-Regular.ttf, into ~/Library/Fonts on a Mac or ~/.local/share/fonts
   on Linux (XDG_DATA_HOME moves it). The install and the update add it with no question, only when no
   icon font is here; on Windows they add none, because Windows Terminal and VS Code draw the round ends
   themselves. A failed download prints one ICON_FONT line and the install still ends well.
   On screen: the LIT sunset in the Codex footer is off by default and needs Codex 0.172 or later;
   --sunset-footer turns it on.
   Permissions: --permission-mode <mode> only prints the Codex flags for that mode; it writes no Codex
   permission setting.
   Add the flags I pick to the preview and to every install line below, and keep them there.
3. Wait for my yes. Use only this package; add no other source, except the pack in step 7 after an
   explicit yes. Do not approve hooks, trust or sign-in for me.
4. Install:
   npx --yes @litfamily/litcodex@latest install --yes --sunset-footer
5. Update, whenever I ask for it: run the install line again, with the same flags. Leave
   --sunset-footer out if I have turned the footer off.
6. Check:
   npx --yes @litfamily/litcodex@latest doctor
   It must say "All checks passed." The install must print a line that starts with ROUND_ENDS:.
   If a step fails, show me the lines and stop.
7. Extension pack. Only if I gave an explicit yes to it in step 2, and only after the install in step 4
   has finished, run this. It needs git and a network, asks nothing and prints one line for each skill
   it adds. If it stops, show me its lines and stop. Rendering 3D scenes needs Blender, which the pack
   does not install. Without that yes, skip this step:
   npx --yes @litfamily/litcodex@latest extensions install --all --yes
8. Rounded ends. Show me this and ask if both ends are round (the install adds the icon font by itself, so there is nothing to choose):  LIT 
   - Round: nothing more to do.
   - Boxes: the terminal may have been open before the font was added; I restart it. If boxes stay, I can
     set a full Nerd Font as the terminal's font, or add Symbols Nerd Font Mono as its fallback font;
     Terminal.app has no fallback font setting, so there it takes a full Nerd Font. To turn round ends off,
     set LITCODEX_HUD_GLYPHS=square.
   - Over SSH or on a phone: leave it as it is.
9. Remind me of what only I can do: restart Codex, so it loads the plugin and the footer;
   approve the LitCodex hooks when Codex asks to review them; sign in to Codex; trust a project folder
   or its Git repository when Codex asks.
```

</details>

<p>
<a href="https://www.npmjs.com/package/@litfamily/litcodex"><img src="https://img.shields.io/npm/v/@litfamily/litcodex?color=FF6337&label=npm" alt="npm version" /></a>
<a href="https://www.npmjs.com/package/@litfamily/litcodex"><img src="https://img.shields.io/npm/dm/@litfamily/litcodex?color=FF6337" alt="npm downloads per month" /></a>
<a href="./LICENSE"><img src="https://img.shields.io/npm/l/@litfamily/litcodex?color=A3E635" alt="MIT license" /></a>
<a href="https://github.com/wjgoarxiv/litcodex/stargazers"><img src="https://img.shields.io/github/stars/wjgoarxiv/litcodex?color=A3E635" alt="GitHub stars" /></a>
</p>

<p><a href="#install">Install</a> · <a href="#what-you-see">What you see</a> · <a href="#quick-start">Quick start</a> · <a href="./docs/skills.md">Skills</a> · <a href="./docs/reference.md">Reference</a> · <a href="./README-Ko-KR.md">한국어</a></p>

## What you see

**Before.** You ask Codex to keep the commas inside quoted CSV fields. It writes the code and says it is finished. A day
later you find that the tests never ran.

**With `lit`.** You send the same request with one word in front. LitCodex answers first and names the way of
working. When a plan is under way, it also shows how far the plan has come. Here two of five steps are done:

<p align="center"><img src="./docs/assets/gallery/activation.webp" width="665" alt="The answer to the prompt lit loop make the CSV parser keep commas inside quoted fields: the LIT block mark, the line LIT IGNITED · lit-loop, the stages with interview and plan ticked and work 2/5 current, and the rows of the plan below." /></p>

If your project has a test command, LitCodex first asks whether "the tests pass and this is done" should be the goal. You
answer `yes` or `no`. Then Codex writes a test that fails, changes the code, and runs the test again.

In a second terminal window, the LIT card follows the work: the stage, the next task, and the helpers beside Codex, which the
card calls lanes.

<p align="center"><img src="./docs/assets/app-card/hud-lanes.webp" width="820" alt="litcodex hud on a dark terminal: a rounded neon frame titled LIT · lit-loop with WORK on the right, the stage map interview, plan, work 2/5, review, done, the task gauge, three helpers in columns, a setting sun over a sea, and the figures ctx 24%, 5h 22%, 1w 54%, git main and the project folder on the bottom edge." /></p>

Here is one whole request, from the first word to the end:

<p align="center"><img src="./docs/assets/demo.webp" width="960" alt="A silent loop of one LitCodex request in Codex CLI, in seven captioned steps. The prompt &quot;lit fix the --shout flag so it prints capitals, with a test&quot; makes the hook print the LIT mark and LIT IGNITED · lit-loop, and the LIT footer under the prompt starts its map: work, review, done. litcodex loop create pins one check and the footer counts work 0/1. The new npm test fails first and passes after the fix, node greet.js --shout Ada prints HELLO, ADA!, the evidence and the checkpoint are recorded, and the footer turns green with lit-loop done ✓ beside a small sunset." /></p> <!-- demo-gif -->

<p align="center"><sub>The film shows an earlier release. The LIT text and the card in the footer are LitCodex's own output; the Codex chat around them is redrawn. The pictures on this page come from made-up projects.</sub></p>

## Quick start

Open Codex in a project and write your request the way you always do, with `lit` at the start or at the end:

```text
lit keep commas in quoted CSV fields
```

The reply opens with `🔥 LIT IGNITED · lit-loop 🔥` and ends with a short report. Most days this is all you need. These are the
other words worth knowing:

| Type this | What you get |
| --- | --- |
| `lit plan <task>` | A written plan. Nothing is edited until you answer `yes` |
| `lit review` | A review from five angles, problems first |
| `lit research <question>` | An answer with its sources |
| `handoff` | Decisions and the next step, saved to a file |
| `lit now` | What is done, what is running, and what you do now |
| `lit cancel` | The run stops |

Without `lit`, Codex works as usual. Only LitCodex's short standing rules and its safety hooks stay on. There are two
exceptions. A plain question such as `what's next?` gets the `lit now` answer, and a request that fits an extension you have
installed gives Codex a hint about it.

[Every word you can type](./docs/reference.md#in-the-codex-composer) · [every command and setting](./docs/reference.md#cli-commands)

## What it is good at

### Watch it from a second window

You give Codex a long job and turn to something else. Later you want to know one thing: is it still working, or does it wait
for you? Open a second terminal window, in any folder, and run:

```sh
npx @litfamily/litcodex@latest hud
```

The card finds the Codex session where LIT was active last. When you work in another one, it moves there. It shows the
stage, the next task, the helpers and how full the context is. When Codex waits for you, the frame turns amber and says
`YOUR TURN`:

<p align="center"><img src="./docs/assets/gallery/hud-turn.webp" width="820" alt="The card while Codex waits: an amber frame with YOUR TURN in the corner, interview and plan ticked, work 2/5, the next task Handle escaped quotes inside a quoted field, and an amber sun." /></p>

The card only reads, so you can close it at any time with Ctrl-C. The frame needs a dark terminal with full colour, at least
40 columns wide. Anywhere else you get the same facts as plain lines. It is tested on macOS. Terminals on Linux and Windows
are not tested yet.

The card can also stand in other places:

- **In Codex's own footer,** as a smaller card. The installer asks about it, and `litcodex sunset on` turns it on later. It
  needs Codex 0.172 or later.
- **Under Codex, in the same window.** `litcodex run` starts Codex and keeps the card below it.
- **In the Codex desktop app,** as a card in the thread. It needs the app's MCP Apps feature, which OpenAI still lists as under
  development.

[Each place, step by step](./docs/reference.md#see-the-lit-card)

### Let it run while you are away

Type `lit plan <task>`, read the plan, and answer `yes`. LitCodex saves a copy of your project files, and Codex works through
the plan row by row. LitCodex asks you nothing on the way. It does not let Codex push, publish, tag, raise a version, read
secrets or write outside the project. Such a step is left out and written down for you.

At the end you get one report: what is done, what is blocked and why, what was left out, and the command that puts your files
back. Paste that command into a terminal if you do not like the result.

<p align="center"><img src="./docs/assets/gallery/end-report.webp" width="820" alt="End report of a run that does not ask: csv-export ended by itself and nothing waits for an answer; 4 of 5 rows done; row 4, Upload the sample file, is blocked because it needs the storage password; git push origin main was skipped; and the restore command with its --exact option. Lines are wrapped and paths shortened." /></p>

Three things to know before you walk away. Codex's own permission questions still appear, and one of them can hold the run
until you answer. The saved copy needs Git; without it, LitCodex holds risky steps for your answer at the end. The run commits
only when the plan has the line `Run charter: commit on <branch> in <repo>`.
[How a run works](./docs/reference.md#let-a-plan-run-to-the-end)

### Stop today, go on tomorrow

Type `handoff` on its own before you stop. Codex writes the decisions and the next step to a file and tells you where it is. In
the next session, ask Codex to read that file, and you do not have to explain the project again. If you lost the thread, type
`lit now`.

LitCodex also does this when a long chat fills up. The automatic handoff note is on from the start: once 40% of the context is
used, Codex saves the note and asks you to run `/compact`. The chat then goes on from the note. You can pick another
percentage or `off`, at install or later ([automatic handoff](./docs/auto-handoff.md)).

### Pick from the models your Codex has

The installer takes its list of models and efforts from the Codex on your computer. When a new model comes out, update Codex and
pick it. A model you have already set in Codex stays until you change it ([models](./docs/usage.md)).

## It also does this

- **Finds the weak spots of a plan.** `lit crucible` says where a plan is likely to break. Once work is under way, it answers
  `CONTINUE`, `FIX` or `STOP`.
- **Clears up a vague idea.** `lit deep interview <idea>` asks questions until the goal is clear.
- **Brings its own helpers.** They share the work beside Codex: planning, testing, reviewing, research and Korean prose.
- **Shows all your sessions.** `lit now detail` puts the recent ones on one board.

[All skills, with pictures](./docs/skills.md)

### Extensions

17 extra skills make files, pictures and 3D scenes. They come from
[wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills). Ask for a slide deck, and Codex asks once whether to install the
skill. After your `y` it installs it and makes the deck.

<p align="center"><img src="./docs/assets/gallery/deck-newsroom.webp" width="270" alt="Contact sheet of an eleven-slide Korean newsroom-style deck: a cover with three key figures, an agenda, line and bar charts, a survey page, a table of districts, a timeline, a sources page and a closing summary on a warm white ground with one orange series." /> <img src="./docs/assets/gallery/page-landing.webp" width="270" alt="A neo-brutalism landing page for a ridership briefing service: a yellow-to-lavender hero with a large 1.28M figure and two outlined stat cards at 1440 pixels wide, beside the same hero stacked in one column at 390 pixels wide." /> <img src="./docs/assets/gallery/pid-reactor-feed.webp" width="270" alt="P&ID of a reactor feed train on an A2 sheet with the equipment drawn in its real shapes: feed tank TK-101, pump P-101, heater E-101, stirred reactor R-101, control valves TV-201 and LV-101, relief valve PSV-101, a legend column and a title block." /></p>

| What it makes | Skills |
| --- | --- |
| PowerPoint decks | `lit-pptx` |
| Word reports, proposals and manuscripts | `lit-docx` |
| Excel workbooks with live formulas | `lit-xlsx` |
| Diagrams, plant drawings (P&IDs) and plots of data | `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization` |
| Web pages, and a visual check of a finished one | `frontend-ui-ux`, `visual-qa` |
| Short films and README covers | `lit-typographic-motion`, `readme-studio` |
| 3D models, scenes, web scenes and plants | `3d-director`, `3d-build`, `3d-lookdev`, `3d-assets`, `3d-web`, `3d-review`, `3d-plant` |

Codex does not offer the seven 3D skills by itself. Say yes to the skill pack at install, or run
`npx @litfamily/litcodex@latest extensions install --family 3dscenes`. Rendering needs Blender, which you install yourself.
[Installing by hand, updating, removing](./docs/reference.md#extensions)

<p align="center"><img src="./docs/assets/gallery/lab-rig-render.webp" width="820" alt="Photoreal render of a gas hydrate lab rig: a bench with a syringe pump, a gas chromatograph and a view cell in a glass water bath, a red gas cylinder at one end and a chiller joined to the bath by two black hoses." /><br /><sub>A lab rig, built from its own plant drawing with <code>3d-plant</code>.</sub></p>

### If you use the Tern terminal

[Tern](https://docs.stencil.so/tern) is a terminal that opens `codex` in a chat window of its own. The LIT card does not show there
by itself. LitCodex can put it into that chat, but only after your yes:

```sh
npx @litfamily/litcodex@latest tern install
```

The card then stands above the input, and a status line below it. The sidebar lists your Codex chats and their helpers. The
chats that wait for you come first, and a click takes you there. `tern remove` takes all of it out again.
[The card in Tern, and with WSL](./docs/reference.md#in-the-tern-terminal)

<p align="center"><img src="./docs/assets/gallery/tern-window.webp" width="820" alt="LitCodex in the Tern app, dark: on the left three Codex chats and under them the LIT list with 1 for you, where Add a photo to the Jeju post asks Which one should come first?, Add a search by ingredient is finished and Check the phone number stands at 3/6; on the right Codex has written a test file, and below it stand the LIT picture, the card with work 3/6 and the next task Send the baker a message, the input and the status line." /><br /><sub>Three Codex chats in Tern. The answers come from a stand-in model on the same computer.</sub></p>

## Limits

- **Codex can still be wrong.** LitCodex makes it test and report. Read the report before you rely on the work.
- **The stop before a push is no sandbox.** While Codex works through a plan alone, a guard reads each command as text. A
  script in your project can still do whatever its author wrote.
- **The saved copy leaves some files out:** files over 5 MB, `node_modules`, `.env` files and keys.
- **`codex exec` shows no hook messages.** Use the terminal `codex` or the Codex app if you want to see the card and the report.
- **It updates itself.** Once you have approved the hooks, LitCodex asks the npm registry about once a day for a new release. It
  installs the new release as a global npm package, and from there into Codex. Set `LITCODEX_NO_UPDATE_CHECK=1` to turn that off
  ([privacy](./docs/privacy.md)).

## Check, update, remove

```sh
npx @litfamily/litcodex@latest doctor
```

`doctor` checks that everything is in place and ends in `All checks passed.` To get a new release now, run
`npx @litfamily/litcodex@latest update`. It takes effect in your next Codex session. To take LitCodex out, run
`npx @litfamily/litcodex@latest uninstall`. The `.litcodex/` folders in your projects hold your own records, so `uninstall`
leaves them there. If something looks wrong, start with [troubleshooting](./docs/reference.md#troubleshooting).

## Learn more

| Page | What it covers |
| --- | --- |
| [Reference](./docs/reference.md) | Every command and setting, the LIT card, long runs, extensions, troubleshooting |
| [Install guide](./docs/install.md) | Every install option, Windows, each installer screen |
| [Skills](./docs/skills.md) | One row and one picture per skill |
| [Automatic handoff](./docs/auto-handoff.md) | The note that saves itself when a chat fills up |
| [Usage reference](./docs/usage.md) | Models, platform limits and recovery |
| [Privacy](./docs/privacy.md), [moving from an older install](./docs/npm-migration.md) | What leaves your computer, and the old package name |
| [Media and brand](./docs/media.md), [release history](./CHANGELOG.md) | The films and the logo, and what changed per version |

## LitFamily

LitCodex is one of eight. Each LitFamily product is made for its own coding agent and works on its own, so install only the one
you use. The [LitFamily page](https://github.com/wjgoarxiv/litfamily) shows them side by side.

<p align="center"><img src="./docs/assets/readme/ascii-readme.svg" width="320" alt="LitCodex ASCII logo" /></p>

If LitCodex saves you from explaining the same project twice, a star on GitHub helps other Codex users find it.

To contribute, start with the [contributing guide](./CONTRIBUTING.md); questions go to [support](./SUPPORT.md), security
reports follow [security](./SECURITY.md), and the [code of conduct](./CODE_OF_CONDUCT.md) applies to everyone. LitCodex is
released under the [MIT license](./LICENSE). It is an independent project, not made by or affiliated with OpenAI.
The LitCodex and LitFamily names and art are covered by the [trademark policy](./TRADEMARK.md).
