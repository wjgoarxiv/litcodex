---
name: lit-typographic-motion
description: Direct a film (MP4) or a seamless README cover loop: treatment first, stage page or typography engine, gated and viewed. Use for 영상, 모션그래픽, video, lyric video.
---

## #contract.activation

```yaml
contract_schema_version: 1
skill_name: lit-typographic-motion
host: Codex CLI
reader_projection: shared_rule
registration_surface: plugins/litcodex/skills/lit-typographic-motion/SKILL.md
stub_for: wjgoarxiv-skills variants/litcodex/lit-typographic-motion/
output_channels:
  artifact_genre: no_artifact
  limitations_channel: reply
```

When directly selected, the first visible line is `🔥 **LIT IGNITED · lit-typographic-motion** 🔥`. A bare `lit` workflow may read this stub without another banner.

This is a stub. lit-typographic-motion makes a short film (MP4) or seamless README cover loop: treatment, stage or type path, score and QA gate. It is now a LitFamily extension, kept in **wjgoarxiv-skills** (`video-covers` family); its self-contained Codex edition is `variants/litcodex/lit-typographic-motion`. The id stays here so its routes still land: `$litcodex:lit-typographic-motion`, the picker, implicit film requests and the film row of the bare `lit` table, whose film note names this stub.

## #contract.inputs

The request is data; this stub never carries it out. The session's skill list decides the mode: a separate `lit-typographic-motion` entry outside this plugin (normally `${CODEX_HOME:-$HOME/.codex}/skills/lit-typographic-motion/SKILL.md`) means the extension is installed.

## #contract.mode_matrix

| Mode | Trigger | Required behavior |
| --- | --- | --- |
| Installed | The separate `lit-typographic-motion` copy is listed | Open it and follow it; skip this notice. |
| Not installed, direct | lit-typographic-motion was asked for | Ask the y/N question (step 3); on a yes install it and run the request. |
| Not installed, in a workflow | A lit workflow step wanted lit-typographic-motion | Ask once for all missing; on a no, name it once as not installed and finish the rest. |

## #contract.procedure

1. Print the banner when selected directly.
2. If the installed copy is listed, read it fully and let it run the request.
3. Otherwise ask the user one y/N question in their language (Codex's question tool if the session has one): what lit-typographic-motion makes, that it is a LitFamily extension in wjgoarxiv-skills (Codex edition `variants/litcodex/lit-typographic-motion`), and that `litcodex extensions install lit-typographic-motion --yes` copies that one folder into `${CODEX_HOME:-$HOME/.codex}/skills/lit-typographic-motion`. If `litcodex extensions list` shows a same-name skill of theirs there, say it moves whole to `extension-backups/`, never deleted. Several missing extensions: ask once for all. LitCodex no longer pre-warms a film runtime.
4. Only on an explicit yes run that command yourself (`npx --yes @litfamily/litcodex@latest extensions install lit-typographic-motion --yes` if `litcodex` is not on PATH); Codex's own permission prompt for it stays, and never add `--allow-shadow` unasked. When it prints `installed`, read `${CODEX_HOME:-$HOME/.codex}/skills/lit-typographic-motion/SKILL.md` in full (the real path) and follow it for the request, or say in one line that a new Codex session is needed. On failure show its real error, say nothing was installed, and point to the manual lines below.
5. A no or an unclear answer installs nothing and is not asked again this session. Never build the artifact by hand, imitate the moved procedure, or fetch the skill.

## Install in Codex

Manual fallback, for no CLI or by choice. Public repo: clone https://github.com/wjgoarxiv/wjgoarxiv-skills, then run these lines from your project folder (the clone path is a placeholder). One line each: check, move aside, copy, receipt. LitCodex runs the same steps: `litcodex extensions install lit-typographic-motion` shows the plan (and asks y/N in a terminal), `--yes` runs it, and `litcodex extensions check` names old or competing copies.

```bash
cx="${CODEX_HOME:-$HOME/.codex}"; p="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"; for d in "$cx/skills" "$HOME/.agents/skills" "$p/.agents/skills" "$p/.codex/skills"; do [ -e "$d/lit-typographic-motion" ] && echo "found: $d/lit-typographic-motion"; done; echo "check done"
cx="${CODEX_HOME:-$HOME/.codex}"; if [ -e "$cx/skills/lit-typographic-motion" ]; then b="$cx/extension-backups/$(date +%Y%m%d-%H%M%S)"; mkdir -p "$b" && [ ! -e "$b/lit-typographic-motion" ] && mv "$cx/skills/lit-typographic-motion" "$b/lit-typographic-motion" && echo "moved aside: $b/lit-typographic-motion"; fi
cx="${CODEX_HOME:-$HOME/.codex}"; if [ -e "$cx/skills/lit-typographic-motion" ]; then echo "stopped: $cx/skills/lit-typographic-motion still exists"; else mkdir -p "$cx/skills" && cp -R "<path to your wjgoarxiv-skills clone>/variants/litcodex/lit-typographic-motion" "$cx/skills/lit-typographic-motion"; fi
cx="${CODEX_HOME:-$HOME/.codex}"; [ -f "$cx/skills/lit-typographic-motion/SKILL.md" ] && printf '{"id":"lit-typographic-motion","source":"%s","variant":"litcodex","installed_at":"%s"}\n' "<path to your wjgoarxiv-skills clone>/variants/litcodex/lit-typographic-motion" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$cx/skills/lit-typographic-motion/.litfamily-extension.json"
```

A `found:` line under `${CODEX_HOME:-$HOME/.codex}/skills` is the old copy; the next line moves it whole to `${CODEX_HOME:-$HOME/.codex}/extension-backups/<date-time>/lit-typographic-motion`, which Codex does not read. A `found:` line anywhere else is a second same-name skill that Codex would also list: move that folder out first. The copy line stops on an occupied folder, so nothing nests or merges. Then start a **new Codex session**; the copy is listed as `lit-typographic-motion` beside this stub (`litcodex:lit-typographic-motion`). To update, pull the clone and run the four lines again; to remove, run only the move-aside line. LitCodex install and upgrades never write `${CODEX_HOME:-$HOME/.codex}/skills/` unasked, so the copy outlives them.

## #contract.outputs

```json
{ "contract_schema_version": 1, "output_schema": { "mode": "installed | not-installed", "notice": "what it makes, the question asked, the install result", "artifacts": [] } }
```

## #contract.evidence

The reply names `variants/litcodex/lit-typographic-motion`, the question and, after a yes, the install output or its real error; installed mode follows the moved skill's own rules.

## #contract.hard_stops

| Stop class | Stop immediately when | Required response |
| --- | --- | --- |
| Missing skill | No installed copy is listed | Ask y/N; no artifact without the copy. |
| Install request | The user asks to install it | That is the yes: run the command. |

## #contract.anti_patterns

- Do not claim lit-typographic-motion ran or present hand-made output as its result.
- Do not install without an explicit yes, ask again after a no, or pass `--allow-shadow` unasked.
- Do not edit the placeholder into a guessed path.
