# Screen snapshots

These pictures show what LitCodex prints while you install it, check it and start a task. They are documentation
artwork. Like the other files under `docs/assets/`, they stay out of the npm package and the installed plugin.

How each picture was made:

- `screen-install-questions`: a real `litcodex install` with Codex CLI 0.178 in a temporary home, run in an 80-column
  terminal with the round ends on. The picture stacks two moments: the first card, then the folded answers above the fourth card. The start
  banner and the second and third cards are cut. Each `…` marks a cut. It predates the separate effort cards, so its
  first card still lists every model with every effort.
- `screen-install-receipt`: the same install, also two moments: the step card while the plugin step runs, then the folded
  steps above the receipt card. The Settings rows of the receipt card and the extensions notice are cut.
- `screen-doctor`: a real `litcodex doctor` run in that home after the install. The start banner, the rows about model
  routes, concurrency and updates, the warnings that a home without a Codex sign-in produces and the status-line
  suggestion are left out.
- `screen-lit-ignited`: a real Codex CLI 0.178 session with the LitCodex hooks, run in a temporary home and project with
  a local stand-in for the model. The picture keeps each prompt and the hook lines, including the workflow map under
  the lit-loop mark and each route's turn-done line, and cuts the startup banner, the folder-trust and hook-review
  screens and the model's reply.
- `screen-loop`: the real `litcodex loop` commands in an empty project. The long commands are split with backslashes to
  fit, and the output of the second evidence command is cut.

The demo film in the README, `../demo.webp` (`../demo-ko.webp` on the Korean page), is a silent 20-second loop of one
LitCodex request in a small Node project shown as `~/greet`. The LIT footer under the prompt is drawn by the product's own
footer code, and the hook lines and the `litcodex loop` lines are real output; the Codex chat around them is redrawn. The
word `lit` turns LitCodex on, the hook names lit-loop, Codex pins one check, writes a test and sees `npm test` fail, fixes
`greet.js`, checks the CLI, records the evidence and the checkpoint, and the footer turns green with `done ✓`. The Korean
file has the same request with Korean lines; the footer itself stays in English.

Each picture comes in a dark and a light version. The terminal window is drawn around the captured text; the text
itself was not edited. The light version darkens any color that would be hard to read on a light window, the way a
terminal's minimum-contrast setting does. Lettering is set in MesloLGS NF Regular and Bold, licensed under the Apache License
2.0 ([notice](../MesloLGS-NF-LICENSE.txt)).
