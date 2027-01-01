# LitCodex reference

[README](../README.md) · [한국어](./reference-Ko-KR.md)

Everything the [README](../README.md) says in short is here in full. For the installer's screens see the
[install guide](./install.md), and for model configuration and recovery the [usage reference](./usage.md).

## Contents

- [Who it is for](#who-it-is-for)
- [Two ways to use it](#two-ways-to-use-it)
- [Install](#install)
  - [What the installer writes](#what-the-installer-writes)
  - [Let a coding agent install it](#let-a-coding-agent-install-it)
- [Start with lit](#start-with-lit)
  - [Make one small thing](#make-one-small-thing)
- [What you get](#what-you-get)
  - [Also in the box](#also-in-the-box)
- [Extensions](#extensions)
- [What you can see](#what-you-can-see)
  - [The card, while a plan runs](#the-card-while-a-plan-runs)
  - [Inside Codex itself](#inside-codex-itself)
  - [A long run that goes on by itself](#a-long-run-that-goes-on-by-itself)
  - [After a break](#after-a-break)
  - [Made with the extension pack](#made-with-the-extension-pack)
- [Let LitCodex save the handoff for you](#let-litcodex-save-the-handoff-for-you)
- [See the LIT card](#see-the-lit-card)
  - [In the Codex app](#in-the-codex-app)
  - [In a second window](#in-a-second-window)
  - [In colour](#in-colour)
  - [In the Codex footer](#in-the-codex-footer)
  - [Under Codex in one terminal](#under-codex-in-one-terminal)
- [How it works](#how-it-works)
- [Let a plan run to the end](#let-a-plan-run-to-the-end)
  - [The run that does not ask](#the-run-that-does-not-ask)
  - [The run that asks](#the-run-that-asks)
  - [In both runs](#in-both-runs)
- [Commands](#commands)
  - [In the Codex composer](#in-the-codex-composer)
  - [CLI commands](#cli-commands)
  - [Settings](#settings)
- [Skills and helpers, on their own](#skills-and-helpers-on-their-own)
- [Where your work is kept](#where-your-work-is-kept)
- [Check the install](#check-the-install)
- [Update and uninstall](#update-and-uninstall)
- [Troubleshooting](#troubleshooting)
- [For contributors](#for-contributors)

## Who it is for

LitCodex is built for people whose Codex CLI work outlasts one sitting: a feature that takes a few days, a refactor you
want planned before anyone edits, research you need with sources, or a report or deck that has to end up as a real file.
It brings more than forty skills for planning, code review, research, debugging, Word and PowerPoint files, and English or
Korean prose, all running inside Codex on your machine with your own sign-in and models.

## Two ways to use it

**The easy way.** Write your request as usual and put `lit` at the start or at the end:

```text
fix the date parsing bug in src/dates.js lit
```

Codex sets the goal, writes a failing test, fixes the bug, checks the result and tells you what it checked.
Most tasks need nothing more.

Either end works the same way. With `lit` at the end, the words before it are the request, so in a project with a
test command the hook first asks `Set goal for this lit-loop: /goal <condition>? (yes / no)` with those words in the
condition, exactly as it would for `lit fix the date parsing bug`. A trailing `lit-loop` or `litwork` picks the same
mode as a leading one. `lit continue` on its own carries on the current work and asks nothing.

**The full workflow.** For a bigger job, go one step at a time. Each step hands its result to the next, and you can
skip any step you do not need.

| Step | Type | What happens |
| --- | --- | --- |
| 1. Explore | `lit brainstorm <question>` | Many options, scored and cut to a short list you pick from |
| 2. Clarify | `lit deep interview <idea>` | Codex asks questions until the goal is clear |
| 3. Plan | `lit-crucible <approach>` or `lit plan <task>` | Crucible attacks the approach first and hands what survives to lit-plan; lit-plan writes the steps and waits for your yes. Once a plan is saved, `lit crucible` names its likely failure points before the start and answers `CONTINUE`, `FIX` or `STOP` while work is under way |
| 4. Build | `yes` to the plan, or `lit <task>` | Codex works through it with tests and checks |
| 5. Review | `lit review` | A review in five lanes, findings first |
| 6. Hand off | `handoff` | The decisions and the next step, saved to a file |

Install with one line, restart Codex, and approve the LitCodex hooks when Codex asks
([Install](#install) has the details):

```sh
npm exec --yes --package @litfamily/litcodex@1.1.32 -- litcodex install
```

## Install

You need Node.js 22 or later and Codex CLI. Run from any folder:

```sh
npm exec --yes --package @litfamily/litcodex@1.1.32 -- litcodex install
```

The installer asks which model leads, which model helps, and which output style you like; Enter keeps the recommended
models and your current output style. It then shows the route it will write and waits for one more Enter. Only then
does it register the plugin, its hooks and its agent roles, changing only the keys it manages in `~/.codex/config.toml`.
After that it asks about the LitFamily block, the no-attribution line and the sunset footer, and at the end it offers the
extension pack once, with No as the default.

In a terminal each question is a small card. Move with the arrow keys or type a number, press Enter to answer, and stop
with Ctrl+C. An answered card folds to one line. `NO_COLOR` keeps the cards and drops the color. Pipes, CI, `--yes`,
`TERM=dumb` and windows smaller than 40 by 12 keep the plain prompts and plain output.

A receipt that says `Status Ready for Codex` means the doctor check has already passed.

The installer, `litcodex doctor` and `litcodex --help` open with the synthwave LIT mark, a small pixel scene sized to
your terminal's width. With colour off (`NO_COLOR`, `CI` or `--dry-run`) it is drawn in plain block characters. When
the output is not a terminal, or the terminal has no UTF-8 (`TERM=dumb` or a non-UTF-8 locale), you get one plain
`LIT · codex cli` line instead, and `--json` prints no mark at all. The mark never shows up in hook output or in
anything the model reads.

| You want | Run | What changes |
| --- | --- | --- |
| The plan first | `npm exec --yes --package @litfamily/litcodex@1.1.32 -- litcodex --dry-run install` | Prints every step and writes nothing |
| The defaults, no questions | Add `--yes` after `install` | Keeps the defaults without asking |
| `litcodex` on your `PATH` | `npm install -g @litfamily/litcodex`, then `litcodex install` | Prints the install line and downloads nothing |

A global install prints that install line and downloads nothing. npm hides this output by default, so the line may not
appear; `LITCODEX_POSTINSTALL_SKIP=1` turns it off. The [install guide](./install.md#a-global-command) has the details.

> Without a global install, use `npm exec --yes --package @litfamily/litcodex@1.1.32 -- litcodex <command>`, such as `npm exec --yes --package @litfamily/litcodex@1.1.32 -- litcodex doctor`.

The [install guide](./install.md) also covers trying LitCodex in a home of its own, Windows, and pictures of
every screen the installer shows. Coming from the old unscoped package (`litcodex-ai`)? The
[migration guide](./npm-migration.md) covers the move.

The installer also offers a short LitFamily block for your global `~/.codex/AGENTS.md`, the file Codex reads at the
start of every session. You can turn the block on or off later, and the same goes for a no-attribution request inside it.

<details>
<summary>The global AGENTS.md block and commit attribution</summary>

The block only sets the ground rules: where plans, handoffs and run state live, and that nothing is pushed or called
done without the checks.

- **Interactive install:** asks once and writes it on a yes.
- **`install --yes`:** writes it without asking.
- **Quiet install without `--yes`:** only tells you how to add it later.
- **`--no-agent-file`:** skips it for that run.

The switch stays yours afterwards:

```sh
litcodex config agentFile off   # remove the block and keep it off
litcodex config agentFile on    # write it back
```

Codex adds its own `Co-authored-by` trailer and pull request line from an account setting in your ChatGPT settings
(Codex describes the account's Git section in its [developer settings](https://learn.chatgpt.com/docs/developer-settings)),
so LitCodex cannot switch it off from `config.toml`. What it can do is ask the model: `litcodex config attribution off`
adds one line to the block (do not add `Co-Authored-By` lines or other AI attribution to commits or pull requests),
and `litcodex config attribution keep` takes it out again.

That line is a request and carries no guarantee, and `config.toml` is never touched. The default is `keep`: an
interactive install asks once (default no), `install --yes` changes nothing, and `uninstall` returns it to `keep`.

```sh
litcodex config attribution off    # add the request line to the block
litcodex config attribution keep   # take it out
```

`litcodex doctor` reports the block as its `agent file:` row and the choice as `attribution:`. In a repo, `lit-init`
already writes project `AGENTS.md` files; `litcodex agent-file project --dir <path>` adds the matching project block to one.

</details>

### What the installer writes

Once you confirm the route, the installer works in this order:

| Step | Where it writes |
| --- | --- |
| Adds the LitCodex marketplace | `$CODEX_HOME/marketplaces/litcodex/` |
| Installs the plugin `litcodex@litcodex` | `$CODEX_HOME/plugins/cache/litcodex/` |
| Registers the hooks bundled with the plugin | 28 hook commands on 9 Codex events |
| Adds thirteen agent roles next to your own | `~/.codex/agents/litcodex-*.toml`; existing files stay |
| Changes the keys it manages | `~/.codex/config.toml` |
| Runs doctor | Nothing; the receipt ends in `Status Ready for Codex` |

It asks separately about the global `AGENTS.md` block. `$CODEX_HOME` is `~/.codex` unless you moved it.

> [!NOTE]
> Nothing happens on a `lit` prompt until Codex has asked you to review the LitCodex hooks and you have approved them,
> so restart Codex after the install and answer that review.

The installer leaves these alone: your extension copies under `~/.codex/skills/`, the rest of your
`config.toml`, and the Git attribution setting that lives in your ChatGPT account.

### Let a coding agent install it

The prompt to paste into a coding agent is in the [README](../README.md#install). The agent checks what you have, shows
you the plan and waits for your yes before it changes anything. `litcodex install --agent` prints the same steps.

## Start with lit

Open Codex in your project. The first time, Codex asks you to review the LitCodex hooks; approve them.
Then type:

```text
lit add input validation to the signup form
```

The hook answers before the model does: a five-row LIT mark appears, sent by the `UserPromptSubmit` hook as plain
text, and the reply opens with `🔥 **LIT IGNITED · <discipline>** 🔥`. From there the request runs in the work loop
(`<lit-loop-mode>` internally): a goal, its checks, and evidence recorded as each check passes. Under the mark sits a
small LIT card, so you can see at a glance how far the work has come:

```text
✓ interview ── ✓ plan ── ● work 3/7 ── ○ review ── ○ done
✓ Render the map
▸ Show the map in the terminal
· Write the docs
```

<details>
<summary>How to read the card</summary>

The first row is the map. Read left to right, that is the interview, the plan, the work with its finished plan tasks,
review and done. A finished stage carries ✓, the one at work ●, a stage left part way ◐ and a later one ○.

When open rows of the plan have a `BLOCKED:` or `IMPOSSIBLE:` note, the card in colour, in the desktop app, in `litcodex
hud` and in Tern says how many beside the count, such as `3/22 · 18 blocked`. A narrow card leaves that out first.

Below it are up to three rows of the plan or the lit-loop goals: the last one finished, the open one and the next. The
card is drawn from what the project has actually saved, so a stage with nothing behind it is left out. Research has a
map of its own (decomposition, waves, verification, synthesis) that resumes from the research journal in progress, or
starts at decomposition when there is none.

When a LIT turn ends, the Stop hook says so in plain words, such as
`🔥 LIT · lit-loop · turn done · next: Write the docs`. When the map or the checklist moved since the last card, both
follow below it, and the next task is named there. A turn that ends with a question to you says `your turn · answer the question above`, and a blocked one says
`blocked · needs your help above`. When every open row of the plan is blocked, it says `your turn · every row left is blocked`. If `lit start work` reaches a checkpoint and keeps going in the same turn, it says
`3/7 tasks done · continuing with: Write the docs`. The card is plain text by default, because the Codex desktop app
and IDE show colour codes in hook text as raw characters.

</details>

LitCodex listens for `lit` as a word of its own. Words that merely contain the letters, such as `split`,
`literal` or `litmus`, pass through untouched, and so does `lit` inside a code span or a code block.
Slash commands are left alone as well, with two exceptions: `/litresearch` starts research, and `/$litcodex:<skill>`, which the `/` menu of Tern writes, calls that skill.
A prompt without `lit` starts no workflow, loads no skill steps and calls no helpers. Only the short always-on rules and the safety hooks apply to it, with [two exceptions](#in-both-runs): a plain question about where things stand, and a request that fits an installed extension.
To see which route a prompt would take and why, run `litcodex why "lit fix the flaky test"`: it prints the route,
the rule that chose it and the runner-up, and writes nothing.

Two words are exact-only routes that work only when they are the whole message. Send exact bare `handoff` before you
leave a session, and LitCodex writes a continuation packet for the next one. Send exact bare
`lit-scientific-visualization` when you want publication plots; it switches to plotting mode
(`<lit-scientific-visualization-mode>`) and installs no Python packages.

### Make one small thing

For a first run you can judge yourself, try this in an empty folder:

```text
lit build a single-file HTML task list in this folder. Do not install dependencies.
Check adding and completing a task, and record anything you could not verify.
```

When it finishes, look at three things: the page itself (open it and add a task), the checks that actually ran, and
what is still open. `lit now` says where the work stands and what you have to do. Send `handoff` on its own before you
close the session, and in the next one ask Codex to read that packet and the project goals first.

## What you get

- **Work that finishes for real.** A goal completes only once every check has passing evidence, and anything Codex
  could not verify is written down where you will see it.
- **A plan before the edits.** `lit plan` writes numbered steps and success criteria into `.litcodex/plans/` and edits
  nothing else; `lit start work <plan-name>` then runs the approved plan. It saves a restore point first and asks you
  nothing while it works.
- **Reviews that can say no.** `lit review` runs five separate reviews of a plan or a finished change, and any one of
  them can hold back approval.
- **Research with sources.** `lit research` gathers evidence in parallel and writes a cited synthesis that keeps facts,
  hypotheses and open questions apart.
- **Word and PowerPoint files.** The `lit-docx` and `lit-pptx` [extensions](#extensions) pick a design direction for
  your material and build an editable file with its Markdown source next to it.
- **Cleaner prose, in English or Korean.** `$litcodex:lit-humanizer` rewrites stiff model writing while keeping facts
  and hedges, and its hook stops a few clear drafting tells before a file is written.

<details>
<summary>Prompts to try, and what each feature does in detail</summary>

| Feature | Try | In detail |
| --- | --- | --- |
| Work that finishes | `lit fix the flaky login test and show me the run that proves it` | `lit` turns the request into a goal with checks |
| A plan first | `lit plan move the settings page to the new form library` | Once you approve it, `lit start work <plan-name>` runs each step through five gates (re-read, automated checks, manual QA, adversarial QA, cleanup) and finishes only after all five review lanes pass |
| Research | `lit research which Node 22 OAuth libraries support PKCE, with sources` | Evidence is gathered in parallel |
| Word and PowerPoint | `lit turn notes.md into a ten-slide deck for the Monday review` | Ask with `lit`; the matching skill reads your material, picks a design direction and names it with two alternatives |

</details>

### Also in the box

Every skill can be picked in the Codex skill picker or mentioned by name, such as `$litcodex:debugging`.
A prompt that starts with such a name, or has a typed `lit` after or right before it, lights the LIT picture and the card
with that skill. A name in quotes, brackets or code lights nothing. Codex loads the skill itself. LitCodex adds a short
workflow summary only for a typed `lit` beside a skill with a `lit` workflow, such as `lit-plan`, and for Start Work and
a few other names, such as `wikify`.
[The skills page](./skills.md) has a picture and a one-line description for each.

| For | Skills |
| --- | --- |
| Code | `debugging`, `refactor`, `lit-code`, `lit-commit`, `lit-burnoff`, `lit-burnoff-file`, `structural-search`, `lsp-setup`, `lit-init` |
| Planning and teams | `deep-interview`, `lit-brainstorm`, `lit-crucible`, `litgoal`, `litwork`, `lit-team` |
| Research and knowledge | `autoresearch`, `autoconference`, `wikify`, `lit-fetch`, `coding-session-audit`, `lit-comprehend`, `lit-hijack`, `lit-adhd` |
| Screens, figures and film | `frontend-ui-ux`, `visual-qa`, `browser-drive`, `readme-studio`, `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization`, `lit-typographic-motion` |
| Keeping LitCodex healthy | `litcodex-doctor`, `litcodex-report-bug`, `litcodex-contribute-bug-fix` |
| Running on their own | `rules`, `lsp` and `comment-checker`: project rules on each prompt, LSP and comment checks after edits |

Apart from `browser-drive`, the screens, figures and film skills are now [extensions](#extensions), like `lit-docx`,
`lit-pptx` and `lit-xlsx`.

## Extensions

LitCodex carries the LitFamily core: the `lit` loop, plans, reviews, research, handoffs and the rest of the workflow.
That core is complete and works on its own.

The 17 skills that make files and 3D scenes (decks, documents, spreadsheets, figures, design, video and covers, and 3D scenes) are LitFamily extensions.
They moved to the extension shelf, [wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills), a separate
collection of content skills; install the ones you use alongside LitCodex to get the full LitFamily experience.

Until you copy one in, its name still works here as a short stub. `$litcodex:lit-pptx` and the other stubs say what the
skill makes and where it went, and when you ask for one that is missing, Codex asks one short question, y or n. On a yes
it runs the install for you and carries on with your request; on a no it installs nothing and does not ask again that
session. The seven 3D skills have no stub, so nothing here names them until you install them. At the end of
`litcodex install` and `litcodex update`, a terminal gets one `[y/N]` offer of the whole pack, or only of what you do not
have yet (Enter is No, a No is remembered, and `--yes` is not consent to it). Rendering a 3D scene needs Blender, which the
pack does not install. A coding agent that installs LitCodex asks you about the pack as one more question, with No as the
default, and adds it only after your explicit yes.

Each extension is a folder that goes into Codex's own skills folder, and LitCodex can put it there for you. In a terminal,
`install`, `update` and `remove` show their plan and ask `Install now? [y/N]` (Update now, Remove now); Enter is No. Without
a terminal, and with `--yes`, `--json`, `--dry-run` or CI set, nothing is asked: a command only prints its plan until you
add `--yes`:

```bash
litcodex extensions list
litcodex extensions install lit-docx --yes
litcodex extensions install --family figures --yes
litcodex extensions check
litcodex extensions update --yes
```

<details>
<summary>The 17 extensions, and what each extensions command does</summary>

The 17 by family: `lit-pptx` (decks), `lit-docx` (documents), `lit-xlsx` (sheets), `lit-diagram-drawer`, `lit-schematic` and
`lit-scientific-visualization` (figures), `frontend-ui-ux` and `visual-qa` (design), `lit-typographic-motion` and
`readme-studio` (video and covers), and `3d-director`, `3d-build`, `3d-lookdev`, `3d-assets`, `3d-web`, `3d-review` and
`3d-plant` (3D scenes, `--family 3dscenes`).

| Command | What it does |
| --- | --- |
| `list` | Shows which of the 17 are installed, which folders are yours (they have no receipt), and any same-name skill elsewhere that Codex would also list |
| `install` | Does what the four manual lines below do; stops when a same-name skill sits in `~/.agents/skills` or the project's skill folders, because LitCodex never touches those |
| `update` | Fetches its clone of the shelf again and reinstalls whatever changed |
| `remove <id>` | Moves an installed copy to the backups and refuses a folder you made yourself |
| `check` | Changes nothing and prints a fix line for each problem it finds |
| `prune-backups` | Lists the backups with their sizes and deletes them only with `--yes` |

When nothing blocks it, `install` moves an old copy whole to `~/.codex/extension-backups/<date-time>/`, copies a fresh
one and leaves a receipt. Without `--from <path to your clone>` it keeps its own small clone of the shelf, holding
only the Codex editions, in `~/.cache/litcodex/extensions-src`, so the first install needs `git` and a network
connection. `litcodex doctor` prints a one-line summary of the same check.

</details>

<details>
<summary>Install an extension by hand (four lines)</summary>

To do the same by hand, clone the shelf once, then run four lines from your project folder, with your clone path in
place of the placeholder. For `lit-docx`:

```bash
git clone https://github.com/wjgoarxiv/wjgoarxiv-skills
cx="${CODEX_HOME:-$HOME/.codex}"; p="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"; for d in "$cx/skills" "$HOME/.agents/skills" "$p/.agents/skills" "$p/.codex/skills"; do [ -e "$d/lit-docx" ] && echo "found: $d/lit-docx"; done; echo "check done"
cx="${CODEX_HOME:-$HOME/.codex}"; if [ -e "$cx/skills/lit-docx" ]; then b="$cx/extension-backups/$(date +%Y%m%d-%H%M%S)"; mkdir -p "$b" && [ ! -e "$b/lit-docx" ] && mv "$cx/skills/lit-docx" "$b/lit-docx" && echo "moved aside: $b/lit-docx"; fi
cx="${CODEX_HOME:-$HOME/.codex}"; if [ -e "$cx/skills/lit-docx" ]; then echo "stopped: $cx/skills/lit-docx still exists"; else mkdir -p "$cx/skills" && cp -R "<path to your wjgoarxiv-skills clone>/variants/litcodex/lit-docx" "$cx/skills/lit-docx"; fi
cx="${CODEX_HOME:-$HOME/.codex}"; [ -f "$cx/skills/lit-docx/SKILL.md" ] && printf '{"id":"lit-docx","source":"%s","variant":"litcodex","installed_at":"%s"}\n' "<path to your wjgoarxiv-skills clone>/variants/litcodex/lit-docx" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$cx/skills/lit-docx/.litfamily-extension.json"
```

| Line | What it does |
| --- | --- |
| 1 | Looks for a `lit-docx` folder in every place Codex reads skills from: `~/.codex/skills`, `~/.agents/skills`, and the project's `.agents/skills` and `.codex/skills` |
| 2 | Moves your old copy in `~/.codex/skills` whole to `~/.codex/extension-backups/<date-time>/lit-docx`, where Codex does not look |
| 3 | Copies into the now-empty folder and stops if the folder is still there, so a copy never lands inside an old one |
| 4 | Leaves a small receipt, `.litfamily-extension.json`, inside the installed folder |

If the first line finds a copy anywhere other than `~/.codex/skills`, Codex would list both, so move that folder out
yourself. To update, pull the clone and run the four lines again. To remove an extension, run only the second line.

</details>

Start a new Codex session afterwards. `litcodex install` and upgrades never write `~/.codex/skills/`, so your copies stay.

<details>
<summary>What an upgrade tells you, keeps and leaves behind</summary>

LitCodex says this once when it installs or upgrades, and once more in the first Codex session after that. If you
added or changed files inside its skill folders, an upgrade first saves them to `~/.codex/litcodex-backups/<date>/`
and the install output names that folder.

Versions up to 1.0.38 kept office and film runtimes in `~/.cache/litcodex/office` and
`~/.cache/litcodex/motion-runtime`. LitCodex no longer uses them, so you can delete them if you do not install the
extensions.

</details>

## What you can see

LitCodex writes no documents for you. What it draws is the work itself: where a run stands, what it is waiting for and
what it will not do without you. Every picture below is the
product's own output from a throwaway project, captured from the checkout and drawn as a terminal window.

### The card, while a plan runs

`litcodex hud` keeps the LIT card in a second window. The stage path shows work 2/5 in a pill, the next task is named,
a Bash step ticks along, and the sunset sits under the path.

<p align="center"><img src="./assets/gallery/hud-midrun.webp" width="900" alt="The LIT card from litcodex hud in a terminal window: LIT · lit-loop with WORK on the right, the stage path interview and plan ticked, work 2/5 in a pill, review and done still open, the line task 2/5 with the next task Handle escaped quotes inside a quoted field and a running Bash step, a skills line naming lit-loop, a striped sunset, and ~/project with 1s ago along the bottom edge." /></p>

When a turn ends on a question the same card turns amber and says YOUR TURN; when the plan is finished it turns green
and says DONE.

<p align="center"><img src="./assets/gallery/hud-turn.webp" width="900" alt="The LIT card in amber: YOUR TURN on the right, the stage path stopped at work 2/5, task 2/5 with the next task Handle escaped quotes inside a quoted field, last Bash and the turn length 0:01, a skills line naming lit-loop, and a sunset over ~/project." /></p>

<p align="center"><img src="./assets/gallery/hud-done.webp" width="900" alt="The LIT card in green: DONE on the right, the stages interview, plan, work and done ticked with review dashed, task 5/5, last Bash, a skills line naming lit-loop, and stars over the sunset." /></p>

### Inside Codex itself

With `litcodex sunset on`, Codex draws the sunset in its own footer: the LIT pill and the sun, beside
the status items you already chose.

<p align="center"><img src="./assets/gallery/footer-wide.webp" width="900" alt="The Codex footer drawn by LitCodex at rest: a pixel sunset on the left, the LIT pill with ready, and the status items local-lab, ctx 100% left, project and the Codex CLI version 0.178.0." /></p>

`lit loop <goal>` opens with the LIT mark, the ignition line and the card
with the plan's own rows. At every Stop the card says what is left: rows still open, or a question that is yours.

<p align="center"><img src="./assets/gallery/activation.webp" width="665" alt="A UserPromptSubmit reply for the prompt lit loop make the CSV parser keep commas inside quoted fields: the LIT block mark, the line LIT IGNITED · lit-loop, the stage path with interview and plan ticked and work 2/5 current, and the plan rows below." /></p>

<p align="center"><img src="./assets/gallery/stop-continue.webp" width="638" alt="A Stop reply with the small LIT card: lit-loop, 2/5 tasks done, and continuing with: Handle escaped quotes inside a quoted field." /></p>

<p align="center"><img src="./assets/gallery/turn-stop.webp" width="638" alt="A Stop reply in plain text: LIT · lit-loop · your turn · answer the question above, all 5 tasks done, the stage path at work 5/5, and the plan rows ticked." /></p>

### A long run that goes on by itself

`lit start work` keeps going on its own. When you start a plan with it, LitCodex first saves a copy of your project, then
runs every local step and skips only the few it must never take for you: a push, a publish, a tag, a version bump and
the like. The skipped steps come back at the end in one report, together with the command that puts the project back as
it was. When every row is ticked and the plan's own check passes, the run closes itself.
[Let a plan run to the end](#let-a-plan-run-to-the-end) has the details.

The three pictures below show the asking run, the one `litcodex config autonomy ask` gives you. It parks those steps
instead of skipping them, and the whole list comes back at the end in one inbox with the answers that settle it.

<p align="center"><img src="./assets/gallery/guard-ping.webp" width="638" alt="Three PreToolUse replies, one per line: LIT parked (tier X) git tag v0.3.1, LIT parked (tier X) npm publish --access public, and LIT parked (tier X) git push origin main --tags, each with type `lit approve x` or `lit deny` when the run asks." /></p>

<p align="center"><img src="./assets/gallery/inbox.webp" width="900" alt="The end-of-run inbox from the Stop hook: the run needs your answer, the three parked steps newest first — git push origin main --tags, npm publish --access public, git tag v0.3.1 — and the answers lit approve x, lit deny, lit clear, and lit pause or lit resume." /></p>

<p align="center"><img src="./assets/gallery/done.webp" width="900" alt="The Stop reply at the end of a work turn: LIT · lit-loop · turn done · all 5 tasks done, the stage path at work 5/5, and the plan rows ticked, including Run the full test suite." /></p>

### Where things stand

`lit now` says where things stand. In a session that has work, it shows each stage, what is happening, and what you have
to do, which may be nothing. In a new session it shows the card of your recent sessions. You can also just ask, without
`lit`: "What should I do now?" gets the same answer when it is the whole message. It only reads, so running work goes on
and a question waiting for your answer stays open.

### After a break

Open a new session and type `lit now`. The card answers in about six lines: what to do now, where to do it, and why.
`lit adhd` is the same as `lit now`, so the picture below, which has the older word, shows the same card.

<p align="center"><img src="./assets/gallery/adhd-verdict-en.webp" width="900" alt="The lit adhd card for the prompt lit adhd --en in a terminal window: Since 07:31, 1 finished and 1 waiting on you; Do now: in payments-api, answer: Should the cap be 30s or 60s?; Type: nothing, do it in payments-api; Why: that session waits for your answer, if not, that session keeps waiting; Read 2/2 sessions." /></p>

`lit now detail` opens the longer view, from any session: what to do now first, an at-a-glance count, milestones, what was done
lately, what is still to do and reminders, then a card for each session and one boxed next step.

<p align="center"><img src="./assets/gallery/adhd-brief.webp" width="720" alt="The lit now detail board in a terminal window: a Do this now line, an at-a-glance count, milestones, done lately and still to do, reminders, the Done so far, Doing now and Next lines, two session cards (one running, one waiting on you), and a boxed recommended next step." /></p>

The stage path is also one line for a host status line command: `litcodex statusline`.

<p align="center"><img src="./assets/gallery/statusline.webp" width="900" alt="One line from litcodex statusline: the LIT flame, lit-loop, the stage path interview, plan, work 2/5, review and done, and Bash 0:00." /></p>

### Made with the extension pack

These four files were made with skills from the extension pack, [wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills):
a deck, a landing page, a P&ID and a 3D render, all with example data. [Extensions](#extensions) shows how to add the pack.

<p align="center"><img src="./assets/gallery/deck-newsroom.webp" width="290" alt="Contact sheet of an eleven-slide Korean newsroom-style deck: a cover with three key figures, an agenda, line and bar charts, a survey page, a table of districts, a timeline, a sources page and a closing summary on a warm white ground with one orange series." /> <img src="./assets/gallery/page-landing.webp" width="290" alt="A neo-brutalism landing page for a ridership briefing service: a yellow-to-lavender hero with a large 1.28M figure and two outlined stat cards at 1440 pixels wide, beside the same hero stacked in one column at 390 pixels wide." /> <img src="./assets/gallery/pid-reactor-feed.webp" width="290" alt="P&ID of a reactor feed train on an A2 sheet with the equipment drawn in its real shapes: feed tank TK-101, pump P-101, heater E-101, stirred reactor R-101, control valves TV-201 and LV-101, relief valve PSV-101, a legend column and a title block." /></p>
<p align="center"><img src="./assets/gallery/lab-rig-render.webp" width="878" alt="Photoreal render of a gas hydrate lab rig: a bench with a syringe pump, a gas chromatograph and a view cell in a glass water bath, a red gas cylinder at one end and a chiller joined to the bath by two black hoses." /></p>
<p align="center"><sub>Pack examples: the P&amp;ID (third picture above) is a reactor feed train, and the 3D render is a lab rig built from its own P&amp;ID with <code>3d-plant</code>.</sub></p>

## Let LitCodex save the handoff for you

A long session fills the context window, and the next context starts without what this one learned. Sending
`handoff` by hand works only if you notice in time, so the automatic handoff notices for you. It is on by default at
40% of the context window; to choose another percent, send it as your whole prompt, and `lit-handoff auto off`
turns the feature off:

```text
lit-handoff auto on 60
```

LitCodex answers right away, and the prompt never reaches the model. Plain `on 60` saves the handoff at 60% and then
asks you to run `/compact`. Send `lit-handoff auto on 60 compact` instead and the command also writes that percent
into the project's `.codex/config.toml`, so in a project you have trusted in Codex, Codex compacts by itself right
after the handoff is saved. (The picture below predates the `compact` word; its reply is what `on 60 compact` says.)

<p><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/auto-handoff/auto-handoff-on-dark.webp" /><img src="./assets/auto-handoff/auto-handoff-on-light.webp" width="764" alt="A Codex terminal window. The prompt &quot;lit-handoff auto on 60&quot; is followed by &quot;Blocked by hook&quot; and the reply &quot;Automatic handoff is ON at 60%. When a conversation reaches 60% of the context window, Codex is asked to save a handoff. After the handoff is saved you will be asked to run /compact yourself.&quot;" /></picture></p>

`lit-handoff auto status` tells you what is set, and `lit-handoff auto off` turns it off and keeps your number for
next time.

<p><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/auto-handoff/auto-handoff-status-off-dark.webp" /><img src="./assets/auto-handoff/auto-handoff-status-off-light.webp" width="764" alt="A Codex terminal window with two prompts. &quot;lit-handoff auto status&quot; is followed by &quot;Automatic handoff is ON at 60% (set by command). After the handoff is saved you will be asked to run /compact yourself.&quot; Then &quot;lit-handoff auto off&quot; is followed by &quot;Automatic handoff is OFF. Your last percent (60%) is kept for next time.&quot;" /></picture></p>

When a turn ends at or above your percent, the model saves the handoff, starts no other work, and tells you one
line. If Codex is not going to compact by itself, that line asks you to run `/compact`, and on the default it also
names `lit-handoff auto on compact`, the one command that lets Codex do it. After the compaction, the
next context starts from the handoff that was just saved.

<p><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/auto-handoff/auto-handoff-saved-dark.webp" /><img src="./assets/auto-handoff/auto-handoff-saved-light.webp" width="764" alt="A Codex terminal window. The model&#39;s line &quot;Handoff saved. Run /compact now.&quot; is followed by the prompt &quot;/compact&quot;." /></picture></p>

The [automatic handoff guide](./auto-handoff.md) covers the environment variables, the doctor line and what
happens in a project you have not trusted yet.

## See the LIT card

Where the live card shows up depends on where you run Codex.

| Where you run Codex | What shows the card |
| --- | --- |
| The Codex desktop app | A card in the thread |
| The terminal `codex`, with a second window | `litcodex hud` in that window |
| The terminal `codex`, in one window | `litcodex sunset on` once, then plain `codex`; or `litcodex run` for smoother motion |

### In the Codex app

In the Codex desktop app, LitCodex can show a small LIT card in the thread: which LIT skill is running, the workflow
map with the stage it is on, and the tool working right now with a clock beside it. The card updates by itself while
the agent works and slows down when nothing is happening.

<p><img src="./assets/app-card/app-card-thread.webp" width="764" alt="A thread in the Codex desktop app. The prompt &quot;lit add a --version flag that prints the package version, with a test&quot; is followed by &quot;Worked for 48s&quot; and the LIT card, then the agent&#39;s summary. The card reads LIT · lit-loop with DONE ✓ on the right, the map work ✓, review, done ✓, the line &quot;✓ turn done in 49s&quot;, and a footer with context use, weekly use, the git branch and the project name." /></p>

<p><img src="./assets/app-card/app-card-done.webp" width="760" alt="A close-up of the LIT card after the turn ends: LIT · lit-loop and DONE ✓ in the header, the workflow map work ✓, review, done ✓, the line &quot;✓ turn done in 49s&quot;, and the footer ctx 16%, 1w 7%, git master, lit-card-demo." /></p>

> [!NOTE]
> The card needs the app's MCP Apps feature, which OpenAI still lists as under development; LitCodex never turns it
> on for you. The terminal `codex` cannot draw cards, so there the same request prints the map as text, and
> `litcodex doctor` shows a `card:` line.

There is no separate app edition: the same plugin the installer registers draws this card in the desktop app (the
pictures above are that app). App surfaces beyond the desktop card are untested. The app has no editor for the card
options, so change them from a terminal with `litcodex config` and the next session's card follows.

Plugin only, without the installer: the installer registers a bundled marketplace at
`$CODEX_HOME/marketplaces/litcodex/` and installs the `litcodex` plugin from it. To install just the plugin,
register that marketplace folder in Codex and install the plugin from it there; the status line, footer, agent files
and hooks the installer writes are not part of that route. Publishing a marketplace is your step, not the installer's.

Language servers and MCP tools: code navigation and diagnostics are Codex's own, and the `lsp` and `lsp-setup`
skills drive checker commands such as `tsc` from the shell. The plugin's MCP server carries the card and footer
tools only; wikify queries run through its component CLI and public pages through the `lit-fetch` skill script.

<details>
<summary>Why each LIT prompt opens a fresh card</summary>

The app keeps a card where it was first drawn, so a long thread would scroll it out of view. Each prompt that starts
LIT therefore opens a fresh card next to the newest turn, and the earlier cards fold into one quiet line that says how
their turn ended and stop updating. Prompts that do not start LIT get no card of their own; the newest card keeps
following them.

</details>

### In a second window

The terminal `codex` has no room for a card, so LitCodex can draw it next door instead. Open a second terminal
window or tab, in any folder, and run:

```bash
litcodex hud
```

It finds the Codex session where LIT was active most recently and keeps its card live, and it moves to another LIT
session when you work there. `--session <id>` keeps it on one session, `--once` prints a single frame and exits, and
Ctrl-C quits and leaves the terminal as it was.

<p><img src="./assets/app-card/hud-lanes.webp" width="760" alt="litcodex hud on a dark terminal: a rounded neon frame titled LIT · lit-loop with WORK on the right, the stage map interview, plan, work 2/5, review, done, the task gauge, three child agents in columns, a setting sun over a sea, and the figures ctx 24%, 5h 22%, 1w 54%, git main and the project folder on the bottom edge." /></p>

<p><img src="./assets/app-card/hud-done.webp" width="760" alt="The same card after a recorded completion: a green frame, DONE on the right, task 5/5 and the sun standing still." /></p>

<details>
<summary>What the HUD shows and what it never touches</summary>

The card shows which LIT skill is running, the workflow map with the stage it is on, the next open task, and the tool
working right now with a clock beside it. It also names the session, its project folder and when LIT last heard from
it.

On a dark truecolor terminal the HUD is one framed card. The title names the running skill and says where things stand
(`WORK ●`, `YOUR TURN`, `REVIEW 3/5`, `DONE ✓`). Inside are the stage map in words, the task gauge, the live child
agents and the LIT skill in use; the bottom edge holds context use, the five-hour and weekly limits, the branch and
the folder. Only what LIT has a record of is drawn. A half-sunk sun with stars and a sea sits in the cells the card
leaves empty and moves while LIT works; the frame turns amber on your turn and green on a recorded completion.

The frame needs a window at least 40 columns wide and the sun 60. Narrower windows, terminals without truecolor, a
light background (the HUD asks the terminal, or reads `COLORFGBG`), `NO_COLOR` and `--once` get the card as plain lines. Pills
and gauges end round in terminals known to draw the caps and wherever a Nerd Font is installed;
`litcodex install` and `litcodex update` add one on macOS and Linux. With neither, a gauge keeps its cells and draws no
round ends and no brackets. If boxes show anyway, see [Troubleshooting](#troubleshooting).

The HUD reads the small records LIT already keeps. For the context and limit figures on the framed card it also looks
at the end of that session's own Codex log, at most once in five seconds and only when the file has changed. It never
writes a file and never talks to Codex, so closing it or killing it changes nothing in the session. A record it cannot
read shows up as one `cannot read …` line. Tested on macOS; Linux and Windows terminals are not tested yet.

</details>

### In colour

The LIT card the hooks print is plain text by default. The terminal `codex` (0.162 or newer) can draw it in colour:
a sunset-coloured LIT pill, the current stage in a pill of its own, and a horizon with a low sun under the rows. When
the turn waits on you, it all turns amber.

```bash
litcodex screen-status on
```

Turn colour on only if you use the terminal `codex`: the Codex desktop app and IDE extensions show the colour codes as
raw text in the hook rows, and the hook cannot tell which client is showing it. Without colour the card says the same
words as plain text.

<details>
<summary>Off, status, overrides and the one-line status</summary>

`litcodex screen-status off` turns it off and `status` reports it. A hook cannot see your window, so a white one is a
choice: `litcodex screen-status light` keeps the words in the window's own ink and `dark` goes back. For a terminal
without 24-bit colour there is `litcodex screen-status 256`, and `truecolor` goes back. The setting is kept in
`$CODEX_HOME/litcodex/screen-status.json`; `LITCODEX_SCREEN_STATUS=1` or `0` overrides it, and `NO_COLOR` keeps the
card plain.

`litcodex statusline` prints the same status as a single line, such as
`🔥 LIT · lit-loop  ● work ── ○ review ── ○ done  · Bash 0:12`, for a terminal or tool that runs a command to fill its
status line.

</details>

### In the Tern terminal

[Tern](https://docs.stencil.so/tern) opens `codex` in a chat window of its own, where the LIT card and the footer do not
appear by themselves. One small plugin puts both inside each chat, and a list of your chats into the sidebar:

- The card stands above the input: the state (`WORK`, `REVIEW`, `YOUR TURN`, `DONE`), the stages, the plan with its count
  and next task, what waits for you, the running tool with its time, up to three helpers, the skills, and at the bottom
  context, branch and model. While Codex works it moves as in a terminal: the badge of the stage breathes, a light
  sweeps over it and over the skill in use, a comet runs along the edges, stars twinkle and the sea rolls. It holds still
  at rest, when your system or Tern reduces motion, after `litcodex config motion subtle` or `off`, and after
  `litcodex config look still`.
- The status line stands below the input: version, model, context, `handoff@40%` once you chose a percent for the
  [automatic handoff](#let-litcodex-save-the-handoff-for-you), the 5-hour and weekly limits with the time until the reset (`↻ 2h5m`), the branch, and under it your last request.
- A new chat shows the big LIT picture above the card. A `lit` prompt brings it back for six seconds and names the workflow. Not in
  a chat less than 560 px high.
- The last row of the card says whose turn it is. At work: `usually 4–8 min` for this workflow, or `about 13–19 min left`
  in a plan, from the middle half of the newest 20 times on this computer and not before the fifth. At rest: `helpers still
  work` or `nothing waits for you`.
- The sidebar lists every Codex chat of the window: first the ones that wait for you (`?`), then failed (`!`), finished
  while you looked elsewhere (`✓`), at work and at rest. Each has its title, stage, plan count and usual time, and up to
  six helpers with task, name, tool and time. A click on a chat takes you there; a click on the head folds the list.
- A chat that waits shows the question its last answer ends with, in up to 80 letters, or general words when LitCodex finds
  none. A step that waits for your `lit approve` goes before the question. At the end of that line is how long the chat has
  waited, or how long ago it finished or failed. These marks outlast a reload of the plugins and go when you look at the
  chat, when it works again, or after a day. A chat whose context is 80% full or more has a warning mark with the percent.
- `Next Codex chat that needs me` in Tern's command palette goes to the next chat that waits, failed or finished unseen,
  round and round. It has no key of its own; you can give it one in Tern.

Codex does not tell its hooks when a command in the background ends, so neither says that nothing runs. A helper's task
shows only where Codex gives it a name.

Both use your Tern font and move with the input, so they cover nothing, and every chat has its own, also side by side. A long status line
goes on in the next row. A chat less than 460 px high keeps one row of each. A number LitCodex does not know reads `--%`; context and limits come after the first answer.
In a crowded split, two chats that touch the same edges of the window (the middle ones of four in a column) cannot be
told apart, so neither shows a card.

A phone connected to this computer shows both too, with nothing to install there. They follow within about ten seconds and
hold still, without the running tool. Over the keyboard one row of each is left, and about the latest eight chats have a
card. A Tern window on another computer shows none.

```bash
litcodex tern install
```

It shows what it does and asks first; `--yes` does it at once. `litcodex install` and `litcodex update` ask once when
Tern is on your computer, and a no is remembered. After that an update keeps the plugin current.

This works on macOS, Linux and Windows. LitCodex looks for Tern on `PATH` and where Tern installs itself. If you add Tern
later, the next install or update asks. On Windows the phone's part needs Developer
Mode or an administrator, because it is a file link. Without it, the card shows on the computer only.

In a WSL tab of Tern for Windows, `codex` opens Tern's chat when a Tern is installed inside WSL as well. That window loads
only the plugins of Windows, so `litcodex tern install` in WSL puts the card into both Terns, and an update brings it to
Tern for Windows if you already have the card. WSL tabs you open from then on show it. `status`, `remove` and `uninstall`
cover both. A card you took out in Tern for Windows stays out until you run `tern install` again, and the phone's part does
not go there this way. Without a Tern inside WSL, `codex` runs as in any other terminal with LitCodex's usual card and
footer, and LitCodex leaves Tern for Windows alone.

<details>
<summary>Taking it out, and what it reads</summary>

`litcodex tern remove` takes the card out, `litcodex tern status` says whether it is there, and `litcodex uninstall`
takes it out too. A Tern plugin runs with your rights, so LitCodex installs it through Tern's own `tern plugin install`
and changes no Tern setting. A plugin of the same name that LitCodex did not install, a linked one, or a copy you edited
is never replaced or removed; the command names its place instead.

It shows chats that run on this computer, not ones in a pane connected to another machine. The hooks keep one small file per
pane in `$CODEX_HOME/litcodex/tern/`, which only you can read: names, counts, times and the first 120 characters of your
last request without its keys and passwords, the task names Codex gave to helpers, and nothing else of the chat. It goes when the chat ends. The
usual times are in `$CODEX_HOME/litcodex/lit-loop/tern-times.json`, also only for you: workflow names and seconds. With more than one `CODEX_HOME`, the card follows the one `litcodex tern install` ran with.

For the question in the sidebar the plugin reads each chat's last answer from Tern and stores nothing of it. When a chat
finished, failed or began to wait is kept in the plugin's own data in Tern, as pane numbers and times, for a day at most.

A phone takes only the style files of your plugins. So a second small one, `litcodex-phone`, goes in and out with the first
and carries the cards, in `phone.css` beside the files above. They go to a connected phone or computer over Tern's own
connection.

</details>

### In the Codex footer

```bash
litcodex sunset on
```

Codex 0.172 can let a plugin draw the footer of the terminal `codex`. This puts the sunset there: start `codex` as you
always do, and three rows under the prompt show the LIT skill, the workflow map and your own status line items beside
the sun. It moves about once a second while Codex works, rests otherwise, and turns amber when the turn waits on you.
In a window under 24 rows or 64 columns it is one line. The installer asks about it once.

The footer is an experimental Codex feature, so it is off until you say yes. `litcodex sunset off` brings your own status
line back, and a status line provider you chose yourself is left alone.

### Under Codex in one terminal

```bash
litcodex run
```

This starts Codex in the same terminal and keeps the bottom rows for the live LIT card. On a dark truecolor terminal at
least 60 columns wide it is the framed card `litcodex hud` draws, with the sun, stars and sea moving while LIT works: nine
rows in a window of 34 rows or more, seven from 24. Elsewhere it is four rows: the LIT skill and how long the turn
has run, the workflow map, what is running now with its clock, and the open checklist row. Arguments for Codex go after
`--`, as in `litcodex run -- resume --last`, and reach it unchanged.

> [!NOTE]
> Ctrl-Z does not suspend Codex here (tested on macOS with Codex 0.163.0): quit with Ctrl-C, or run plain `codex`
> when you need job control.

<details>
<summary>How the panel stays put, and when it steps aside</summary>

Codex runs in a pseudo-terminal shorter by the panel's rows, so it lays out its whole screen in the space above and the panel
stays put while you type, scroll and resize.

The panel follows the newest LIT session that started working in this folder after `litcodex run` began; until then
it invites you to type `lit <task>`. It reads the same small records as `litcodex hud` and writes no
file. When Codex exits, the panel rows are cleared, the terminal is back to normal and the exit code is Codex's own.

The pseudo-terminal comes from `node-pty`, an optional package npm installs with LitCodex wherever a prebuilt binary
exists. Without it, outside a terminal, or in a terminal smaller than 40 columns by 12 rows, `litcodex run` prints
one note and starts Codex the usual way. Tested on macOS; Linux and Windows terminals are not tested yet.

</details>

## How it works

Codex runs everything here; LitCodex only adds hooks, skills and a small CLI. The route below follows one `lit` prompt
from the hooks to the evidence records in `.litcodex/lit-loop/` and the LIT card at the end of the turn.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/diagrams/lit-route.en.dark.png">
    <img src="./assets/readme/diagrams/lit-route.en.light.png" width="900" alt="Eight numbered steps. 1: your prompt, lit add input validation to the signup form. 2: four UserPromptSubmit hooks, the Start Work continuation, lit-loop, rules and wikify-knowledge, add context. 3: the Codex agent reads $litcodex:lit-loop and its agent roles. 4: PreToolUse and PostToolUse hooks run on each tool call. 5: litcodex loop record-evidence and checkpoint record pass, fail or blocked per check. 6: they write brief.md, goals.json, ledger.jsonl and evidence/ under .litcodex/lit-loop/, which the next lit reads again. 7: lit review, and the end of a plan, runs review-work with the lanes goal, quality, security, qa and context. 8: the Stop hook draws the LIT card.">
  </picture>
</p>

<details>
<summary>The route step by step</summary>

When you send a prompt, Codex runs four `UserPromptSubmit` hooks before the model sees it. `lit-loop` notices the word
`lit` and adds the LIT mark and the mode, the Start Work hook picks up a `lit start work` run, `rules` adds the project
rules that apply, and `wikify-knowledge` adds the local knowledge you have accepted.

The agent then reads the skill for that mode, for example `$litcodex:lit-loop`, with the LitCodex agent roles, and gets
on with the work. Every tool call passes the tool hooks on its way: Git safety, the prose check, comment checks and LSP
diagnostics.

Each check the agent finishes goes through `litcodex loop record-evidence`, and `litcodex loop checkpoint` closes a
goal only when all of its checks pass. Those records land in `.litcodex/lit-loop/`, which is how the next `lit` knows
where you stopped.

`lit review` runs `review-work` with its five lanes, and every `lit start work` plan ends there. When the turn ends,
the Stop hook draws the LIT card.

</details>

Here is the same route drawn as a small process plant: a `lit` prompt comes in on the left, and approved work leaves on
the right. When a review lane fails, the diverter sends the work back to the loop.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark) and (prefers-reduced-motion: reduce)" srcset="./assets/readme/schematic/lit-plant.en.dark.png">
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/schematic/lit-plant-loop.en.dark.webp">
    <img src="./assets/readme/schematic/lit-plant.en.light.png" width="900" alt="Process flow diagram of the lit workflow in Codex CLI. A lit prompt enters the UserPromptSubmit vessel with its four hooks. A plain lit bypasses the lit plan vessel into the work loop, and lit plan passes through it. The work line runs down past analyser AIC-101, record-evidence, where a sample line carries pass, fail or blocked into the .litcodex/lit-loop ledger tank, which feeds the next lit and HANDOFF.md. The line enters the review-work column with five trays; analyser AIC-102 reads the lane verdicts and drives a diverter valve that sends approved work to Done or sends rework back to the loop. A stream table lists what each line carries and where it is kept.">
  </picture>
</p>

<p align="center"><sub>Still pictures: <a href="./assets/readme/schematic/lit-plant.en.light.png">light</a> · <a href="./assets/readme/schematic/lit-plant.en.dark.png">dark</a></sub></p>

<details>
<summary>Reading the plant</summary>

A `lit` prompt comes in on the left and passes the hooks. A plain `lit` goes over the top, straight into the work loop;
`lit plan` goes through the plan vessel first, and `lit start work` feeds the approved plan in.

A sample line draws every check off into the ledger tank, the same `.litcodex/lit-loop/` folder as above, which feeds
the next `lit` and the `HANDOFF.md` a `handoff` writes. The review column has five trays, one per lane.

</details>

The loop CLI also prints instructions for Codex's native goal tools, and the agent follows them when those tools are
there; LitCodex itself never calls them. Sign-in, model access, permissions and every run stay in Codex on your
machine, so judge a piece of work by what it produced and which checks ran. The [usage reference](./usage.md) goes deeper.

The Stop hook also looks at what the turn edited. When a `lit` loop, litwork or Start Work session changed code after
the last passing check, it adds one warning naming the project's check; `litcodex config receipt-gate enforce` holds the
turn instead, twice at most per prompt, and `off` turns it off. `litcodex config verify-nudge on` holds any session once
after a code edit with no check since. A `lit` turn that changed a page, stylesheet or component is held until a browser
probe (Playwright or agent-browser, for example) ran cleanly after the edit, or the reply carries one
`Interface limitation: <why>` line; after two holds it ends with a warning. A README edit, or a project with no check,
is never held.

## Let a plan run to the end

Start a plan with `lit start work <plan-name>`, or answer the plan question with `yes` or `go`, and walk away. LitCodex
can run it in two ways, and one setting picks between them. A run you start yourself does not ask you anything while it
works. The other way parks the few outward steps and asks you once at the end. Both read the same plan, tick the same
rows and close the same way.

### The run that does not ask

Before the first step, LitCodex saves a copy of your project in a private Git store inside it
(`.litcodex/snapshots.git`). Your own Git history, index and hooks stay untouched. The copy leaves out `.git`,
`node_modules`, `.env*`, `*.pem`, `*.key`, `id_*` files, any file over 5 MB and any folder that is a Git repository of its
own. In a project over 500 MB or 50,000 files the largest folders are left out until the rest fits. The start and the end
report name them, and the run refuses to delete one of them whole; any other change or delete in there cannot be undone.
The last five runs are kept.

Then the run goes on by itself. It runs every local step and refuses only a short list of actions:

- a push, a publish, a tag, a version bump or a reset;
- a commit outside the run charter, and any other change to Git history such as a merge, a rebase or a cherry-pick;
- secrets and settings, including a command that prints a saved credential or the whole Git config;
- a write into `.git`, into the run's own state folder, or outside the project and the temp folders;
- a download piped into a shell, and any command that asks for administrator rights.

A refused call parks nothing and asks nobody. It goes into the run's skipped steps, and the run carries on with the next
row. When the run ends, one report tells you which rows are done, which ones carry a `BLOCKED:` reason, which steps were
skipped (written as commands you can run yourself) and how to put the project back. A run that has no row left it can do
ends by itself, with no answer word to type.

**The restore point.** The end report prints the full restore command, ready to paste. It writes every saved file back
as it was when the run started, also over newer edits, and leaves files made since in place; add `--exact` and it takes
those away too. Nothing is deleted: what it writes over or takes away is first moved to a folder in
`.litcodex/restored-over/`, and the answer names it. The copy
cannot bring back what the run sent out of your machine, and it holds none of the files listed above. When your project
has no Git, or the copy cannot be taken, the run says so once and runs as the asking run instead.

**Switching.** One setting decides, and a change applies to the next run:

```bash
litcodex config autonomy status      # shows the choice
litcodex config autonomy ask         # the asking run, described below
litcodex config autonomy zero-touch  # the run that does not ask
```

With nothing set, a run you start (a typed `lit start work`, or `yes` or `go` to the plan question) does not ask, and a
run the model starts by itself asks. `lit pause` stops a running plan and `lit resume` starts it again in either mode.

### The run that asks

When the agent reaches a step it should not take on its own, such as a `git push`, a publish or a delete outside the
project, LitCodex does not stop the run to ask. It parks that command with its exact text and folder, tells the agent to
carry on with the next row, and shows you one short `LIT parked` line naming the step and the words to type
(`litcodex config park-notice off` hides that line; the step still parks). Ordinary work inside the project runs as
before under Codex's own sandbox: reading, editing, the repo's own test, check, lint and build commands, the npm scripts
its `package.json` declares (`npm test -- --watch=false`, `npm run <script>`, `npm --prefix <folder in the project> …`),
and scripts that live in the project. An npm script parks when its name reads like a release step, or when its body, its
`pre`/`post` hooks or a script it calls (three calls deep) publishes, bumps a version, moves a dist-tag, commits, pushes,
tags or resets, or cannot be followed. A wait loop such as `until grep -q done logs/run.log; do sleep 30; done` runs at
once when every step in it only reads or sleeps. A script runs only when the file exists in the project and the
interpreter gets only flags LitCodex knows; an unknown flag parks. Any other command is parked the same way, whether
LitCodex does not know it or knows it in a form that writes or runs something (`awk` with `system`, `getline` or a
redirect, `sed` with `w` or `e`, `sort -o`, `rg --pre`, `go run`, `npm install`). Secrets, Codex settings, the Codex
home, `.git/hooks`, `.git/config` and the run's own state stay refused and are never parked. A command that prints a
saved credential or the whole Git config is refused as well.

When the agent has done what it can, you get one message instead of a string of questions. It lists the rows that wait
on you, the rows that cannot be done, and up to eight parked commands, each tagged `[B]` for a plain local file step,
`[X]` for anything else, or `[held]` for a command whose effect LitCodex cannot read and will never replay. You answer
once:

- `lit approve` runs the `[B]` steps you were shown; `lit approve x`, typed exactly, runs the `[X]` steps.
- `lit deny` drops them all and refuses them for the rest of the run; `lit clear` (`lit 비우기`) drops them all,
  held ones too, without refusing any, so a step that is still needed can be parked again.
- `lit skip-row` (or `lit skip-row 3`) ticks waiting rows as skipped.
- `lit pause` stops the autopilot and `lit resume` starts it again.

An answer runs the steps in the order they were parked. If a step fails, the later steps parked in the same turn wait
on the list, and the others still run. A list you saw more than 30 minutes ago runs nothing, unless it holds only pushes and tags and nothing about them changed: you get the list as it is
now, and your next answer runs that one. A parked step nobody asked for again in 12 hours expires. A step that ran out
of time on one answer is not run again on the next: it stays on the list as one to run yourself, and the steps behind it
run.

Two limits are worth knowing. LitCodex reads the text of a command, not what a script does, so a script inside the
project can do whatever its author wrote, a push included. And the steps you approve, like the Done-when check below,
run from LitCodex's hooks, outside Codex's sandbox. That is why LitCodex seals the list it showed you: a list changed
in the run state after you saw it does not run, and neither does a check line changed after the run started.

The message stays short. It opens with the rows that wait on you, then the parked steps, newest first (an answer
still runs them in the order they were parked), then one line with the answers you can type, and a finished run closes in one sentence. Plain reads (`cat`, `ls`, `git
status`, `git log`, `ps` in its common listing forms such as `ps aux`) inside the run's folders run at once instead
of parking; a `ps` form LitCodex does not know parks. Steps the guard cannot check, and
steps a subagent lane made, never take a runnable step's place; a held step never runs from the list, so only
`lit deny` or `lit clear` frees the held ones. A full list stops only calls that would need parking: reads, the
project's own checks and scripts, and wait loops still run. A lane never commits under the run charter, even when the charter lets the run commit.

### In both runs

Writes into the temp folders run, and so do writes into a folder the plan grants on its own line,
`Scope roots: ../shared (read, write)`, once you started that plan with `lit start work`; an edited line grants nothing
until you type it again. Another Codex session in the same project may read while a run is going but not change files;
once the run's session has been idle for two hours, typing `lit start work` there takes the run over. `lit cancel` ends
a run from any window of the project. The Codex desktop app and the terminal `codex` show the end report and the inbox in
the thread. `codex exec` does not show hook messages, so there they reach you only through the model's reply.

If nothing needs you, the run closes by itself. Give the plan a `## Done when` section with a line such as
``check: `npm test` ``; once every row is ticked and that check passes, LitCodex marks the run complete and says so in
one line. A plan can also carry `Run charter: commit on feat/x in .` to let the run commit on that branch, and
`goal: native` to arm Codex's own goal with a condition that always ends.

Without the word `lit`, LitCodex starts no run, loads no skill steps and calls no helpers. Its short always-on rules and
its safety hooks still apply. A few local detectors notice a request to plot data or draw a diagram or a P&ID, and offer
the matching extension skill, when it is installed, for the agent to take or leave. Core skills are reached through `lit`, so they are never offered this way. A prompt that only asks
where things stand, such as `what's next?`, gets the `lit now` answer. Any other prompt gets nothing added. Nothing loads by itself and nothing leaves your machine.

## Commands

### In the Codex composer

| Type this | Mode | What it does |
| --- | --- | --- |
| `lit` or `lit-loop` | **lit-loop** | Runs the work in a durable loop and checkpoints the evidence |
| `litwork` | **litwork** | Outcome-first work, backed by manual QA evidence |
| `lit-plan` or `lit plan` | **lit-plan** | Planning only: a bounded plan with evidence and a final done claim |
| `deep-interview` or `lit deep interview` | **deep-interview** | Planning only: asks questions until a vague brief is clear |
| `lit brainstorm`, `lit ideation` or `lit idea` | **lit-brainstorm** | Many different options, narrowed to a short list you pick from; nothing is built |
| `lit schematic` or `lit-schematic` | **lit-schematic** | Draws real equipment as SVG, PDF and PNG |
| `lit hijack` or `lit-hijack` | **lit-hijack** | Ports a technique someone else published into your own skill |
| `lit now`, `lit 지금`, `lit 현황` or `lit 어디까지` | **lit-adhd** | Where this session stands and what you do now; a new session gets the card of your recent sessions. `lit now detail` gives the board of all of them. `lit adhd` and `lit rewind` are the same as `lit now`, and so is a plain question that is the whole message ("What should I do now?") |
| `litgoal` or `lit goal` | **litgoal** | Sets and keeps the finish line for lit-loop and Start Work |
| `lit ultra-brainstorm <topic>` | **ultra-brainstorm** | Asks how many cheap idea agents to run (100 suggested), then fans them out and returns a judged top ten; nothing is built |
| `lit team <goal>` | **lit-team** | This session orchestrates: it splits the work, runs sub-agents, herdr panes or worktrees, and returns one verified report |
| `lit-comprehend` or `comprehend` | **lit-comprehend** | Builds a self-contained explainer outside the worktree |
| `review-work` or `lit review` | **review-work** | A read-only review of a plan or of finished work |
| `review-plan` or `lit plan review` | **review-work** | The read-only plan review, which also audits the plan's orchestration |
| `litresearch`, `/litresearch`, or `lit research` | **litresearch** | A research journal that keeps facts, hypotheses, sources and uncertainty apart |
| `lit start work <plan-name>` | **Start Work** | Runs an approved plan and keeps its evidence; a run you start asks nothing by default |
| exact bare `handoff` | **lit-handoff** | Creates or refreshes a continuation packet that leaves secrets out |
| exact bare `lit-scientific-visualization` | **lit-scientific-visualization** | Loads the publication plotting adapter through the hook |

A few more whole-prompt words need no mode. `lit workflow <task>` or `lit ultracode <task>` proposes the host's
multi-agent workflow and starts it only after you say yes. `lit prune` reports which lines of the `AGENTS.md` text Codex
loads every session could go, and changes no file. `lit invite @<github-id>` records who invited you, on this machine
only. `lit check-back` reports what a running plan did since the last report, from saved state. `lit approve`, `lit deny`,
`lit clear`, `lit skip-row`, `lit pause`, `lit resume` and `lit cancel` steer a Start Work run.

<details>
<summary>More on these modes</summary>

- **`lit-schematic`:** draws a P&ID, PFD, apparatus figure or isometric cutaway; a bare `lit` with such a request
  reaches it too.
- **`lit-hijack`:** takes a post, article, repo or PDF; provenance and licence come first, then a spec without the
  source wording, a separate build, and a before and after proof. Korean 하이재킹 and 하이잭 work after `lit`.
- **`lit now`:** the `lit-adhd` skill; `lit adhd`, `lit rewind` and `lit 어디까지` are the same request. The prompt hook tells
  a session with work from a new one by the session record Codex keeps, and hands Codex the short answer format or the
  card command. The card says what changed since you last looked (only proven finishes count), the one action with its
  exact input, why and what happens if you skip it, at most two other things that wait on you, and how much it could
  read. A push or a publish only ever shows up as a question for you. `lit now detail` gives the full KPI board from any
  session, and `--here`, `--since 7d` or `--max 5` the card. Only such a word, a language, a form or a question about
  where things stand may follow (`lit now in English`); `lit now <a task>` is an ordinary lit task. The answer comes in
  the language you are answered in, or the one you ask for. A question in quotes or a code block does nothing. Without the hook,
  `$litcodex:lit-adhd` asks for the same answer. `lit continue` brings a paused loop back at its stage.
- **`litgoal`:** binds an objective and its criteria into the loop state that lit-loop and Start Work run toward.
- **`lit-plan`:** every plan ends with a `## Done when` check and says who runs each row. A plan that hands a row to
  another agent carries a dependency matrix and an `## Orchestration` section, and `plan check` fails it without them.
  When you approve the plan, LitCodex turns the check into one Codex `/goal` line and asks
  `Approve plan and start work? (yes / yes goal / edit / no)`, with ``Goal for `yes goal`: /goal <condition>`` under
  it. An exact `yes` starts the work with no goal; an exact `yes goal` starts it and sets the goal in one step. A
  plain `go` answers the question as `yes` does. These answers work for 2 hours, in the same session. Nothing from your
  project runs until you answer. A plan with no open row is never offered a goal, and then the question only asks
  whether to start the work.
- **`review-work`:** plan review before Start Work, work review after it; it picks the mode from what exists, or you
  force one with `lit review plan` or `lit review work`. `review-plan` (also `lit plan review` and `lit 계획 리뷰`) is
  its own route to the plan review, which also checks the plan's orchestration.

</details>

<details>
<summary>When a later lit reuses, switches or restarts a mode</summary>

The first `lit …` of a session sends the full activation. A later `lit …` that names the same mode gets a short
note that the mode is already active: nothing is read, created or reset again. `lit plan` after `lit` switches,
and sends the plan activation once.

A bare `lit` or `lit continue` never switches: it carries on whichever mode is active, and over an active Start Work
plan, a published plan or open goals says it is resuming that work and makes no new plan. A bare `lit` with no task
and no work in flight asks what to start.

`lit new …`, `lit restart …`, a new session and the first `lit` after a compaction start over in full. Start Work
always sends its full activation, because its prompt carries the grant.

</details>

### CLI commands

| Command | What it does |
| --- | --- |
| `litcodex install` | Registers the LitCodex plugin and hook |
| `litcodex doctor` | Diagnoses the install, loop state, host capabilities and effective config |
| `litcodex tern install`, `remove` or `status` | Puts the LIT card and the status line inside Tern's Codex chats, or takes them out; asks first |
| `litcodex uninstall` | Removes the plugin and the config LitCodex manages |
| `litcodex update` | Checks the npm registry now and installs the newest LitCodex; a copy that fails its check is rolled back |
| `litcodex path` | Prints the installed plugin folder; before install it prints the install line and exits 1 |
| `litcodex extensions list`, `check`, `install`, `update`, `remove`, `prune-backups`, `prune-versions` | Manages the 17 LitFamily extensions in `~/.codex/skills/`; asks before it writes in a terminal, and needs `--yes` everywhere else. `prune-versions` has nothing to remove, as Codex keeps one copy of each |
| `litcodex config` | Lists every setting with its value and its choices; writes nothing |
| `litcodex config <key> <value>` | Changes one setting; [Settings](#settings) lists the keys. A wrong key or value exits 64 and writes nothing |
| `litcodex config autonomy zero-touch`, `ask` or `status` | Picks the run that does not ask or the run that asks, for the next Start Work run |
| `litcodex config migrate` | Previews or applies the managed Codex config keys |
| `litcodex why "<prompt>"` | Shows which route a prompt takes and the rule that chose it; writes nothing |
| `litcodex prune` | Reports the `AGENTS.md` text Codex loads every session, with token estimates and the lines that only restate the repository; changes no file. The whole prompt `lit prune` shows the same report |
| `litcodex invite [@<github-id>]` | Records who invited you, on this machine only; bare `invite` prints the line to share. The whole prompt `lit invite @<id>` does the same |
| `litcodex sessions` | Lists this project's live LIT sessions, newest first, with the run each owns and its open goal |
| `litcodex evidence` | Prints the goal's criteria, helper lanes and gates; writes nothing |
| `litcodex workflow-check` | Reports whether Codex has hooks, plugins, goals and helper agents on |
| `litcodex workflow-stage <family> <stage>` | Moves the card's workflow map (`main`, `research` or `loop`) |
| `litcodex install --permission-mode safe`, `balanced` or `yolo` | Prints the Codex flags that start a session in that mode; LitCodex writes no permission setting |
| `litcodex hud` | Shows the LIT card of the newest session live in a second terminal window |
| `litcodex screen-status on`, `off` or `status` | Colours the LIT card in the terminal `codex`; `light`, `dark`, `truecolor` and `256` fit it to the window |
| `litcodex sunset on`, `off` or `status` | Shows the LIT sunset in the footer of the terminal `codex` |
| `litcodex statusline` | Prints the LIT status as one line, for a terminal status line command |
| `litcodex run` | Runs Codex with a live LIT panel in the bottom rows of the same terminal |
| `litcodex loop create` | Derives goals and criteria from a brief |
| `litcodex loop status --json` | Shows the loop state as JSON |
| `litcodex loop run` | Picks the next goal that can run |
| `litcodex loop record-evidence` | Records a pass, fail or blocked result for one criterion |
| `litcodex loop checkpoint` | Completes a goal, but only when every criterion passes |
| `litcodex loop doctor` | Diagnoses or recovers the loop state |
| `litcodex loop steer --decision continue`, `narrow`, `widen`, `pivot` or `stop`, with `--reason "<why>"` | Records a steering decision; free text alone is refused, and `loop status` shows the last one |
| `litcodex loop unknown add`, `resolve`, `list` | Keeps the open questions of a goal; an open critical one blocks completion |
| `litcodex loop native-worker` | Prints a separate Codex session for one goal; `--execute` starts it |
| `litcodex config receipt-gate off`, `shadow` or `enforce` | Warns (shadow, the default) or holds the turn when `lit` code changed after the last passing check |
| `litcodex config verify-nudge on` or `off` | Holds a turn once after a code edit with no check since (off by default) |

### Settings

Every setting lives behind one command. `litcodex config` on its own lists them with their values and choices and writes
nothing; `litcodex config <key> <value>` changes one. Hooks read a new value at their next run, and `agentFile` and
`attribution` act at once. The card settings (`look`, `motion`, `accent`, `appearance`, `band`, `club`) are how you
change the card in the Codex app, which has no editor of its own for them.

| Key | Choices (first is the default, unless noted) | What it changes |
| --- | --- | --- |
| `autonomy` | not set, `zero-touch`, `ask` | How a Start Work run treats outward steps; see [Let a plan run to the end](#let-a-plan-run-to-the-end) |
| `park-notice` | `on`, `off` | The `LIT parked` line in the thread when the asking run parks a step |
| `receipt-gate` | `shadow`, `off`, `enforce` | Whether code changed after the last passing check only draws a warning or holds the turn |
| `verify-nudge` | `off`, `on` | Whether a turn is held once after a code edit with no check since |
| `agentFile`, `attribution` | `on`, `off`; `keep`, `off` | The LitFamily block in your global `~/.codex/AGENTS.md`, and the request not to add AI attribution to commits |
| `mark` | `on`, `meta`, `off` | How the extension engines mark the files they make: a visible mark and metadata, metadata only, or none |
| `club` | `on`, `off` | The club look on the card once `litcodex invite` has recorded an inviter |
| `look`, `motion` | `on`, `still`, `off`; `full`, `subtle`, `off` | The theme and moving backdrop of the app card, and how much the card moves |
| `accent`, `appearance` | `sunset`, `amber`, `lime`, `violet`, `rose`; `auto`, `dark`, `light` | The card's accent colour and its light or dark ink |
| `band` | `always`, `auto`, `off` | Whether the card shows always, only while a task is active, or never |
| `notify` | `off`, `finish`, `finish+sound` | One thread line when LIT work completes or a turn of three minutes or more ends |
| `spinner` | `on`, `off` | A fire word such as `blazing` stands for `working` in the LIT footer, and for `thinking` on the card in Tern. Codex's own `Working` line stays as it is: Codex has no setting for that word |
| `screen-status`, `sunset` | as the commands of the same names | The colour card in the terminal `codex` and the footer sunset |
| `auto-handoff` | `litcodex config auto-handoff <percent\|off\|status>` sets your default for every project; typing `lit-handoff auto on <percent>`, `on <percent> compact` or `off` in Codex sets one project | Whether Codex is asked to save a handoff at a context percent; see the [automatic handoff guide](./auto-handoff.md) |

## Skills and helpers, on their own

Start a prompt with `lit`, and LitCodex picks the skills that fit and puts the key steps of each into the plan Codex
works from. Codex names them in one line, such as `Skills: debugging use`, and follows them. The skill file stays
available for the detail. To choose skills yourself, name them: `lit +debug <task>`.

When a work task is big or risky, Codex also calls helpers. LitCodex reads how big and how risky from the words of your
prompt and puts the task on one rung of a short ladder:

- A whole-repository audit starts with a read-only explorer.
- Work across several named packages gets one helper per package, each in its own `git worktree` when it writes files.
- A risky change (migrations, login or security code, releases) gets a fresh reviewer before Codex calls it done. The
  reviewer works to a limit of about five minutes, the likeliest failures first.
- For dozens of similar items, Codex first asks you once, with the number of helpers and the cost.

A small fix stays a single pass. A prompt without `lit` gets no skill steps and no helpers.

## Where your work is kept

A project's loop state lives under `.litcodex/lit-loop/`: `brief.md`, `goals.json`, `ledger.jsonl` and the
`evidence/` folder. Each write lands whole or not at all, and if the goals file is ever damaged, it is
kept as `.bak` so you can recover it. The state stays on your machine, out of Git and out of packages
([state and recovery](./usage.md#loop-state)).

## Check the install

```sh
npm exec --yes --package @litfamily/litcodex@1.1.32 -- litcodex doctor
```

`litcodex doctor` checks registration, hooks, config and host capabilities, and a clean run ends with
All checks passed. `litcodex loop doctor` checks the loop state of the current project. Both look at the
setup; to see signed-in model work and child agents actually run, give Codex a small real task.

Doctor also prints an `OFFICIAL_BUILD` line and warns when your copy names another package or repository.
`litcodex path` prints the installed plugin folder, `litcodex workflow-check` says whether Codex has hooks, plugins,
goals and helper agents on, and `litcodex sessions` lists the live LIT sessions of the project.

<details>
<summary>The status line and title doctor can suggest</summary>

Codex draws its own status line and terminal title, and a plugin cannot add to them. When every check passes and your
config has no status line or title, doctor suggests a `[tui]` block to paste: model and reasoning, context used, the
five-hour and weekly limits, task progress and the Git branch below the prompt, and the activity spinner with the
project name in the window title.

You can also pick items inside Codex with `/statusline` and `/title`. Doctor only prints the suggestion and never
edits your config.

</details>

## Update and uninstall

With the `npm exec` form, run the install command again with the newer version number. A global install can update
itself after an interactive command, and an interactive `litcodex doctor` may mention a newer version; set
`LITCODEX_NO_UPDATE_CHECK=1` to turn both off. Details are in [privacy](./privacy.md#registry-traffic-and-updates).

Inside Codex the check also runs when a session starts, about once a day, but only after you approve the LitCodex
hooks in its hook review, which `codex exec` never shows. A new version takes effect in the next Codex session, and
`litcodex doctor` shows the update state and what to do about it.

`litcodex update` does it in one step: it checks the registry now, installs the newest version and puts the old copy back
when the new one fails its check. It installs the new version as a global npm package (`npm install --global`), also when you
start it with `npm exec`, and from there into Codex.

To remove LitCodex, run this from any folder. It removes the plugin and the config LitCodex manages, and leaves your
other settings alone.

```sh
npm exec --yes --package @litfamily/litcodex@1.1.32 -- litcodex uninstall
```

## Troubleshooting

- **The terminal window closes right away.** Open a terminal that stays open, run help, install and doctor one at a
  time, and note each exit code. Then follow the [staged trial](./npm-migration.md#isolated-local-trial) and
  start Codex yourself.
- **`lit` does nothing.** Run `litcodex doctor` and check that the hooks are approved in Codex.
- **The `litcodex` command is missing.** Use the `npm exec` form above, or check that npm's global bin directory is on
  your `PATH`.
- **A native goal is paused or blocked.** Run `/goal resume`, confirm the goal is active, then retry with
  `litcodex loop run --retry-failed`. Keep the unfinished goal. [Recovery details](./usage.md#troubleshooting).
- **`lit cancel` says another LitCodex process holds the state lock.** A process that crashed halfway through a step
  can leave its lock file behind, and LitCodex clears it on its own: a lock with no owner record after 30 seconds, a
  lock whose process has exited, and any lock held longer than 10 minutes, even when its process id now belongs to
  another program. When a run step itself hits the lock, its error names the lock file and its holder (process id and
  age, or `no owner record`). If the message keeps coming back, close every Codex session in the project, delete the
  `state.json.lock` file under the project's `.litcodex/` folder and type `lit cancel` again. The smaller locks
  behind update checks, rules and the knowledge store recover the same way.
- **Pill ends show as boxes.** The icon font loads only in a terminal opened after it was added, so restart the terminal.
  If boxes stay, set a full Nerd Font as its font, or add Symbols Nerd Font Mono as its fallback font. To turn round ends
  off, set `LITCODEX_HUD_GLYPHS=square` in the environment of the process that draws (the footer only hears it from
  Codex's own environment). A choice an older install saved in `glyphs.json` is no longer read.

## For contributors

Start with the [LitCodex contract](./spec/litcodex-contract.md), the [reference analysis](./reference-analysis.md),
[release provenance](./release/provenance.md), the [publish checklist](./release/publish-checklist.md) and
[CHANGELOG.md](../CHANGELOG.md). Tests, fixtures, test helpers and the Vitest configuration live only in this
repository. Neither the npm package nor the installed marketplace plugin includes them.
