/* The town in a terminal.
   bun run play [--fresh] [--quick]
   Its log is .terrarium/town.jsonl, so you can leave and come back. The files
   in programs/ can be edited while it runs. */
import { rmSync, watch } from "node:fs";
import { createInterface } from "node:readline";
import { compile, fold, parse, threads, why, type Event } from "../../src";
import { file } from "../../src/file";
import { scripted } from "./agents";
import { amber, blue, bold, bone, ice, pink, quiet } from "./ink";
import { say, threadName, who } from "./say";
import { choices, notes, questions, town } from "./town";

const args = new Set(process.argv.slice(2)), quick = args.has("--quick"), log = ".terrarium/town.jsonl", tty = process.stdin.isTTY === true;
if (args.has("--help") || args.has("-h")) { console.log("bun run play [--fresh] [--quick]\n\n  --fresh   start the town over\n  --quick   do not wait for the agents"); process.exit(0); }
if (args.has("--fresh")) rmSync(log, { force: true });

const folder = new URL("programs/", import.meta.url).pathname, texts = new Map<string, string>();
for (const { files } of choices) for (const f of Object.keys(files)) texts.set(f, await Bun.file(folder + f).text());
// Go on with the programs that were in use, when their files are still the same.
const journal = file(log), using = new Map<string, string>(choices.map((c) => [c.target, Object.keys(c.files)[0]]));
for (const line of journal.read()) { const e = JSON.parse(line); if (e.type !== "program.changed") continue; const name = [...texts].find(([, text]) => text === e.data.source)?.[0]; if (name) using.set(e.data.target, name); }
const programs = Object.fromEntries([...using].map(([target, f]) => [target, compile(texts.get(f)!)]));
const world = town({ programs, agents: scripted(quick ? 0 : 1200), journal, delay: () => (quick ? 0 : 160) }, (f) => compile(texts.get(f)!));

const COLOUR: Record<string, (t: string) => string> = { paper: bone, shed: blue, class: amber };
const HELP = `
  note [your words]      a reader writes about the footbridge
  mark [question 1-3]    mark a question on the workbook page
  return                 the drill comes back to the shed
  answer <number>        answer what is waiting for you
  program [name]         list the prepared programs, or use one
  stop, start            stop every agent, and let them go on
  look                   the three Machines and their Threads
  why <event>            what led to an event
  help, quit
`;

const input = tty ? createInterface({ input: process.stdin, output: process.stdout, prompt: "> " }) : null;
const print = (line: string) => { if (tty) process.stdout.write("\r\x1b[K"); console.log(line); input?.prompt(true); };
const cut = (text: string, width: number) => (text.length > width ? `${text.slice(0, width - 1)}…` : text);

function row(e: Event) {
  const depth = Math.min(why(world.events, e.seq).length - 1, 6), { machine, table } = parse(e.thread), name = table ? threadName(world, e.thread) : who(world, { ...e, by: machine });
  const text = say(world, e), tone = e.type === "person.asked" ? amber : /failed|refused/.test(e.type) ? pink : (t: string) => t;
  const room = Math.max(40, (process.stdout.columns ?? 100) - 24 - depth * 2);
  return `${quiet(String(e.seq).padStart(4))}  ${" ".repeat(depth * 2)}${COLOUR[machine](name)}  ${tone(cut(text, room))}${e.line ? quiet(`  line ${e.line}`) : ""}`;
}
function look() {
  const working = new Set(world.atWork.map((e) => e.thread.split("/").slice(0, 3).join("/")));
  return world.machines.map((m) => `\n  ${COLOUR[m.id](bold(m.name))}  ${quiet(m.about ?? "")}\n${Object.keys(m.tables).flatMap((t) => threads(world.state, m.id, t)).map((r) => `    ${String(r.props.title).padEnd(13)}${r.props.where ?? (r.props.about ? `${r.props.stage}, about ${r.props.about.toLowerCase()}` : r.props.stage)}${r.props.line?.length ? quiet(`, then ${r.props.line.map((w: { for: string }) => w.for).join(", then ")}`) : ""}${working.has(r.address) ? ice("  working") : ""}`).join("\n")}`).join("\n") + "\n";
}
const asking = () => world.needsYou().map((q) => `\n  ${amber("Needs you")}  ${q.data.question}\n${q.data.choices.map((c: string, i: number) => `    answer ${i + 1}   ${c}`).join("\n")}\n`).join("");
function rest() {
  if (!world.running) { const left = world.unfinished().filter((e) => e.type === "agent.asked").length; return `  ${quiet(left ? `Agents are stopped. ${left} question${left > 1 ? "s are" : " is"} still here. Type start.` : "Agents are stopped. Type start.")}`; }
  const line = fold(world.events).get("shed/tools/drill")?.props.line ?? [];
  return asking() || `  ${quiet(line.length ? "Quiet. The drill is wanted. Type return." : "Quiet. Type note, mark, look or help.")}`;
}

const prepared = choices.flatMap((c) => Object.entries(c.files).map(([f, name]) => ({ target: c.target, file: f, name }))).filter((p) => p.target.includes("/"));
function use(target: string, f: string, text: string) { world.program(target, compile(text), text); using.set(target, f); }

async function run(words: string) {
  const [command, ...more] = words.trim().split(/\s+/), arg = more.join(" ");
  switch (command) {
    case "": return;
    case "note": world.send("paper/stories/footbridge", "note.received", { text: arg || notes.footbridge[0] }, "A reader"); return;
    case "mark": { const q = questions["pilot-holes"][(Number(arg) || 2) - 1]; if (!q) throw new Error("There are three questions. Try mark 2."); world.send("class/topics/pilot-holes", "page.marked", { question: q }); return; }
    case "return": { const { where } = world.state.get("shed/tools/drill")!.props; if (where === "On the shelf") throw new Error("The drill is on the shelf already."); world.send("shed/tools/drill", "tool.returned", {}, where.startsWith("Out with ") ? where.slice(9) : "The borrower"); return; }
    case "answer": { const [q] = world.needsYou(); if (!q) throw new Error("Nothing is waiting for you."); const choice = q.data.choices[Number(arg) - 1]; if (!choice) throw new Error(`Type a number from 1 to ${q.data.choices.length}.`); world.answer(q.seq, choice); return; }
    case "program": {
      if (!arg) { print(prepared.map((p) => `  ${using.get(p.target) === p.file ? blue("●") : quiet("○")} ${p.file.replace(/\.ts$/, "").padEnd(22)}${p.name}`).join("\n")); return; }
      const p = prepared.find((x) => x.file === `${arg.replace(/\.ts$/, "")}.ts`); if (!p) throw new Error(`There is no program called ${arg}. Type program to see them.`);
      use(p.target, p.file, texts.get(p.file)!); return;
    }
    case "stop": world.stop(); return;
    case "start": world.start(); return;
    case "look": print(look()); return;
    case "why": { const chain = why(world.events, Number(arg)); if (!chain.length) throw new Error(`There is no event ${arg}.`); print(chain.map(row).join("\n")); return; }
    case "help": print(HELP); return;
    case "quit": case "exit": leave(); return;
    default: throw new Error(`There is no command called ${command}. Type help.`);
  }
}
function leave(): never { world.close(); if (tty) console.log(`\n${quiet(`The town is kept in ${log}. bun run play goes on from here.`)}`); process.exit(0); }

world.on((e) => { if (e) print(row(e)); });
// A saved file is used from the next event on.
const wait = new Map<string, ReturnType<typeof setTimeout>>();
if (tty) watch(folder, (_, name) => {
  if (!name || !texts.has(name)) return;
  clearTimeout(wait.get(name));
  wait.set(name, setTimeout(async () => {
    const text = await Bun.file(folder + name).text(); if (text === texts.get(name)) return;
    texts.set(name, text);
    for (const [target, f] of using) if (f === name) try { use(target, f, text); } catch (error) { print(pink(`  ${name} is not in use. ${(error as Error).message}`)); }
  }, 80));
});

console.log(look());
let told = 0;
const settle = async () => { const turn = ++told; await world.settled(); if (turn === told) print(rest()); };
if (input) {
  input.on("line", (line) => { void run(line).catch((e: Error) => print(pink(`  ${e.message}`))).then(settle); });
  input.on("close", leave);
  void settle();
} else {
  // From a pipe, each line waits until the town is quiet.
  await world.settled();
  for (const line of (await Bun.stdin.text()).split("\n")) {
    if (!line.trim()) continue;
    console.log(`> ${line}`);
    try { await run(line); } catch (error) { console.log(pink(`  ${(error as Error).message}`)); }
    await world.settled();
    if (!/^(look|why|program$|help)/.test(line)) print(rest());
  }
  leave();
}
