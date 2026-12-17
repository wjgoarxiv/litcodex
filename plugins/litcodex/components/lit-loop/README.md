# @litcodex/lit-loop

The **lit-loop** component of [LitCodex](../../../../README.md) — the bare-`lit` trigger, the Codex
`UserPromptSubmit` hook, and the durable loop runtime.

This package is bundled and installed by [`@litfamily/litcodex`](https://www.npmjs.com/package/@litfamily/litcodex);
you normally don't install it directly.

## What it does

Typing a bare **`lit`** (bounded — `split`, `literal`, `litmus` do not trigger) in Codex makes the
hook inject a `<lit-loop-mode>` directive that puts the agent into **lit-loop**: an evidence-bound,
autonomous work loop that maintains durable state, verifies progress, checkpoints evidence, and
continues until the work is genuinely done or blocked. The same hook also routes bounded phrases such
as `lit plan`, `lit review`, `lit research`, `lit goal`, and `lit start work`; code spans/fences and
slash-command-style mentions are ignored except the explicit `/litresearch` research route.

The first `lit …` of a session gets the full activation. A repeat of the same mode arrives as a short
`<lit-loop-continue>` note (at most 600 bytes, no skill re-read), a different mode switches with its full
activation, a bare `lit` over an active Start Work plan, a published plan or open goals resumes that work, and
`lit new …` or `lit restart …` starts again in full. The hook keeps one small record per session under
`.litcodex/lit-reentry/` and PostCompact deletes it; a missing or unreadable record means a full activation.
Exact bare `handoff` and `lit-scientific-visualization` prompts are dedicated standalone routes. The
scientific route injects its `<lit-scientific-visualization-mode>` envelope plus the bundled same-name stub
(the skill moved to wjgoarxiv-skills), while quoted, fenced, mixed, slash-style, scoped, and near-miss forms
remain inert. The `lit schematic` route likewise injects the lit-schematic stub, and a film request names the
lit-typographic-motion stub without holding the turn.

## Automatic handoff

This component also carries the automatic handoff, on by default at 80% of the context window. The exact prompt
`lit-handoff auto off` turns it off, and `lit-handoff auto on <percent> [compact]` (or `status`) changes or shows it without
reaching the model. The Stop hook reads the context percent from the session transcript and, once per crossing,
asks the model to save a handoff. The PostCompact hook, the SessionStart hook (source `compact`) and the next prompt bring the fresh
handoff back once. `src/auto-handoff-settings.ts` holds the switch and the project `.codex/config.toml`
line, `src/auto-handoff.ts` holds the crossing and reload logic, and the
[automatic handoff page](../../../../docs/auto-handoff.md) explains it for users.

## Loop state

Durable state lives under `.litcodex/lit-loop/` in the project:

| File | Role |
| --- | --- |
| `brief.md` | the run brief |
| `goals.json` | the plan + goals + success criteria |
| `ledger.jsonl` | append-only event ledger |
| `evidence/` | captured evidence artifacts |

Writes are atomic (tmp + fsync + rename) and corruption is recovered to a timestamped `.bak`, never
auto-discarded.

### Platform boundary

The descriptor-bound guarantees used by the lit-loop filesystem helpers are POSIX-only. Node has no
Windows directory-descriptor or `openat`/`dir_fd` equivalent, and Python's `dir_fd` APIs are Unix-only.
Descriptor-dependent Python routes therefore fail closed on Windows with
`BLOCKED_UNSUPPORTED_PYTHON_POSIX_RUNTIME`; Windows support is partial and does not claim exact parity.

## Commands

`litcodex loop create | status | run | checkpoint | record-evidence | doctor` — see the
[repository README](../../../../README.md) for the full loop model.

## License

MIT — see [LICENSE](./LICENSE).
