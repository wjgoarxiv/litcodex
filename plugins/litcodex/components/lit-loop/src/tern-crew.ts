// src/tern-crew.ts — the helpers a chat sent out, as the list in Tern's sidebar shows them.
//
// What Codex 0.180 tells (probed with a stand-in model, 2026-12-31): SubagentStart names the helper's id, its type and
// its own session file, whose first line has its nickname and, for a helper that got a task name, the path
// `/root/<task_name>`. Its tools come with its id, SubagentStop ends it. A helper that was cut short ends without a word,
// so one nobody heard of for a while is not shown. The older kind of helper has no task name, and what it was told
// to do is a prompt, which stays out.

import { firstLine } from "./card-status.js";
import { LANE_STALE_MS, laneKind, laneName } from "./lane-state.js";

const MAX_HEADER_BYTES = 256 * 1024;
const MOST = 24;
const TASK_NAME = /^[a-z0-9_]{1,60}$/u;

export interface CrewMember {
	readonly id: string;
	readonly name: string;
	/** Its type, such as `explorer`; null for the default one. */
	readonly kind: string | null;
	readonly task: string | null;
	readonly state: "running" | "back";
	readonly at: number;
	/** When it was last heard of. */
	readonly seen: number;
	readonly tool: string | null;
}

/** The helpers of a pane file; anything that is not a list is none. */
export function crewOf(value: unknown): readonly CrewMember[] {
	return Array.isArray(value)
		? value.filter((one) => typeof one?.id === "string" && typeof one.seen === "number")
		: [];
}

export function isAtWork(one: CrewMember, now: number): boolean {
	return one.state === "running" && now - one.seen < LANE_STALE_MS;
}

/** The nickname and the task in the first line of a helper's own session file. */
function introduced(path: unknown, id: string): { readonly name: string | null; readonly task: string | null } {
	const nobody = { name: null, task: null };
	if (typeof path !== "string") return nobody;
	try {
		const { payload } = JSON.parse(firstLine(path, MAX_HEADER_BYTES) ?? "null");
		if (payload.id !== id) return nobody;
		const task =
			String(payload.agent_path ?? "")
				.split("/")
				.at(-1) ?? "";
		return { name: laneName(payload.agent_nickname), task: TASK_NAME.test(task) ? task.replaceAll("_", " ") : null };
	} catch {
		return nobody;
	}
}

/** The crew after a hook of one of its helpers, or null when that hook told nothing new. */
export function changedCrew(
	crew: readonly CrewMember[],
	event: Readonly<Record<string, unknown>>,
	what: "start" | "stop" | { readonly tool: string },
	now: number,
): readonly CrewMember[] | null {
	const id = event["agent_id"];
	if (typeof id !== "string" || id === "" || id.length > 128) return null;
	const known = crew.find((one) => one.id === id);
	if (what === "start") {
		const { name, task } = introduced(event["transcript_path"], id);
		const type = event["agent_type"];
		const kind = laneKind(typeof type === "string" ? type.replace(/^litcodex-/u, "") : null);
		const started: CrewMember = {
			id,
			name: name ?? known?.name ?? "helper",
			kind: kind === "default" ? null : kind,
			task: task ?? known?.task ?? null,
			state: "running",
			at: now,
			seen: now,
			tool: null,
		};
		return [...crew.filter((one) => one !== known), started].slice(-MOST);
	}
	if (known === undefined) return null;
	const next: CrewMember =
		what === "stop"
			? { ...known, state: "back", seen: now, tool: null }
			: { ...known, state: "running", seen: now, tool: what.tool };
	return crew.map((one) => (one === known ? next : one));
}
