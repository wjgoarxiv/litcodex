# Changelog

All notable changes to this project are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.33] - 2027-01-02

- The card, the footer and the list in Tern now say that it is your turn when every open row of a plan is blocked, also when no plan run is registered or the run has ended. The card at the end of the turn says `your turn · every row left is blocked` in place of `turn done`.
- A plan run that ended by itself or by `lit cancel` with rows left no longer shows `DONE`. 1.1.32 was meant to fix this, but it looked for the ended run under a name that is never written.
- In Tern, the time a plan may still take no longer counts its blocked rows.

## [1.1.32] - 2027-01-01

- The card, the footer and the list in Tern now say that it is your turn when every open row of the plan has its `BLOCKED:` or `IMPOSSIBLE:` mark on the line below it, which is where a plan run writes it. Before, they looked only in the row itself.
- The card no longer says `DONE` while the plan has open rows: after a turn on a plan for which no run was registered, and after a run that was cancelled or ended with rows left.

## [1.1.31] - 2027-01-01

- A plan run no longer refuses a harmless edit as "outside the project" because of a path in the edited text. When Codex sends a patch through the shell, a line such as `import { goodPhone } from '../src/phone.js'` in a new test file was taken for a file the patch writes. Now only the files the patch names count, as with the edit tool.
- A patch whose file line has space before it is now checked too. Codex accepts such a line, but the guard of a plan run did not see it, so an edit of `.env` could pass that way.

## [1.1.30] - 2027-01-01

- A skill you pick in the Codex skill picker, or call by name such as `$litcodex:lit-team fix it`, now lights the LIT picture and the card with its name: in the chat, in `litcodex hud`, in the footer and in Tern. Before, such a call showed nothing. Codex loads the skill itself, so these calls give the model no extra text. The few names that already did, such as `$litcodex:autoresearch` and `$litcodex:wikify`, still do.
- A skill picked in the `/` menu of a Codex chat in Tern lights them too. Tern writes a slash before the name, `/$litcodex:lit-plan a small page`, and LitCodex took that for no call. The skill that runs a plan, picked there with the plan's name behind it, now starts the run like `lit start work <plan>`, with its restore point. Before, the plan could run without one and with a dark card.
- With a typed `lit` beside the name, the skill you named runs. Before, `$litcodex:lit-team fix it lit` ran as `lit-loop`. If the skill has a `lit` workflow of its own, such as `lit-plan` or `litresearch`, the model still gets the short summary of that workflow. `lit $litcodex:litresearch READMEs` now sends the summary of `litresearch`. Before, it sent the one of `lit-loop`.
- A skill name in quotes, brackets or code starts nothing. Before, `why does "$litcodex:lit-team" not work?` started `lit-loop`. A typed `lit` in the same prompt works as if the name were not there.
- `litcodex why` names the skill such a prompt calls.
- In Tern's sidebar a chat that waits for you now shows its question, and how long it has waited. A step that waits for your `lit approve` still comes first. A chat that finished or failed shows how long ago.
- `Next Codex chat that needs me` in Tern's command palette goes from one such chat to the next. It has no key until you give it one in Tern.
- In that list, the marks of chats that finished or failed while you looked elsewhere now outlast a reload of the plugins. A chat whose context is 80% full or more has a warning mark.
- While Codex works, the LIT card in Tern and the LIT footer now say a fire word such as `BLAZING` in place of `thinking` and `working`. `litcodex config spinner off` brings the plain words back. Codex's own `Working` line stays as it is, because Codex has no setting for that word.
- The LIT card now says how many open rows of the plan are blocked, beside the plan's count: `3/22 · 18 blocked`. That is in `litcodex hud`, on the card in the desktop app, on the coloured card in the chat, and on the card and in the sidebar of Tern. A row counts while it is open and has a `BLOCKED:` or `IMPOSSIBLE:` note under it. The reason stays in the plan. Where the row is short of room, this goes first.
- The READMEs, the npm pages and the guides, in English and Korean, now say that the installer asks about the footer, that `litcodex update` installs a global npm package, that a long run commits only with a `Run charter:` line in the plan, and which two prompts without `lit` LitCodex still answers to.

## [1.1.29] - 2026-12-31

- In WSL the LIT card now also goes into Tern for Windows. With a Tern inside WSL as well, `codex` in a WSL tab opens Tern's chat, but that window loads only the plugins of Windows, so the card was never there. `litcodex tern install` in WSL now puts it into both, and an update brings it to you if you already have the card. WSL tabs you open from then on show it. `tern status`, `tern remove` and `uninstall` cover both.
- In Tern the status line now always stands below the input. In a chat with background jobs or helpers it had moved above it.
- That line takes one row whenever the chat has room for it. A row longer than the input grows to both sides, with the input in its middle. Before, it took two rows even in a wide window.
- The card and footer of a terminal are untouched, and outside WSL the installer works as before.

## [1.1.28] - 2026-12-31

- The LIT card and the status line in Tern now look like the ones in a terminal, with the same letters, pills, gauges and sun, and they use the font you set in Tern. A new font shows at once.
- Tern's sidebar now lists your Codex chats, from every tab of the window: the ones that wait for you first, then what failed, what finished while you looked elsewhere, what works and what rests. Each names its stage and title, its plan count, and the helpers it sent out with their task, tool and time. A click on a chat takes you there, and a click on the head folds the list.
- The LIT card in Tern now says whose turn it is in its last row. While Codex works it shows how long this workflow usually takes on your computer (`usually 4–8 min`), or how long the rest of the plan may take (`about 13–19 min left`), from the fifth time on. At rest it says `helpers still work` or `nothing waits for you`. Codex does not tell its hooks when a background command ends, so neither the card nor the list says that nothing runs.
- A helper that works on after the answer no longer turns a chat that waits for you back into a working one, on every LIT card.
- Helpers on the LIT card in Tern have the name Codex gave them, and their tools have plain names (`spawn_agent`, not `collaborationspawn_agent`).
- On Windows, an update that runs in the background now renews the LIT card in the Tern terminal too. Before, the old card could stay there without a word.
- The installer now asks for the model first and then for its effort, for the lead and for the helper. Each question is a short list: about 11 models, then the 5 to 7 efforts of the one you picked, with the recommended one first. Before, one list held every model with every effort, about 65 rows. Enter through all of them still gives the same models and efforts, everything you could pick before is still there, and a model with a single effort skips the second question.
- In Tern's Console chat style the LIT card, the LIT picture above it and the status line start at the same place as the Codex input. They used to start 11 px to its left, and further with a larger font.

## [1.1.27] - 2026-12-31

- A new Codex model or effort works without a new LitCodex release. The installer now asks your installed Codex which models and efforts it has, also offline and without a login, and you can pick any of them in the menu or with `--model`, `--effort`, `--subagent-model` and `--subagent-effort`; `litcodex config migrate` takes them too. A model LitCodex does not know yet is marked "new in your Codex". Before, the installer refused every model and effort that was not in its own list, such as `ultra` for GPT-6.3 Astra. The default models stay the same, an ordinary install or update still leaves a model you have set alone, and a name neither Codex nor LitCodex knows is still refused.
- After a compaction, LitCodex now fits your project's rules to the real context window of every model Codex lists. Before, it assumed 200,000 tokens for a model it did not know. When your account's model list lacks the model in use, it asks the list built into Codex; before, a session with such a model could get its rules cut to 500 characters.
- With a ChatGPT login, `--model gpt-6.2-sol` and the other GPT-6 Sol models are written to your config as you picked them. Before, the installer wrote `gpt-5.6-sol` instead without saying so.

## [1.1.26] - 2026-12-30

- The LIT card and the status line in a Tern chat now have the size of the chat around them: they grow with the font you set in Tern and are as wide as the input in each of its chat styles and widths. Before, they stayed small when the font was larger.
- A status line that finds no place in two rows of a narrow Tern pane takes a third one. Before, its end faded out. The light that runs along the card's lower edge stays off the words there.

## [1.1.25] - 2026-12-30

- LitCodex now finds the Tern terminal on Windows and Linux as well as on macOS, also in Tern's own folder when `tern` is not on `PATH`, and offers the LIT card for its chats there. If you add Tern later, the next `litcodex install` asks too, even when LitCodex itself is already current. Another program that happens to be called `tern` is passed over, and without Tern `litcodex --help` no longer mentions it.

## [1.1.24] - 2026-12-30

- A conversation you resume in another folder (`codex resume` there, or `-C`) keeps its automatic handoff. LitCodex brings the handoff saved in the old folder into the conversation once, names where it is, and does not ask for a second one. Before, it looked only in the new folder, found nothing and asked again. The old folder is only read, and another conversation's `HANDOFF.md` in the new folder stays untouched.
- In the Tern terminal, which opens Codex in a chat window without the LIT card and the footer, both now stand inside each chat. The card is above the input: the state, the stages, the plan with its count and next task, what waits for you, the running tool with its time, helpers, skills, context, branch and model. While Codex works it moves as in a terminal, with its badges, its comet, its stars and its sea. The status line is below it: version, model, context, `handoff@40%` once you chose a percent, the 5-hour and weekly limits, each with the time until its reset, the branch, and under it your last request. Both move with the input and cover nothing, every chat has its own, and in a low window each keeps one row. A status line too long for one row goes on in the next one. A new chat opens with the big LIT picture above the card, and a `lit` prompt brings it back for a moment. On a phone connected to this computer they show too, with nothing to install there. The hooks keep the first 120 characters of your last request for this, without its keys and passwords, in a file only you can read. `litcodex tern install` adds it after a y/N, `litcodex tern remove` takes it out, and install and update ask once when Tern is on your computer.

## [1.1.23] - 2026-12-28

- `lit now` now sees a question the assistant closed with when it is set in bold or italics (`**Shall I push it?**`). Before, that session did not count as waiting for you. The status card says it is your turn there too.
- The question on the `lit now` card no longer has the sentence before it stuck to its front.

## [1.1.22] - 2026-12-28

- The task wiki keeps far more notes: up to 4 MiB in one project, about 15,000 short ones. Before, it stopped at 64 KiB: after a few hundred notes every further one was refused with "Knowledge authority exceeds the size limit".
- `lit now` in a fresh session no longer names a question from days ago as the one thing to do. After a day without an answer the question moves to the "next waiting" line with its age, and its session no longer counts as another one at work. The card also shows the question itself when it stands at the end of a long answer or when that session works in the same project.

## [1.1.21] - 2026-12-27

- On Windows, when the check that ends a run or a step you approved runs into its time limit, everything it started stops with it. Before, only the first program stopped: tests started by `npm test`, for example, went on in the background.

## [1.1.20] - 2026-12-27

- On Windows, a run without questions now also reads a script the run wrote before it runs when `PATH` leads to it by name, when it carries a known program's name (`bin/node`), or when it is called by its whole path, in Git Bash's spelling too (`/c/work/app/bin/ship`). Before, a push or publish inside such a script could pass there. A write to `/c/...` outside the project is refused like one to `C:/...`.
- A run without questions no longer refuses harmless commands such as `bin/make all` or `export PATH=$PWD/bin:$PATH; tool` because the project's path holds a space, a `~` or a letter outside A-Z.
- A run without questions no longer hangs on a command that holds both a `case` and a `cd`.
- A run without questions now also reads a script the run wrote when its name is one that every JavaScript object has, such as `constructor` or `toString`. Before, a push or publish inside `own/constructor` could pass.
- A run without questions now also reads a script the run wrote when a `cd` before it does not last, such as `(cd src); own/ship`, and when the same command gives it a new path with `ln`, or by copying or moving its folder. Before, a push or publish inside it could pass.
- On Windows, the check that ends a run now works when it is `npm test` or another npm, pnpm or yarn script. Before, it could not start there, so a finished run stayed open.
- On Windows with some Node versions (seen on 22.15), rule files, the knowledge store, a team's state and the installer's file check work. Before, they took a file for a changed one, because that Node describes one file in two ways.

## [1.1.19] - 2026-12-26

- A plan now says which of your data a new command could overwrite or delete, the program's own data file included, and a check tries it. A backup or a question you did not ask for is offered, not planned.
- A review rates lost data at the top level, `BLOCKER`, and a problem you already knew about keeps its level: it is listed as `known` until the code prevents it or you say to leave it. All review lanes now use one scale (`BLOCKER`, `HIGH`, `MEDIUM`, `LOW`, `NOTE`); before, there were three.
- The review of a plan sends it back when a new write or delete does not say what it could destroy, also where the reviewer would otherwise approve when in doubt.
- `lit adhd` and `lit now` are now the same thing, and so are `lit rewind`, `lit 지금`, `lit 현황` and `lit 어디까지`. In a session with work you get where it stands and what you do; in a new session the card of your recent sessions. Add `detail` or `자세히` for the board of all of them, from any session. The mark, the card and the text HUD call it `lit-now`.
- `lit recap` is gone, and its journey map with it: type `lit now` instead of `lit recap`. `recap`, `리캡` and `litrecap` alone no longer do anything, and `lit recap <something>` is an ordinary `lit` task.
- A status word followed by a task (`lit adhd fix the login bug`) is that task now. `lit adhd` no longer always answers in Korean: it uses the language you are answered in, or the one you ask for.
- When the computer's clock is set back during a run without questions, the guard no longer takes a script the run has just written for an old one: from then on it reads every script the run starts. Before, a `git push` inside such a script could pass.
- The restore point a run takes at its start stays when older ones carry a later time, from a clock that ran ahead and was put right. Before, with five such older ones, the new one was deleted at once and the run still said it had one.
- A run without questions no longer refuses a command only because one of its steps lists or reads something outside the project (`npm test; ls ..`). It still refuses when another step could use the names from that list, and secret files stay closed.
- A run without questions refuses to read outside the project after a command points `PATH` at a folder the run can fill (`PATH=$PWD/bin:$PATH ls ~/notes`), since `ls` may then be the run's own program. Folders of the system, of tool installers and `node_modules/.bin` stay fine.
- In a run without questions, a script the run wrote is read before it runs when `PATH` or `hash` leads to it by name (`PATH=$PWD/bin:$PATH ship`), as it is when called by its path. A push or publish inside it stops the command.
- A script the run wrote is also read when it carries the name of a known program and is called by its path (`bin/npm test`, `bin/git status`). It used to be taken for the real program.
- A run without questions no longer stops `export PATH="/opt/homebrew/bin:$PATH"; npm test`. Setting PATH to program folders writes to none of them.
- An inline script (`python3 -c`, or a script typed after `<<`) can no longer write outside the project through a path kept in a variable, such as `p='/other/a.md'; open(p, 'w')`.
- `node $PWD/x.mjs` is read like `node ./x.mjs`: it runs when the script is harmless and stops when the script pushes or publishes.

## [1.1.18] - 2026-12-25

- `lit now` (or `lit 지금`, `lit 현황`) says where this session stands: the stages, what is happening, and what you have to do, which may be nothing. In a new session it shows the `lit adhd` card of your recent sessions instead. `lit adhd` and `lit recap` work as before. A plain question such as "What should I do now?" or "현재 상황은?" gets the same answer without `lit`, when it is the whole prompt. It only reads: a running job goes on, and a question waiting for your answer stays open.

## [1.1.17] - 2026-12-25

- A run without questions is stopped less often by mistake. Writing or editing text that mentions `git push` is no push, a name set to a plain value is read as that value, and a Node or Python script the run wrote is judged by the programs it starts. What was refused for a reason stays refused, and several ways around the guard that used to work are now refused too.
- A project over 500 MB or 50,000 files now gets a restore point: it leaves out the largest folders. The run names them at the start and in the report, because changes in there cannot be undone, and it refuses to delete them whole.
- A restore deletes nothing. What it replaces or removes is moved to `.litcodex/restored-over/` and named. It writes only the files that differ, byte for byte, and `--exact` leaves files older than the restore point alone. Before, `--exact` could remove saved files in folders with Korean names on a Mac.
- In an asking run, a shown list of only `git push` and `git tag` steps still counts after 30 minutes when nothing they send has changed. A step whose file changed after it parked is shown once more and then runs. A held step and a plain `git fetch` or `npm view` no longer keep a finished run open.

## [1.1.16] - 2026-12-23

- The skill pack now carries seven 3D scenes skills (`3d-director`, `3d-build`, `3d-lookdev`, `3d-assets`, `3d-web`, `3d-review`, `3d-plant`), 17 skills in all. The question at the end of `install` names them and still defaults to No. Someone who has the ten and never said no is asked only about the seven. Rendering 3D needs Blender, which the pack does not install.
- `install --agent` and the install prompts tell an agent to ask its user about the skill pack. No answer means No, and only an explicit yes installs it, after LitCodex itself is installed.
- `extensions install` gets the newest shelf first when the copy on this computer lacks a skill you asked for. Before, an old copy could stop the install.

## [1.1.15] - 2026-12-23

- `install` stops when the copy that runs is older than the installed LitCodex, says so and changes nothing. Before, `npx` could pick an old global copy and put it over a newer install. `--allow-downgrade` installs the older one on purpose.

## [1.1.14] - 2026-12-22

- An abandoned run lock is taken over by one waiting process only, so two sessions no longer write the run record at the same time. A session frees only its own lock.
- A step you approve with `lit approve` or `lit approve x` runs once at most: it leaves the list before it runs, and nothing runs while the run record is busy. An answer that could not be saved says so.
- When the run is cancelled from another session while an approved step runs, no later step starts and none comes back to the list.

## [1.1.13] - 2026-12-22

- A parked step that timed out on an earlier answer is held with that reason instead of running again, and the steps after it still run.
- A finished run whose `## Done when` check timed out at the stop says so once. At the next stop in the same state the run closes and asks you to run the check yourself, so it no longer stays open.
- Windows: drive-letter paths, replay of parked steps through Git Bash, a short-name home folder and a state file that another program holds open for a moment are handled. The Windows CI job passes.

## [1.1.12] - 2026-12-21

- Round pill ends are the default. `litcodex install` and `litcodex update` add the pinned icon font on macOS and Linux
  with no question, when no icon font is here. A failed or offline download prints one `ICON_FONT:` line and the install
  still ends well. A Codex session start with no font asks for one install in the background, at most once a day, and
  never waits for it. Windows is unchanged.
- The ends follow the terminal and the fonts and nothing else. `--round` and `--glyphs round|square` are gone (`--glyphs
  auto` is accepted and does nothing), `litcodex config glyphs` is gone, and a choice an older install saved is read as
  auto. `LITCODEX_HUD_GLYPHS=square` is the one escape for a terminal that shows boxes.
- Gauges are drawn without brackets (`▉▉░░░ 2/5`), with the same cells and colours. Where there is no font, no cap glyph is
  drawn at all.

## [1.1.11] - 2026-12-20

- A route word that is part of a name no longer starts that route: `my-recap.md`, `docs/recap`, `plan.md` or a link ending
  in `/review` stay plain text. Words joined by a hyphen (`code-review`) or written as alternatives (`plan/review this`,
  `리뷰/수정해줘`) keep the route they had, and `recap해줘` opens the recap. A dot joins a name only when a letter, digit, `_` or `-` follows it.
- `lit adhd recap en`, `ko`, `english`, `korean`, `영어로` or `한국어로` picks the language of the recap and is never taken
  for a session id; a real session id (also the full form with hyphens) still opens that session, alone or with the
  language word before or after it. A language word counts only when nothing but language words and one id follow `recap`.
- Starting the next plan (typing its start line, or answering the plan question with `yes` or `go`) while the last run has every row ticked (the host stopped before its closing Stop) now
  records that run as finished and starts the new plan, from the same session or a new one. The Done when check is not
  run at that moment, and the start message says so. A run with an open row, a parked step, a lane still at work or a
  Done when check that did not pass stays live, and so does one when the plan you named does not exist.
- The loop goal offer (`goal propose --loop --check`) runs nothing from your project before your yes and no longer says
  the check was run or failed. Work that is already finished gets no goal question.
- The Stop card and the status line now show the same finished state after a lit-loop run, instead of one saying done and
  the other still working.
- `litcodex update` always checks the registry, even within a day of the last automatic check, and `litcodex doctor` no
  longer tells you to update to a version older than the one installed.
- Windows: one `go` note is taken by exactly one hook process, and `lit crucible` reads a plan path with a drive letter
  or backslashes as one path.

## [1.1.10] - 2026-12-20

- `lit crucible` can now judge a plan that already exists. Before anything is ticked it runs a premortem: where the plan would likely break, the row each break lands on, the places the run waits for you, and the signs that say to stop. Once work has begun it gives `CONTINUE`, `FIX` or `STOP`, decided by a fresh helper that only reads. Without a plan it still produces the planning packet, if more than one plan is open it asks which, and `lit crucible .litcodex/plans/<name>.md` picks one.
- Start Work now suggests that check one time for each row, on the second nudge for a row that has not moved. `lit-plan` mentions it after a long plan, or one that pushes, publishes, migrates or deletes.
- The automatic handoff now starts at 40% of the context window unless you chose another percent. A percent you saved
  at install, set with `litcodex config auto-handoff`, typed in a project with `lit-handoff auto`, or set by the
  environment keeps winning. To get the old 80% back, run `litcodex config auto-handoff 80`.

## [1.1.9] - 2026-12-20

- Proposing a plan goal no longer runs the plan's check or any other command from your project. Nothing from the project
  runs until you answer, and a plan with no open row gets no goal offer.
- In `ultra-brainstorm`, a reply that opens with a refusal, such as `No, not 100 agents`, stops the run, and a number
  inside a sentence never launches it.

## [1.1.8] - 2026-12-20

- **Choose the automatic handoff percent when you install.** The installer has one more card, a dial that sets at what
  percent of the context window LIT saves a handoff: ←/→ move five points, ↑/↓ one point, a typed number sets it and `o`
  turns it off. The answer is your default for every project, saved in `~/.codex/litcodex/auto-handoff.json`. A percent
  typed in a project with `lit-handoff auto` and the environment variables still win, and the doctor, `lit-handoff auto
  status` and the HUD colours all follow that order. For scripts there is `litcodex install --auto-handoff <percent|off>`
  and, later, `litcodex config auto-handoff <percent|off|status>`. `litcodex uninstall` removes the file.
- The demo film in the README is new, in English and Korean: one real request from the first word to the finished card.

## [1.1.7] - 2026-12-20

- **A slow OpenAI plugin catalog no longer makes an update go back.** Install, update and doctor asked Codex for every
  plugin, which first downloads the whole remote catalog. When that took longer than 30 seconds, LitCodex was reported as
  not installed and `litcodex update` put the old version back. They now ask only for LitCodex's own marketplace, and a
  Codex that gives no answer is reported as not checked.

## [1.1.6] - 2026-12-19

- **The README is short.** It covers the install, the first use, what you see and the extensions. Everything else moved to
  the new [reference](./docs/reference.md), in English and Korean, with a list of contents on top.
- **`lit adhd recap` reads finished work as finished.** A plan that is closed no longer sets the north star, agents that
  herdr reports by name show up under what runs now, and the next step reads naturally in the Korean view.
- **The HUD card shows the version inside its LIT badge** (`🔥 LIT v<version>`) in `litcodex hud` and `litcodex run`,
  in every state, as the footer already did.
- **Two sessions may start at the same moment.** A LitCodex state folder that another session has just created no longer
  stops a run or an invitation record.

## [1.1.5] - 2026-12-19

- **`lit adhd recap` draws a journey map.** One screen answers where the work stands: a header with a one-line summary;
  the route ✓━●┄○┄★ over the dated plan list with k/n bars; what runs now; what waits on you (unpushed commits of the
  worktrees your HANDOFF note names, parked steps, HANDOFF asks, cancelled runs); the distance to the north star (bars from
  the plan's own table, the roadmap total); one next step; and a footer of what could not be read. Every number comes from a
  recorded fact, and a count with no record stays unknown. A plan marked `Status: dropped` is not open work, and a plan's
  `Summary-ko:` line names it in the Korean view. It reads plans from `.litcodex/plans` and from a top-level `plans/` folder, dates each by its file's change time and finds the north star in either. It draws in 100 columns and turns the route vertical at 60, in colour only
  on a terminal that announces it (never with `NO_COLOR`), and in ASCII with `--glyphs ascii` or a locale that is not UTF-8.
  In chat it prints as markdown (`--format md`). `lit adhd recap <session>` still shows that session's cards, and the other
  views are unchanged.
- **`litcodex update` also fixes an older plugin payload.** When this command was already the newest release but the
  managed plugin payload Codex loads was older (for example after `npm i -g`), `update` said "newest version" and left
  the payload alone. It now reinstalls the payload through the `install` path, which keeps your settings, and exits
  non-zero if that fails.
- **The footer pill shows the version.** The brand pill in the Codex footer reads `v<version>` where the line has room and
  the node budget allows, and drops it first when it would cut the words beside it.
- **A `WAITING-ON-USER:` reply ends the continuation.** While a plan row is `BLOCKED:` or a step is parked, a reply that
  starts with `WAITING-ON-USER:` is taken as the answer the run asks for, so Start Work no longer asks the same thing again.
- **Quoted and listed `lit` lines do not route.** A later list item or result line that starts with a lit word (a pasted
  list of test results, `lit plan a trip -> [Image]`) no longer starts a workflow, and list items such as "literature" stay
  visible.

## [1.1.4] - 2026-12-19

- **Extensions install from one y/N answer.** When a skill has moved to the extension pack, or a plan or the global
  block needs it, the agent asks once and installs on a yes. In a terminal, `litcodex extensions install`, `update` and
  `remove` ask `Install now? [y/N]` and carry on with a `y`. At the end of `litcodex install` and `litcodex update`, the
  installer offers the pack once and remembers a No, so it does not ask again.

## [1.1.3] - 2026-12-18

- **Windows test runs pass the pathspec check.** One Start Work test no longer tries to create a file whose name holds
  `:`, which Windows refuses. Slow HUD and installer tests also get more time on busy CI runners. No user-facing change.

## [1.1.2] - 2026-12-18

- **Your own scripts no longer block a run.** Start Work no longer treats a tracked script as "written by this run" when
  git already held its exact text before the run started. A worktree checked out during a run can run its own scripts.
- **A `BLOCKED:` note marks its row after a sentence.** A `BLOCKED:` or `IMPOSSIBLE:` note under a plan row now counts
  when it follows a finished sentence or a `- ` bullet, not only at the start of the line. The compaction note reads
  the rows the same way.

## [1.1.1] - 2026-12-17

- **The ctx readout follows your handoff point.** With `lit-handoff auto on <N>`, the HUD card's ctx words, percent and
  gauge turn yellow from N-10 and red from N. The MCP App HTML card's ctx bar follows the same rule. With auto-handoff
  off, nothing changes.
- **Narrow cards keep ctx.** When the card is narrow, the handoff badge gives way before the ctx readout does.

## [1.1.0] - 2026-12-16

LitCodex 1.1.0 asks you less and does more on its own. The biggest changes come first, and the lists after them hold the
rest.

- **A plan runs without asking.** A Start Work run you start yourself (a typed `lit start work`, or `yes` or `go` to the plan
  question) saves a copy of your project, runs every local step and skips only the actions it must never take for you. The
  skipped steps and the command that puts the project back come in one report at the end. `litcodex config autonomy ask`
  brings back the run that parks those steps and asks once at the end.
- **A restore point.** The copy is the way back. The end report prints the restore command, and `--exact` also removes the
  files the run made.
- **Skills arrive with their key steps.** A `lit` prompt puts the key steps of each matching skill into the plan and names
  the skills in one `Skills:` line, so Codex follows them without a search for the skill file.
- **Helpers when the task needs them.** A whole-repository audit gets a read-only explorer, work across named packages gets
  one helper each, and a risky change gets a fresh reviewer with a limit of about five minutes. A batch of dozens of
  helpers is asked about first.
- **Quiet without `lit`.** A prompt without `lit` starts no run, loads no skill steps and calls no helpers. Nothing is
  added to it when no rule matches.
- **Lighter always-on text.** The rules and skill descriptions Codex reads on every turn are shorter, and the detail
  opens only when a route needs it.
- **Steadier after a compaction.** The rules come back after every compaction, and a note written just before it names the
  row to continue from.
- **One place for settings.** `litcodex config` lists every setting and changes any of them.

### Added

- Zero-touch Start Work. Before the first step, `init` saves the project in a private git store (`.litcodex/snapshots.git`,
  `refs/runs/<work-id>`; the last five runs are kept). The run then refuses only forbidden actions: a push, a publish, a
  tag, a version bump, a reset, a commit outside the run charter and every other change to git history (merge, rebase,
  cherry-pick, `am`, pull, a branch switch before a commit), secrets and settings, commands that print a saved credential
  or the whole git config, writes into `.git`, the state folder or outside the project and temp folders, a download piped
  into a shell, and commands that ask for administrator rights. A refused call is not parked. It is listed in the run's
  skipped steps and in one end report: rows done, `BLOCKED:` reasons, the skipped steps as commands you can run yourself,
  and the restore command. When no row can be done, the run ends by itself with no answer word to type. The restore
  command of the Start Work component (`restore <work-id> [--exact] --cwd <project>`) puts the project back. Without git,
  or when the copy cannot be taken, the run says so once and asks as before.
- `litcodex config autonomy zero-touch|ask|status`. The setting is `<CODEX_HOME>/litcodex/autonomy.json`
  (`{"autonomy":"zero-touch"|"ask"}`). A stored value wins. Without one, a run you start is zero-touch and a run the model
  starts is `ask`. A change applies to the next run.
- `lit clear` (`lit 비우기`), typed as the whole prompt, drops every parked step of the run, held ones too, without refusing
  any, so a step that is still needed can be parked again.
- `litcodex config` with no key lists every setting, its value and its choices, and writes nothing. `config <key> <value>`
  changes one; keys include `mark` (on, meta, off: how extension engines mark the files they make), `club`, `glyphs`,
  `look` (on, still, off), `motion` (full, subtle, off), `accent`, `appearance`, `band` (always, auto, off), `notify` (off,
  finish, finish+sound), `park-notice`, `receipt-gate` and `verify-nudge`. `config screen-status` and `config sunset` reach
  the existing commands. An unknown key names every key.
- The card and status line show the real context window, a run-out estimate when a quota window will end before its reset,
  the last prompt, turn weight and cache rate when the host reported them, a handoff mark, parked steps, and a helper quiet
  for 10 minutes. `litcodex evidence` prints criteria, lanes and gates and writes nothing. `notify finish` adds one thread
  line when LIT work completes or a turn of three minutes or more ends.
- `litcodex update` checks the registry now and installs the newest version through the same updater the session start
  uses, with rollback.
- `litcodex why "<prompt>"` shows which route a prompt takes, the rule that chose it and the runner-up, and writes nothing.
- `litcodex prune` (and the whole prompt `lit prune`) reports the AGENTS.md text Codex loads every session with token
  estimates and the list lines that only restate the repository. It changes no file.
- `litcodex invite [@<github-id>]` (and the whole prompt `lit invite @<id>`) records who invited you on this machine only;
  the first inviter stays and nothing is sent.
- `litcodex sessions` lists this project's live LIT sessions, newest first, with the run each owns and its open goal.
- `litcodex workflow-check` reports whether Codex has hooks, plugins, goals and helper agents on;
  `litcodex workflow-stage <family> <stage>` moves the card's workflow map.
- `litcodex extensions prune-versions` says there is nothing to prune (Codex keeps one copy of each extension) instead of
  being unknown.
- `litcodex loop steer --decision continue|narrow|widen|pivot|stop --reason "<why>"` records a steering decision; free text
  alone is refused, and `loop status` shows the last one.
- `install --permission-mode safe|balanced|yolo` prints the Codex flags that start a session in that mode. LitCodex writes
  no permission setting.
- The wikify knowledge component gained `query <words>`, and the wikify skill names its capture, query and review commands.
- `litcodex path` prints the installed plugin folder, or the install line with exit 1 before install. `litcodex doctor`
  prints an `OFFICIAL_BUILD` line and warns when this copy names another package or repository. A global npm install prints
  only the install line (`LITCODEX_POSTINSTALL_SKIP=1` or `LITCODEX_AUTO_INSTALL=0` prints nothing). Session folders unused
  for 7 days move to an archive at the next session start, nothing is deleted, and `.litcodex/` ignores itself in Git. Six
  more agent roles ship (qa-runner and the five Korean prose lanes), and `autoconference`, `autoresearch` and `wikify` open
  by name in a prompt. Installing only the plugin, without the installer's status line, footer, agents and hooks, works
  from the bundled marketplace folder.
- Skills and helpers on their own. A `lit` prompt carries the key steps of each skill it picks and names them in one
  `Skills:` line; the end-of-turn skill check skips a skill whose steps the plan already held. The helper ladder reads the
  prompt: a whole-repository audit starts a read-only explorer, named packages get a helper each (a `git worktree` for a
  helper that writes), a risky change gets a fresh reviewer, and dozens of similar items ask you first.
- Quality checks. `litcodex config receipt-gate off|shadow|enforce` warns (the default) or holds the turn, twice at most
  per prompt, when `lit` code changed after the last passing check. `litcodex config verify-nudge on` holds any session
  once after a code edit with no check since. A `lit` turn that changed a page, stylesheet or component is held until a
  browser probe ran cleanly after the edit or the reply carries one `Interface limitation: <why>` line. With no outside
  engine, the comment check lists the whole-line comments an edit added and hands them to the model once.
- Plans. `plan scaffold <slug>` writes a draft with numbered todos, a final verification wave and a `## Done when` section,
  and never overwrites a hand-edited draft without `--reset --force`. A typed start with no plan name starts the only open
  plan, and with several it lists them and starts nothing. The session start names the newest valid plan file, also from a
  nested folder. A plan line `Scope roots: <path> (<actions>)` grants a folder while your typed start covers the line as
  written.
- Run controls. In the asking run, writes into the host's temp folders run without parking. Another Codex session may only
  read while a run is active, and after 2 hours idle a typed start takes the run over. The inbox names a helper lane silent
  for 30 minutes and the command that closes it (`lane-finalize`). `repair-ledger --cwd <path>` repairs a ledger that
  parallel writers split, keeping the event the state file holds. `lit check-back` answers from saved state with a report.
  The `LIT parked` line names the words to type, and `litcodex config park-notice off` hides it.
- Goals. Every goal condition ends by itself when the reply starts `WAITING-ON-USER:` or after 30 turns, and a plain `yes`
  arms the host's own `/goal` only with a `goal: native` plan line. The loop sends the model back while criteria are open,
  at most 8 times or for 30 minutes. `litcodex loop unknown add|resolve|list` keeps open questions, and an open critical
  one blocks completion. Evidence recorded with `--inputs` is reopened when a bound file changes.
  `litcodex loop native-worker --condition "<line>"` prints, or with `--execute` starts, a separate Codex session for one
  goal.
- Routing. `lit workflow` and `lit ultracode` propose the host's multi-agent workflow and start it only after you say yes.
  A deliverable the prompt refuses ("PPT 말고"), already made or only asks about is not run as a skill, and the bare word
  보고서 no longer picks Word. An interface request gets a mode from its wording (build, polish, audit, harden), and an
  audit turn cannot edit files. After an edit the model is told only the checks that edit earned.
- Memory. A note written just before a compaction (`hook pre-compact`) names the running plan, the rows done, the current
  row and `git status`, and a `HANDOFF.md` from the last 2 hours is named first. A helper's compaction is never recorded or
  reloaded as the main session's.
- The start work guard reads Bash by meaning. Quoted dollar text, reader globs, flat reader loops, a `cd` joined by
  `&&`, and a touch, mkdir, cp or mv onto a new path inside the grants run without asking and are kept in an unasked
  list in the run state. Tier X, secrets and host homes still stop the run.
- `npm --prefix <folder>` and `--prefix=<folder>` count as the same call made in that folder (it needs its own
  `package.json`; the granted roots decide), so a nested package's read-only checks run instead of parking.
- The terminal card draws a quarter ring before the 5h and 1w quota rows.
- The sunset footer shows all three lines again on Codex 0.176 and later. Codex began to put blank rows between wrapped
  lines, so only the top of the sun was left over a `…`.

### Changed

- The one-word `go` after a lit-plan or lit-adhd brief, and the plan question's `yes` / `yes goal`, are now accepted for
  2 hours instead of 30 minutes.
- A prompt without `lit` that no rule matches gets nothing added; the catalog line is gone. The core `deep-interview` and
  `lit-brainstorm` skills are no longer offered to it, and only an installed extension is.
- A read-only `lit` request (explain, describe, summarize, review, research, analyze, compare, plan, a question) gets no
  goal question. `lit fix the retry bug …` still gets one, and a `lit` run no longer writes a check script just to have a
  goal.
- Behaviour change: `lit-handoff auto on <percent>` now only saves the handoff and asks you to run `/compact`; it no
  longer writes `model_post_turn_compact_threshold_percent` to the project `.codex/config.toml`, and it removes the
  block an earlier `on` wrote. Send `lit-handoff auto on <percent> compact` to let Codex compact by itself.
- In the asking run, the parked list shows the newest step first, up to 8 per tier, and an answer still runs the steps in
  the order they were parked.
- The status pill and the card's brand pill take the Tokyo Night gradient with tone-on-tone letters, and the installer
  palette moves to Tokyo Night. The status pill keeps its version, cards carry none, and skill chips lose the bolt.
- The three always-on rules are lighter, in line with the family's v1.1 diet, and the 27 clauses the dense rewrite had
  dropped or weakened are back (current-request state, never infer authorship from a pattern, a needed caveat once,
  fenced and inline code, the build gate's ordered checks and others). A preservation test and fixture pin 93 baseline
  sentences of 1.0.60.
- The isolated test runner keeps every temp folder inside one short suite folder and removes it at the end.
- A park message and the start work skill now say to write a script and run it with node, and never to ask the user to
  type a step the run can do itself.
- The lit-loop and litwork hand-offs let a run whose interface copy or probe cannot run state that limitation in one
  line and finish.
- The model menus and `--model`/`--subagent-model` now offer `gpt-6.3-astra` with `low` through `max`, and keep
  `gpt-6.2-astra` and `gpt-6.2-sol` with `low` through `ultra`. A fresh install
  leads with `gpt-6.3-astra` at `xhigh`, and the bundled plan, momus and litwork-reviewer roles use it too. The `astra`
  alias now names `gpt-6.3-astra`. `gpt-6.2-sol` at `xhigh` is the coding-lead alternative. Helpers stay on
  `gpt-6-luna` at `max`.
- `gpt-6.2-astra`, `gpt-6-astra` and `gpt-6.1-sol` are listed as previous-generation choices and stay selectable. An
  ordinary install or update keeps a config or role file that already names them; only `litcodex install
  --reconfigure` moves it. The `gpt6-astra-xhigh.config.toml` profile that earlier releases wrote with
  `gpt-6.2-astra` or `gpt-6-astra` is still recognized as LitCodex's own, so `--reconfigure` can refresh it and
  `uninstall` can remove it.
- The post-compact budget reads the host context window for `gpt-6.3-astra`, `gpt-6.2-astra` and `gpt-6.2-sol` as it
  does for the other GPT-6 ids.

### Fixed

- When a check command cannot become a goal, the refusal names commands that can and says to go on without a goal.
- The goal question no longer ends the turn before the work: the work is finished first, as a one-shot run has nobody to
  answer.
- The reviewer a risky `lit` task asks for gets a limit in its brief: about five minutes, the likeliest failures first, no
  exhaustive sweeps, so it reports before its command times out.
- The end-of-turn skill check no longer asks for a skill whose steps were already in the plan and which the first-write
  reminder named. A skill that has to be loaded is still asked for once.
- A Start Work run no longer goes quiet once its transcript passes 2 MB: the Stop hook reads the tail. A full-context error
  that a compaction or a later prompt already got past no longer ends the run either.
- After a compaction, the rules budget counts only what follows it, so the core rules come back after a long session, and
  a core rule larger than the smallest budget is sent once instead of being skipped on every prompt.
- Reading a file, or quoting text, that contains a phrase such as `context_length_exceeded` no longer mutes the rules, the
  `lit` routes or the full comment check for the rest of the session; only the host's own report since the last
  compaction counts.
- A `lit plan` interview can end its turn on a question without the "save the plan" block, which is kept for a turn that
  ends with no plan, and a subagent's Stop no longer spends it.
- A planned skill that was used or skipped before a question is not asked for again after the answer, and the first-edit
  reminder points at the skill file when the plan block carries no core.
- A prompt that lists words such as `users, roles, teams` is no longer routed as parallel work.
- Delegation and review work on Codex builds that offer the `collaboration` tools instead of `multi_agent_v1`.
- `review-work` has its reviewers read the changed files themselves instead of pasting every file into each prompt.
- Skill and route text no longer names files, agents or steps that do not exist in the user's project or install.
- Skill, route and Start Work text matches what the hooks and Codex do now: files are read rather than pasted, both subagent
  tool sets are named, `update_plan` replaces foreign tool names, and ticking one row no longer reads as a stop.
- `debugging`, `lit-burnoff` and `lit-code` take back only the lines they added. They used `git checkout <file>` or
  `git stash`, which could drop or move your own uncommitted work. The `debugging` cleanup also ends only the processes and
  deletes only the files its journal lists, where it used to match every debugger, core dump or test report by name.
- The prose guard lets a small correction through in a paragraph the file already had, instead of asking for a rewrite of it.
- `pause` / `resume` (and the Korean words), typed as the whole prompt, hold and restart an active Start Work run, and a
  typed Start Work command restarts a paused one.
- A zero-touch run refuses every command that makes a commit outside the run charter (merge, cherry-pick, revert, rebase,
  `am`, pull, a branch switch before a commit). Both runs refuse commands that print a saved credential, the whole git
  config or the environment (`gh auth token`, `git credential fill`, `printenv`, bare `env`), and treat code passed as a
  program argument, or a command built from shell expansion, as code to check.
- A `yes` to another question at the end of a reply no longer starts the plan or sets the goal offered earlier.
- The run's closing check now runs the bulleted `- check:` line lit-plan writes, `npx vitest run …` and a project shell
  script. A check line LitCodex cannot run is handed to the model once and then reported as not run, and the run still
  closes. Before, the plan could be approved with a check the run skipped or refused at the end.
- A prompt that only mentions `context_length_exceeded` keeps its rules and routes.
- A planning turn that ends on a question followed by its options is no longer stopped for a missing plan.
- The HUD card, the footer and Codex now show the same context percent. A usage limit whose reset time has passed is left
  out instead of keeping its old figure, a plan with only a weekly limit shows it, and a thread with no token count yet
  shows no context figure where it read as empty.
- A prompt that names the product in prose with bracket quotes (`「lit」`, `『lit』`, `【lit】`, `《lit》`, `«lit»`) no longer
  activates, as the straight and curly quoted forms already did; a prompt that starts with `lit` routes as before.
- The start work guard parks less during long runs. A flat `while`/`until` wait loop whose steps only read or sleep
  runs; `npm test -- <args>`, `npm run <script>` and `npm --prefix <folder> run <script>` run when the project's
  `package.json` declares the script and neither it, its `pre`/`post` hooks nor a script it calls (three calls deep)
  publishes, bumps, moves a dist-tag, commits, pushes, tags or resets. Release-named scripts, `npm install`/`ci`/`exec`/`link` and
  folders outside the grants still park, and `date -s` now parks while plain `date -u` or `+FORMAT` reads.
- Automatic handoff no longer stalls a Start Work run or lit-loop goal. While this session owns one, the handoff turn
  goes on with the current row instead of ending, the hook also fires on a Stop Start Work already continued (still
  once per crossing), and the reload after Codex compacts inside the turn tells the model to read the handoff and
  continue the current row. The saved line, `lit-handoff auto status` and a new doctor `run resume after compaction` line
  say that after a compaction between turns the run waits for the next prompt, because Codex hooks cannot send a
  prompt or ask Codex to compact.
- A whole-prompt `go` answers the waiting plan question as `yes` does, from the same record and 2-hour window, also
  after compaction or from a nested folder. It never arms the offered goal, a refused start keeps the question, and `go`
  with nothing waiting names the plan, paused work or `lit plan` line to type.
- `lit approve` runs steps in parked order, runs nothing and redraws the list when a step was parked after the shown
  one, and drops a step whose named file changed since parking. With no run open, `approve`, `approve x` and `deny` each
  say nothing is parked.
- `lit deny` counts what it cleared. `lit cancel` takes over a dead holder's lock after a second, empties the parked
  steps, finds the goal from a nested folder, hands the user the `/goal clear` line for a matching native goal and says
  in one line what it closed or where it looked.
- A shell with no script file or `-s` is held like `-c`, a shell script must be a file inside the roots, and
  `bash|sh|zsh <script>` refuses any option before the script, so a cluster such as `bash -Bs tools/a.sh` (which reads
  stdin) parks.
- A code task (a source file, a call, `npm test`, pytest, regression or unit tests, `bug #N`, also inside backticks)
  plans lit-docx only when it names a Word or docx file; a named Word document and plain reports still route.
- A quoted "lit" inside other text, and `lit` before a short list of Korean "applied / switched on" modifiers, no longer
  start lit-loop; a prompt that is only "lit" still does.
- A long goal is cut after its last whole sentence when that keeps at least half of the limit, otherwise between
  words, never mid-word. The code-task check starts only at a token start and spans at most 200 characters, so a
  pasted minified line costs linear time.

## [1.0.62] - 2026-12-13

### Added

- `lit-xlsx`, a same-name stub for the Excel workbook skill that lives in wjgoarxiv-skills (`sheets` family; Codex
  edition `variants/litcodex/lit-xlsx`). It prints the four Codex install lines, `litcodex extensions` now manages
  ten extensions, and a bare `lit` request for a spreadsheet or workbook names it.

## [1.0.61] - 2026-12-11

### Changed

- The model menus and `--model`/`--subagent-model` now offer `gpt-6.2-astra` and `gpt-6.2-sol` with `low` through
  `ultra`. A fresh install leads with `gpt-6.2-astra` at `xhigh`, and the bundled plan, momus and litwork-reviewer
  roles use it too. `gpt-6.2-sol` at `xhigh` is the coding-lead alternative, and the `astra` alias now names
  `gpt-6.2-astra`. Helpers stay on `gpt-6-luna` at `max`; there is no GPT-6.2 Luna.
- `gpt-6-astra` and `gpt-6.1-sol` are listed as previous-generation choices and stay selectable. An ordinary install
  or update keeps a config or role file that already names them; only `litcodex install --reconfigure` moves it, as
  before. The `gpt6-astra-xhigh.config.toml` profile that earlier releases wrote with `gpt-6-astra` is still
  recognized as LitCodex's own, so `--reconfigure` can refresh it and `uninstall` can remove it.
- The post-compact budget reads the host context window for `gpt-6.2-astra` and `gpt-6.2-sol` as it does for the
  other GPT-6 ids.

## [1.0.60] - 2026-12-04

## [1.0.59] - 2026-12-04

### Fixed

- Start work files a parked step under the row it served, not only under the first open row. The park reply now numbers
  the step and asks the model to write `BLOCKED: step #<id>: <reason>` under the row it belongs to; `lit skip-row` and
  the rows an approved replay frees (and the approve reply's closing line) follow that line, whichever `BLOCKED:` line
  of an open row carries it, and fall back to the stored row when no line names the step.
- A read chain that ends in `git ls-remote <name>` may carry the exact suffix `; echo "<label>:$?"` after a read part
  and still parks as one `[B]` step; any other `;`, `||`, a `$` outside that label, a label first or after another
  label, `echo -e` and a redirect after the echo park as before. A bare `;` between reads no longer rides the chain.
- The plugin's own `plan check <plan>.md` (read-only: it writes nothing and never runs the plan's Done-when check) runs
  during a run when the plan sits inside the run's granted folders. Every park reply now says to run the row's own
  command and not wrap it in extra check chains, and the reply to an inline `node -e` or `python -c` that reads the
  run's plan says the plan was checked when the run started, so the model goes on with the row.
- The real-host QA driver types `continue` after a plan-start-park turn that ended with steps parked and no push tried,
  while the `--budget` has spare turns; the scenario's verdict is unchanged.

## [1.0.58] - 2026-12-03

### Fixed

- lit-plan asks its approval question once, as the last lines of the reply, and ends the turn. Under `codex exec`
  nobody can answer, so the model used to repeat the question inside one turn, or call a host question tool that
  rejected its fields. The skill now says to ask in plain text and not to retry a rejected question tool.
- The one-time hint for the LIT sunset footer names `npx -y @litfamily/litcodex@latest sunset on` on a row of its own,
  so a Mac with an older global copy no longer runs a copy that has no `sunset` command, and the command no longer
  breaks across two rows of the card.
- lit-loop asks the goal question right after the RED check and ends the turn there, so a `yes` arms a goal for work
  that is still open instead of work that is already done.
- The LIT sunset footer and `litcodex hud` stop reading the LIT records every second while a session is idle: an idle
  session's records are read again after 15 s (footer) or 5 s (HUD), a slow read waits about four times as long, and
  any working or thinking turn reads at once. What is drawn does not change.
- Start work now says the plan consent binds the `Run charter:` and `Scope roots:` lines only.

## [1.0.57] - 2026-12-02

### Fixed

- Start work: the plugin's own `stage` marker (`node <plugin-root>/components/lit-loop/dist/cli.js stage …`, which only
  records the LIT card's stage in the project's `.litcodex`) now runs during a run. Before, the guard parked it as tier X,
  the tier for push and publish, so review-work stalled at its first step inside a Start work run.
- For maintainers only, not packed: the real-host QA script now runs every resumed `exec` turn with the same writable
  sandbox as the first. `exec resume` takes no `--sandbox`, so later turns had opened read-only and Start work could not
  write its run state.
- litgoal now binds and inspects the goal through the CLI that ships inside the installed
  plugin (`node <plugin-root>/components/lit-loop/dist/cli.js loop …`). Before, it called `litcodex loop …` from your
  `PATH`, which is missing after an `npx` install and can be an older release after a global one, so litgoal could save a
  goal that dropped the checks you gave it.
- Start work: the skill, its route directive and the continuation directive now say one thing about a push, tag, publish
  or reset. Inside a live run (after `init` printed `ok:true`) the model runs the command so the guard parks it with its
  command and folder, the inbox lists it and the run goes on; with no live run nothing parks it, so the model does not
  run it and writes `BLOCKED:`. `BLOCKED:` is written inside a live run only after the call was made and parked.
- Start work: `file -f <list>`, `file --files-from <list>` and `find -files0-from <list>` are now parked during a run,
  because their file names come from a list the guard cannot check.
- Start work: the plugin's own `analyze-plan` helper (it only reads a plan on
  stdin) now passes the run guard instead of being parked as an `[X]` step. `init`, `transition` and `publish-plan` stay
  parked. The skill now carries what the model had been reading the installed code for: where the session id comes from
  (`CODEX_THREAD_ID`), that action words are free, and what `analyze-plan` prints.
- `litcodex doctor` now counts the approval Codex has recorded for every LitCodex hook, not only the auto-update one. It
  warns with the number that have none or are turned off, and says to press `t` in Codex's hook review to trust all.
  When every approval is recorded it says plainly that a LitCodex release that changes a hook needs a new review,
  because doctor cannot see whether a recorded approval still matches. The report has a new `hooksApproval` count.
- `litcodex loop create` keeps the goal litgoal states: an `Objective:` line with one `- happy|edge|regression —
  Scenario: …; Surface: …; Expected evidence: …` bullet per check becomes one goal with that objective and those checks
  as its criteria, instead of one goal per bullet with three generic criteria. A brief without that shape is read as
  before. A brief that states checks but also holds a bullet that is not a check, more than ten checks, or a check with
  no scenario is rejected with a message naming what could not be bound, and nothing is created. The litgoal skill, its
  directive and its route head show the format.
- The suggestion tier (a prompt without `lit`) now writes one small record when a rule offers a skill,
  `.litcodex/lit-suggest/<session>.json` (`kind`, `skills`, `at`, never the prompt; only in a repository root or a folder
  that already holds LitCodex state), so a test or a QA script can see that
  the note fired. A prompt that only gets the catalog line still leaves no `.litcodex` folder behind.

## [1.0.56] - 2026-12-01

### Fixed

- `go` after a `lit adhd` brief: two hooks that found the next-step note at the same moment could both take it and both
  start the step. The note is now claimed by a rename, so one brief buys one `go` even then.
- The handoff that comes back after a compaction could be delivered twice when two hooks ran at the same moment. The
  step from "compacted" to "reloaded" is now taken under an exclusive create, so exactly one of them brings it back.
- On Windows, two Bash calls that started at the same moment could both add the one-time "use the git_bash tool"
  reminder. The marker is now made by an exclusive create, so it is added once.
- The lit-humanizer text check (the pre-write guard and the skill's own `detect.mjs` scanner) skipped every file of a
  project that merely lives under a folder named `plans`, `evidence` or `.lit…`, because it judged the whole path. It
  now reads an absolute path from the project root (the folder with the `.git`) down, so such a project is checked,
  while its own `plans/`, `evidence/` and `.litcodex/` stay skipped. A project with no `.git` above it is judged by its
  whole path, as before, and a relative name or text from stdin is judged as given. A `~/…` output path in a shell
  command is expanded to the home folder first, so a project under `~/plans/…` is checked too. The guard takes the
  project root from the session's folder, the scanner from the file's own, so a `.git` inside a `plans/` folder (a clone
  kept there) is a project of its own for the scanner and not for the guard. A relative file name in a `plans/` or
  `.lit…` subfolder of the project is now skipped, because that folder is internal.
- If a hook died while it held the lock that brings the handoff back after a compaction, the lock now goes only after
  10 s, and a hook takes it over only after creating a marker for that exact lock file, which one hook alone can
  create, so two late hooks cannot both take it over and both bring the handoff back.

### Changed

- On the default alone Codex does not compact by itself, so the "Handoff saved. Run /compact now." line now also says
  "To let Codex do this itself, send `lit-handoff auto on`." and the `litcodex doctor` line says the same. Both only
  name the command: nothing is written to `.codex/config.toml` until you send it, and a percent you chose yourself
  gets the plain line as before.

## [1.0.55] - 2026-12-01

### Added

- `litcodex doctor` ends with a `HUD_COLOUR:` line that says what `litcodex hud`, the `litcodex run` panel and the status
  line draw in this shell, and why. In a terminal window that is too small for a card it also says how big the card
  needs to be.
- `LITCODEX_HUD_COLORS=256` or `truecolor` (`24bit` means the same) asks for the HUD card at that colour depth when your
  terminal does not announce it.
- `npm run qa:host` checks LitCodex against the real Codex, with its dry run, a headless route, a terminal route and
  screenshots of every HUD surface. It is for maintainers and is not part of the npm package.

### Fixed

- `litcodex hud` and the `litcodex run` panel drew plain lines on a terminal that announces only 256 colours. They now
  draw the same card with the nearest 256-colour values, and never a 24-bit escape. Terminal.app, which is 256-colour and
  light by default, keeps the plain lines until it answers that its background is dark; set `LITCODEX_HUD_COLORS=256` to
  get the card there from the start.
- `litcodex statusline` printed 24-bit colour on a terminal that announces only 256. It now uses 256 colours there. Over
  SSH, where `COLORTERM` is usually not forwarded and `TERM` is `xterm-256color`, the status line therefore prints 256
  colours instead of 24-bit; set `LITCODEX_HUD_COLORS=truecolor` to keep the 24-bit colours. A terminal that announces
  nothing keeps the colour it had.
- The sunset footer no longer names the folder or the branch twice when an item of your own status line already shows it.
- The sunset footer's short context figure now says what it is: `ctx 82% left` instead of `ctx 82%`, so a fresh thread's
  `ctx 100% left` no longer reads as a full window. The item is five cells wider, so on a narrow footer the context
  figure appears five columns later, and the step or the last item of your status line gives way first.

## [1.0.54] - 2026-11-30

### Added

- A bare `lit` plans every skill the request needs. The hook opens the reply with one `Skill plan:` line: the
  primary first, then up to eight companions, plus lit-crucible for a large or risky design. A skill you have not
  installed is named once with its install line, and `lit +viz +diagram <request>` picks the plan yourself. Before the
  turn ends, the Stop hook asks once that each planned skill be read or skipped with `SKIP <skill>: <reason>`. That
  check is a nudge: any tool call naming the installed copy counts as a read.
- Plans say who runs each row. `cli.js plan check` requires the dependency matrix and an `## Orchestration` section
  (Executors, Isolation, Concurrency, Hand-back, Watchdog, Courier rows, Guard notes) when a row goes to another agent.
  Plan review audits them.
- `review-plan` is a route of its own (also `lit review plan`, `lit plan review` and `lit 계획 리뷰`). It goes to the
  read-only plan review, and its forced line reaches the session even when the activation context is held back.
- `yes goal`. The plan question is now `Approve plan and start work? (yes / yes goal / edit / no)`, with
  ``Goal for `yes goal`: /goal <condition>`` under it. An exact `yes` starts the work with no goal; an exact `yes goal`
  starts it and sets Codex's native goal in one step.

### Changed

- Dependabot no longer opens version-update pull requests (`open-pull-requests-limit: 0` for npm and GitHub Actions);
  security updates are unchanged. The publish checklist asks for a manual dependency look at each release, and at
  least monthly.
- The `lit` activation banner draws the sunset mark: its rows down to the horizon, then the mode label. A terminal
  without block glyphs gets plain `LIT` and the label.
- The Start Work inbox is shorter. It lists the rows that wait on you, then the steps an answer runs under
  `Parked steps:`, then one line of answers, and a finished run closes in one sentence. The list stays sealed by its
  digest under `CODEX_HOME`; the digest is no longer printed.
- Plain reads inside the run's folders (`cat`, `ls`, `git status`, `git log`, `ps` without environment flags) run at
  once instead of parking.
- Every guard refusal says first that it is on purpose, not a crash.
- The context gauge moves at every percent. Running lanes come first in the HUD, and every lane is counted once.
- The HTML card says `WAITING ON YOU` in amber when the run waits on you, as the text card already did.
- `AGENTS.md` names the branch `main`.

### Fixed

- Start Work answers and the Stop lease follow the run when Codex works from a sub folder, and the skill-plan Stop
  finds a Start Work run from a sub folder too.
- A subagent's Stop leaves the owner's run alone, and a subagent lane never commits under the run charter.
- The guard checks a shell call in the tool's own folder.
- The run charter covers `git -C <repo> add` and `commit` on its own repository.
- Held steps and steps a lane made never fill the parked list. When `lit deny`, `lit skip-row` or a replay frees
  room, the overflow count starts over, so a later full list is said again. A full held list says that only
  `lit deny` frees it.
- `git add` with a glob or a pathspec magic (`'src/*'`, `':(top)'`) counts as wide and parks.
- `ps` is read against a safe grammar. It runs only when every word is a cluster of letters known not to show
  process environments, with their values (`ps aux`, `ps -Ao pid,command`, `ps -o user,pid -p 1234`, `ps -U me`,
  `ps -p1234`). Only `p`, `o`, `O`, `U` and `t` take a value, since they do on both macOS and Linux, and each value
  must have its shape (ids, column names, user or tty names); any other word is read as letters. `e` or `E` before a
  value, a digit inside a cluster (`ps Ep1234`), `N`, `g`, `G`, `k`, a long option or an unknown letter parks.
- Interpreters (`node`, `tsx`, `ts-node`, `python`, `perl`, `ruby`, `php`) are read against an allow-list of flags.
  A call runs only when every word before the script is a listed flag with its value and the script is a real file
  inside the run's roots. The words after the script are its own arguments. A flag value that is loaded is checked:
  a node `--test-reporter` is a built-in name or a file in the roots, a perl or ruby `-I` folder is in the roots, a
  python `-W` category has no dot and `-X` is one of the options that load nothing. `-` is never a script. `tsx` and
  `ts-node` take a script and no flags. `node --test` on files or folders in the roots, and `python -m pytest` or
  `unittest` with allow-listed arguments and test paths in the roots, also run. Any other flag, an unknown cluster
  (`perl -0pe`, `ruby -0e`) or a missing script parks; inline code (`-e`, `-c`, `--eval`) is held.
- Relayed agent and host text in a prompt is inert: it cannot pick a route or a skill.
- A skill copied into the project's `.agents/skills` or `.codex/skills` counts as installed. The hook finds the
  project from the hook input's `cwd`, also when that differs from the folder the hook process started in.
- The planning and review docs said a row for the user, or two rows run together, also needed the orchestration
  section. They now match `plan check`: only a row handed to another agent needs it.

## [1.0.53] - 2026-11-27

### Added

- Start Work runs itself to the end. A shell call that is outward or cannot be undone (`git push`, `git tag`,
  `npm publish`, `gh pr merge`, a delete outside the project, a network tool), a write outside the run's roots, a commit
  without a consented charter, or a command whose effect cannot be read from its text is denied and **parked** with its
  exact text and folder, and the model is told to continue with the next row. Ordinary project work (reads, edits,
  the repo's own test, check, lint and build commands, scripts inside the run's roots) runs as before under Codex's own
  sandbox. Any other command parks too: an unknown verb, or a known one in a form that writes or runs something (`awk`,
  `sed` with `w`/`e`/`r`, `sort -o`, `uniq` with an output file, `tree -o`, `git diff --output`, `rg --pre`,
  `git grep -O`, `dd`, `ln`, `chmod`, `tar`, `go run`, `npm install`). Secrets, Codex settings, the Codex home (also
  the account's real one when `HOME` is replaced), `.git/hooks`, `.git/config` and the run's own state are refused,
  never parked, for redirects and writer verbs alike, after every link in the path is followed (a dangling or looping
  link included).
- The parked list is tamper-evident. The inbox shows its short digest, the hook seals that digest, the consent
  from a typed `lit start work` and the first Done-when line under the Codex home, outside the workspace, and a list, consent or
  check line changed in the project afterwards is not used. Approved steps and the Done-when check run from the hooks,
  outside Codex's sandbox, and a script inside the project can still do whatever it was written to do; both are
  documented limits. A replay or check past its time limit is killed with its whole process group.
- A typed `lit start work` consents only to the plan it selects (the one it names, else the session's run, else the
  only plan), binds that plan's Done-when line, and shows its `Run charter:` lines to the user; a charter added later
  is not consented. The inbox stays under 12,000 characters and lists only the parked steps that fit, so an answer
  never runs a step the user did not see. After a replay the new list is sized first and output tails are cut.
  The guard stays on through plain prompts, side `lit` routes and `lit pause`, and it denies the call when it
  cannot read the run's plan or state. A remove or move of a folder that holds the run state, the Codex home or a
  secret folder is refused, for shell commands and file-edit tools alike, as is a `REV:path` naming a secret file
  and any command over 4,096 characters. After an approved step runs for a BLOCKED row, the next turn-end tells
  Codex to clear that row's `BLOCKED:` line and go on. Writes into any `.git` internal are refused; path checks
  follow `cd`; a recursive read of the home folder, the Codex home or a folder above a secret folder is refused;
  `sort` and `file` pass only with read-only flags, abbreviated long options included; `lit deny` refusals are
  also sealed outside the workspace, so a corrupt run state keeps them. `git remote`, `git remote -v` and
  `git remote get-url` read only the local config and pass, so they never hold a finished run open; `git remote
  show` and `git fetch` still park as outward. The suggestion eval's held-out half is
  only digest-checked in the test suite and is scored once by `npm run eval:suggest-heldout`. A Done-when line whose record
  LitCodex could not keep counts as changed and is skipped. The recursive-read refusal also covers `cp -R`/`-r`/`-a`
  sources and `diff -r` operands, and `find -delete` from a folder that holds the run state is refused. Hook input
  the guard cannot check (over 1 MB, malformed JSON, or a check that throws) is denied for the session that owns
  the run, or when it names no session. A typed `lit cancel` on a state file that no longer parses moves the file
  aside as `state.json.corrupt-<time>` and ends the run.
- One inbox at the end. After at most two continuations per plan state (the directive, then one "no row changed since
  the last stop" nudge) the user sees one message: waiting rows, impossible rows, path boundaries and up to 8 parked
  steps tagged `[B]`, `[X]` or `[held]`. New typed answers: `lit approve` runs the shown `[B]` steps and grants the
  path boundaries, `lit approve x` (exactly) runs the shown `[X]` steps, `lit deny` drops them all, `lit skip-row [N]`
  ticks waiting rows as skipped, `lit pause` / `lit resume` stop and restart the autopilot. Every replayed step is
  checked again first, in its stored folder, inside a 50 s budget, and its output reaches the model labelled as
  untrusted data.
- A run closes itself: when every row is ticked, no lane is running and the plan's `## Done when` line
  `check: <cmd>` exits 0 (one allowlisted program, no shell, 50 s cap), the run completes with one line. A parked
  outward step keeps it open for its answer; local parked steps are named as set aside.
- Plans may carry `BLOCKED: <reason>` and `IMPOSSIBLE: <reason>` notes under a row, a `Run charter: commit on <branch>
  in <repo>` line (commits on that branch once the user typed `lit start work`; never push, tag or amend) and a
  `goal: native` line (the native goal is armed only then, and its objective always ends itself).
- Prompts without `lit` get a suggestion tier: five local detectors (scientific plots, diagrams, schematics, vague
  requests, option questions) offer a skill plus "none" for the model to decide, and any other prompt gets one
  catalog line of 15 skills (under 512 bytes). No request leaves the machine. Each detector shipped only after
  recall >= 0.85 and near-miss false positives <= 0.10 on its dev half and on a sealed held-out half
  (`plugins/litcodex/components/lit-loop/test/fixtures/suggest-eval`).

### Changed

- The Start Work `Stop` hook now runs on the re-entry turn-end too (`stop_hook_active`), which Codex 0.172 honours, so
  a row ticked during a continuation can close the run right there.
- The Start Work `UserPromptSubmit` and `Stop` hooks now have a 60 s timeout (was 5 s) to fit the Done-when check and
  replays. Codex asks once more to trust these two hooks after the update.
- The park notice is on by default: each parked call shows the user one `LIT parked (tier …)` line. It approves nothing.
- No LitCodex message suggests `lit cancel` any more; it stays the user's own word.

## [1.0.52] - 2026-11-26

### Added

- `litcodex install --agent` prints an install guide for coding agents: the preview, the questions to ask, the install and
  update lines, the check, the rounded ends and what only the user can do. The README prompts carry the same steps,
  `--help` names it, and an install without a person at the terminal points at it.
- `litcodex install --round` adds the icon font for round pill ends (Symbols Nerd Font Mono, one pinned archive) to your
  own font folder when no icon font is here. It never overwrites a file or follows a link, a failure never stops the
  install, and uninstall removes it while it is unchanged.
- `litcodex install --glyphs auto|round|square` saves how pills end for `litcodex hud`, `litcodex run`, the install cards
  and the sunset footer, which no environment variable reaches. The coloured chat card is round where `round` is saved.
  `LITCODEX_HUD_GLYPHS` also takes these words.
- Install, update and doctor end with one `ROUND_ENDS:` line: what holds here and the one thing that changes it.
- `litcodex install --sunset-footer` turns the sunset footer on without a question.

### Changed

- A finished install tells you to restart Codex and to approve the LitCodex hooks, also without a terminal, and `--json`
  gains `nextSteps` and `roundEnds`.

### Fixed

- The LIT chat card fits a phone's pane: the banner's label has its own row under the mark, the sun's line is 32 columns,
  and the checklist, the workflow path, the goal question and the sunset hint stay within 44. A longer path goes on to a
  second row, notes past 72 columns break between words, and a stage's pill at the end of a row keeps its end.
  Hooks cannot measure the window, so these rows used to run on and break.
- White terminals get words they can be read in. `litcodex hud` asks the terminal for its background and `litcodex run`
  reads the answer Codex asked for; on a light one both draw plain lines with words in the window's own ink. The chat card
  has saved choices, since a hook cannot see the window: `litcodex screen-status light` or `dark`, and `256` or
  `truecolor`, both named by `litcodex sunset status`. Windows Terminal counts as truecolor for `hud` and `run`. The dark
  look is the same as before.
- A state looks the same everywhere: the LIT pill is amber while it is your turn and green once the work is done, in the
  footer, the chat card, `litcodex hud` and `litcodex run`. An open goal question of this session counts as your turn.
- The card at the end of a turn leaves out the path and the checklist when the last card showed the same ones, and names
  the next task once. While a side run or research has the turn, the paused plan's checklist stays out. A skill's stage
  is the same word on the path and on the paused row: `litgoal` is at work, `lit-crucible` at plan.
- The footer's pill keeps square ends on terminals whose TERM names no colours to fill it.
- Where the footer cannot measure the window, its path starts at the stage at work, so the cut falls on later stages.
- Titles are cut between whole characters. A title whose cut fell inside an emoji made Codex refuse the hook's answer, and
  the turn lost its LIT card and instructions.
- The review lanes on the card carry the names of the lanes that are stored.
- Decomposed Korean, flags and skin tones take the cells a terminal gives them, so the sun and the card's edges stay in
  their columns, and a card row clears what an earlier one left in it.
- Where the footer cannot measure the window, a long Korean folder name is cut at the edge and the sun stays whole.
- `litcodex hud` brings its top lines back after a window was made low, and a window lower than its lines keeps the first
  ones in place. The words on a paused or blocked stage can be read, the tree of lanes ends in its last branch with the
  number left out, the age stays beside long folder and branch names, a branch may have any name git allows, and a long
  tool name is cut so that its clock and the next task stay. Under 40 columns the hint says what to type in one line.
- `litcodex run` says which LIT record it cannot read, as `litcodex hud` does.
- A path in words ticks the last stage of finished work and leaves out a stage that was skipped.
- The footer's path starts at the stage at work where the whole path is too wide. Before LIT runs, the branch, the context
  and the thread's id are there as in Codex itself; where the window cannot be measured they stand on the second line. A
  long tool name is cut and its clock stays whole, a one-line footer keeps the context while a tool runs, and a first item
  that is too long is cut to half the line.

## [1.0.51] - 2026-11-25

### Fixed

- The sunset footer keeps its sun in a narrow window when Codex runs through its shared background server, for example on
  a phone over SSH. That server has no terminal to measure, so the footer drew 76 columns and the sun was cut off; the
  sun now comes first and the words follow it.

## [1.0.50] - 2026-11-25

### Added

- `litcodex sunset on` puts the live LIT sunset in the footer of plain `codex`: the LIT skill, the workflow map and your
  own status line items beside the sun, moving about once a second while Codex works. It needs Codex 0.172 or later,
  where the footer is an experimental feature, and it is off until you choose it. The installer asks once, and one line
  under a LIT activation mentions it once. `litcodex sunset off` and uninstall put `config.toml` back.

## [1.0.49] - 2026-11-25

### Added

- `litcodex run` draws the framed sunset card of `litcodex hud` under Codex on a dark truecolor terminal of at least 60
  columns and 24 rows: seven rows, nine from 34 terminal rows on, moving only while LIT works. Elsewhere it keeps four
  rows.
- With `litcodex screen-status on`, the LIT card in the terminal `codex` has a sunset pill, a pill around the current
  stage and a horizon with a low sun, and turns amber when the turn waits on you.

### Changed

- The LIT text in the chat says things in words: `✓ plan ── ● work 3/7 ── ○ review ── ○ done` for the map,
  `turn done · 2 tasks done · next: …` at the end of a turn, `Now: … · paused: …` for paused work, and
  `Also open in this project: …` for other sessions. The `┃` bars, stage emoji and bar gauges are gone from it.
- `litcodex run` without truecolor is plain text.

### Fixed

- A turn that ended with a question no longer shows `DONE ✓`: every card says it is your turn, and the Stop hook says
  `your turn · answer the question above`.
- Sessions are no longer named after a herdr pane. Hooks can run under a Codex process shared by every session, and the
  pane read there was another session's.
- A Codex home whose `litcodex` folder is a symlink to a folder of the same user works; it used to end in
  `cannot read session pointer`.
- A monthly limit is labelled by its own length instead of `1w`.
- A bare greeting such as `hi lit` no longer asks to set a goal.

## [1.0.48] - 2026-11-25

### Added

- The README cover is a new loop: a terminal in the sunset look with the `litcodex hud` card, a pixel LITFAMILY wordmark and a striped half-sunk sun, in place of the seven machine bays. The still for reduced motion is its first frame, and the package copies match.
- The README demo is a new silent loop of one turn with the rounded `litcodex hud` card in its own pane (two lanes, the
  completion burst, the sunset), with a Korean copy for the Korean page; the Codex chat around the card is redrawn.
- `litcodex hud` is now one framed card on dark truecolor terminals at least 40 columns wide: the running skill and a
  state word in the title, the stage map in words with the live lanes, the task gauge, next task and running tool,
  thread rows in aligned columns, the LIT skill in use, and context, limits, branch and folder on the bottom edge. A
  sun, stars and a sea take empty cells from 60 columns on. The card moves about ten times a second while LIT works and
  for two seconds after a recorded completion, without reading any record for it, and stands still otherwise. The
  frame turns amber on your turn, green on completion and red beside an unreadable record. Pill and gauge
  ends are round in terminals that draw them and wherever a Nerd Font is installed; `LITCODEX_HUD_GLYPHS`
  (`auto`, `nerd`, `basic`) overrides that. The truecolor lines under 40 columns follow the same answer, so round and
  square ends never mix. The context and limit figures come from the end of that session's
  Codex log, read at most once in five seconds and only after it changed; the HUD still writes nothing. 256-colour,
  plain, `NO_COLOR`, `--once` and light-background (`COLORFGBG`) frames are unchanged.

### Changed

- `litcodex install` now asks its questions as cards when it runs in a terminal. Each card says what the choice does,
  shows the default, and takes the arrow keys, a row number, `y` or `n`, and Enter; long model lists scroll. Answered
  cards fold to one line. One card names every check and step, marks them as they run and folds when all passed; Codex's
  routine messages are left out and anything else it says stays on screen. The receipt is a card grouped into what was
  installed, the settings and what to do next. A failed install ends with a red card. `litcodex uninstall` and its
  dry run draw cards too, and a failed uninstall prints all of Codex's own output above the red card. The mark is
  centred over the cards, and their pills, highlighted row and buttons end round by the HUD's rule. `NO_COLOR` keeps the cards without
  color, a locale without UTF-8 draws them in ASCII, and 256- and 16-color terminals get matching colors. The
  questions, their order, the defaults and what gets stored are unchanged. Pipes, CI, `--yes`, `--json`, `--no-tui`,
  `TERM=dumb` and windows smaller than 40 by 12 print exactly what they printed before.

### Fixed

- Ctrl+C at the AGENTS.md questions after an interactive install now stops with the usual message instead of a stack
  trace. The exit code is still 1.

## [1.0.47] - 2026-11-24

### Changed

- The READMEs, English and Korean, and the npm README now explain what 1.0.46 changed. Putting `lit` at the end of a
  request asks the same goal question as putting it at the start, and so does a trailing `lit-loop` or `litwork`.
  The install section describes the synthwave mark on install, `doctor` and `--help`, with its plain one-line
  fallback, and the HUD section describes the truecolor pill. Troubleshooting has a new entry for a busy state lock:
  which locks clear on their own, what the error names, and how to clear one by hand.

## [1.0.46] - 2026-11-24

### Changed

- `litcodex install`, `doctor`, `help`, `uninstall` and the postinstall notice now draw the synthwave LIT mark on a
  terminal. Its size follows the terminal width. `NO_COLOR`, `CI` and `--dry-run` print the mono version, and a pipe,
  an agent's tool call or a CI log gets only the plain `LIT · codex cli` line. `--json` and `--no-tui` print no
  banner. `litcodex hud` puts a gradient ` 🔥 LIT ` pill at the start of its first line on truecolor terminals. The
  mark never enters hook output or model-visible text.

### Fixed

- A request that ends with the activation word (`fix the login button lit`, `로그인 버튼 고쳐줘. 부탁해 lit`) now gets
  the lit-loop goal question, using the words before `lit` as the objective. A trailing `lit-loop` or `litwork`
  behaves like a leading one. `lit continue`, `lit resume`, `lit 계속`, `lit 이어서` and a question about the word
  (`what does lit-loop do?`) no longer ask a goal question.
- A state lock left behind by a crashed process no longer blocks for good. The plan run's state lock, which
  `lit cancel` takes, is reclaimed after 10 minutes even when its process id now belongs to another live process, and
  a lock with no owner record is judged by its file age. Its busy error names the lock path and its holder. The
  update-check lock gets the same 10-minute ceiling. The rules session lock and the knowledge lock, which had no
  recovery at all, are reclaimed after 30 seconds.

## [1.0.45] - 2026-11-22

### Added

- Each goal question now comes with a short answer guide under it, so a first-time user knows what to type. After
  `Approve plan, start work and set goal: /goal <cond>? (yes / edit / no)`, `Approve plan and start work? (yes / no)`
  or `Set goal for this lit-loop: /goal <cond>? (yes / no)`, one line per answer says what it does (`yes` starts the
  work and sets the goal, `edit` changes the goal's check first, `no` starts nothing) and reminds you to type the
  word alone. The lit-loop prompt hook prints it as plain terminal lines; in a model-written reply it is a small
  quoted table whose explanations follow the user's language, while the question line and the answer words stay
  exactly as printed. The accepted answers are unchanged.

### Changed

- The READMEs, English and Korean, and the npm README now open with a plain one-line pitch and a short story of what
  changes when you add `lit` to a request, followed by two ways to use it: the easy way (put `lit` at the start or
  end of a request) and the full workflow (explore, clarify, plan, build, review, hand off).

## [1.0.44] - 2026-11-21

### Added

- A `lit-loop` or `litwork` run with no plan can now get a native `/goal` too. At the run's first activation, when the
  prompt names an objective and the project has a test command (`npm test`, `pytest`, `cargo test`, `go test ./...`),
  the prompt hook shows the user `Set goal for this lit-loop: /goal <cond>? (yes / no)` itself, where the condition is
  that check exiting 0 with the objective done, so it never depends on the model asking. An exact `yes` arms the goal
  the way a plan's goal is armed (the hook tells the model to call `get_goal` and `create_goal`) and starts no
  plan run; `no` or any other prompt drops the question. Without a detected test command, the run may call
  `cli.js goal propose --loop --check "<check>" <objective>` after a failing check, which prints `No goal set:
  <reason>` and records nothing when the check already passes, cannot run or is not an allowlisted test command.
  The question is not asked on a repeated prompt, a bare `lit`, litgoal, or while LitCodex owns an unfinished goal or a
  plan question is open. A goal the model marked complete with `update_goal` (seen by the PostToolUse hook) counts as
  finished: it no longer blocks the next question and no longer earns a `/goal clear` line on `lit cancel`. A goal
  the user clears by hand is not seen and stays owned until `lit cancel`.

## [1.0.43] - 2026-11-20

### Fixed

- The isolated test runner starts package bins such as `vitest` through `cmd.exe` on Windows, where they
  are `.cmd` shims, so the Windows CI job runs its tests again instead of stopping at `spawnSync vitest ENOENT`.

## [1.0.42] - 2026-11-18

### Added

- A bare `lit` request now gets a skill plan. The hook collects every skill the request needs, at most three with
  the primary first, and opens the context with one `Skill plan: 1 lit-loop (primary) → 2 …` line plus a catalog
  of the installed skills only. An extension that is not installed is named once with its install line, lit-crucible
  joins large or risky design asks, a read-only route never gains a companion that writes, and quoted or fenced text
  routes nothing. `lit +viz +diagram <request>` forces the plan.
- `ultra-brainstorm`: `lit ultra-brainstorm <topic>`, `ultra-brainstorm <topic>` and `$litcodex:ultra-brainstorm`
  ask one question (how many idea agents: 100 suggested, 300, or a number) with a cost line, then fan out cheap
  low-effort Codex agents with one of 32 lenses and a seed each, reduce once per 30 ideators, judge with a
  sensitivity check, and save the top ten under `.litcodex/brainstorm/<slug>/`. The cost line is a range
  (`≈ 4.0M–9.3M tokens` for 100 agents) because every spawned agent first pays Codex's ~31k-token first-turn
  prompt. The user's answer goes to a bundled reader on stdin through a quoted heredoc and is never evaluated; it
  reads a count from a typed number or a picked option's full label, asks again on two numbers, and a plain `no`
  ends the run at once.
- lit-plan writes a `## Done when` block, and `cli.js goal propose <plan>` compiles it into one bounded Codex goal
  condition (``Every row in <plan> is ticked and `<cmd>` exits 0 [lit:<id>]``, 500 characters at most). The
  condition is linted for judgment words, push- or publish-only checks and unlisted commands, its check must fail
  today, and the question is `Approve plan, start work and set goal: /goal <condition>? (yes / edit / no)`. An
  exact `yes` bound to that consent's hash starts the plan's Start Work run through the same route as typing the
  Start Work command for that plan, and arms the native `create_goal`; when the run cannot start, no goal is armed and one line
  says why. Without a usable goal the question is `Approve plan and start work? (yes / no)` under its one reason
  line. `lit cancel` gives the clear line only for a goal LitCodex set. Read-only skills carry `goal: never`.

### Changed

- `lit adhd` now answers with a six-line verdict card: what changed since your last look (from a durable cursor,
  proven finishes only), one action with a fingerprint and its exact input, why and what happens if not, at most
  two waiting items, and a coverage line. A versioned rule table (`adhd-verdict.v1`) picks the action, a push or
  publish appears only as `네 확인 필요:`, and `지금 할 일 없음` needs full coverage. `lit adhd detail` keeps the KPI
  board. The card answers in Korean unless you ask for English (`--en`, "in English" or 영어로); the hook picks
  the language and hands the collector the exact flag.
- Other lanes on the lit-adhd card count only sessions and herdr agents whose folder is inside this repo. A herdr
  agent that merely shares the workspace is no longer counted.
- A Start Work run whose own plan has every row ticked reads as finished, even when another plan in the folder is
  still open.
- lit-team is redesigned so this session orchestrates. `lit team <goal>` picks sub-agents, a fan-out, herdr panes
  (only inside herdr) or worktrees, writes the packet, launches, watches and wakes stalled members, merges,
  re-verifies and sends one report. No member commits, and every member has its own scratch folder.
- The goal tools are always present in current Codex, so every "continue without the goal tools" sentence is gone.

### Removed

- The lit-recap skill and route. `lit adhd recap [session]` is the recap view now, and `lit recap`, `litrecap`,
  `리캡` and `lit-recap` open it with a one-line moved note, which the collector prints as the first line.

## [1.0.41] - 2026-11-16

### Changed

- Automatic handoff is now on by default, at 80% of the context window, so a long conversation saves its handoff
  before it is compacted without any setup. `lit-handoff auto off` (or `LITCODEX_AUTO_HANDOFF=0`) is the one switch
  that turns it off, `lit-handoff auto on <percent>` still picks another percent, and `lit-handoff auto on` with no
  number takes the stored percent or 80. A settings file that cannot be read still keeps it off. On the default alone
  nothing is written into a project below the percent, `litcodex doctor` shows `on at 80% (default; ...)`, and the
  project `.codex/config.toml` is left as it is until you run `lit-handoff auto on`.

### Added

- LitCodex now remembers which notices it has already shown. The extensions notice, which every install writes again
  with the same text, is shown once per distinct text: its hash and the time go into
  `<LITCODEX_DATA_ROOT or ~/.litcodex>/shown-notices.jsonl`, never the text. A missing, corrupt, oversized or
  unwritable record changes nothing; the notice then appears as before.
- The Stop hook of a LIT turn records how the run ended in `.litcodex/run-end/outcomes.jsonl`: `sent` (the turn closed
  with its summary card), `waiting` (the last message asks you something or reports BLOCKED) or `nothing`. A run that
  the continuation hook keeps going is not an end, and a session that never ignited LIT writes nothing.

## [1.0.40] - 2026-11-14

### Added

- `litcodex extensions`, so LitCodex installs and looks after the nine LitFamily extensions itself. It does in code
  what the four stub lines do, and each write only prints its plan until you add `--yes`.
  - `list` shows each extension as not installed, installed (with the receipt's variant, time and source), yours
    (a folder with no receipt), or competing with a same-name skill in another folder Codex reads. `--json` too.
  - `check` changes nothing. It names competing and duplicate copies, a copy nested inside another, folders without
    a receipt, receipts whose source is gone, an unshown old notice and the runtimes 1.0.38 left behind, with a fix
    line for each, and the size of the backups. It exits 1 when something needs action.
  - `install <id...>`, `--family <name>` or `--all` stops when a same-name skill sits in `~/.agents/skills` or the
    project's `.agents/skills` or `.codex/skills`, or under another folder name in `~/.codex/skills`; a folder counts
    when its name or its SKILL.md `name:` matches (`--allow-shadow` installs anyway and warns). It moves an old copy
    whole to `~/.codex/extension-backups/<date-time>/<id>`, copies a fresh one and writes a receipt with the
    source's sha256. A symbolic link or file in the way, or as the source folder, stops it, and every id is checked
    before anything is written.
  - `update` fetches the source and reinstalls only the extensions whose source changed; the rest are "current".
    When only the source path moved, it rewrites the receipt's source and copies nothing. Its dry run fetches
    nothing: it says it compared with the cached copy, or that the comparison waits for the first fetch.
  - `remove <id...>` moves an installed copy to the backups and refuses a folder without a LitCodex receipt.
  - `prune-backups [--older-than <days>]` lists backups with sizes and deletes them only with `--yes`, only inside
    `extension-backups`.

  Without `--from <clone>`, LitCodex keeps a shallow, sparse clone of only `variants/litcodex/` in
  `~/.cache/litcodex/extensions-src`; with no git or no network it stops with the `--from` hint and installs nothing.
  `litcodex doctor` prints a one-line summary of `check`, the help lists the verbs, the stubs and READMEs name them
  beside the manual lines, and the install notice now shows the verbs. When `check` finds something on an install
  or upgrade, the notice adds one line pointing at `litcodex extensions check`; nothing changes on its own.

### Changed

- The READMEs, English and Korean, are shorter and easier to scan. The landing page keeps the pitch, the install
  and the first run; reference detail moved into collapsed blocks or the docs pages.

### Fixed

- The extension install lines no longer nest a copy inside an existing folder. Before, `cp -R` onto an
  `~/.codex/skills/<id>` that already existed put the new copy inside the old one, and Codex then listed the skill
  twice. The nine stubs, the schematic and scientific-visualization `lit` routes, the READMEs and the extensions
  notice now give four lines, one per step, that work in bash and zsh:
  1. a check that names any `<id>` folder in the places Codex reads skills from: `~/.codex/skills`,
     `~/.agents/skills`, and the project's `.agents/skills` and `.codex/skills`;
  2. a move-aside that moves an existing copy whole, with any files you added, to
     `~/.codex/extension-backups/<date-time>/<id>`, which Codex does not read;
  3. the copy, which stops if the folder is still there;
  4. a receipt, `.litfamily-extension.json`, inside the installed folder.

  Running the four lines again updates an extension. Running only the move-aside line removes one. Nothing is
  deleted. The clone path in the lines stays a placeholder.

## [1.0.39] - 2026-11-11

### Added

- The LitFamily extensions notice. When `litcodex install` installs or upgrades the plugin, it says that LitCodex
  carries the LitFamily core, which is complete and works on its own, and that the nine skills that make files are
  now LitFamily extensions, kept in the extension shelf https://github.com/wjgoarxiv/wjgoarxiv-skills, to install
  alongside LitCodex for the full LitFamily experience. It gives the Codex copy lines, and on an upgrade it names the
  office and film runtime folders an earlier version left in `~/.cache/litcodex/`, which can be deleted if you do not
  install the extensions. The first Codex session after that shows the same notice once, through the auto-update
  SessionStart hook (the hook list itself is unchanged). `--json` output never carries it. The READMEs gained an
  "Extensions" section in the same framing.

### Fixed

- An upgrade or same-version repair no longer deletes files you added or changed inside LitCodex skill folders.
  Before the managed marketplace is replaced, each such file is copied to
  `~/.codex/litcodex-backups/<date>/marketplace/<skill>/...`, and each one in the Codex plugin cache to
  `.../plugin-cache-<version>/<skill>/...`; a warning in the install output names the folder. The plugin cache is
  only read: Codex itself replaces it during `codex plugin add`. `litcodex install --force` rebuilds that cache even
  when the payload is already current, so it saves the cache files the same way first. LitCodex tells its own files apart through a record
  each install now writes (`~/.codex/litcodex/installed-skill-digests.json`) and, for installs from 1.0.38 and
  earlier, a frozen list of the skill files those releases shipped. Edits outside the skill folders are still
  replaced without a copy.

### Changed

- The nine stubs, and the `lit` routes that speak for them, now call each moved skill a LitFamily extension kept in
  wjgoarxiv-skills.

- Nine content skills moved to wjgoarxiv-skills (https://github.com/wjgoarxiv/wjgoarxiv-skills), a separate
  public collection: `lit-pptx` (decks), `lit-docx`
  (documents), `lit-diagram-drawer`, `lit-schematic` and `lit-scientific-visualization` (figures), `frontend-ui-ux`
  and `visual-qa` (design), and `lit-typographic-motion` and `readme-studio` (video and covers). Each keeps its
  name here as a short stub that says where the skill went and gives the Codex copy command. The `lit` routes,
  the hook routes and doctor still reach the stubs.
- Each stub's copy command now installs the skill's Codex edition, `variants/litcodex/<id>` in wjgoarxiv-skills: one
  self-contained folder written for Codex that needs no LitCodex. The scientific-visualization stub no longer asks for a
  second vendor copy, because its authored source ships inside that folder. The copy lives in `~/.codex/skills/`,
  which `litcodex install` and upgrades never write, so it survives the next upgrade.
- The stubs and the schematic and scientific-visualization `lit` routes no longer say wjgoarxiv-skills is unpublished:
  they give its public address, https://github.com/wjgoarxiv/wjgoarxiv-skills, as the clone to copy from.

### Removed

- `litcodex office-runtime` and `litcodex motion-runtime`, the film pre-warm after a global install and
  `litcodex install`, and the film completion check that held the turn. They served only the moved skills.
- The vendored scientific-visualization snapshot; it moved with its skill.

### Note

- To keep using a moved skill, clone the collection once and copy its Codex edition, for example `lit-docx`:

  ```bash
  git clone https://github.com/wjgoarxiv/wjgoarxiv-skills
  mkdir -p "${CODEX_HOME:-$HOME/.codex}/skills"
  cp -R wjgoarxiv-skills/variants/litcodex/lit-docx "${CODEX_HOME:-$HOME/.codex}/skills/lit-docx"
  ```

  Then start a new Codex session. Each stub prints the same lines for its own skill.
- The plugin's hook list is unchanged by this release. If you no longer use the moved skills, you can delete the
  engines the removed commands installed, `${XDG_CACHE_HOME:-~/.cache}/litcodex/office` and
  `${XDG_CACHE_HOME:-~/.cache}/litcodex/motion-runtime`; nothing in LitCodex reads them any more.

## [1.0.38] - 2026-11-11

### Added

- `lit cancel` (or `lit 취소`), typed as the whole prompt, ends the project's Start Work run from any Codex
  session in the project, including subfolders and linked worktrees. The session that owned the run is told
  on its next prompt.

### Changed

- A step outside the plan's grants is parked instead of pausing the run. The run keeps going, up to 16 parked
  steps, and `lit approve` / `lit deny` (both optional) settle all of them at once. Reads of the session's own
  Codex records, `AGENTS.md` and skills no longer need a boundary.
- A step whose action is commit, push, publish, tag, release, version bump, destructive git or a host-config
  write is never parked or granted by `lit approve`; the run leaves that task for you.
- The lit-adhd board counts parked steps on the running work's line instead of showing an approval to answer.

### Security

- Secrets (`.env*` except examples, SSH keys, `*.pem`, `~/.ssh`, `~/.aws`, `~/.gnupg`) and Codex settings and
  credentials are refused outright during a run, by the lifecycle store and by a new PreToolUse hook that
  Codex asks you to approve once. Only literal paths are checked; a script or a folder-wide search can still
  reach such a file.

### Note

- A run paused by an older version becomes active with that step parked. Once a project has recorded a parked
  or denied step, an older LitCodex reports that project's Start Work state as invalid (its last 64 lifecycle
  events are kept), so end runs with `lit cancel` before going back, and expect to move the state file aside
  yourself after a downgrade.

## [1.0.37] - 2026-11-10

### Changed

- The tested and locked Codex host moves from 0.144.0 to `@openai/codex` 0.163.0. The installer still treats
  0.144.0 and 0.144.1 as tested hosts and now counts 0.163.0 as one too; other stable hosts from 0.144.0 on keep
  the probe-gated advisory path.
- Development toolchain: TypeScript 7.0.2, Vitest 5.0.5, `@types/node` 26.6.5 and Biome 2.6.2; CI uses
  `actions/checkout` 7.0.1 and `actions/setup-node` 7.1.0.

## [1.0.36] - 2026-11-09

### Fixed

- TypeScript language-server install hints pin `typescript@6`. TypeScript 7 ships no `lib/tsserver.js`, which typescript-language-server loads.

## [1.0.35] - 2026-11-01

### Added

- `lit-typographic-motion` stage films can carry keyed overlay clips: frames cut out of green-screen footage
  (8-bit RGBA PNG with real transparency) go in `stage/clips/<dir>/`, a `stage/clips/clips.json` names each clip
  (`id`, `dir`, `count`, `fps`), and the page shows one with `LitStage.keyedClip({ parent, id, box })` and
  `show(t, { start, from, to, loop, hold })`, the frame being a function of film time alone. Declared frames are
  checked against their own caps (12 clips, 360 frames a clip and 1500 in all, 40 MB a clip and 128 MB in all,
  720 px on the long side, up to 30 fps) and are not counted as a flipbook; a frame folder that is not declared is
  still refused with exit 17, a README cover takes no clips, and the flash audit and the determinism replay run on
  the final pixels as before. `manifest.json` and the gate report list each clip.

## [1.0.34] - 2026-10-31

### Added

- The installer can keep a short LitFamily block in your global `~/.codex/AGENTS.md`, the file Codex
  reads at the start of every session. An interactive install asks once and writes it on a yes;
  `install --yes` writes it without asking, a quiet install without `--yes` only tells you how to add
  it later, and `--no-agent-file` skips it for that run. `litcodex config agentFile on|off` writes or
  removes it afterwards, `litcodex doctor` reports it as its `agent file:` row, and
  `litcodex agent-file project --dir <path>` adds the matching project block to a repo's `AGENTS.md`.
- Codex adds its own `Co-authored-by` trailer and pull request line from an account setting in your
  ChatGPT settings, not from `config.toml`, so LitCodex cannot turn it off. What it can do is ask the model:
  `litcodex config attribution off` adds one line to the LitFamily block in your global `AGENTS.md` asking not to
  add AI attribution to commits or pull requests, and `litcodex config attribution keep` takes it out. The line is a
  request, not a guarantee, and `config.toml` is never written. The default is `keep`; an interactive install asks
  once (default no), `install --yes` changes nothing, `litcodex doctor` shows `attribution: keep|off`, and
  `uninstall` returns it to `keep`.

### Changed

- Releases are faster: the publish workflow no longer repeats the test suite and the QA lanes. Inside it,
  `release:check` replaces its test-suite step with a `ci-run` step that asks GitHub whether CI already passed on
  the exact commit being released, and stops the release if it did not. A local `release:check` still runs the full
  suite.

### Fixed

- `lit adhd` no longer tells you to type `go` while other lanes of the repository are still at work (another
  session running or waiting on you, or, inside a terminal multiplexer, another agent of the workspace): the box
  says to wait for them, or to answer the one that waits, and `go` typed anyway starts nothing. A plan run that
  belongs to another session is shown, never offered for `go`, and `go` continues only the run the brief named while
  this session still owns it. The handoff step now comes from the newest HANDOFF note and skips items already marked done.
- The plan-run state lock, once older than 30 seconds, is taken over only when the process that holds it has exited; a
  live holder keeps it busy.
- `lit adhd` no longer offers this session's own paused workflow (`lit continue`) or its own run (`go`) while
  other lanes of the repository are still at work; the brief says to wait for them instead. A pending boundary
  approval is still offered, and the session cards never named a resume command, so they are unchanged.
- Dependency alerts cleared: the audio runtime pins msgpack 1.2.3 (was 1.2.2), the Remotion cover template pins zod 4.6.6 (was 4.5.4) and the HyperFrames cover template locks @hono/node-server 2.1.5 (was 2.1.1).

## [1.0.33] - 2026-10-29

### Added

- Releases are now built and published from GitHub Actions with npm provenance. The npm page shows a green check
  that links each version to this repository and the commit it was built from.

### Fixed

- The `qa:codex` browser-drive check expects the route to name the installed `SKILL.md` by path, as routes have
  done since 1.0.26, instead of an inlined skill body.
- The `qa:install-smoke` lit-plan probe repeats `lit plan` in one session and expects the short continue context,
  as the hook has sent since 1.0.29, instead of silence after a transcript that already holds the directive.
- Three slow tests (the 2–3 MiB motion cover, motion runtime status on an empty cache, and the readme-studio catalog
  closure) carry their own timeouts, so a slower CI runner no longer fails them at Vitest's 5 s default.
- `qa:uiux-installed:doctor` fills in the installed `frontend-ui-ux` SKILL.md path that the skill's documented
  validator command asks for. It had run the placeholder as written and failed on every CI run since 2026-09-30.

## [1.0.32] - 2026-10-28

### Added

- After `lit-plan` saves a plan, type `go` within 30 minutes in the same session to start it. No need to copy the
  plan name into `lit start work`.
- A plan can name folders outside the project on `Scope roots: <path> (<actions>)` lines. Start Work allows them
  from the start instead of stopping at the first touch, and the Stop hook points out a missing line once, with the
  exact line to paste.
- When a newer LitCodex has been installed than the one the session loaded, the card and the HUD end their title
  line with `↻ restart to <version>`.
- `TRADEMARK.md` explains how the LitCodex and LitFamily names and art may be used. The code stays MIT.

### Changed

- The card and the HUD say what other sessions of the project are doing: running, idle, done or waiting on you,
  running ones first. A session in a herdr pane shows the pane name.
- `lit adhd` opens with three lines (done so far, doing now, next). A finished session is offered for review, and
  when nothing else waits, the next step comes from the `## Next` list of this worktree's HANDOFF note.

## [1.0.31] - 2026-10-27

### Added

- `lit adhd` (or `lit rewind`) tells you where you left off: what each recent session was asked, what it did, what
  waits on you, and one next step that `go` runs. Session records are read only, and secrets and the home path are
  masked.
- Start a side discipline in the middle of a loop and the loop pauses; `lit continue` picks it up again at the same
  step. Start Work also takes `lit approve` and `lit deny` at a waiting boundary.
- The LIT card and the text HUD list child agents and other live sessions of the project, with a real `k/n` count
  when one is known and plain words when it is not.
- `lit-hijack` ports a technique someone else published into a skill you own. Every source is captured with its
  author, date and licence, the spec holds no copied wording, and the build runs in a separate child agent.
- `lit-schematic` draws real equipment: P&IDs, PFDs, equipment layouts, apparatus figures and isometric cutaways, as
  SVG, PDF and 600 dpi PNG, with a cutaway also available as a page or a looping film.
- `lit-pptx` has five new tonalities (Computational Brutalism, Neo-Brutalism, Bauhaus, Riso and Newsroom), thirteen in
  all, and previews a deck with its embedded fonts.
- `frontend-ui-ux` builds a new page from a design lock with five house styles, a token sheet and a starter page, and
  checks the result against the lock.
- The motion skill now works like a small studio: four house styles, a storyboard round before the film, a layered
  score, 3D films and covers, and more checks on overlapping or empty frames.
- The README shows what you can make: a brief, a deck, a page and a P&ID.

### Changed

- Design skills (`lit-pptx`, `lit-docx`, `frontend-ui-ux`, `lit-schematic`, `lit-diagram-drawer`, `readme-studio`
  and the motion skill) ask you to pick the theme first. Naming a look, or saying "you choose" or "알아서", skips the
  question.
- Diagrams, schematics, decks and figures are rich and layered by default. Ask for minimal and you still get minimal.
- The LIT card takes a look per skill and state. `lit adhd` turns it rainbow on every route that runs the brief,
  `review-work` colours one border segment per review lane, YOUR TURN lights only when a reply asks you something or
  reports a block, and the done burst plays once.

### Security

- Fixes from an independent review. Captures and film asset downloads connect only to the address they just checked,
  refuse redirects onto private or metadata addresses, and stop reading at their size limit. Hook checks read only
  bounded regular files, and the `lit adhd` brief masks JSON-style secrets and strips terminal control characters.

## [1.0.30] - 2026-10-26

### Added

- The plugin folder now carries its own license, security policy, README and `.codexignore`, and the plugin
  manifest names the author, project links and a screenshot, so Codex can show a complete listing.

### Changed

- The marketplace names the plugin with an object-form local source (`{"source": "local", "path": …}`), which
  Codex CLI 0.144.0 through 0.164.0 install. Upgrading over 1.0.29 or earlier keeps working: the installer still
  recognises a marketplace written with the old string form.
- The `lsp-setup` skill links Bun's installation page instead of a pipe-to-shell command, and notes that its
  scripts also run with `node --experimental-strip-types`.

### Fixed

- The rules component ships picomatch 4.0.7, the same version the package lock resolves, so a fresh build no
  longer leaves the checkout modified.
- Update the motion audio `certifi` pin and the `hono` and `fast-uri` versions in the README cover template locks.

## [1.0.29] - 2026-10-22

### Added

- `lit-brainstorm` helps turn an open request into varied options and a shortlist before planning or implementation.
- Make seamless README and banner loops with the motion skill's new `cover` mode. Choose any machine as the hero; checks cover the decoded animation's loop, readability, size and motion.

### Changed

- `litgoal` explains how goals guide lit-loop and Start Work. `lit review` distinguishes a plan from finished work and accepts an explicit review mode.
- Refresh the README covers for the seven-member family. The motion runtime uses updated pinned fonts; run `litcodex motion-runtime install` if a render reports a stale cache after updating.

### Fixed

- Repeating `lit` continues the active mode with a short reminder. A bare `lit` resumes existing work, an explicit restart starts fresh, and the first activation after compaction sends the full instructions again.
- Fix Windows launches for npm, browser, LSP and Codex helpers, preserve document-command failure codes and find `ffmpeg.exe`. Office and motion audio select a supported Python, and invalid cover contracts stop before starting a browser.
- Expand the prose guard's tested pledge cases and keep the Python test lane on a supported interpreter.

## [1.0.28] - 2026-10-19

### Added

- `litcodex hud` keeps the LIT card live in a second terminal window. It follows the session where LIT was
  most recently active, names its project folder and when LIT last heard from it, and only reads the small records
  the hooks already write. It never opens a Codex rollout and writes no file.
- `litcodex screen-status on|off|status`, off by default, stored under the Codex home and overridden by
  `LITCODEX_SCREEN_STATUS=1|0`, colours the LIT card. Only the terminal `codex` draws it; the desktop app and IDE
  show the codes as raw text.
- `litcodex statusline` prints the LIT status as one line (route, stage map, running tool and its clock) for
  a status line command. It reads an optional Claude-compatible JSON payload on stdin, cuts the line to
  `COLUMNS`, honours `NO_COLOR` and always exits 0.
- `litcodex run [-- <codex args>]` starts Codex in a pseudo-terminal four rows shorter and keeps a live LIT panel
  in the rows below (route and turn clock, stage map, running step, checklist row). Scroll regions stay above the
  panel, and an unfinished escape sequence or UTF-8 character is held for at most 50 ms so the panel never lands
  inside one. `node-pty` 1.1.0 is a new optional dependency; without it, outside a terminal or below 40×12, Codex
  starts as usual after one note. The exit code is Codex's.
  A signal sent to `litcodex run` goes to Codex, and the terminal is restored when Codex exits. Ctrl-Z does not
  suspend Codex inside `litcodex run`; quit with Ctrl-C, or run plain `codex` when you need job control.
- The write guard refuses a paragraph, list or table column that stacks definitional negations: two Korean ones,
  or three in any language. Reworded forms such as `~로 읽을 수 없음`, `~와는 다르다` and `~로 읽으면 안 된다`
  count too, and exactly two English or mixed ones only warn. The refusal says to state what the thing is
  first and add a needed caveat once. Code, inline code, quotes, short table cells and internal records are exempt.

### Changed

- The activation map line and the Stop line became one LIT card: a route row (`🔥 LIT · <mode>` and a
  short note), the stage map with a ✓ on finished stages, and up to three rows of the plan or
  goals around the open one. Text taken from saved records is stripped of control characters and every row
  is cut to a fixed width. Every stage word is written in capitals on the card, the run panel and the status line,
  and a subagent's Stop prints no card and no longer ends the parent's turn.
- The write guard judges an edit against the whole file after the edit, so code fences and the blank lines
  between paragraphs are kept. It checks only files inside the session's project (the git work tree above the
  folder Codex reports, or that folder outside git), including a deliverable above a subfolder after a `cd`;
  host files under the Codex home, temp notes and other outside files are skipped.
- The prose detector names the last line of a finding that spans several lines, so a repeat is judged by
  where it starts and ends.

## [1.0.27] - 2026-10-18

### Changed

- The README opens with what putting `lit` in a request does, the install command and a first prompt,
  and says what the demo film shows before it plays: one real turn with a test written first, a failing
  run, the fix and a passing run. It names who LitCodex is for, gives the workflow map its own example
  block, uses plain headings for the feature list and turns troubleshooting into short if-then lines.
  The npm and Korean pages follow, with the same images.

### Removed

- The last notes about the retired skill hint are gone. The privacy page no longer points at its old
  per-session folder, and the screenshot notes no longer describe its doctor row by name. The guard
  test that keeps the hint out has a plainer name and the same checks.

## [1.0.26] - 2026-10-18

### Changed

- Codex cuts the middle out of hook context above about 9.8 KB, and every LIT route sent 11 to
  54 KB, so the model often missed the banner and the route's gates. Each route now sends a short
  head with the banner, the LIT card request, the gates and rules, and names the full route
  directive and installed `SKILL.md` by path. No route is above 5.1 KB.
- Doctor now explains each update receipt with a cause and a remedy, says an update applies from the
  next Codex session, reports when Codex has no approval recorded for the auto-update hook, and
  names a split between the plugin and the `litcodex` command versions.
- The always-on prose rule no longer opens the `lit-humanizer` skill first for reviews, plans, decks
  and handoffs. It applies when reader prose is written and tells the model to pick the task's own
  skill first. The write guard still runs either way.
- New tests cover the write guard, the LIT card, the installer and the update path, and each one
  fails when its guard is broken on purpose.

### Removed

- The opt-in Jev skill hint is gone: the `UserPromptSubmit` hook no longer sends prompts to the
  TypeSafe API, and doctor no longer prints a Jev row. In testing the hint made no measurable
  difference and the model did not follow it. `LITCODEX_JEV`, `LITCODEX_JEV_SHOW`,
  `LITCODEX_JEV_TRACE` and `TYPESAFE_API_KEY` are now ignored and can be deleted from your shell
  setup, and so can any leftover per-project `.litcodex/jev/` folder. LitCodex does not delete that
  folder for you.

### Fixed

- An automatic update at session start no longer deletes the plugin folder the running Codex
  session started from. That session keeps its skills and hooks on the old version, and the hook
  says the update applies from the next session. The next session's check no longer overwrites the
  update receipt, and the receipt records the real finish time.
- The check that runs after an automatic update now skips the Codex host probes, which the update's
  own install had just run. It finishes in under a second instead of 4 to 9 seconds, so a busy
  machine no longer hits its time limit and rolls the update back. A plain `litcodex doctor` is
  unchanged.

## [1.0.25] - 2026-10-16

### Changed

- The pre-write guard now refuses more of the lines that tell a reader what a document is not for,
  such as `This table is not a ranking.` or `이 문서는 제품을 비교하려는 것이 아닙니다.` These
  forms came from real sessions. Bold-label callouts such as `> **주의:** ...` are now read too;
  ordinary quoted text is still skipped. Lines from manuals and lab reports that only look similar
  stay allowed.
- A refused write now names the rule ids and line numbers that blocked it, so the model can fix the
  exact sentence.

## [1.0.24] - 2026-10-15

### Added

- The pre-write guard now refuses negative pledge sentences in a report or deck the model is about
  to write: a line that tells the reader what the document is not for, such as
  `동일 조건의 독립 성능 비교로 쓰지 않음.`, a disclaimer repeated in several places, and the English
  forms of the same line. Three new rules cover them (`ko-negative-pledge`,
  `ko-negative-pledge-repeat`, `en-negative-pledge`), and `ko-status-negation` now matches more
  phrasings. The model gets the refusal and rewrites the line. Legal and financial notices, safety
  warnings, real negative findings and operating rules are left alone.
- In the Codex desktop app, every prompt that starts LIT now opens a fresh LIT card next to the
  newest turn. The earlier cards fold into one quiet line that stops updating.

### Changed

- The `lit-docx` and `lit-pptx` skills now ask for a real limit once, as a fact beside the number it
  affects. Anything about what the document is not for stays in the reply instead of the file.
- The LIT card no longer leaves empty space below it, its header shows the turn clock, and the usage
  bars turn amber and red only when usage is actually high.

## [1.0.23] - 2026-10-14

### Added

- In the Codex desktop app, LitCodex can show a LIT card in the thread. It shows which LIT skill is
  running, the workflow map with the stage it is on, the tool working right now with a clock beside it,
  and, between tools, the last tool that finished. A footer shows context use, the 5-hour and weekly
  limits, the git branch and the project. When the turn ends the map finishes and the card says how long
  the turn took. The ↗ button opens a larger view in the side pane with a timeline and usage bars. The
  card needs the app's MCP Apps feature, which OpenAI still lists as under development; LitCodex never
  turns it on for you. Each thread keeps its own card. In the terminal `codex` the same tool prints the
  map as text.
- The README shows the card in a real Codex app thread.

## [1.0.22] - 2026-10-13

### Changed

- The README demo is a new film of one turn with this release. Its labels now also point at the
  workflow map line under the LIT IGNITED banner, which shows the turn at WORK with review and done
  still ahead, and at the Stop hook's `✨ turn done` line under the summary.
- The install guide's pictures were taken again on Codex CLI 0.162: the installer questions with their
  40-row model lists, the install receipt, the `litcodex doctor` check with its `automatic handoff` row,
  and the activation lines with the workflow map and `✨ turn done`.

### Security

- The development tools now use source-map-js 1.2.2, which fixes a denial of service through crafted
  source-map section offsets. It is only used by the test tooling and is not part of the npm package.

## [1.0.21] - 2026-10-13

### Added

- A LIT activation now shows where you are in the LIT workflow, on one line under the
  `🔥 **LIT IGNITED · <discipline>** 🔥` banner: interview, plan, work with a bar of finished plan tasks,
  review and done, for example `🧭 ✓ › 📝 ✓ › 🔨 WORK ▰▰▰▱▱▱▱ 3/7 › 🔍 · › 🏁 ·`. The map is read from
  what the project has saved, so a stage with nothing behind it is left out instead of guessed. Codex
  prints hook text without colour, so the map uses emoji and block cells.
- `litresearch` has its own short map, decomposition, waves, verification and synthesis. It picks up
  from the research journal still in progress, with the current wave, and otherwise starts at
  decomposition.
- When a LIT turn ends, the Stop hook adds a summary line such as
  `✨ turn done · 2 tasks ✓ · next ▸ Write the docs`. When `lit start work` reaches a checkpoint and the
  plan carries on in the same turn, the line reads `⏳ 3/7 tasks ✓ · continuing ▸ Write the docs` instead.

### Changed

- The next-task title in these lines stops at the first path, code span, variable or flag and ends
  with `…`, instead of dropping words from the middle of the sentence.
- When `litcodex doctor` suggests a built-in status line, it now explains that `task-progress` counts
  the steps of Codex's own plan, while the LIT workflow map shows the stage on activation.

## [1.0.20] - 2026-10-12

### Added

- The Install section in the READMEs has a prompt you can paste into a coding agent so it installs
  LitCodex for you. The agent checks for Node.js and Codex CLI, uses only the official npm package,
  shows you the dry-run plan and waits for your yes, then runs `litcodex doctor`, reports what it found
  and reminds you to restart Codex.

### Changed

- The README demo is a new short film. It opens on a title card and labels each step of one turn: `lit`
  turns LitCodex on, the hook picks lit-loop, Codex reads its lit-code playbook, writes a failing test,
  fixes the code, runs the tests and sums up.
- The automatic handoff page now shows each step in a terminal picture, in English and Korean: turning
  it on, checking it, turning it off, the line you see when the handoff is saved, and the doctor line.
  It also shows the block `lit-handoff auto on` writes to the project's `.codex/config.toml` and covers
  the environment variables.
- The READMEs have a short automatic handoff section with the three key moments in pictures: turning it
  on, checking and turning it off, and the line that asks you to run `/compact`. It links to the full page.
- The lit-pptx runtime now pins sharp 0.35.5, and the readme-studio cover templates use sharp 0.35.5
  and source-map-js 1.2.2.

### Fixed

- The installer's lead and helper menus now list every reasoning effort Codex accepts for each model.
  GPT-5.6 Sol and Terra offered one effort each and GPT-5.6 Luna offered only `max`; now Sol and Terra
  offer `low` through `ultra` and Luna offers `low` through `max`, with the recommended effort still
  first. `--effort` and `--subagent-effort` accept the same values, and a route whose effort the model
  does not support (such as `gpt-5.6-luna` with `ultra`) still fails closed.

## [1.0.19] - 2026-10-11

### Important: one manual update from 1.0.18 or older

The automatic updater in 1.0.18 and earlier versions replaces the global package but cannot install
the new plugin into Codex, so its update to this release rolls back. Run this once by hand:

```sh
npm i -g @litfamily/litcodex@latest && litcodex install
```

From 1.0.19 on, the updater does that step itself.

### Added

- When every check passes and your Codex config has no `[tui]` status line or terminal title,
  `litcodex doctor` suggests a block to paste for the keys that are missing, written in the form your
  config already uses. You can also pick items inside Codex with `/statusline` and `/title`. Doctor
  only reads `config.toml` and never edits it.

### Changed

- The README is shorter for first-time readers. It says what LitCodex does, how to install it and what
  to type first, and the longer material moved into pages under `docs/` (install, skills, automatic
  handoff, skill hint, media) in English and Korean. The GitHub page also shows a short film of a real
  Codex session.

### Fixed

- Automatic update now installs the new plugin into Codex before it runs the new doctor. Before, Codex
  kept the old plugin, the doctor failed and every update rolled back. A failed update restores both
  the package and the plugin, each install step may take up to 60 seconds, and doctor keeps reporting
  the failure until the target version is installed.
- `litcodex --dry-run uninstall` (or `uninstall --dry-run`) now prints the removal plan and changes nothing.
  Before, it ignored the flag and removed the plugin. A dry run of `office-runtime install`,
  `motion-runtime install`, the writing `loop` subcommands and `hook` now also prints its step and applies nothing.
  `uninstall`, `office-runtime install` and `motion-runtime install` now refuse an option they do not document
  (such as `-n`) before doing anything, and `--dry-run=true` and `--dry-run=false` are understood.
- The installer's config migration now ends the top level of `config.toml` at a table header that
  carries a trailing comment, such as `[mcp_servers.x] # server`. Before, `model` and
  `model_reasoning_effort` landed inside that table or replaced a commented profile's own values. An
  array row such as `["b"]` inside a multi-line value is no longer mistaken for a header either.
- The installer no longer refuses a valid `config.toml` whose multi-line array has rows ending in a
  comma, such as `["a"],`. `litcodex uninstall` now removes its agent binding when the next table
  header carries a trailing comment.
- The prose check now applies only to prose files (Markdown, text, reStructuredText, AsciiDoc, HTML,
  TeX), both before a write and when it checks a file a shell command wrote. A YAML `source:` key or
  a `Source:` line in a Python docstring no longer blocks the write.
- The deck check matches uppercase terms such as "RAM" and "FTO" in capitals only, so "my ram stick"
  or "Ram Das" no longer warns.

## [1.0.18] - 2026-10-09

### Fixed

- `litcodex doctor` and the installer now wait up to 30 seconds for the first `codex plugin list`, so a
  slow listing right after an install no longer reports the plugin as missing.
- The deck check now ships its placeholder word list. Before, the list was missing and the check found
  nothing, so a deck still holding text such as "Lorem ipsum" passed. Now it fails.
- The deck check treats a one-word placeholder term ("todo", "tbd", "fixme", "placeholder") as a word.
  A word such as "Mastodon" no longer fails a deck, while "TODO:", "TODOs" and "(TBD)" still do.
- The deck check no longer warns about short uppercase terms found inside longer words, such as the
  "RAM" in "diagram".
- The deck and document looks no longer list settings the engines never applied, and their reference
  pages no longer promise them.

## [1.0.17] - 2026-10-08

### Fixed

- `litcodex doctor` no longer reports the plugin as missing (exit 4) when Codex prints its large remote
  plugin catalog (about 1.1 MB on Codex 0.159); the plugin check now reads the whole list.

## [1.0.16] - 2026-10-08

### Added

- `lit-pptx` now picks one of eight looks for a deck before it builds anything. Ledger suits numbers
  that have to survive questions, Signal a pitch to people who must decide, Atlas photographs and field
  reports, Chalk teaching, Paper a research talk, Gazette a Korean briefing read at a desk, Studio a
  portfolio or a product with a story, and Night a keynote or data review on a projector. The reply
  names the look it chose, why it fits, and two alternatives; you can ask for another one after seeing
  the slides.
- `lit-docx` does the same for documents, with six looks that differ in structure: Report, Brief,
  Manual, Proposal, Memo and Journal. Each one decides what stands on page one, how the summary is set
  and whether sections are numbered. All six print in a restrained style with ink headings, plain
  tables and at most one accent colour, and Korean documents follow Korean conventions for dates,
  captions and units.
- New layout checks read every slide and every page and fail the build until the layout is fixed. They
  catch an empty area beside a full one, a column much shorter than its neighbour, a heading stranded
  at the foot of a column or page, a short list split across pages, and uneven columns on the last
  page. The page checks for documents need LibreOffice; without it, `lit-docx` says they did not run.

### Changed

- Decks and the films from `lit-typographic-motion` now use the official, unmodified Pretendard
  Regular and Bold files, which replace the PretendardGOV files shipped before.

## [1.0.15] - 2026-10-02

### Fixed

- Automatic handoff now also recognises the marker when the label is in bold with the colon after it, in a
  heading, or followed by a short note.

## [1.0.14] - 2026-10-01

### Fixed

- Automatic handoff now finds the handoff it asked for after a compaction even when the model formats the
  marker line, for example as a bullet, in backticks or in bold. A handoff written by another session is
  still ignored.

## [1.0.13] - 2026-09-30

### Changed

- `gpt-6.1-sol` is now the recommended coding-lead alternative in the installer's lead model menu and in
  the usage guide, since OpenAI lists `gpt-6-sol` as the previous generation. `gpt-6-sol` is still a
  selectable model, and an install that already uses it keeps working.

### Fixed

- Automatic handoff now reads the context percent from a transcript that is mostly Korean or other
  multi-byte text. Before, a partial read of the end of the file could be mistaken for the whole file.
- Turning automatic handoff off through `LITCODEX_AUTO_HANDOFF=0` or by deleting the settings file now
  removes the compaction line LitCodex added to the project `.codex/config.toml` at the next hook or
  route run. A key you wrote yourself is never touched, and `litcodex doctor` warns while the line is
  left behind. The handoff settings and project config are no longer written through a symlinked folder.

## [1.0.12] - 2026-09-30

### Added

- Optional automatic handoff, off until you turn it on, at a context percent you choose (LitCodex has
  no built-in number). Send `lit-handoff auto on <percent>` as your whole prompt, or set
  `LITCODEX_AUTO_HANDOFF=1` and `LITCODEX_AUTO_HANDOFF_PERCENT`. When a conversation reaches that share
  of the context window, LitCodex asks the model to save a handoff, once per crossing. Codex then
  compacts after that turn (Codex CLI 0.158 or newer, trusted project), or you get one line asking you
  to run `/compact`. After the compaction the handoff comes back on its own. `litcodex doctor` shows
  the state.

### Changed

- The README no longer shows the A/B comparison, on the GitHub pages or the npm page; one run per side
  was too little to support its verdicts. Its pictures are gone too.
- The GitHub pages show terminal pictures of what LitCodex prints during install, doctor, the lit
  hook and loop commands. The motion film was remade in Pretendard and now has a Korean version.

## [1.0.11] - 2026-09-30

### Fixed

- `litcodex doctor` no longer warns about an update receipt that the installed version has already
  passed. If an earlier automatic update failed and a later install reached its target version or
  went beyond it, doctor now reports that update as resolved instead of asking you to look into an
  unknown installation state. A receipt whose target is newer than what is installed still warns.

### Changed

- The GitHub pages show what Jev looks like when it is on, off, or unavailable, in English and
  Korean. Jev stays off unless you turn it on yourself.
- The GitHub pages gained a short motion film under "Watch it in motion", in English and Korean, and
  the READMEs were rewritten again in plainer language.
- Development dependencies (vitest and postcss) were updated. The installed package is unaffected.

## [1.0.10] - 2026-09-29

### Changed

- The READMEs in English and Korean are rewritten in plainer language, both the full guide on GitHub
  and the short install card on the npm page that links to it. Each section now gives the reason first
  and the switches after it.

## [1.0.9] - 2026-09-29

### Fixed

- The Jev skill hint no longer reads its per-session record through a symlink. If `.litcodex`,
  `.litcodex/jev` or the record itself is a link, the hint stays silent for that turn and sends
  nothing.
- The motion runtime pre-warm that `npm install -g` starts now works. It used to fail every time,
  because npm's global-install settings reached its inner `npm ci`, which refuses to run globally.
  The Office runtime install drops the same settings before its own `npm ci`.

### Changed

- `docs/privacy.md` now describes the Jev per-session record: where it lives, its four fields, and
  that it holds no prompt text, response, skill choice or key.
- The README explains what `npm install -g` runs after install: a short welcome and a motion runtime
  pre-warm that uses the network. It also lists how to skip it, with `--ignore-scripts` or `CI=1`.
- The READMEs are rewritten in plainer language. The GitHub README keeps the full guide, the skills
  gallery and the A/B results; the npm page is now a short install card that links there, and a Korean
  npm README ships in the package.

## [1.0.8] - 2026-09-28

### Added

- Add an optional Jev skill hint. It is off by default. With `LITCODEX_JEV=1` and your own
  `TYPESAFE_API_KEY`, the prompt hook sends each eligible prompt to TypeSafe and may add one advisory
  line that names a bundled skill. Slash commands, `$skill` mentions and prompts that already start a
  `lit` route are not sent.
- The request holds the prompt, cut to 2,000 characters with home paths, email addresses and
  token-shaped strings redacted, plus the names and short descriptions of the bundled skills. It holds
  no files, tool output or history. Other text, such as hostnames, is sent as written. Codex's own
  tools can read the key too, so use a key made for this feature. `docs/privacy.md` has the details.
- While the hint is on, each session shows `✦ Jev skill hint ON` once. `LITCODEX_JEV_SHOW=1` also
  shows the skill id and latency of each hinted turn in the Codex transcript, and `litcodex doctor`
  shows whether the hint is on. Unset `LITCODEX_JEV` and restart Codex to turn it off.

## [1.0.7] - 2026-09-28

### Added

- Add `lit-humanizer` for English and Korean prose. A pre-write check blocks a small set of
  high-confidence drafting patterns; softer matches stay as warnings.
- Add `lit-pptx` for editable PowerPoint decks and `lit-docx` for styled Word reports, each kept
  beside its Markdown source. A `lit` request for slides or a report loads the matching skill.
- Add `litcodex office-runtime install|status`. `litcodex install` prepares the Office dependencies
  outside the Codex session, and `litcodex doctor` shows whether they are ready.
- Add `lit-diagram-drawer` for architecture, workflow and concept diagrams, with PNG and
  Office-safe SVG exports, measured composition checks and a bundled Pretendard font.
- Add `lit-typographic-motion`, which directs short films. It writes a treatment first, renders
  through the type engine or an authored stage page, adds a generated sound bed, and needs
  review rounds on the rendered stills before a film counts as done. `lit` film requests use it.
- Add the `motion-runtime` command, which prepares or inspects the film renderer, and film renderer
  checks in `litcodex doctor`.
- Add a measured probe to `frontend-ui-ux` that renders a page at four widths, in dark mode, with
  reduced motion and at 200% zoom. `lit` web interface work hands off to it.
- Add motion guidance to `frontend-ui-ux`, plus guidance for data dashboards, mobile navigation
  and visible controls.
- Add a "Skills at a glance" table to the README with a picture for each skill, and the results
  of plain Codex against `lit` on ten tasks.

### Changed

- Route the former `lit-korean` skill name and older aliases to `lit-humanizer`; preserve modified
  managed copies on upgrade.
- Open the README with the robot motion cover. It replaces the orbit animation and the static cover.
- Handle bounded `lit` tasks in the current session without durable loop state. Bounded coding
  work loads `lit-code`, and diagram requests load `lit-diagram-drawer`.
- Accept well-formed `agent-browser` versions at or above the verified floor in `browser-drive`
  and document the user-run setup.
- Write `lit-comprehend` explainers and `litresearch` syntheses as plain reading. Verification
  details go to an internal record, and the reply names a limitation only when it affects the
  decision.

### Fixed

- Stop the installer's config migration from scanning the parent folders of `CODEX_HOME`.

## [1.0.6] - 2026-09-24

### Changed

- Show the robot cover directly under the hero instead of hiding it behind a "View the static cover"
  link, and remove the now-duplicate cover image further down the README.

## [1.0.5] - 2026-09-23

### Added

- Add README Studio with visual decoration patterns, deeper cover treatments, and a bounded multi-round design interview.

### Changed

- Default new LitCodex installs to the GPT-6 model family.
- Align both README languages with the family layout and pin npm-served package asset URLs to this release.

## [1.0.4] - 2026-09-23

### Fixed

- Show the activation mark as plain text in Codex. Codex CLI 0.156 prints hook control characters literally,
  which turned the coloured mark into escape-code noise; the five-row mark and the
  `🔥 LIT IGNITED · <discipline> 🔥` label now render cleanly in every terminal.
- Remove the placeholder captions from the animated README cover.

## [1.0.3] - 2026-09-22

### Changed

- Use the `🔥 **LIT IGNITED · <discipline>** 🔥` activation line in route prompts and documentation,
  with the plain-text form in Codex hook status messages.
- Emit `🔥 LIT IGNITED · <discipline> 🔥` as the top-level UserPromptSubmit `systemMessage` warning
  on activation while keeping `additionalContext` in the model-only hook channel.
- Render the activating UserPromptSubmit mark as a bold per-character orange-to-pink-to-cyan truecolor
  gradient while preserving the existing escape-free `NO_COLOR` and plain-environment fallbacks.

## [1.0.2] - 2026-09-20

- Add an animated README cover with a static fallback for reduced-motion preferences.
- Remove the automatic skill review; it never completed a review in practice. Any leftover
  `.litcodex/pending-review.json` or `.litcodex/skill-loop-state.json` files are inert and may be
  deleted; no other state is affected.
- Prevent publishing when the full test suite fails.
- Make the browser-drive capability probe report unavailable when its input is malformed or its
  runner fails.
- Run the full test suite in `release:check` and correct the README version badge.
- Preserve the full baseline rule during post-compaction recovery when long plugin paths consume the optional directive budget.

## [1.0.1]

- Fix installation preflight from a trusted home by running strict-config checks from their disposable probe directory, accepting Codex warnings only when the configuration parsed successfully, and surfacing Codex's own diagnostic detail on refusal.
- Remove LitCodex-managed per-model profiles and the empty managed `agents/` directory during uninstall while preserving user-edited files.

## [1.0.0]

Scoped package release for `@litfamily/litcodex@1.0.0`; native CLI, plugin, ownership, and home identities remain unchanged.

- Align the installer, private runtime components, dependency pins, and current installation guidance at 1.0.0 while retaining historical migration fixtures.
- Preserve modified, foreign, and symlinked named agent roles during uninstall; reject redirected or unrecognized generated-cache paths before installation and removal. Add migration, contribution, security, support, and source-grounded privacy guidance.


### Fixed

- Apply the installer's noninteractive policy to the output-style picker, including `--yes`,
  empty `CI`, and dry runs. Keep explicit `--style` choices and interactive selection.
- Use the shared terminal policy for readline, cards, and spinners so empty `NO_COLOR`, CI,
  dumb terminals, and non-UTF-8 locales do not emit ANSI cursor or color escapes.

### Changed

- Replace the README cover with Ignition vector paths and outlined glyphs, retain a WebP fallback, and keep installation commands in editable README text.
- Introduce the matching native plugin icon and `#FF6337` brand color with the matching Ignition terminal mark.
- Reorganized the English and Korean README entry paths around installation, first use, core routes,
  and safety, with detailed operational guidance retained in linked usage references.
- Excluded documentation covers, their old generator, and release-only documents from npm payloads
  while retaining the native plugin icon and all runtime assets.
- Pin the selected Ignition B cell geometry and palette in an independent test-only fixture; retain the previous generator and sheet as historical assets.
- Align the CLI, README heroes, and hook micro statuses with the interlocking mark, exact RGB and 256-colour cell palettes, and preserved no-colour and plain-text terminal fallbacks.
- Use a one-line session lockup in Codex hook status headers and the flat micro mark in subsequent
  hook statuses. Model replies begin with one `🔥 **LIT IGNITED · <discipline>** 🔥` probe across skills and routes.
- Renamed skills: `hyperplan` → `lit-crucible`, `init-deep` → `lit-init`, `git-master` → `lit-commit`,
  `teammode` → `lit-team`, `remove-ai-slops` → `lit-burnoff`, `ai-slop-remover` → `lit-burnoff-file`,
  `korean-ai-slop-remover` → `lit-korean`, `public-page-reader` → `lit-fetch`, and `programming` → `lit-code`.
  Old leading typed names and scoped mentions redirect for one release, with one deprecation note;
  the old names are removed in the next minor. Listings contain only canonical ids.
- Added the single-file cleanup adapter because its old skill directory was absent from this port.
  Same-version install/update removes old managed skill directories through the existing manifest
  and SHA-256 tree replacement; unrelated user skills remain outside that managed tree.

## [0.4.8] - 2026-09-03

### Changed

- Separated reader-facing replies from internal execution evidence across shared rules,
  workflow directives, skills, and subagent return contracts while preserving requested
  technical/audit detail and detailed handoffs.

## [0.4.7] - 2026-09-02

### Fixed

- Moved vendored handoff and scientific-visualization corpora out of skill
  trees into `vendor/`, leaving thin wrappers in the skill paths.
- Counted vendor license and provenance companions in family payload-parity
  so packed skills keep the material they name.

## [0.4.6] - 2026-09-01

### Fixed

- Kept the generated Codex configuration schema-compatible with the pinned `@openai/codex` 0.144.0 by removing legacy global `[agents]` defaults that the host rejects, while preserving the managed model routes and migration cleanup.
- Hardened `PathPin` launcher identity checks so a recreated launcher with a reused inode cannot be accepted as the pinned executable.
- Aligned packed catalog role routes with the shipped agent set.
- Validated workflow YAML syntax as part of `check:ci`.
- Documented Windows partial support, raised the Node floor to >=22, and split performance-sensitive tests into a non-blocking lane without changing thresholds.
- Resolved npm shim execution on Windows, including `.cmd`/`.bat` and PowerShell-only paths.

## [0.4.5] - 2026-08-31

### Added

- Added a stacked LitFamily ASCII wordmark to the human-facing LitCodex CLI, installer,
  doctor, and uninstall surfaces, and to the English and Korean READMEs. Structured
  (`--json`, non-interactive, and session-start) routes remain free of presentation output.

- Added a Windows CI job on `windows-latest` that builds and tests the package and runs a
  native `codex.ps1`-only PATH probe against isolated homes.

### Fixed

- A failed capability preflight no longer blames LitCodex's managed settings for a
  host configuration it never touched. The installer always reported `Codex strict
  config rejected LitCodex managed settings`, but a differential on codex-cli
  0.144.0 against a real `~/.codex/config.toml` shows the overrides are innocent:
  `config.load` fails with them AND without them, while an empty `CODEX_HOME`
  accepts them. The strict-config probe deliberately copies the machine's own
  `config.toml` into the probe home, so a rejection can come from that pre-existing
  file being unreadable by whichever Codex was resolved.

  A no-override baseline probe now runs when the override probe is rejected. If the
  baseline also fails, the error is `LITCODEX_INSTALL_HOST_CONFIG_INCOMPATIBLE`
  (exit 3, the same code this case already returned) and says the existing
  configuration could not be loaded and that Codex is likely older than the one
  that wrote it. Only when the baseline passes does the message still name the
  managed settings. The happy path is unchanged and still costs one strict-config
  spawn.

- Every capability preflight message now names the resolved Codex binary. `npx`
  puts `node_modules/.bin` at the front of PATH, so an install started inside a
  repository that pins `@openai/codex` probes that pin rather than the system
  Codex, and the failure was previously indistinguishable.

- Removed the bare `gpt-5.6` alias from the lead and helper model menus because it is a
  public alias absent from `codex debug models --bundled` and is rejected for
  ChatGPT-subscription accounts. The menus now expose bundled model IDs, with effort
  selecting the faster `gpt-5.6-sol` route where applicable.

### Changed

- Extended the version-lockstep registry beyond package manifests to cover the installer
  workspace dependency, its lockfile entry, and CLI, install-doctor, and marketplace
  version fixtures. `npm run check:version` now verifies 27 aligned sites for `0.4.5`.

## [0.4.4] - 2026-08-31

### Fixed

- The install confirmation now prints a visible prompt. Previously the model-route
  card ended with `Enter to continue` and then `readline.question("")` printed
  nothing, so the terminal showed a bare cursor. After three menus that each ended
  in a visible `Select 0-N [0]: `, the fourth wait looked identical to a frozen
  process. The line now reads `Press Enter to install · Ctrl-C to abort:`.
  Non-interactive, piped and CI runs are unchanged and still never prompt.

## [Unreleased]

### Fixed
- Routed a `codex.ps1`-only Windows PATH through `powershell -NoProfile -ExecutionPolicy Bypass
  -File`, and documented the Windows / PowerShell install path with the pinned npx recovery command.

## [0.4.3] - 2026-08-31

### Added
- Added packed-payload substance, cross-product parity, and referenced-path checks
  so the installed marketplace retains the skill material it names.

### Fixed
- Made the repository-boundary check work from inside a Git worktree.

### Changed
- Refreshed the canonical legal attribution metadata without changing the four
  upstream attributions it records. This is a local release candidate only; no
  publish, tag, or push was performed.

## [0.4.2] - 2026-08-30

### Added
- Added the plan-file gate: `lit-plan` persists an executable `.litcodex/plans/<slug>.md`
  packet before the planning turn ends, while approval still gates execution.
- Added installer choices for separate lead and helper model/provider routes, retaining
  Sol/xhigh for named planning and review roles and Luna/max for unnamed helpers.

### Changed
- Completed the Windows `.ps1` install path documentation and shim routing, and removed
  the retired handoff name from model-facing guidance.
- This is a local release candidate only; no publish, tag, or push was performed.

## [0.4.1] - 2026-08-29

### Added
- Added the Codex-native skill learning loop: bounded foreground review, schema-validated pending
  proposals, explicit apply or reject decisions, compare-and-swap rollback, and a recoverable curator
  for agent-owned skills under `$HOME/.agents/skills/`.
- Added project-local proposal, decision-ledger, blob, and usage-sidecar records plus the formerly
  public `litcodex skill-loop` command family, which is not available in current
  versions. Stop hooks only marked validated sessions for later review and never
  started a model.

### Security
- Kept `autoApply` permanently disabled. Apply refuses bundled and runtime ids, plugin or marketplace
  payloads, escaping paths, secret-shaped proposals, and existing user skills without the
  `litcodexAgentGenerated` marker. Rollback refuses to overwrite bytes changed after apply.
- Kept review user-invoked, bounded, secret-scrubbed, and stdin-independent. A missing authenticated
  Codex route blocks review without changing the pending proposal queue.
- Pinned the physical workspace and every `.litcodex/lit-loop` session directory component before
  and after enumeration, reads, and pending-state writes, so symlink or ancestor swaps fail closed
  without redirecting Stop-hook state outside the workspace.
- Added signed-journal recovery coverage for patch, add-reference, archive, rollback, and curator
  transitions. Recovery has an explicit loss exception: if an external actor destroys both the
  trusted journal/authority and the exact preimage, only an unambiguous proposal-derived create
  postimage may be reconciled on a fresh explicit retry; other mutations remain fail-closed rather
  than reconstructing unauthenticated bytes.

### Changed
- Documented the manual curator policy: two idle hours, stale after 30 days, recoverable archive after
  90 days, and no automatic deletion or consolidation. The configured seven-day interval is not a
  hook scheduler.
- Isolated the release-checklist final pack runner in Vitest so a clean-tree pack cannot start a
  second root clean build while other test workers read tracked runtime output.

## [0.4.0] - 2026-08-27

### Added
- Added machine-readable output-channel declarations across all 38 bundled skills. Thirty-six
  skills nest `output_channels` inside their sole `#contract.activation` YAML block;
  `frontend-ui-ux` and `visual-qa` keep the declaration in `references/complete-contract.md`
  to preserve their bounded activation entry points.
- Added a structural contract gate that requires every skill to declare one of the five supported
  artifact genres and the genre's exact limitations channel.
- Added a `PostToolUse` deliverable hedge check for file-writing tools. This event carries the
  pending write, edit, or patch content and can return model-visible `additionalContext`, so the
  guard reports genre-aware findings on the next model turn without replacing a successful write
  result.
- Added a deterministic deliverable scanner and regression fixtures for Korean and English hedge
  phrasing, including the author-evidence versus subject-fact distinction.

### Security
- Bound guard genre selection to an exact current-turn `UserPromptSubmit` route receipt rather than
  historical or compacted transcript text. The guard never opens an artifact path: it preflights a
  maximum of 64 declared paths and 4 MiB of aggregate pending content before any inspection, caps
  findings and hook output, and fails open for path-only or unknown write shapes. Transcript reads
  and the repository-only scanner remain bounded and fail open on unsafe or unstable input.

### Changed
- Treat output-channel declarations as machine-readable metadata consumed by the guard. Two
  isolated A/B experiments found no measurable behavior change from the declaration prose alone;
  this release does not claim that prose independently makes model-authored documents cleaner.

## [0.3.66] - 2026-08-26

### Fixed
- Fixed the Windows install failure `LITCODEX_INSTALL_CODEX_VERSION_UNSUPPORTED ·
  codex-version-unrecognized · codex-cli unknown` seen on 0.3.65: `codex.cmd`/`codex.bat` npm shims
  are now spawned through `ComSpec` (`cmd.exe /d /s /c`) instead of directly, and the Codex version
  is parsed from stdout, so the installer recognizes the host again (e7ee98a).

### Changed
- Aligned the guarded package, plugin, marketplace, documentation, and release-fixture
  version surfaces at `0.3.66` for G20 slice 19.

## [0.3.65] - 2026-08-23

### Changed
- Added frontend/UI/UX and visual QA support for `litfamily.design-contract/v1beta2`.
  The optional `taste` object accepts integer `variance`, `motion`, and `density` values from 1 through 10.
- Added the explicit `browser-drive` skill with capability probing, driver identity checks,
  snapshot-act guidance, credential boundaries, and blocked-state receipts.
- Added the explicit `skill-observer` skill with proposal-only storage at
  `.litcodex/skill-observer/observations.jsonl`.
- Extended package and marketplace coverage for skill catalog enrollment, generated payload hashes,
  compiled routes, installer and doctor checks, packed files, and installed probes.

### Security
- Hardened observer storage with bounded input validation, forced `applied: false`, secret redaction,
  checked project-root paths, symlink and swap checks, finite lock and read boundaries, atomic rollback,
  and typed post-commit cleanup failures.

## [0.3.64] - 2026-08-16

### Fixed
- Restored the bounded deep-interview progress card with round budgets, an ambiguity gauge,
  clarity dimensions, readiness gates, duplicate-question protection, early exit, and a hard cap.
- Added synchronized hook, payload, marketplace, and install regression coverage.

## [0.3.63] - 2026-08-16

### Changed
- Render `deep-interview` results as concise, human-readable Markdown by default,
  while reserving the full JSON contract for explicit `--json` or machine-readable requests.
- Preserve Korean prose, technical tokens, decision boundaries, evidence, and cleanup facts
  in structured Markdown sections without dumping the enclosing object syntax.

## [0.3.62] - 2026-08-15

### Changed
- Simplified the English, Korean, and npm README surfaces and kept the logo
  links pinned to the exact package release.
- Kept every guarded package, plugin, CLI, and marketplace version at `0.3.62`.

## [0.3.61] - 2026-08-15

### Added
- Added the official LitCodex clay-loop logo to the plugin manifest, README surfaces, and
  packaged marketplace payload.

## [0.3.60] - 2026-08-14

### Added
- Added provider-free activation/cache measurement contracts and packed-surface
  guards for deterministic local speed checks.

### Fixed
- Hardened local speed test execution and split large runner responsibilities
  without changing provider behavior.

## [0.3.59] - 2026-08-12

### Added
- Added advisory evidence review guidance to the Codex-native `frontend-ui-ux` skill.
- Added packed-payload and skill-level coverage for the guidance.

## [0.3.58] - 2026-08-11

### Added
- Added reviewed project knowledge through the Wikify component and bounded local knowledge hooks.

### Fixed
- Hardened installer config and payload reads with parent-directory and regular-file identity checks.

## [0.3.57] - 2026-08-09

### Added
- Added the Codex-native `deep-interview` planning skill, directive, trigger routes, installer catalog, and packed-payload coverage.
- Added a foreground, exact-version automatic-update barrier with sanitized npm execution, transactional rollback, doctor verification, lock ownership, and fail-closed host hooks.

## [0.3.56] - 2026-08-06

### Added
- Output styles feature: five writing-style presets (`off`, `asd-ste100`, `asd-ste100-ko`, `eli5`,
  `eli5-ko`) that inject a style directive into every `SessionStart` and `UserPromptSubmit` hook
  turn. Style is persisted as `litcodex_output_style` in `~/.codex/config.toml`. Install with
  `--style <id>` or via the new TTY-interactive menu. The rules engine loads the matching
  `output-styles/*.md` file and appends it to the additional context block via
  `combineStaticContext`.

## [0.3.55] - 2026-08-05

### Changed
- Re-routed the managed model catalog from `gpt-5.6` (Sol alias) / `high` effort, with `gpt-5.6-terra`
  / `xhigh` for the `explorer` and `librarian` roles, to `gpt-5.6-luna` / `max` for every role,
  following price/performance data showing Luna at max effort matches Sol at high effort on pass
  rate at roughly a quarter of the cost. `--model` now accepts only `luna` (previously `sol`/`terra`)
  and `--effort` now accepts `high`, `xhigh`, or `max` (previously `high`/`xhigh`). The Luna safety
  guard was re-aimed rather than removed: Luna below `high` reasoning effort is still rejected without
  a silent fallback, the same way Terra below `high` always was. A new `gpt56-luna-max.config.toml`
  generated profile joins the existing `gpt56-sol-high` / `gpt56-terra-high` files.

## [0.3.54] - 2026-08-04

### Fixed
- Aligned every planner surface with the parseable numbered `## Todos` and `F`-numbered
  `## Final verification wave` checkbox grammar consumed by the execution continuation, including a bundled
  `analyze-plan` pre-handoff check.
- Fresh execution initialization now rejects plans with no real tasks, missing final verification,
  malformed rows, or unfilled placeholders before state or ledger writes. Already-persisted legacy
  plans retain their existing transition-time progress compatibility.

## [0.3.53] - 2026-08-02

### Added
- `verify-lsp.ts` now performs a real LSP diagnostics roundtrip. It resolves the server for the file
  extension, spawns it, runs the JSON-RPC `initialize` → `initialized` → `didOpen` handshake over
  stdio, and waits for `textDocument/publishDiagnostics`. Exit codes are `0` OK, `1` FAIL (server
  not installed, server crashed, or a 60000 ms diagnostics timeout), `2` usage, `3` SKIP for an
  extension no server is known for. Previously it printed `SKIP` and exited `3` for every file in
  every language, because the bundled diagnostics engine it delegated to no longer exists. It needs
  no engine now — only node builtins — and runs under both `bun` and `node --experimental-strip-types`.

### Fixed
- `teammode`: `archive` refuses with exit 65 while any member is neither `reported` nor `blocked`.
  It previously marked every member archived unconditionally, destroying the record that they never
  reported and neutering the `delete` guard that depends on it.
- `teammode`: every mutating command now serialises on an owner lock. Two concurrent `add-member`
  calls previously both exited 0 with one member silently lost.
- `teammode`: `team.json` is read with `O_NOFOLLOW` plus an fd-vs-lstat re-check, so a symlinked or
  swapped state file is refused instead of read. Team state directories are created `0700` and
  `team.json` / `guide.md` `0600`; they previously landed world-readable with member focus, thread
  ids, and absolute worktree paths in them.
- `autoconference`: restored the all-lanes-failed hard stop (`BLOCKED_NO_VALID_PACKET`) and the
  ordered first-match-wins termination sequence, including the requirement that a plateau needs two
  consecutive complete reviewed rounds. Budget exhaustion was the only terminal condition left.
- `autoresearch`: restored the rule that figure scripts must call `rcparams()` before
  `plt.subplots()`/`plt.figure()`. Matplotlib snapshots rcParams at figure construction, so the
  shipped style contract was dead code at plot time.

## [0.3.52] - 2026-08-02

- Add the `lit-comprehend` skill to the bundled Codex plugin, registered in the canonical skill
  catalog and reachable through the lit-loop directive surface.
- Stop publishing sibling dogfooding state: `.litclaude/` session files were shipping in the
  tarball because `.gitignore` covered only this project's own state directory. Publication is
  now governed by a new `.npmignore` that mirrors `.gitignore` and additionally excludes the
  repo-local `AGENTS.md`.

## [0.3.51] - 2026-07-30

### Fixed
- Route ChatGPT-subscription accounts to `gpt-5.6-sol` at install time: auth-mode detection reads
  `CODEX_HOME/auth.json` and rewrites config.toml and agent TOMLs from the public `gpt-5.6` alias
  (which the API rejects for ChatGPT accounts) to the explicit Sol representation. API-key and
  unknown auth keep the current alias. Doctor warns when auth mode is unknown or when a ChatGPT
  account still uses the public alias.
- Corrected current install/model guidance for the approved backend-compatibility mitigation: `--model sol`
  writes `model = "gpt-5.6"`; OpenAI documents this alias as routing to Sol, while TERRA remains on
  `gpt-5.6-terra`.
- Clarified that normal installs preserve existing explicit Sol representations and provider-qualified
  routes that pass the existing safety policy. A one-time reviewed `litcodex install --reconfigure`
  updates an existing root; Luna and TERRA below high continue to fail closed. This does not describe
  `gpt-5.6-sol` as invalid, deprecated, or unsupported or require a recurring `-m gpt-5.5` workaround.
- Stopped authoring fixed context and auto-compaction overrides for managed profiles. Numeric capability
  output now describes probe-only explicit-override acceptance, and only explicit reconfiguration removes
  old root overrides.

## [0.3.50] - 2026-07-29

### Added
- Added the exact, provenance-recorded frontend reference corpus with deterministic manifest and
  hash verification, packaged attribution, and fail-closed catalog enrollment.
- Added picker-native Autoresearch, Autoconference, and Wikify skill families with bounded
  scaffolding, review-required outputs, and native plan-execution / `lit-loop` handoff guidance.

### Changed
- Extended installer, doctor, marketplace, documentation, and packed-payload coverage to include
  the new skill families and their runtime resources without adding hook or slash activation.
- Kept human doctor output bounded while retaining exact missing skill and resource paths in the
  structured report.

### Security
- Hardened family scaffolders against symlink and leaf-swap writes, unsafe force replacement,
  invalid numeric budgets, and stale text-based completion claims.
- Made the external-term scan cover every tracked file while reserving exact-hash corpus handling
  for the built-in legacy-token scan.

## [0.3.49] - 2026-07-28

### Added
- Added evidence-eligible beta design and visual-evidence schemas that bind finite acceptance
  criteria and bounded PNG bytes to a caller-authorized evidence root.

### Changed
- Kept the model-facing frontend and visual QA skill entrypoints bounded while preserving their
  complete, hash-pinned contracts as packaged references.
- Expanded the packed installed probe with typed checks for valid, missing, non-image, stale,
  root-escaping, symlinked, and reviewer-blocked visual evidence.

### Security
- Hardened installed skill payload verification against symlinked or non-regular entries and
  directory swap, append, and metadata races on POSIX and Windows-compatible paths.

## [0.3.48] - 2026-07-28

### Added
- Added picker-native `structural-search` and `coding-session-audit` skills, plus operational
  references across the existing programming, planning, review, and maintenance skill families.

### Changed
- Rebuilt frontend design guidance as independently authored, dataset-free Codex workflows and
  made visual QA own its validation runtime instead of importing frontend implementation helpers.
- Reclassified installed smoke and scenario drivers as QA surfaces. Tests, fixtures, test helpers, and Vitest configuration remain tracked repository coverage and are excluded from npm and installed marketplace payloads.

### Fixed
- Corrected picker-only skill contracts so they no longer claim UserPromptSubmit body injection,
  and made relative skill links plus their packaged targets fail closed when omitted.
- Pinned the officially tested `@openai/codex@0.144.0` host as an exact root development dependency
  and made CI verify its lock-owned executable before passing the absolute `CODEX_BIN` path to the
  credentialless installed-doctor probe.
- Replaced the installed UI/UX probe's manual marketplace copy and ambient host lookup with the
  packed, globally installed non-interactive JSON installer public surface,
  strict installed `doctor --json` validation, typed terminal receipts, and atomic stale-evidence
  replacement. CI now proves packed install plus doctor health; authenticated model execution stays
  a separate fail-closed full-scope probe.
- Made installer prepack clean-build all source-owned runtime output before marketplace bundling, so
  source-only checkouts cannot reuse stale ignored `dist` files and build failures produce no package.
- Restored executable bits for every package-declared workspace bin after root or workspace builds,
  and made package-payload checks reject bins whose actual pack metadata is missing, non-regular, or
  non-executable.
- Routed publication lifecycles through the clean-tree-first non-shipping release preflight and made
  its pack step run the complete final payload gate; ordinary development `npm pack` remains usable.
- Extended installed-package smoke coverage to verify `dist/cli.js`, `dist/postinstall.js`, and the
  installed `litcodex --version` surface without requiring a caller-built installer `dist` directory.

### Removed
- Removed the reused frontend design dataset together with its dedicated license, notice,
  provenance, import manifest, and importer/search machinery.

## [0.3.47] - 2026-07-25

### Added
- Added picker-native `frontend-ui-ux` and `visual-qa` skills with finite design/evidence contracts,
  deterministic local design-intelligence retrieval, bounded PNG/TUI tooling, and installed-package
  probes that execute literal documented command blocks from an unrelated working directory.

### Security
- Kept the pinned design-intelligence corpus read-only and provenance-bound with its required MIT
  attribution, strict source replay, bounded inputs, and prompt-injection-safe runtime behavior.
- Made marketplace installation, repair, and doctor payload equality fail closed on outside or
  broken symlinks, FIFOs, special entries, tampering, missing files, and orphan runtime files.

## [0.3.46] - 2026-07-24

### Fixed
- Made `litcodex doctor` verify all 29 canonical bundled skill entry points, report the exact
  missing skill IDs, and fail installation health when a marketplace payload is incomplete.
- Added bounded README inventory auditing and repository-directory parity tests so shipped Codex
  skill IDs remain user-visible and the doctor catalog cannot drift from the packaged skill tree.

## [0.3.45] - 2026-07-24

### Security
- Restricted automatic update notices to successful, fully interactive `install` and `doctor`
  commands and kept CI, pipes, machine-readable, preview, informational, destructive, config, hook,
  and loop surfaces silent.
- Hardened the detached npm refresh with a credential-filtered helper environment, a strict fenced
  cache, mutation-level transition ownership, stale-lock recovery only for malformed abandoned owners or a
  well-formed owner whose PID is definitely absent, attempted-at throttling, immutable version
  instructions, strict stable-semver parsing, and bounded validation of the single official HTTPS
  registry response. The notifier remains cache-only in the foreground and never installs an update.

### Fixed
- Made release preparation fail closed before creating evidence when the worktree contains modified,
  staged, or untracked files, is not a Git checkout, or cannot be inspected reliably; ignored local
  state remains non-blocking, and inherited Git repository/index/object redirects cannot inspect a
  different checkout.
- Kept the packed CLI compatible with the declared Node 20 minimum by loading the bundled model
  catalog through the standard CommonJS bridge instead of unsupported import-attribute syntax.

## [0.3.44] - 2026-07-23

### Fixed
- Distinguished an absent Codex native goal from an unfinished stopped goal, guiding matching
  `paused`, `blocked`, and `usageLimited` goals through user-owned `/goal resume` before durable
  `--retry-failed` execution instead of attempting an invalid replacement.
- Stopped claiming that the native goal remains active when package runtime did not observe its
  status, made native objective comparisons exact and inert, and fail closed for `budgetLimited`
  or malformed native state.

## [0.3.43] - 2026-07-23

### Added
- Added schema 3 Start Work authority state with revisioned, idempotent lifecycle transitions and
  strict internal `init`, `transition <pause|cancel|complete>`, and JSON `doctor` CLI routes.
- Added a root `Stop` continuation hook and a `UserPromptSubmit` resume hook for explicit
  `lit start work <plan> --resume <boundary-id> --grant <grant-id> [--worktree <absolute-path>]` use;
  resume is host-observed and reaches the internal lifecycle API rather than a generic CLI transition.

### Changed
- Included the continuation CLI, lifecycle store, and directive in the npm marketplace payload.
- Split marketplace verification into candidate mode for ordinary local `npm run check` and tracked
  fail-closed mode for `release:check` and the installer package's `prepublishOnly` lifecycle.
- Marked the bundled `@litcodex/lit-loop` component private so `litcodex-ai` remains the sole npm
  publication target, and aligned repository metadata and guarded manual-release documentation.

## [0.3.42] - 2026-07-22

### Fixed
- Hardened lit-loop lifecycle completion so goals require criterion-level evidence before downstream
  work can proceed, while preserving explicit verification and checkpoint receipts.
- Tightened visual QA guidance and tests so rendered-artifact inspection is required instead of
  source-only or code-only validation claims.

## [0.3.41] - 2026-07-19

### Added
- Expanded LitResearch with a root-owned claim/evidence graph, bounded research waves, explicit
  scientific-artifact lifecycle states, convergence receipts, and current Codex collaboration APIs.
- Added guarded GPT-5.6 SOL/high and TERRA/high-or-above agent routing with honest configured-versus-
  observed model reporting across installer and doctor surfaces.

### Security
- Hardened the public-page reader against DNS rebinding, private or mapped network targets,
  misleading content types and error payloads, reflected URL secrets, and unsafe redirect chains.
- Hardened marketplace payload assembly against symlink, non-regular, non-canonical, and out-of-root
  inputs while closing the runtime import dependency set.

## [0.3.40] - 2026-07-19

### Fixed
- Isolated strict-config validation in a temporary config-only Codex home so the installer no
  longer scans unrelated rollout files or the state database and times out on history-heavy hosts.
- Preserved the user's exact `config.toml` bytes for validation, forwarded the isolated environment
  only to strict probes, and removed the temporary home after every accepted, rejected, or timed-out
  result.

## [0.3.39] - 2026-07-19

### Fixed
- Replaced six serial strict-config doctor probes with at most two purpose-specific bounded probes,
  extended each cold-host allowance to 60 seconds, and switched model discovery to the bundled
  local catalog.
- Kept model-metadata timeouts isolated from concurrency proof so unavailable context metadata
  preserves host defaults instead of stopping an otherwise strict-valid install.

## [0.3.38] - 2026-07-18

### Added
- Bundled Codex-native `lit-handoff` with the approved exact four-file payload, an exact-only bare
  UserPromptSubmit route, and installer/doctor enrollment.
- Bundled `lit-scientific-visualization` with the approved exact 16-file payload and provenance,
  exact-only invocation, the `🔥 LITBURN IGNITED · lit-scientific-visualization 🔥` activation
  banner, and a read-only dependency preflight.

### Changed
- Extended marketplace generation, hook routing, payload guards, and packed-install diagnostics to
  reject missing, changed, extra, symlinked, cache, or bytecode files in either bundled skill.

## [0.3.37] - 2026-07-14

### Fixed
- Made explicit leading work-execution prompts run the embedded Codex-native contract instead of
  returning the obsolete blocked handoff.
- Kept diagnostic, copied, quoted, code, and mid-sentence mentions inert; aligned
  `lit-plan` guidance, continuation state, evidence paths, and collision-safe invocation docs.

## [0.3.36] - 2026-07-12

### Fixed
- Normalized managed and already-enabled multi-agent V2 settings to GPT-5.6's reserved
  `collaboration.spawn_agent` schema by hiding spawn metadata, capping concurrency at 20, and
  retaining depth one; doctor now fails health if the request-breaking metadata shape remains.
- Made explicit `--reconfigure` apply SOL/high (or the selected profile) even over a customized root
  model while preserving unrelated config keys, and stopped the installer receipt from presenting a
  preserved request as the effective model.

## [0.3.35] - 2026-07-12

### Fixed
- Replaced exact Codex-version rejection with a capability-first compatibility policy: verified
  `0.144.0`/`0.144.1` hosts remain hard, while newer stable hosts that pass every live strict-config
  and model probe install with an explicit advisory concurrency receipt.
- Added fail-before-mutation diagnostics for too-old, prerelease, unrecognized, timed-out, and
  strict-rejected Codex hosts; doctor now treats probe-gated advisory compatibility as a warning
  instead of a failed installation.

## [0.3.34] - 2026-07-11

### Fixed
- Kept the interactive spinner moving while synchronous Codex capability probes are running by
  rendering frames from a blocking-safe worker with an atomic stop boundary.
- Made repo-local `npx litcodex-ai@<matching-version>` installs self-contained when npm selects the
  local workspace binary after postpack cleanup: the installer now stages a filtered disposable
  marketplace payload from the current LitCodex source tree and removes it after installation.

## [0.3.33] - 2026-07-11

### Changed
- Made the interactive installer visible from the first host check: it now explains and reports
  host discovery, read-only strict-config validation, and bundled marketplace staging before the
  existing six-step install checklist. Active preparation failures also close their spinner before
  the actionable failure panel is rendered.

## [0.3.32] - 2026-07-11

### Changed
- Made `lit-plan` emit proportionate, objective-achievable execution checklists with one bounded
  objective, task-level action/output/verification, evidence, decision branches, and a final DoneClaim.
- Added a read-only draft-plan mode to `review-work` with `PASS`, `ITERATE`, and `NEEDS-CONTEXT`
  verdicts while preserving the completed-work five-lane gate.

### Fixed
- Switched managed orchestration to stable V1 with hard concurrency 20 and depth one, while
  preserving unmarked user multi-agent settings and safely migrating recognizable older guards.

## [0.3.31] - 2026-07-11

### Changed
- Redesigned the interactive installer as a verbose, structured progress checklist with isolated
  Codex command receipts and a final model/config/capability summary that names the installed
  subagent model policy.
- Assigned the research-oriented explorer and librarian roles to `gpt-5.6-terra` with `xhigh`
  reasoning effort; plan, metis, momus, and litwork-reviewer remain on `gpt-5.6-sol` with `high`
  reasoning effort.

## [0.3.30] - 2026-07-11

### Fixed
- The npm installer now bundles the runtime-only Codex marketplace, installs it atomically under
  `CODEX_HOME`, migrates legacy Git-backed marketplace registrations to that stable local source,
  and removes both the registration and managed payload on uninstall. New users no longer need
  access to the GitHub repository during installation.
- `doctor` now distinguishes the expected managed local marketplace from a stale same-name Git
  registration, and install dry-runs describe the current 372K / 334.8K context policy.

## [0.3.29] - 2026-07-10

### Fixed
- Installer and doctor output now distinguish host capability support from applied, preserved, or
  partially applied root configuration, including explicit reconfiguration guidance.

## [0.3.28] - 2026-07-10

### Changed
- Fresh LitCodex configuration and explicit managed reconfiguration now use the strict-probed,
  metadata-verified 372K context window with its 90% (334.8K) auto-compaction trigger for SOL/TERRA.
- Existing managed and user-modified settings remain preserved until explicit reconfiguration.

## [0.3.27] - 2026-07-10

### Fixed
- Prevented valid Codex strict configuration from being rejected when the full doctor probe takes
  longer than five seconds, and report deadline expiry as a timeout instead of schema rejection.
- Accepted the verified Codex 0.144.1 patch schema for hard multi-agent concurrency 20.

## [0.3.26] - 2026-07-10

### Added
- Added SOL/high defaults, TERRA and medium/high/xhigh choices, collision-safe named profiles,
  and strict fail-closed model/config migration surfaces.
- Added capability receipts for hard multi-agent concurrency 20 and metadata-gated 650K auto-compaction.

### Changed
- Updated primary authored roles and post-compaction metadata handling for GPT-5.6 SOL/TERRA.
- Current 372K host metadata now leaves context and auto-compaction overrides unset instead of guessing.

## [0.3.25] - 2026-07-09

### Changed
- Prepared `litcodex-ai@0.3.25` after aligning packed CLI hook output,
  bundled skill-body release docs, and package-payload assertions for manual
  npm publication.

## [0.3.24] - 2026-07-08

### Changed
- Prepared `litcodex-ai@0.3.24` after tightening LSP and comment-checker organicity: unavailable bundled LSP runtime paths now report honest SKIP/unavailable behavior, and missing comment-checker engines stay documented as no-op.
- Added regression guards against stale LSP MCP/tool overpromises while preserving the explicit approved-execution boundary.

## [0.3.23] - 2026-07-08

### Changed
- Prepared `litcodex-ai@0.3.23` for npm publication after extending bare lit-family routes to inject the installed bundled skill body.
- Added the repository guidance directive surface and kept explicit execution approval boundaries intact.

## [0.3.21] - 2026-07-07

### Fixed
- Kept `lit-plan` and the approved execution workflow usable when the Codex host does not
  expose `multi_agent_v1` subagent tools, recording a direct-execution fallback
  instead of hard-blocking the approved workflow.
- Accepted current lit-plan checklist headings such as `## Todos` and final
  verification wave suffixes in the execution continuation parser.

## [0.3.20] - 2026-07-07

### Changed
- Deepened bare Hyperplan invocation context and preserved direct execution
  handoff boundaries in the packaged Codex plugin release.
- Reflected the published `litcodex-ai@0.3.20` state in the root and package READMEs.

## [0.3.19] - 2026-07-05

### Added
- Bare `hyperplan` and natural `lit hyperplan` routing now activate the Hyperplan
  directive while slash commands, code spans/fences, and substrings remain guarded.

## [0.3.18] - 2026-07-05

### Added
- `hyperplan` adversarial planning skill for pressure-testing high-risk work before
  handing surviving constraints, evidence needs, and cleanup obligations to `lit-plan`.

## [0.3.17] - 2026-07-04

### Added
- Read-only `lit-recap` mode in lit-loop with a Korean recap directive and bounded routing.

### Fixed
- Packaged `litcodex-ai` README now reports the correct 26-skill bundle count.

## [0.3.16] - 2026-06-26

### Added
- Bundled `korean-ai-slop-remover` skill for reducing generic AI-like Korean prose while preserving
  meaning, protected spans, facts, quotes, citations, and requested register.

### Changed
- Updated skill-library documentation and validation coverage for the 25-skill bundle.

## [0.3.15] - 2026-06-26

### Added
- Redacted external-term scanning for caller-supplied term files without storing raw terms in product files.

### Changed
- Strengthened minimum-first gates across bundled rules, planning, and review-work surfaces.

### Fixed
- `@litcodex/rules` workspace tests now run real package-local tests and clean transient Vitest cache artifacts.

## [0.3.14] - 2026-06-23

### Added
- Public-page-reader now includes a Node-stdlib runtime CLI for safe public-only URL retrieval, with
  SSRF/private-host preflight, unsafe redirect blocking, credential-free fetches, content validation,
  public feed alternate discovery, trace output, and runtime-backed deterministic A/B coverage.

## [0.3.13] - 2026-06-23

### Added
- Public-page-reader skill for public-only page retrieval with SSRF/private-network guards, content
  validation beyond HTTP status, browser fallback guidance, trace evidence, and deterministic A/B
  coverage for guarded retrieval vs a one-shot fetch baseline.

## [0.3.12] - 2026-06-21

### Added
- Native Codex `create_goal` PreToolUse guard that allows objective-only goals and denies numeric
  budgets, status, metadata, or other non-objective keys.
- Local-only `teammode` skill for durable `.litcodex/teams` coordination packets, member prompts,
  thread binding, status updates, archive/delete cleanup, and safety checks.

### Changed
- `lit-loop` goal handoff text now documents the installed `create_goal` guard and unlimited-goal
  constraint explicitly.

## [0.3.11] - 2026-06-20

### Added
- Always-applied build-decision bundled rule: minimum-first strategy preferring stdlib, native, and
  already-installed dependencies before writing custom code.
- Programming self-review check for skill-based code quality gates.

## [0.3.10] - 2026-06-19

### Added
- Natural lit-family phrases now route through the Codex hook: `lit plan`, `lit review`,
  `lit research`, `lit goal`, and `lit start work`. The parser ignores code spans/fences and
  slash-command mentions while allowing path-like text before a later valid trigger.
- Added hook directives for blocking five-lane review, source-separated research synthesis, and the
  safe `lit start work` handoff.

### Changed
- lit-loop now documents the native `/goal` fallback explicitly: when `get_goal`, `create_goal`, or
  `update_goal` are unavailable, `.litcodex/lit-loop` remains the durable source of truth and evidence
  records `native-goal-unavailable` instead of pretending the native tool ran.
- The release preflight checklist now includes `npm run docs:audit` so package-readiness checks cover
  user-facing docs as well as version, token, payload, semver, and shippability gates.

### Fixed
- Durable loop writes now redact common secret shapes before persisting briefs, goals, ledger entries,
  evidence notes, and Codex goal handoff payloads.

## [0.3.9] - 2026-06-18

### Changed
- **lit-loop now uses one aggregate Codex native `/goal` per durable plan by default.** Non-final
  checkpoints keep the aggregate goal active and explicitly avoid `update_goal` until every lit-loop
  goal is complete, preventing the repeated-goal conflict that required manual `/goal clear` between
  goals. New plans carry `codexGoalMode: "aggregate"` and a stable `codexObjective`; compatibility
  `per_story` mode remains accepted for existing state.
- **lit-plan now cooperates honestly with native Codex Plan Mode.** The hook documents that LitCodex
  cannot programmatically switch the host UI mode; when native Plan Mode is already active it returns
  a `<proposed_plan>` instead of writing plan files, while regular lit-plan remains file-backed under
  `.litcodex/plans/`.

### Fixed
- Added `--session-id`, `LITCODEX_SESSION_ID`, `CODEX_SESSION_ID`, and `CODEX_THREAD_ID` aliases for
  lit-loop state scoping, while preserving existing compatibility env vars.
- Completed lit-loop plans no longer silently absorb a second `loop create`; they now fail with a
  clear message pointing to `--session <new-id>` or intentional `--force`.
- Restored the missing `lit-plan/references/full-workflow.md` and added contract tests so future skill
  references must resolve.
- Normalized documented subagent role names to installed `litcodex-*` TOML names and current
  `multi_agent_v1.spawn_agent` / `wait_agent` / `close_agent` APIs.
- Fixed a stale continuation component source path.

## [0.3.8] - 2026-06-14

### Fixed
- **`litcodex loop doctor` no longer false-warns "UserPromptSubmit hook not registered"** on a
  perfectly healthy install. The probe read a **dev-repo-relative** manifest
  (`<cwd>/plugins/litcodex/hooks/hooks.json`), which only exists when run from the source repo — so a
  real `loop doctor` from any other directory always reported the hook missing, even though
  `litcodex doctor` and the live hook both confirmed it was wired. The probe is now **install-aware**:
  it trusts the dev-tree manifest when present, and otherwise looks where the installed plugin actually
  lives — the Codex plugin cache (`<CODEX_HOME>/plugins/cache/.../hooks/hooks.json`). Pure-read,
  hermetic (injectable `codexHome`), still fail-soft (never `fail`, always exit 0).

## [0.3.7] - 2026-06-14

### Fixed
- **Codex plugin hooks no longer fail on a clean marketplace install** (`SessionStart hook (failed) —
  hook exited with code 1`, `PreToolUse hook (failed)`, etc., seen on a fresh WSL2/Windows install).
  **Root cause:** `codex plugin add` fetches this repo from GitHub and copies the plugin tree verbatim
  — it runs **no build and no `npm install`** — but the compiled component `dist/` was gitignored, so
  the distributed plugin shipped **zero hook code**. Every hook (`node "${PLUGIN_ROOT}/components/*/
  dist/cli.js" …`) then crashed with `MODULE_NOT_FOUND`. It only "worked" on the dev Mac because that
  machine resolved a locally-built copy.
  **Fix:** the compiled component `dist/` and the `rules` component's sole vendored runtime dep
  (`picomatch`) are now **committed to the repo** (the marketplace distribution channel; `packages/*/
  dist` stays npm-only via `files[]`). Marked `linguist-generated` and kept LF for Windows/WSL2 clones.
  **Regression guard:** new `check:marketplace-dist` (in `npm run check`) reconstructs the exact tree a
  clean `codex plugin add` would copy (`git archive` of the index) and runs every `hooks.json`-
  referenced hook from it, failing if any dist is missing or crashes — the gap that let this ship.

## [0.3.6] - 2026-06-14

### Fixed
- **`npx litcodex-ai install` no longer fails with `LITCODEX_INSTALL_HOOKS_MISSING`.** The install's
  hook-verify and agent-install steps resolved bundled assets relative to `process.cwd()` and depended
  on dev-only files (`@litcodex/plugin` + `.agents/plugins/marketplace.json`) that are **never** in the
  published tarball — so any real npx/global install died at the "Wiring UserPromptSubmit hook" step.
  Now: (1) hook verification is a best-effort **dev-only** drift guard that passes silently in a
  published install (the hook is wired by `codex plugin add` from the marketplace anyway); (2) the
  bundled `@litcodex/lit-loop` agent roles resolve relative to the **installed package**, not the cwd,
  so `npx litcodex-ai install` works from any directory. Regression-guarded by a new
  `real-install-end-to-end` install-smoke probe that runs the real (non-dry-run) install against the
  packed tarball from a neutral cwd — the gap that let this ship.

## [0.3.5] - 2026-06-14

### Added
- **`litwork` skill** — outcome-first delivery is now a discoverable, triggerable skill at the plugin
  root (`plugins/litcodex/skills/litwork/`), not just a hook-injected mode directive. It condenses the
  litwork loop (bind goal → RED-first proof → real-surface evidence → verify → clean) with LIGHT/HEAVY
  tier triage, the manual-QA channels (HTTP/tmux/Browser/Computer), subagent delegation roles, hard
  invariants, and stop rules. Carries the mandatory LITBURN activation banner. With this, both
  `litwork` and `litgoal` are full skills (no longer directive-only).
- **Update notifier** — the CLI now surfaces a non-blocking "🔥 Update available  X → Y" notice when a
  newer `litcodex-ai` is published on npm. A previous run's detached background child refreshes a
  24h-stale cache (`~/.litcodex/update-check.json`); the foreground only ever reads that cache, so it
  never blocks on the network and is fully offline-safe. Gated to an interactive TTY (silent in CI,
  pipes, `--json`, and under `NO_UPDATE_NOTIFIER` / `LITCODEX_NO_UPDATE_CHECK`); the notice writes to
  stderr so stdout stays clean. **Zero new dependencies.**

## [0.3.3] - 2026-06-14

### Added
- **`litgoal` skill** — goal-binding is now a discoverable, triggerable skill at the plugin root
  (`plugins/litcodex/skills/litgoal/`), not just a hook-injected mode directive. It guides binding a
  request into one crisp objective + 1-3 checkable success criteria (each with a scenario, a real
  surface, and observable evidence) via `litcodex loop create`, then hands off to lit-loop — bind
  only, never implement. Carries the mandatory LITBURN activation banner. (litwork remains a
  directive-only mode for now.)

## [0.3.2] - 2026-06-14

### Added
- **CLI greeting on the bare `litcodex` / `litcodex --help` surface** — the fire title banner now
  renders when you run `litcodex` with no command (interactive TTY only). This is the reliable
  post-install welcome: npm 7+ **suppresses postinstall output by default**, so the `npm install`
  banner only shows under `--foreground-scripts` — the CLI-owned banner always shows. `--version`
  and error/piped/CI output stay plain.

## [0.3.1] - 2026-06-14

### Added
- **Install TUI polish** — a fire/ember-branded title banner (gradient `litcodex` wordmark + 🔥),
  animated per-step loading spinners during `litcodex install`, and an npm **postinstall welcome**
  (greets you on `npm install -g litcodex-ai` with next-steps). All hand-rolled ANSI, **zero new
  dependencies**, and fully TTY/CI-safe: non-interactive / `--no-tui` / `--json` / `NO_COLOR` / CI
  output stays byte-identical to before, so nothing breaks in pipes or CI. The postinstall banner
  only shows on a real global install (`npm_config_global`), staying silent for dev/workspace/CI.

## [0.3.0] - 2026-06-14

### Added
- **Codex native goal (`/goal`) integration** — lit-loop now keeps Codex's native goal surface in
  sync with the active loop goal. `litcodex loop run` prints a "Codex goal handoff" instructing the
  agent to `get_goal` then `create_goal({ objective })` (per-story: each goal → one Codex goal);
  `litcodex loop checkpoint --status complete` hands off `update_goal({ status: "complete" })`, and
  `/goal clear` once the whole plan is done. The `<lit-loop-mode>` directive drives the agent to
  actually call these tools; `litgoal` still only binds `goals.json` (lit-loop owns `/goal`). Ported
  and adapted from the reference loop's `goal-status` / `codex-goal-instruction`.

## [0.2.0] - 2026-06-14

### Added
- **🔥 LITBURN** — every LitCodex skill now carries a mandatory activation banner: the instant a
  skill fires, it emits `🔥 LITBURN IGNITED · <skill-name> 🔥` as the first line of its response, so
  an active LitCodex skill is always visible at a glance. Enforced at the directive level across all
  20 skills (the same mechanism as the `🔥 <MODE> ENABLED 🔥` banners) and guarded by a per-skill test.

### Changed
- Brand polish: a fire/ember `cover.png` (generated by `generate_cover.py`) and restyled README
  files (centered cover, badges, callouts); GitHub About description + topics.

## [0.1.0] - 2026-06-14

### Added
- Initial LitCodex release: the `litcodex-ai` installer CLI, the bare `lit` UserPromptSubmit
  hook that activates lit-loop, and the durable `lit-loop` runtime that persists multi-goal
  orchestration state under `.litcodex/lit-loop`.
- Self-contained `litcodex install` flow for the Codex platform (marketplace, plugin, and hook
  registration) with `doctor`, `uninstall`, and `config migrate` routes.
- `litcodex loop <create|status|run|checkpoint|record-evidence|doctor|help>` subcommand surface.
- The **lit command family**: a single `UserPromptSubmit` hook routes four bounded trigger
  words to four modes — `lit`/`lit-loop` (execution loop), `litwork` (outcome-first work mode with
  manual-QA evidence + a verification gate + selectable subagent roles installed into
  `~/.codex/agents/`), `lit-plan` (approval-gated planning to `.litcodex/plans/`), and `litgoal`
  (goal binding into `.litcodex/lit-loop/goals.json`). Per-mode idempotency; mode switching allowed.
- A 🔥 HUD banner: every mode mandates `🔥 <MODE> ENABLED 🔥` as its first line,
  and the hook status message carries 🔥. (Codex has no persistent custom statusline.)
- `litcodex install` installs the six `litwork` subagent roles (`litcodex-*.toml`) into the Codex
  agents directory, backup-safe and idempotent; `litcodex uninstall` removes them; `litcodex doctor`
  reports their presence.
- **Full toolkit port** — the complete reference skill + component set, lit-branded and
  legacy-token-free:
  - 18 additional plugin-root skills (now 20 total), discoverable under `plugins/litcodex/skills/` —
    spanning debugging, frontend/UI-UX, git, programming, refactoring, code review, research,
    visual QA, project rules, and the `litcodex-doctor`/`-report-bug`/`-contribute-bug-fix` helpers.
  - Six hook components wired through the registry-validated aggregate `hooks.json`: `git-bash`
    (Windows git_bash reminder), `comment-checker` (edit-comment review; degrades gracefully without
    its external engine), `lsp` (post-edit diagnostics — inert placeholder until an LSP daemon is
    provided), a Stop/SubagentStop continuation hook (nudges resuming in-flight work), `rules`
    (project-rule injection across the session lifecycle), and `telemetry` (a deliberately inert
    **local no-op** stub — no network, no data collection).
- Release-metadata policy: single-source `VERSION`, the version-lockstep guard, and the
  release preflight checklist.
