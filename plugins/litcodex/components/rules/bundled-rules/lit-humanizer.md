---
description: Prose checks for reader-facing text the model is about to write. They never choose the skill for a task.
alwaysApply: true
---

For prose a reader sees (a document, README, report, slide text, release note, commit or PR text), check only text you add and keep voice, facts, numbers and uncertainty. The write guard runs on every file edit: it blocks drafting residue (label-only source lines, stacked caveats, model disclaimers, chatbot sign-offs) and warns on style. Pick the skill for the task from the task itself; do not open `lit-humanizer` first or as a warm-up. Full rule: `{rules-root}/references/lit-humanizer-rule.md`.
