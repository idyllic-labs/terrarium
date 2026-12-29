import { program, World, type Data, type Journal, type Machine, type Options, type Program } from "../src";

export const memory = (lines: string[] = []): Journal & { lines: string[] } => ({ lines, read: () => [...lines], write: (line) => { lines.push(line); } });
export const one = (on: Program["on"], more: Partial<Machine> = {}): Machine => ({ id: "a", name: "A", tables: { rows: { program: program(on) } }, ...more });
export const world = (machines: Machine[], options: Partial<Options> = {}) => new World({ machines, ...options });
export const types = (w: World) => w.events.map((e) => e.type);
/** An agent that answers only when told to. */
export function held() {
  const asked: { see: Data; answer: (reply: unknown) => void; fail: (e: Error) => void; stopped: boolean }[] = [];
  return { asked, agent: ({ see }: { see: Data }, signal: AbortSignal) => new Promise((answer, fail) => { const one = { see, answer, fail, stopped: false }; asked.push(one); signal.addEventListener("abort", () => { one.stopped = true; }); }) };
}
/** Long enough for everything but a held agent. */
export const moment = () => new Promise((r) => setTimeout(r, 5));
