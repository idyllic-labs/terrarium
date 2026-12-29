import { afterEach, expect, test } from "bun:test";
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { command } from "../src/command";
import { file } from "../src/file";
import { one, world } from "./kit";

const made: string[] = [];
const folder = () => { const f = mkdtempSync(join(tmpdir(), "terrarium-")); made.push(f); return f; };
afterEach(() => { for (const f of made.splice(0)) rmSync(f, { recursive: true, force: true }); });
const machine = one({ async go({ ask, set }) { await set({ got: await ask("Reader", "Read it.", { page: 1 }) }); } });

test("a World goes on from its file, and a line that was cut short is dropped", async () => {
  const path = join(folder(), "deep", "log.jsonl");
  const before = world([machine], { journal: file(path), stopped: true });
  before.send("a/rows/x", "go");
  await before.settled();
  before.close();
  appendFileSync(path, '{"seq":4,"at":');
  const after = world([machine], { journal: file(path), agents: () => "done" });
  await after.settled();
  expect(after.state.get("a/rows/x")!.props.got).toBe("done");
  for (const line of readFileSync(path, "utf8").trim().split("\n")) JSON.parse(line);
});

test("a changed program does not guess where it was", async () => {
  const path = join(folder(), "log.jsonl");
  const before = world([machine], { journal: file(path), stopped: true });
  before.send("a/rows/x", "go"); await before.settled(); before.close();
  const after = world([one({ async go({ set }) { await set({ other: true }); } })], { journal: file(path) });
  await after.settled();
  expect(after.events.at(-1)!.data.error).toContain("The program changed while this was unfinished.");
});

test("any program can be an agent", async () => {
  const agent = command(["bun", "-e", 'const r = JSON.parse(await Bun.stdin.text()); console.log("thinking"); console.log(JSON.stringify({ page: r.see.page, task: r.task }));']);
  const w = world([machine], { agents: { Reader: agent } });
  w.send("a/rows/x", "go"); await w.settled();
  expect(w.state.get("a/rows/x")!.props.got).toEqual({ page: 1, task: "Read it." });
});

test("a program that fails or runs too long says so", async () => {
  const ask = { agent: "Reader", about: "", task: "", see: {}, thread: "a/rows/x" }, never = new AbortController().signal;
  expect(command(["bun", "-e", 'console.error("No paper."); process.exit(2)'])(ask, never)).rejects.toThrow("No paper.");
  expect(command(["bun", "-e", 'console.log("hm")'])(ask, never)).rejects.toThrow("did not end with a line of JSON");
  expect(command(["sleep", "5"], { seconds: 0.1 })(ask, never)).rejects.toThrow();
});
