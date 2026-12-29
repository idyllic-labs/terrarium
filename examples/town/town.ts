/* A small town: a street paper, a shed that lends tools and an evening class.
   Each is a Machine with its own Threads. They know each other only through
   the events they accept. */
import { compile, World, type Machine, type Options, type Program } from "../../src";
import { sources } from "./sources";

/** The prepared programs of each table. The first is the one it starts with. */
export const choices = [
  { target: "paper/stories", files: { "stories.ts": "Look into every note", "stories.second-note.ts": "Wait for a second note", "stories.ask-first.ts": "Ask me first" } },
  { target: "shed/tools", files: { "tools.ts": "First come, first served", "tools.repairs-first.ts": "Repairs first", "tools.ask-me.ts": "Ask me who gets it" } },
  { target: "class/topics", files: { "topics.ts": "Every mark counts", "topics.two-marks.ts": "Two marks first" } },
  { target: "class/lessons", files: { "lessons.ts": "Practise with the drill", "lessons.no-drill.ts": "Explain it on paper" } },
  { target: "paper", files: { "desk.ts": "Answer from the rows" } },
  { target: "shed", files: { "desk.ts": "Answer from the rows" } },
  { target: "class", files: { "desk.ts": "Answer from the rows" } },
] as const;

export const machines = (load: (file: string) => Program): Machine[] => [
  {
    id: "paper", name: "The Lantern", about: "News of one street",
    program: load("desk.ts"),
    tables: { stories: { name: "Stories", program: load("stories.ts"), start: { stage: "Open", notes: [] }, accepts: { "tool.ready": ["shed"] } } },
    agents: {
      Reporter: "Turn a reader's note into a short notice.",
      "Second reader": "Strike out anything the note does not say.",
      paper: "Say where each story stands.",
    },
    workflows: {
      // The second reader sees the note and the draft, and nothing the reporter thought.
      async "look-into-it"({ input, ask }) {
        const draft = await ask("Reporter", "Write this up as a notice.", { note: input.note });
        const checked = await ask("Second reader", "Strike out what the note does not say.", { note: input.note, draft: draft.text });
        return { text: checked.text, needs: draft.needs };
      },
    },
  },
  {
    id: "shed", name: "Lending Shed", about: "Tools to borrow",
    program: load("desk.ts"),
    tables: { tools: { name: "Tools", program: load("tools.ts"), start: { where: "On the shelf", line: [] }, accepts: { "tool.wanted": ["paper", "class"] } } },
    agents: { shed: "Say where each tool is." },
  },
  {
    id: "class", name: "Evening Class", about: "Woodwork at night",
    program: load("desk.ts"),
    tables: {
      topics: { name: "Workbook", program: load("topics.ts"), start: { stage: "Clear", marks: 0 } },
      lessons: { name: "Lessons", program: load("lessons.ts"), accepts: { "tool.ready": ["shed"], "repair.announced": ["paper"] } },
    },
    agents: { "Lesson writer": "Write one page that answers the question.", class: "Say what the class is working on." },
    workflows: { "plan-a-lesson": ({ input, ask }) => ask("Lesson writer", "Rewrite tomorrow's page around this question.", { topic: input.topic, question: input.question }) },
  },
];

/** Opens the town, and sets it out if its log is empty. */
export function town(options: Omit<Options, "machines">, load = (file: string) => compile(sources[file])): World {
  const world = new World({ machines: machines(load), ...options });
  if (world.events.length) return world;
  world.open("paper/stories/footbridge", { title: "Footbridge" });
  world.open("paper/stories/bandstand", { title: "Bandstand", stage: "Printed" }, { Notice: "Music on Sunday\n\nThe band plays at four. Bring a chair." });
  world.open("paper/stories/street-lamp", { title: "Street lamp" });
  world.open("shed/tools/drill", { title: "Drill", where: "Out with Orla" });
  world.open("shed/tools/ladder", { title: "Ladder" });
  world.open("shed/tools/saw", { title: "Saw" });
  world.open("class/topics/pilot-holes", { title: "Pilot holes" });
  world.open("class/topics/measuring", { title: "Measuring" });
  world.open("class/topics/joints", { title: "Joints" });
  world.open("class/lessons/tomorrow", { title: "Tomorrow", stage: "Ready", about: "Sawing to a line", drill: "Not needed" }, { Tomorrow: "Sawing to a line\n\nCut the line with a knife first, so the saw has a groove to follow.\n\nMake ten cuts in scrap pine." });
  return world;
}

/** What each Thread can be sent, with something ready to send. */
export const notes: Record<string, string[]> = {
  footbridge: ["Two planks are missing from the footbridge on Mill Lane. I nearly put my foot through.", "The rail on the footbridge is loose as well.", "The heron is back under the footbridge."],
  bandstand: ["A board has come up at the back of the bandstand.", "Could the band start at five instead?"],
  "street-lamp": ["The lamp outside number nine has gone out again.", "Someone has hung a paper moon on the street lamp."],
};
export const questions: Record<string, string[]> = {
  "pilot-holes": ["How wide should the hole be?", "How deep should it go?", "Why did my board split?"],
  measuring: ["Which edge do I measure from?", "Does the width of the saw cut matter?", "Why are my two halves not equal?"],
  joints: ["Why does the joint wobble?", "Do I need glue and screws?", "How long do I leave the clamps on?"],
};
