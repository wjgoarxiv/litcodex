// src/hook-cli.ts — M06 process adapter (A2 §2.4, A3 addendum A3/A4).
//
// The ONLY module that touches process streams + exit codes for the hook route. Reads stdin to a
// UTF-8 string defensively, then BOM-strip → empty-check → JSON.parse (in that exact order, A3 A4),
// hands the parsed value to the pure engine, and writes the decision. Exit map: any structurally
// valid event → 0 (no-op writes zero bytes); unparseable or oversized stdin → 2 with a
// machine-readable LitHookError JSON line on stderr. NEVER calls process.exit (the dispatcher does)
// and NEVER throws.
import { isAbsolute } from "node:path";
import { Writable } from "node:stream";
import { adhdSuggestion } from "./adhd-suggest.js";
import { claimMovedHandoff, claimReloadContext, evaluateAutoHandoffStop, recordCompaction, takeReloadContext, } from "./auto-handoff.js";
import { applyAutoHandoffRoute, clearManagedCompactionWhenOff, parseAutoHandoffRoute, } from "./auto-handoff-settings.js";
import { planWaits } from "./card-status.js";
import { applyPreToolUseCreateGoalGuard, isLitUserPromptSubmitInput, runUserPromptSubmitHook } from "./codex-hook.js";
import { hookJson } from "./control-chars.js";
import { crucibleJudgement } from "./crucible-mode.js";
import { buildFinishNotice } from "./finish-notice.js";
import { plainGuide } from "./goal-guide.js";
import { closeOwnedGoal, detectCheck, goalCancelContext, goalQuestionOpen, liveConsent, normalizeGoalObjective, noteClosingQuestion, ownedGoal, planAnswer, proposeLoopGoal, startAnswers, sweepGoalState, } from "./goal-pipeline.js";
import { wrapped } from "./hud.js";
import { startIconFontInstall } from "./icon-font-start.js";
import { auditEditRefusal, recordInterfaceMode } from "./interface-mode.js";
import { inviteMessage, invitePrompt, recordInvite, SHARE_LINE } from "./invite.js";
import { laneScope, subagentEvent, toolLaneEvents } from "./lane-events.js";
import { recordLaneEvent } from "./lane-state.js";
import { closingQuestion, codexHomeFrom, detectWaitReason, endLiveStep, readLiveStep, recordLiveStepEnd, recordLiveStepStart, recordTurnStart, writeThreadPointer, } from "./live-step.js";
import { evaluateAutoloopStop, notePause } from "./loop-guards.js";
import { nowOutput } from "./now-route.js";
import { newestPlanNotice } from "./plan-notice.js";
import { evaluatePlanPersistence, formatStopBlockOutput, holdLitPlanGate, rearmLitPlanIfSatisfied, recordLitPlanActivation, } from "./plan-persistence.js";
import { recordPlanApproval } from "./plan-start-consent.js";
import { takePrecompactNote, writePrecompactNote } from "./precompact-note.js";
import { isPruneRoute, pruneContext } from "./prune.js";
import { earnedChecksNote, evaluateQualityStop, qualitySettings, recordQualityToolUse } from "./quality-gates.js";
import { clearActiveRoute, isBareLit, isLitContinue, readActiveRoute, readResumeWork, recordActiveRoute, } from "./reentry.js";
import { goWithNothingWaiting, isBoundaryAnswer, isGoPrompt, takeGo } from "./rewind-go.js";
import { completedFor, outcomeFor, recordRunEnd } from "./run-end.js";
import { SAFE_WIDTH, workflowCard } from "./screen-card.js";
import { readScreenSettings } from "./screen-settings.js";
import { screenLook } from "./screen-status.js";
import { sweepSessionState } from "./session-archive.js";
import { recordLiveness } from "./session-liveness.js";
import { standingWait } from "./session-work.js";
import { withoutPickedSlash } from "./skill-mention-scope.js";
import { installedExtensions } from "./skill-plan.js";
import { evaluateSkillPlanStop, evaluateSkillPlanWrite, recordSkillPlan } from "./skill-plan-stop.js";
import { applyPromptToStack, frameToResume } from "./stack-hook.js";
import { recordSuggestion, suggestionDecision } from "./suggest.js";
import { takeSunsetHint } from "./sunset-settings.js";
import { recordTernHelpers, recordTernHelperTool, recordTernPane, recordTernTool } from "./tern-pane.js";
import { maskMarkdownCode, maskProductMentions } from "./trigger.js";
import { checkedTurn, continuingWork, recordWorkflowTurn, runOrGoalActive, workflowStopLine, workflowTurn, } from "./workflow-map.js";
/** Hard cap on stdin to bound memory / ReDoS exposure inside the 5 s Codex hook budget. 8 MB. */
export const MAX_STDIN_BYTES = 8_000_000;
const INVALID_JSON_MESSAGE = "lit hook: stdin was not valid JSON";
const TOO_LARGE_MESSAGE = `lit hook: stdin exceeded ${MAX_STDIN_BYTES} bytes`;
function errorLine(code, message) {
    const payload = { ok: false, error: { code, message } };
    return `${JSON.stringify(payload)}\n`;
}
/**
 * Read stdin to completion, enforcing MAX_STDIN_BYTES per chunk on the raw byte total BEFORE any
 * decode (A3 A3). Resolves the decoded UTF-8 string, or `null` if the cap was exceeded (in which
 * case the stream is destroyed and no decode/parse is attempted on the over-limit buffer).
 */
function readStdin(stdin) {
    return new Promise((resolve) => {
        const chunks = [];
        let total = 0;
        let settled = false;
        const finish = (value) => {
            if (settled) {
                return;
            }
            settled = true;
            resolve(value);
        };
        stdin.on("data", (chunk) => {
            const buf = typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk;
            total += buf.length;
            if (total > MAX_STDIN_BYTES) {
                // Stop reading and abandon the over-limit buffer without decoding/parsing it.
                stdin.pause();
                const destroy = stdin.destroy;
                if (typeof destroy === "function") {
                    destroy.call(stdin);
                }
                finish(null);
                return;
            }
            chunks.push(buf);
        });
        stdin.on("end", () => {
            finish(Buffer.concat(chunks).toString("utf8"));
        });
        stdin.on("error", () => {
            // Treat a stream error like end-of-input over what we collected; the parse step decides.
            finish(Buffer.concat(chunks).toString("utf8"));
        });
        stdin.on("close", () => {
            finish(Buffer.concat(chunks).toString("utf8"));
        });
    });
}
/**
 * Stream-driven entry point. Resolves exactly one exit code (0 or 2); NEVER calls process.exit and
 * NEVER throws. Writes the camelCase activation line to stdout (empty on no-op), or a LitHookError
 * line to stderr on malformed / oversized stdin.
 */
/** The host's turn id of a prompt, when it sent one. */
function turnIdOf(input) {
    const turn = isRecord(input) ? input["turn_id"] : undefined;
    return typeof turn === "string" && turn !== "" ? turn : undefined;
}
export async function runUserPromptSubmitHookCli(stdin, stdout, stderr, repoRoot = process.cwd(), auto = {}) {
    const event = await readHookEvent(stdin, stderr);
    if (event.exit !== null)
        return event.exit;
    const code = answerPrompt(event.parsed, stdout, repoRoot, auto);
    recordTernPane(event.parsed, auto.env ?? process.env, auto.now);
    return code;
}
function answerPrompt(parsed, stdout, repoRoot, auto) {
    const route = autoHandoffRouteOutput(parsed, repoRoot, auto);
    if (route !== "") {
        stdout.write(hookJson(route));
        return 0;
    }
    // Two whole prompts answered before any run state is touched: `lit invite …` records the inviter and never
    // reaches the model; `lit prune` gives the model a read-only report to show.
    if (isLitUserPromptSubmitInput(parsed)) {
        const invite = invitePrompt(parsed.prompt);
        if (invite !== null) {
            const env = auto.env ?? process.env;
            const reason = invite.id === null ? SHARE_LINE : inviteMessage(recordInvite(invite.id, env));
            stdout.write(hookJson(`${JSON.stringify({ decision: "block", reason })}\n`));
            return 0;
        }
        if (isPruneRoute(parsed.prompt)) {
            const context = pruneContext(hookCwd(parsed, repoRoot), auto.env ?? process.env);
            stdout.write(hookJson(withReloadContext("", context) ?? ""));
            return 0;
        }
    }
    clearManagedCompactionWhenOff(hookCwd(parsed, repoRoot), auto.env ?? process.env);
    // The start-work run words (`lit approve`, `lit approve x`, `lit deny`, `lit clear`, `lit skip-row`, `lit pause`, `lit resume`,
    // `lit cancel`) belong to the lifecycle hook, so this one stays out.
    // `yes` / `edit` / `no` right after lit-plan's goal question answer it (S4); `lit cancel` also hands the user
    // the `/goal clear` line for a goal LitCodex armed.
    let planNote = null;
    if (isLitUserPromptSubmitInput(parsed)) {
        const cwd = hookCwd(parsed, repoRoot);
        // Any prompt in a LIT thread ends the wait, an answer this hook handles itself included.
        const live = hookSessionScope(parsed, repoRoot);
        if (live !== null && workflowTurn(live.cwd, live.sessionId) !== null) {
            recordTurnStart(live.cwd, live.sessionId, auto.now);
        }
        // `lit now` and the plain questions behind it only read, so they end here, before anything that would take the
        // prompt for an answer, a new task or the end of a waiting question.
        const status = isSubagent(parsed)
            ? null
            : nowOutput(parsed.prompt, parsed.transcript_path ?? null, auto.env ?? process.env);
        if (status !== null) {
            stdout.write(hookJson(withAutoHandoffReload(status, parsed, repoRoot, auto)));
            return 0;
        }
        // An interface audit prompt makes this turn read-only; any other prompt clears that (X16).
        if (live !== null)
            recordInterfaceMode(live.cwd, live.sessionId, parsed.prompt);
        // A whole-prompt pause word lets this turn end without the lit-loop autoloop sending it back.
        const promptTurn = parsed["turn_id"];
        if (live !== null && typeof promptTurn === "string")
            notePause(live.cwd, live.sessionId, promptTurn, parsed.prompt);
        if (isBoundaryAnswer(parsed.prompt)) {
            const cancel = /cancel|취소/u.test(parsed.prompt) ? goalCancelContext(cwd) : null;
            if (cancel !== null) {
                stdout.write(hookJson(withReloadContext("", cancel) ?? ""));
                return 0;
            }
        }
        else {
            const answer = planAnswer({
                cwd,
                prompt: parsed.prompt,
                sessionId: hookSessionScope(parsed, repoRoot)?.sessionId ?? null,
                now: auto.now ?? Date.now(),
            });
            if (answer !== null && answer.start === null) {
                stdout.write(hookJson(withReloadContext("", answer.context) ?? ""));
                return 0;
            }
            // R1: `yes` (or `go`) starts the plan through the same start-work route as typing `start-work <slug>`, in the
            // project folder that held the question when it came from a nested folder.
            if (answer !== null && answer.start !== null) {
                parsed = {
                    ...parsed,
                    prompt: answer.start,
                    ...(answer.cwd === undefined ? {} : { cwd: answer.cwd }),
                };
                planNote = answer.context;
                const settled = recordPlanApproval(answer.start, hookCwd(parsed, repoRoot), hookSessionScope(parsed, repoRoot)?.sessionId ?? null, auto.env ?? process.env, { turnId: turnIdOf(parsed) });
                if (settled !== null)
                    planNote = `${planNote} ${settled}`;
            }
        }
    }
    if (isLitUserPromptSubmitInput(parsed) && isBoundaryAnswer(parsed.prompt))
        return 0;
    // `go` after a lit-adhd brief runs the one step the brief named, as if the user had typed that step.
    let goNote = planNote;
    if (isLitUserPromptSubmitInput(parsed) && isGoPrompt(parsed.prompt)) {
        const scope = hookSessionScope(parsed, repoRoot);
        const go = scope === null ? null : takeGo(scope.cwd, scope.sessionId, auto.now ?? Date.now());
        if (go?.kind === "hint") {
            stdout.write(hookJson(withReloadContext("", go.text) ?? ""));
            return 0;
        }
        if (go?.kind === "run") {
            parsed = { ...parsed, prompt: go.prompt };
            goNote = go.note;
            // `go` after a brief that starts another plan is the user starting it: a finished run is recorded as such first.
            const settled = recordPlanApproval(go.prompt, hookCwd(parsed, repoRoot), scope?.sessionId ?? null, auto.env ?? process.env, { turnId: turnIdOf(parsed), settleOnly: true });
            if (settled !== null)
                goNote = `${goNote} ${settled}`;
        }
        // Nothing waited for this `go`: no plan question of this session and no brief. It starts nothing.
        if (go === null && scope !== null) {
            const hint = withReloadContext("", goWithNothingWaiting(scope.cwd, scope.sessionId)) ?? "";
            stdout.write(hookJson(withAutoHandoffReload(hint, parsed, repoRoot, auto)));
            return 0;
        }
    }
    const pointer = hookSessionScope(parsed, repoRoot);
    const savedRoute = pointer === null ? null : readActiveRoute(pointer.cwd, pointer.sessionId);
    // An active lit-plan owns the persistence gate, so `lit continue` stays inside it rather than leaving it armed.
    const litContinue = pointer !== null &&
        savedRoute !== "lit-plan" &&
        isLitUserPromptSubmitInput(parsed) &&
        isLitContinue(parsed.prompt);
    // `lit continue` over a side discipline returns to the paused spine, at the stage and count it left.
    const spine = litContinue ? frameToResume(pointer.cwd, pointer.sessionId) : null;
    const decision = runUserPromptSubmitHook(parsed, () => {
        const saved = savedRoute;
        return {
            active: spine !== null && saved !== null ? spine.skill : saved,
            resume: pointer === null ? null : readResumeWork(pointer.cwd, pointer.sessionId),
            frame: spine === null
                ? null
                : {
                    skill: spine.skill ?? "work",
                    stage: spine.stage,
                    ...(spine.n === undefined ? {} : { n: spine.n }),
                    ...(spine.total === undefined ? {} : { total: spine.total }),
                },
        };
    }, 
    // lit-crucible on a plan or a run that exists judges it from the records of this session and project.
    (prompt) => crucibleJudgement({
        prompt,
        cwd: hookCwd(parsed, repoRoot),
        sessionId: pointer?.sessionId ?? null,
        now: auto.now ?? Date.now(),
    }));
    // A lit-crucible judgement of a plan or a run is no workflow of its own: the work under it keeps its saved route.
    if (pointer !== null && decision.kind === "inject" && decision.judged !== true) {
        recordActiveRoute(pointer.cwd, pointer.sessionId, spine?.skill ?? decision.mode);
    }
    if (decision.kind === "inject" && decision.mode === "start-work" && isLitUserPromptSubmitInput(parsed)) {
        startAnswers(hookCwd(parsed, repoRoot), parsed.prompt, pointer?.sessionId);
    }
    if (pointer !== null && isLitUserPromptSubmitInput(parsed) && (litContinue || decision.kind !== "noop")) {
        applyPromptToStack(pointer.cwd, pointer.sessionId, parsed.prompt, {
            continued: litContinue,
            mode: decision.kind === "noop" || (decision.kind === "inject" && decision.judged) ? null : decision.mode,
        }, auto.now === undefined ? undefined : new Date(auto.now));
    }
    // Only a LIT thread gets a pointer: this prompt ignites LIT, or an earlier one already did.
    if (pointer !== null && (decision.kind !== "noop" || workflowTurn(pointer.cwd, pointer.sessionId) !== null)) {
        writeThreadPointer(auto.env ?? process.env, pointer.sessionId, pointer.cwd, auto.now);
        recordTurnStart(pointer.cwd, pointer.sessionId, auto.now);
    }
    // A judging turn sets an older unsaved lit-plan aside, through the plain answers that follow it ("plans/a.md",
    // "apply"); the next `lit` prompt that judges nothing restores it.
    if (isLitUserPromptSubmitInput(parsed)) {
        const judged = decision.kind === "inject" && decision.judged === true;
        const scope = hookSessionScope(parsed, repoRoot);
        if (scope !== null && (judged || /^\s*[$/]?(?:litcodex:)?lit\b/iu.test(parsed.prompt)))
            holdLitPlanGate(scope.cwd, scope.sessionId, judged);
    }
    // A continued lit-plan keeps its persistence gate as it is. A fresh activation arms it again, and so does an
    // explicit `lit plan …` once the previous plan was saved (a bare `lit` carries on and never re-arms).
    if (decision.kind === "inject" && decision.mode === "lit-plan") {
        const scope = hookSessionScope(parsed, repoRoot);
        if (scope !== null) {
            if (decision.entry !== "continue")
                recordLitPlanActivation(scope.cwd, scope.sessionId);
            else if (isLitUserPromptSubmitInput(parsed) && !isBareLit(parsed.prompt))
                rearmLitPlanIfSatisfied(scope.cwd, scope.sessionId);
        }
    }
    // A bare-`lit` prompt's plan (or its absence) replaces the session's stored plan; other prompts leave it to carry.
    if (decision.kind === "inject" && decision.planned !== undefined) {
        const scope = hookSessionScope(parsed, repoRoot);
        if (scope !== null)
            recordSkillPlan(scope.cwd, scope.sessionId, decision.planned);
    }
    const env = auto.env ?? process.env;
    const own = decision.kind === "inject"
        ? withCardOffer(withWorkflowMap(withLoopGoal(decision, parsed, hookCwd(parsed, repoRoot), auto.now ?? Date.now()), parsed, decision.mode, env), pointer, auto, decision.entry === "continue")
        : decision.kind === "show"
            ? withWorkflowMap(decision.stdout, parsed, decision.mode, env, decision.unchecked)
            : "";
    const hint = own !== "" && !(decision.kind === "inject" && decision.entry === "continue") ? withSunsetHint(own, env) : own;
    const noted = goNote === null || hint === "" ? hint : (withReloadContext(hint, goNote) ?? hint);
    const output = withAutoHandoffReload(noted, parsed, repoRoot, auto);
    if (output !== "")
        stdout.write(hookJson(output));
    else if (decision.kind === "noop" && isLitUserPromptSubmitInput(parsed)) {
        // A prompt without `lit` gets the suggestion tier: an installed extension the model may decline, or nothing.
        const suggestion = suggestionDecision(parsed.prompt, installedExtensions(env, hookCwd(parsed, repoRoot)));
        if (suggestion !== null) {
            stdout.write(hookJson(`${JSON.stringify({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: suggestion.context } })}\n`));
            const scope = hookSessionScope(parsed, repoRoot);
            if (scope !== null)
                recordSuggestion(scope.cwd, scope.sessionId, suggestion, auto.now);
        }
    }
    return 0;
}
/** `lit-handoff auto on|off|status` changes a setting and never reaches the model: the prompt is blocked with one plain reply. */
function autoHandoffRouteOutput(parsed, repoRoot, options) {
    if (!isLitUserPromptSubmitInput(parsed))
        return "";
    const route = parseAutoHandoffRoute(parsed.prompt);
    if (route === null)
        return "";
    const record = parsed;
    const cwd = typeof record["cwd"] === "string" && isAbsolute(record["cwd"]) ? record["cwd"] : repoRoot;
    const reason = applyAutoHandoffRoute(cwd, options.env ?? process.env, route);
    return `${JSON.stringify({ decision: "block", reason })}\n`;
}
/**
 * Put the handoff excerpt for a compaction between turns into this turn's output, claiming it once. The
 * claim is made only when the output is built, and it is given back when the text cannot be merged, so a
 * reload that never reached the model stays available for the next prompt.
 */
function withAutoHandoffReload(stdout, parsed, repoRoot, options) {
    const scope = hookSessionScope(parsed, repoRoot);
    if (scope === null)
        return stdout;
    const env = options.env ?? process.env;
    const claim = (isSubagent(parsed) ? null : claimMovedHandoff(scope.cwd, scope.sessionId, env)) ??
        claimReloadContext(scope.cwd, scope.sessionId, env, false, runOrGoalActive(scope.cwd, scope.sessionId));
    // A compaction between turns (`/compact`) has no SessionStart to carry the pre-compaction note, so it comes here once.
    const note = takePrecompactNote(scope.cwd, scope.sessionId, options.now ?? Date.now());
    if (claim === null && note === null)
        return stdout;
    const merged = withReloadContext(stdout, [claim?.text ?? null, note].filter((part) => part !== null).join("\n\n"));
    if (merged === null) {
        claim?.release();
        return stdout;
    }
    return merged;
}
/**
 * Add reload text to a UserPromptSubmit output that may already carry context, or carry only a visible
 * line; "" becomes a context-only output. Null when the output cannot be merged (it is not JSON).
 */
function withReloadContext(stdout, reload) {
    if (stdout === "") {
        return `${JSON.stringify({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: reload } })}\n`;
    }
    try {
        const output = JSON.parse(stdout);
        if (typeof output !== "object" || output === null || Array.isArray(output))
            return null;
        const specific = output.hookSpecificOutput ?? { hookEventName: "UserPromptSubmit" };
        specific.additionalContext = [specific.additionalContext, reload].filter(Boolean).join("\n\n");
        output.hookSpecificOutput = specific;
        return `${JSON.stringify(output)}\n`;
    }
    catch {
        return null;
    }
}
/** Run routes that get the lit-loop goal question; litgoal keeps its own binding and plans keep the plan question. */
const LOOP_GOAL_ROUTES = new Set(["lit-loop", "litwork"]);
// Short on purpose: the first activation's context is held to a byte budget. The full steps are in the lit-loop skill.
const LOOP_GOAL_FALLBACK = "Goal: after your RED check, lit-loop's `goal propose --loop` (none once done); never write a check for it or call `create_goal` first.";
/** The model-context line for a run whose goal question the hook already put in front of the user. */
const loopGoalContext = (line) => `Native goal: LitCodex has shown the user this goal question: ${line} Do not ask it again. Never call \`create_goal\` or type \`/goal\` yourself: the user's exact \`yes\` on a later prompt arms it and this hook then tells you to call \`create_goal\`.`;
/** Words that greet or thank and name no work. */
const GREETING = /^(?:hi|hello|hey|yo|hiya|good (?:morning|afternoon|evening)|thanks|thank you|thx|안녕(?:하세요|하십니까)?|하이|ㅎㅇ|고마워요?|감사합니다)(?:\s+there)?[\s,.!?~ㅎㅋ^]*$/iu;
/** The Stop line in plain words; a turn that asked something opens with whose turn it is. */
export function stopNote(line, waitReason) {
    const plain = line
        .replace(/^✨ /u, "")
        .replace(/^⏳ /u, "")
        .replace(/\b(tasks?|goals?) ✓/gu, "$1 done")
        .replace(" · continuing ▸ ", " · continuing with: ")
        .replace(" · next ▸ ", " · next: ");
    if (waitReason === null)
        return plain;
    const turn = waitReason === "blocked"
        ? "blocked · needs your help above"
        : waitReason === "rows"
            ? "your turn · every row left is blocked"
            : "your turn · answer the question above";
    return plain.startsWith("turn done") ? plain.replace("turn done", turn) : `${turn} · ${plain}`;
}
/**
 * The text after the run-route word as the objective: no leading route filler or skill-plan flags. When the word
 * ends the prompt (`fix the login button lit`), the text before it is the objective instead. A resume word
 * (`lit continue`), a greeting (`hi lit`) and a question about the word itself (`what does lit-loop do?`) name no objective.
 */
export function loopObjective(prompt) {
    const masked = maskProductMentions(maskMarkdownCode(prompt));
    const match = /(?:^|[^\p{L}\p{N}_])(?:lit-loop|litcodex|litwork|lit)(?![\p{L}\p{N}_-])\s*(.*)$/isu.exec(masked);
    if (match === null)
        return "";
    const before = normalizeGoalObjective(masked.slice(0, match.index));
    const tail = normalizeGoalObjective((match[1] ?? "").replace(/^(?:\+[\w-]+\s+)*(?:(?:loop|work)\b\s*)?/iu, ""));
    if (tail !== "" && GREETING.test(tail))
        return before;
    if (!/[\p{L}\p{N}]/u.test(tail))
        return GREETING.test(before) ? "" : before;
    if (/^(?:continue|resume|계속|이어서)[.!]?$/iu.test(tail))
        return "";
    if (before !== "" && /[?？]$/u.test(tail))
        return "";
    return tail;
}
/** A request that only reads (explain, review, research, plan, a question) changes nothing a check could prove. */
const READ_ONLY_REQUEST = /^(?:please\s+|can you\s+|could you\s+)?(?:explain|describe|summari[sz]e|review|research|investigate|analy[sz]e|compare|plan|outline|walk me through|tell me|show me how|what|why|how|who|where|which|when)\b|[?？]$|(?:설명|요약|리뷰|검토|조사|분석|비교|계획)(?:해|해줘|해 줘|해주세요|하라)?[.!]?$|(?:뭐야|뭔지|뭐지)[.!]?$/iu;
/** True when the objective only asks to understand or plan, so it gets no goal question. */
export function readOnlyRequest(objective) {
    return READ_ONLY_REQUEST.test(objective.trim());
}
/**
 * A run's first activation asks the goal question itself, shown to the user in the hook's systemMessage, when the
 * prompt names an objective, the project has a test command, and LitCodex owns or asks no goal yet. The check is
 * not run here. Without that, the run route learns it may propose one with its own check. A repeated
 * prompt (entry "continue"), a read-only request and every other route get nothing.
 */
function withLoopGoal(decision, parsed, cwd, now) {
    if (!LOOP_GOAL_ROUTES.has(decision.mode) || decision.entry === "continue" || !isLitUserPromptSubmitInput(parsed))
        return decision.stdout;
    try {
        const output = JSON.parse(decision.stdout);
        // The question is recorded only where this output can show it.
        const visible = isRecord(output) && typeof output["systemMessage"] === "string";
        const named = loopObjective(parsed.prompt);
        const objective = readOnlyRequest(named) ? "" : named;
        const check = objective === "" ? null : detectCheck(cwd);
        const open = ownedGoal(cwd) !== null || liveConsent(cwd, now) !== null;
        const sessionId = hookSessionScope(parsed, cwd)?.sessionId ?? null;
        const offer = check === null || open || !visible ? null : proposeLoopGoal({ cwd, check, objective, now, sessionId });
        const note = offer?.consent !== undefined
            ? loopGoalContext(offer.line)
            : open || objective === ""
                ? null
                : LOOP_GOAL_FALLBACK;
        if (note === null)
            return decision.stdout;
        if (offer?.consent !== undefined) {
            output["systemMessage"] = `${output["systemMessage"]}\n${inCard(`${offer.line}\n${plainGuide("loop")}`)}`;
        }
        const base = `${JSON.stringify(output)}\n`;
        return withContextAfterBanner(base, note) ?? withReloadContext(base, note) ?? decision.stdout;
    }
    catch {
        return decision.stdout;
    }
}
/** One line about the sunset footer under the first LIT activation that can show it; never again. */
function withSunsetHint(stdout, env) {
    try {
        const output = JSON.parse(stdout);
        if (!isRecord(output) || typeof output["systemMessage"] !== "string")
            return stdout;
        const line = takeSunsetHint(env);
        if (line === null)
            return stdout;
        output["systemMessage"] = `${output["systemMessage"]}\n${inCard(line)}`;
        return `${JSON.stringify(output)}\n`;
    }
    catch {
        return stdout;
    }
}
/** Lines under the card, broken where the card's own rows end: Codex wraps a longer one to the pane's left edge. */
function inCard(lines) {
    return lines
        .split("\n")
        .flatMap((line) => wrapped(line, SAFE_WIDTH))
        .join("\n");
}
/**
 * Add the LIT card (map and checklist) under the activation banner and remember the turn for the Stop
 * card. Only an event that names its own absolute `cwd` is mapped, so the card always describes the
 * session's repo.
 */
function withWorkflowMap(stdout, parsed, mode, env, unchecked = false) {
    if (!isRecord(parsed) || typeof parsed["cwd"] !== "string" || !isAbsolute(parsed["cwd"]))
        return stdout;
    const cwd = parsed["cwd"];
    const sessionId = typeof parsed["session_id"] === "string" && parsed["session_id"] !== "" ? parsed["session_id"] : null;
    try {
        if (sessionId !== null && typeof parsed["turn_id"] === "string") {
            recordWorkflowTurn(cwd, sessionId, parsed["turn_id"], mode, undefined, unchecked);
        }
        const card = workflowCard(cwd, sessionId, mode, "turn started", {
            ...screenLook(env),
            quietWhenEmpty: true,
            underBanner: true,
            repeats: "show",
        });
        if (card === null)
            return stdout;
        const output = JSON.parse(stdout);
        if (!isRecord(output) || typeof output["systemMessage"] !== "string")
            return stdout;
        output["systemMessage"] = `${output["systemMessage"]}\n${card}`;
        return `${JSON.stringify(output)}\n`;
    }
    catch {
        return stdout;
    }
}
/**
 * Asks the model to open the LIT card for this LIT turn, so the live card sits next to the newest turn
 * instead of scrolling away with the first one. In the terminal `codex` the same tool returns the map as text.
 */
export const CARD_OFFER_CONTEXT = "LIT card: if the `lit_card` tool (litcodex MCP server) is available, call the `lit_card` tool once now, with no arguments; it updates by itself, so do not call it again in this turn.";
/** The card request for a continued discipline: the model already read the full one when it was activated. */
export const CARD_OFFER_CONTINUE_CONTEXT = "LIT card: if the `lit_card` tool is available, call it once now with no arguments; it updates by itself.";
/**
 * Add the card request to every LIT activation, right under the banner line so it stays inside the part
 * of the context Codex always shows, and remember when it was last made.
 */
function withCardOffer(stdout, scope, auto, continued = false) {
    if (scope === null || stdout === "")
        return stdout;
    const offer = continued ? CARD_OFFER_CONTINUE_CONTEXT : CARD_OFFER_CONTEXT;
    const merged = withContextAfterBanner(stdout, offer) ?? withReloadContext(stdout, offer);
    if (merged === null)
        return stdout;
    writeThreadPointer(auto.env ?? process.env, scope.sessionId, scope.cwd, auto.now, { cardOffered: true });
    return merged;
}
/** Insert a line after the context's `LIT IGNITED` banner line; null when there is no banner to anchor on. */
function withContextAfterBanner(stdout, text) {
    try {
        const output = JSON.parse(stdout);
        const context = output?.hookSpecificOutput?.additionalContext;
        if (output === null || typeof context !== "string")
            return null;
        const banner = /^.*LIT IGNITED · .*$/mu.exec(context);
        if (banner === null)
            return null;
        const end = banner.index + banner[0].length;
        output.hookSpecificOutput.additionalContext =
            `${context.slice(0, end)}\n${text}${context.slice(end)}`;
        return `${JSON.stringify(output)}\n`;
    }
    catch {
        return null;
    }
}
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
/** A subagent's hooks carry the root session id, so its Stop must not end the parent's turn card. */
function isSubagent(parsed) {
    return isRecord(parsed) && typeof parsed["agent_id"] === "string" && parsed["agent_id"] !== "";
}
/** Absolute `cwd` from a hook event, else the fallback root. */
function hookCwd(parsed, repoRoot) {
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
        return repoRoot;
    const cwd = parsed["cwd"];
    return typeof cwd === "string" && isAbsolute(cwd) ? cwd : repoRoot;
}
/** Read `{ session_id, cwd }` from a hook event; `cwd` falls back to `repoRoot` when absent or relative. */
function hookSessionScope(parsed, repoRoot) {
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
        return null;
    const record = parsed;
    const sessionId = record["session_id"];
    if (typeof sessionId !== "string" || sessionId.length === 0)
        return null;
    const cwd = record["cwd"];
    return { sessionId, cwd: typeof cwd === "string" && isAbsolute(cwd) ? cwd : repoRoot };
}
/** Enforce lit-plan persistence when a Stop hook event arrives. */
export async function runStopPlanPersistenceHookCli(stdin, stdout, stderr, repoRoot = process.cwd(), auto = {}) {
    const event = await readHookEvent(stdin, stderr);
    if (event.exit !== null)
        return event.exit;
    const code = answerStop(event.parsed, stdout, repoRoot, auto);
    recordTernPane(event.parsed, auto.env ?? process.env, auto.now);
    return code;
}
function answerStop(parsed, stdout, repoRoot, auto) {
    clearManagedCompactionWhenOff(hookCwd(parsed, repoRoot), auto.env ?? process.env);
    const scope = hookSessionScope(parsed, repoRoot);
    if (scope !== null) {
        // A subagent's Stop carries the parent's session id; the parent's turn is still running.
        if (isSubagent(parsed))
            return 0;
        // No tool runs once Stop fires: one whose PostToolUse never came (interrupted, or denied by another hook) is over.
        // The turn itself closes only below, after the guards that can send the model back to work.
        endLiveStep(scope.cwd, scope.sessionId, auto.now, false);
        const record = parsed;
        const lastMsg = typeof record["last_assistant_message"] === "string" ? record["last_assistant_message"] : null;
        // A goal question this session asked waits for its answer, whatever the model said last.
        const asked = goalQuestionOpen(scope.cwd, scope.sessionId, auto.now ?? Date.now());
        const question = closingQuestion(lastMsg) ?? (detectWaitReason(lastMsg) === "question" ? lastMsg : null);
        noteClosingQuestion(scope.cwd, scope.sessionId, lastMsg, question);
        // "What do I do?" does not answer the question before it: that one still waits.
        const standing = standingWait(typeof record["transcript_path"] === "string" ? record["transcript_path"] : null);
        const waiting = asked || question !== null || detectWaitReason(lastMsg) !== null || standing !== null;
        const persistence = evaluatePlanPersistence(scope.cwd, scope.sessionId, auto.now, waiting);
        if (persistence.decision === "block") {
            stdout.write(hookJson(formatStopBlockOutput(persistence.reason)));
            return 0;
        }
        const handoff = evaluateAutoHandoffStop({
            repoRoot: scope.cwd,
            sessionId: scope.sessionId,
            transcriptPath: typeof record["transcript_path"] === "string" ? record["transcript_path"] : null,
            stopHookActive: record["stop_hook_active"] === true,
            env: auto.env ?? process.env,
            ...(auto.now === undefined ? {} : { now: auto.now }),
            runActive: runOrGoalActive(scope.cwd, scope.sessionId),
        });
        if (handoff.decision === "block") {
            stdout.write(hookJson(formatStopBlockOutput(handoff.reason)));
            return 0;
        }
        const turnId = record["turn_id"];
        const stop = {
            stopHookActive: record["stop_hook_active"] === true,
            transcriptPath: typeof record["transcript_path"] === "string" ? record["transcript_path"] : null,
        };
        const stopLine = (next) => typeof turnId === "string" ? workflowStopLine(scope.cwd, scope.sessionId, turnId, { ...stop, next }) : null;
        const line = stopLine(true);
        // A turn that start-work carries on is not over and waits for nobody, whatever word began it.
        const continuing = typeof turnId === "string" && continuingWork(scope.cwd, scope.sessionId, turnId, stop) !== null;
        const replyWait = continuing ? null : (detectWaitReason(lastMsg) ?? (asked ? "question" : standing));
        // A plan whose open rows are all blocked waits for the user, also when the reply asks nothing.
        const mode = workflowTurn(scope.cwd, scope.sessionId)?.mode ?? null;
        const rowsWait = !continuing && mode !== null && planWaits(scope.cwd, scope.sessionId, mode);
        const waitReason = replyWait ?? (rowsWait ? "rows" : null);
        // Each skill the prompt planned is loaded or skipped before the turn ends (one block per plan).
        const unplanned = continuing
            ? null
            : evaluateSkillPlanStop({
                cwd: scope.cwd,
                sessionId: scope.sessionId,
                transcriptPath: stop.transcriptPath,
                stopHookActive: stop.stopHookActive,
                waiting: replyWait !== null,
                lastMessage: lastMsg,
                codexHome: codexHomeFrom(auto.env ?? process.env),
            });
        if (unplanned !== null) {
            stdout.write(hookJson(formatStopBlockOutput(unplanned)));
            return 0;
        }
        // The model's own last reply waits on the user (a pending goal question alone does not excuse the work checks).
        const replyWaits = detectWaitReason(lastMsg) !== null || standing !== null;
        const checked = checkedTurn(scope.cwd, scope.sessionId);
        // A lit-loop goal with open criteria sends the model back to the next one (capped); never while waiting.
        const autoloop = continuing || replyWaits
            ? null
            : evaluateAutoloopStop({
                cwd: scope.cwd,
                sessionId: scope.sessionId,
                turnId: typeof turnId === "string" ? turnId : null,
                mode: checked?.mode ?? null,
                now: auto.now ?? Date.now(),
            });
        if (autoloop !== null) {
            stdout.write(hookJson(formatStopBlockOutput(autoloop)));
            return 0;
        }
        // Receipt gate, verify nudge and interface probe: only a turn that ends without waiting on the user.
        const quality = continuing || replyWaits
            ? null
            : evaluateQualityStop({
                cwd: scope.cwd,
                sessionId: scope.sessionId,
                turnId: typeof turnId === "string" ? turnId : null,
                mode: checked?.mode ?? null,
                turnStartedAt: checked?.startedAt ?? null,
                lastMessage: lastMsg,
                codexHome: codexHomeFrom(auto.env ?? process.env),
                now: auto.now ?? Date.now(),
            });
        if (quality?.block != null) {
            stdout.write(hookJson(formatStopBlockOutput(quality.block)));
            return 0;
        }
        endLiveStep(scope.cwd, scope.sessionId, auto.now, !continuing, waitReason);
        const env = auto.env ?? process.env;
        if (workflowTurn(scope.cwd, scope.sessionId) !== null)
            recordLiveness(scope.cwd, scope.sessionId, "idle", auto.now);
        const turn = line === null ? null : workflowTurn(scope.cwd, scope.sessionId);
        const card = turn === null || line === null
            ? null
            : workflowCard(scope.cwd, scope.sessionId, turn.mode, (next) => stopNote((next && !rowsWait ? null : stopLine(false)) ?? line, waitReason), {
                ...screenLook(env),
                quietMap: true,
                waiting: waitReason !== null,
                ended: !continuing,
                repeats: "omit",
            });
        // The end of a LIT run: remember whether it reported, had nothing to report, or waits on the user.
        const opened = workflowTurn(scope.cwd, scope.sessionId);
        const outcome = opened === null || continuing ? null : outcomeFor(line, waitReason);
        if (opened !== null && outcome !== null) {
            recordRunEnd(scope.cwd, scope.sessionId, { mode: opened.mode, outcome }, auto.now);
        }
        // Codex puts its hook label before the first row and indents the rest, so the card reads on from it.
        const stopReason = quality?.stopReason ?? null;
        const notes = [...(quality?.notes ?? []), ...(stopReason === null ? [] : [stopReason])];
        const liveTurn = workflowTurn(scope.cwd, scope.sessionId);
        if (liveTurn !== null && !continuing) {
            const finish = buildFinishNotice({
                setting: readScreenSettings(env).notify,
                completed: completedFor(line, waitReason),
                title: liveTurn.mode,
                durationMs: (auto.now ?? Date.now()) - liveTurn.startedAt,
            });
            if (finish !== null)
                notes.unshift(finish.text);
        }
        const message = [...notes, ...(card === null ? [] : [card])].join("\n");
        if (message !== "") {
            const output = stopReason === null ? { systemMessage: message } : { continue: false, systemMessage: message, stopReason };
            stdout.write(hookJson(`${JSON.stringify(output)}\n`));
        }
    }
    return 0;
}
/** Parse a hook event from stdin the way every route here does; `exit` is set when the route must stop. */
async function readHookEvent(stdin, stderr) {
    const decoded = await readStdin(stdin);
    if (decoded === null) {
        stderr.write(errorLine("LIT_HOOK_STDIN_TOO_LARGE", TOO_LARGE_MESSAGE));
        return { exit: 2 };
    }
    let raw = decoded;
    if (raw.charCodeAt(0) === 0xfeff)
        raw = raw.slice(1);
    if (raw.trim().length === 0)
        return { exit: 0 };
    try {
        const parsed = JSON.parse(raw);
        if (isRecord(parsed) && typeof parsed["prompt"] === "string") {
            parsed["prompt"] = withoutPickedSlash(parsed["prompt"]);
        }
        return { exit: null, parsed };
    }
    catch {
        stderr.write(errorLine("LIT_HOOK_STDIN_INVALID_JSON", INVALID_JSON_MESSAGE));
        return { exit: 2 };
    }
}
/** SessionStart: after a compaction inside a turn, or in another folder, bring this session's fresh handoff back once. */
export async function runSessionStartHookCli(stdin, stdout, stderr, repoRoot = process.cwd(), auto = {}) {
    const event = await readHookEvent(stdin, stderr);
    if (event.exit !== null)
        return event.exit;
    clearManagedCompactionWhenOff(hookCwd(event.parsed, repoRoot), auto.env ?? process.env);
    sweepGoalState(hookCwd(event.parsed, repoRoot), auto.now ?? Date.now());
    const sweepScope = hookSessionScope(event.parsed, repoRoot);
    sweepSessionState(sweepScope?.cwd ?? hookCwd(event.parsed, repoRoot), sweepScope?.sessionId ?? null, auto.now ?? Date.now());
    recordTernPane(event.parsed, auto.env ?? process.env, auto.now);
    const record = event.parsed;
    if (typeof record === "object" &&
        record !== null &&
        (record["source"] === "startup" || record["source"] === "resume")) {
        // The font look is one file read once a day and one detached start; it never waits for the download.
        if (auto.iconFont !== undefined)
            startIconFontInstall({ ...auto.iconFont, env: auto.env ?? process.env, now: auto.now ?? Date.now() });
        const opened = hookSessionScope(record, repoRoot);
        const offer = opened === null ? null : adhdSuggestion(opened.cwd, opened.sessionId);
        // The newest open plan, found from a nested folder too, unless this session already runs a plan (X23).
        const planNotice = opened === null || isSubagent(record) ? null : newestPlanNotice(opened.cwd, opened.sessionId);
        const moved = opened === null || isSubagent(record)
            ? null
            : claimMovedHandoff(opened.cwd, opened.sessionId, auto.env ?? process.env);
        const context = [moved?.text ?? null, offer, planNotice]
            .filter((part) => part !== null)
            .join("\n\n");
        if (context !== "") {
            stdout.write(hookJson(`${JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: context } })}\n`));
        }
        return 0;
    }
    if (typeof record !== "object" || record === null || record["source"] !== "compact")
        return 0;
    // A helper's hooks carry the root session id; its compaction is not the main session's, so nothing reloads (M05).
    if (isSubagent(record))
        return 0;
    const scope = hookSessionScope(record, repoRoot);
    if (scope === null)
        return 0;
    const env = auto.env ?? process.env;
    const handoff = claimMovedHandoff(scope.cwd, scope.sessionId, env)?.text ??
        takeReloadContext(scope.cwd, scope.sessionId, env, true, runOrGoalActive(scope.cwd, scope.sessionId));
    const note = takePrecompactNote(scope.cwd, scope.sessionId, auto.now ?? Date.now());
    const reload = [handoff, note].filter((part) => part !== null).join("\n\n") || null;
    if (reload !== null) {
        stdout.write(hookJson(`${JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: reload } })}\n`));
    }
    return 0;
}
/**
 * PreCompact (manual or auto): write this session's pre-compaction note (plan, current row, working tree). A helper's
 * compaction writes nothing (M05). Writes nothing to stdout and never blocks the compaction.
 */
export async function runPreCompactHookCli(stdin, _stdout, stderr, repoRoot = process.cwd(), auto = {}) {
    const event = await readHookEvent(stdin, stderr);
    if (event.exit !== null)
        return event.exit;
    if (isSubagent(event.parsed))
        return 0;
    const scope = hookSessionScope(event.parsed, repoRoot);
    if (scope !== null)
        writePrecompactNote(scope.cwd, scope.sessionId, auto.now ?? Date.now());
    return 0;
}
/** PostCompact: remember that a session that saved a handoff has now been compacted. Writes nothing to stdout. */
export async function runPostCompactHookCli(stdin, _stdout, stderr, repoRoot = process.cwd(), auto = {}) {
    const event = await readHookEvent(stdin, stderr);
    if (event.exit !== null)
        return event.exit;
    clearManagedCompactionWhenOff(hookCwd(event.parsed, repoRoot), auto.env ?? process.env);
    // A helper's compaction is not recorded as the main session's (M05).
    const scope = isSubagent(event.parsed) ? null : hookSessionScope(event.parsed, repoRoot);
    if (scope !== null) {
        recordCompaction(scope.cwd, scope.sessionId);
        // The activation text may be gone from the model's context, so the next lit prompt sends it in full.
        clearActiveRoute(scope.cwd, scope.sessionId);
    }
    return 0;
}
export async function runPreToolUseCreateGoalGuardCli(stdin, stdout, stderr) {
    const decoded = await readStdin(stdin);
    if (decoded === null) {
        stderr.write(errorLine("LIT_HOOK_STDIN_TOO_LARGE", TOO_LARGE_MESSAGE));
        return 2;
    }
    let raw = decoded;
    if (raw.charCodeAt(0) === 0xfeff) {
        raw = raw.slice(1);
    }
    if (raw.trim().length === 0) {
        return 0;
    }
    let parsed;
    try {
        parsed = JSON.parse(raw);
    }
    catch {
        stderr.write(errorLine("LIT_HOOK_STDIN_INVALID_JSON", INVALID_JSON_MESSAGE));
        return 2;
    }
    const decision = applyPreToolUseCreateGoalGuard(parsed);
    if (decision.kind === "deny") {
        stdout.write(hookJson(decision.stdout));
    }
    return 0;
}
/** The card's own tools: opening or polling the card is not a step of the work. */
const OWN_CARD_TOOL = /^mcp__litcodex__lit_card(?:_status)?$/u;
/** `{ sessionId, cwd, tool, toolUseId }` from a tool event that names its own absolute cwd, else null. */
function toolEventScope(parsed) {
    if (!isRecord(parsed))
        return null;
    const { session_id: sessionId, cwd, tool_name: tool, tool_use_id: toolUseId } = parsed;
    if (typeof sessionId !== "string" || sessionId === "" || typeof tool !== "string" || tool === "")
        return null;
    if (typeof cwd !== "string" || !isAbsolute(cwd))
        return null;
    return { sessionId, cwd, tool, toolUseId: typeof toolUseId === "string" && toolUseId !== "" ? toolUseId : null };
}
/**
 * Catch-all PreToolUse: in a thread with a LIT activation, remember the running tool for the LIT card
 * and point the thread at its workspace. It exits 0 on every input and changes no tool call; it denies only a file edit
 * in an interface-audit turn, and otherwise its only output is the skill plan's one-time first-write reminder.
 */
export async function runPreToolUseLiveHookCli(stdin, stdout, _stderr, options = {}) {
    const event = await readHookEvent(stdin, nullSink());
    if (event.exit !== null)
        return 0;
    const scope = toolEventScope(event.parsed);
    if (scope === null || OWN_CARD_TOOL.test(scope.tool))
        return 0;
    // An interface audit only reads: its turn's file edits are refused (X16).
    const audit = auditEditRefusal(scope.cwd, scope.sessionId, scope.tool);
    if (audit !== null) {
        const deny = {
            hookSpecificOutput: {
                hookEventName: "PreToolUse",
                permissionDecision: "deny",
                permissionDecisionReason: audit,
            },
        };
        stdout.write(hookJson(`${JSON.stringify(deny)}\n`));
        return 0;
    }
    try {
        const record = event.parsed;
        const reminder = evaluateSkillPlanWrite({
            cwd: scope.cwd,
            sessionId: scope.sessionId,
            transcriptPath: typeof record["transcript_path"] === "string" ? record["transcript_path"] : null,
            toolName: scope.tool,
            toolInput: record["tool_input"],
            codexHome: codexHomeFrom(options.env ?? process.env),
        });
        if (reminder !== null)
            stdout.write(hookJson(`${JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: reminder } })}\n`));
    }
    catch {
        // The reminder only decorates the call; a failure leaves the call and the live step alone.
    }
    const now = options.now ?? Date.now();
    if (isSubagent(event.parsed))
        recordTernHelperTool(event.parsed, scope.tool, options.env ?? process.env, now);
    // Only a LIT thread has a card to feed, so other sessions leave no `.litcodex` folder and no pointer.
    if (workflowTurn(scope.cwd, scope.sessionId) === null)
        return 0;
    // A helper that works on after the answer does not open the chat's turn again.
    const answered = isSubagent(event.parsed) && readLiveStep(scope.cwd, scope.sessionId)?.turnEndedAt != null;
    if (!answered)
        recordLiveStepStart(scope.cwd, scope.sessionId, scope, now);
    writeThreadPointer(options.env ?? process.env, scope.sessionId, scope.cwd, now);
    recordTernTool(event.parsed, scope.tool, options.env ?? process.env, now);
    return 0;
}
/**
 * Catch-all PostToolUse: clear the live step this call set. Exits 0 on every input; its only output is, after an edit in
 * a LIT thread, the note naming the checks that edit earned (X22).
 */
export async function runPostToolUseLiveHookCli(stdin, stdout, _stderr, options = {}) {
    const event = await readHookEvent(stdin, nullSink());
    if (event.exit !== null)
        return 0;
    const scope = toolEventScope(event.parsed);
    const now = options.now ?? Date.now();
    // Only a thread the turn-end checks know, or any thread once the verify nudge is on, keeps the edit-and-check record.
    const keepsQuality = scope !== null &&
        (checkedTurn(scope.cwd, scope.sessionId) !== null ||
            qualitySettings(codexHomeFrom(options.env ?? process.env)).verifyNudge === "on");
    if (keepsQuality && scope !== null) {
        recordQualityToolUse(event.parsed, now);
        const earned = earnedChecksNote(event.parsed, scope.cwd);
        if (earned !== null)
            stdout.write(hookJson(`${JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: earned } })}\n`));
    }
    if (scope !== null && scope.tool === "update_goal" && isRecord(event.parsed)) {
        const input = event.parsed["tool_input"];
        if (isRecord(input) && input["status"] === "complete")
            closeOwnedGoal(scope.cwd, now);
    }
    if (scope !== null && !OWN_CARD_TOOL.test(scope.tool)) {
        recordLiveStepEnd(scope.cwd, scope.sessionId, scope, now);
        if (workflowTurn(scope.cwd, scope.sessionId) !== null)
            recordLiveness(scope.cwd, scope.sessionId, "alive", now);
    }
    recordLanes(event.parsed, toolLaneEvents, now);
    recordTernPane(event.parsed, options.env ?? process.env, now);
    return 0;
}
/** Fold a hook payload's lane events into the session's lane records; only a LIT thread has lanes to draw. */
function recordLanes(parsed, read, now) {
    try {
        const scope = laneScope(parsed);
        if (scope === null || workflowTurn(scope.cwd, scope.sessionId) === null)
            return;
        for (const laneEvent of read(parsed))
            recordLaneEvent(scope.cwd, scope.sessionId, laneEvent, now);
    }
    catch {
        // Lanes only decorate the card; a hook never fails because of them.
    }
}
/**
 * SubagentStart and SubagentStop: a child agent began or ended, so its lane row appears or leaves. Prints
 * nothing and exits 0 on every input, including one whose payload shape is not the one probed.
 */
export async function runSubagentHookCli(kind, stdin, options = {}) {
    const event = await readHookEvent(stdin, nullSink());
    if (event.exit !== null)
        return 0;
    const now = options.now ?? Date.now();
    recordLanes(event.parsed, (parsed) => {
        const laneEvent = subagentEvent(parsed, kind);
        return laneEvent === null ? [] : [laneEvent];
    }, now);
    recordTernHelpers(event.parsed, kind, options.env ?? process.env, now);
    return 0;
}
/** Swallows the parse errors the shared reader reports; the live-step hooks stay silent. */
function nullSink() {
    return new Writable({ write: (_chunk, _encoding, callback) => callback() });
}
