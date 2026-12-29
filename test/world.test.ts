import { expect, test } from "bun:test";
import { compile, fold, program, why } from "../src";
import { held, memory, moment, one, types, world } from "./kit";

test("an event wakes the program of its table, and each effect names its cause", async () => {
  const w = world([one({ async hello({ event, set, write }) { await set({ met: event.data.name }); await write("Note", `Hello, ${event.data.name}.`); } })]);
  w.send("a/rows/x", "hello", { name: "Wren" });
  await w.settled();
  expect(types(w)).toEqual(["thread.opened", "hello", "props.changed", "file.saved"]);
  expect(w.state.get("a/rows/x")).toMatchObject({ props: { met: "Wren" }, files: { Note: "Hello, Wren." } });
  expect(w.events.slice(2).map((e) => [e.cause, e.step])).toEqual([[2, 1], [2, 2]]);
  expect(w.events[1].runs).toBe("a/rows@1");
});

test("events that arrive together do not lose each other's changes", async () => {
  const w = world([one({ async add({ thread, event, set }) { await set({ all: [...(thread.props.all ?? []), event.data.n] }); } })]);
  for (let n = 0; n < 20; n++) w.send("a/rows/x", "add", { n });
  await w.settled();
  expect(w.state.get("a/rows/x")!.props.all).toHaveLength(20);
});

test("a Machine refuses events it does not accept, and the refusal is recorded", async () => {
  const b = { id: "b", name: "B", tables: { rows: { accepts: { yes: ["a"] } } } };
  const w = world([one({ async go({ event, send, set }) { try { await send("b/rows/x", event.data.type); } catch (e) { await set({ error: (e as Error).message }); } } }), b]);
  w.send("a/rows/x", "go", { type: "yes" });
  w.send("a/rows/x", "go", { type: "no" });
  await w.settled();
  expect(w.events.filter((e) => e.thread === "b/rows/x").map((e) => [e.type, e.by, e.from])).toEqual([["thread.opened", "a", undefined], ["yes", "a", "a/rows/x"]]);
  expect(w.state.get("a/rows/x")!.props.error).toBe("b does not accept no from a.");
  expect(types(w)).toContain("send.refused");
});

test("a call works in a Thread of its own, and an agent sees only what it is given", async () => {
  const h = held();
  const w = world([one({ async go({ call, set }) { await set({ got: await call("review", { draft: "D" }) }); } }, { workflows: { async review({ input, ask, set }) { await set({ stage: "Reading" }); return (await ask("Reader", "Read it.", { draft: input.draft })).verdict; } }, agents: { Reader: "Be fair." } })], { agents: h.agent });
  w.send("a/rows/x", "go", { secret: "S" });
  await moment();
  expect(h.asked[0].see).toEqual({ draft: "D" });
  expect(w.state.get("a/rows/x/3")).toMatchObject({ parent: "a/rows/x", props: { stage: "Reading" } });
  expect(w.state.get("a/rows/x")!.props).toEqual({});
  h.asked[0].answer({ verdict: "Keep" });
  await w.settled();
  expect(w.state.get("a/rows/x")!.props).toEqual({ got: "Keep" });
});

test("stopping leaves the question open, a late answer is ignored, and starting asks again", async () => {
  const h = held();
  const w = world([one({ async go({ ask, set }) { await set({ got: await ask("Reader", "Read it.") }); } })], { agents: h.agent });
  w.send("a/rows/x", "go");
  await moment();
  w.stop();
  expect(h.asked[0].stopped).toBe(true);
  expect(w.atWork).toEqual([]);
  expect(w.unfinished().map((e) => e.type)).toEqual(["agent.asked"]);
  h.asked[0].answer("late");
  await w.settled();
  expect(types(w)).not.toContain("agent.replied");
  w.start();
  await moment();
  h.asked[1].answer("in time");
  await w.settled();
  expect(w.state.get("a/rows/x")!.props).toEqual({ got: "in time" });
  expect(types(w).filter((t) => t === "agent.asked")).toHaveLength(1);
});

test("nothing asked while agents are stopped is lost", async () => {
  const w = world([one({ async go({ ask, set }) { await set({ got: await ask("Reader", "Read it.") }); } })], { agents: () => "yes", stopped: true });
  w.send("a/rows/x", "go");
  await w.settled();
  expect(w.running).toBe(false);
  expect(w.unfinished()).toHaveLength(1);
  w.start();
  await w.settled();
  expect(w.state.get("a/rows/x")!.props.got).toBe("yes");
});

test("a question waits for a person, and takes one answer from the choices", async () => {
  const w = world([one({ async go({ askYou, set }) { await set({ got: await askYou("Print it?", ["Yes", "No"]) }); } })]);
  w.send("a/rows/x", "go");
  await w.settled();
  const [q] = w.needsYou();
  expect(() => w.answer(q.seq, "Maybe")).toThrow("Yes, No");
  w.answer(q.seq, "Yes");
  await w.settled();
  expect(w.state.get("a/rows/x")!.props.got).toBe("Yes");
  expect(() => w.answer(q.seq, "No")).toThrow("already has an answer");
});

test("a new program changes the next event and leaves earlier ones alone", async () => {
  const say = (word: string) => program({ async go({ set }) { await set({ [word]: true }); } });
  const w = world([one(say("first").on)]);
  w.send("a/rows/x", "go");
  w.program("a/rows", say("second"));
  w.program("a/rows/y", say("only y"));
  w.send("a/rows/x", "go");
  w.send("a/rows/y", "go");
  await w.settled();
  expect(w.state.get("a/rows/x")!.props).toEqual({ first: true, second: true });
  expect(w.state.get("a/rows/y")!.props).toEqual({ "only y": true });
  expect(w.events.filter((e) => e.type === "go").map((e) => e.runs)).toEqual(["a/rows@1", "a/rows@2", "a/rows/y@3"]);
});

test("a failure is recorded in the Thread, and other work goes on", async () => {
  const w = world([one({ bad() { throw new Error("No such page."); }, async good({ set }) { await set({ fine: true }); }, async lost({ ask }) { await ask("Nobody", "Hello?"); } })]);
  for (const t of ["bad", "good", "lost"]) w.send("a/rows/x", t);
  await w.settled();
  expect(w.events.filter((e) => e.type === "behavior.failed").map((e) => e.data.error).sort()).toEqual(["No such page.", "Nobody could not finish. Nobody answers for Nobody."]);
  expect(w.state.get("a/rows/x")!.props.fine).toBe(true);
});

test("a loop between Threads is stopped", async () => {
  const w = world([one({ async ping({ thread, send }) { await send(thread.key === "x" ? "a/rows/y" : "a/rows/x", "ping"); } })], { depth: 10 });
  w.send("a/rows/x", "ping");
  await w.settled();
  expect(w.events.at(-1)!.type).toBe("behavior.failed");
  expect(why(w.events, w.events.length)).toHaveLength(12);
});

test("an earlier moment can be worked out from the events", async () => {
  const w = world([one({ async go({ event, set }) { await set({ n: event.data.n }); } })]);
  for (let n = 1; n < 4; n++) { w.send("a/rows/x", "go", { n }); await w.settled(); }
  expect(fold(w.events.slice(0, 3)).get("a/rows/x")!.props.n).toBe(1);
  expect(fold(w.events)).toEqual(w.state);
});

test("addresses, names and event types are checked before anything is recorded", () => {
  const w = world([one({})]);
  for (const bad of ["a/rows", "A/rows/x", "a/rows/x/3", "a/rows/x y", ""]) expect(() => w.send(bad, "go")).toThrow("is not an address");
  expect(() => w.send("a/none/x", "go")).toThrow("no table called none");
  expect(() => w.send("z/rows/x", "go")).toThrow("no Machine called z");
  expect(() => w.send("a/rows/x", "agent.replied")).toThrow("uses itself");
  expect(() => world([one({}), one({})])).toThrow("Two Machines");
  expect(w.events).toEqual([]);
});

test("programs load from text and record the line of each effect", async () => {
  const w = world([one({})]);
  w.program("a/rows", compile(`import { program } from "terrarium";\n\nexport default program({\n  async go({ set }) {\n    await set({ a: 1 });\n    await set({ b: 2 });\n  },\n});\n`));
  w.send("a/rows/x", "go");
  await w.settled();
  expect(w.events.filter((e) => e.type === "props.changed").map((e) => e.line)).toEqual([5, 6]);
  expect(() => compile("export default program({ go({ set }: Here) {} })")).toThrow("Leave out the type annotations");
  expect(() => compile("const a = 1")).toThrow("export default program");
  expect(() => compile("export default program({ go: 1 })")).toThrow('"go" has to be a function');
});

test("the log is written before anything else learns of an event", () => {
  const log = memory();
  const w = world([one({})], { journal: { ...log, write() { throw new Error("The disk is full."); } } });
  expect(() => w.send("a/rows/x", "go")).toThrow("The disk is full.");
  expect(w.events).toEqual([]);
});
