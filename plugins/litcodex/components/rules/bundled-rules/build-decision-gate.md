---
description: Minimum-first build decisions for Codex
alwaysApply: true
---

Before writing implementation code, stop at the first check that fits: does this need to exist at all, or does the codebase already do it? Else use the standard library, a platform feature or an installed dependency, or write one clear line; only then the minimum code that works, with realistic error handling and tests. Never trim trust-boundary validation, data-integrity, security or accessibility checks. This rule governs WHETHER and FROM WHAT; lit-code governs HOW. Full gate: `{rules-root}/references/build-decision-gate.md`.
