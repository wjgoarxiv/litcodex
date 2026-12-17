# Minimum-first build decisions: the full gate

The always-on LitCodex build-decision rule sends a short form of this gate and names this file. Read it before
deciding whether and from what to build a new module, helper or dependency.

Before writing implementation code, work down these checks and stop at the first that cleanly fits:
(1) does this need to exist at all? skip it if not; (2) does the codebase already do it? reuse the existing path;
(3) the standard library? use it; (4) a native platform or framework feature? use it; (5) does an already-installed
dependency cover it cleanly? reuse it; (6) one clear line? write it; (7) only then the minimum code that genuinely
works, nothing speculative. Judge "minimum" over the whole task: logic needed at more than one call site is one small shared
helper. "Works" includes realistic error handling and the tests that prove the new behavior. Never trim input
validation at trust boundaries, data-loss/corruption handling, security controls, or accessibility to save lines.
Code stays compact because nothing speculative remains, not because correctness was sacrificed for brevity.

When the lit-code skill is loaded, follow its per-language rules for HOW to write code;
this rule governs WHETHER and FROM WHAT.
