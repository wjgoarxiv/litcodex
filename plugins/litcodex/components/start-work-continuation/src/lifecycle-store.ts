import { createHash, randomUUID } from "node:crypto";
import {
	type BigIntStats,
	closeSync,
	constants,
	fstatSync,
	fsyncSync,
	linkSync,
	lstatSync,
	mkdirSync,
	openSync,
	readSync,
	realpathSync,
	renameSync,
	unlinkSync,
	writeSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

import { isHostOwnedRead } from "./host-reads.js";
import { analyzePlanProgress, type PlanProgress } from "./plan-progress.js";
import { type AccessKind, protectedReason } from "./protected-paths.js";

export const START_WORK_STATE_MAX_BYTES = 1_000_000;
export const START_WORK_PLAN_MAX_BYTES = 1_000_000;
export const START_WORK_LEDGER_TAIL_BYTES = 2_000_000;
export const START_WORK_MAX_FIELD_BYTES = 10_000;
export const START_WORK_MAX_DISPLAY_BYTES = 512;
export const START_WORK_MAX_STDIN_BYTES = 1_000_000;
export const START_WORK_MAX_HISTORY_EVENTS = 64;
export const START_WORK_MAX_AUTHORITY_BYTES = 64_000;
export const START_WORK_MAX_INIT_BYTES = 256_000;
const MAX_AUTHORITY_ITEMS = 64;
const MAX_AUTHORITY_GRANTS = 64;
export const MAX_PARKED_BOUNDARIES = 16;
export const MAX_DENIED_BOUNDARIES = 64;
export const MAX_CANCEL_NOTICES = 16;
/**
 * Release-class actions are never parked and never granted, whatever the plan's `forbidden_actions` lists: a typed
 * `lit approve` settles every parked step at once, so these stay with the user outside the run.
 */
const RELEASE_CLASS_ACTIONS = new Set([
	"commit",
	"push",
	"publish",
	"tag",
	"release",
	"version-bump",
	"vcs-destructive",
	"git-commit",
	"git-push",
	"git-tag",
	"git-reset",
	"git-rebase",
	"force-push",
	"host-config",
	"host-config-write",
]);
const LOCK_ATTEMPTS = 8;
const LOCK_STALE_MS = 30_000;
/** No state update holds the lock this long, so an older lock is stale even when its pid was reused. */
const LOCK_CEILING_MS = 600_000;
const O_NOFOLLOW = typeof constants.O_NOFOLLOW === "number" ? constants.O_NOFOLLOW : 0;

export type WorkStatus = "active" | "paused" | "abandoned" | "completed";
export type WorkTransitionAction = "pause" | "resume" | "cancel" | "complete";
export type WorkReasonCode =
	| "authorization_required"
	| "credential_required"
	| "host_capability_required"
	| "explicit_user_resume"
	| "user_cancelled"
	| "completed";
export type WorkLifecycleKind =
	| "start_work_initialized"
	| "start_work_continuation_issued"
	| "start_work_paused"
	| "start_work_resumed"
	| "start_work_cancelled"
	| "start_work_completed"
	| "start_work_boundary_parked"
	| "start_work_boundary_denied"
	| "start_work_taken_over";

export interface AuthorityEnvelope {
	readonly authority_id: string;
	readonly allowed_roots: readonly string[];
	readonly allowed_actions: readonly string[];
	readonly forbidden_actions: readonly string[];
}

export interface AuthorityBoundary {
	readonly boundary_id: string;
	readonly authority_id: string;
	readonly action: string;
	readonly root: string;
}

export interface AuthorityGrant {
	readonly grant_id: string;
	readonly authority_id: string;
	readonly boundary_id: string;
	readonly action: string;
	readonly root: string;
}

export interface ParkedBoundary extends AuthorityBoundary {
	readonly parked_at: string;
	readonly session_id: string;
	readonly transition_id: string;
}

export interface CancelNotice {
	readonly work_id: string;
	readonly plan_name: string;
	readonly by_session_id: string;
	readonly at: string;
}

export interface ContinuationLease {
	readonly progress_token: string;
	readonly turn_id: string;
	readonly transition_id: string;
	/** Short digest of the parked boundary ids when the lease was issued; absent when nothing was parked. */
	readonly parked_digest?: string;
}

export interface WorkLifecycleEvent {
	readonly kind: WorkLifecycleKind;
	readonly at: string;
	readonly workId: string;
	readonly transitionId: string;
	readonly revision: number;
	readonly fromWorkStatus?: WorkStatus;
	readonly toWorkStatus: WorkStatus;
	readonly plan: string;
	readonly sessionId: string;
	readonly reasonCode?: WorkReasonCode;
	readonly turnId?: string;
	readonly progressToken?: string;
	readonly initFingerprint?: string;
	readonly boundary?: AuthorityBoundary;
	readonly grant?: AuthorityGrant;
	/** The boundaries a typed `lit deny` refused; deny events only. */
	readonly boundaryIds?: readonly string[];
}

export interface WorkStateEntry {
	readonly [key: string]: unknown;
	readonly work_id: string;
	readonly active_plan: string;
	readonly plan_name: string;
	readonly session_ids: readonly string[];
	readonly status: WorkStatus;
	readonly worktree_path: string | null;
	readonly authority?: AuthorityEnvelope;
	/** Written by older versions only; a schema-3 paused work holding one is read as an active work with it parked. */
	readonly pending_boundary?: AuthorityBoundary;
	readonly parked_boundaries?: readonly ParkedBoundary[];
	readonly denied_boundaries?: readonly AuthorityBoundary[];
	readonly authority_grants?: readonly AuthorityGrant[];
	readonly continuation_lease?: ContinuationLease;
	readonly last_transition?: WorkLifecycleEvent;
}

export interface LifecycleState {
	readonly [key: string]: unknown;
	readonly schema_version: 3;
	readonly revision: number;
	readonly active_work_id: string | null;
	readonly works: Readonly<Record<string, WorkStateEntry>>;
	readonly transition_history?: Readonly<Record<string, WorkLifecycleEvent>>;
	readonly history_floor_revision?: number;
	readonly cancel_notices?: Readonly<Record<string, CancelNotice>>;
}

interface LoadedState {
	readonly state: LifecycleState;
	readonly sourceSchema: 2 | 3;
}

export interface TransitionRequest {
	readonly action: WorkTransitionAction;
	readonly expectedRevision: number;
	readonly sessionId: string;
	readonly transitionId: string;
	readonly workId: string;
	readonly reasonCode: WorkReasonCode;
	readonly turnId?: string;
	readonly boundary?: AuthorityBoundary;
	readonly grant?: AuthorityGrant;
	readonly authority?: InitRequest["authority"];
}

export interface InitRequest {
	readonly initId: string;
	readonly expectedRevision: number;
	readonly workId: string;
	readonly plan: string;
	readonly planName: string;
	readonly sessionId: string;
	readonly worktreePath?: string | null;
	readonly authority: {
		readonly authorityId: string;
		readonly allowedRoots: readonly string[];
		readonly allowedActions: readonly string[];
		readonly forbiddenActions: readonly string[];
	};
}

export interface StoreOptions {
	/** Supplies HOME and CODEX_HOME for the protected-path and host-read rules; defaults to `process.env`. */
	readonly env?: NodeJS.ProcessEnv;
	readonly now?: () => string;
	readonly nowMs?: () => number;
	readonly afterStateWrite?: () => void;
	readonly onLedgerRead?: (bytes: number, offset: number) => void;
	/**
	 * How old a lock whose holder process is gone must be before it is taken over; at most the default 30 s. The
	 * user's typed `lit cancel` uses 1 s, so a crashed hook never keeps the user from ending a run.
	 */
	readonly staleLockMs?: number;
}

export type TransitionOutcome = "authorized" | "parked" | "already_parked";

export interface TransitionResult {
	readonly changed: boolean;
	readonly state: LifecycleState;
	readonly event: WorkLifecycleEvent;
	/** Set for a pause: whether the step was already covered, newly parked, or parked before. */
	readonly outcome?: TransitionOutcome;
}

export type CancelResult =
	| { readonly outcome: "nothing" }
	| { readonly outcome: "replay"; readonly workId: string; readonly plan: string }
	| { readonly outcome: "set-aside"; readonly code: string; readonly aside: string }
	| {
			readonly outcome: "cancelled";
			readonly workId: string;
			readonly plan: string;
			readonly otherSession: boolean;
			/** The run's plan path, relative to the project. */
			readonly activePlan: string;
			/** Path boundaries the run held parked; the cancel cleared them unrun. */
			readonly parkedBoundaries: number;
	  };

export type DenyResult =
	| { readonly outcome: "nothing" }
	| {
			readonly outcome: "denied" | "replay";
			readonly workId: string;
			readonly boundaries: readonly AuthorityBoundary[];
	  };

export type InitResult = TransitionResult;

export type StopLeaseResult =
	| { readonly outcome: "silent"; readonly state: LifecycleState }
	| {
			readonly outcome: "issued" | "replay";
			readonly state: LifecycleState;
			readonly event: WorkLifecycleEvent;
	  };

export interface CanonicalPlan {
	readonly absolutePath: string;
	readonly relativePath: string;
	readonly text: string;
	readonly progress: PlanProgress;
}

interface ManagedPaths {
	readonly cwd: string;
	readonly litcodex: string;
	readonly plans: string;
	readonly startWork: string;
	readonly litLoop: string;
	readonly state: string;
	readonly ledger: string;
	readonly lock: string;
}

interface LockOwner {
	readonly fd: number;
	readonly body: string;
	readonly dev: number | bigint;
	readonly ino: number | bigint;
}

interface LedgerScan {
	readonly event?: WorkLifecycleEvent;
	readonly conflict: boolean;
}

export class LifecycleStoreError extends Error {
	override readonly name = "LifecycleStoreError";
	constructor(
		readonly code: string,
		message: string,
	) {
		super(message);
	}
}

const CORRUPT_STATE_CODES = new Set(["STATE_INVALID_JSON", "STATE_INVALID", "STATE_REVISION_INVALID"]);

export function statePathFor(cwd: string): string {
	return join(cwd, ".litcodex", "start-work", "state.json");
}

export function ledgerPathFor(cwd: string): string {
	return join(cwd, ".litcodex", "lit-loop", "ledger.jsonl");
}

export function isBoundedLifecycleText(value: unknown, maxBytes = START_WORK_MAX_FIELD_BYTES): value is string {
	return typeof value === "string" && value.length > 0 && Buffer.byteLength(value, "utf8") <= maxBytes;
}

export function readLifecycleState(cwd: string): LifecycleState | null {
	try {
		const paths = managedPaths(cwd, false);
		return loadState(paths).state;
	} catch (error) {
		if (error instanceof Error) return null;
		throw error;
	}
}

export function inspectLifecycleState(
	cwd: string,
):
	| { readonly ok: true; readonly state: LifecycleState; readonly sourceSchema: 2 | 3 }
	| { readonly ok: false; readonly code: string; readonly message: string } {
	try {
		const loaded = loadState(managedPaths(cwd, false));
		return { ok: true, state: loaded.state, sourceSchema: loaded.sourceSchema };
	} catch (error) {
		if (error instanceof LifecycleStoreError) return { ok: false, code: error.code, message: error.message };
		if (error instanceof Error) return { ok: false, code: "STATE_UNREADABLE", message: error.message };
		throw error;
	}
}

export function selectWorkForSession(
	state: LifecycleState,
	sessionId: string,
	statuses: readonly WorkStatus[],
): WorkStateEntry | null {
	if (state.active_work_id === null) return null;
	const prefixed = `codex:${sessionId}`;
	const selected = state.works[state.active_work_id];
	if (selected === undefined || selected.work_id !== state.active_work_id) return null;
	if (!statuses.includes(selected.status) || !selected.session_ids.includes(prefixed)) return null;
	const matches = Object.entries(state.works).filter(
		([id, work]) => id === work.work_id && statuses.includes(work.status) && work.session_ids.includes(prefixed),
	);
	return matches.length === 1 && matches[0]?.[0] === state.active_work_id ? selected : null;
}

export function resolveCanonicalPlan(cwd: string, activePlan: string, allowHistoricalAbsolute = false): CanonicalPlan {
	return canonicalPlan(managedPaths(cwd, false), activePlan, allowHistoricalAbsolute);
}

export function initializeWork(cwd: string, request: InitRequest, options: StoreOptions = {}): InitResult {
	validateInitRequest(cwd, request);
	const paths = managedPaths(cwd, true);
	const plan = canonicalPlan(paths, request.plan, false);
	if (!plan.progress.contractValid)
		throw new LifecycleStoreError(
			"PLAN_EMPTY",
			"start-work plan requires real Todos and final verification checkbox rows",
		);
	const authority = normalizeAuthority(paths, request.authority);
	const worktreePath = normalizeWorktree(request.worktreePath ?? null, authority.allowed_roots);
	const normalizedRequest = { ...request, authority, worktreePath, plan: plan.relativePath };
	const initFingerprint = digest(stableJson(normalizedRequest));
	return withStateLock(paths, options, () => {
		if (pathExists(paths.state)) {
			const loaded = loadState(paths);
			reconcileAllLastTransitions(paths, loaded.state, options);
			const existing = findCanonicalEvent(paths, loaded.state, request.initId, options);
			if (existing !== undefined) {
				if (existing.kind !== "start_work_initialized" || existing.initFingerprint !== initFingerprint) {
					throw new LifecycleStoreError("INIT_CONFLICT", "existing state does not match the requested init id");
				}
				ensureLedgerEvent(paths, existing, options);
				return { changed: false, state: loaded.state, event: existing };
			}
			const state = normalizeStateForMutation(paths, loaded);
			if (state.active_work_id !== null || Object.values(state.works).some((work) => isNonterminal(work.status))) {
				throw new LifecycleStoreError("INIT_NONTERMINAL", "new init is rejected while nonterminal work exists");
			}
			assertReplayAvailable(loaded.state, request.expectedRevision);
			if (state.revision !== request.expectedRevision) {
				throw new LifecycleStoreError("REVISION_CONFLICT", "expected revision does not match current revision");
			}
			if (state.works[request.workId] !== undefined) {
				throw new LifecycleStoreError("WORK_ID_CONFLICT", "new init cannot replace a preserved work record");
			}
			const at = options.now?.() ?? new Date().toISOString();
			const event = initEvent(request, plan, initFingerprint, state.revision + 1, at);
			const work = initializedWork(request, plan, authority, worktreePath, event, at);
			const history = appendHistory(state, event);
			const nextState = compactTerminalWorks({
				...state,
				schema_version: 3,
				revision: event.revision,
				active_work_id: request.workId,
				works: { ...state.works, [request.workId]: work },
				transition_history: history.events,
				history_floor_revision: history.floorRevision,
				init_id: request.initId,
			});
			validateStateConsistency(nextState);
			writeStateAtomic(paths, nextState, false);
			options.afterStateWrite?.();
			ensureLedgerEvent(paths, event, options);
			return { changed: true, state: nextState, event };
		}
		if (request.expectedRevision !== 0) {
			throw new LifecycleStoreError("REVISION_CONFLICT", "fresh init requires expected revision zero");
		}
		const existingLedger = scanLedgerForTransition(paths, request.initId, options);
		if (existingLedger.event !== undefined || existingLedger.conflict) {
			throw new LifecycleStoreError("INIT_CONFLICT", "init id already exists in lifecycle ledger");
		}
		const at = options.now?.() ?? new Date().toISOString();
		const event = initEvent(request, plan, initFingerprint, 1, at);
		const work = initializedWork(request, plan, authority, worktreePath, event, at);
		const state: LifecycleState = {
			schema_version: 3,
			revision: 1,
			active_work_id: request.workId,
			works: { [request.workId]: work },
			transition_history: { [request.initId]: event },
			history_floor_revision: 1,
			init_id: request.initId,
		};
		validateStateConsistency(state);
		writeStateAtomic(paths, state, true);
		options.afterStateWrite?.();
		ensureLedgerEvent(paths, event, options);
		return { changed: true, state, event };
	});
}

export type SettleResult =
	| { readonly outcome: "nothing" }
	| { readonly outcome: "settled"; readonly workId: string; readonly plan: string };

/**
 * A typed start-work for another plan, while the project's run has every row ticked: the run is recorded as
 * `completed` under the state lock, so the start meets no open run. Nothing is closed unless the run is exactly
 * that: schema 3, one nonterminal and active run with an owning Codex session, no pending or parked boundary, a
 * readable plan with rows that are all ticked, a plan other than `nextPlan`, and `blocked` (lanes at work, a Done-when
 * check that did not pass) saying nothing. The Done-when check is not run here.
 */
export function settleFinishedWork(
	cwd: string,
	request: {
		readonly turnId: string;
		/** The plan the user starts, as `init` takes it: `.litcodex/plans/two.md`. */
		readonly nextPlan: string;
		readonly blocked: (work: WorkStateEntry) => boolean;
	},
	options: StoreOptions = {},
): SettleResult {
	if (!isBoundedLifecycleText(request.turnId) || !isBoundedLifecycleText(request.nextPlan))
		throw new LifecycleStoreError("SETTLE_INPUT_INVALID", "settle input is malformed or oversized");
	const paths = managedPaths(cwd, true);
	if (!pathExists(paths.state)) return { outcome: "nothing" };
	return withStateLock(paths, options, () => {
		const loaded = loadState(paths);
		if (loaded.sourceSchema !== 3) return { outcome: "nothing" };
		reconcileAllLastTransitions(paths, loaded.state, options);
		const { state } = loaded;
		const work = state.active_work_id === null ? undefined : state.works[state.active_work_id];
		if (work === undefined || work.status !== "active" || work.pending_boundary !== undefined)
			return { outcome: "nothing" };
		if ((work.parked_boundaries ?? []).length > 0) return { outcome: "nothing" };
		if (Object.values(state.works).filter((entry) => isNonterminal(entry.status)).length !== 1)
			return { outcome: "nothing" };
		const owner = work.session_ids.find((id) => id.startsWith("codex:"));
		if (owner === undefined || basename(work.active_plan) === basename(request.nextPlan))
			return { outcome: "nothing" };
		let progress: PlanProgress;
		try {
			progress = canonicalPlan(paths, work.active_plan, false).progress;
		} catch {
			return { outcome: "nothing" };
		}
		if (progress.total === 0 || progress.remaining !== 0 || request.blocked(work)) return { outcome: "nothing" };
		// The next plan must pass what `init` checks, so a start that `init` would refuse closes nothing.
		try {
			if (!canonicalPlan(paths, request.nextPlan, false).progress.contractValid) return { outcome: "nothing" };
		} catch {
			return { outcome: "nothing" };
		}
		applyTransitionLocked(
			paths,
			loaded,
			{
				action: "complete",
				expectedRevision: state.revision,
				sessionId: owner.slice("codex:".length),
				transitionId: `prompt-settle:${digest([work.work_id, request.turnId].join("\0")).slice(0, 32)}`,
				workId: work.work_id,
				reasonCode: "completed",
			},
			options,
		);
		return { outcome: "settled", workId: work.work_id, plan: work.plan_name };
	});
}

export function transitionWork(cwd: string, request: TransitionRequest, options: StoreOptions = {}): TransitionResult {
	validateTransitionRequest(cwd, request);
	const paths = managedPaths(cwd, true);
	return withStateLock(paths, options, () => {
		const loaded = loadState(paths);
		reconcileAllLastTransitions(paths, loaded.state, options);
		return applyTransitionLocked(paths, loaded, request, options);
	});
}

/** The body of a model-callable transition, run while the state lock is held. */
function applyTransitionLocked(
	paths: ManagedPaths,
	loaded: LoadedState,
	request: TransitionRequest,
	options: StoreOptions,
): TransitionResult {
	const env = options.env ?? process.env;
	const existing = findCanonicalEvent(paths, loaded.state, request.transitionId, options);
	if (existing !== undefined) {
		if (!requestMatchesEvent(request, existing)) {
			throw new LifecycleStoreError("TRANSITION_ID_CONFLICT", "transition id has a conflicting canonical event");
		}
		ensureLedgerEvent(paths, existing, options);
		return { changed: false, state: loaded.state, event: existing };
	}
	assertReplayAvailable(loaded.state, request.expectedRevision);
	const migrationAuthority =
		request.authority === undefined ? undefined : normalizeAuthority(paths, request.authority);
	const state = normalizeStateForMutation(paths, loaded, migrationAuthority);
	const work = state.works[request.workId];
	if (
		work === undefined ||
		work.work_id !== request.workId ||
		!work.session_ids.includes(`codex:${request.sessionId}`) ||
		state.active_work_id !== request.workId
	) {
		throw new LifecycleStoreError("WORK_SELECTION_INVALID", "workId did not select the active matching work");
	}
	const authority = work.authority;
	if (authority === undefined) {
		throw new LifecycleStoreError("AUTHORITY_INVALID", "nonterminal work lacks authority");
	}
	const boundary = request.boundary === undefined ? undefined : normalizeBoundary(request.boundary, authority);
	const parked = work.parked_boundaries ?? [];
	if (boundary !== undefined && (request.action === "pause" || request.action === "resume")) {
		if (isReleaseClass(boundary.action)) {
			throw new LifecycleStoreError("BOUNDARY_MISMATCH", "boundary action is permanently forbidden");
		}
		const reason = protectedReason(boundary.root, accessKindOf(boundary.action), env);
		if (reason !== null) {
			throw new LifecycleStoreError(
				"BOUNDARY_PROTECTED",
				`${boundary.root} is protected for this run (${reason}); a start-work never opens or changes secrets or host settings, and this is not an approval prompt`,
			);
		}
	}
	if (request.action === "pause" && work.status === "active" && boundary !== undefined) {
		if (
			authorityAuthorizesBoundary(authority, boundary) ||
			work.authority_grants?.some((grant) => grantAuthorizesBoundary(grant, boundary)) === true ||
			(isReadAction(boundary.action) && isHostOwnedRead(boundary.root, request.sessionId, env))
		) {
			const prior = work.last_transition;
			if (prior === undefined) {
				throw new LifecycleStoreError("BOUNDARY_STATE_INVALID", "authorized work lacks its canonical event");
			}
			ensureLedgerEvent(paths, prior, options);
			return { changed: false, state, event: prior, outcome: "authorized" };
		}
		if (
			(work.denied_boundaries ?? []).some(
				(denied) => denied.action === boundary.action && isWithin(denied.root, boundary.root),
			)
		) {
			throw new LifecycleStoreError(
				"BOUNDARY_DENIED",
				"the user denied this step for this run; carry on without it",
			);
		}
		const same = parked.find((entry) => entry.action === boundary.action && entry.root === boundary.root);
		if (same !== undefined) {
			const prior = state.transition_history?.[same.transition_id] ?? work.last_transition;
			if (prior === undefined) {
				throw new LifecycleStoreError("BOUNDARY_STATE_INVALID", "parked boundary lacks its canonical event");
			}
			return { changed: false, state, event: prior, outcome: "already_parked" };
		}
	}
	if (state.revision !== request.expectedRevision) {
		throw new LifecycleStoreError("REVISION_CONFLICT", "expected revision does not match current revision");
	}
	const plan = canonicalPlan(paths, work.active_plan, false);
	// Fresh init enforces the planner contract; persisted work retains legacy progress compatibility.
	if (plan.progress.total === 0)
		throw new LifecycleStoreError("PLAN_EMPTY", "start-work plan has no executable checkbox");
	const target = targetStatus(request.action, work.status, request.reasonCode);
	if (request.action === "complete" && plan.progress.remaining !== 0) {
		throw new LifecycleStoreError("PLAN_INCOMPLETE", "complete requires zero remaining executable checkboxes");
	}
	const grant = request.grant === undefined ? undefined : normalizeGrant(request.grant, authority, boundary);
	if (request.action === "pause" && boundary === undefined) {
		throw new LifecycleStoreError("BOUNDARY_REQUIRED", "pause requires an explicit authority boundary");
	}
	if (request.action === "pause" && parked.length >= MAX_PARKED_BOUNDARIES) {
		throw new LifecycleStoreError(
			"PARKED_LIMIT",
			"16 steps are already parked; finish what the plan allows, list the rest on BLOCKED: lines in your final message and end the turn; the user decides with lit approve or lit cancel",
		);
	}
	let resumed: ParkedBoundary | undefined;
	if (request.action === "resume") {
		if (boundary === undefined || grant === undefined) {
			throw new LifecycleStoreError("GRANT_REQUIRED", "resume requires matching boundary and grant");
		}
		if (work.status === "active") {
			resumed = parked.find(
				(entry) =>
					entry.boundary_id === boundary.boundary_id && boundariesEquivalent(boundaryFields(entry), boundary),
			);
			if (resumed === undefined) {
				throw new LifecycleStoreError("BOUNDARY_MISMATCH", "resume boundary does not name a parked step");
			}
		} else {
			const pending = loaded.sourceSchema === 2 ? boundary : undefined;
			if (pending === undefined || !boundariesEquivalent(boundary, pending)) {
				throw new LifecycleStoreError("BOUNDARY_MISMATCH", "resume boundary does not match pending boundary");
			}
		}
		const conflictingGrant = work.authority_grants?.find(
			(item) => item.grant_id === grant.grant_id && !grantMatchesBoundary(item, boundary),
		);
		if (conflictingGrant !== undefined) {
			throw new LifecycleStoreError("GRANT_CONFLICT", "grant id is already bound to a different boundary");
		}
		const held = work.authority_grants ?? [];
		if (!held.some((item) => item.grant_id === grant.grant_id) && held.length >= MAX_AUTHORITY_GRANTS) {
			throw new LifecycleStoreError(
				"GRANT_LIMIT",
				`this run already holds ${MAX_AUTHORITY_GRANTS} grants, so no further step can be granted`,
			);
		}
	}
	const event = transitionEvent(
		state,
		work,
		request,
		target,
		plan.relativePath,
		plan.progress.progressToken,
		options.now?.() ?? new Date().toISOString(),
		boundary,
		grant,
	);
	const grants =
		request.action === "resume" && grant !== undefined
			? [...(work.authority_grants ?? []).filter((item) => item.grant_id !== grant.grant_id), grant].slice(
					-MAX_AUTHORITY_GRANTS,
				)
			: work.authority_grants;
	const nextParked =
		request.action === "pause" && boundary !== undefined
			? [
					...parked,
					{
						...boundary,
						parked_at: event.at,
						session_id: event.sessionId,
						transition_id: event.transitionId,
					},
				]
			: resumed !== undefined
				? parked.filter((entry) => entry !== resumed)
				: parked;
	const updatedWork: WorkStateEntry = {
		...work,
		status: target,
		...(request.action === "resume" && grants !== undefined ? { authority_grants: grants } : {}),
		last_transition: event,
	};
	const terminal = target === "abandoned" || target === "completed";
	const nextWork = withParked(omitPendingBoundary(updatedWork), terminal ? [] : nextParked);
	const history = appendHistory(state, event);
	const nextState = compactTerminalWorks({
		...state,
		schema_version: 3,
		revision: event.revision,
		active_work_id: terminal ? null : request.workId,
		works: { ...state.works, [request.workId]: nextWork },
		transition_history: history.events,
		history_floor_revision: history.floorRevision,
	});
	validateStateConsistency(nextState);
	writeStateAtomic(paths, nextState, false);
	options.afterStateWrite?.();
	ensureLedgerEvent(paths, event, options);
	return {
		changed: true,
		state: nextState,
		event,
		...(request.action === "pause" ? { outcome: "parked" as const } : {}),
	};
}

/** A run whose owner did nothing for this long no longer limits another session, which may take it over. */
export const START_WORK_STALE_MS = 2 * 60 * 60 * 1000;

export type TakeOverResult =
	| { readonly outcome: "nothing" | "owner" }
	| { readonly outcome: "live"; readonly idleMs: number }
	| { readonly outcome: "taken"; readonly workId: string; readonly plan: string };

/**
 * A typed start-work in a session that does not own the project's nonterminal run: when the owner's last activity
 * (`ownerActiveMs`, from the caller, or the run's last transition) is 2 hours old or more, the run moves to this
 * session and the ledger records `start_work_taken_over`; a live run is never taken over.
 */
export function takeOverStaleWork(
	cwd: string,
	request: {
		readonly sessionId: string;
		readonly turnId: string;
		readonly ownerActiveMs: (work: WorkStateEntry) => number;
	},
	options: StoreOptions = {},
): TakeOverResult {
	if (!isBoundedLifecycleText(request.sessionId) || !isBoundedLifecycleText(request.turnId))
		throw new LifecycleStoreError("TAKEOVER_INPUT_INVALID", "takeover input is malformed or oversized");
	const paths = managedPaths(cwd, true);
	if (!pathExists(paths.state)) return { outcome: "nothing" };
	return withStateLock(paths, options, () => {
		const loaded = loadState(paths);
		if (loaded.sourceSchema !== 3) return { outcome: "nothing" };
		reconcileAllLastTransitions(paths, loaded.state, options);
		const activeId = loaded.state.active_work_id;
		const current = activeId === null ? undefined : loaded.state.works[activeId];
		if (activeId === null || current === undefined || !isNonterminal(current.status)) return { outcome: "nothing" };
		const typer = `codex:${request.sessionId}`;
		if (current.session_ids.includes(typer)) return { outcome: "owner" };
		const nowMs = options.nowMs?.() ?? Date.now();
		const idleMs = Math.max(0, nowMs - request.ownerActiveMs(current));
		if (idleMs < START_WORK_STALE_MS) return { outcome: "live", idleMs };
		const state = normalizeStateForMutation(paths, loaded, undefined, activeId);
		const work = state.works[activeId];
		if (work === undefined) throw new LifecycleStoreError("STATE_INVALID", "active work disappeared");
		const event: WorkLifecycleEvent = {
			kind: "start_work_taken_over",
			at: options.now?.() ?? new Date(nowMs).toISOString(),
			workId: activeId,
			transitionId: `prompt-takeover:${digest([activeId, request.sessionId, request.turnId].join("\0")).slice(0, 32)}`,
			revision: state.revision + 1,
			fromWorkStatus: work.status,
			toWorkStatus: work.status,
			plan: work.active_plan,
			sessionId: typer,
			turnId: request.turnId,
		};
		const history = appendHistory(state, event);
		const nextState: LifecycleState = {
			...state,
			schema_version: 3,
			revision: event.revision,
			works: { ...state.works, [activeId]: { ...work, session_ids: [typer], last_transition: event } },
			transition_history: history.events,
			history_floor_revision: history.floorRevision,
		};
		validateStateConsistency(nextState);
		writeStateAtomic(paths, nextState, false);
		options.afterStateWrite?.();
		ensureLedgerEvent(paths, event, options);
		return { outcome: "taken", workId: activeId, plan: work.plan_name };
	});
}

/**
 * The typed `lit cancel`: ends the project's nonterminal run whichever Codex session of the project typed it. It
 * checks neither session membership nor an expected revision and never reads the plan, so a deleted or emptied
 * plan cannot keep a user from ending the run. Every other session of the run is left a notice for its next prompt.
 */
export function cancelWorkFromUserPrompt(
	cwd: string,
	request: { readonly sessionId: string; readonly turnId: string },
	options: StoreOptions = {},
): CancelResult {
	if (
		!isBoundedLifecycleText(cwd) ||
		!isBoundedLifecycleText(request.sessionId) ||
		!isBoundedLifecycleText(request.turnId)
	) {
		throw new LifecycleStoreError("CANCEL_INPUT_INVALID", "cancel input is malformed or oversized");
	}
	const paths = managedPaths(cwd, true);
	if (!pathExists(paths.state)) return { outcome: "nothing" };
	return withStateLock(paths, options, () => {
		let loaded: ReturnType<typeof loadState>;
		try {
			loaded = loadState(paths);
		} catch (error) {
			// A state file that does not parse or validate keeps the guard denying every call; the user's typed cancel
			// moves it aside so the run ends, and the moved file stays for inspection.
			if (!(error instanceof LifecycleStoreError) || !CORRUPT_STATE_CODES.has(error.code)) throw error;
			const at = (options.now?.() ?? new Date().toISOString()).replace(/[^0-9A-Za-z]/gu, "");
			const aside = `${paths.state}.corrupt-${at}`;
			renameSync(paths.state, aside);
			return { outcome: "set-aside", code: error.code, aside };
		}
		reconcileAllLastTransitions(paths, loaded.state, options);
		const activeId = loaded.state.active_work_id;
		const current = activeId === null ? undefined : loaded.state.works[activeId];
		if (activeId === null || current === undefined || !isNonterminal(current.status)) return { outcome: "nothing" };
		const transitionId = `prompt-cancel:${digest([activeId, request.sessionId, request.turnId].join("\0")).slice(0, 32)}`;
		const existing = findCanonicalEvent(paths, loaded.state, transitionId, options);
		if (existing !== undefined) {
			ensureLedgerEvent(paths, existing, options);
			return { outcome: "replay", workId: activeId, plan: current.plan_name };
		}
		const state = normalizeStateForMutation(paths, loaded, undefined, activeId);
		const work = state.works[activeId];
		if (work === undefined) throw new LifecycleStoreError("STATE_INVALID", "active work disappeared");
		const typer = `codex:${request.sessionId}`;
		const at = options.now?.() ?? new Date().toISOString();
		const event: WorkLifecycleEvent = {
			kind: "start_work_cancelled",
			at,
			workId: activeId,
			transitionId,
			revision: state.revision + 1,
			fromWorkStatus: work.status,
			toWorkStatus: "abandoned",
			plan: work.active_plan,
			sessionId: typer,
			reasonCode: "user_cancelled",
			turnId: request.turnId,
		};
		const nextWork = withParked(omitPendingBoundary({ ...work, status: "abandoned", last_transition: event }), []);
		const notices: Record<string, CancelNotice> = { ...(state.cancel_notices ?? {}) };
		for (const owner of work.session_ids) {
			if (!owner.startsWith("codex:") || owner === typer) continue;
			delete notices[owner];
			notices[owner] = { work_id: activeId, plan_name: work.plan_name, by_session_id: typer, at };
		}
		const kept = Object.entries(notices).slice(-MAX_CANCEL_NOTICES);
		const history = appendHistory(state, event);
		const nextState = compactTerminalWorks({
			...state,
			schema_version: 3,
			revision: event.revision,
			active_work_id: null,
			works: { ...state.works, [activeId]: nextWork },
			transition_history: history.events,
			history_floor_revision: history.floorRevision,
			...(kept.length === 0 && state.cancel_notices === undefined
				? {}
				: { cancel_notices: Object.fromEntries(kept) }),
		});
		validateStateConsistency(nextState);
		writeStateAtomic(paths, nextState, false);
		options.afterStateWrite?.();
		ensureLedgerEvent(paths, event, options);
		return {
			outcome: "cancelled",
			workId: activeId,
			plan: work.plan_name,
			otherSession: !work.session_ids.includes(typer),
			activePlan: work.active_plan,
			parkedBoundaries: (work.parked_boundaries ?? []).length,
		};
	});
}

/**
 * Remove and return this session's cancel notice. It is bookkeeping, not a lifecycle step: no event is recorded and
 * the revision does not move, so a lane still holding the old revision is not turned away.
 */
export function takeCancelNotice(cwd: string, sessionId: string, options: StoreOptions = {}): CancelNotice | null {
	const key = `codex:${sessionId}`;
	const peek = inspectLifecycleState(cwd);
	if (!peek.ok || peek.state.cancel_notices?.[key] === undefined) return null;
	const paths = managedPaths(cwd, true);
	return withStateLock(paths, options, () => {
		const loaded = loadState(paths);
		const notice = loaded.state.cancel_notices?.[key];
		if (loaded.sourceSchema !== 3 || notice === undefined) return null;
		const notices = { ...loaded.state.cancel_notices };
		delete notices[key];
		const nextState: LifecycleState = { ...loaded.state, cancel_notices: notices };
		validateStateConsistency(nextState);
		writeStateAtomic(paths, nextState, false);
		options.afterStateWrite?.();
		return notice;
	});
}

/** The typed `lit deny`: every parked step of this session's run moves to the refused list for the rest of the run. */
export function denyParkedBoundaries(
	cwd: string,
	request: { readonly sessionId: string; readonly turnId: string },
	options: StoreOptions = {},
): DenyResult {
	if (
		!isBoundedLifecycleText(cwd) ||
		!isBoundedLifecycleText(request.sessionId) ||
		!isBoundedLifecycleText(request.turnId)
	) {
		throw new LifecycleStoreError("DENY_INPUT_INVALID", "deny input is malformed or oversized");
	}
	const paths = managedPaths(cwd, true);
	return withStateLock(paths, options, () => {
		const loaded = loadState(paths);
		reconcileAllLastTransitions(paths, loaded.state, options);
		const state = normalizeStateForMutation(paths, loaded);
		const work = selectWorkForSession(state, request.sessionId, ["active"]);
		if (work === null) return { outcome: "nothing" };
		const transitionId = `prompt-deny:${digest([work.work_id, request.sessionId, request.turnId].join("\0")).slice(0, 32)}`;
		const existing = findCanonicalEvent(paths, state, transitionId, options);
		if (existing !== undefined) {
			ensureLedgerEvent(paths, existing, options);
			const ids = new Set(existing.boundaryIds ?? []);
			return {
				outcome: "replay",
				workId: work.work_id,
				boundaries: (work.denied_boundaries ?? []).filter((entry) => ids.has(entry.boundary_id)),
			};
		}
		const parked = work.parked_boundaries ?? [];
		if (parked.length === 0) return { outcome: "nothing" };
		const refused = parked.map(boundaryFields);
		const event: WorkLifecycleEvent = {
			kind: "start_work_boundary_denied",
			at: options.now?.() ?? new Date().toISOString(),
			workId: work.work_id,
			transitionId,
			revision: state.revision + 1,
			fromWorkStatus: "active",
			toWorkStatus: "active",
			plan: work.active_plan,
			sessionId: `codex:${request.sessionId}`,
			turnId: request.turnId,
			boundaryIds: refused.map((entry) => entry.boundary_id),
		};
		const nextWork = withParked(
			omitPendingBoundary({
				...work,
				denied_boundaries: [...(work.denied_boundaries ?? []), ...refused].slice(-MAX_DENIED_BOUNDARIES),
				last_transition: event,
			}),
			[],
		);
		const history = appendHistory(state, event);
		const nextState = compactTerminalWorks({
			...state,
			schema_version: 3,
			revision: event.revision,
			works: { ...state.works, [work.work_id]: nextWork },
			transition_history: history.events,
			history_floor_revision: history.floorRevision,
		});
		validateStateConsistency(nextState);
		writeStateAtomic(paths, nextState, false);
		options.afterStateWrite?.();
		ensureLedgerEvent(paths, event, options);
		return { outcome: "denied", workId: work.work_id, boundaries: refused };
	});
}

/**
 * Drop a parked step whose root no longer exists, without an event or a revision move. Returns false and changes
 * nothing when the root is still there or the step is not parked for this session.
 */
export function dropVanishedParkedBoundary(
	cwd: string,
	sessionId: string,
	boundaryId: string,
	options: StoreOptions = {},
): boolean {
	const paths = managedPaths(cwd, true);
	return withStateLock(paths, options, () => {
		const loaded = loadState(paths);
		if (loaded.sourceSchema !== 3) return false;
		const work = selectWorkForSession(loaded.state, sessionId, ["active"]);
		const entry = work?.parked_boundaries?.find((item) => item.boundary_id === boundaryId);
		if (work === null || entry === undefined || pathExists(entry.root)) return false;
		const nextWork = withParked(
			omitPendingBoundary(work),
			(work.parked_boundaries ?? []).filter((item) => item !== entry),
		);
		const nextState: LifecycleState = { ...loaded.state, works: { ...loaded.state.works, [work.work_id]: nextWork } };
		validateStateConsistency(nextState);
		writeStateAtomic(paths, nextState, false);
		options.afterStateWrite?.();
		return true;
	});
}

export function advanceStopLease(
	cwd: string,
	request: {
		readonly sessionId: string;
		readonly turnId: string;
		readonly progressToken: string;
		readonly workId: string;
		readonly expectedRevision: number;
	},
	options: StoreOptions = {},
): StopLeaseResult {
	if (
		!isBoundedLifecycleText(cwd) ||
		!isBoundedLifecycleText(request.sessionId) ||
		!isBoundedLifecycleText(request.turnId) ||
		!isBoundedLifecycleText(request.workId) ||
		!Number.isSafeInteger(request.expectedRevision) ||
		request.expectedRevision < 0 ||
		!isHash(request.progressToken)
	) {
		throw new LifecycleStoreError("LEASE_INPUT_INVALID", "continuation lease input is malformed or oversized");
	}
	const paths = managedPaths(cwd, true);
	return withStateLock(paths, options, () => {
		const loaded = loadState(paths);
		reconcileAllLastTransitions(paths, loaded.state, options);
		const state = normalizeStateForMutation(paths, loaded);
		if (state.revision !== request.expectedRevision || state.active_work_id !== request.workId) {
			return { outcome: "silent", state };
		}
		const work = selectWorkForSession(state, request.sessionId, ["active"]);
		if (work === null || work.work_id !== request.workId) return { outcome: "silent", state };
		const plan = canonicalPlan(paths, work.active_plan, false);
		if (plan.progress.total === 0 || plan.progress.remaining === 0) return { outcome: "silent", state };
		if (plan.progress.progressToken !== request.progressToken) {
			throw new LifecycleStoreError(
				"PROGRESS_TOKEN_MISMATCH",
				"continuation progress token does not match the plan",
			);
		}
		const lease = work.continuation_lease;
		const parkedDigest = parkedDigestOf(work);
		const sameQueue = (lease?.parked_digest ?? "") === parkedDigest;
		if (lease?.progress_token === request.progressToken && lease.turn_id === request.turnId && sameQueue) {
			const event = findCanonicalEvent(paths, state, lease.transition_id, options);
			if (event === undefined || event.kind !== "start_work_continuation_issued") {
				throw new LifecycleStoreError("LEASE_STATE_INVALID", "continuation lease lacks its canonical event");
			}
			return { outcome: "replay", state, event };
		}
		if (lease?.progress_token === request.progressToken && sameQueue) return { outcome: "silent", state };
		const at = options.now?.() ?? new Date().toISOString();
		// A newly parked step earns one more continuation; with nothing parked the id is the same as before.
		const transitionId = `stop-continue:${shortDigest(request.sessionId)}:${shortDigest(request.turnId)}:${request.progressToken}${parkedDigest === "" ? "" : `:${parkedDigest}`}`;
		const existing = findCanonicalEvent(paths, state, transitionId, options);
		if (existing !== undefined) {
			ensureLedgerEvent(paths, existing, options);
			return { outcome: "replay", state, event: existing };
		}
		const revision = state.revision + 1;
		const event: WorkLifecycleEvent = {
			kind: "start_work_continuation_issued",
			at,
			workId: work.work_id,
			transitionId,
			revision,
			fromWorkStatus: "active",
			toWorkStatus: "active",
			plan: work.active_plan,
			sessionId: `codex:${request.sessionId}`,
			turnId: request.turnId,
			progressToken: request.progressToken,
		};
		const nextWork: WorkStateEntry = {
			...work,
			continuation_lease: {
				progress_token: request.progressToken,
				turn_id: request.turnId,
				transition_id: transitionId,
				...(parkedDigest === "" ? {} : { parked_digest: parkedDigest }),
			},
			last_transition: event,
		};
		const history = appendHistory(state, event);
		const nextState = compactTerminalWorks({
			...state,
			schema_version: 3,
			revision,
			works: { ...state.works, [work.work_id]: nextWork },
			transition_history: history.events,
			history_floor_revision: history.floorRevision,
		});
		validateStateConsistency(nextState);
		writeStateAtomic(paths, nextState, false);
		options.afterStateWrite?.();
		ensureLedgerEvent(paths, event, options);
		return { outcome: "issued", state: nextState, event };
	});
}

export function reconcileLifecycleState(cwd: string, options: StoreOptions = {}): LifecycleState | null {
	try {
		const paths = managedPaths(cwd, true);
		return withStateLock(paths, options, () => {
			const loaded = loadState(paths);
			reconcileAllLastTransitions(paths, loaded.state, options);
			return loaded.state;
		});
	} catch (error) {
		if (error instanceof LifecycleStoreError && error.code === "STATE_MISSING") return null;
		throw error;
	}
}

export interface LedgerRepair {
	readonly repaired: boolean;
	readonly quarantined: number;
	readonly droppedDuplicates: number;
	readonly quarantinePath: string;
}

/** How a user settles a split ledger; named in every LEDGER_CONFLICT message. */
export const REPAIR_LEDGER_HINT =
	"run `node <plugin-root>/components/start-work-continuation/dist/cli.js repair-ledger --cwd <project>` to move the losing line aside";

/**
 * Settle a ledger that parallel writers split: one transition id with two different payloads (or a line that no longer
 * reads as an event). The event the state file holds for that id (its retained history or a work's last transition)
 * wins; without one, the first line wins unless any of them touches authority (a boundary, a grant or an init), which
 * is refused with nothing changed. Losing lines are appended to `ledger.quarantine.jsonl` beside the ledger, exact
 * repeats of the winner are dropped, and the ledger is rewritten atomically under the state lock.
 */
export function repairLedger(cwd: string, options: StoreOptions = {}): LedgerRepair {
	const paths = managedPaths(cwd, true);
	const quarantinePath = join(paths.litLoop, "ledger.quarantine.jsonl");
	return withStateLock(paths, options, () => {
		const nothing = { repaired: false, quarantined: 0, droppedDuplicates: 0, quarantinePath };
		if (!pathExists(paths.ledger)) return nothing;
		const state = loadState(paths).state;
		const lines = readWholeLedger(paths)
			.split(/\r?\n/u)
			.filter((line) => line.trim() !== "");
		const byId = new Map<string, { line: string; event: WorkLifecycleEvent | undefined }[]>();
		for (const line of lines) {
			let parsed: unknown;
			try {
				parsed = JSON.parse(line);
			} catch {
				continue;
			}
			if (!isRecord(parsed) || typeof parsed["transitionId"] !== "string") continue;
			const entries = byId.get(parsed["transitionId"]) ?? [];
			entries.push({ line, event: parseLifecycleEvent(parsed) });
			byId.set(parsed["transitionId"], entries);
		}
		const lose = new Set<string>();
		const drop = new Set<string>();
		for (const [id, entries] of byId) {
			const distinct = new Set(
				entries.map(({ event, line }) => (event === undefined ? line : stableEventJson(event))),
			);
			if (distinct.size <= 1 && entries.length <= 1) continue;
			const held =
				state.transition_history?.[id] ??
				Object.values(state.works)
					.map((work) => work.last_transition)
					.find((event) => event?.transitionId === id);
			if (distinct.size > 1 && held === undefined) {
				const touches = entries.some(
					({ event, line }) =>
						event === undefined ||
						event.boundary !== undefined ||
						event.grant !== undefined ||
						event.kind === "start_work_initialized" ||
						/"(?:boundary|grant)"/u.test(line),
				);
				if (touches)
					throw new LifecycleStoreError(
						"LEDGER_REPAIR_REFUSED",
						`ledger conflict on transition ${id} touches authority and no state record decides it, so repair-ledger changed nothing; inspect ${paths.ledger} and ${paths.state}`,
					);
			}
			const winner =
				held === undefined
					? entries.find(({ event }) => event !== undefined)?.event
					: entries.find(({ event }) => event !== undefined && eventsEquivalent(event, held))?.event;
			let kept = false;
			for (const entry of entries) {
				const wins = winner !== undefined && entry.event !== undefined && eventsEquivalent(entry.event, winner);
				if (wins && !kept) kept = true;
				else if (wins) drop.add(entry.line);
				else lose.add(entry.line);
			}
		}
		if (lose.size === 0 && drop.size === 0) return nothing;
		const seen = new Set<string>();
		const keptLines = lines.filter((line) => {
			if (lose.has(line)) return false;
			if (drop.has(line)) {
				if (seen.has(line)) return false;
				seen.add(line);
			}
			return true;
		});
		if (lose.size > 0) {
			const fd = openNoFollow(
				quarantinePath,
				constants.O_CREAT | constants.O_WRONLY | constants.O_APPEND,
				0o600,
				"quarantine",
			);
			try {
				writeAll(fd, Buffer.from(`${[...lose].join("\n")}\n`, "utf8"));
				fsyncSync(fd);
			} finally {
				closeSync(fd);
			}
		}
		const temp = join(paths.litLoop, `.${randomUUID()}.ledger.tmp`);
		const fd = openNoFollow(temp, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600, "ledger temp");
		try {
			writeAll(fd, Buffer.from(keptLines.length === 0 ? "" : `${keptLines.join("\n")}\n`, "utf8"));
			fsyncSync(fd);
		} finally {
			closeSync(fd);
		}
		renameSync(temp, paths.ledger);
		return {
			repaired: true,
			quarantined: lose.size,
			droppedDuplicates: lines.length - keptLines.length - lose.size,
			quarantinePath,
		};
	});
}

function readWholeLedger(paths: ManagedPaths): string {
	assertSafeLeaf(paths.ledger, "ledger");
	const fd = openNoFollow(paths.ledger, constants.O_RDONLY, undefined, "ledger");
	try {
		const size = fstatSync(fd).size;
		if (size > 4 * START_WORK_LEDGER_TAIL_BYTES)
			throw new LifecycleStoreError("LEDGER_TOO_LARGE", "ledger is too large to repair in place");
		const buffer = Buffer.alloc(size);
		return buffer.subarray(0, readInto(fd, buffer, 0)).toString("utf8");
	} finally {
		closeSync(fd);
	}
}

function managedPaths(cwd: string, createMutableDirs: boolean): ManagedPaths {
	if (!isBoundedLifecycleText(cwd)) throw new LifecycleStoreError("CWD_INVALID", "cwd is malformed or oversized");
	let canonicalCwd: string;
	try {
		canonicalCwd = realpathSync(cwd);
	} catch (error) {
		throw managedError("CWD_UNREADABLE", "cwd is unreadable", error);
	}
	assertSafeDirectory(canonicalCwd, canonicalCwd, "cwd");
	const litcodex = join(canonicalCwd, ".litcodex");
	const plans = join(litcodex, "plans");
	assertSafeDirectory(litcodex, canonicalCwd, ".litcodex");
	assertSafeDirectory(plans, canonicalCwd, "plans");
	const startWork = join(litcodex, "start-work");
	const litLoop = join(litcodex, "lit-loop");
	ensureManagedDirectory(startWork, litcodex, createMutableDirs, "start-work");
	ensureManagedDirectory(litLoop, litcodex, createMutableDirs, "lit-loop");
	const paths: ManagedPaths = {
		cwd: canonicalCwd,
		litcodex,
		plans,
		startWork,
		litLoop,
		state: join(startWork, "state.json"),
		ledger: join(litLoop, "ledger.jsonl"),
		lock: join(startWork, "state.json.lock"),
	};
	for (const [path, label] of [
		[paths.state, "state"],
		[paths.ledger, "ledger"],
		[paths.lock, "lock"],
	] as const) {
		if (pathExists(path)) assertSafeLeaf(path, label);
	}
	return paths;
}

function assertSafeDirectory(path: string, root: string, label: string): void {
	let stat: ReturnType<typeof lstatSync>;
	try {
		stat = lstatSync(path);
	} catch (error) {
		throw managedError("MANAGED_PATH_MISSING", `${label} directory is missing`, error);
	}
	if (stat.isSymbolicLink()) throw new LifecycleStoreError("MANAGED_PATH_SYMLINK", `${label} is a symbolic link`);
	if (!stat.isDirectory()) throw new LifecycleStoreError("MANAGED_PATH_INVALID", `${label} is not a directory`);
	const canonical = realpathSync(path);
	if (!isWithin(root, canonical))
		throw new LifecycleStoreError("MANAGED_PATH_ESCAPE", `${label} escapes canonical cwd`);
}

function ensureManagedDirectory(path: string, root: string, create: boolean, label: string): void {
	if (!pathExists(path)) {
		if (!create) return;
		try {
			mkdirSync(path, { mode: 0o700 });
		} catch (error) {
			if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
		}
	}
	assertSafeDirectory(path, root, label);
}

function assertSafeLeaf(path: string, label: string): void {
	const stat = lstatSync(path);
	if (stat.isSymbolicLink()) throw new LifecycleStoreError("MANAGED_PATH_SYMLINK", `${label} is a symbolic link`);
	if (!stat.isFile()) throw new LifecycleStoreError("MANAGED_PATH_INVALID", `${label} is not a regular file`);
}

function canonicalPlan(paths: ManagedPaths, input: string, allowHistoricalAbsolute: boolean): CanonicalPlan {
	if (!isBoundedLifecycleText(input)) throw new LifecycleStoreError("PLAN_PATH_INVALID", "plan path is invalid");
	let candidate: string;
	if (isAbsolute(input)) {
		if (!allowHistoricalAbsolute)
			throw new LifecycleStoreError("PLAN_PATH_INVALID", "absolute plan path is not allowed");
		candidate = input;
	} else {
		if (!/^\.litcodex\/plans\/[^/\\]+\.md$/.test(input)) {
			throw new LifecycleStoreError("PLAN_PATH_INVALID", "plan must be .litcodex/plans/*.md");
		}
		candidate = resolve(paths.cwd, input);
	}
	let canonical: string;
	try {
		const leaf = lstatSync(candidate);
		if (leaf.isSymbolicLink()) throw new LifecycleStoreError("PLAN_SYMLINK", "plan is a symbolic link");
		canonical = realpathSync(candidate);
	} catch (error) {
		if (error instanceof LifecycleStoreError) throw error;
		throw managedError("PLAN_UNREADABLE", "plan is unreadable", error);
	}
	if (dirname(canonical) !== paths.plans || !isWithin(paths.plans, canonical)) {
		throw new LifecycleStoreError("PLAN_REALPATH_ESCAPE", "plan resolves outside canonical plans root");
	}
	const relativePath = `.litcodex/plans/${basename(canonical)}`;
	const fd = openNoFollow(canonical, constants.O_RDONLY, undefined, "plan");
	try {
		const stat = fstatSync(fd);
		if (!stat.isFile()) throw new LifecycleStoreError("PLAN_NOT_REGULAR", "plan is not a regular file");
		const text = readBoundedUtf8(fd, stat.size, START_WORK_PLAN_MAX_BYTES, "PLAN_TOO_LARGE");
		return { absolutePath: canonical, relativePath, text, progress: analyzePlanProgress(text) };
	} finally {
		closeSync(fd);
	}
}

function loadState(paths: ManagedPaths): LoadedState {
	if (!pathExists(paths.state)) throw new LifecycleStoreError("STATE_MISSING", "start-work state is missing");
	assertSafeLeaf(paths.state, "state");
	const fd = openNoFollow(paths.state, constants.O_RDONLY, undefined, "state");
	let raw: string;
	try {
		const stat = fstatSync(fd);
		raw = readBoundedUtf8(fd, stat.size, START_WORK_STATE_MAX_BYTES, "STATE_TOO_LARGE");
	} finally {
		closeSync(fd);
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch (error) {
		throw managedError("STATE_INVALID_JSON", "state is not valid JSON", error);
	}
	if (!isRecord(parsed)) throw new LifecycleStoreError("STATE_INVALID", "state must be an object");
	const schema = parsed["schema_version"];
	if (schema !== 2 && schema !== 3)
		throw new LifecycleStoreError("UNSUPPORTED_SCHEMA", "unsupported start-work schema");
	const active = parsed["active_work_id"];
	if (
		(schema === 2 && typeof active !== "string") ||
		(schema === 3 && active !== null && typeof active !== "string")
	) {
		throw new LifecycleStoreError("ACTIVE_WORK_INVALID", "active_work_id is invalid");
	}
	const worksValue = parsed["works"];
	if (!isRecord(worksValue)) throw new LifecycleStoreError("STATE_INVALID", "works must be an object");
	const entries: Array<readonly [string, WorkStateEntry]> = [];
	for (const [id, value] of Object.entries(worksValue)) {
		const work = parseWork(paths, id, value, schema);
		if (work === null) throw new LifecycleStoreError("STATE_INVALID", `invalid work entry ${id}`);
		entries.push([id, work]);
	}
	const works = Object.fromEntries(entries);
	if (typeof active === "string" && (works[active] === undefined || works[active]?.work_id !== active)) {
		throw new LifecycleStoreError("ACTIVE_WORK_INVALID", "active_work_id is dangling or mismatched");
	}
	const revision = schema === 2 ? 0 : parsed["revision"];
	if (!Number.isSafeInteger(revision) || (revision as number) < 0) {
		throw new LifecycleStoreError("STATE_INVALID", "revision must be a non-negative safe integer");
	}
	const history = parseHistory(parsed["transition_history"]);
	const historyFloor = schema === 2 ? 0 : (parsed["history_floor_revision"] ?? (history === undefined ? 0 : 1));
	if (
		!Number.isSafeInteger(historyFloor) ||
		(historyFloor as number) < 0 ||
		(historyFloor as number) > (revision as number)
	) {
		throw new LifecycleStoreError("STATE_REVISION_INVALID", "history floor is inconsistent with state revision");
	}
	const notices = parseCancelNotices(parsed["cancel_notices"]);
	const state: LifecycleState = {
		...parsed,
		schema_version: 3,
		revision: revision as number,
		active_work_id: active as string | null,
		works,
		...(history === undefined ? {} : { transition_history: history }),
		...(schema === 2 ? {} : { history_floor_revision: historyFloor as number }),
		...(notices === undefined ? {} : { cancel_notices: notices }),
	};
	if (schema === 3) validateStateConsistency(state);
	return { state, sourceSchema: schema };
}

function parseWork(paths: ManagedPaths, id: string, value: unknown, schema: 2 | 3): WorkStateEntry | null {
	if (!isBoundedLifecycleText(id) || !isRecord(value)) return null;
	const activePlan = value["active_plan"];
	if (!isBoundedLifecycleText(activePlan) || (schema === 3 && !/^\.litcodex\/plans\/[^/\\]+\.md$/.test(activePlan))) {
		return null;
	}
	const sessionIds = value["session_ids"];
	const status = value["status"];
	if (schema === 3 && !Object.hasOwn(value, "worktree_path")) {
		throw new LifecycleStoreError("WORKTREE_INVALID", "schema-3 work requires its own worktree_path");
	}
	const worktree = value["worktree_path"] ?? null;
	if (
		value["work_id"] !== id ||
		!isBoundedLifecycleText(value["plan_name"], START_WORK_MAX_DISPLAY_BYTES) ||
		!Array.isArray(sessionIds) ||
		sessionIds.length === 0 ||
		!sessionIds.every((item) => isBoundedLifecycleText(item)) ||
		!isWorkStatus(status) ||
		!(worktree === null || isBoundedLifecycleText(worktree))
	)
		return null;
	const lease = parseLease(value["continuation_lease"]);
	if (value["continuation_lease"] !== undefined && lease === undefined) return null;
	const last = parseLifecycleEvent(value["last_transition"]);
	if (value["last_transition"] !== undefined && last === undefined) return null;
	// A work written after migrating an old pause is active while its last event still records the pause.
	const migratedPause = status === "active" && last?.kind === "start_work_paused" && last.toWorkStatus === "paused";
	if (
		last !== undefined &&
		(last.workId !== id || last.plan !== activePlan || (last.toWorkStatus !== status && !migratedPause))
	)
		return null;
	let authority: AuthorityEnvelope | undefined;
	try {
		authority = parseStoredAuthority(paths, value["authority"], status, schema);
	} catch (error) {
		if (error instanceof LifecycleStoreError) throw error;
		throw error;
	}
	const pending = parseBoundary(value["pending_boundary"]);
	if (value["pending_boundary"] !== undefined && pending === undefined) return null;
	if (pending !== undefined) {
		if (status !== "paused" || authority === undefined) return null;
		validateBoundaryAgainstAuthority(pending, authority, true, true);
	}
	const parked = parseParkedBoundaries(value["parked_boundaries"]);
	if (value["parked_boundaries"] !== undefined && parked === undefined) return null;
	const denied = parseDeniedBoundaries(value["denied_boundaries"]);
	if (value["denied_boundaries"] !== undefined && denied === undefined) return null;
	for (const entry of [...(parked ?? []), ...(denied ?? [])]) {
		if (authority === undefined) return null;
		validateBoundaryAgainstAuthority(entry, authority, true, true);
	}
	if (parked !== undefined && parked.length > 0 && status !== "active") return null;
	const grants = parseGrants(value["authority_grants"]);
	if (value["authority_grants"] !== undefined && grants === undefined) return null;
	if (grants !== undefined) {
		if (authority === undefined || grants.some((grant) => !grantMatchesStoredAuthority(grant, authority, status))) {
			return null;
		}
	}
	let normalizedWorktree = worktree;
	if (schema === 3) {
		if (isNonterminal(status) && authority === undefined) {
			throw new LifecycleStoreError("WORKTREE_INVALID", "nonterminal work requires authority-bound execution cwd");
		}
		const roots = authority === undefined ? [] : effectiveRoots(authority, grants ?? []);
		if (worktree === null) {
			if (isNonterminal(status) && !roots.some((root) => isWithin(root, paths.cwd))) {
				throw new LifecycleStoreError("WORKTREE_INVALID", "null worktree requires authority over canonical cwd");
			}
		} else {
			normalizedWorktree = validateStoredWorktree(worktree, roots, status);
		}
		if (status === "paused") {
			if (
				pending === undefined ||
				last === undefined ||
				last.kind !== "start_work_paused" ||
				last.fromWorkStatus !== "active" ||
				last.reasonCode === undefined ||
				!isPauseReason(last.reasonCode) ||
				last.boundary === undefined ||
				!boundariesEquivalent(last.boundary, pending)
			) {
				throw new LifecycleStoreError(
					"BOUNDARY_STATE_INVALID",
					"paused work requires its matching last pause event",
				);
			}
		}
	}
	// Read-time migration: a schema-3 run an older version paused at one boundary is now active with that step
	// parked. The raw `pending_boundary` key is dropped here so no later write carries it back.
	const migrate = schema === 3 && status === "paused" && pending !== undefined && last !== undefined;
	const parsed: Record<string, unknown> = {
		...value,
		work_id: id,
		active_plan: activePlan,
		plan_name: value["plan_name"],
		session_ids: sessionIds,
		status: migrate ? "active" : status,
		worktree_path: normalizedWorktree,
		...(authority === undefined ? {} : { authority }),
		...(pending === undefined || migrate ? {} : { pending_boundary: pending }),
		...(grants === undefined ? {} : { authority_grants: grants }),
		...(lease === undefined ? {} : { continuation_lease: lease }),
		...(last === undefined ? {} : { last_transition: last }),
		...(denied === undefined ? {} : { denied_boundaries: denied }),
	};
	delete parsed["parked_boundaries"];
	if (migrate) delete parsed["pending_boundary"];
	const queue =
		migrate && pending !== undefined && last !== undefined
			? [{ ...pending, parked_at: last.at, session_id: last.sessionId, transition_id: last.transitionId }]
			: (parked ?? []);
	if (queue.length > 0) parsed["parked_boundaries"] = queue;
	return parsed as WorkStateEntry;
}

function parseParkedBoundaries(value: unknown): readonly ParkedBoundary[] | undefined {
	if (value === undefined) return undefined;
	if (!Array.isArray(value) || value.length > MAX_PARKED_BOUNDARIES) return undefined;
	const entries: ParkedBoundary[] = [];
	for (const item of value) {
		if (!isRecord(item)) return undefined;
		const { parked_at: at, session_id: session, transition_id: transition, ...rest } = item;
		const boundary = parseBoundary(rest);
		if (
			boundary === undefined ||
			!isBoundedLifecycleText(at) ||
			!isBoundedLifecycleText(session) ||
			!isBoundedLifecycleText(transition)
		)
			return undefined;
		entries.push({ ...boundary, parked_at: at, session_id: session, transition_id: transition });
	}
	if (new Set(entries.map((entry) => entry.boundary_id)).size !== entries.length) return undefined;
	if (new Set(entries.map((entry) => `${entry.action}\0${entry.root}`)).size !== entries.length) return undefined;
	return entries;
}

function parseDeniedBoundaries(value: unknown): readonly AuthorityBoundary[] | undefined {
	if (value === undefined) return undefined;
	if (!Array.isArray(value) || value.length > MAX_DENIED_BOUNDARIES) return undefined;
	const entries = value.map(parseBoundary);
	return entries.every((entry) => entry !== undefined) ? (entries as AuthorityBoundary[]) : undefined;
}

function parseCancelNotices(value: unknown): Readonly<Record<string, CancelNotice>> | undefined {
	if (value === undefined) return undefined;
	if (!isRecord(value)) throw new LifecycleStoreError("STATE_INVALID", "cancel_notices must be an object");
	const entries = Object.entries(value);
	if (entries.length > MAX_CANCEL_NOTICES) {
		throw new LifecycleStoreError("STATE_INVALID", "cancel_notices exceeds its limit");
	}
	const notices: Array<readonly [string, CancelNotice]> = [];
	for (const [key, notice] of entries) {
		if (
			!key.startsWith("codex:") ||
			!isBoundedLifecycleText(key) ||
			!isRecord(notice) ||
			Object.keys(notice).some((field) => !["work_id", "plan_name", "by_session_id", "at"].includes(field)) ||
			!isBoundedLifecycleText(notice["work_id"]) ||
			!isBoundedLifecycleText(notice["plan_name"], START_WORK_MAX_DISPLAY_BYTES) ||
			!isBoundedLifecycleText(notice["by_session_id"]) ||
			!isBoundedLifecycleText(notice["at"])
		) {
			throw new LifecycleStoreError("STATE_INVALID", `invalid cancel notice ${key}`);
		}
		notices.push([
			key,
			{
				work_id: notice["work_id"],
				plan_name: notice["plan_name"],
				by_session_id: notice["by_session_id"],
				at: notice["at"],
			},
		]);
	}
	return Object.fromEntries(notices);
}

/**
 * Lazily migrate a schema-2 state for a write. `cancelWorkId` names the work a typed cancel is about to end: it
 * becomes terminal, and a terminal work needs no authority, so the cancel can migrate without one.
 */
function normalizeStateForMutation(
	paths: ManagedPaths,
	loaded: LoadedState,
	migrationAuthority?: AuthorityEnvelope,
	cancelWorkId?: string,
): LifecycleState {
	if (loaded.sourceSchema === 3) return loaded.state;
	const works = Object.fromEntries(
		Object.entries(loaded.state.works).map(([id, work]) => {
			const plan = canonicalPlan(paths, work.active_plan, true);
			if (isNonterminal(work.status) && migrationAuthority === undefined && id !== cancelWorkId) {
				throw new LifecycleStoreError("MIGRATION_AUTHORITY_REQUIRED", "schema-2 migration authority is required");
			}
			const authority = isNonterminal(work.status) ? migrationAuthority : work.authority;
			const worktree =
				work.worktree_path === null || authority === undefined
					? work.worktree_path
					: normalizeWorktree(work.worktree_path, authority.allowed_roots);
			return [
				id,
				{
					...work,
					active_plan: plan.relativePath,
					worktree_path: worktree,
					...(authority === undefined ? {} : { authority }),
				} satisfies WorkStateEntry,
			] as const;
		}),
	);
	const history: Record<string, WorkLifecycleEvent> = { ...(loaded.state.transition_history ?? {}) };
	for (const work of Object.values(works)) {
		if (work.last_transition !== undefined) history[work.last_transition.transitionId] = work.last_transition;
	}
	return {
		...loaded.state,
		schema_version: 3,
		revision: 0,
		works,
		transition_history: history,
		history_floor_revision: 0,
	};
}

function initEvent(
	request: InitRequest,
	plan: CanonicalPlan,
	initFingerprint: string,
	revision: number,
	at: string,
): WorkLifecycleEvent {
	return {
		kind: "start_work_initialized",
		at,
		workId: request.workId,
		transitionId: request.initId,
		revision,
		toWorkStatus: "active",
		plan: plan.relativePath,
		sessionId: `codex:${request.sessionId}`,
		progressToken: plan.progress.progressToken,
		initFingerprint,
	};
}

function initializedWork(
	request: InitRequest,
	plan: CanonicalPlan,
	authority: AuthorityEnvelope,
	worktreePath: string | null,
	event: WorkLifecycleEvent,
	at: string,
): WorkStateEntry {
	return {
		work_id: request.workId,
		active_plan: plan.relativePath,
		plan_name: request.planName,
		session_ids: [`codex:${request.sessionId}`],
		status: "active",
		worktree_path: worktreePath,
		authority,
		started_at: at,
		last_transition: event,
	};
}

function appendHistory(
	state: LifecycleState,
	event: WorkLifecycleEvent,
): { readonly events: Readonly<Record<string, WorkLifecycleEvent>>; readonly floorRevision: number } {
	const entries = [...sortedHistoryEntries(state), [event.transitionId, event] as const]
		.sort((left, right) => left[1].revision - right[1].revision)
		.slice(-START_WORK_MAX_HISTORY_EVENTS);
	return {
		events: Object.fromEntries(entries),
		floorRevision: entries[0]?.[1].revision ?? event.revision,
	};
}

function assertReplayAvailable(state: LifecycleState, expectedRevision: number): void {
	const floor = state.history_floor_revision ?? 0;
	if (floor > 0 && expectedRevision < floor) {
		throw new LifecycleStoreError("REPLAY_EXPIRED", "transition replay expired from retained history");
	}
}

function validateStateConsistency(state: LifecycleState): void {
	const nonterminal = Object.values(state.works).filter((work) => isNonterminal(work.status));
	if (state.active_work_id === null) {
		if (nonterminal.length !== 0) {
			throw new LifecycleStoreError("ACTIVE_WORK_INVALID", "nonterminal work requires active_work_id");
		}
	} else {
		const active = state.works[state.active_work_id];
		if (active === undefined || !isNonterminal(active.status) || nonterminal.length !== 1) {
			throw new LifecycleStoreError(
				"ACTIVE_WORK_INVALID",
				"schema-3 state must select exactly one nonterminal work",
			);
		}
	}
	const history = sortedHistoryEvents(state);
	if (new Set(history.map((event) => event.revision)).size !== history.length) {
		throw new LifecycleStoreError("STATE_REVISION_INVALID", "transition history revisions must be unique");
	}
	let previous = 0;
	for (const event of history) {
		if (
			event.revision <= previous ||
			event.revision > state.revision ||
			(previous > 0 && event.revision !== previous + 1)
		) {
			throw new LifecycleStoreError(
				"STATE_REVISION_INVALID",
				"transition history revisions must increase monotonically",
			);
		}
		const work = state.works[event.workId];
		if (work === undefined) {
			throw new LifecycleStoreError("STATE_REVISION_INVALID", "transition history references unknown work");
		}
		if (work.authority !== undefined && event.boundary !== undefined) {
			try {
				// A run keeps going past a parked step, so its root may be gone by the time the user answers.
				const mayBeGone =
					!isNonterminal(work.status) ||
					event.kind === "start_work_boundary_parked" ||
					event.kind === "start_work_paused";
				validateBoundaryAgainstAuthority(event.boundary, work.authority, true, mayBeGone);
			} catch {
				throw new LifecycleStoreError("AUTHORITY_INVALID", "history boundary is outside stored authority");
			}
		}
		if (
			work.authority !== undefined &&
			event.grant !== undefined &&
			!grantMatchesStoredAuthority(event.grant, work.authority, work.status)
		) {
			throw new LifecycleStoreError("AUTHORITY_INVALID", "history grant is outside stored authority");
		}
		if (
			event.grant !== undefined &&
			(event.boundary === undefined ||
				event.grant.boundary_id !== event.boundary.boundary_id ||
				event.grant.action !== event.boundary.action ||
				event.grant.root !== event.boundary.root)
		) {
			throw new LifecycleStoreError("AUTHORITY_INVALID", "history grant does not match its boundary");
		}
		previous = event.revision;
	}
	if (history.length > START_WORK_MAX_HISTORY_EVENTS) {
		throw new LifecycleStoreError("STATE_REVISION_INVALID", "transition history exceeds its retained-event limit");
	}
	if (history.length > 0) {
		if (history.at(-1)?.revision !== state.revision) {
			throw new LifecycleStoreError("STATE_REVISION_INVALID", "state revision must match newest retained event");
		}
		if ((state.history_floor_revision ?? 0) !== history[0]?.revision) {
			throw new LifecycleStoreError("STATE_REVISION_INVALID", "history floor must match oldest retained event");
		}
	} else if (state.revision !== 0) {
		throw new LifecycleStoreError("STATE_REVISION_INVALID", "nonzero revision requires retained history");
	}
	if (Object.keys(state.cancel_notices ?? {}).length > MAX_CANCEL_NOTICES) {
		throw new LifecycleStoreError("STATE_INVALID", "cancel_notices exceeds its limit");
	}
	for (const work of Object.values(state.works)) {
		const parked = work.parked_boundaries ?? [];
		if (
			parked.length > MAX_PARKED_BOUNDARIES ||
			(parked.length > 0 && (work.status !== "active" || state.active_work_id !== work.work_id)) ||
			new Set(parked.map((entry) => entry.boundary_id)).size !== parked.length
		) {
			throw new LifecycleStoreError("BOUNDARY_STATE_INVALID", "parked steps belong only to the active work");
		}
	}
	for (const work of Object.values(state.works)) {
		const last = work.last_transition;
		if (work.status === "paused" && last?.revision !== state.revision) {
			throw new LifecycleStoreError("BOUNDARY_STATE_INVALID", "paused work pause event must be the latest revision");
		}
		if (last === undefined) continue;
		if (last.revision > state.revision) {
			throw new LifecycleStoreError("STATE_REVISION_INVALID", "work transition exceeds state revision");
		}
		const retained = state.transition_history?.[last.transitionId];
		if (
			last.revision >= (state.history_floor_revision ?? 0) &&
			(retained === undefined || !eventsEquivalent(last, retained))
		) {
			throw new LifecycleStoreError("STATE_REVISION_INVALID", "work transition conflicts with retained history");
		}
	}
}

function sortedHistoryEntries(state: LifecycleState): Array<readonly [string, WorkLifecycleEvent]> {
	return Object.entries(state.transition_history ?? {}).sort((left, right) => {
		const revision = left[1].revision - right[1].revision;
		return revision === 0 ? left[0].localeCompare(right[0]) : revision;
	});
}

function sortedHistoryEvents(state: LifecycleState): WorkLifecycleEvent[] {
	return sortedHistoryEntries(state).map(([, event]) => event);
}

function compactTerminalWorks(state: LifecycleState): LifecycleState {
	const floor = state.history_floor_revision ?? 0;
	if (floor === 0) return state;
	const retainedWorkIds = new Set(sortedHistoryEvents(state).map((event) => event.workId));
	const works = Object.fromEntries(
		Object.entries(state.works).filter(([, work]) => {
			if (isNonterminal(work.status) || retainedWorkIds.has(work.work_id)) return true;
			return work.last_transition === undefined || work.last_transition.revision >= floor;
		}),
	);
	return Object.keys(works).length === Object.keys(state.works).length ? state : { ...state, works };
}

function parseLease(value: unknown): ContinuationLease | undefined {
	if (value === undefined) return undefined;
	if (!isRecord(value)) return undefined;
	const parkedDigest = value["parked_digest"];
	if (parkedDigest !== undefined && !isShortHash(parkedDigest)) return undefined;
	return isHash(value["progress_token"]) &&
		isBoundedLifecycleText(value["turn_id"]) &&
		isBoundedLifecycleText(value["transition_id"])
		? {
				progress_token: value["progress_token"],
				turn_id: value["turn_id"],
				transition_id: value["transition_id"],
				...(parkedDigest === undefined ? {} : { parked_digest: parkedDigest }),
			}
		: undefined;
}

function parseHistory(value: unknown): Readonly<Record<string, WorkLifecycleEvent>> | undefined {
	if (value === undefined) return undefined;
	if (!isRecord(value)) throw new LifecycleStoreError("STATE_INVALID", "transition_history must be an object");
	const entries: Array<readonly [string, WorkLifecycleEvent]> = [];
	for (const [id, candidate] of Object.entries(value)) {
		const event = parseLifecycleEvent(candidate);
		if (event === undefined || event.transitionId !== id) {
			throw new LifecycleStoreError("STATE_INVALID", `invalid transition_history event ${id}`);
		}
		entries.push([id, event]);
	}
	return Object.fromEntries(entries);
}

function parseLifecycleEvent(value: unknown): WorkLifecycleEvent | undefined {
	if (!isRecord(value) || Object.hasOwn(value, "reason")) return undefined;
	const allowed = new Set([
		"kind",
		"at",
		"workId",
		"transitionId",
		"revision",
		"fromWorkStatus",
		"toWorkStatus",
		"plan",
		"sessionId",
		"reasonCode",
		"turnId",
		"progressToken",
		"initFingerprint",
		"boundary",
		"grant",
		"boundaryIds",
	]);
	if (Object.keys(value).some((key) => !allowed.has(key))) return undefined;
	if (
		!isLifecycleKind(value["kind"]) ||
		!isBoundedLifecycleText(value["at"]) ||
		!isBoundedLifecycleText(value["workId"]) ||
		!isBoundedLifecycleText(value["transitionId"]) ||
		!Number.isSafeInteger(value["revision"]) ||
		(value["revision"] as number) < 0 ||
		!isWorkStatus(value["toWorkStatus"]) ||
		!isBoundedLifecycleText(value["plan"]) ||
		!isBoundedLifecycleText(value["sessionId"])
	)
		return undefined;
	if (value["fromWorkStatus"] !== undefined && !isWorkStatus(value["fromWorkStatus"])) return undefined;
	if (value["reasonCode"] !== undefined && !isReasonCode(value["reasonCode"])) return undefined;
	if (value["turnId"] !== undefined && !isBoundedLifecycleText(value["turnId"])) return undefined;
	if (value["progressToken"] !== undefined && !isHash(value["progressToken"])) return undefined;
	if (value["initFingerprint"] !== undefined && !isHash(value["initFingerprint"])) return undefined;
	const boundary = parseBoundary(value["boundary"]);
	if (value["boundary"] !== undefined && boundary === undefined) return undefined;
	const grant = parseGrant(value["grant"]);
	if (value["grant"] !== undefined && grant === undefined) return undefined;
	const ids = value["boundaryIds"];
	if (
		ids !== undefined &&
		!(Array.isArray(ids) && ids.length <= MAX_PARKED_BOUNDARIES && ids.every((id) => isBoundedLifecycleText(id)))
	)
		return undefined;
	return {
		...(value as unknown as WorkLifecycleEvent),
		...(boundary === undefined ? {} : { boundary }),
		...(grant === undefined ? {} : { grant }),
	};
}

function transitionEvent(
	state: LifecycleState,
	work: WorkStateEntry,
	request: TransitionRequest,
	target: WorkStatus,
	planPath: string,
	progressToken: string,
	at: string,
	boundary?: AuthorityBoundary,
	grant?: AuthorityGrant,
): WorkLifecycleEvent {
	return {
		kind: kindForAction(request.action),
		at,
		workId: request.workId,
		transitionId: request.transitionId,
		revision: state.revision + 1,
		fromWorkStatus: work.status,
		toWorkStatus: target,
		plan: planPath,
		sessionId: `codex:${request.sessionId}`,
		reasonCode: request.reasonCode,
		...(request.turnId === undefined ? {} : { turnId: request.turnId }),
		progressToken,
		...(boundary === undefined ? {} : { boundary }),
		...(grant === undefined ? {} : { grant }),
	};
}

function targetStatus(action: WorkTransitionAction, status: WorkStatus, reasonCode: WorkReasonCode): WorkStatus {
	// A pause parks the step and the run keeps going; a resume of a parked step keeps it going too.
	if (action === "pause" && status === "active" && isPauseReason(reasonCode)) return "active";
	if (action === "resume" && (status === "paused" || status === "active") && reasonCode === "explicit_user_resume") {
		return "active";
	}
	if (action === "cancel" && (status === "active" || status === "paused") && reasonCode === "user_cancelled") {
		return "abandoned";
	}
	if (action === "complete" && status === "active" && reasonCode === "completed") {
		return "completed";
	}
	throw new LifecycleStoreError("TRANSITION_INVALID", `cannot ${action} work from ${status} with ${reasonCode}`);
}

function kindForAction(action: WorkTransitionAction): WorkLifecycleKind {
	if (action === "pause") return "start_work_boundary_parked";
	if (action === "resume") return "start_work_resumed";
	if (action === "cancel") return "start_work_cancelled";
	return "start_work_completed";
}

function requestMatchesEvent(request: TransitionRequest, event: WorkLifecycleEvent): boolean {
	// An old pause transition id still replays: older versions recorded it as `start_work_paused`.
	const kindMatches =
		event.kind === kindForAction(request.action) ||
		(request.action === "pause" && event.kind === "start_work_paused");
	return (
		kindMatches &&
		event.workId === request.workId &&
		event.sessionId === `codex:${request.sessionId}` &&
		event.reasonCode === request.reasonCode &&
		event.turnId === request.turnId &&
		authorityReplayValueEqual(event.boundary, request.boundary) &&
		authorityReplayValueEqual(event.grant, request.grant)
	);
}

function reconcileAllLastTransitions(paths: ManagedPaths, state: LifecycleState, options: StoreOptions): void {
	const newest = Object.values(state.works)
		.map((work) => work.last_transition)
		.filter((event): event is WorkLifecycleEvent => event !== undefined)
		.sort((left, right) => right.revision - left.revision)[0];
	if (newest !== undefined && newest.revision === state.revision) ensureLedgerEvent(paths, newest, options);
}

function findCanonicalEvent(
	paths: ManagedPaths,
	state: LifecycleState,
	transitionId: string,
	options: StoreOptions,
): WorkLifecycleEvent | undefined {
	const retained = state.transition_history?.[transitionId];
	const scanned = scanLedgerForTransition(paths, transitionId, options);
	if (scanned.conflict)
		throw new LifecycleStoreError(
			"LEDGER_CONFLICT",
			`transition id has conflicting ledger payloads; ${REPAIR_LEDGER_HINT}`,
		);
	if (retained !== undefined && scanned.event !== undefined && !eventsEquivalent(retained, scanned.event)) {
		throw new LifecycleStoreError(
			"LEDGER_CONFLICT",
			`retained transition conflicts with lifecycle ledger; ${REPAIR_LEDGER_HINT}`,
		);
	}
	const canonical = retained ?? scanned.event;
	if (retained === undefined && canonical !== undefined && canonical.revision < (state.history_floor_revision ?? 0)) {
		throw new LifecycleStoreError("REPLAY_EXPIRED", "transition replay expired from retained history");
	}
	return canonical;
}

function ensureLedgerEvent(paths: ManagedPaths, event: WorkLifecycleEvent, options: StoreOptions): void {
	const scanned = scanLedgerForTransition(paths, event.transitionId, options);
	if (scanned.conflict || (scanned.event !== undefined && !eventsEquivalent(scanned.event, event))) {
		throw new LifecycleStoreError(
			"LEDGER_CONFLICT",
			`transition id has a conflicting ledger payload; ${REPAIR_LEDGER_HINT}`,
		);
	}
	if (scanned.event !== undefined) return;
	appendLedgerEvent(paths, event);
}

function scanLedgerForTransition(paths: ManagedPaths, transitionId: string, options: StoreOptions): LedgerScan {
	if (!pathExists(paths.ledger)) return { conflict: false };
	assertSafeLeaf(paths.ledger, "ledger");
	const fd = openNoFollow(paths.ledger, constants.O_RDONLY, undefined, "ledger");
	try {
		const stat = fstatSync(fd);
		const bytes = Math.min(stat.size, START_WORK_LEDGER_TAIL_BYTES);
		const offset = Math.max(0, stat.size - bytes);
		const buffer = Buffer.alloc(bytes);
		const read = readInto(fd, buffer, offset);
		options.onLedgerRead?.(read, offset);
		let text = buffer.subarray(0, read).toString("utf8");
		if (offset > 0) text = text.slice(Math.max(0, text.indexOf("\n") + 1));
		let event: WorkLifecycleEvent | undefined;
		let conflict = false;
		for (const line of text.split(/\r?\n/)) {
			let parsed: unknown;
			try {
				parsed = JSON.parse(line);
			} catch {
				continue;
			}
			if (!isRecord(parsed) || parsed["transitionId"] !== transitionId) continue;
			const candidate = parseLifecycleEvent(parsed);
			if (candidate === undefined) {
				conflict = true;
				continue;
			}
			if (event !== undefined && !eventsEquivalent(event, candidate)) conflict = true;
			event ??= candidate;
		}
		return { ...(event === undefined ? {} : { event }), conflict };
	} finally {
		closeSync(fd);
	}
}

function appendLedgerEvent(paths: ManagedPaths, event: WorkLifecycleEvent): void {
	const fd = openNoFollow(paths.ledger, constants.O_CREAT | constants.O_RDWR | constants.O_APPEND, 0o600, "ledger");
	try {
		const stat = fstatSync(fd);
		if (!stat.isFile()) throw new LifecycleStoreError("LEDGER_INVALID", "ledger is not a regular file");
		if (stat.size > 0) {
			const last = Buffer.alloc(1);
			readSync(fd, last, 0, 1, stat.size - 1);
			if (last[0] !== 0x0a) writeAll(fd, Buffer.from("\n"));
		}
		writeAll(fd, Buffer.from(`${stableEventJson(event)}\n`, "utf8"));
		fsyncSync(fd);
	} finally {
		closeSync(fd);
	}
}

/**
 * On Windows a rename over a file that a scanner or the indexer holds open fails for a moment with EPERM, EACCES or
 * EBUSY; it is tried again for up to about one second. Elsewhere it is a plain rename.
 */
function renameRetrying(from: string, to: string): void {
	for (let attempt = 0; ; attempt += 1) {
		try {
			renameSync(from, to);
			return;
		} catch (error) {
			const code = (error as NodeJS.ErrnoException).code;
			if (process.platform !== "win32" || attempt >= 20 || !["EPERM", "EACCES", "EBUSY"].includes(code ?? ""))
				throw error;
			Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
		}
	}
}

function writeStateAtomic(paths: ManagedPaths, state: LifecycleState, createOnly: boolean): void {
	const serialized = `${JSON.stringify(state, null, 2)}\n`;
	if (Buffer.byteLength(serialized, "utf8") > START_WORK_STATE_MAX_BYTES) {
		throw new LifecycleStoreError("STATE_WRITE_TOO_LARGE", "state write would exceed the readable state limit");
	}
	const temp = join(paths.startWork, `.${randomUUID()}.state.tmp`);
	const fd = openNoFollow(temp, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600, "state temp");
	try {
		writeAll(fd, Buffer.from(serialized, "utf8"));
		fsyncSync(fd);
	} finally {
		closeSync(fd);
	}
	try {
		if (createOnly) {
			linkSync(temp, paths.state);
			unlinkSync(temp);
		} else {
			renameRetrying(temp, paths.state);
		}
	} catch (error) {
		try {
			unlinkSync(temp);
		} catch {
			// Preserve the primary atomic-write failure.
		}
		throw managedError(createOnly ? "STATE_EXISTS" : "STATE_WRITE_FAILED", "atomic state write failed", error);
	}
}

function withStateLock<T>(paths: ManagedPaths, options: StoreOptions, operation: () => T): T {
	const staleMs = Math.min(LOCK_STALE_MS, Math.max(0, options.staleLockMs ?? LOCK_STALE_MS));
	const owner = acquireLock(paths, options.nowMs ?? Date.now, staleMs);
	try {
		return operation();
	} finally {
		releaseLock(paths.lock, owner);
	}
}

function acquireLock(paths: ManagedPaths, nowMs: () => number, staleMs = LOCK_STALE_MS): LockOwner {
	for (let attempt = 0; attempt < LOCK_ATTEMPTS; attempt += 1) {
		const body = JSON.stringify({ token: randomUUID(), createdAt: nowMs(), pid: process.pid });
		try {
			const fd = openNoFollow(paths.lock, constants.O_CREAT | constants.O_EXCL | constants.O_RDWR, 0o600, "lock");
			writeAll(fd, Buffer.from(body, "utf8"));
			fsyncSync(fd);
			const stat = fstatSync(fd, { bigint: true });
			return { fd, body, dev: stat.dev, ino: stat.ino };
		} catch (error) {
			if (!isCode(error, "EEXIST")) throw error;
			try {
				tryRemoveStaleLock(paths.lock, nowMs(), staleMs);
			} catch (gone) {
				// Its holder freed the lock while this caller looked at it: the next attempt takes it.
				if (!isCode(gone, "ENOENT")) throw gone;
			}
		}
	}
	throw new LifecycleStoreError(
		"LOCK_BUSY",
		`start-work state lock is busy: ${paths.lock} (${describeLockHolder(paths.lock, nowMs())})`,
	);
}

/** Who holds the lock, for the busy error: pid and age, or that the lock has no owner record. */
function describeLockHolder(path: string, nowMs: number): string {
	try {
		const fd = openNoFollow(path, constants.O_RDONLY, undefined, "lock");
		let text: string;
		try {
			const buffer = Buffer.alloc(4096);
			text = buffer.subarray(0, readInto(fd, buffer, 0)).toString("utf8");
		} finally {
			closeSync(fd);
		}
		const parsed: unknown = JSON.parse(text);
		if (isRecord(parsed) && typeof parsed["createdAt"] === "number") {
			const pid = typeof parsed["pid"] === "number" ? `pid ${parsed["pid"]}` : "no pid";
			return `held by ${pid} for ${Math.max(0, Math.round((nowMs - parsed["createdAt"]) / 1000))} s`;
		}
	} catch {
		// An empty, truncated or vanished lock falls through to the ownerless description.
	}
	return "no owner record";
}

function tryRemoveStaleLock(path: string, nowMs: number, staleMs = LOCK_STALE_MS): void {
	const stat = lstatSync(path, { bigint: true });
	if (stat.isSymbolicLink()) throw new LifecycleStoreError("MANAGED_PATH_SYMLINK", "lock is a symbolic link");
	if (!stat.isFile()) return;
	const fd = openNoFollow(path, constants.O_RDONLY, undefined, "lock");
	try {
		const fdStat = fstatSync(fd, { bigint: true });
		const size = Number(fdStat.size > 4096n ? 4096n : fdStat.size);
		const buffer = Buffer.alloc(size);
		const read = readInto(fd, buffer, 0);
		const text = buffer.subarray(0, read).toString("utf8");
		let createdAt: number | null = null;
		let pid: unknown;
		try {
			const parsed: unknown = JSON.parse(text);
			if (isRecord(parsed) && typeof parsed["createdAt"] === "number") {
				createdAt = parsed["createdAt"];
				pid = parsed["pid"];
			}
		} catch {
			// An empty or truncated lock has no owner record; its file age decides below.
		}
		let stale: boolean;
		if (createdAt === null) {
			const mtimeMs = Number(fdStat.mtimeMs);
			stale = mtimeMs <= nowMs && nowMs - mtimeMs > staleMs;
		} else {
			const age = nowMs - createdAt;
			stale = age >= 0 && (age > LOCK_CEILING_MS || (age > staleMs && holderGone(pid)));
		}
		if (stale) removeJudgedLock(path, (current) => sameFile(current, fdStat));
	} finally {
		closeSync(fd);
	}
}

/** A takeover takes a moment; a claim older than this was left by a caller that died during one. */
const TAKEOVER_STALE_MS = 10_000;

/**
 * Removes the lock a caller judged abandoned. Another caller may have taken it over since, and a new holder's lock may
 * stand at the same path. So one caller at a time holds the claim beside the lock, and under it `judged` looks at the
 * lock again; one it does not know stays. A caller that finds the claim taken returns and judges the lock again.
 * Throws ENOENT when the lock is already gone.
 */
export function removeJudgedLock(path: string, judged: (current: BigIntStats) => boolean): void {
	const claim = `${path}.takeover`;
	try {
		closeSync(openSync(claim, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600));
	} catch (error) {
		if (!isCode(error, "EEXIST")) throw error;
		if (Date.now() - lstatSync(claim).mtimeMs > TAKEOVER_STALE_MS) unlinkSync(claim);
		return;
	}
	try {
		if (judged(lstatSync(path, { bigint: true }))) unlinkSync(path);
	} finally {
		unlinkSync(claim);
	}
}

/**
 * An old lock is taken over only when the process that wrote it is gone. A lock without a `pid` predates that
 * field, so its age alone decides; a `pid` that is not a positive integer, or a process that still answers
 * (EPERM included), keeps the lock busy.
 */
function holderGone(pid: unknown): boolean {
	if (pid === undefined) return true;
	if (typeof pid !== "number" || !Number.isSafeInteger(pid) || pid <= 0) return false;
	try {
		process.kill(pid, 0);
		return false;
	} catch (error) {
		return isCode(error, "ESRCH");
	}
}

/**
 * Two stats name one file. On Windows an older Node reports device 0 from `lstat` and the volume serial from `fstat`
 * for the same file, so there the file index alone decides (it is unique within the volume).
 */
export function sameFile(
	left: { readonly dev: number | bigint; readonly ino: number | bigint },
	right: { readonly dev: number | bigint; readonly ino: number | bigint },
	platform: NodeJS.Platform = process.platform,
): boolean {
	return left.ino === right.ino && (platform === "win32" || left.dev === right.dev);
}

function releaseLock(path: string, owner: LockOwner): void {
	try {
		if (pathExists(path)) {
			const current = lstatSync(path, { bigint: true });
			const held = fstatSync(owner.fd, { bigint: true });
			const body = readFdText(owner.fd, Number(held.size));
			if (sameFile(current, owner) && sameFile(held, owner) && body === owner.body) {
				unlinkSync(path);
			}
		}
	} finally {
		closeSync(owner.fd);
	}
}

function validateInitRequest(cwd: string, request: InitRequest): void {
	if (
		!isBoundedLifecycleText(cwd) ||
		!isBoundedLifecycleText(request.initId) ||
		!isBoundedLifecycleText(request.workId) ||
		!isBoundedLifecycleText(request.plan) ||
		!isBoundedLifecycleText(request.planName, START_WORK_MAX_DISPLAY_BYTES) ||
		!isBoundedLifecycleText(request.sessionId) ||
		!Number.isSafeInteger(request.expectedRevision) ||
		request.expectedRevision < 0 ||
		!(
			request.worktreePath === undefined ||
			request.worktreePath === null ||
			isBoundedLifecycleText(request.worktreePath)
		)
	) {
		throw new LifecycleStoreError("INIT_INPUT_INVALID", "init input is malformed or oversized");
	}
	if (Buffer.byteLength(stableJson(request), "utf8") > START_WORK_MAX_INIT_BYTES) {
		throw new LifecycleStoreError("INIT_INPUT_TOO_LARGE", "init payload exceeds its total byte budget");
	}
}

function validateTransitionRequest(cwd: string, request: TransitionRequest): void {
	if (
		!isBoundedLifecycleText(cwd) ||
		!isTransitionAction(request.action) ||
		!Number.isSafeInteger(request.expectedRevision) ||
		request.expectedRevision < 0 ||
		!isBoundedLifecycleText(request.sessionId) ||
		!isBoundedLifecycleText(request.transitionId) ||
		!isBoundedLifecycleText(request.workId) ||
		!isReasonCode(request.reasonCode) ||
		(request.boundary !== undefined && parseBoundary(request.boundary) === undefined) ||
		(request.grant !== undefined && parseGrant(request.grant) === undefined)
	) {
		throw new LifecycleStoreError("TRANSITION_INPUT_INVALID", "transition input is malformed or oversized");
	}
	if (request.turnId !== undefined && !isBoundedLifecycleText(request.turnId)) {
		throw new LifecycleStoreError("TRANSITION_INPUT_INVALID", "transition turn id is malformed or oversized");
	}
	if (request.action === "pause" && (request.boundary === undefined || !isPauseReason(request.reasonCode))) {
		throw new LifecycleStoreError("TRANSITION_INPUT_INVALID", "pause requires a boundary and blocker reason");
	}
	if (request.action === "resume" && (request.boundary === undefined || request.grant === undefined)) {
		throw new LifecycleStoreError("TRANSITION_INPUT_INVALID", "resume requires boundary and grant");
	}
	if (
		(request.action === "cancel" || request.action === "complete") &&
		(request.boundary !== undefined || request.grant !== undefined)
	) {
		throw new LifecycleStoreError("TRANSITION_INPUT_INVALID", "terminal transitions do not accept boundary or grant");
	}
}

function normalizeAuthority(paths: ManagedPaths, input: InitRequest["authority"]): AuthorityEnvelope {
	if (
		!isRecord(input) ||
		!isBoundedLifecycleText(input.authorityId) ||
		!validStringArray(input.allowedRoots) ||
		!validStringArray(input.allowedActions) ||
		!validStringArray(input.forbiddenActions)
	) {
		throw new LifecycleStoreError("AUTHORITY_INVALID", "authority envelope is malformed or oversized");
	}
	if (Buffer.byteLength(stableJson(input), "utf8") > START_WORK_MAX_AUTHORITY_BYTES) {
		throw new LifecycleStoreError("AUTHORITY_BUDGET_EXCEEDED", "authority envelope exceeds its total byte budget");
	}
	const allowedRoots = input.allowedRoots.map((root) => {
		if (!isAbsolute(root)) throw new LifecycleStoreError("AUTHORITY_INVALID", "allowed roots must be absolute");
		const canonical = realpathSync(root);
		assertSafeDirectory(canonical, canonical, "allowed root");
		return canonical;
	});
	if (new Set(allowedRoots).size !== allowedRoots.length) {
		throw new LifecycleStoreError("AUTHORITY_INVALID", "allowed roots must be unique");
	}
	if (
		new Set(input.allowedActions).size !== input.allowedActions.length ||
		new Set(input.forbiddenActions).size !== input.forbiddenActions.length
	) {
		throw new LifecycleStoreError("AUTHORITY_INVALID", "authority actions must be unique");
	}
	if (input.allowedActions.some((action) => input.forbiddenActions.includes(action))) {
		throw new LifecycleStoreError("AUTHORITY_INVALID", "allowed and forbidden actions overlap");
	}
	if (!allowedRoots.some((root) => isWithin(root, paths.cwd))) {
		throw new LifecycleStoreError("AUTHORITY_INVALID", "authority allowed_roots do not contain cwd");
	}
	return {
		authority_id: input.authorityId,
		allowed_roots: allowedRoots,
		allowed_actions: [...input.allowedActions],
		forbidden_actions: [...input.forbiddenActions],
	};
}

function normalizeWorktree(value: string | null, allowedRoots: readonly string[]): string | null {
	if (value === null) return null;
	if (!isAbsolute(value)) throw new LifecycleStoreError("WORKTREE_INVALID", "worktree path must be absolute");
	const canonical = realpathSync(value);
	assertSafeDirectory(canonical, canonical, "worktree");
	if (!allowedRoots.some((root) => isWithin(root, canonical))) {
		throw new LifecycleStoreError("WORKTREE_INVALID", "worktree is outside authority allowed_roots");
	}
	return canonical;
}

function validStringArray(value: unknown): value is readonly string[] {
	return (
		Array.isArray(value) &&
		value.length > 0 &&
		value.length <= MAX_AUTHORITY_ITEMS &&
		value.every((item) => isBoundedLifecycleText(item))
	);
}

function parseStoredAuthority(
	paths: ManagedPaths,
	value: unknown,
	status: WorkStatus,
	schema: 2 | 3,
): AuthorityEnvelope | undefined {
	if (value === undefined) {
		if (schema === 3 && isNonterminal(status)) {
			throw new LifecycleStoreError("AUTHORITY_INVALID", "active or paused schema-3 work requires authority");
		}
		return undefined;
	}
	if (!isRecord(value)) throw new LifecycleStoreError("AUTHORITY_INVALID", "stored authority must be an object");
	const allowed = new Set(["authority_id", "allowed_roots", "allowed_actions", "forbidden_actions"]);
	if (Object.keys(value).some((key) => !allowed.has(key))) {
		throw new LifecycleStoreError("AUTHORITY_INVALID", "stored authority contains unknown fields");
	}
	if (
		!isBoundedLifecycleText(value["authority_id"]) ||
		!validStringArray(value["allowed_roots"]) ||
		!validStringArray(value["allowed_actions"]) ||
		!validStringArray(value["forbidden_actions"])
	) {
		throw new LifecycleStoreError("AUTHORITY_INVALID", "stored authority is malformed or oversized");
	}
	if (Buffer.byteLength(stableJson(value), "utf8") > START_WORK_MAX_AUTHORITY_BYTES) {
		throw new LifecycleStoreError("AUTHORITY_INVALID", "stored authority exceeds its total byte budget");
	}
	const roots = value["allowed_roots"];
	for (const root of roots) {
		if (!isAbsolute(root))
			throw new LifecycleStoreError("AUTHORITY_INVALID", "stored allowed roots must be absolute");
		if (!isNonterminal(status)) {
			if (resolve(root) !== root) {
				throw new LifecycleStoreError(
					"AUTHORITY_INVALID",
					"terminal stored roots must be normalized absolute paths",
				);
			}
			try {
				if (realpathSync(root) !== root) {
					throw new LifecycleStoreError("AUTHORITY_INVALID", "terminal stored roots must remain canonical");
				}
				assertSafeDirectory(root, root, "allowed root");
			} catch (error) {
				if (error instanceof LifecycleStoreError) throw error;
				if (!isCode(error, "ENOENT"))
					throw managedError("AUTHORITY_INVALID", "stored allowed root is unreadable", error);
			}
			continue;
		}
		let canonical: string;
		try {
			canonical = realpathSync(root);
		} catch (error) {
			throw managedError("AUTHORITY_INVALID", "stored allowed root is unreadable", error);
		}
		if (canonical !== root)
			throw new LifecycleStoreError("AUTHORITY_INVALID", "stored allowed roots must be canonical");
		assertSafeDirectory(root, root, "allowed root");
	}
	if (new Set(roots).size !== roots.length)
		throw new LifecycleStoreError("AUTHORITY_INVALID", "stored roots must be unique");
	const allowedActions = value["allowed_actions"];
	const forbiddenActions = value["forbidden_actions"];
	if (
		new Set(allowedActions).size !== allowedActions.length ||
		new Set(forbiddenActions).size !== forbiddenActions.length ||
		allowedActions.some((action) => forbiddenActions.includes(action))
	) {
		throw new LifecycleStoreError("AUTHORITY_INVALID", "stored authority actions are inconsistent");
	}
	if (isNonterminal(status) && !roots.some((root) => isWithin(root, paths.cwd))) {
		throw new LifecycleStoreError("AUTHORITY_INVALID", "stored authority does not contain canonical cwd");
	}
	return {
		authority_id: value["authority_id"],
		allowed_roots: [...roots],
		allowed_actions: [...allowedActions],
		forbidden_actions: [...forbiddenActions],
	};
}

function validateStoredWorktree(value: string, allowedRoots: readonly string[], status: WorkStatus): string {
	if (!isAbsolute(value)) throw new LifecycleStoreError("WORKTREE_INVALID", "stored worktree must be absolute");
	let canonical: string;
	try {
		canonical = realpathSync(value);
	} catch (error) {
		if (!isNonterminal(status) && resolve(value) === value && isCode(error, "ENOENT")) return value;
		throw managedError("WORKTREE_INVALID", "stored worktree is unreadable", error);
	}
	if (canonical !== value) throw new LifecycleStoreError("WORKTREE_INVALID", "stored worktree must be canonical");
	assertSafeDirectory(value, value, "worktree");
	if (allowedRoots.length > 0 && !allowedRoots.some((root) => isWithin(root, value))) {
		throw new LifecycleStoreError("WORKTREE_INVALID", "stored worktree is outside authority roots");
	}
	return value;
}

function parseBoundary(value: unknown): AuthorityBoundary | undefined {
	if (!isRecord(value)) return undefined;
	const allowed = new Set(["boundary_id", "authority_id", "action", "root"]);
	if (Object.keys(value).some((key) => !allowed.has(key))) return undefined;
	return isBoundedLifecycleText(value["boundary_id"]) &&
		isBoundedLifecycleText(value["authority_id"]) &&
		isBoundedLifecycleText(value["action"]) &&
		isBoundedLifecycleText(value["root"])
		? {
				boundary_id: value["boundary_id"],
				authority_id: value["authority_id"],
				action: value["action"],
				root: value["root"],
			}
		: undefined;
}

function parseGrant(value: unknown): AuthorityGrant | undefined {
	if (!isRecord(value)) return undefined;
	const allowed = new Set(["grant_id", "authority_id", "boundary_id", "action", "root"]);
	if (Object.keys(value).some((key) => !allowed.has(key))) return undefined;
	return isBoundedLifecycleText(value["grant_id"]) &&
		isBoundedLifecycleText(value["authority_id"]) &&
		isBoundedLifecycleText(value["boundary_id"]) &&
		isBoundedLifecycleText(value["action"]) &&
		isBoundedLifecycleText(value["root"])
		? {
				grant_id: value["grant_id"],
				authority_id: value["authority_id"],
				boundary_id: value["boundary_id"],
				action: value["action"],
				root: value["root"],
			}
		: undefined;
}

function parseGrants(value: unknown): readonly AuthorityGrant[] | undefined {
	if (value === undefined) return undefined;
	if (!Array.isArray(value) || value.length > MAX_AUTHORITY_GRANTS) return undefined;
	const grants = value.map(parseGrant);
	if (grants.some((grant) => grant === undefined)) return undefined;
	const defined = grants as AuthorityGrant[];
	if (new Set(defined.map((grant) => grant.grant_id)).size !== defined.length) return undefined;
	return defined;
}

function normalizeBoundary(value: AuthorityBoundary, authority: AuthorityEnvelope): AuthorityBoundary {
	const parsed = parseBoundary(value);
	if (parsed === undefined) throw new LifecycleStoreError("BOUNDARY_INVALID", "authority boundary is malformed");
	let root: string;
	try {
		root = realpathSync(parsed.root);
	} catch (error) {
		throw managedError("BOUNDARY_INVALID", "authority boundary root is unreadable", error);
	}
	const normalized = { ...parsed, root };
	validateBoundaryAgainstAuthority(normalized, authority, false);
	return normalized;
}

function validateBoundaryAgainstAuthority(
	boundary: AuthorityBoundary,
	authority: AuthorityEnvelope,
	requireCanonical: boolean,
	allowMissing = false,
): void {
	if (boundary.authority_id !== authority.authority_id) {
		throw new LifecycleStoreError("BOUNDARY_MISMATCH", "boundary authority identity does not match work authority");
	}
	if (authority.forbidden_actions.includes(boundary.action)) {
		throw new LifecycleStoreError("BOUNDARY_MISMATCH", "boundary action is permanently forbidden");
	}
	if (!isAbsolute(boundary.root)) throw new LifecycleStoreError("BOUNDARY_MISMATCH", "boundary root must be absolute");
	let canonical: string;
	try {
		canonical = realpathSync(boundary.root);
	} catch (error) {
		if (allowMissing && resolve(boundary.root) === boundary.root && isCode(error, "ENOENT")) return;
		throw error;
	}
	if (requireCanonical && canonical !== boundary.root) {
		throw new LifecycleStoreError("BOUNDARY_MISMATCH", "stored boundary root must be canonical");
	}
}

function normalizeGrant(
	value: AuthorityGrant,
	authority: AuthorityEnvelope,
	boundary: AuthorityBoundary | undefined,
): AuthorityGrant {
	const parsed = parseGrant(value);
	if (parsed === undefined || boundary === undefined) {
		throw new LifecycleStoreError("GRANT_INVALID", "authority grant is malformed or lacks a boundary");
	}
	const root = realpathSync(parsed.root);
	const normalized = { ...parsed, root };
	if (!grantMatchesAuthority(normalized, authority) || normalized.boundary_id !== boundary.boundary_id) {
		throw new LifecycleStoreError("GRANT_MISMATCH", "grant does not match pending boundary and authority");
	}
	if (normalized.action !== boundary.action || normalized.root !== boundary.root) {
		throw new LifecycleStoreError("GRANT_MISMATCH", "grant action or root does not match pending boundary");
	}
	return normalized;
}

function grantMatchesAuthority(grant: AuthorityGrant, authority: AuthorityEnvelope): boolean {
	try {
		return (
			grant.authority_id === authority.authority_id &&
			!authority.forbidden_actions.includes(grant.action) &&
			isAbsolute(grant.root) &&
			realpathSync(grant.root) === grant.root
		);
	} catch {
		return false;
	}
}

function grantMatchesStoredAuthority(grant: AuthorityGrant, authority: AuthorityEnvelope, status: WorkStatus): boolean {
	if (grantMatchesAuthority(grant, authority)) return true;
	return (
		!isNonterminal(status) &&
		grant.authority_id === authority.authority_id &&
		!authority.forbidden_actions.includes(grant.action) &&
		isAbsolute(grant.root) &&
		resolve(grant.root) === grant.root &&
		!pathExists(grant.root)
	);
}

function grantMatchesBoundary(grant: AuthorityGrant, boundary: AuthorityBoundary): boolean {
	return (
		grant.authority_id === boundary.authority_id &&
		grant.boundary_id === boundary.boundary_id &&
		grant.action === boundary.action &&
		grant.root === boundary.root
	);
}

function authorityAuthorizesBoundary(authority: AuthorityEnvelope, boundary: AuthorityBoundary): boolean {
	return (
		authority.allowed_actions.includes(boundary.action) &&
		authority.allowed_roots.some((root) => isWithin(root, boundary.root))
	);
}

function grantAuthorizesBoundary(grant: AuthorityGrant, boundary: AuthorityBoundary): boolean {
	return (
		grant.authority_id === boundary.authority_id &&
		grant.action === boundary.action &&
		isWithin(grant.root, boundary.root)
	);
}

function effectiveRoots(authority: AuthorityEnvelope, grants: readonly AuthorityGrant[]): readonly string[] {
	return [...new Set([...authority.allowed_roots, ...grants.map((grant) => grant.root)])];
}

function boundariesEquivalent(left: AuthorityBoundary, right: AuthorityBoundary): boolean {
	return stableJson(left) === stableJson(right);
}

function openNoFollow(path: string, flags: number, mode: number | undefined, label: string): number {
	try {
		return mode === undefined ? openSync(path, flags | O_NOFOLLOW) : openSync(path, flags | O_NOFOLLOW, mode);
	} catch (error) {
		if (isCode(error, "ELOOP")) throw new LifecycleStoreError("MANAGED_PATH_SYMLINK", `${label} is a symbolic link`);
		throw error;
	}
}

function readBoundedUtf8(fd: number, size: number, max: number, code: string): string {
	if (size > max) throw new LifecycleStoreError(code, "managed file exceeds its byte limit");
	return readFdText(fd, size);
}

function readFdText(fd: number, size: number): string {
	const buffer = Buffer.alloc(size);
	const read = readInto(fd, buffer, 0);
	return buffer.subarray(0, read).toString("utf8");
}

function readInto(fd: number, buffer: Buffer, position: number): number {
	let total = 0;
	while (total < buffer.byteLength) {
		const read = readSync(fd, buffer, total, buffer.byteLength - total, position + total);
		if (read === 0) break;
		total += read;
	}
	return total;
}

function writeAll(fd: number, buffer: Buffer): void {
	let offset = 0;
	while (offset < buffer.byteLength) offset += writeSync(fd, buffer, offset, buffer.byteLength - offset);
}

function eventsEquivalent(left: WorkLifecycleEvent, right: WorkLifecycleEvent): boolean {
	return stableEventJson(left) === stableEventJson(right);
}

function stableEventJson(event: WorkLifecycleEvent): string {
	return JSON.stringify({
		kind: event.kind,
		at: event.at,
		workId: event.workId,
		transitionId: event.transitionId,
		revision: event.revision,
		...(event.fromWorkStatus === undefined ? {} : { fromWorkStatus: event.fromWorkStatus }),
		toWorkStatus: event.toWorkStatus,
		plan: event.plan,
		sessionId: event.sessionId,
		...(event.reasonCode === undefined ? {} : { reasonCode: event.reasonCode }),
		...(event.turnId === undefined ? {} : { turnId: event.turnId }),
		...(event.progressToken === undefined ? {} : { progressToken: event.progressToken }),
		...(event.initFingerprint === undefined ? {} : { initFingerprint: event.initFingerprint }),
		...(event.boundary === undefined ? {} : { boundary: event.boundary }),
		...(event.grant === undefined ? {} : { grant: event.grant }),
		...(event.boundaryIds === undefined ? {} : { boundaryIds: event.boundaryIds }),
	});
}

function optionalStableEqual(left: unknown, right: unknown): boolean {
	if (left === undefined || right === undefined) return left === right;
	return stableJson(left) === stableJson(right);
}

function authorityReplayValueEqual(left: unknown, right: unknown): boolean {
	if (left === undefined || right === undefined) return left === right;
	if (!isRecord(left) || !isRecord(right)) return false;
	const leftRoot = left["root"];
	const rightRoot = right["root"];
	if (typeof leftRoot !== "string" || typeof rightRoot !== "string") return optionalStableEqual(left, right);
	try {
		return (
			stableJson({ ...left, root: realpathSync(leftRoot) }) ===
			stableJson({ ...right, root: realpathSync(rightRoot) })
		);
	} catch {
		return false;
	}
}

function stableJson(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
	if (isRecord(value)) {
		return `{${Object.keys(value)
			.sort()
			.map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`)
			.join(",")}}`;
	}
	return JSON.stringify(value);
}

function pathExists(path: string): boolean {
	try {
		lstatSync(path);
		return true;
	} catch (error) {
		if (isCode(error, "ENOENT")) return false;
		throw error;
	}
}

function isWithin(root: string, candidate: string): boolean {
	const rel = relative(root, candidate);
	return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

function managedError(code: string, message: string, cause: unknown): LifecycleStoreError {
	return new LifecycleStoreError(code, cause instanceof Error ? `${message}: ${cause.message}` : message);
}

function digest(value: string): string {
	return createHash("sha256").update(value).digest("hex");
}

function shortDigest(value: string): string {
	return digest(value).slice(0, 16);
}

function isHash(value: unknown): value is string {
	return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

function isShortHash(value: unknown): value is string {
	return typeof value === "string" && /^[a-f0-9]{16}$/.test(value);
}

function isPauseReason(value: WorkReasonCode): boolean {
	return value === "authorization_required" || value === "credential_required" || value === "host_capability_required";
}

function isReasonCode(value: unknown): value is WorkReasonCode {
	return (
		value === "authorization_required" ||
		value === "credential_required" ||
		value === "host_capability_required" ||
		value === "explicit_user_resume" ||
		value === "user_cancelled" ||
		value === "completed"
	);
}

function isLifecycleKind(value: unknown): value is WorkLifecycleKind {
	return (
		value === "start_work_initialized" ||
		value === "start_work_continuation_issued" ||
		value === "start_work_paused" ||
		value === "start_work_resumed" ||
		value === "start_work_cancelled" ||
		value === "start_work_completed" ||
		value === "start_work_boundary_parked" ||
		value === "start_work_boundary_denied" ||
		value === "start_work_taken_over"
	);
}

function isWorkStatus(value: unknown): value is WorkStatus {
	return value === "active" || value === "paused" || value === "abandoned" || value === "completed";
}

function isNonterminal(value: WorkStatus): boolean {
	return value === "active" || value === "paused";
}

function isTransitionAction(value: unknown): value is WorkTransitionAction {
	return value === "pause" || value === "resume" || value === "cancel" || value === "complete";
}

function omitPendingBoundary(work: WorkStateEntry): WorkStateEntry {
	const copy = { ...work };
	delete copy.pending_boundary;
	return copy;
}

/** Set the parked queue; an empty queue removes the key so terminal and quiet works keep their old shape. */
function withParked(work: WorkStateEntry, parked: readonly ParkedBoundary[]): WorkStateEntry {
	const copy: Record<string, unknown> = { ...work };
	if (parked.length === 0) delete copy["parked_boundaries"];
	else copy["parked_boundaries"] = parked;
	return copy as WorkStateEntry;
}

function boundaryFields(entry: AuthorityBoundary): AuthorityBoundary {
	return {
		boundary_id: entry.boundary_id,
		authority_id: entry.authority_id,
		action: entry.action,
		root: entry.root,
	};
}

export function isReleaseClass(action: string): boolean {
	return RELEASE_CLASS_ACTIONS.has(action.toLowerCase().replace(/[_ .]+/gu, "-"));
}

function isReadAction(action: string): boolean {
	return action === "read" || action === "inspect";
}

function accessKindOf(action: string): AccessKind {
	return isReadAction(action) ? "read" : "write";
}

function parkedDigestOf(work: WorkStateEntry): string {
	const ids = (work.parked_boundaries ?? []).map((entry) => entry.boundary_id).sort();
	return ids.length === 0 ? "" : shortDigest(ids.join("\0"));
}

function isCode(error: unknown, code: string): boolean {
	return isRecord(error) && error["code"] === code;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
