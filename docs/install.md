# Installing LitCodex

[README](../README.md) · [한국어](./install-Ko-KR.md)

This page has the whole install story: the variants, what a global install prints, how to try LitCodex apart from your setup, what the installer prints, and what it will and will not touch. The [README](../README.md#install) has the short version.

## Install

You need Node.js 22 or later and Codex CLI. Then run:

```sh
npm exec --yes --package @litfamily/litcodex@1.1.32 -- litcodex install
```

The installer sets LitCodex up inside Codex. It registers the plugin, its hooks and its agents, and
it changes only the keys it manages in `~/.codex/config.toml`. Along the way it asks
which model leads and at which effort, which model helps and at which effort, and which output style you like. Once the install itself is done,
it asks one more: whether to add the short LitFamily block to the global `~/.codex/AGENTS.md` — yes writes
it, no leaves the file alone and remembers off, `install --yes` answers yes, and `--no-agent-file` skips it. If you
say yes and have not chosen before, a last question asks whether the block should also ask for no AI attribution.
On a fresh install the lead is
`gpt-6.3-astra` at `xhigh` and ordinary helpers use `gpt-6-luna` at `max`. You can pick any other model
and effort that your installed Codex lists.

Everything comes in the npm package, so there is nothing to clone and no GitHub sign-in. You need your
Codex sign-in and model access once real model work starts.

Two variants are worth knowing:

- If you want to see what would change before anything does, run `npm exec --yes --package @litfamily/litcodex@1.1.32 -- litcodex --dry-run install`.
- If you are setting up a machine without anyone at the keyboard, run `npm exec --yes --package @litfamily/litcodex@1.1.32 -- litcodex install --yes`. A `--style <id>` you pass is still used.

Want to see what the installer prints before you run it? [What you will see on screen](#what-you-will-see-on-screen) shows the questions, the receipt and the doctor check.

Coming from the old unscoped package? The [migration guide](./npm-migration.md) covers the move.

### A global command

If you would rather have `litcodex` on your `PATH`:

```sh
npm install -g @litfamily/litcodex
litcodex install
```

A global install also runs a short setup script. It prints the install line (`npx --yes @litfamily/litcodex@latest install`)
and nothing else, downloads nothing and sets nothing up. npm hides postinstall output by default, so the line may not
appear; `--foreground-scripts` shows it. `LITCODEX_POSTINSTALL_SKIP=1` (or `LITCODEX_AUTO_INSTALL=0`) prints nothing, and
`--ignore-scripts` leaves the script out.

> Without a global install, use `npm exec --yes --package @litfamily/litcodex@1.1.32 -- litcodex <command>`, such as `npm exec --yes --package @litfamily/litcodex@1.1.32 -- litcodex doctor`.

### Trying it apart from your setup

To try LitCodex without touching your existing settings, follow the
[isolated trial guide](./npm-migration.md#isolated-local-trial). It gives the trial a whole home of its
own, because with only `CODEX_HOME` changed, settings in your existing home can still be found.

### Round ends

LIT's pills end in two symbols most fonts lack, so round ends need an icon font. `litcodex install` and `litcodex update`
add one to your own font folder on macOS and Linux, with no question, when none is here; a failed or offline download
prints one `ICON_FONT:` line and the install still ends well. Windows Terminal and VS Code draw the ends themselves, so
Windows gets no font. Where no font and no such terminal is found, the gauges keep their cells and lose only the round
ends, never draw boxes. A Codex session start with no font also asks for one install in the background, at most once a
day and never waiting for it.

Your terminal picks its fonts itself: if the ends show as boxes, restart the terminal so it loads the new font, then set a
full Nerd Font as its font, or add Symbols Nerd Font Mono as its fallback font. Terminal.app has no fallback font setting,
so it takes a full Nerd Font. Install, update and doctor end with a `ROUND_ENDS:` line that says what holds and the one
thing that changes it. There is nothing to choose: the old `--round` and `--glyphs round|square` are gone, and `--glyphs
auto` is accepted and does nothing. A choice an older install saved is read as auto. For a terminal that still shows boxes,
`LITCODEX_HUD_GLYPHS=square` in the environment of the process that draws turns the round ends off.

A coding agent can read the whole procedure with `litcodex install --agent`.

### Permission modes, plugin only, update and path

`litcodex install --permission-mode safe`, `balanced` or `yolo` prints the Codex flags that start a session in that
mode. LitCodex writes no permission setting of its own. To install only the plugin, register the bundled marketplace
folder in `$CODEX_HOME/marketplaces/litcodex/` in Codex and install the plugin from it there; the status line, footer,
agent files and hooks the installer writes are not part of that route. When a same-name skill or plugin is owned by
something else, the installer stops with `INSTALL_OWNERSHIP_CONFLICT:` and says where to move it aside, and it backs
up a skill file you changed before replacing it.

Afterwards, `litcodex update` checks the registry now and installs the newest version as a global npm package and into
Codex, rolling back a copy that fails its check. `litcodex path` prints the installed plugin folder, or the install line with exit 1 before install, and
`litcodex doctor` prints an `OFFICIAL_BUILD` line and warns when your copy names another package or repository.

### Windows

The installer and the CLI shims work on Windows. Python routes that rely on POSIX directory
descriptors cannot run there, so on Windows they stop with `BLOCKED_UNSUPPORTED_PYTHON_POSIX_RUNTIME`. See [platform and prompt policy](./usage.md#install).

## What you will see on screen

Five pictures show what LitCodex prints, from the first install to your first task. Each one was captured from the
real program in a temporary home, and each caption says which lines were cut to keep the picture short. They come
from Codex CLI 0.162 and 0.163; other Codex versions may word or place hook lines a little differently.

Run interactively, the installer asks six questions: which model leads, that model's effort, which model helps, that
model's effort, which output style you like, and at what percent of the context window LIT saves a handoff (a dial; see
[automatic handoff](./auto-handoff.md#choose-the-default-when-you-install)). Each one is a card. Move with the arrow keys, or type a row's number, and press Enter; Enter alone keeps the
highlighted default: the recommended models, the recommended effort of each and your current output style. The model cards list what your installed Codex
offers; a model newer than your LitCodex carries the note "new in your Codex". The effort card after each one lists only
the efforts of the model you picked, and a model with a single effort skips it. Answered cards fold to one line each. The
last card lists the route the installer is about to write, and nothing is written until you press Enter there. After
the steps it asks about the short LitFamily block for the global `~/.codex/AGENTS.md`, with `y` and `n` or the arrow
keys. Ctrl+C stops at any card, and Esc never answers one.

A few more short questions follow, as far as they fit your computer. Enter means yes for the LitFamily block and for the
sunset footer. Enter means no for the no-attribution line, for the extension pack, and for the LIT card in the
[Tern](https://docs.stencil.so/tern) terminal. With `--yes` none of them is asked. The block goes in, the footer stays
off unless you add `--sunset-footer` too, and the other three stay out.

The cards need a terminal at least 40 columns by 12 rows. `NO_COLOR` keeps them without color, and a locale without
UTF-8 draws them in plain ASCII. Pipes, CI, `--yes`, `TERM=dumb` and smaller windows keep the plain prompts and output.
On a dark truecolor terminal the pills, the highlighted row and the buttons end round where the HUD's do, by the same
rule (see [Round ends](#round-ends)).

<p><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/screens/screen-install-questions-dark.webp" /><img src="./assets/screens/screen-install-questions-light.webp" width="688" alt="A terminal window running litcodex install. The card LIT 1/7, &quot;Lead model&quot;, says &quot;Plans and reviews the work; press Enter to take gpt-6.3-astra · xhigh.&quot; and shows the first twelve of 57 rows with gpt-6.3-astra · xhigh highlighted as the recommended lead and default. Three folded answers follow: Lead model gpt-6.3-astra · xhigh, Helper model gpt-6-luna · max, Output style ELI5 (English). The card LIT 4/7, &quot;Ready to install&quot;, lists Provider openai, Lead, Helpers and Writes ~/.codex/config.toml (managed keys only), with an Install button and &quot;Ctrl+C stop, nothing written yet&quot;." /></picture><br /><sub>Captured from a real litcodex install in a temporary home, with the round ends on. The start banner and the second and third cards are cut; each … marks a cut. The picture is from an earlier release, whose first card listed every model with every effort.</sub></p>

After that Enter one card names every check and step up front and marks each as it runs and finishes. A clean run folds
it to one line. Codex's usual messages are left out; anything else it says is kept on the receipt card. The
receipt card comes last. Start with the Status row: Ready for Codex means the plugin, the hook, the thirteen agent roles
and the managed config keys are in place and the doctor check passed. If a step fails, the step card stays, and a red
card names the stage, the reason, the code, what was left untouched and what to do next.

`litcodex uninstall` in a terminal prints one card with what was removed. When Codex refuses, everything Codex printed
comes first, unchanged, and a red card follows.

<p><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/screens/screen-install-receipt-dark.webp" /><img src="./assets/screens/screen-install-receipt-light.webp" width="620" alt="A terminal window with two moments of litcodex install. The card &quot;Installing LitCodex 1.1.5&quot; ticks Host check, Config check, Package and Marketplace, shows a spinner at Plugin, and lists Hooks, Subagents, Config and Health check as waiting. Below it four folded lines say Install steps 9 of 9 checked, LitFamily block add, No-attribution line no and LIT sunset footer show. The card &quot;LitCodex 1.1.5 is installed&quot; shows Status Ready for Codex, Plugin, Plugin path, Marketplace, Subagents, Config, Steps and AGENTS.md, and under Next says to restart Codex, approve the LitCodex hooks and start a request with lit." /></picture><br /><sub>Captured from the same install, at two moments. The Settings rows of the receipt card and the extensions notice below it are cut; each … marks a cut.</sub></p>

`litcodex doctor` is the quickest way to check the result. Most rows answer yes or no, and a clean run ends with
All checks passed.

<p><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/screens/screen-doctor-dark.webp" /><img src="./assets/screens/screen-doctor-light.webp" width="317" alt="A terminal window running litcodex doctor. Rows read &quot;binary: yes&quot;, &quot;marketplace: yes&quot;, &quot;plugin: yes&quot;, &quot;hook: yes&quot; and &quot;managed config: yes&quot;, then &quot;agents: yes&quot;, &quot;skills complete: yes&quot;, &quot;lit-handoff: yes&quot; and &quot;automatic handoff: on at 60% (command; you run /compact after the handoff)&quot;, followed by &quot;All checks passed.&quot; and a LitFamily extensions line saying none installed." /></picture><br /><sub>Captured from litcodex doctor in the same home after the install. The start banner, the rows about model routes, concurrency and updates, the warnings that a home without a Codex sign-in produces, the status-line suggestion and the film-tool lines are cut.</sub></p>

Type a request that starts with `lit` and the hook answers before the model does. It prints the five-row LIT
mark and a line that names the route it picked. The same mark appears for `handoff` and `lit now`, each with its
own name, so you can tell at a glance which mode took the request.

<p><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/screens/screen-lit-ignited-dark.webp" /><img src="./assets/screens/screen-lit-ignited-light.webp" width="543" alt="A Codex terminal window with two prompts. &quot;lit add input validation to the signup form&quot; is followed by the LIT block mark, &quot;🔥 LIT IGNITED · lit-loop 🔥&quot;, the stage line &quot;● work — ○ review — ○ done&quot; and &quot;🔥 LIT · lit-loop · turn done&quot;. &quot;handoff&quot; is followed by the same mark, &quot;🔥 LIT IGNITED · lit-handoff 🔥&quot; and its turn-done line." /></picture><br /><sub>Captured from a real Codex 0.178 session with the LitCodex hooks and a local stand-in for the model, so nothing left the machine. The startup banner, the folder-trust and hook-review screens and the model replies are cut.</sub></p>

Behind the mark, the loop keeps score in your project. A new goal starts with three criteria and none passing. Each
recorded result moves the count, and a request to complete the goal early is refused until every criterion has
passed.

<p><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/screens/screen-loop-dark.webp" /><img src="./assets/screens/screen-loop-light.webp" width="729" alt="A terminal window with loop commands. &quot;litcodex loop create &quot;Fix login&quot;&quot; prints &quot;lit-loop plan created: 1 goal(s)&quot; and the paths of the brief, goals and ledger files. &quot;litcodex loop status&quot; prints &quot;- G001-fix-login [pending] Fix login (criteria 0/3 pass)&quot;. After one record-evidence command prints &quot;lit-loop evidence recorded: G001-fix-login/C001 -&gt; pass&quot;, status shows &quot;criteria 2/3 pass&quot;. A checkpoint command follows; its output is cut." /></picture><br /><sub>Captured from the real loop commands in an empty project. The long commands are split with backslashes to fit, and the output of the second evidence command is cut. The pictures and how they were made are listed in the <a href="./assets/screens/README.md">media notes</a>.</sub></p>

## Safety

- Plans and evidence stay where you can read them. A criterion is met by recorded evidence that it
  passed; simply running a test command does not count.
- Installing leaves your unrelated Codex settings as they are. Look at the planned changes before you
  use `--reconfigure`.
- Doctor only looks: the doctor diagnostic core never modifies your Codex config, install state or
  plugin state. There are two small update helpers around it, and you can switch both off.
  - The update notice. An eligible interactive doctor run (a successful run you start by hand in a terminal) may show
    a cached advisory notice about a newer version. To keep that notice fresh, a detached background
    worker does a fixed registry refresh and saves the answer in `~/.litcodex/update-check.json`. It
    never installs anything.
  - The updater. After an eligible interactive management command, a separate foreground updater can
    install a newer global package.

  Set `LITCODEX_NO_UPDATE_CHECK=1` if you want neither. A doctor run that failed, or ran with `--json`,
  `--dry-run`, in a non-TTY or CI shell, or with that opt-out set, stays side-effect-free. See
  [privacy](./privacy.md).
- The model you pick is a setting in your config. Whether that model is open to you, and whether it
  actually runs, is up to Codex and your account. See [managed model compatibility](./usage.md#safety).
