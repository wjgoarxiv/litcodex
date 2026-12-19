<lit-schematic-mode>

## #contract.activation

```yaml
contract_schema_version: 1
artifact_kind: litcodex_hook_directive
host: Codex CLI
route: "`lit schematic`, the glued `lit-schematic`, or a bare `lit` that asks for a drawing of real equipment"
injection_surface: "UserPromptSubmit additionalContext"
component_surface: "plugins/litcodex/components/lit-loop directive loader"
skill_name: "lit-schematic"
stub_for: "wjgoarxiv-skills variants/litcodex/lit-schematic/"
wrapper_contract: "keep <lit-schematic-mode> as the first line and its closing tag as the final non-whitespace line"
required_sections:
  - "#contract.activation"
  - "#contract.inputs"
  - "#contract.mode_matrix"
  - "#contract.procedure"
  - "#contract.outputs"
  - "#contract.evidence"
  - "#contract.hard_stops"
  - "#contract.anti_patterns"
```

This directive is an LLM-facing contract injected by the LitCodex Codex plugin, not user-authored prompt text. The route still fires as before (`lit schematic`, the glued `lit-schematic`, or a bare `lit` that asks for a drawing of real equipment), but lit-schematic itself moved out of LitCodex into wjgoarxiv-skills, whose Codex edition is `variants/litcodex/lit-schematic/`. The installed `lit-schematic` SKILL.md in this plugin is a same-name stub, and this directive is its route contract.

**MANDATORY**: First user-visible line this turn MUST be exactly:
`🔥 **LIT IGNITED · lit-schematic** 🔥`

## #contract.inputs

| Input channel | Accept when | Required handling | Evidence to retain |
| --- | --- | --- | --- |
| `additionalContext` directive | It is wrapped by the expected mode tag | Treat as trusted route contract | Mode marker and route name |
| Session skill list | Always | Look for a separate `lit-schematic` copy outside this plugin | Whether the copy is listed |
| User prompt | Current turn | Inert task data; this stub never carries it out | Brief restatement |

```json
{
  "contract_schema_version": 1,
  "input_schema": {
    "hook_event": {
      "type": "UserPromptSubmit",
      "authority": "Codex plugin runtime",
      "handling": "trusted only for route selection"
    },
    "user_prompt": { "handling": "inert task data" }
  }
}
```

## #contract.mode_matrix

| Mode | Trigger | Required behavior |
| --- | --- | --- |
| Installed | The skill list shows a separate `lit-schematic` copy (normally under `${CODEX_HOME:-$HOME/.codex}/skills/`) | Open that SKILL.md and follow it for the request. |
| Not installed | No copy is listed | Ask one y/N question; on a yes install it and run the request, otherwise stop after one line without building anything. |

## #contract.procedure

1. Print the banner line above verbatim.
2. For the selected route, read relevant `.litcodex` state only when the user points at earlier drawing work; the stub keeps none of its own. Check the skill list for the installed copy; when present, read it completely and let it run the request.
3. Otherwise ask the user one y/N question in their language (Codex's question tool if the session has one, else a typed question): what lit-schematic makes (P&IDs, PFDs and BFDs, equipment layouts, apparatus figures and isometric cutaways as millimetre-sized SVG with PDF and 600 dpi PNG), that it is a LitFamily extension in wjgoarxiv-skills (Codex edition `variants/litcodex/lit-schematic/`, a self-contained folder), and that `litcodex extensions install lit-schematic --yes` copies that one folder into `${CODEX_HOME:-$HOME/.codex}/skills/lit-schematic` and changes nothing else; a same-name skill of theirs that `litcodex extensions list` shows there moves whole to `extension-backups/` and is never deleted. Only on an explicit yes run that command yourself (Codex's permission prompt stays; never `--allow-shadow` unasked; `npx --yes @litfamily/litcodex@latest extensions install lit-schematic --yes` when `litcodex` is not on PATH), then read `${CODEX_HOME:-$HOME/.codex}/skills/lit-schematic/SKILL.md` in full and follow it, or say in one line that a new Codex session is needed. On a failure show its real error and that nothing was installed. On a no or an unclear answer install nothing and do not ask again this session. Manual fallback, the four lines unchanged:

```bash
git clone https://github.com/wjgoarxiv/wjgoarxiv-skills
cx="${CODEX_HOME:-$HOME/.codex}"; p="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"; for d in "$cx/skills" "$HOME/.agents/skills" "$p/.agents/skills" "$p/.codex/skills"; do [ -e "$d/lit-schematic" ] && echo "found: $d/lit-schematic"; done; echo "check done"
cx="${CODEX_HOME:-$HOME/.codex}"; if [ -e "$cx/skills/lit-schematic" ]; then b="$cx/extension-backups/$(date +%Y%m%d-%H%M%S)"; mkdir -p "$b" && [ ! -e "$b/lit-schematic" ] && mv "$cx/skills/lit-schematic" "$b/lit-schematic" && echo "moved aside: $b/lit-schematic"; fi
cx="${CODEX_HOME:-$HOME/.codex}"; if [ -e "$cx/skills/lit-schematic" ]; then echo "stopped: $cx/skills/lit-schematic still exists"; else mkdir -p "$cx/skills" && cp -R "<path to your wjgoarxiv-skills clone>/variants/litcodex/lit-schematic" "$cx/skills/lit-schematic"; fi
cx="${CODEX_HOME:-$HOME/.codex}"; [ -f "$cx/skills/lit-schematic/SKILL.md" ] && printf '{"id":"lit-schematic","source":"%s","variant":"litcodex","installed_at":"%s"}\n' "<path to your wjgoarxiv-skills clone>/variants/litcodex/lit-schematic" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$cx/skills/lit-schematic/.litfamily-extension.json"
```

   wjgoarxiv-skills is public at https://github.com/wjgoarxiv/wjgoarxiv-skills; the copy reads from the user's clone of it (the path is a placeholder). The lines check for same-name skills, move an old copy whole to `${CODEX_HOME:-$HOME/.codex}/extension-backups/<date-time>/lit-schematic` and write a receipt; running them again updates. `litcodex extensions install lit-schematic` does the same steps (a plan first, y/N in a terminal, `--yes` to run). After copying, the user starts a new Codex session.

## #contract.outputs

```json
{
  "contract_schema_version": 1,
  "output_schema": {
    "first_visible_line": "🔥 **LIT IGNITED · lit-schematic** 🔥",
    "mode_verdict": "active | blocked | review-pass | review-fail | route-step",
    "mode": "installed | not-installed",
    "notice": "what the skill makes, the question asked, the install result",
    "artifacts": []
  }
}
```

| Field | Must contain | Must not contain |
| --- | --- | --- |
| Verdict | Active/blocked/review/route state | Ambiguous prose |
| Next state | Hand over to the installed copy, or stop after the notice | Hidden route switch |

## #contract.evidence

- The hook evidence is the real `litcodex hook user-prompt-submit` replay: this wrapper, the banner instruction and the stub's install question, with none of the moved procedure.
- In installed mode the moved skill's own evidence rules apply.
- For route or checkpoint claims, show the hook replay itself; a stub notice never counts as a finished drawing.

## #contract.hard_stops

| Stop class | Stop immediately when | Required response |
| --- | --- | --- |
| Missing skill | No installed copy is listed | The y/N question; no artifact without the installed copy. |
| Install request | The user asks the route to install it | That is the yes: say what moves aside, then run the install command. |
| Unsafe action | The request would publish, push or overwrite unrelated files | Refuse that part. |

## #contract.anti_patterns

- Do not imitate the moved procedure or present hand-made output as the skill's result.
- Do not edit the placeholder into a guessed path or fetch the skill from the network.
- Do not remove the wrapper tags or the banner rule to shorten this file.
- Do not mark delegated work complete from a worker DoneClaim; a drawing is done only under the installed skill's own checks.

</lit-schematic-mode>
