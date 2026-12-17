// src/skill-cores.ts — the working core of each skill a bare-`lit` plan can name as a companion.
//
// A companion that is only named is easily skipped, so the plan carries the few steps
// that decide each one's outcome inline. The SKILL.md stays the source for depth; a core never replaces it. The
// wording is factual on purpose: out-of-band text written as orders can read like prompt injection. Each core
// stays within CORE_MAX_BYTES and the inlined set within CORES_MAX_BYTES (skill-plan-invoke.test.ts pins both).
/** The largest single core. */
export const CORE_MAX_BYTES = 900;
/** The largest inlined set of cores, all companions together. */
export const CORES_MAX_BYTES = 2400;
export const SKILL_CORES = Object.freeze({
    debugging: [
        "1. Reproduce the failure with the smallest shell command that shows it, and keep that command.",
        "2. Write down three or more causes that could explain it, each with the observation that tells them apart.",
        "3. Look at runtime values (a print, test output, a debugger) rather than reasoning from the source alone; drop the causes they rule out.",
        "4. A cause is confirmed when changing it turns the failure on and off.",
        "5. Add a test that fails before the fix, make the smallest fix, then rerun the reproduction and the nearby tests.",
        "6. Take out every print and temporary file added along the way.",
    ].join("\n"),
    refactor: [
        "1. Run the tests that cover the code before moving it; pin the current output with a characterization test when nothing does.",
        "2. Public names, signatures and outputs stay as they are; callers outside the change do not notice it.",
        "3. Move in small steps (extract, rename, inline) and rerun the same tests after each one.",
        "4. It is done when every test that passed before still passes and the diff changes structure only.",
    ].join("\n"),
    "review-work": [
        "1. Read the whole diff and the code around it before judging.",
        "2. Check five things: scope (only what was asked), tests and evidence, packaging, security, and whether the real surface works.",
        "3. Findings come first, most severe first, each with file:line, what goes wrong and when.",
        "4. A finding is real only when the failing input or state can be named; otherwise it is a question.",
        "5. Fixes follow the findings, and only when asked.",
    ].join("\n"),
    litresearch: [
        "1. Split the question into a few sub-questions and note which kind of source answers each (code, official docs, papers, web).",
        "2. Primary sources come first: official docs, source code at a pinned version, the paper itself.",
        "3. Follow each strong lead one step back to where it started; a claim seen only in a summary stays unverified.",
        "4. Claims that sources disagree on are checked before they are used.",
        "5. The answer leads with the recommendation, then the evidence, with a link or file:line for each material claim.",
    ].join("\n"),
    "structural-search": [
        "1. Search by syntax (ast-grep patterns, language-server references) where a text search would also hit comments, strings or look-alikes.",
        "2. Start from one exact pattern, check a few hits by hand, then widen it.",
        "3. A rewrite is previewed before it is applied, and the tests run after.",
    ].join("\n"),
    "lit-humanizer": [
        "1. The writer's meaning, facts, numbers, names and stated uncertainty stay exactly as they are.",
        "2. Template scaffolding goes: status labels, stacked disclaimers, chatbot closers, filler transitions.",
        "3. Say what something is before its caveat, and give each caveat once.",
        "4. Keep the writer's register and language; read the result for rhythm.",
    ].join("\n"),
    "lit-crucible": [
        "1. Before planning, restate the goal, scope, non-goals and the evidence that would prove it done.",
        "2. Look for the risks a first plan misses: data loss, hidden coupling, compatibility, rollback, security.",
        "3. For each risk, name the check that would catch it (a test, a dry run, a backup).",
        "4. Keep only constraints backed by a file, a command or the user's words, and carry them into the plan.",
    ].join("\n"),
});
/** The ids among `ids` that have a core, in order. */
export function coredIds(ids) {
    return ids.filter((id) => Object.hasOwn(SKILL_CORES, id));
}
/** The inlined cores for a plan's companions, in plan order, within the total byte budget. */
export function coresFor(ids) {
    const out = [];
    let used = 0;
    for (const id of coredIds(ids)) {
        const block = `Core of ${id}:\n${SKILL_CORES[id]}`;
        const size = Buffer.byteLength(block, "utf8");
        if (used + size > CORES_MAX_BYTES)
            break;
        out.push(block);
        used += size;
    }
    return out;
}
