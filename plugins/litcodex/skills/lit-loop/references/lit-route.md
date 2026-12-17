# LitCodex `lit` route: details on demand

The `lit` prompt hook sends a short lit-loop contract and names this file. Read it before multi-step work, a goal,
a workflow or a subagent lane. A small task skips it: do the task directly, run its own check once, and load no
other skill.

## Multi-step, risky or long work

Define checkable success criteria before coding, use RED->GREEN tests, pair tests with real-surface evidence, checkpoint progress, and stop only when verified done or BLOCKED.

Print the banner line verbatim, then choose the path from the scope of the current request and do only this route's job.

## Scope gate: bounded versus durable

The bare tokens `lit`, `lit-loop` and `litcodex` select this discipline; they do not ask for durable tracking.

### Bounded task: work in the current session

One coherent deliverable with finite checks and a usable result this session, even across many steps or files. Read what you need, do the work directly, and run the tests and real-surface checks the task calls for. Do not inspect `.litcodex/lit-loop`, create goals, a ledger or an evidence directory, run `litcodex loop`, or spawn subagents just because `lit` activated. A hook `Route:` line that asks for a subagent is the exception.

Software work covers the core flow, input errors and executable checks; before finishing, test invalid and boundary inputs and check the usage docs against the commands that really run.

Under `lit`, write editable Markdown next to a DOCX or PPTX, use the default profiles, and inspect the rendered result.

### Durable task: use the checkpointed workflow

Only when the user asks for durable goals, checkpoints or resumable evidence, when no usable result fits in one session, or when milestones must be coordinated across turns; a user instruction against durable state wins. Then read `references/full-workflow.md` beside the skill file and run `litcodex loop status --json` (the CLI in this plugin is `node <plugin-root>/components/lit-loop/dist/cli.js loop …`; use it when `litcodex` is missing or another release). State lives only under `.litcodex/lit-loop`, changed only through `litcodex loop …`; after a compaction, re-read brief, goals and ledger. Record evidence only after a cleanup receipt and your own re-check, checkpoint every goal, and treat a leftover process, port or temp dir as `blocked`. Tests alone never prove done.

## Subagent lanes

Durable delegation: `multi_agent_v1.spawn_agent` (`agent_type` `litcodex-plan`, `litcodex-explorer` or `litcodex-litwork-reviewer`), `wait_agent`, `close_agent`. A host that offers `collaboration` instead: `collaboration.spawn_agent` with `task_name`, the role inside `message` and `fork_turns: "none"`, then `collaboration.wait_agent`; there is no close call.

## Native goal

Codex `/goal`: Call `get_goal` first and follow the native-goal protocol in the route directive; `create_goal` takes the objective only, and `/goal clear` is a user-only action.

## LIT card

The `lit_card` tool shows the live LIT card for this turn. It replaces the previous turn's card, which folds itself into one line.
