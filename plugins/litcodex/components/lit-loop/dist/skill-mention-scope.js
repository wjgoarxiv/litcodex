import { renamedSkillId } from "./skill-renames.js";
const LITCODEX_PLUGIN_NAME = "litcodex";
const CODEX_SKILL_MENTION_PATTERN = /\$([A-Za-z0-9_-]+):([A-Za-z0-9_-]+)/gu;
/** `/$litcodex:<name>` at the very start, as a menu that opens with `/` writes the skill picked in it. */
const PICKED_SKILL = /^\/(?=\$litcodex:(?!start-work(?:\s|$))[a-z0-9-]+(?:\s|$))/u;
/**
 * The prompt without the slash a menu put before the skill it names; Codex loads the skill either way. `start-work`
 * keeps its slash: that form is no typed start, which is the user's consent to the run.
 */
export function withoutPickedSlash(prompt) {
    return prompt.replace(PICKED_SKILL, "");
}
export function isCodexSkillMentionToken(prompt, tokenIndex) {
    let start = tokenIndex;
    while (start > 0 && !/\s/u.test(prompt[start - 1] ?? "")) {
        start -= 1;
    }
    let end = tokenIndex;
    while (end < prompt.length && !/\s/u.test(prompt[end] ?? "")) {
        end += 1;
    }
    const mention = prompt.slice(start, end);
    // The mention may stand in quotes or brackets: `"$litcodex:lit-team"`, `($litcodex:lit-team)`.
    const dollar = mention.indexOf("$");
    return dollar !== -1 && mention.includes(":") && tokenIndex > start + dollar;
}
const QUOTED_SPAN = /"[^"\n]*"|“[^”\n]*”|‘[^’\n]*’|「[^」\n]*」|『[^』\n]*』|«[^»\n]*»|\([^)\n]*\)|\[[^\]\n]*\](?!\()|(?<![\p{L}\p{N}])'[^'\n]*'/gu;
/**
 * The text with every mention inside quotes or brackets blanked at the same length: talked about, not called. A link on
 * the name, `[$litcodex:lit-plan](path)`, stays a call.
 */
export function maskQuotedMentions(text) {
    return text.replace(QUOTED_SPAN, (span) => span.replace(CODEX_SKILL_MENTION_PATTERN, (mention) => " ".repeat(mention.length)));
}
export function litcodexSkillMentions(text) {
    return [...text.matchAll(CODEX_SKILL_MENTION_PATTERN)]
        .filter(({ 1: plugin, index }) => plugin === LITCODEX_PLUGIN_NAME && !/[^\s([]/u.test(text[index - 1] ?? ""))
        .map((match) => ({ name: match[2] ?? "", index: match.index }));
}
/** The skill named right after the `lit` at `tokenIndex`: `lit $litcodex:<skill> …`. */
export function skillNameRightAfterLit(text, tokenIndex) {
    const next = litcodexSkillMentions(text).find(({ index }) => index > tokenIndex);
    return next !== undefined && /^lit\s+\[?$/iu.test(text.slice(tokenIndex, next.index)) ? next.name : null;
}
export function scopedTokenForBareLit(prompt, tokenIndex) {
    if (suppressesBareLitAfterCodexSkillMention(prompt, tokenIndex))
        return null;
    const skillName = nearestLitcodexSkillNameBefore(prompt, tokenIndex) ?? skillNameRightAfterLit(prompt, tokenIndex);
    // A run starts only from a prompt that opens with its own command.
    return skillName === null || skillName === "start-work" ? null : tokenForSkillName(skillName);
}
export function suppressesBareLitAfterCodexSkillMention(prompt, tokenIndex) {
    return nearestLitcodexSkillNameBefore(prompt, tokenIndex) === "start-work";
}
function nearestLitcodexSkillNameBefore(prompt, tokenIndex) {
    let scopedSkillName = null;
    for (const match of prompt.slice(0, tokenIndex).matchAll(CODEX_SKILL_MENTION_PATTERN)) {
        const pluginName = match[1]?.toLowerCase();
        const skillName = match[2]?.toLowerCase();
        if (pluginName !== LITCODEX_PLUGIN_NAME || skillName === undefined) {
            continue;
        }
        if (tokenForSkillName(skillName) !== null) {
            scopedSkillName = skillName;
        }
    }
    return scopedSkillName;
}
function tokenForSkillName(skillName) {
    switch (renamedSkillId(skillName) ?? skillName) {
        case "lit-loop":
            return "lit-loop";
        case "lit-plan":
            return "lit-plan";
        case "litwork":
            return "litwork";
        case "litgoal":
            return "litgoal";
        case "litresearch":
            return "litresearch";
        case "lit-comprehend":
            return "lit-comprehend";
        case "lit-brainstorm":
            return "lit-brainstorm";
        case "lit-schematic":
            return "lit-schematic";
        case "lit-hijack":
            return "lit-hijack";
        case "lit-crucible":
            return "lit-crucible";
        case "lit-init":
            return "lit-init";
        case "deep-interview":
            return "deep-interview";
        case "start-work":
            return "start-work";
        case "review-work":
            return "review-work";
        default:
            return null;
    }
}
