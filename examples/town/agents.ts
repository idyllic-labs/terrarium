/* The town's agents. They are short scripts, so the town costs nothing to run
   and does the same thing every time. Replace any of them with your own. */
import type { Agent, Data } from "../../src";

/** Waits like a model would, and gives up at once when it is stopped. */
const think = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  const timer = setTimeout(resolve, ms);
  signal.addEventListener("abort", () => { clearTimeout(timer); reject(new Error("Stopped.")); }, { once: true });
});

const TOOLS: [string, RegExp][] = [
  ["ladder", /\b(gutters?|lamps?|roofs?|trees?|branch(es)?|bulbs?|signs?)\b/i],
  ["drill", /\b(planks?|boards?|rails?|screws?|bolts?|bench(es)?|shel(f|ves)|hinges?|gates?|doors?)\b/i],
  ["saw", /\b(posts?|fences?|logs?|beams?)\b/i],
];
const sentences = (text: string) => text.match(/[^.!?]+[.!?]*/g)?.map((x) => x.trim()).filter(Boolean) ?? [];

function report({ note }: Data) {
  const [first = "A note from a reader"] = sentences(note), needs = TOOLS.find(([, words]) => words.test(note))?.[0];
  // The last sentence is a guess. The note never said it.
  const body = [`A reader writes: “${note.trim()}”`, needs ? `The paper is asking the lending shed for a ${needs}, for Saturday morning.` : "", "The council has been told."];
  return { text: `${first.replace(/[.!]$/, "")}\n\n${body.filter(Boolean).join(" ")}`, needs: needs ?? null };
}

function check({ note, draft }: Data) {
  const struck = sentences(draft).filter((x) => /\b(council|police|mayor)\b/i.test(x) && !/\b(council|police|mayor)\b/i.test(note));
  return { struck, text: struck.reduce((text, x) => text.replace(x, "").replace(/ {2,}/g, " ").trim(), draft as string) };
}

const ANSWERS: Record<string, string> = {
  "How wide should the hole be?": "Match the drill bit to the solid middle of the screw, without its threads. The threads then have wood to bite.",
  "How deep should it go?": "As deep as the screw will go. Put tape on the bit at that length and stop when it touches the wood.",
  "Why did my board split?": "The screw pushed the wood apart. A hole drilled first gives it room, above all near the end of a board.",
  "Which edge do I measure from?": "Pick the straightest edge, mark it, and measure everything from that one.",
  "Does the width of the saw cut matter?": "Yes. The saw turns about two millimetres of wood into dust. Keep the blade on the waste side of the line.",
  "Why are my two halves not equal?": "Measuring twice adds the errors together. Cut one piece, and use it to mark the other.",
  "Why does the joint wobble?": "The faces touch in only a few places. Rub chalk on one, press them together, and pare off the marks.",
  "Do I need glue and screws?": "Glue is enough when long grain meets long grain. End grain drinks the glue, so add screws there.",
  "How long do I leave the clamps on?": "An hour for ordinary wood glue, and a night before you put weight on it.",
};
const plan = ({ topic, question }: Data) => ({ text: `${topic}\n\nYou marked “${question}”\n\n${ANSWERS[question] ?? "We will try it together on a scrap of pine."}\n\nTry it on three scraps before the real board.` });

const listing = (names: string[]) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
function status({ rows }: Data) {
  const say = rows.map((r: Data) => r.where ? `The ${r.title.toLowerCase()} is ${r.where[0].toLowerCase()}${r.where.slice(1)}${r.line.length ? `, and ${listing(r.line.map((w: Data) => w.for))} ${r.line.length > 1 ? "are" : "is"} waiting for it` : ""}.`
    : r.marks !== undefined ? (r.marks ? `You marked ${r.title.toLowerCase()} ${r.marks === 1 ? "once" : `${r.marks} times`}.` : "")
    : r.about ? `Tomorrow is about ${r.about.toLowerCase()}. ${r.stage === "Ready" ? "The page is ready." : "The page is being rewritten."}`
    : `${r.title}: ${r.stage[0].toLowerCase()}${r.stage.slice(1)}.`).filter(Boolean);
  return say.join(" ");
}

/** The agents, taking about `ms` milliseconds each time. */
export const scripted = (ms = 0): Record<string, Agent> => {
  const slow = (part: number, answer: (see: Data) => unknown): Agent => async ({ see }, signal) => { await think(ms * part, signal); return answer(see); };
  return {
    Reporter: slow(1.3, report), "Second reader": slow(1, check), "Lesson writer": slow(1.4, plan),
    paper: slow(0.7, status), shed: slow(0.7, status), class: slow(0.7, status),
  };
};
