# Automatic handoff

[README](../README.md) · [한국어](./auto-handoff-Ko-KR.md)

A long session eventually runs out of room, and the next context starts without what this one learned. A
handoff file carries that knowledge across. This feature writes the handoff for you when the conversation
reaches a size, so you never have to watch the context meter.

It is on by default, at 80% of the context window, and `lit-handoff auto off` turns it off. Once the
conversation reaches the percent in force, the Stop hook has the model save a handoff and start no other work in
that turn. The conversation is then compacted, by Codex itself or by you with `/compact`, and the next context
opens with the handoff that was just saved. In a project that never gets that far, nothing is written.

## Choose the default when you install

The installer asks at what percent of the context window LIT writes a handoff note. It is a dial: ←/→ move five
points, ↑/↓ one point, a typed number sets the value, `o` turns it off and Enter takes it. Enter on a card you did not
touch changes nothing. The answer is saved as your default for every project in
`~/.codex/litcodex/auto-handoff.json`, not in a project.

A script or an agent gives the same answer with a flag, and the card is then skipped:

```sh
litcodex install --auto-handoff 70
litcodex install --auto-handoff off
```

`litcodex config auto-handoff 70` changes it later without installing again, and `litcodex config auto-handoff status`
says what is set. `--yes`, `--json`, `--dry-run`, CI and a pipe never ask and never change it.

Four things can set the percent, and the first one that speaks wins: the environment variables, then a project's own
`lit-handoff auto on 60` or `lit-handoff auto off`, then your default, then 80. An `off` typed in one project beats your
default there. `lit-handoff auto status`, `litcodex doctor` and the colours of the `ctx` figure in the HUD all follow
that order, and the status reply names it with "your default for every project".

Your default saves the note and asks you to run `/compact`. It does not write the Codex compaction key, because that key
belongs to one trusted project. Where you want Codex to compact by itself, type `lit-handoff auto on 70 compact` in that
project. The dial warns when your percent is at or above the point where Codex compacts on its own.

## Choose another percent

Send this as your whole prompt. 60 is only an example; any whole number from 1 to 99 works:

```text
lit-handoff auto on 60
```

LitCodex answers at once, and the prompt never reaches the model. Codex shows the reply under "Blocked by
hook", which is how it displays a prompt that a hook answered by itself. Plain `on 60` saves the handoff at 60% and
then reminds you to run `/compact`; add `compact` to let Codex compact by itself:

```text
lit-handoff auto on 60 compact
```

The picture below was taken before `compact` became a separate word, so its reply shows what `on 60 compact` says
now.

<p><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/auto-handoff/auto-handoff-on-dark.webp" /><img src="./assets/auto-handoff/auto-handoff-on-light.webp" width="764" alt="A Codex terminal window. The prompt &quot;lit-handoff auto on 60&quot; is followed by &quot;Blocked by hook&quot; and the reply &quot;Automatic handoff is ON at 60%. When a conversation reaches 60% of the context window, Codex is asked to save a handoff. After the handoff is saved you will be asked to run /compact yourself.&quot;" /></picture></p>

With `compact`, the command also writes your percent into the project's `.codex/config.toml`, as a marked block
at the top of the file:

```toml
# litcodex automatic handoff (managed by `lit-handoff auto`; `lit-handoff auto off` removes it)
model_post_turn_compact_threshold_percent = 60
```

That key tells Codex to compact as soon as a turn ends at or above 60%, so the turn that saved the handoff is
followed by the compaction without you typing anything. It needs Codex CLI 0.158 or newer, and Codex reads a
project's own `.codex/config.toml` only after you trust the project. LitCodex checks that trust in your Codex
config, and in a project you have not trusted yet the reply ends differently: "Codex reads the project
.codex/config.toml only after you trust this project, so until then you will be asked to run /compact yourself."
When the project file already sets that key by hand, LitCodex leaves your line alone and says so in the reply.

## Check it and turn it off

`lit-handoff auto status` tells you what is set, where the setting came from (the default, your default, your command or the
environment) and how the compaction will happen. `lit-handoff auto off` turns the feature off and keeps your number
for next time; sending `lit-handoff auto on` with no number later brings that number back, or 80 when you never
chose one.

<p><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/auto-handoff/auto-handoff-status-off-dark.webp" /><img src="./assets/auto-handoff/auto-handoff-status-off-light.webp" width="764" alt="A Codex terminal window with two prompts. &quot;lit-handoff auto status&quot; is followed by &quot;Blocked by hook&quot; and &quot;Automatic handoff is ON at 60% (set by command). After the handoff is saved you will be asked to run /compact yourself.&quot; Then &quot;lit-handoff auto off&quot; is followed by &quot;Blocked by hook&quot; and &quot;Automatic handoff is OFF. Your last percent (60%) is kept for next time.&quot;" /></picture></p>

Turning it off removes only the marked block from `.codex/config.toml`, and the file goes away when nothing else
was in it. The same cleanup happens when the feature ends up off some other way, such as
`LITCODEX_AUTO_HANDOFF=0`: the next hook run or `lit-handoff auto` prompt removes the block, and `litcodex doctor`
warns while it is still there. A deleted settings file puts the feature back on its default percent, which that
block no longer matches, so the block goes too.

On the default, and after plain `on`, `.codex/config.toml` stays as you wrote it (plain `on` removes a block an
earlier `on … compact` wrote). You run `/compact` yourself after the handoff, or send `lit-handoff auto on compact`
to have Codex do it. Only a whole number from 1 to 99 is accepted; anything else leaves
the setting as it was, and other words after `lit-handoff auto` get the usage line back. When LitCodex cannot read
the settings file, your choice is unknown and the feature stays off.

## When the conversation reaches your percent

Each time a turn ends, the Stop hook reads how much of the context window the last model request used. That is
the same number Codex compares with its own compaction setting, so the two agree on when the line is crossed.

At or above your percent, the hook holds the turn open and asks the model to save the handoff now with the
lit-handoff skill, add a line `Auto-handoff session: <session id>` so the next context can find this session's
file, read the file back, and then tell you one plain line. The model starts no other work in that turn. The hook
asks once per crossing, and asks again only after the context has dropped below your percent and climbed back.

The line you see depends on who compacts. When Codex will compact by itself, it reads "Handoff saved. Codex
compacts the conversation next." Otherwise it reads "Handoff saved. Run /compact now.", and you type `/compact`.
While you are still on the default, that line goes on: "To let Codex do this itself, send `lit-handoff auto on compact`."
Sending it is your choice; the line only names it, and nothing is written to `.codex/config.toml` until you do.

<p><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/auto-handoff/auto-handoff-saved-dark.webp" /><img src="./assets/auto-handoff/auto-handoff-saved-light.webp" width="764" alt="A Codex terminal window. The model's line &quot;Handoff saved. Run /compact now.&quot; is followed by the prompt &quot;/compact&quot;." /></picture></p>

After the compaction, LitCodex gives the model the opening of the handoff this session just saved, with its path,
once, and asks it to read the whole file before it continues. A handoff written before the trigger, or one that
names another session, is left out.

Choose a percent below the point where Codex compacts on its own. Otherwise Codex can compact before the handoff
is saved, and `litcodex doctor` warns when your percent reaches that point.

## During a Start Work run or a lit-loop goal

A run is meant to go on without you, so ending its turn for the handoff would leave it standing. While this session
owns an active Start Work run with an open row, or has an open goal in its own lit-loop ledger, the hook still asks for
the handoff at your percent, but the model then goes on with the current row in the same turn. The line you see
instead reads "Handoff saved. The run goes on: if Codex compacts during this turn, the run reloads the handoff and
continues by itself; after a compaction between turns (/compact) it waits for your next prompt, because Codex hooks
cannot send a prompt." The hook also fires on a Stop that Start Work has already continued, since a run's turn is
mostly made of those, and its per-session record still keeps it to once per crossing.

Codex compacts inside a long turn by itself and then runs the SessionStart hook with source `compact`; LitCodex puts
the handoff opening there together with one line telling the model to read the file and continue the current row,
and the turn goes on. No Codex hook can send a prompt or ask Codex to compact, so after a compaction between turns,
from `/compact` or from the project key once a turn has ended, the run waits for your next prompt, which then carries
the same line once. `lit-handoff auto status` says this in full, and `litcodex doctor` prints a short
`run resume after compaction` line under `automatic handoff`.

Just before any compaction, manual or automatic, Codex runs the PreCompact hook, and LitCodex writes a short note
for this session: the Start Work plan it is running, how many rows are done, the current row (never one that waits on
you with `BLOCKED:`) and `git status --short`. The compact SessionStart, or your next prompt after a `/compact`, brings
that note back once, naming a root `HANDOFF.md` from the last two hours first. A helper's compaction writes and
reloads nothing for the main session.

## Use environment variables instead

If you would rather set it per shell, start Codex with both variables:

```sh
LITCODEX_AUTO_HANDOFF=1 LITCODEX_AUTO_HANDOFF_PERCENT=60 codex
```

While they are set they take priority over the command, and `lit-handoff auto on` says so in its reply.
`LITCODEX_AUTO_HANDOFF=0` turns the feature off. The environment never writes the project's `.codex/config.toml`,
so unless that file already asks Codex to compact, you run `/compact` yourself after the handoff. A percent outside
1 to 99, or one that is not a whole number, leaves the feature off, and `litcodex doctor` says why.

## Check it from the shell

`litcodex doctor` prints one `automatic handoff` line that matches what the prompts report; on the default it
reads ``on at 80% (default; you run /compact after the handoff, or send `lit-handoff auto on compact` so Codex does it)``. Below are three runs in the same project, from
an earlier version in which the feature started off and plain `on` also compacted: before it was turned on, after `lit-handoff auto on 60` in a
trusted project, and with the environment variables after it was turned off again.

<p><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/auto-handoff/auto-handoff-doctor-dark.webp" /><img src="./assets/auto-handoff/auto-handoff-doctor-light.webp" width="836" alt="A terminal window with three runs of litcodex doctor, each cut down to one line: &quot;automatic handoff: on at 80% (default; you run /compact after the handoff)&quot;, then &quot;automatic handoff: on at 60% (command; you run /compact after the handoff)&quot;, then, run as LITCODEX_AUTO_HANDOFF=1 LITCODEX_AUTO_HANDOFF_PERCENT=60 litcodex doctor, &quot;automatic handoff: on at 60% (environment; you run /compact after the handoff)&quot;." /></picture></p>

Doctor also warns when your percent sits at or above Codex's own compaction point, when the project file
compacts below your percent, and when a marked block is left over after the option was turned off.

Your choice and the per-session records live in `.litcodex/auto-handoff/` inside the project, on your machine and
out of Git. See [privacy](./privacy.md#automatic-handoff). The pictures and how they were made are listed in the
[media notes](./assets/auto-handoff/README.md).
