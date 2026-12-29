/* The state is only ever worked out from the events, so any earlier moment
   can be worked out the same way. */
import type { Event, Thread } from "./types";

export type Row = Thread & {
  /** The Thread that called the workflow this one belongs to. */
  parent?: string;
  /** The first and the latest event. */
  first: number;
  last: number;
  /** How often each file has been saved. */
  versions: Record<string, number>;
};
export type State = Map<string, Row>;

/** `paper` is a Machine's own Thread, `paper/stories/footbridge` is a Thread
    in a table, and `paper/stories/footbridge/14` is the work of call 14. */
export function parse(address: string) {
  const [machine, table = "", key = "", ...calls] = address.split("/");
  return { machine, table, key, calls };
}

export const isAddress = (a: string) => /^[a-z][a-z0-9-]*(\/[^/\s]+\/[^/\s]+)?$/.test(a);
export const callThread = (called: Event) => `${called.thread}/${called.seq}`;

/** Add one event to the state. Threads are replaced and never changed, so a
    Thread you are holding stays as it was. */
export function apply(state: State, e: Event): void {
  let row: Row = state.get(e.thread) ?? { address: e.thread, ...place(e.thread), props: {}, files: {}, versions: {}, first: e.seq, last: e.seq };
  row = { ...row, last: e.seq };
  if (e.type === "thread.opened" || e.type === "props.changed") row.props = { ...row.props, ...e.data };
  if (e.type === "file.saved") {
    row.files = { ...row.files, [e.data.name]: e.data.text };
    row.versions = { ...row.versions, [e.data.name]: (row.versions[e.data.name] ?? 0) + 1 };
  }
  state.set(e.thread, row);
  if (e.type === "workflow.called") {
    const address = callThread(e);
    state.set(address, { address, ...place(address), parent: e.thread, props: {}, files: {}, versions: {}, first: e.seq, last: e.seq });
  }
}
function place(address: string) { const { machine, table, key } = parse(address); return { machine, table, key }; }

export function fold(events: Iterable<Event>): State {
  const state: State = new Map();
  for (const e of events) apply(state, e);
  return state;
}

/** The event and everything that led to it, the oldest first. */
export function why(events: readonly Event[], seq: number): Event[] {
  const chain: Event[] = [];
  for (let e: Event | undefined = events[seq - 1]; e; e = e.cause ? events[e.cause - 1] : undefined) chain.unshift(e);
  return chain;
}

const ENDS: Record<string, string[]> = {
  "agent.asked": ["agent.replied", "agent.failed"],
  "workflow.called": ["workflow.returned", "workflow.failed"],
  "person.asked": ["person.answered"],
};
export const ends = (asked: string, type: string) => ENDS[asked]?.includes(type) ?? false;

/** Everything that was started and has not ended: questions to agents and to
    people, and calls to workflows. */
export function unfinished(events: readonly Event[]): Event[] {
  const open = new Map<number, Event>();
  for (const e of events) {
    if (e.type in ENDS) open.set(e.seq, e);
    else if (e.cause && open.has(e.cause) && ends(open.get(e.cause)!.type, e.type)) open.delete(e.cause);
  }
  return [...open.values()];
}
