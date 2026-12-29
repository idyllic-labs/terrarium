/* The words of the runtime. A Machine owns tables of Threads. A Thread keeps
   every event that reached it. A program says how a Thread reacts. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- programs choose their own shapes
export type Data = { [name: string]: any };

/** One thing that happened. Events are only ever added. */
export type Event = {
  /** Its place in the log, starting at 1. */
  seq: number;
  /** When it was recorded, in milliseconds. */
  at: number;
  /** The Thread that holds it, such as `paper/stories/footbridge`. */
  thread: string;
  type: string;
  data: Data;
  /** The person, Machine or agent it came from. */
  by: string;
  /** The event that led to this one. */
  cause?: number;
  /** Its place among the things its cause led to, in the order the program did them. */
  step?: number;
  /** The Thread that sent it, when that is another Thread. */
  from?: string;
  /** The program that reacts to it, and which version. */
  runs?: string;
  /** The line of the program that made it, when the program was loaded as text. */
  line?: number;
};

/** What a program can see of a Thread. */
export type Thread = {
  address: string;
  machine: string;
  table: string;
  key: string;
  /** The current values of its row. */
  props: Data;
  /** The latest text of each file. */
  files: Record<string, string>;
};

/** What a behavior or a workflow is given. Everything it does is recorded
    first, so that it can go on after a stop or a restart. */
export type Here = {
  /** The event being handled. In a workflow, the event that called it. */
  event: Event;
  /** What a workflow was called with. In a behavior, the event's data. */
  input: Data;
  /** The Thread that sent the event, so that you can answer it. */
  from: string;
  /** The Thread it is working in. Its props and files are always current. */
  thread: Thread;
  /** Every Thread in one of this Machine's tables. */
  rows(table: string): Thread[];
  /** Change some values in this Thread's row. */
  set: Effect<[props: Data], void>;
  /** Save a new version of a file in this Thread. */
  write: Effect<[name: string, text: string], void>;
  /** Send an event to a Thread, here or in another Machine that accepts it. */
  send: Effect<[address: string, type: string, data?: Data], void>;
  /** Call a workflow. It works in a Thread of its own, inside this one. */
  call: Effect<[workflow: string, input?: Data]>;
  /** Give an agent a task, and exactly the things it may see. */
  ask: Effect<[agent: string, task: string, see?: Data]>;
  /** Put a question to the person and wait, for as long as it takes. */
  askYou: Effect<[question: string, choices: string[]], string>;
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Effect<A extends unknown[], R = any> = { (...args: A): Promise<R>; /** Names the source line. Used by `compile`. */ at(line: number): (...args: A) => Promise<R> };

export type Behavior = (here: Here) => unknown;
export type Workflow = (here: Here) => unknown;
/** How a Thread reacts: one behavior for each type of event. */
export type Program = { on: Record<string, Behavior> };
export const program = (on: Program["on"]): Program => ({ on });

export type Table = {
  name?: string;
  /** The values a new Thread starts with. */
  start?: Data;
  /** What every Thread in the table does, unless it has a program of its own. */
  program?: Program;
  /** Which other Machines may send which events here. Everyone else is refused. */
  accepts?: Record<string, string[]>;
};

export type Machine = {
  /** Short and lower case. It begins every address in the Machine. */
  id: string;
  name: string;
  about?: string;
  tables: Record<string, Table>;
  /** Procedures that bring in agents. */
  workflows?: Record<string, Workflow>;
  /** The agents its workflows can ask for, each with its instructions. */
  agents?: Record<string, string>;
  /** What the Machine's own Thread does. */
  program?: Program;
};

/** A request to an agent. This is all it is told, and all of it is in the log. */
export type Request = { agent: string; about: string; task: string; see: Data; thread: string };
/** Anything that can answer a request: a model, a script, another program. */
export type Agent = (request: Request, signal: AbortSignal) => unknown;

/** Where the log is kept. Each line is an event, or a note that every
    reaction to one has finished. */
export type Journal = { read(): string[]; write(line: string): void };
