# LitCodex usage reference

[Quick start](../README.md) · [한국어](./usage-Ko-KR.md)

Here is the discipline behind a LitCodex run: a plan is ready only when each item has a binary check; a slice closes only after its real surface leaves an artifact and QA resources are torn down. A green test run alone is not completion.

```mermaid
flowchart TD
    R["a request<br/>make it better"] --> DI["<b>deep-interview</b><br/>turn it into a decision-complete brief"]
    DI --> P["<b>lit-plan</b><br/>objective · non-goals<br/>action / output / <b>binary verification</b>"]
    P --> GATE{"user approves?"}
    GATE -->|no| P
    GATE -->|yes| SW["<b>start&#45;work</b><br/>execute one slice"]

    subgraph LOOP["each slice: RED to GREEN to SURFACE to CLEAN"]
        SW --> RED["failing test first"]
        RED --> GREEN["smallest change that passes"]
        GREEN --> SURF["exercise the <b>real surface</b><br/>not just the test"]
        SURF --> CLEAN["tear down · cleanup receipt"]
    end

    CLEAN --> EV{"evidence complete?"}
    EV -->|"tests only"| SW
    EV -->|"artifact + receipt"| RW["<b>review-work</b><br/>scope · evidence · payload<br/>security · real surface"]
    RW -->|findings| SW
    RW -->|clean| HO["<b>lit-handoff</b><br/>resumable packet"]

    style GATE fill:#fff3cd,stroke:#856404
    style EV fill:#fff3cd,stroke:#856404
    style SURF fill:#d4edda,stroke:#155724
    style RW fill:#d1ecf1,stroke:#0c5460
```

## What is LitCodex

LitCodex installs a `UserPromptSubmit` hook. A bare `lit` injects `<lit-loop-mode>` and starts **lit-loop**;
the runtime stores goals, criteria, and evidence under `.litcodex/lit-loop`. A goal completes only when every
criterion has passing evidence. Blocked work remains incomplete.

Codex contributes the hook and marketplace entry points; LitCodex's compiled components apply routing and model policy before recording durable loop state. The installed catalog exposes 48 skills.

```mermaid
flowchart LR
    subgraph CX["Codex CLI"]
        HK["hooks"]; MP["marketplace"]
    end
    subgraph LX["LitCodex plugin"]
        COMP["compiled components<br/>lit-loop · rules · lsp<br/>start&#45;work&#45;continuation"]
        MODEL["model policy<br/>lead vs subagent split"]
        LEDGER[("durable ledger")]
    end
    HK --> COMP --> LEDGER
    MP --> LX
    COMP --> MODEL
    LX --> S["48 skills"]
```

The same plugin provides planning, review, research, status, comprehension, handoff, and local-knowledge
surfaces. The Codex skill picker exposes the bundled library, including `autoconference`, `autoresearch`,
`browser-drive`, `coding-session-audit`, `comment-checker`, `debugging`, `frontend-ui-ux`, `lit-brainstorm`, `lit-commit`, `lit-crucible`, `lit-init`, `lit-korean`, `lit-fetch`,
`litcodex-contribute-bug-fix`, `litcodex-doctor`, `litcodex-report-bug`, `lsp`, `lsp-setup`, `lit-code`,
`refactor`, `lit-burnoff`, `lit-schematic`, `lit-hijack`, `lit-adhd`, `readme-studio`, `structural-search`, `lit-team`, `ultra-brainstorm`, `visual-qa`, and `wikify`.

Release history belongs in [CHANGELOG.md](../CHANGELOG.md). The package carries the runtime marketplace
payload and stages it at `~/.codex/marketplaces/litcodex`; installation does not clone GitHub or require
GitHub credentials. Tests, fixtures, test helpers, and Vitest configuration remain tracked repository coverage and are excluded from npm and installed marketplace payloads.

Repository presence is not enough to ship a runnable skill. The packed payload must contain either the allowlisted self-contained procedure or the corpus it names, and every referenced path must resolve before a fresh installation is considered ready.

```mermaid
flowchart LR
    SK["a skill"] --> Q{"does it declare<br/>a capability?"}
    Q -->|"self-contained<br/>procedure"| AL["explicit allowlist entry<br/>with a written reason"]
    Q -->|"needs a corpus"| C["corpus must resolve<br/>inside the <b>packed payload</b>"]
    AL --> G1
    C --> G1["<b>payload-substance</b>"]
    G1 --> G2["<b>cross-product parity</b><br/>one product cannot ship a stub<br/>where the family ships substance"]
    G2 --> G3["<b>referenced-path resolution</b><br/>every path in a SKILL.md<br/>must exist in the tarball"]
    G3 --> OK["installs and works<br/>on a machine that has<br/>nothing else"]
    style C fill:#d4edda,stroke:#155724
    style OK fill:#d4edda,stroke:#155724
```

### Skill rename compatibility

The skill picker lists the new `lit-*` ids, including `lit-burnoff-file` for focused single-file cleanup.
Explicit leading bare skill names invoke their installed bodies. Previous names and their scoped
mentions redirect for one release and print a deprecation note; they are removed in the next minor.
See [the rename table](../CHANGELOG.md#unreleased). Codex has no command-file slash surface for these skills,
so compatibility is implemented in UserPromptSubmit. Code spans, slash paths, and ordinary prose stay inert.
Install/update compares the managed marketplace manifest and SHA-256 tree, then replaces the tree atomically.
This removes old skill directories even at the same package version and preserves user skills outside the managed marketplace.


## Install

> To try LitCodex apart from your own setup, follow the
> [isolated trial procedure](./npm-migration.md#isolated-local-trial). `CODEX_HOME` alone does not isolate
> config discovery from the existing home.

The recommended path is one command:

```sh
npm exec --yes --package @litfamily/litcodex@1.1.31 -- litcodex install
```

This registers the marketplace and plugin, wires `UserPromptSubmit`, installs the litwork agents, and makes a
non-destructive update to `~/.codex/config.toml`. Preview the plan first:

```sh
npm exec --yes --package @litfamily/litcodex@1.1.31 -- litcodex --dry-run install
```

> Without a global install, run later commands as `npm exec --yes --package @litfamily/litcodex@1.1.31 -- litcodex <command>`, for example
> `npm exec --yes --package @litfamily/litcodex@1.1.31 -- litcodex doctor`.

For a persistent `litcodex` command, install globally and then install the plugin:

```sh
npm install -g @litfamily/litcodex
litcodex install
```

The global install's postinstall step prints only that second line and sets nothing up by itself, but npm hides
postinstall output by default, so the line may not appear; with `--foreground-scripts` it does.
`LITCODEX_POSTINSTALL_SKIP=1` (or `LITCODEX_AUTO_INSTALL=0`) prints nothing.

For an unattended install, use `litcodex install --yes` (or `npm exec --yes --package @litfamily/litcodex@1.1.31 -- litcodex install --yes`).
Model, style, and confirmation prompts are skipped with `--yes`, `CI` (even empty), non-TTY input/output,
`--no-tui`, `--json`, or `--dry-run`. An explicit `--style <id>` still applies on installation.
`NO_COLOR` (even empty) keeps interactive choices available with plain prompts and no ANSI escapes.
`TERM=dumb` and non-UTF-8 locales also use plain output and the `LIT` text wordmark.

### Windows / PowerShell

npm on Windows installs `codex` as a `.cmd`, `.exe`, or — in some PowerShell-managed setups — a
`codex.ps1`-only shim. Since 0.3.66 the installer spawns `codex.cmd`/`codex.bat` through `ComSpec`
(`cmd.exe /d /s /c`) and reads the Codex version from stdout; this release additionally routes a
`codex.ps1`-only PATH through `powershell -NoProfile -ExecutionPolicy Bypass -File`. If an install
fails with `LITCODEX_INSTALL_CODEX_VERSION_UNSUPPORTED · codex-version-unrecognized`, you are almost
certainly running a pre-0.3.66 copy from the npx cache; run the pinned recovery command:

```powershell
npm exec --yes --package @litfamily/litcodex@1.1.31 -- litcodex install
```

> `npx` caches packages, so a bare `npm exec --package @litfamily/litcodex -- litcodex` can keep executing an older cached version.
> Pinning the version (`@1.1.31` or `@latest`) forces npx past the stale cache entry.

Lit-loop's descriptor-bound filesystem guarantees are POSIX-only. Node does not expose the Windows
directory-descriptor and `openat`/`dir_fd` contract these checks require, and Python's `dir_fd` APIs
are Unix-only. On Windows, descriptor-dependent Python routes fail closed with
`BLOCKED_UNSUPPORTED_PYTHON_POSIX_RUNTIME`; this is expected partial support, not a parity claim.

## Activate lit

In the Codex composer, type:

```text
lit add input validation to the signup form
```

The hook routes bounded phrases to the matching mode. `split`, `literal`, and `litmus` do not trigger it.
Code spans and fences are ignored; slash-command-style mentions are ignored except the explicit `/litresearch` research route and `/$litcodex:<skill>`, the form the `/` menu of Tern writes.
Exact bare `handoff` and exact bare `lit-scientific-visualization` are separate routes.
Each exact-only hook route loads its own discipline context.

### Make one small thing

Start in an empty project with a task you can inspect:

```text
lit build a single-file HTML task list in this folder. Do not install dependencies.
Check adding and completing a task, and record anything you could not verify.
```

Look for the result, the checks actually performed, and the unfinished work. A status mark confirms
routing; it does not prove the page works. Type `lit now` to hear where the work stands and what you have to do. Before
leaving the session, send exact bare `handoff` as its own message. In the next session, ask Codex
to read that packet and the project goals before continuing.

| Step | What stays with the work |
| --- | --- |
| Plan | A goal with checks that can pass or fail |
| Make | A small result you can inspect |
| Verify | Evidence for each completed criterion; blockers stay open |
| Hand off | Decisions, remaining work, and where to resume |

Native Codex goals and the local loop ledger have separate boundaries. When the native goal tools are
missing, the agent keeps the local records and says that it could not sync the Codex goal. A paused or
blocked native goal needs the documented recovery step below; a handoff does not silently resume it.

## The lit command family

| Type this | Mode | What it does |
| --- | --- | --- |
| `lit` or `lit-loop` | **lit-loop** | Durable, evidence-checkpointed execution |
| `litwork` | **litwork** | Outcome-first work with manual-QA evidence |
| `lit-plan` or `lit plan` | **lit-plan** | Planning-only, bounded plan with evidence and a Final DoneClaim; once the plan is saved, type `go` within 2 hours in the same session to start it. Paths outside the project go on `Scope roots: <path> (<actions>)` lines, and the Stop hook names a missing one once |
| `deep-interview` or `lit deep interview` | **deep-interview** | Planning-only discovery for ambiguous briefs |
| `lit crucible`, `lit crucible .litcodex/plans/<name>.md`, `lit-crucible <brief>` | **lit-crucible** | Stress-tests a plan before and while it runs, choosing the job from what the project holds. Your own brief, or no plan at all, gets the planning packet. A plan nothing has ticked yet gets a premortem: causes it could fail, with the row each would hit, the points where the run needs you, and what to watch for. A running plan, or one with ticked rows, gets exactly one of `CONTINUE`, `FIX` or `STOP` from a fresh helper that can only read (where the host has no helper, the session judges itself). Which plan: a path you type, else the run of this session, else the plan waiting on your `yes`, else the only one with open rows; if several are open it asks. It never writes a plan or ends a run. The Start Work Stop hook suggests the check once per row, together with its second "no row changed" nudge |
| `lit brainstorm`, `lit ideation` or `lit idea` | **lit-brainstorm** | Many different options, then a short list to pick from; nothing is built |
| `lit schematic` or `lit-schematic` | **lit-schematic** | Draw real equipment as SVG, PDF and PNG: P&ID, PFD, apparatus figure or isometric cutaway; a bare `lit` with such a request reaches it too |
| `lit hijack` or `lit-hijack` | **lit-hijack** | Port a technique someone else published (post, article, repo, PDF) into your own skill: provenance and licence first, a spec without the source wording, a separate build, a before and after proof |
| `lit now`, `lit 지금`, `lit 현황` or `lit 어디까지` | **lit-adhd** | Where this session stands and what you do now; a new session gets the card of your recent sessions. A plain question that is the whole message ("What should I do now?") gets the same answer, and `lit adhd` and `lit rewind` are the same as `lit now` |
| `lit now` in a new session, or `lit now detail` | **lit-adhd** | Read-only. The new session gets the verdict card across recent Codex sessions, about six lines: what changed since your last look (proven finishes only), the one action with its fingerprint and exact input, why and what happens if not, at most two waiting items (a push or publish only as `네 확인 필요` / `Your call`), and a coverage line; `지금 할 일 없음` only when every record was read. `lit now detail` is the KPI board, from any session, in six sections: do this now (one plain action, one reason and what to type), at a glance (done, in progress, waiting on you and left, with an overall bar), milestones (one row per plan with its bar), done lately, still to do, and up to five reminders shaped `thing → what to do`. It adds the per-session list: what each session asked, which are running, idle, done or waiting on you, the gauges and paused work. A finished session is offered for review, and with nothing else to do the step comes from the `## Next` list of this worktree's HANDOFF note. `lit continue` resumes a paused loop at its stage |
| `litgoal` or `lit goal` | **litgoal** | Set and keep the finish line: bind an objective and criteria into the loop state that lit-loop and Start Work run toward |
| `lit ultra-brainstorm <topic>` | **ultra-brainstorm** | Ask how many cheap idea agents to run (100 suggested, with a cost line), fan them out with one lens each, reduce, judge and return a top ten saved under `.litcodex/brainstorm/` |
| `lit team <goal>` | **lit-team** | This session orchestrates sub-agents, a fan-out, herdr panes or worktrees, wakes stalled members, merges, re-verifies and sends one report; no member commits |
| `lit-comprehend` or `comprehend` | **lit-comprehend** | Build a self-contained explainer outside the worktree |
| `review-work` or `lit review` | **review-work** | Read-only plan review before Start Work and work review after it; auto-picked from what exists, or forced with `lit review plan` or `lit review work` |
| `review-plan`, `lit plan review` or `lit 계획 리뷰` | **review-work** | The plan review on its own route: read-only, and it also audits the plan's dependency matrix and `## Orchestration` section |
| `litresearch`, `/litresearch`, or `lit research` | **litresearch** | Research journal separating facts, hypotheses, sources, and uncertainty |
| `lit start work <plan-name>` | **Start Work** | Execute an approved plan with durable evidence. A run you start yourself saves a restore point, runs every local step without asking and skips only forbidden actions, which the end report lists with the restore command; `litcodex config autonomy ask` makes it park them instead and ask once at the end (`lit approve`, exactly `lit approve x`, `lit deny`, `lit clear`, `lit skip-row`; see the Start Work runs section below). `lit pause`/`lit resume` hold and restart a run in either mode, and the run closes itself when its `## Done when` `check:` passes. Type `lit cancel` (`lit 취소`) to end a run from any window or folder of the project. `go` answers lit-plan's question as `yes` does, for 2 hours. |
| exact bare `handoff` | **lit-handoff** | Create or refresh a secret-safe continuation packet |
| exact bare `lit-scientific-visualization` | **lit-scientific-visualization** | Load the publication plotting adapter through the hook |

The first `lit …` of a session sends the full activation. A later `lit …` that names the same mode gets a short
note that the mode is already active: nothing is read, created or reset again. `lit plan` after `lit` switches,
and sends the plan activation once. A bare `lit` or `lit continue` never switches: it carries on whichever mode is active, and over an active Start Work plan, a published
plan or open goals says it is resuming that work and makes no new plan. `lit new …`, `lit restart …`, a new
session and the first `lit` after a compaction start over in full. A bare `lit` with no task and no work in
flight asks what to start. Start Work always sends its full activation, because its prompt carries the grant.
The hook keeps this per session under `.litcodex/lit-reentry/`; a missing or unreadable file means a full
activation. Standalone skills can also be selected by exact ID
from the Codex picker or with a scoped mention, including `$litcodex:lit-handoff` and
`$litcodex:lit-scientific-visualization`.
For report or proposal output, bare `lit` loads `lit-docx`; for slide or presentation output it loads `lit-pptx`; a count-only request such as "a 10-slide deck in neo-brutalism" counts as a slide request. Both are loaded when both formats are requested. Explicit picker or `$litcodex:lit-docx` and `$litcodex:lit-pptx` selection also works. Both skills now live in wjgoarxiv-skills and bring their own pinned tools; until you copy them into `~/.codex/skills/`, their LitCodex stubs answer with the copy command.

## Start Work runs

A Start Work run reads an approved plan from `.litcodex/plans/`, ticks its rows and closes when the `## Done when`
check passes. One setting, `autonomy`, decides how it treats the steps it must not take alone.

| | `zero-touch`: the run that does not ask | `ask`: the run that asks |
| --- | --- | --- |
| Chosen when | A run you start yourself (a typed `lit start work`, or `yes` or `go` to the plan question) and nothing is set | A run the model starts by itself and nothing is set, or `litcodex config autonomy ask` |
| Before the first step | A restore point is saved | Nothing is saved |
| A forbidden step | Refused, recorded as a skipped step, never parked | Parked with its exact text and folder |
| An ordinary local step | Runs | Runs when the guard can read it; otherwise parked |
| The end | One report: rows done, `BLOCKED:` reasons, skipped steps as commands, the restore command | One inbox, answered by `lit approve`, `lit approve x`, `lit deny`, `lit clear`, `lit skip-row [N]`, `lit pause` or `lit resume` |

`litcodex config autonomy zero-touch`, `ask` or `status` writes and reads `<CODEX_HOME>/litcodex/autonomy.json`
(`{"autonomy":"zero-touch"}` or `{"autonomy":"ask"}`). A stored value wins, and a change applies to the next run.

**The restore point.** At the start of a zero-touch run LitCodex records the project in a private bare Git store,
`.litcodex/snapshots.git`, as `refs/runs/<work-id>`, through a private index, so the project's own Git is never touched.
It leaves out `.git`, the state folder (only `.litcodex/plans` is kept), `node_modules`, `.env*`, `*.pem`, `*.key`, `id_*`
and any file over 5 MB. A folder that holds a Git repository of its own is not saved, and a restore never touches it. In a
project over 500 MB or 50,000 files the largest folders are left out until the rest fits, and the copy is
`refs/partial/<work-id>`. The start and the end report name those folders. The run refuses to delete one of them whole;
any other change or delete in there cannot be undone. The last five runs are kept. When there is no Git, too many files
stand directly in the project folder, or the copy takes more than 60 seconds, the run says so once and continues as `ask`.

The end report prints the exact command, ready to paste. It is the `restore <work-id> [--exact] --cwd <project>` command
of the Start Work component's own CLI, which lives in the plugin folder that `litcodex path` prints. It writes the
saved files back where they differ, also over newer edits; with `--exact` it takes away files made since the start too.
Nothing is deleted: what a restore writes over or takes away is first moved to a folder in `.litcodex/restored-over/`, and
the answer names that folder and the files. A file older than the run that was never saved stays, and the answer names it.

**What a zero-touch run refuses.** A push, a publish, a tag, a version bump and a reset; a commit outside the run
charter and every command that makes one (merge, cherry-pick, revert, rebase, `am`, pull, a branch switch before a
commit) or rewrites history; secrets and settings, including commands that print a saved credential or the whole Git
config; writes into `.git`, the state folder, or outside the project and the temp folders; a download piped into a
shell; and any command that asks for administrator rights. A JavaScript or Python script the run wrote may start a program
when the same command, typed, would run; a start LitCodex cannot read is refused. A command is judged by what it does, so
text that is only written to a file may mention any of these. Everything else local runs. Secrets, Codex settings and the Codex
home stay refused in both modes and are never parked.

**Both modes.**

- A plan line `Run charter: commit on <branch> in <repo>` lets the run commit on that branch after your typed start, and
  a `Scope roots: <path> (<actions>)` line grants a folder only while your typed start covers the line as written.
  `goal: native` arms Codex's own goal, which always ends.
- Another Codex session in the same project may read while a run goes on and may not change anything. After the owner has
  been idle for 2 hours, a typed `lit start work` in the other session takes the run over.
- A helper lane silent for 30 minutes is named in the inbox with the command that closes it
  (`lane-finalize`, usable only by the session that owns the run).
- When parallel writers split the ledger (`LEDGER_CONFLICT`), `repair-ledger --cwd <path>`, a command of the same CLI, keeps the event the state
  file holds, moves the losing lines to `.litcodex/lit-loop/ledger.quarantine.jsonl` and refuses a conflict it cannot
  decide.
- A `## Done when` line that LitCodex cannot run is handed to the model once and then reported as not run, and the run
  still closes.
- A `## Done when` check that times out is reported once; if it times out again with the plan unchanged, the run closes
  and its closing line tells you to run the check yourself.

## Commands

| Command | Purpose |
| --- | --- |
| `litcodex install` | Register the LitCodex plugin and hook |
| `litcodex doctor` | Diagnose installation, loop state, host capabilities, and effective config |
| `litcodex uninstall` | Remove the plugin and LitCodex-managed config |
| `litcodex update` | Check the npm registry now and install the newest LitCodex as a global npm package and into Codex; a copy that fails its check is rolled back |
| `litcodex extensions list`, `check`, `install`, `update`, `remove`, `prune-backups`, `prune-versions` | Manage the 17 LitFamily extensions in `~/.codex/skills/`; in a terminal `install`, `update` and `remove` show the plan and ask `[y/N]`, otherwise every write is a dry run until `--yes`. `prune-versions` removes nothing: Codex keeps one copy of each |
| `litcodex config` | Show every setting with its value and choices; writes nothing |
| `litcodex config <key> <value>` | Change one setting: `autonomy`, `park-notice`, `receipt-gate`, `verify-nudge`, `agentFile`, `attribution`, `mark`, `club`, `look`, `motion`, `accent`, `appearance`, `band`, `notify`, `spinner`, `glyphs`, `screen-status`, `sunset`. A wrong key or value exits 64 and writes nothing |
| `litcodex config mark on\|meta\|off` | How extension engines mark the files they make: visible mark and metadata, metadata only, or none |
| `litcodex config club on\|off` | Show the club look on the card once an inviter is recorded |
| `litcodex config autonomy zero-touch\|ask\|status` | Pick the Start Work run that does not ask or the run that asks; see the Start Work runs section below |
| `litcodex config migrate` | Preview or apply managed Codex config keys |
| `litcodex why "<prompt>"` | Show which route a prompt takes and the rule that chose it; writes nothing |
| `litcodex prune [--json]` | Report the AGENTS.md text Codex loads every session, with token estimates and lines that restate the repository; changes no file. The whole prompt `lit prune` shows the same report in the thread |
| `litcodex invite [@<github-id>]` | Record who invited you, on this machine only (the first inviter stays); bare `invite` prints the line to share. The whole prompt `lit invite @<id>` does the same |
| `litcodex sessions [--json]` | List this project's live LIT sessions, newest first, with the run each owns and its open goal |
| `litcodex evidence [--session <id>]` | Print the goal's criteria, helper lanes and gates. Writes nothing |
| `litcodex workflow-check [--json]` | Report whether Codex has hooks, plugins, goals and helper agents on; changes nothing |
| `litcodex workflow-stage <family> <stage>` | Move the card's workflow map (`main`, `research` or `loop`) |
| `litcodex install --permission-mode safe\|balanced\|yolo` | Print the Codex flags that start a session in that mode; LitCodex writes no permission setting |
| `litcodex hook user-prompt-submit` | Run the host hook entrypoint |
| `node <plugin folder>/components/wikify-knowledge/dist/cli.js query <words>` | Print the accepted wikify records that match the words; read-only. `event capture` and `review save` are the other two verbs |
| `litcodex loop create` | Derive goals and criteria from a brief |
| `litcodex loop status --json` | Inspect loop state as JSON |
| `litcodex loop run` | Select the next runnable goal |
| `litcodex loop record-evidence` | Record a criterion pass, fail, or blocked result |
| `litcodex loop checkpoint` | Complete a goal only when every criterion passes |
| `litcodex loop steer --decision <d> --reason "<why>"` | Record a steering decision (`continue`, `narrow`, `widen`, `pivot`, `stop`); `loop status` shows the last one |
| `litcodex loop doctor` | Diagnose or recover loop state |
| `litcodex hud` | Watch the most recently active LIT session's card live from a second terminal window |
| `litcodex statusline` | Print the LIT status as one line for a status line command; always exits 0 |
| `litcodex run [-- <codex args>]` | Run Codex in this terminal with the live LIT card in the bottom rows |
| `litcodex path` | Print the installed plugin folder; before install it prints the install line and exits 1 |
| `litcodex sunset on\|off\|status` | Show the LIT sunset in the footer of the terminal `codex` (off by default) |
| `litcodex screen-status on\|off\|status` | Colour the hook card; terminal `codex` only (off by default) |
| `litcodex screen-status light\|dark\|truecolor\|256` | Fit that colour to a white window, or to 256 colours |

## Automatic handoff

Automatic handoff is on by default, at 40% of the context window. The [automatic handoff page](./auto-handoff.md)
explains it in plain words; this section lists the pieces for anyone reading the hook setup.

| Piece | Where it lives | What it does |
| --- | --- | --- |
| Switch | prompt `lit-handoff auto off`, `on <percent> [compact]`, `status`; or `LITCODEX_AUTO_HANDOFF=0` / `=1` with `LITCODEX_AUTO_HANDOFF_PERCENT` | On at 40% unless turned off; chooses another percent (1 to 99). The command blocks the prompt so the model never sees it. |
| Watch and ask | Stop hook, `litcodex hook stop` | Reads the last token count from the session transcript and, at or above the percent, blocks the stop once per crossing with the instruction to save the handoff. `stop_hook_active` triggers it only while this session's Start Work run or lit-loop goal is open, and then the instruction says to continue the current row in the same turn. |
| Compact | project `.codex/config.toml` key `model_post_turn_compact_threshold_percent`, or the user's `/compact` | Codex compacts after the handoff turn when the key is set and the project is trusted in the Codex config (Codex CLI 0.158 or newer); otherwise the model asks the user to run `/compact`. |
| Note the compaction | PostCompact hook, `litcodex hook post-compact` | Marks a session that asked for a handoff as compacted. |
| Bring it back | SessionStart hook (source `compact`), `litcodex hook session-start`, and the next UserPromptSubmit | Injects the start of this session's fresh handoff once. A stale handoff, or one without this session's marker line, is refused. With a Start Work run or lit-loop goal open it adds one line to read the handoff and continue the current row; no Codex hook can send a prompt, so after a compaction between turns that line waits for the user's next prompt. |
| Show the state | `litcodex doctor` line `automatic handoff`, and `lit-handoff auto status` | Reports off or on, the percent, where it came from, and warns when the percent reaches Codex's own compaction point. |

The handoff file follows the [lit-handoff](../plugins/litcodex/skills/lit-handoff/SKILL.md) destination rules and
carries the line `Auto-handoff session: <session id>`, which is how the reload recognizes it. See
[privacy](./privacy.md#automatic-handoff) for the files involved.

## Watch LIT in a second window

`litcodex hud` draws, in any second terminal window or tab, the LIT card of the Codex session where LIT was active
most recently: the running LIT skill, the workflow map, the next open task and the tool running now with its
clock. Activity is the latest prompt, tool start or tool end the LIT hooks recorded, so the HUD follows the session
you are working in, an older resumed one included. The HUD also names the short session id, the project folder and
when LIT last heard from the session, as far as the window has room. A `--session` prefix that matches several sessions says how many it matched.
When `litcodex install` or the auto-updater has put a newer LitCodex in place than the one the session loaded, the
card and the HUD say `↻ restart to <version>`; restart Codex to load it.

| Flag | Effect |
| --- | --- |
| `--session <id>` | Follow one session, by exact id or a unique prefix, instead of the most recently active |
| `--once` | Print one plain frame and exit |
| `--help` | Show the command's usage |

On a dark terminal at least 40 columns wide that announces 24-bit or 256 colours the HUD is one framed card:

- The title holds the running skill, or the stack of paused and running ones, and a state word at its right end.
- The first two rows hold the stage map with the live child agents, and the task gauge, the next task and the running
  tool. Child agents and other sessions follow in aligned columns, then the LIT skill in use.
- The bottom edge holds context use, the five-hour and weekly limits, the branch, the folder, how long ago LIT heard
  from the session and its short id. Each is drawn only when it is known, and the rightmost go first in a narrow
  window.
- In a window of 60 columns or more a sun, stars and a sea take cells the card leaves empty, and the card grows by up
  to three rows for them when the window has the rows. A low window keeps the title and the newest rows.

It moves while LIT works and for two seconds after a recorded completion, and stands still otherwise. Moving it reads
no record and adds about 18 KB a second of terminal output. Narrower windows, a light background, terminals that
announce neither, `NO_COLOR` and `--once` get the card as plain lines. `COLORTERM` or Windows Terminal's `WT_SESSION`
counts as truecolor; a `TERM` ending in `256color` without either gets the same card with the nearest 256-colour
values, and never a 24-bit escape. Terminal.app is 256-colour and light by default, so with no `COLORFGBG` it keeps the
plain lines until the terminal answers that its background is dark. `LITCODEX_HUD_COLORS=256` or `truecolor` (`24bit`
means the same) asks for the card at that depth anyway; over SSH, where `COLORTERM` is usually not forwarded, `truecolor`
brings the 24-bit colours back. `litcodex doctor` says what this shell gets, and why, on its `HUD_COLOUR:` line; the same
decision covers `litcodex run` and `litcodex statusline`.

In colour the HUD asks the terminal once for its background (OSC 11), and no answer counts as dark unless `COLORFGBG`
says light. The answer arrives on the keyboard, so the HUD holds the keyboard raw while it runs and gives it back on the
way out. Ctrl-C, Ctrl-\ and Ctrl-Z work as usual; other keys do nothing. `NO_COLOR`, `--once` and a pipe ask nothing.

The ends of pills and gauges follow one rule, with nothing to choose. They are round in Windows Terminal, VS Code, kitty,
WezTerm and Ghostty, or when the name of an installed font says it is a Nerd Font (`litcodex install` and `litcodex update`
add one on macOS and Linux); over SSH only the terminal counts. Where neither holds, a gauge keeps its cells and draws no
round ends and no brackets. One answer holds for the framed card, the truecolor lines of a narrower window, `litcodex run`,
the sunset footer, the coloured chat card and the install cards, so round and square ends never mix. The one way out is
`LITCODEX_HUD_GLYPHS=square`, for a terminal that shows boxes; it works in the HUD, `litcodex run`, the install cards
and the hooks, and the footer gets no such variable from Codex unless its environment sets it. A choice an older install
saved is read as auto. `litcodex doctor` ends with a `ROUND_ENDS:` line that says what holds and the one thing that
changes it.

The HUD reads the thread pointers under `$CODEX_HOME/litcodex/lit-loop/threads/` and the session's small records under
`.litcodex/` in its project. For the usage figures on the framed card it also reads the end of that session's own
Codex rollout, at most once in five seconds and only after the file changed. It writes no file and starts no process.
A record that exists but cannot be read (corrupt, oversized, symlinked or unreadable) shows as one
`cannot read …` line. On a terminal it uses the alternate screen; Ctrl-C, SIGTERM and SIGHUP restore the screen
and cursor and exit 0. Output is plain text when `NO_COLOR` is set or stdout is not a terminal. Tested on macOS.

## Threads on the card

While child agents run under the main thread, or another session of the project moved or reported in the last 15
minutes, the card and the text HUD list them under the workflow row: the chain parent first, then a `N lanes in
parallel` line and one row per child agent, with other sessions last: running ones first, then idle ones, then the
rest, newest first in each group. A session whose turn has closed reads `idle`, a Start Work run another session
finished shows `done` for a minute and then leaves. No terminal or pane is named: hooks can run under a Codex process
shared by every session, so a pane read there would be another session's. Each session's state comes from a small record under `.litcodex/liveness/`, written by the
PostToolUse and Stop hooks. At most four rows are shown and the rest are counted as
`+N more`. A row shows a gauge such as `▉▉░░░ 2/5` only when both numbers are known; otherwise it says what is
known in words (`step 4`, `3 steps`, `starting`) and the desktop card adds a moving pulse. The children come from
the plugin's `SubagentStart` and `SubagentStop` hooks, which
print nothing and fail open, and from the child's own tool calls. Each child keeps a small file under
`.litcodex/lane-state/<session>/` with its id, display name, agent type and counts; no prompt, command or message
is stored, and files older than a day are dropped.

## Card colour

`litcodex screen-status on|off|status` is a user-level switch for the colour of the LIT card that the
UserPromptSubmit and Stop hooks print. It is off by default and stored in `$CODEX_HOME/litcodex/screen-status.json`
(atomic write, never through a symlink); `LITCODEX_SCREEN_STATUS=1|0` overrides it. When on, the card gets a
sunset LIT pill, a pill around the current stage and a horizon row with a low sun, and turns amber when the turn waits
on you; `NO_COLOR` keeps it plain, and without colour the words are the same. The hook input does
not name the client, and the Codex desktop app and IDE show colour codes as raw text, so colour is for terminal
`codex` users only.

A hook also cannot see the window and runs with the environment of whichever terminal started Codex's server. Its colours
therefore follow two saved choices. `litcodex screen-status light` is for a white window: words in the window's own ink,
colour on the pills, the marks and the horizon; `dark`, the default, goes back. `litcodex screen-status 256` is for a
terminal without 24-bit colour, and `truecolor` goes back. `litcodex sunset status` names both choices.

`litcodex statusline` prints one line for a status line command. It reads optional JSON on stdin (at most
64 KiB, for at most 200 ms) in the Claude-compatible shape: `session_id`, `cwd` or `workspace.current_dir`. It
shows that session when LIT knows it, else the newest LIT session in that folder, else the newest LIT session,
with the same records as `litcodex hud`. The line holds the route, the stage map and the running tool with its
clock, cut to `COLUMNS` cells. The route is coloured unless `NO_COLOR` is set. With nothing to show, or on any
error, it prints an empty line; the exit code is always 0. Codex itself
runs no status line command; its footer is the next section.

## Codex footer

`litcodex sunset on|off|status` chooses the LIT sunset for the footer of the terminal `codex`. Codex 0.172 and later let
one MCP tool draw its status line, behind the experimental `tui_extensions_statusline` feature. `on` checks that this
Codex lists the feature, then sets it to `true` under `[features]` and sets `status_line_provider` under `[tui]` in
`$CODEX_HOME/config.toml` to the plugin's `lit_statusline` tool; after the write Codex loads the config once, and when it
cannot, the file is put back. `off` removes the choice and returns the feature to its earlier value, and uninstall does
the same. Your `status_line` items are kept and shown beside the sunset. Another provider, an explicit `"default"` and a
config with dotted or inline `tui`/`features` keys are left alone, with a pointer to `/statusline`.

The LIT card server draws the rows from Codex's snapshot of the thread and the same records as `litcodex hud`, once a
second, and writes nothing. It asks the terminal for its size: three rows from 64 columns by 24 rows, one line below
that. Codex's shared background server has no terminal; there the sun stands first and the words follow it, so a narrow
window such as a phone's keeps the sun and loses only the end of each line (Windows is not tested yet). Items that need
Git or the network (`branch-changes`, `pull-request-number`) and `task-progress` are not shown. Under `litcodex run` the
footer goes back to the built-in one, since the panel is the sunset.

The installer asks about it once in a terminal, and one line under a LIT activation mentions it once; the answer is kept
in `$CODEX_HOME/litcodex/sunset.json`.

## Codex with a LIT panel

`litcodex run [-- <codex args>]` starts the `codex` found on PATH in a pseudo-terminal shorter than the
real terminal by the panel's rows, in the same folder and environment. Everything after `--` reaches Codex unchanged; before it the
command takes only `--help` and `--dry-run`. Keys pass to Codex byte for byte. Codex's output goes through a filter
that rewrites every scroll region (`ESC[r`, `ESC[;r`, `ESC[t;br`) to end at Codex's last row, and that holds back
an unfinished escape sequence (CSI, an OSC or DCS string until BEL or ST, a lone ESC) or UTF-8 character at the
end of a read until the rest arrives. A held tail is written after 50 ms even when it is still unfinished.

On a dark terminal of at least 60 columns and 24 rows that announces 24-bit or 256 colours the panel is the framed card of `litcodex hud`: seven
rows, or nine from 34 terminal rows on. It moves about ten times a second while LIT works and for two seconds after a
recorded completion; moving it reads no record, and only changed rows are written. Elsewhere (a smaller window, a light
background, a terminal that announces neither 256 colours nor truecolor, `NO_COLOR`) it is four rows: the route with the turn's
clock, the stage map, the running step and one checklist row. Codex asks the terminal for its background by itself; the
panel reads that answer as it passes, asks nothing of its own, and falls back to `COLORFGBG`. It is drawn inside a cursor save and restore after each read that ends between whole sequences, never while
Codex holds a saved cursor of its own (`ESC7` or `ESC[s` not yet restored), and on its own timer when its text
changed (once a second, or a tenth of one while the card moves). After a held tail was forced out, or after Codex reset the terminal (`ESC c`, `ESC[!p`), the scroll region
is set again before the next draw. It shows the newest session whose thread pointer names the run's folder and whose
LIT activity is newer than the start of the run; before that it invites you to type `lit <task>`. It reads the records
`litcodex hud` reads, never a Codex rollout, so it shows no context or limit figures, and writes no file. A resize waits until nothing is held, ending a
forced-out, still-open sequence with CAN, then sets the new scroll region, clears the screen, redraws the panel and
resizes Codex; below 40×12 the panel is dropped and Codex gets the whole screen.

Every way out restores the terminal: raw mode ends, the scroll region is reset, the panel rows are cleared and the
cursor goes below Codex. When Codex exits by itself, that is all, and the exit code is Codex's (128 + n when signal
n ended it). SIGINT, SIGTERM or SIGHUP to `litcodex run` is passed on to Codex, and an uncaught error stops Codex;
its last output still reaches the terminal, and the wrapper waits up to 1.5 s for it to exit. Because Codex may not
have undone its own terminal modes then, the restore first leaves the alternate screen and turns off bracketed
paste, focus reporting, alternate scroll, mouse reporting and the pushed keyboard flags. The exit code is then
128 + n for the signal, or 1 after an error.

Ctrl-Z does not suspend Codex inside `litcodex run` (tested on macOS with Codex 0.163.0). The key reaches Codex like
any other, and Codex keeps running: its own stop goes to a process group inside the pseudo-terminal that has no
job-control shell. Quit with Ctrl-C, or run plain `codex` when you need job control.

`node-pty` 1.1.0 is an optional dependency that only this command loads. When it cannot load, stdin or stdout is
not a terminal, the terminal is smaller than 40×12, or the pseudo-terminal does not start, one note goes to stderr
(dimmed on a terminal unless `NO_COLOR` is set) and Codex runs with the terminal's own stdio. Without `codex` on
PATH the command exits 127. On macOS the npm build of node-pty 1.1.0 ships its `spawn-helper` without the execute
bit. The LitCodex postinstall step and `litcodex run` set it, but only on the copy under the package's own
`node_modules`; a node-pty found anywhere else is left as it is. When the helper is still not executable, the note
names it and says to run `chmod +x` on it.

## Loop state

LitCodex writes state in the current project root:

```text
.litcodex/lit-loop/
├── brief.md       # original task brief
├── goals.json     # goals, criteria, and status
├── ledger.jsonl   # append-only audit trail
└── evidence/      # real-surface evidence per criterion
```

Writes are atomic. A damaged `goals.json` is preserved as a `.bak` and reported rather than silently
overwritten. The separate Wikify authority is `.litcodex/knowledge/claims.jsonl`; only reviewed, accepted
records can be injected by the local hook. Project `.litcodex/` state is gitignored and excluded from npm and
marketplace payloads.

## Verify it worked

Run:

```sh
litcodex doctor
litcodex loop doctor
```

`doctor` reports plugin registration, hook wiring, config state, and loop health. A credentialless installed
probe can pack the current package in an isolated home, run `litcodex install --no-tui --codex-autonomous --json`,
and require a healthy `litcodex doctor --json`; model execution is `NOT_REQUESTED` in that scope.

## Safety

- Completion is evidence-bound: every success criterion must pass before a goal is complete.
- Doctor diagnostic checks are read-only. Eligible interactive management commands can separately run the foreground updater and install a newer global package; see [privacy and update controls](privacy.md).
- Unrelated keys in `~/.codex/config.toml` are preserved. Use `--dry-run` before any reviewed reconfiguration.
- Detached update notices are cache-only and user-mediated. The foreground update barrier can be disabled with
  `--no-auto-update` or `LITCODEX_NO_AUTO_UPDATE=1`.
- An eligible interactive doctor may show a cached advisory notice. A detached worker performs a fixed registry
  refresh and records it at `~/.litcodex/update-check.json`; it never installs an update automatically.
- Failed, `--json`, `--dry-run`, non-TTY, CI, and opt-out paths stay side-effect-free.

### Host limits

These are facts about Codex that the Start Work autopilot works around. It cannot remove them.

- `BLOCKED: codex exec does not show a hook's systemMessage.` In exec mode, the parked-step inbox and the park ping
  reach you only through the model's reply, so read that reply before you type `lit approve` or `lit approve x`.
- `BLOCKED: Codex runs hooks outside its sandbox.` The Stop hook, the steps that `lit approve` replays, and the
  `## Done when` check all run with your account's rights. LitCodex limits what they can do: it seals the shown list's
  digest, the consent and the Done-when line under `CODEX_HOME`, and it does not run a list or check line that
  changed after you saw it.
- `BLOCKED: the guard reads command text, not what a program does.` A script inside the project can do whatever
  its author wrote, so review project scripts before you approve a run that calls them.

<details>
<summary>Managed model and config compatibility</summary>

On fresh installs, the default lead route is `gpt-6.3-astra` with `xhigh` effort and the default helper route is
`gpt-6-luna` with `max`. An explicit managed `--reconfigure` applies the selected route and does not override an
explicit model choice. This is the product's selected route, not a claim about host metadata, entitlement, or model
execution.

The models and efforts themselves come from your installed Codex. The installer asks it with
`codex debug models --bundled` and `codex debug models`, which also works offline and without a login. Whatever Codex
lists can be picked in the menu or with `--model`, `--effort`, `--subagent-model` and `--subagent-effort`. A new model
therefore needs a newer Codex, not a new LitCodex release. It shows in the menu with the note "new in your Codex".
If you name it without `--effort`, it gets `xhigh` when Codex lists that effort for it, and Codex's own default otherwise.
Models that Codex hides from its own picker are not offered. The default route does not change by itself when a new
model appears.

LitCodex still ships its own `model-catalog.json`. It holds what Codex does not know: the default and recommended
routes, the short names `astra`, `sol`, `terra` and `luna`, and the safety limits for old models. It is also the
fallback list when Codex cannot answer. A model name that neither list knows is refused.

Efforts differ by model, and a few limits for old models stay whatever Codex lists: `gpt-5.5` takes `high` and `xhigh`,
`gpt-5.6` takes `high` to `max`, `gpt-5.6-terra` takes `low` to `ultra`, and `gpt-5.6-luna` takes `low` to `max`. The
first two are not in the menu; name them with `--model`. `--model luna` keeps the legacy `model = "gpt-5.6-luna"` route and max effort.
The recommended coding-lead alternative is `gpt-6.2-sol` with `xhigh`; `gpt-6.2-astra`, `gpt-6-astra`, `gpt-6.1-sol`, `gpt-6-sol` and GPT-5.6 Sol remain selectable as previous-generation options, and a config that already names one of them keeps it. The catalog has no retirement metadata for the GPT-5.6 Sol, Terra, or Luna ids.
The catalog marks `gpt-5.5` as retiring on 2026-10-14 with an upgrade to `gpt-5.6-sol`; users need no recurring
`-m gpt-5.5` workaround.

An ordinary install or update never rewrites an already configured model. Existing customized and provider-qualified root models that pass the existing safety policy remain preserved by a
normal reinstall; a route whose effort the model does not support (such as `gpt-5.6-luna` with `ultra`) fails closed unchanged. Existing explicit Sol representations remain preserved by
a normal install. A one-time reviewed `litcodex install --reconfigure` updates an existing root to the selected
alias, removes its old root context/compaction overrides, and preserves unrelated keys. Fresh installs and explicit
managed reconfiguration leave `model_context_window` and `model_auto_compact_token_limit` unset so Codex applies host
defaults. Existing default-looking user root values and valid role TOMLs are not reset by an ordinary reinstall.

Bundled litwork routing is explicit: `litcodex-plan`, `litcodex-momus`, and `litcodex-litwork-reviewer` use
`gpt-6.3-astra` with `xhigh`; `litcodex-explorer`, `litcodex-librarian`, and `litcodex-metis` use
`gpt-6-luna` with `max`. The installer validates these TOMLs before writing, copies all six named-role developer
instructions unchanged, and treats route-looking text inside those instructions as data. It rejects unknown or
unsafe routes, such as `gpt-5.6-luna` or `gpt-6-luna` with `ultra`.

Since 0.4.2 the interactive installer asks for the LEAD model (plans and reviews) and the HELPER
model (spawned/delegated agents) with numbered menus, drawn as question cards on a terminal, and shows the model
route before any write. For each it asks for the model first and then for that model's effort, the recommended one
listed first; a model with a single effort skips the second question. The menus and the flags take the models and efforts that your installed Codex lists, plus the
short names from `model-catalog.json`; `--subagent-model` and `--subagent-effort` select an explicit helper route. The fresh/default helper is GPT-6 Luna/max even
when the lead is Astra. The native Codex `[agents.default].config_file`
binding points to the installed model-only generic role at `<CODEX_HOME>/litcodex-default.toml`, outside the
autodiscovered `<CODEX_HOME>/agents/` directory; the six named roles remain under `agents/`. An explicit
`--subagent-model gpt-6.3-astra --subagent-effort low` may select Astra/low for that native generic role. The direct
`litcodex config migrate --model` parser takes the same models and efforts. LitCodex writes no unsupported global
`default_subagent_model` or `default_subagent_reasoning_effort` keys. Existing valid role/default bindings are
reported as preserved on ordinary reinstall; `--reconfigure` is the explicit permission to update managed route
headers. A receipt or doctor route summary does not claim child execution without a native JSONL child receipt.

### Refreshing the model catalog

To use a new Codex model, update Codex and run `litcodex install --reconfigure`. The installer reads the model list
from Codex, so nothing in LitCodex has to change first. An ordinary install or update leaves a model that is already
set as it is.

The rest of this section is for people who work on LitCodex itself. `packages/litcodex-ai/model-catalog.json` needs an
edit only when LitCodex's own advice changes: the default and recommended routes, role routes, short names, the safety limits
for old models, legacy profile mappings, or the list used when Codex cannot answer.
`packages/litcodex-ai/src/config-migration/catalog.ts` validates and exposes that JSON.

Native Codex role configs are shipped as TOML under `plugins/litcodex/components/lit-loop/agents/`, so their route headers are static mirrors of `roles` in the JSON; update those headers with the matching catalog route when a role default changes. Edit the JSON directly, run `npm run build`, and verify every shipped role header against it with `npm run test:vitest -- plugins/litcodex/components/lit-loop/test/gpt56-authored-roles.test.ts`; there is no separate catalog generator. `packages/litcodex-ai/src/install/install-model-choice.test.ts` checks the installer's model choice, while `node --test tools/readme.test.mjs` checks this documentation. If bundled skill prose changes, regenerate its hashes with `npm run generate:skill-payload-hashes` and verify them with `npm run check:skill-payload-hashes`.

</details>

## Deeper docs

- [LitCodex contract](./spec/litcodex-contract.md) — hook, state, and evidence boundaries.
- [Reference analysis](./reference-analysis.md) — design and compatibility notes.
- [Release provenance](./release/provenance.md) and [publish checklist](./release/publish-checklist.md).
- [CHANGELOG.md](../CHANGELOG.md) — release history.

Installer contributors can run `npm run qa:installer-tty` after the native gates. This POSIX/Python 3
regression packs and installs the actual package, uses the repository's pinned Codex CLI in disposable
profiles, and checks 18 terminal-policy cases, the question cards among them, with bounded prompt handling. Run it serially because
packing rebuilds the workspace. Transcripts and receipts remain under `.litcodex/installer-tty-policy/`;
the installed prefix, profiles, and npm cache are removed after the run.

## Troubleshooting

**If the pane closes before output, the failing stage and cause are still unknown.** Do not infer installation
success or a plugin crash. Use an already-open terminal and the [isolated trial procedure](./npm-migration.md#isolated-local-trial).
Run help, install, and doctor one step at a time; record the status immediately after each command.
Stop at the failed step and share the command, output, and status without credentials or personal config.
Do not attach host startup to the install command.

- **`lit` did nothing.** Run `litcodex doctor` and approve the LitCodex hooks in Codex startup review.
- **`litcodex: command not found`.** Check `npm ls -g @litfamily/litcodex` and that npm’s global `bin` directory is on `PATH`; use the npx form above for an ephemeral install.
- **Loop state looks wrong.** Run `litcodex loop doctor`; damaged goals are preserved as `.bak`.
- **A matching native goal is blocked or paused.** Run `/goal resume`, confirm `get_goal` reports it active, then retry with `litcodex loop run --retry-failed`. Do not replace or clear the unfinished native goal.
- **A native goal is `budgetLimited`, or its status is malformed.** LitCodex fails closed without creating, updating, or clearing that goal; resolve it explicitly in Codex.
- **Want to see the install plan first?** Run `litcodex --dry-run install`.

## Uninstall

```sh
litcodex uninstall
```

This removes the registered plugin and LitCodex-managed config while leaving unrelated Codex settings untouched.

## License

MIT
