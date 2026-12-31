<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="./docs/assets/cover-motion-still.webp" /><img src="./docs/assets/cover-motion.webp" width="100%" alt="LitFamily motion cover: a terminal in a sunset look. LitCodex's hud card sits at the top with its stage map, task line and lanes, a pixel LITFAMILY wordmark and a striped half-sunk sun fill the middle, the row of eight product names lights CODEX, and a shell prompt with litcodex hud waits at the bottom." /></picture></p>

# LitCodex

**Keep the work lit.**

LitCodex is an add-on for Codex CLI. It makes Codex check its own work before it says "done", and leaves a note
so the next session starts where this one stopped.

<p>
<a href="https://www.npmjs.com/package/@litfamily/litcodex"><img src="https://img.shields.io/npm/v/@litfamily/litcodex?color=FF6337&label=npm" alt="npm version" /></a>
<a href="https://www.npmjs.com/package/@litfamily/litcodex"><img src="https://img.shields.io/npm/dm/@litfamily/litcodex?color=FF6337" alt="npm downloads per month" /></a>
<a href="./LICENSE"><img src="https://img.shields.io/npm/l/@litfamily/litcodex?color=A3E635" alt="MIT license" /></a>
<a href="https://github.com/wjgoarxiv/litcodex/stargazers"><img src="https://img.shields.io/github/stars/wjgoarxiv/litcodex?color=A3E635" alt="GitHub stars" /></a>
</p>

You ask Codex for a feature. It writes the code and says it is finished, and a day later you find the tests never
ran. You open a new session and explain the whole project again.

With LitCodex you add `lit` to the same request. Codex first writes down what "finished" means for this task, adds a
test that fails, makes it pass, and ends by telling you what it checked and what it could not. When you stop, type
`handoff`. Codex saves a note, and the next session reads it and carries on.

[Install](#install) · [Quick start](#quick-start) · [What you see](#what-you-see) · [Skills](./docs/skills.md) · [Reference](./docs/reference.md) · [한국어](./README-Ko-KR.md)

<p><img src="./docs/assets/demo.webp" width="960" alt="A silent loop of one LitCodex request in Codex CLI, in seven captioned steps. The prompt &quot;lit fix the --shout flag so it prints capitals, with a test&quot; makes the hook print the LIT mark and LIT IGNITED · lit-loop, and the LIT footer under the prompt starts its map: work, review, done. litcodex loop create pins one check and the footer counts work 0/1. The new npm test fails first and passes after the fix, node greet.js --shout Ada prints HELLO, ADA!, the evidence and the checkpoint are recorded, and the footer turns green with lit-loop done ✓ beside a small sunset." /></p> <!-- demo-gif -->

The loop above is one small fix from start to finish. You type `lit` and a request, a hook names the route, and the LIT
footer under the prompt follows the work. The first test run fails, the next one passes, and the footer ends on `done ✓`.
The installer asks whether to show the footer, and Enter means yes. With `--yes` it stays off unless you add `--sunset-footer`.

*The footer and the hook text are LitCodex's own output; the Codex chat around them is redrawn.*

## Install

You need Node.js 22 or later and Codex CLI. Run this once, from any folder:

```sh
npm exec --yes --package @litfamily/litcodex@1.1.29 -- litcodex install
```

The installer asks which model leads, which one helps, how replies should read and at what context percent LIT saves a
handoff, then shows what it will write and waits for your Enter. After that come three short questions: a LitFamily block in your global `AGENTS.md`, a line that asks for
no AI attribution in commits, and the sunset footer. At the end it offers the extension pack once. Enter takes the marked
answer each time ([every screen](./docs/install.md)). The models on offer come from your installed Codex, so a new one
needs only a Codex update.

**Then restart Codex and approve the LitCodex hooks when it asks.** Until you do, `lit` does nothing.

Want to look first? This prints every step and writes nothing:

```sh
npm exec --yes --package @litfamily/litcodex@1.1.29 -- litcodex --dry-run install
```

For a short `litcodex` command, run `npm install -g @litfamily/litcodex`, then `litcodex install`. The reference lists
[what the installer writes](./docs/reference.md#what-the-installer-writes), such as the keys it manages in
`~/.codex/config.toml`.

If you would rather have a coding agent do it, paste it the prompt below. It shows you what would change and waits for
your yes.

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

## Quick start

Open Codex in a project and write your request the way you always do. Put `lit` at the start or at the end:

```text
lit fix the date parsing bug in src/dates.js, with a test
```

The reply opens with `🔥 LIT IGNITED · lit-loop 🔥`. When your project has a test command, LitCodex first offers to set the
goal, and you answer `yes` or `no`. Then Codex writes a test that fails, fixes the bug, runs the test again, and tells you
what it checked and what it could not.

To stop a run, type `lit cancel`. When you stop for the day, type `handoff` on its own. Next time, or whenever
you lose the thread, type `lit now` and Codex tells you where things stand and what you have to do. If you forget, Codex is
asked to save a handoff by itself once 40% of the context is full, unless you picked another percent or `off`.

A request without `lit` runs as plain Codex, with LitCodex's short standing rules and its safety hooks. There are two
exceptions. A plain question such as `what's next?` gets the `lit now` answer, and a request that fits an extension you
have installed gives Codex a hint about it.

## What you can type

Most days `lit <task>` is all you need. For a bigger job, go step by step; each step leaves a file the next one reads.

| When you want to… | Type | What you get |
| --- | --- | --- |
| Get a task done and checked | `lit <task>` | A failing test, the fix, the check, and a short report |
| Think before building | `lit plan <task>` | A written plan. Nothing is edited until you answer `yes` |
| Check a plan before or during a run | `lit crucible` | Where the plan would likely break before it starts; `CONTINUE`, `FIX` or `STOP` once work is under way |
| Let a plan run on its own | `yes` to that plan | The whole plan worked through, then one report |
| Clear up a vague idea | `lit deep interview <idea>` | Questions until the goal is clear |
| Have work reviewed | `lit review` | A review from five angles, problems first |
| Research a question | `lit research <question>` | An answer with its sources |
| Stop for now | `handoff` | Decisions and the next step, saved to a file |
| See where things stand | `lit now` | What is done, what is running, and what you do now. In a new session, a card of your recent sessions |

`lit now detail` opens the longer board of all your recent sessions, from anywhere. `lit adhd` is the same as `lit now`.

[All skills, with pictures](./docs/skills.md) · [every command and setting](./docs/reference.md#commands)

## What you see

Every picture here comes from LitCodex's own output, on made-up projects.

**When you start,** the hook answers before the model does. It names the route and shows how far the plan has come.

<p align="center"><img src="./docs/assets/gallery/activation.webp" width="665" alt="A UserPromptSubmit reply for the prompt lit loop make the CSV parser keep commas inside quoted fields: the LIT block mark, the line LIT IGNITED · lit-loop, the stage path with interview and plan ticked and work 2/5 current, and the plan rows below." /></p>

**While it works,** `litcodex hud` in a second window shows the stage, the task, the helpers running beside it and how
full the context is. `litcodex sunset on` puts a smaller card in Codex's own footer.

<p align="center"><img src="./docs/assets/app-card/hud-lanes.webp" width="820" alt="litcodex hud on a dark terminal: a rounded neon frame titled LIT · lit-loop with WORK on the right, the stage map interview, plan, work 2/5, review, done, the task gauge, three child agents in columns, a setting sun over a sea, and the figures ctx 24%, 5h 22%, 1w 54%, git main and the project folder on the bottom edge." /></p>

**When a long run ends,** you get one report: what is done, what is blocked and why, what was skipped, and the line that
puts your files back. The long lines are wrapped and the paths shortened here.

<p align="center"><img src="./docs/assets/gallery/end-report.webp" width="820" alt="End report of a run that does not ask: csv-export ended by itself and nothing waits for an answer; 4 of 5 rows done; row 4, Upload the sample file, is blocked because it needs the storage password; git push origin main was skipped; and the restore command with its --exact option. Lines are wrapped and paths shortened." /></p>

**If you use the [Tern](https://docs.stencil.so/tern) terminal,** it opens Codex in a chat window of its own, without the
LIT card and the footer. The installer notices Tern on macOS, Linux and Windows and asks once whether to put both into each
chat: the card with the stage, the plan and what waits for you above the input, the status line below it. The sidebar lists
your Codex chats and their helpers, the ones that wait for you first, and a click takes you to a chat. If you use WSL in Tern
for Windows and have a Tern inside WSL too, install from WSL: the card then goes into both. By hand, `litcodex tern install` adds the card and
`litcodex tern remove` takes it out ([details](./docs/reference.md#in-the-tern-terminal)).

[More screens](./docs/reference.md#what-you-can-see) · [the card in the Codex app, in a second window and in colour](./docs/reference.md#see-the-lit-card)

## Let it run while you are away

Write a plan with `lit plan <task>` and answer `yes`. LitCodex first saves a copy of your project files, then Codex works
through the plan without asking you anything. It will not push, publish, tag, bump a version, read secrets or write
outside the project, and it commits only when the plan has the line `Run charter: commit on <branch> in <repo>`. The steps
it may not take are skipped and listed in the report, ready for you to run yourself.

If you don't like the result, run the last line of the report to bring the saved files back. The guard reads commands as
text, so a script in your project can still do whatever its author wrote. `codex exec` does not show hook messages, so use
the Codex app or the terminal `codex` if you want to see the report itself.

[How a run works, and the run that asks first](./docs/reference.md#let-a-plan-run-to-the-end) · [automatic handoff at a context percent](./docs/auto-handoff.md)

## Extensions

Slides, Word reports, Excel sheets, figures, web pages, short films and 3D scenes come from 17 extra skills on the
[wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills) shelf. You don't have to set anything up: ask for a deck,
Codex asks once whether to install the skill, and after your `y` it installs it and makes the deck. The seven 3D skills have
no stub here: install them from the offer at the end of `litcodex install`, or with `litcodex extensions install --family 3dscenes`.
Rendering a scene needs Blender, which the pack does not install.

<p align="center"><img src="./docs/assets/gallery/deck-newsroom.webp" width="290" alt="Contact sheet of an eleven-slide Korean newsroom-style deck: a cover with three key figures, an agenda, line and bar charts, a survey page, a table of districts, a timeline, a sources page and a closing summary on a warm white ground with one orange series." /> <img src="./docs/assets/gallery/page-landing.webp" width="290" alt="A neo-brutalism landing page for a ridership briefing service: a yellow-to-lavender hero with a large 1.28M figure and two outlined stat cards at 1440 pixels wide, beside the same hero stacked in one column at 390 pixels wide." /> <img src="./docs/assets/gallery/pid-reactor-feed.webp" width="290" alt="P&ID of a reactor feed train on an A2 sheet with the equipment drawn in its real shapes: feed tank TK-101, pump P-101, heater E-101, stirred reactor R-101, control valves TV-201 and LV-101, relief valve PSV-101, a legend column and a title block." /></p>
<p align="center"><img src="./docs/assets/gallery/lab-rig-render.webp" width="878" alt="Photoreal render of a gas hydrate lab rig: a bench with a syringe pump, a gas chromatograph and a view cell in a glass water bath, a red gas cylinder at one end and a chiller joined to the bath by two black hoses." /></p>
<p align="center"><sub>Pack examples: the P&amp;ID (third picture above) is a reactor feed train, and the 3D render is a lab rig built from its own P&amp;ID with <code>3d-plant</code>.</sub></p>

| Family | What it makes | Skills |
| --- | --- | --- |
| Decks | PowerPoint decks | `lit-pptx` |
| Documents | Word reports, proposals and manuscripts | `lit-docx` |
| Sheets | Excel workbooks with live formulas | `lit-xlsx` |
| Figures | Diagrams, P&IDs and cutaways, plots of data | `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization` |
| Design | Web pages, and a visual check of a finished one | `frontend-ui-ux`, `visual-qa` |
| Video and covers | Short films and README covers | `lit-typographic-motion`, `readme-studio` |
| 3D scenes | Photoreal renders in Blender, 3D models and textures, three.js pages, scene checks, 3D plants from P&IDs | `3d-director`, `3d-build`, `3d-lookdev`, `3d-assets`, `3d-web`, `3d-review`, `3d-plant` |

[Installing by hand, updating and removing them](./docs/reference.md#extensions)

## Check, update, remove

```sh
npm exec --yes --package @litfamily/litcodex@1.1.29 -- litcodex doctor      # is everything in place?
npm exec --yes --package @litfamily/litcodex@1.1.29 -- litcodex update      # get the newest release now
npm exec --yes --package @litfamily/litcodex@1.1.29 -- litcodex uninstall   # take out what LitCodex added
```

A healthy `litcodex doctor` ends in `All checks passed.` When there is a newer release, `update` installs it as a global npm
package, also when you start it with `npm exec`, and from there into Codex. A new version takes effect in the next Codex session. If something looks wrong, start with [troubleshooting](./docs/reference.md#troubleshooting).

## Learn more

| Page | What it covers |
| --- | --- |
| [Reference](./docs/reference.md) | Every command and setting, the LIT card, long runs, extensions, how it works, troubleshooting |
| [Install guide](./docs/install.md) | Every install variant, Windows, each installer screen |
| [Skills](./docs/skills.md) | Every bundled skill with a picture |
| [Automatic handoff](./docs/auto-handoff.md) | Writes the handoff for you at a context percent |
| [Usage reference](./docs/usage.md) | Model configuration, platform limits and recovery |
| [Privacy](./docs/privacy.md), [moving from an older install](./docs/npm-migration.md) | What leaves your machine, and the old package name |
| [Media and brand](./docs/media.md), [release history](./CHANGELOG.md) | The films and the logo, and what changed per version |

## LitFamily

LitCodex is one of eight LitFamily products. Each is made for its own coding agent and works on its own, so install only the
one you use. The [LitFamily page](https://github.com/wjgoarxiv/litfamily) shows them side by side.

<p align="center"><img src="./docs/assets/readme/ascii-readme.svg" width="320" alt="LitCodex ASCII logo" /></p>

If LitCodex saves you from explaining the same project twice, a star helps other Codex users find it.

To contribute, start with the [contributing guide](./CONTRIBUTING.md); questions go to [support](./SUPPORT.md), security
reports follow [security](./SECURITY.md), and the [code of conduct](./CODE_OF_CONDUCT.md) applies to everyone. LitCodex is
released under the [MIT license](./LICENSE). The LitCodex and LitFamily names and art are covered by the
[trademark policy](./TRADEMARK.md).
