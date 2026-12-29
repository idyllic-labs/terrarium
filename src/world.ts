import { apply, callThread, ends, isAddress, parse, unfinished, type State } from "./state";
import type { Agent, Data, Event, Here, Journal, Machine, Program, Request, Table, Thread } from "./types";

export type Options = {
  machines: Machine[];
  /** One function that answers for every agent, or one for each name. */
  agents?: Agent | Record<string, Agent>;
  /** Programs that take the place of the ones in the Machines, by table or by Thread. */
  programs?: Record<string, Program>;
  /** Where the log is kept. Without one it lasts as long as the World. */
  journal?: Journal;
  /** Open the log without starting any agents. */
  stopped?: boolean;
  /** How long an event takes to arrive. The playground uses it, so that you can watch. */
  delay?: (event: Event) => number;
  now?: () => number;
  /** How long a chain of causes may get before the World stops reacting to it. */
  depth?: number;
};

/** The events only the World itself may record. */
const OWN = /^(thread|props|file|workflow|agent|person|behavior|send|program)\./;

/** One run of a behavior or a workflow. `n` counts the things it has done. */
type Run = { cause: Event; thread: string; n: number; waits: number };
type Installed = { program: Program; version: number };

export class World {
  /** Everything that has happened, in order. */
  readonly events: Event[] = [];
  /** Every Thread as it is now. */
  readonly state: State = new Map();
  readonly machines: Machine[];
  private programs = new Map<string, Installed>();
  /** What each cause led to, found by its place, so a repeated run finds what the first one did. */
  private steps = new Map<string, Event>();
  /** The event that ended each question or call. */
  private answers = new Map<number, Event>();
  private waiting = new Map<number, ((answer: Event) => void)[]>();
  private arrivals = new Map<number, Promise<void>>();
  private working = new Map<number, AbortController>();
  private listeners = new Set<(event: Event | null) => void>();
  private idle: (() => void)[] = [];
  private active = 0;
  private stopped: boolean;
  private closed = false;

  constructor(private options: Options) {
    this.machines = options.machines;
    this.stopped = options.stopped ?? false;
    for (const m of this.machines) {
      if (!isAddress(m.id) || m.id.includes("/")) throw new Error(`"${m.id}" cannot be a Machine's id. Use lower-case letters, digits and dashes.`);
      if (this.machines.find((x) => x.id === m.id) !== m) throw new Error(`Two Machines are called ${m.id}.`);
      if (m.program) this.programs.set(m.id, { program: m.program, version: 1 });
      for (const [name, table] of Object.entries(m.tables)) if (table.program) this.programs.set(`${m.id}/${name}`, { program: table.program, version: 1 });
    }
    for (const [target, program] of Object.entries(options.programs ?? {})) this.programs.set(target, { program, version: this.programs.get(target)?.version ?? 1 });
    this.replay();
  }

  /* What a person, a clock or another program can do. */

  /** Make a Thread, with values for its row and texts for its files. */
  open(address: string, props: Data = {}, files: Record<string, string> = {}): void {
    if (this.state.has(this.check(address))) throw new Error(`${address} is already open.`);
    this.begin(address, props, { by: "You" });
    for (const [name, text] of Object.entries(files)) this.append({ thread: address, type: "file.saved", data: { name, text }, by: "You" });
  }

  /** Send an event from outside. The Thread is made if it is new. */
  send(address: string, type: string, data: Data = {}, by = "You"): Event {
    this.check(address);
    if (OWN.test(type)) throw new Error(`${type} is a name the World uses itself. Pick another.`);
    if (!this.state.has(address)) this.begin(address, {}, { by });
    return this.append({ thread: address, type, data, by });
  }

  /** Answer a question that is waiting for a person. */
  answer(seq: number, answer: string): Event {
    const asked = this.events[seq - 1];
    if (asked?.type !== "person.asked") throw new Error(`Event ${seq} is not a question.`);
    if (this.answers.has(seq)) throw new Error(`Question ${seq} already has an answer.`);
    if (!asked.data.choices.includes(answer)) throw new Error(`Answer with one of: ${asked.data.choices.join(", ")}.`);
    return this.append({ thread: asked.thread, type: "person.answered", data: { answer }, by: "You", cause: seq });
  }

  /** Change what a table does, such as `paper/stories`, or one Thread in it.
      Reactions already under way finish with the program they began with. */
  program(target: string, program: Program, source?: string): Event {
    const { machine, table, key } = parse(target), m = this.machine(machine);
    if (table && !m.tables[table]) throw new Error(`${m.id} has no table called ${table}.`);
    const version = (this.programs.get(target)?.version ?? (key ? this.programs.get(`${machine}/${table}`)?.version : 0) ?? 0) + 1;
    this.programs.set(target, { program, version });
    return this.append({ thread: key ? target : machine, type: "program.changed", data: { target, version, ...(source === undefined ? {} : { source }) }, by: "You" });
  }

  /** Stop every agent. Their questions stay in the log without an answer. */
  stop(): void {
    this.stopped = true;
    for (const [seq, control] of this.working) {
      const asked = this.events[seq - 1];
      this.working.delete(seq);
      control.abort();
      this.append({ thread: asked.thread, type: "agent.stopped", data: { agent: asked.data.agent }, by: asked.data.agent, cause: seq });
    }
    this.tell(null);
  }

  /** Let agents work, beginning with the questions nobody has answered. */
  start(): void {
    this.stopped = false;
    for (const e of this.unfinished()) if (e.type === "agent.asked") void this.work(e);
    this.tell(null);
  }

  get running() { return !this.stopped; }
  /** The questions agents are working on at this moment. */
  get atWork(): Event[] { return [...this.working.keys()].map((seq) => this.events[seq - 1]); }
  /** Questions and calls that have not ended, whether or not anyone is working. */
  unfinished(): Event[] { return unfinished(this.events); }
  /** Questions waiting for a person. */
  needsYou(): Event[] { return this.unfinished().filter((e) => e.type === "person.asked"); }
  /** The version of the program a Thread or table follows, or 0 when it has none. */
  version(target: string) { return this.programFor(target)?.version ?? 0; }
  /** The types of event a Thread reacts to. */
  listens(address: string) { return Object.keys(this.programFor(address)?.program.on ?? {}); }

  /** Hear about every event as it is recorded, and `null` when agents start or stop. */
  on(listener: (event: Event | null) => void): () => void { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }

  /** Resolves when nothing more will happen until something arrives from outside. */
  async settled(): Promise<void> {
    for (;;) {
      await new Promise((r) => setTimeout(r));
      if (!this.active) return;
      await new Promise<void>((r) => this.idle.push(r));
    }
  }

  /** Let go of the log. Work that was under way continues when it is opened again. */
  close(): void {
    this.closed = true;
    for (const control of this.working.values()) control.abort();
    this.working.clear();
    this.listeners.clear();
  }

  /* The log. */

  private append(entry: Omit<Event, "seq" | "at">): Event {
    if (this.closed) throw new Error("This World is closed.");
    // What is kept is what a file could hold, and nobody can change it later.
    const event: Event = JSON.parse(JSON.stringify({ seq: this.events.length + 1, at: (this.options.now ?? Date.now)(), ...entry }));
    const installed = this.programFor(event.thread), behavior = installed && Object.hasOwn(installed.program.on, event.type) ? installed.program.on[event.type] : undefined;
    if (behavior) event.runs = `${this.owner(event.thread)}@${installed!.version}`;
    this.options.journal?.write(JSON.stringify(event));
    this.record(event);
    const wait = this.options.delay?.(event) ?? 0;
    if (wait > 0) {
      this.active++;
      this.arrivals.set(event.seq, new Promise((r) => setTimeout(() => { this.arrivals.delete(event.seq); this.rest(); r(); }, wait)));
    }
    if (behavior) void this.react(event, behavior);
    if (event.type === "workflow.called") void this.perform(event);
    if (event.type === "agent.asked") void this.work(event);
    const heard = this.waiting.get(event.cause ?? 0);
    if (heard && this.answers.get(event.cause!) === event) { this.waiting.delete(event.cause!); for (const resolve of heard) resolve(event); }
    this.tell(event);
    return event;
  }

  private record(event: Event) {
    this.events.push(event);
    apply(this.state, event);
    if (event.cause && event.step) this.steps.set(`${event.cause}:${event.step}`, event);
    if (event.cause && ends(this.events[event.cause - 1].type, event.type)) this.answers.set(event.cause, event);
  }

  /** Read the log back, then carry on with whatever had not finished. */
  private replay() {
    const done = new Set<number>();
    for (const line of this.options.journal?.read() ?? []) {
      const entry = JSON.parse(line) as Event | { done: number };
      if ("done" in entry) { done.add(entry.done); continue; }
      if (entry.seq !== this.events.length + 1) throw new Error(`The log goes from event ${this.events.length} to event ${entry.seq}.`);
      this.record(entry);
      if (entry.type === "program.changed") { const was = this.programs.get(entry.data.target); if (was) was.version = entry.data.version; }
    }
    const open = this.unfinished();
    for (const e of [...this.events]) {
      const behavior = e.runs && !done.has(e.seq) ? this.programFor(e.thread)?.program.on[e.type] : undefined;
      if (behavior) void this.react(e, behavior);
    }
    for (const e of open) { if (e.type === "workflow.called") void this.perform(e); if (e.type === "agent.asked") void this.work(e); }
  }

  /* Work. */

  private async react(event: Event, behavior: (here: Here) => unknown) {
    this.active++;
    const run: Run = { cause: event, thread: event.thread, n: 0, waits: 0 };
    try {
      await this.arrivals.get(event.seq);
      await null;
      let depth = 0;
      for (let e: Event | undefined = event; e?.cause; e = this.events[e.cause - 1]) depth++;
      const most = this.options.depth ?? 60;
      if (depth >= most) throw new Error(`One event has led to another ${most} times in a row. The World stopped here.`);
      await behavior(this.here(run, event.data));
    } catch (error) {
      if (!this.closed) this.append({ thread: event.thread, type: "behavior.failed", data: { event: event.type, error: text(error) }, by: parse(event.thread).machine, cause: event.seq });
    } finally {
      if (!this.closed) this.options.journal?.write(JSON.stringify({ done: event.seq }));
      this.rest();
    }
  }

  private async perform(called: Event) {
    this.active++;
    const by = parse(called.thread).machine, name = called.data.workflow as string;
    const end = (type: string, data: Data) => { if (!this.closed) this.append({ thread: called.thread, type, data: { workflow: name, ...data }, by, cause: called.seq }); };
    try {
      await this.arrivals.get(called.seq);
      await null;
      const workflow = this.machine(by).workflows?.[name];
      if (!workflow) throw new Error(`${by} has no workflow called ${name}.`);
      const result = await workflow(this.here({ cause: called, thread: callThread(called), n: 0, waits: 0 }, called.data.input));
      end("workflow.returned", { result: result ?? null });
    } catch (error) { end("workflow.failed", { error: text(error) }); }
    finally { this.rest(); }
  }

  private async work(asked: Event) {
    if (this.stopped || this.closed || this.answers.has(asked.seq) || this.working.has(asked.seq)) return;
    const control = new AbortController(), { agent, task, see } = asked.data as Request;
    this.working.set(asked.seq, control);
    this.active++;
    const end = (type: string, data: Data) => {
      // An agent that was stopped may still answer. Nobody is listening.
      if (this.working.get(asked.seq) !== control) return;
      this.working.delete(asked.seq);
      this.append({ thread: asked.thread, type, data: { agent, ...data }, by: agent, cause: asked.seq });
    };
    try {
      await this.arrivals.get(asked.seq);
      const { agents } = this.options, answer = typeof agents === "function" ? agents : agents?.[agent];
      if (!answer) throw new Error(`Nobody answers for ${agent}.`);
      const about = this.machine(parse(asked.thread).machine).agents?.[agent] ?? "";
      const reply = control.signal.aborted ? null : await answer({ agent, about, task, see: structuredClone(see), thread: asked.thread }, control.signal);
      end("agent.replied", { reply: reply ?? null });
    } catch (error) { end("agent.failed", { error: text(error) }); }
    finally { this.rest(); }
  }

  /** What a behavior or a workflow can do. Each effect is looked up before it
      is done, so running the same code again repeats nothing. */
  private here(run: Run, input: Data): Here {
    const world = this, by = parse(run.thread).machine;
    const done = () => this.steps.get(`${run.cause.seq}:${run.n + 1}`);
    /** The state this code saw when it first got here. */
    const now = (): State => {
      const next = done();
      if (!next) return this.state;
      const then: State = new Map();
      for (const e of this.events.slice(0, next.seq - 1)) apply(then, e);
      return then;
    };
    const effect = (entry: Pick<Event, "thread" | "type" | "data" | "from" | "line">): Event => {
      const before = done();
      run.n++;
      if (!before) return this.append({ ...entry, by, cause: run.cause.seq, step: run.n });
      if (before.type !== entry.type || before.thread !== entry.thread) throw new Error(`The program changed while this was unfinished. Event ${before.seq} was ${before.type}, and the program now wants ${entry.type}.`);
      return before;
    };
    const arrived = async (e: Event) => { await this.arrivals.get(e.seq); };
    const answered = async (asked: Event): Promise<Event> => {
      if (!run.waits++) this.rest();
      try {
        const answer = this.answers.get(asked.seq) ?? await new Promise<Event>((r) => this.waiting.set(asked.seq, [...(this.waiting.get(asked.seq) ?? []), r]));
        await arrived(answer);
        return answer;
      } finally { if (!--run.waits) this.active++; }
    };
    const lined = <A extends unknown[], R>(make: (line: number | undefined, ...args: A) => Promise<R>) => {
      // A failure is in the log even when the program did not wait for it.
      const go = (line: number | undefined, args: A) => { const doing = make(line, ...args); doing.catch(() => {}); return doing; };
      return Object.assign((...args: A) => go(undefined, args), { at: (line: number) => (...args: A) => go(line, args) });
    };

    return {
      event: run.cause, input, from: run.cause.from ?? run.cause.thread,
      thread: {
        address: run.thread, machine: by, table: parse(run.thread).table, key: parse(run.thread).key,
        get props() { return now().get(run.thread)?.props ?? {}; },
        get files() { return now().get(run.thread)?.files ?? {}; },
      },
      rows: (table) => threads(now(), by, table),
      set: lined(async (line, props: Data) => arrived(effect({ thread: run.thread, type: "props.changed", data: props, line }))),
      write: lined(async (line, name: string, body: string) => arrived(effect({ thread: run.thread, type: "file.saved", data: { name, text: String(body) }, line }))),
      send: lined(async (line, address: string, type: string, data: Data = {}) => {
        world.check(address);
        if (OWN.test(type)) throw new Error(`${type} is a name the World uses itself. Pick another.`);
        const before = done(), refused = before ? before.type === "send.refused" : !this.allows(by, address, type);
        if (refused) {
          await arrived(effect({ thread: run.thread, type: "send.refused", data: { to: address, type }, line }));
          throw new Error(`${parse(address).machine} does not accept ${type} from ${by}.`);
        }
        if (!before && !this.state.has(address)) this.begin(address, {}, { by, cause: run.cause.seq });
        await arrived(effect({ thread: address, type, data, line, ...(address === run.thread ? {} : { from: run.thread }) }));
      }),
      call: lined(async (line, workflow: string, given: Data = {}) => {
        const end = await answered(effect({ thread: run.thread, type: "workflow.called", data: { workflow, input: given }, line }));
        if (end.type === "workflow.failed") throw new Error(end.data.error);
        return structuredClone(end.data.result);
      }),
      ask: lined(async (line, agent: string, task: string, see: Data = {}) => {
        const end = await answered(effect({ thread: run.thread, type: "agent.asked", data: { agent, task, see }, line }));
        if (end.type === "agent.failed") throw new Error(`${agent} could not finish. ${end.data.error}`);
        return structuredClone(end.data.reply);
      }),
      askYou: lined(async (line, question: string, choices: string[]) => (await answered(effect({ thread: run.thread, type: "person.asked", data: { question, choices }, line }))).data.answer as string),
    };
  }

  /* Small things. */

  private begin(address: string, props: Data, entry: Pick<Event, "by" | "cause">) {
    this.append({ thread: address, type: "thread.opened", data: { ...this.table(address)?.start, ...props }, ...entry });
  }
  private rest() { if (!--this.active) for (const r of this.idle.splice(0)) r(); }
  private tell(event: Event | null) { for (const l of [...this.listeners]) l(event); }
  private owner(address: string) { const { machine, table } = parse(address); return this.programs.has(address) || !table ? address : `${machine}/${table}`; }
  /** A Thread's own program, or its table's. The work of a call has neither. */
  private programFor(address: string) { return parse(address).calls.length ? undefined : this.programs.get(this.owner(address)); }
  private machine(id: string): Machine { const m = this.machines.find((x) => x.id === id); if (!m) throw new Error(`There is no Machine called ${id}.`); return m; }
  private table(address: string): Table | undefined { const { machine, table } = parse(address); return this.machine(machine).tables[table]; }
  private check(address: string) {
    if (!isAddress(address)) throw new Error(`"${address}" is not an address. Write machine/table/key.`);
    const { machine, table } = parse(address);
    if (table && !Object.hasOwn(this.machine(machine).tables, table)) throw new Error(`${machine} has no table called ${table}.`);
    this.machine(machine);
    return address;
  }
  private allows(from: string, address: string, type: string) { return parse(address).machine === from || !!this.table(address)?.accepts?.[type]?.includes(from); }
}

/** The Threads in one table, in the order they were opened. */
export const threads = (state: State, machine: string, table: string): Thread[] => [...state.values()].filter((r) => r.machine === machine && r.table === table && !r.parent);
const text = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 400);
