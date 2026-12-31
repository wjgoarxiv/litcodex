<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://cdn.jsdelivr.net/npm/@litfamily/litcodex@1.1.29/readme-assets/cover-motion-still.webp" /><img src="https://cdn.jsdelivr.net/npm/@litfamily/litcodex@1.1.29/readme-assets/cover-motion.webp" width="100%" alt="LitFamily motion cover: a terminal in a sunset look. LitCodex's hud card sits at the top with its stage map, task line and lanes, a pixel LITFAMILY wordmark and a striped half-sunk sun fill the middle, the row of eight product names lights CODEX, and a shell prompt with litcodex hud waits at the bottom." /></picture></p>

<p align="center">
<a href="#install"><img src="https://cdn.jsdelivr.net/npm/@litfamily/litcodex@1.1.29/readme-assets/badge-version.svg" alt="1.1.29" /></a>
<a href="https://github.com/wjgoarxiv/litcodex/blob/main/LICENSE"><img src="https://cdn.jsdelivr.net/npm/@litfamily/litcodex@1.1.29/readme-assets/badge-license.svg" alt="MIT license" /></a>
</p>

<p align="center">
<a href="https://github.com/wjgoarxiv/litcodex/blob/main/docs/usage.md"><img src="https://cdn.jsdelivr.net/npm/@litfamily/litcodex@1.1.29/readme-assets/lucide-book-open.svg" width="16" alt="" /> Docs</a> &nbsp; <a href="#install">Install</a> &nbsp; <a href="https://github.com/wjgoarxiv/litcodex/blob/main/docs/media.md#watch-it-in-motion"><img src="https://cdn.jsdelivr.net/npm/@litfamily/litcodex@1.1.29/readme-assets/lucide-play.svg" width="16" alt="" /> Film</a> &nbsp; <a href="https://github.com/wjgoarxiv/litcodex/blob/main/LICENSE"><img src="https://cdn.jsdelivr.net/npm/@litfamily/litcodex@1.1.29/readme-assets/lucide-shield-check.svg" width="16" alt="" /> MIT</a>
</p>

# LitCodex

**Keep the work lit.**

LitCodex is an add-on for Codex CLI. It makes Codex check its own work before it says "done", and leaves a note
so the next session starts where this one stopped.

You ask Codex for a feature. It writes the code and says it is finished, and a day later you find the tests never
ran. You open a new session and explain the whole project again.

With LitCodex you add `lit` to the same request. Codex first writes down what "finished" means for this task, adds a
test that fails, makes it pass, and ends by telling you what it checked and what it could not. When you stop, type
`handoff`. Codex saves a note, and the next session reads it and carries on.

**[Full guide on GitHub](https://github.com/wjgoarxiv/litcodex#readme)** · [한국어](https://github.com/wjgoarxiv/litcodex/blob/main/packages/litcodex-ai/README-Ko-KR.md)

## Install

You need Node.js 22 or later and Codex CLI.

```sh
npm exec --yes --package @litfamily/litcodex@1.1.29 -- litcodex install
```

The installer asks which model leads, which model helps, which output style you like and at what context percent LIT saves a handoff, shows what it is
about to write, and changes only the keys it manages in `~/.codex/config.toml`. Then it asks about the LitFamily block in
your global `AGENTS.md`, a no-attribution line and the sunset footer, which Enter turns on. If you use the Tern terminal on macOS, Linux or
Windows, it also asks once whether to show the LIT card inside Tern's Codex chats, with a list in the sidebar of
all your chats and their helpers, the ones that wait for you first. A click there takes you to a chat, and the card says how
long such work usually takes on your computer. `litcodex tern install` adds it later. If you use WSL in Tern for Windows and have a Tern inside WSL too, install from WSL: the card then goes into both. Restart Codex afterwards and approve the LitCodex hooks. In a terminal each question is a card
you answer with the arrow keys or a number and Enter; pipes, CI and `TERM=dumb` keep plain prompts. To see the plan first, run
`npm exec --yes --package @litfamily/litcodex@1.1.29 -- litcodex --dry-run install`. To skip the
questions, add `--yes` after `install`; the footer then stays off unless you add `--sunset-footer` too.

The installer, `litcodex doctor` and `litcodex --help` open with the synthwave LIT mark, sized to the terminal. Without
colour it is drawn in plain block characters, and a pipe, a CI log or a terminal without UTF-8 gets one plain
`LIT · codex cli` line instead.

```sh
npm install -g @litfamily/litcodex
litcodex install
```

A global install prints the install line and downloads nothing. npm hides this output by default, so the line may not
appear; `LITCODEX_POSTINSTALL_SKIP=1` turns it off. The
[install guide](https://github.com/wjgoarxiv/litcodex/blob/main/docs/install.md#a-global-command) has the details.

> Without a global install, use `npm exec --yes --package @litfamily/litcodex@1.1.29 -- litcodex <command>`.

## Two ways to use it

**The easy way.** Write your request as usual and put `lit` at the start or at the end:

```text
fix the date parsing bug in src/dates.js lit
```

Codex sets the goal, writes a failing test, fixes the bug, checks the result and tells you what it checked.
Most tasks need nothing more.

Either end works the same way: with `lit` at the end, the words before it become the goal, and in a project with a
test command the hook asks `Set goal for this lit-loop: /goal <condition>? (yes / no)` first. A trailing `lit-loop`
or `litwork` picks the same mode as a leading one.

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

## First task

Open Codex in your project, approve the LitCodex hooks in the startup review, and type:

```text
lit add input validation to the signup form
```

The reply opens with `🔥 **LIT IGNITED · <discipline>** 🔥`, and from there the request is a goal with
checks. It counts as done once every check has passing evidence. The records live under
`.litcodex/lit-loop/` in your project. Type `lit now` to hear where things stand and what you have to do; in a new
session it shows a card of your recent sessions, and `lit now detail` shows all of them on one board. `lit adhd` is the
same as `lit now`. Before you leave, send
exact bare `handoff` and the next session gets a continuation packet to start from. When you need
publication plots, send the exact bare `lit-scientific-visualization` hook route. The plotting skill is an extension:
if it is missing, Codex asks once whether to install it. The route itself does not install Python dependencies.

## Let a plan run to the end

Start an approved plan with `lit start work <plan-name>` and walk away. A run you start yourself saves a copy of the
project first, asks you nothing while it works and skips only the actions it must never take for you, such as a push or a
publish. It also skips a commit unless the plan has the line `Run charter: commit on <branch> in <repo>`. One report at the end lists what was skipped and the command that puts the project back. To have those steps
parked and asked about once at the end instead, run `litcodex config autonomy ask`; `litcodex config autonomy status`
shows the choice. On the way the LIT card counts the finished steps and, beside them, the ones that cannot go on, such as
`3/22 · 18 blocked`. A prompt without `lit` starts none of this. The
[reference](https://github.com/wjgoarxiv/litcodex/blob/main/docs/reference.md#let-a-plan-run-to-the-end) has the details.

## Settings and commands

`litcodex config` lists every setting with its value and choices and writes nothing; `litcodex config <key> <value>`
changes one. When there is a newer release, `litcodex update` installs it as a global npm package, also when you start it with
`npm exec`, and from there into Codex. Other commands you may want: `litcodex why "<prompt>"`, `litcodex prune`,
`litcodex invite`, `litcodex sessions`, `litcodex evidence`, `litcodex workflow-check` and `litcodex path`. The
[command tables](https://github.com/wjgoarxiv/litcodex/blob/main/docs/reference.md#commands) describe each one.

## Skills

Pick any skill in the Codex skill picker or mention it by scoped name, such as `$litcodex:lit-humanizer`,
`$litcodex:lit-fetch`, `$litcodex:lit-handoff` or `$litcodex:lit-scientific-visualization`. The
[skills page](https://github.com/wjgoarxiv/litcodex/blob/main/docs/skills.md) has a picture of each one.

- Loop and planning: `lit-loop` (`lit`), `litwork`, `lit-plan`, Start Work (`lit start work <approved-plan>`),
  `litgoal`, `deep-interview`, `lit-brainstorm`, `lit-crucible`, `lit-team`, `ultra-brainstorm` and `lit-handoff`.
- Review and research: `review-work`, `litresearch`, `autoresearch`, `autoconference`, `lit-fetch`,
  `wikify`, `coding-session-audit`, `lit-comprehend`, `lit-hijack` and `lit-adhd`.
- Documents, figures and screens: `lit-docx`, `lit-pptx`, `lit-xlsx`, `lit-diagram-drawer`,
  `lit-schematic`, `lit-scientific-visualization`, `lit-typographic-motion`, `lit-humanizer`, `readme-studio`,
  `frontend-ui-ux`, `visual-qa` and `browser-drive`. All of these except `lit-humanizer` and `browser-drive` now
  live in wjgoarxiv-skills; their names here are stubs: ask for one, and Codex asks y/n and installs it.
- Code: `debugging`, `refactor`, `lit-code`, `lit-commit`, `lit-burnoff`, `lit-burnoff-file`,
  `structural-search`, `lsp-setup` and `lit-init`.
- Upkeep: `litcodex-doctor`, `litcodex-report-bug` and `litcodex-contribute-bug-fix`. `rules`, `lsp`
  and `comment-checker` run on their own.

## Extensions

LitCodex carries the LitFamily core, which is complete and works on its own. 17 skills that make files and 3D scenes (decks,
documents, spreadsheets, figures, design, video and covers, 3D scenes) are LitFamily extensions, kept in the extension shelf
[wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills). Install the ones you use alongside LitCodex to
get the full LitFamily experience. Ask Codex for one you do not have and it asks one short y/n, then installs it for
you; the seven 3D skills have no stub, so they come from the offer below or `litcodex extensions install --family 3dscenes`.
Rendering a scene needs Blender, which the pack does not install. At the end of `litcodex install` and `litcodex update` a terminal gets one `[y/N]` offer of the whole pack (Enter
is No, a No is remembered, `--yes` is not consent to it). In a terminal `install`, `update` and `remove` show their plan
and ask `Install now? [y/N]`; without a terminal, and with `--yes`, `--json`, `--dry-run` or CI set, a command only
prints its plan until you add `--yes`:

```bash
litcodex extensions list
litcodex extensions install lit-docx --yes
litcodex extensions install --family figures --yes
litcodex extensions check
litcodex extensions update --yes
```

`install` stops when a same-name skill sits in `~/.agents/skills` or the project's skill folders, moves an old copy
whole to `~/.codex/extension-backups/`, copies and leaves a receipt. Without `--from <path to your clone>` it keeps a
sparse clone of the shelf in `~/.cache/litcodex/extensions-src`. `remove` refuses folders you made yourself, `check`
prints a fix line per problem, and `prune-backups --yes` deletes old backups.

To do it by hand, clone the shelf once, then run four lines from your project folder with your clone path in place
of the placeholder, for example for `lit-docx`:

```bash
git clone https://github.com/wjgoarxiv/wjgoarxiv-skills
cx="${CODEX_HOME:-$HOME/.codex}"; p="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"; for d in "$cx/skills" "$HOME/.agents/skills" "$p/.agents/skills" "$p/.codex/skills"; do [ -e "$d/lit-docx" ] && echo "found: $d/lit-docx"; done; echo "check done"
cx="${CODEX_HOME:-$HOME/.codex}"; if [ -e "$cx/skills/lit-docx" ]; then b="$cx/extension-backups/$(date +%Y%m%d-%H%M%S)"; mkdir -p "$b" && [ ! -e "$b/lit-docx" ] && mv "$cx/skills/lit-docx" "$b/lit-docx" && echo "moved aside: $b/lit-docx"; fi
cx="${CODEX_HOME:-$HOME/.codex}"; if [ -e "$cx/skills/lit-docx" ]; then echo "stopped: $cx/skills/lit-docx still exists"; else mkdir -p "$cx/skills" && cp -R "<path to your wjgoarxiv-skills clone>/variants/litcodex/lit-docx" "$cx/skills/lit-docx"; fi
cx="${CODEX_HOME:-$HOME/.codex}"; [ -f "$cx/skills/lit-docx/SKILL.md" ] && printf '{"id":"lit-docx","source":"%s","variant":"litcodex","installed_at":"%s"}\n' "<path to your wjgoarxiv-skills clone>/variants/litcodex/lit-docx" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$cx/skills/lit-docx/.litfamily-extension.json"
```

The lines look for same-name skills in every folder Codex reads, move an old copy whole to
`~/.codex/extension-backups/<date-time>/lit-docx` (Codex does not read it), copy into the empty folder, and leave a
receipt inside it. Run them again to update; run only the second line to remove. An upgrade saves files you added or changed in
LitCodex skill folders to `~/.codex/litcodex-backups/<date>/` first. Versions up to 1.0.38 left runtimes in
`~/.cache/litcodex/office` and `~/.cache/litcodex/motion-runtime`; delete them if you do not install the extensions.

## What it changes

- Codex gets the plugin, hooks and agents, plus the managed keys in `~/.codex/config.toml`. Your unrelated
  Codex settings stay as they are.
- Each project gets local records under `.litcodex/lit-loop/`, kept out of Git and packages.
- [Automatic handoff](https://github.com/wjgoarxiv/litcodex/blob/main/docs/auto-handoff.md) is on by default
  at 40% of the context window. `litcodex config auto-handoff <percent|off>` changes it for every project,
  and `lit-handoff auto off` typed in Codex turns it off in one project.
- Tests, fixtures, test helpers and the Vitest configuration live only in the repository. Neither the npm
  package nor the installed marketplace plugin includes them.

LitCodex also keeps an eye on new releases. The doctor diagnostic core never modifies Codex config, install
state or plugin state. After an eligible interactive doctor run (a successful one you start by hand) it may
show a cached advisory notice about a newer version; a detached worker keeps that notice fresh with a fixed
registry refresh saved at `~/.litcodex/update-check.json`, and installs nothing. A separate foreground
updater can install a newer global package after an eligible interactive management command. If you would
rather have neither, set `LITCODEX_NO_UPDATE_CHECK=1`. A doctor run that failed, or ran with `--json`,
`--dry-run`, in a non-TTY or CI shell, or with the opt-out set, stays side-effect-free.

## Check, fix, remove

```sh
npm exec --yes --package @litfamily/litcodex@1.1.29 -- litcodex doctor
```

`litcodex doctor` checks registration, hooks, config and host capabilities; `litcodex loop doctor` checks
the current project's loop state. If `lit` does nothing, run doctor and check that the hooks are approved
in Codex. A state lock left by a crashed process clears on its own. More fixes are under
[troubleshooting](https://github.com/wjgoarxiv/litcodex/blob/main/docs/reference.md#troubleshooting).

```sh
npm exec --yes --package @litfamily/litcodex@1.1.29 -- litcodex uninstall
```

This removes the plugin and the config LitCodex manages, and leaves your other settings alone.

## Links

[Usage reference](https://github.com/wjgoarxiv/litcodex/blob/main/docs/usage.md) ·
[Migration from the old package](https://github.com/wjgoarxiv/litcodex/blob/main/docs/npm-migration.md) ·
[CHANGELOG.md](https://github.com/wjgoarxiv/litcodex/blob/main/CHANGELOG.md) ·
[Privacy](https://github.com/wjgoarxiv/litcodex/blob/main/docs/privacy.md) ·
[Issues](https://github.com/wjgoarxiv/litcodex/issues) · MIT license ·
[Trademark policy](https://github.com/wjgoarxiv/litcodex/blob/main/TRADEMARK.md)
