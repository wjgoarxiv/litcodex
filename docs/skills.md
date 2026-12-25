# LitCodex skills

[README](../README.md) · [한국어](./skills-Ko-KR.md)

## Skills at a glance

Every bundled skill is here. Each row shows how to start it and what you get back; the last row groups
the checks that run on their own.

Ten of them now live in wjgoarxiv-skills, a separate collection of content skills: `lit-pptx`, `lit-docx`, `lit-xlsx`, `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization`, `frontend-ui-ux`, `visual-qa`, `lit-typographic-motion` and `readme-studio`. Their rows
describe the skill as it works once it is installed in `~/.codex/skills/`. Until then the name reaches a
short LitCodex stub: Codex asks one y/n, installs the skill on a yes and carries on with your request.

<table>
<tr><th>What it looks like</th><th>Skill</th><th>What you get</th></tr>
<tr>
<td><img src="./assets/skills/lit-loop.webp" width="240" alt="Add lit to a request. Codex pins down the scope, backs each step with a check, and writes down what it could not verify." /></td>
<td><code>lit-loop</code><br /><sub><code>lit</code> · <code>$litcodex:lit-loop</code></sub></td>
<td>Add <code>lit</code> to a request. Codex pins down the scope, backs each step with a check, and writes down what it could not verify.</td>
</tr>
<tr>
<td><img src="./assets/skills/litwork.webp" width="240" alt="A careful build or fix from start to finish: a failing test first, then proof where the thing actually runs." /></td>
<td><code>litwork</code><br /><sub><code>litwork</code> · <code>$litcodex:litwork</code></sub></td>
<td>A careful build or fix from start to finish: a failing test first, then proof where the thing actually runs.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-plan.webp" width="240" alt="An approved plan in .litcodex/plans/ with numbered rows. Planning only." /></td>
<td><code>lit-plan</code><br /><sub><code>lit plan</code> · <code>$litcodex:lit-plan</code></sub></td>
<td>An approved plan in <code>.litcodex/plans/</code> with numbered rows. Planning only.</td>
</tr>
<tr>
<td><img src="./assets/skills/start-approved-plan.webp" width="240" alt="Runs an approved plan through five gates and finishes only when all five reviews pass." /></td>
<td>Start Work<br /><sub><code>lit start work &lt;approved-plan&gt;</code></sub></td>
<td>Runs an approved plan through five gates and finishes only when all five reviews pass. A run you start yourself saves a restore point, asks nothing while it works and skips only forbidden steps, such as a push or a publish, which the end report lists with the command that puts the project back. With <code>litcodex config autonomy ask</code> it parks those steps and you answer once at the end (<code>lit approve</code>, <code>lit approve x</code>, <code>lit deny</code>, or <code>lit clear</code> to empty the list without refusing anything). Either way the run closes itself when every row is ticked and its <code>## Done when</code> check passes.</td>
</tr>
<tr>
<td><img src="./assets/skills/review-work.webp" width="240" alt="Plan review before Start Work, work review after it: five separate checks, and any one of them can hold back approval. It picks the mode from what exists." /></td>
<td><code>review-work</code><br /><sub><code>lit review</code> · <code>$litcodex:review-work</code></sub></td>
<td>Plan review before Start Work, work review after it: five separate checks, and any one of them can hold back approval. It picks the mode from what exists.</td>
</tr>
<tr>
<td><img src="./assets/skills/litgoal.webp" width="240" alt="Sets one goal, with criteria you can observe, and keeps it in the lit-loop state that the loop and Start Work run toward, across sessions." /></td>
<td><code>litgoal</code><br /><sub><code>lit goal</code> · <code>$litcodex:litgoal</code></sub></td>
<td>Sets one goal, with criteria you can observe, and keeps it in the lit-loop state that the loop and Start Work run toward, across sessions.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-handoff.webp" width="240" alt="Type handoff to get a continuation file the next session can read and resume from." /></td>
<td><code>lit-handoff</code><br /><sub><code>handoff</code> · <code>/lit-handoff</code></sub></td>
<td>Type <code>handoff</code> to get a continuation file the next session can read and resume from.</td>
</tr>
<tr>
<td><img src="./assets/skills/deep-interview.webp" width="240" alt="One question at a time until the idea is clear enough to build. Quick, Standard and Deep set the target." /></td>
<td><code>deep-interview</code><br /><sub><code>deep-interview</code> · <code>$litcodex:deep-interview</code></sub></td>
<td>One question at a time until the idea is clear enough to build. Quick, Standard and Deep set the target.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-brainstorm.webp" width="240" alt="Many different options first, then a short list with trade-offs for you to pick from. Ideas only; nothing is built." /></td>
<td><code>lit-brainstorm</code><br /><sub><code>lit brainstorm</code> · <code>$litcodex:lit-brainstorm</code></sub></td>
<td>Many different options first, then a short list with trade-offs for you to pick from. Ideas only; nothing is built.</td>
</tr>
<tr>
<td><img src="./assets/skills/ultra-brainstorm.webp" width="240" alt="Asks how many cheap idea agents to run, fans them out with one lens each, reduces and judges them, and shows a top ten. Nothing is built." /></td>
<td><code>ultra-brainstorm</code><br /><sub><code>lit ultra-brainstorm</code> · <code>$litcodex:ultra-brainstorm</code></sub></td>
<td>Asks how many cheap idea agents to run, fans them out with one lens each, reduces and judges them, and shows a top ten. Nothing is built.</td>
</tr>
<tr>
<td><img src="./assets/skills/litresearch.webp" width="240" alt="Parallel evidence gathering and a cited synthesis, only when you ask for research." /></td>
<td><code>litresearch</code><br /><sub><code>lit research</code> · <code>$litcodex:litresearch</code></sub></td>
<td>Parallel evidence gathering and a cited synthesis, only when you ask for research.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-crucible.webp" width="240" alt="Pressure-tests a brief before planning. Only the risks that survive critique reach the plan." /></td>
<td><code>lit-crucible</code><br /><sub><code>lit-crucible</code> · <code>$litcodex:lit-crucible</code></sub></td>
<td>Pressure-tests a brief before planning. Only the risks that survive critique reach the plan.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-init.webp" width="240" alt="A short AGENTS.md, based on what is actually in the repository." /></td>
<td><code>lit-init</code><br /><sub><code>lit-init</code> · <code>$litcodex:lit-init</code></sub></td>
<td>A short AGENTS.md, based on what is actually in the repository.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-comprehend.webp" width="240" alt="An explainer page for agent-written work: intuition first, then the walkthrough, then a short quiz." /></td>
<td><code>lit-comprehend</code><br /><sub><code>lit-comprehend</code> · <code>$litcodex:lit-comprehend</code></sub></td>
<td>An explainer page for agent-written work: intuition first, then the walkthrough, then a short quiz.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-humanizer.webp" width="240" alt="Rewrites stiff model prose in English or Korean. Facts and hedges stay; filler goes." /></td>
<td><code>lit-humanizer</code><br /><sub><code>$litcodex:lit-humanizer</code></sub></td>
<td>Rewrites stiff model prose in English or Korean. Facts and hedges stay; filler goes.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-diagram-drawer.webp" width="240" alt="A checked, editable diagram for slides and documents, with PNG and Office-safe SVG exports." /></td>
<td><code>lit-diagram-drawer</code><br /><sub><code>$litcodex:lit-diagram-drawer</code></sub></td>
<td>A checked, editable diagram for slides and documents, with PNG and Office-safe SVG exports.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-schematic.webp" width="240" alt="Draws real equipment to scale: a P&amp;ID or PFD with ISA tags, a journal apparatus figure, or an isometric cutaway in full material colour, checked by a QA gate and exported as SVG, PDF and 600 dpi PNG." /></td>
<td><code>lit-schematic</code><br /><sub><code>lit schematic</code> · <code>$litcodex:lit-schematic</code></sub></td>
<td>Draws real equipment to scale: a P&amp;ID or PFD with ISA tags, a journal apparatus figure, or an isometric cutaway in full material colour, checked by a QA gate and exported as SVG, PDF and 600 dpi PNG.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-hijack.webp" width="240" alt="Ports a technique from a post, repo or PDF into your skill: licence check, a spec free of the source wording, a separate build and a before and after proof." /></td>
<td><code>lit-hijack</code><br /><sub><code>lit hijack</code> · <code>$litcodex:lit-hijack</code></sub></td>
<td>Ports one technique from public posts, articles, repos or PDFs into a skill of yours: captures each source with its origin and licence, writes a spec without the source wording, has it built from that spec alone, and proves the change with a before and after run.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-adhd.webp" width="240" alt="One read-only brief across recent Codex sessions: what each was asked, what waits on you, progress gauges, paused work and one next step to run with go." /></td>
<td><code>lit-adhd</code><br /><sub><code>lit now</code> · <code>lit adhd</code> · <code>$litcodex:lit-adhd</code></sub></td>
<td><code>lit now</code> says where this session stands and what you do now; a new session gets the card of your recent ones. <code>lit adhd</code> is that card, and answers "where was I" across your recent Codex sessions without touching anything: what each session was asked and last said, which ones wait on you, a progress gauge for each and for this worktree, paused work, and one next step you start by saying <code>go</code>.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-pptx.webp" width="240" alt="Ask for slides with lit and the skill first picks one of thirteen design directions for the content (or the one you name, such as neo-brutalism), names it with two alternatives, then builds an editable, dense PowerPoint deck in Pretendard with its Markdown source. QA checks layout, title variety and fill; rendered slides are inspected when LibreOffice is present." /></td>
<td><code>lit-pptx</code><br /><sub><code>$litcodex:lit-pptx</code></sub></td>
<td>Ask for slides with <code>lit</code> and the skill first picks one of thirteen design directions for the content (or the one you name, such as neo-brutalism), names it with two alternatives, then builds an editable, dense PowerPoint deck in Pretendard with its Markdown source. QA checks layout, title variety and fill; rendered slides are inspected when LibreOffice is present.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-docx.webp" width="240" alt="Ask for a report with lit and the skill picks one of six document directions, names it with two alternatives, and builds a restrained, print-grade Word file with its Markdown source. A gate checks headings, restraint and the rendered pages when LibreOffice is present." /></td>
<td><code>lit-docx</code><br /><sub><code>$litcodex:lit-docx</code></sub></td>
<td>Ask for a report with <code>lit</code> and the skill picks one of six document directions, names it with two alternatives, and builds a restrained, print-grade Word file with its Markdown source. A gate checks headings, restraint and the rendered pages when LibreOffice is present.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-xlsx.webp" width="240" alt="Ask for a budget or financial model with lit and the skill plans the sheets, builds an Excel workbook whose numbers are live formulas, recalculates it in LibreOffice, audits the formulas and checks a PNG of every sheet before handing it over." /></td>
<td><code>lit-xlsx</code><br /><sub><code>$litcodex:lit-xlsx</code></sub></td>
<td>Ask for a budget or financial model with <code>lit</code> and the skill plans the sheets, builds an Excel workbook whose numbers are live formulas, recalculates it in LibreOffice, audits the formulas and checks a PNG of every sheet before handing it over.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-fetch.webp" width="240" alt="Reads a public page with URL, DNS and text-safety checks when ordinary retrieval falls short." /></td>
<td><code>lit-fetch</code><br /><sub><code>$litcodex:lit-fetch</code></sub></td>
<td>Reads a public page with URL, DNS and text-safety checks when ordinary retrieval falls short.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-scientific-visualization.webp" width="240" alt="A journal-sized figure with vector and 600 DPI exports. The chart type follows the data." /></td>
<td><code>lit-scientific-visualization</code><br /><sub><code>lit-scientific-visualization</code> · <code>$litcodex:lit-scientific-visualization</code></sub></td>
<td>A journal-sized figure with vector and 600 DPI exports. The chart type follows the data.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-team.webp" width="240" alt="Coordinates several workers with separate slices, each reporting back with evidence." /></td>
<td><code>lit-team</code><br /><sub><code>lit team</code> · <code>$litcodex:lit-team</code></sub></td>
<td>Type <code>lit team &lt;goal&gt;</code> and this session orchestrates: it splits the work, runs sub-agents, herdr panes or worktrees, wakes stalled members, re-verifies and returns one report.</td>
</tr>
<tr>
<td><img src="./assets/skills/litcodex-doctor.webp" width="240" alt="Checks LitCodex and Codex install health after an update, drift or a failed setup." /></td>
<td><code>litcodex-doctor</code><br /><sub><code>$litcodex:litcodex-doctor</code></sub></td>
<td>Checks LitCodex and Codex install health after an update, drift or a failed setup.</td>
</tr>
<tr>
<td><img src="./assets/skills/litcodex-report-bug.webp" width="240" alt="Drafts a bug report for LitCodex or Codex, backed by sources." /></td>
<td><code>litcodex-report-bug</code><br /><sub><code>$litcodex:litcodex-report-bug</code></sub></td>
<td>Drafts a bug report for LitCodex or Codex, backed by sources.</td>
</tr>
<tr>
<td><img src="./assets/skills/litcodex-contribute-bug-fix.webp" width="240" alt="Turns a diagnosed defect into a tested bug-fix PR." /></td>
<td><code>litcodex-contribute-bug-fix</code><br /><sub><code>$litcodex:litcodex-contribute-bug-fix</code></sub></td>
<td>Turns a diagnosed defect into a tested bug-fix PR.</td>
</tr>
<tr>
<td><img src="./assets/skills/coding-session-audit.webp" width="240" alt="Reads a past Codex session from its evidence and shows where it stopped." /></td>
<td><code>coding-session-audit</code><br /><sub><code>$litcodex:coding-session-audit</code></sub></td>
<td>Reads a past Codex session from its evidence and shows where it stopped.</td>
</tr>
<tr>
<td><img src="./assets/skills/debugging.webp" width="240" alt="Reproduces the bug, tests at least three explanations, and fixes only the confirmed cause." /></td>
<td><code>debugging</code><br /><sub><code>$litcodex:debugging</code></sub></td>
<td>Reproduces the bug, tests at least three explanations, and fixes only the confirmed cause.</td>
</tr>
<tr>
<td><img src="./assets/skills/refactor.webp" width="240" alt="Restructures code while tests pin its behavior before and after every step." /></td>
<td><code>refactor</code><br /><sub><code>$litcodex:refactor</code></sub></td>
<td>Restructures code while tests pin its behavior before and after every step.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-code.webp" width="240" alt="Strict implementation rules: tests first, typed boundaries, small files." /></td>
<td><code>lit-code</code><br /><sub><code>$litcodex:lit-code</code></sub></td>
<td>Strict implementation rules: tests first, typed boundaries, small files.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-commit.webp" width="240" alt="Splits your changes into atomic commits in the repo's own style and leaves unrelated work alone." /></td>
<td><code>lit-commit</code><br /><sub><code>$litcodex:lit-commit</code></sub></td>
<td>Splits your changes into atomic commits in the repo's own style and leaves unrelated work alone.</td>
</tr>
<tr>
<td><img src="./assets/skills/lsp-setup.webp" width="240" alt="Checks language-server setup and runs a real diagnostics check on demand." /></td>
<td><code>lsp-setup</code><br /><sub><code>$litcodex:lsp-setup</code></sub></td>
<td>Checks language-server setup and runs a real diagnostics check on demand.</td>
</tr>
<tr>
<td><img src="./assets/skills/readme-studio.webp" width="240" alt="A factual README with a moving cover, checked at phone and desktop widths in light and dark." /></td>
<td><code>readme-studio</code><br /><sub><code>$litcodex:readme-studio</code></sub></td>
<td>A factual README with a moving cover, checked at phone and desktop widths in light and dark.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-typographic-motion.webp" width="240" alt="Ask for a video with lit. A treatment comes first, in one of four house styles, then a storyboard to check before the film, an authored stage page (3D when the subject calls for it) or the type engine, a layered score, and look rounds on the rendered stills. A README cover becomes a silent, seamless loop, 3D hero included, checked on the encoded file." /></td>
<td><code>lit-typographic-motion</code><br /><sub><code>$litcodex:lit-typographic-motion</code></sub></td>
<td>Ask for a video with <code>lit</code>. A treatment comes first, in one of four house styles, then a storyboard to check before the film, an authored stage page (3D when the subject calls for it) or the type engine, a layered score, and look rounds on the rendered stills. A README cover becomes a silent, seamless loop, 3D hero included, checked on the encoded file.</td>
</tr>
<tr>
<td><img src="./assets/skills/structural-search.webp" width="240" alt="Finds code by its syntax shape, not its text, and previews rewrites before applying them." /></td>
<td><code>structural-search</code><br /><sub><code>$litcodex:structural-search</code></sub></td>
<td>Finds code by its syntax shape, not its text, and previews rewrites before applying them.</td>
</tr>
<tr>
<td><img src="./assets/skills/visual-qa.webp" width="240" alt="Checks a real screen at each viewport and returns an honest verdict, or names exactly what blocked it." /></td>
<td><code>visual-qa</code><br /><sub><code>$litcodex:visual-qa</code></sub></td>
<td>Checks a real screen at each viewport and returns an honest verdict, or names exactly what blocked it.</td>
</tr>
<tr>
<td><img src="./assets/skills/browser-drive.webp" width="240" alt="Drives a real page after verifying the browser driver. If there is none, it says so." /></td>
<td><code>browser-drive</code><br /><sub><code>browser-drive</code> · <code>$litcodex:browser-drive</code></sub></td>
<td>Drives a real page after verifying the browser driver. If there is none, it says so.</td>
</tr>
<tr>
<td><img src="./assets/skills/frontend-ui-ux.webp" width="240" alt="Builds a working interface from a locked house style and a token-only kit, then a measured probe renders it in seven views: four widths, dark, reduced motion and 200% zoom." /></td>
<td><code>frontend-ui-ux</code><br /><sub><code>$litcodex:frontend-ui-ux</code></sub></td>
<td>Builds a working interface from a locked house style and a token-only kit, then a measured probe renders it in seven views: four widths, dark, reduced motion and 200% zoom.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-burnoff.webp" width="240" alt="Cleans AI-written bloat out of a change set after tests lock what it does." /></td>
<td><code>lit-burnoff</code><br /><sub><code>$litcodex:lit-burnoff</code></sub></td>
<td>Cleans AI-written bloat out of a change set after tests lock what it does.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-burnoff-file.webp" width="240" alt="The same cleanup for one file: fewer narrating comments, less defensive noise, flatter code." /></td>
<td><code>lit-burnoff-file</code><br /><sub><code>$litcodex:lit-burnoff-file</code></sub></td>
<td>The same cleanup for one file: fewer narrating comments, less defensive noise, flatter code.</td>
</tr>
<tr>
<td><img src="./assets/skills/wikify.webp" width="240" alt="Keeps reviewed project knowledge on disk and answers later questions from it, with sources." /></td>
<td><code>wikify</code><br /><sub><code>$litcodex:wikify</code></sub></td>
<td>Keeps reviewed project knowledge on disk and answers later questions from it, with sources.</td>
</tr>
<tr>
<td><img src="./assets/skills/autoresearch.webp" width="240" alt="An approved, budgeted experiment loop. Each round changes one thing and keeps or reverts it." /></td>
<td><code>autoresearch</code><br /><sub><code>$litcodex:autoresearch</code></sub></td>
<td>An approved, budgeted experiment loop. Each round changes one thing and keeps or reverts it.</td>
</tr>
<tr>
<td><img src="./assets/skills/autoconference.webp" width="240" alt="A budgeted research conference: separate researchers, reviewers, and a synthesis that keeps disagreement." /></td>
<td><code>autoconference</code><br /><sub><code>$litcodex:autoconference</code></sub></td>
<td>A budgeted research conference: separate researchers, reviewers, and a synthesis that keeps disagreement.</td>
</tr>
<tr>
<td><img src="./assets/skills/automatic-checks.webp" width="240" alt="Runs on its own: project rules on each prompt, LSP and comment checks after edits." /></td>
<td><code>rules</code> · <code>lsp</code> · <code>comment-checker</code><br /><sub>runs on its own</sub></td>
<td>Runs on its own: project rules on each prompt, LSP and comment checks after edits.</td>
</tr>
</table>

## Picking a skill by name

`$litcodex:lit-scientific-visualization`, `$litcodex:lit-humanizer` or `$litcodex:lit-fetch`.

A few skills are worth knowing by name:

- **Diagrams.** For architecture, workflow, system and conceptual diagrams, pick `lit-diagram-drawer`
  from the Codex skill picker. A diagram request with `lit` also tells Codex to load it. Product screens
  and plots of measured data have their own skills.
- **Equipment drawings.** For a P&ID, PFD, a lab-rig figure for a paper or an isometric cutaway, use
  `lit schematic` or pick `lit-schematic`; a plain `lit` with such a request reaches it as well. It writes the
  process truth first, builds from its own kit, runs a QA gate, and exports SVG, PDF and a 600 dpi PNG.
- **Borrowing a technique.** To bring a method that someone published (an X post or article, a repo, a PDF, a blog
  page) into a skill you own, use `lit hijack` or pick `lit-hijack`; the Korean words 하이재킹 and 하이잭 after `lit`
  work too. It records where each source came from and under which licence, takes mechanisms and never wording,
  checks the spec against the captures for shared text, builds from the spec in a fresh agent context, and
  closes with a parity run and a report. Nothing is committed for you.
- **Many skills at once.** A bare `lit` request often needs more than one skill: a short film about a chart needs
  the film skill and the figure skill, a risky redesign needs a pressure test before the plan. The hook now reads the
  whole request and opens the reply with one `Skill plan: 1 lit-loop (primary) → 2 …` line: the primary first, then
  up to eight companions, and any it had to leave out named as left out. A skill you have not installed is marked `(not installed)` and Codex asks once, y/N, to install it for you instead of failing quietly,
  and a read-only route never gains a companion that writes. `lit +viz +diagram <request>` picks the plan yourself.
  Before the turn ends, the Stop hook asks once that each planned skill be read or skipped with a
  `SKIP <skill>: <reason>` line. That check is a nudge, not proof: any tool call that names the skill's installed
  copy counts as a read.
- **Ideas at scale.** `lit ultra-brainstorm <topic>` (or `ultra-brainstorm <topic>`) asks one question first: how many
  idea agents to run, 100 suggested, with the token cost beside it. Each agent runs the cheapest model at low
  effort with one of 32 lenses and returns five ideas at most; reducers merge them, a judge scores the survivors and
  checks how stable the order is, and the top ten land in `.litcodex/brainstorm/<topic>/`. Nothing is built.
- **Plans that set their own goal.** A `lit-plan` plan ends with a `## Done when` check, such as `npm test`. When you
  approve it, LitCodex compiles the plan and its check into one Codex `/goal` line, and asks `Approve plan and start work? (yes / yes goal / edit / no)`, with ``Goal for `yes goal`: /goal <condition>``
  under it. Nothing from your project runs until you answer. An exact `yes` starts the work with no goal; an exact `yes goal` starts the work and sets the goal
  together. If the work cannot start, no goal is set either. `lit cancel` tells you how to
  clear a goal LitCodex set. Read-only skills never set one.
- **Where are we, what do I do.** `lit now` answers for this session: the stages, what is happening, and what you do
  now. In a new session it shows the card below.
- **Where was I.** After a break, `lit adhd` (or `lit rewind`) answers "so what do I do now?" in about six lines:
  what changed since your last look, the one action and its exact input, why and what happens if you skip it, at
  most two other things that wait on you, and what it could not read. Only proven finishes count, and a push or
  publish is only ever a question for you. `lit adhd recap` is the recap that used to be `lit recap`: a journey map drawn from your plans, HANDOFF note and Start Work run records (a session id gets that session's cards instead). `lit adhd detail`
  shows the KPI board (done and remaining work in four buckets with ten-cell bars, milestones and up to five
  reminders) and adds the per-session list with what each was asked, what waits on you, a gauge such as `▉▉▉░░ 3/5` only when both numbers are real (otherwise the
  known facts in words, such as `12 steps · 4m · last: apply_patch`), paused work, a roadmap of done, now and later
  with dates, and one next step. On the desktop card the look turns rainbow while it runs; the card and the session
  start offer `lit adhd` quietly after a break. Say `go` within 2 hours to run that step. If you started a side discipline in
  the middle of a loop, `lit continue` returns to the loop at the stage and count it left. Nothing is edited, and
  `lit approve` and `lit deny` (both optional; they settle every step an asking Start Work run parked) and `lit cancel`
  stay yours to type.
- **Word and PowerPoint.** Pick `lit-docx` for a Word report or proposal and `lit-pptx` for slides.
  A `lit` request for either one loads the matching skill, and asking for both loads both. Before it
  builds anything, each skill reads your material and decides what kind of deck or document it is: a
  numbers-heavy review, a pitch, a lecture, a Korean briefing; a report, a one-page memo, a proposal,
  a procedure. It names the design direction it chose and two it considered, then builds without
  asking you questions. Decks come in thirteen directions (Ledger, Signal, Atlas, Chalk, Paper, Gazette,
  Studio, Night, Computational Brutalism, Neo-Brutalism, Bauhaus, Riso, Newsroom), each with its own
  colours, title treatments and layouts, all sharing one slide grid so a title sits in the same
  place whichever direction is chosen, and every slide carries the facts that back its point down to
  the bottom of the page. A request such as "a 10-slide deck in neo-brutalism" is a full deck request
  and picks that direction. Titles name the topic, the claim
  opens the body, and numbers are stated as measured. Documents come in six directions (Report, Brief, Manual,
  Proposal, Memo, Journal) that differ in structure: what stands on page one, how the summary is set,
  whether sections are numbered. All of them print the way an institute report does, with ink
  headings, plain booktabs tables and at most one accent colour, and Korean documents follow Korean
  conventions for dates, captions, units and line breaks. You always get editable Markdown next to
  the DOCX or PPTX, and if you want a different direction you can say so after seeing the pages. Both skills moved to wjgoarxiv-skills and
  bring their own pinned tools; LitCodex no longer prepares them. The installed skill's own doctor command
  tells you whether the optional LibreOffice, pandoc and XeLaTeX support is there.
- **Prose.** Pick `lit-humanizer` to edit English or Korean prose. Before a file is written, its hook
  stops a small set of clear drafting tells and points out the softer ones without stopping anything.
  Office and PDF files are checked right after they are made, when the host can pull out their text.

## Renamed skills

The Codex skill picker lists the whole library. Skills that were renamed still answer to their previous
leading name for one release; see [rename compatibility](./usage.md#skill-rename-compatibility) and
[CHANGELOG.md](../CHANGELOG.md).
