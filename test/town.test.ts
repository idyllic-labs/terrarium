import { expect, test } from "bun:test";
import { compile, fold, type Journal, type State } from "../src";
import { made } from "../scripts/programs";
import { scripted } from "../examples/town/agents";
import { sources } from "../examples/town/sources";
import { choices, notes, questions, town } from "../examples/town/town";
import { memory } from "./kit";

const start = (journal?: Journal) => town({ agents: scripted(), journal });
type Town = ReturnType<typeof start>;
const where = (w: Town) => w.state.get("shed/tools/drill")!.props.where;

async function story(w: Town) {
  w.send("class/topics/pilot-holes", "page.marked", { question: questions["pilot-holes"][1] });
  await w.settled();
  w.send("paper/stories/footbridge", "note.received", { text: notes.footbridge[0] }, "A reader");
  await w.settled();
}

test("the page's copy of the programs matches the files", async () => {
  expect(await Bun.file(new URL("../examples/town/sources.ts", import.meta.url)).text()).toBe(made);
  for (const { files } of choices) for (const f of Object.keys(files)) expect(Object.keys(compile(sources[f]).on).length).toBeGreaterThan(0);
});

test("the same returned drill goes to someone else under another program", async () => {
  const usual = start(); await story(usual);
  usual.send("shed/tools/drill", "tool.returned", {}, "Orla"); await usual.settled();
  expect(where(usual)).toBe("Kept for the lesson");
  expect(usual.needsYou()).toHaveLength(0);

  const repairs = start(); await story(repairs);
  repairs.program("shed/tools", compile(sources["tools.repairs-first.ts"]));
  repairs.send("shed/tools/drill", "tool.returned", {}, "Orla"); await repairs.settled();
  expect(where(repairs)).toBe("Kept for the footbridge");
  expect(repairs.needsYou()).toHaveLength(1);
});

test("the second reader strikes out what the note never said", async () => {
  const w = start(); await story(w);
  const notice = w.state.get("paper/stories/footbridge")!.files.Notice;
  expect(notice).toContain("Two planks are missing");
  expect(notice).not.toContain("council");
});

const plain = (s: State) => [...s.values()].map(({ address, props, files, versions }) => ({ address, props, files, versions })).sort((a, b) => a.address.localeCompare(b.address));

test("a town cut off after any line of its log ends up the same", async () => {
  const log = memory(), whole = start(log);
  whole.send("paper/stories/footbridge", "note.received", { text: notes.footbridge[0] }, "A reader"); await whole.settled();
  whole.send("shed/tools/drill", "tool.returned", {}, "Orla"); await whole.settled();
  whole.answer(whole.needsYou()[0].seq, "Print it"); await whole.settled();
  const first = whole.events.find((e) => e.type === "note.received")!.seq;
  for (let k = first; k <= log.lines.length; k++) {
    const cut = memory(log.lines.slice(0, k)), w = start(cut);
    await w.settled();
    if (!w.events.some((e) => e.type === "tool.returned")) { w.send("shed/tools/drill", "tool.returned", {}, "Orla"); await w.settled(); }
    for (const q of w.needsYou()) w.answer(q.seq, "Print it");
    await w.settled();
    // A repeated run adds nothing that was already there.
    expect(w.events.map((e) => e.type).sort()).toEqual(whole.events.map((e) => e.type).sort());
    // Call numbers are part of an address, so compare everything else.
    expect(plain(w.state).filter((r) => r.address.split("/").length < 4)).toEqual(plain(whole.state).filter((r) => r.address.split("/").length < 4));
    expect(fold(w.events)).toEqual(w.state);
  }
});

test("every main agent answers from its rows", async () => {
  const w = start();
  for (const m of w.machines) w.send(m.id, "message.posted", { text: "What is waiting?" });
  await w.settled();
  const said = (id: string) => w.events.find((e) => e.thread === id && e.type === "message.answered")!.data.text;
  expect(said("shed")).toContain("The drill is out with Orla.");
  expect(said("paper")).toContain("Bandstand: printed.");
  expect(said("class")).toContain("Tomorrow is about sawing to a line.");
});
