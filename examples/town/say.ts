/* Events in plain words, for the terminal and the page. */
import { parse, type Event, type World } from "../../src";

const title = (world: Pick<World, "state">, address: string) => world.state.get(address.split("/").slice(0, 3).join("/"))?.props.title as string | undefined;
export const machineName = (world: Pick<World, "machines">, id: string) => world.machines.find((m) => m.id === id)?.name ?? id;

/** The name of a Thread: its title, or its Machine's name. */
export const threadName = (world: World, address: string) => (parse(address).key ? title(world, address) ?? parse(address).key : machineName(world, address));
/** Who did it. */
export const who = (world: World, e: Event) => machineName(world, e.by);

const value = (v: unknown): string => Array.isArray(v) ? (v.length ? v.map((x) => (x && typeof x === "object" ? (x as { for?: string }).for ?? "…" : `“${x}”`)).join(", then ") : "nobody") : String(v);
const LABEL: Record<string, string> = { stage: "Stage", where: "Where", line: "In line", marks: "Marks", about: "About", drill: "Drill", outing: "Saturday", notes: "Notes", title: "Title" };
export const label = (name: string) => LABEL[name] ?? name;
export const show = (name: string, v: unknown) => name === "notes" && Array.isArray(v) ? String(v.length) : value(v);

/** One short sentence for any event. */
export function say(world: World, e: Event): string {
  const d = e.data;
  switch (e.type) {
    case "note.received": return `A reader wrote: “${d.text}”`;
    case "page.marked": return `You marked “${d.question}”`;
    case "tool.returned": return `${e.by} brought the ${parse(e.thread).key} back`;
    case "tool.wanted": return `${machineName(world, e.by)} wants the ${parse(e.thread).key} for ${d.for}`;
    case "tool.ready": return `The shed is keeping the ${d.tool} for you`;
    case "topic.unclear": return `${d.topic} needs another page`;
    case "repair.announced": return `The Lantern announced a repair: ${String(d.what).toLowerCase()}`;
    case "message.posted": return `You wrote: “${d.text}”`;
    case "message.answered": return d.text;
    case "thread.opened": return `${d.title ?? "A Thread"} was opened`;
    case "props.changed": return Object.entries(d).map(([k, v]) => `${label(k)}: ${show(k, v)}`).join(". ");
    case "file.saved": return `Saved “${d.name}”`;
    case "workflow.called": return `Called ${d.workflow}`;
    case "workflow.returned": return `${d.workflow} returned`;
    case "workflow.failed": return `${d.workflow} failed. ${d.error}`;
    case "agent.asked": return `Asked ${machineName(world, d.agent)}: ${d.task}`;
    case "agent.replied": return `${machineName(world, d.agent)} answered${d.reply?.struck?.length ? `, and struck out “${d.reply.struck.join(" ")}”` : ""}`;
    case "agent.stopped": return `${machineName(world, d.agent)} was stopped before answering`;
    case "agent.failed": return `${machineName(world, d.agent)} failed. ${d.error}`;
    case "person.asked": return d.question;
    case "person.answered": return `You answered: ${d.answer}`;
    case "behavior.failed": return `The reaction to ${d.event} failed. ${d.error}`;
    case "send.refused": return `${parse(d.to).machine} does not accept ${d.type}`;
    case "program.changed": return `The program of ${d.target} is now version ${d.version}`;
    default: return Object.keys(d).length ? JSON.stringify(d) : e.type;
  }
}
