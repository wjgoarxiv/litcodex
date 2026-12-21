# Privacy and network behavior

This page describes LitCodex source behavior. It does not replace the policies of
Codex CLI, your model provider, npm, or tools that you choose to run.

## Telemetry and local records

The bundled [telemetry SessionStart handler](../plugins/litcodex/components/telemetry/src/codex-hook.ts)
is an inert compatibility stub: it returns empty output and does not write a
record or send the hook payload to an analytics service. This specific guarantee
does not mean that every LitCodex route is offline.

Workflows keep goals, evidence, and ledgers under project `.litcodex/` paths.
Research workflows can also create local result tables and reports in their
chosen output directory; for example,
[autoresearch initialization](../plugins/litcodex/skills/autoresearch/scripts/init_research.py)
creates `autoresearch-results.tsv`. These task metrics are local artifacts, not
analytics uploads. Their contents may include user-provided descriptions and
paths. Review them before sharing, backing up, or committing them. See
[state and recovery](usage.md#loop-state) for the native state layout.

## Registry traffic and updates

npm installation fetches the package and dependencies using npm. Separately, the
[update notifier](../packages/litcodex-ai/src/update-check.ts) checks a fixed npm
registry endpoint for package version metadata and caches its result at
`~/.litcodex/update-check.json`. It is eligible only after successful interactive
install or doctor commands; CI, non-TTY, JSON, dry-run, and opt-out paths skip it.
The detached notifier itself never installs an update.

The [foreground updater](../plugins/litcodex/components/auto-update/src/auto-update.ts)
is a separate active feature. Eligible management commands and the
[SessionStart updater hook](../plugins/litcodex/components/auto-update/src/cli.ts)
can check the registry, install a newer global package, refresh the managed
integration, and verify it. Its default local receipt directory is
`~/.litcodex/auto-update/`. The scoped candidate targets `@litfamily/litcodex`; this
statement does not establish that the candidate is publicly available.

Set `LITCODEX_NO_UPDATE_CHECK=1` or `NO_UPDATE_NOTIFIER=1` in the environment
inherited by LitCodex and Codex to disable both update paths.
`LITCODEX_NO_AUTO_UPDATE=1` disables the foreground updater while leaving the
separate notifier eligible. The CLI also accepts `--no-auto-update` on management
commands. These controls do not stop npm from downloading an explicitly requested
package, or prevent an external tool from making network requests.

## Icon font

Only `litcodex install`, `litcodex update` and, at most once a day, a Codex session start in an install with no font can
fetch a font, and only on macOS and Linux and only when no icon font is on this machine: one pinned archive from the
official Nerd Fonts release on GitHub, checked by SHA-256, at most 8 MiB and 60 seconds. `LITCODEX_ICON_FONT_SOURCE`
names a local copy of that archive to use in its place. The session start runs it in a detached child and never waits for
it; `$CODEX_HOME/litcodex/icon-font-try.json` holds the time of the last look so it is not tried again for a day. The font
and its licence go into your own font folder, never over a file or through a link, and
`$CODEX_HOME/litcodex/icon-font.json` records them so `litcodex uninstall` can remove them while they are unchanged. An
older install's `glyphs.json` is no longer read, and uninstall deletes it. The automatic update at a session start does not
download anything itself.

## Automatic handoff

The [automatic handoff](./auto-handoff.md) is on by default and sends nothing anywhere. It
uses five local files and no network:

- `~/.codex/litcodex/auto-handoff.json` (under `CODEX_HOME`) holds the default you chose at install or with
  `litcodex config auto-handoff`: a format version, whether the option is on, and a percent. It applies to every
  project that has no setting of its own, and `litcodex uninstall` removes it. LitCodex does not read or write it
  through a symlink, and it ignores a file it cannot read.
- `.litcodex/auto-handoff/settings.json` holds your choice once you make one with `lit-handoff auto`: a format
  version, whether the option is on, and the percent you picked. Without it the default (on, 40%) applies.
- `.litcodex/auto-handoff/<session id>.json` is a per-session record. It holds the session id, which step the
  session is in (idle, asked for a handoff, compacted, reloaded), the time of the request, the percent that
  triggered it, and the last percent seen. It holds no prompt text and no handoff content. LitCodex does not read
  or write either file through a symlink.
- `.codex/config.toml` in the project gets one marked line, `model_post_turn_compact_threshold_percent`, only when
  you turn the option on with the `lit-handoff auto on … compact` command; plain `on` removes it again. `lit-handoff auto off` removes exactly that line.
  A value you wrote there yourself is left alone.
- The hook and `litcodex doctor` read your Codex `config.toml` (from `CODEX_HOME`, else `~/.codex`) and never write
  it. They look only for the trust setting of the current project, to tell you whether Codex will compact by itself.
- The Stop hook reads the session transcript that Codex keeps under `~/.codex/sessions`, only to find the latest
  token count. It reads the last part of the file and copies nothing out of it.

After a compaction, the hook reads the project's `.handoff/HANDOFF.md` or `HANDOFF.md`, and only when the file
was written after the trigger and names this session. It passes the first 3,000 characters to the model in the
same session. Project `.litcodex/` state is gitignored and excluded from npm and marketplace payloads.

## Remembering what was shown

Two small local files keep LitCodex from repeating itself. `<LITCODEX_DATA_ROOT or ~/.litcodex>/shown-notices.jsonl`
holds one line per notice text LitCodex has shown, a short hash and a time, never the text, so the extensions
notice appears once. `.litcodex/run-end/outcomes.jsonl` in a project holds one line per finished LIT run: the time,
the session id, the skill and one word, `sent`, `nothing` or `waiting`. Neither file is read or written through a
symlink, both are capped in size, and deleting either one only brings back the earlier behaviour. Nothing leaves
your machine.

## Card colour

`litcodex screen-status` is off by default and sends nothing anywhere. It keeps one local file,
`$CODEX_HOME/litcodex/screen-status.json`, with a format version, whether the card is coloured and,
once chosen, that it is for a white window or for 256 colours.

`litcodex sunset` is off by default and sends nothing anywhere. It keeps one local file,
`$CODEX_HOME/litcodex/sunset.json`, with a format version, your answer and what `off` needs to put `config.toml` back.
While it is on, Codex hands the local LIT card server a snapshot of the thread (model, folder, usage) once a second;
the server draws it and keeps none of it.

## Model and tool work

Running model work uses your configured Codex host and provider. Prompts, selected
repository content, and tool results can enter that session's model context.
Research, public-page retrieval, browser tools, and commands you authorize may
contact their own external services. LitCodex's inert telemetry hook does not
disable those host or tool paths. Check the effective permissions and provider
configuration before using sensitive data.

Installation writes managed Codex integration files; workflow artifacts remain
local until a host, user, backup service, or authorized command shares them.
Uninstalling the plugin is not a data-erasure request to model providers or other
services. For reports, share minimal sanitized excerpts rather than whole homes,
transcripts, or evidence directories. See [support](../SUPPORT.md) and
[security reporting](../SECURITY.md).
