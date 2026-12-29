# Idyllic Terrarium

Idyllic Terrarium is a small TypeScript runtime for work that several AI agents share. Each piece of work has a Thread, which keeps its history and runs a short program when something happens. Threads can send events to one another.

![A glass box with a printing press, a shed and an open workbook inside. A light drops in through the lid and runs from one to the next, and each works when the light reaches it](assets/hero.gif)

[Playground](https://idylliclabs.com/projects/terrarium#playground) · [Write-up](https://idylliclabs.com/projects/terrarium#write-up) · [Reference](docs/reference.md)

## Run the town

You need [Bun](https://bun.sh) 1.3 or later. No account or model is involved.

```sh
git clone https://github.com/idyllic-labs/terrarium.git
cd terrarium
bun install
bun run play
```

The town has three Machines, which are groups of Threads with one purpose: a street paper, a shed that lends tools and an evening class. Type `note` to send the paper a reader's letter about a broken footbridge, `return` when the shed wants its drill back, and `answer 1` when a question waits for you. The agents are short scripts.

<img src="assets/terminal.svg" width="720" alt="The town in a terminal. A note leads to eleven more events and ends with the footbridge waiting for a drill. When the drill comes back, the paper asks whether to print its notice.">

Each line is one event, set further in than the event that caused it. The line number at the end says which line of the program did it. While the town runs, edit a file in [`examples/town/programs`](examples/town/programs) and save it. The next event uses the new version.

The [playground](https://idylliclabs.com/projects/terrarium#playground) runs the same town in a web page.

![The town in the playground. The paper, the shed and the class are side by side with their Threads. A light is travelling from tomorrow's lesson to the drill, which hangs as an empty outline because it is out](assets/canvas.png)

## A small example

A Machine owns tables, and each row of a table is a Thread. The table's program says what to do about each type of event. Here the kitchen counts scoops of coffee and tells the shop when the jar is empty. This is the kitchen, from [`examples/jars.ts`](examples/jars.ts):

```ts
const kitchen = {
  id: "kitchen", name: "Kitchen",
  tables: {
    jars: {
      start: { left: 2 },
      program: program({
        async "scoop.taken"({ thread, set, send }) {
          const left = thread.props.left - 1;
          await set({ left });
          if (!left) await send("shop/lists/saturday", "jar.empty", { what: thread.key });
        },
      }),
    },
  },
};
```

The shop lists which events it accepts and from whom: `accepts: { "jar.empty": ["kitchen"] }`. Anything else from the kitchen is refused, and the refusal is recorded. The rest of the file takes two scoops and prints the log. `bun run jars` prints:

```text
1 from outside kitchen/jars/coffee thread.opened {"left":2}
2 from outside kitchen/jars/coffee scoop.taken {}
3 from outside kitchen/jars/coffee scoop.taken {}
4 because of 2 kitchen/jars/coffee props.changed {"left":1}
5 because of 3 kitchen/jars/coffee props.changed {"left":0}
6 because of 3 shop/lists/saturday thread.opened {"buy":[]}
7 because of 3 shop/lists/saturday jar.empty {"what":"coffee"}
8 because of 7 shop/lists/saturday props.changed {"buy":["coffee"]}
```

## How it works

![The jar's program sets how much is left and sends an event to the shop's list, whose own program adds coffee. Below, the log holds all eight events, with an arc from each one to the event that caused it](assets/how-it-works.svg)

- **The log.** Every change is an event, recorded before anything reacts to it. The state of the town is worked out from the log, so you can also see it as it was at any earlier event.
- **Agents.** A program can call a workflow, which is a function that asks one or more agents for work. Each call works in a Thread of its own. An agent sees only what the question hands it, and the question is in the log with its answer.
- **Stopping.** `world.stop()` stops every agent. A question without an answer stays open, and `world.start()` asks it again.
- **Restarting.** After a restart, a program that had not finished runs again from its first line. Whatever it already did is found in the log and is not repeated.
- **Questions for you.** `askYou` puts a question to a person and waits for as long as it takes.

![The footbridge's Thread in the playground. The notice is saved, the shed has said that the drill is free, and an amber card asks whether to print it](assets/playground.png)

`bun run restart` closes a program while an agent is still thinking, then opens the same log in another:

```text
Monday    1 thread.opened, 2 letter.arrived, 3 props.changed, 4 agent.asked
Tuesday   1 thread.opened, 2 letter.arrived, 3 props.changed, 4 agent.asked, 5 agent.replied, 6 props.changed
{
  stage: "Answered",
  reply: "Yes, from six.",
}
```

## Change what an event does

In the town, a repair and a lesson both want the drill. With `tools.ts` the one that asked first gets it. With `tools.repairs-first.ts` the repair does. `program tools.repairs-first` switches in the terminal. In the playground you can switch, or edit the program in the page. The lines that ran for the last event are marked.

![The drill's Thread beside its program. Orla has brought the drill back. Two lines of the program are marked, and the drill is kept for the footbridge ahead of the lesson](assets/program.png)

## Use your own agent

An agent is a function, or any program that reads one JSON request and prints its answer as JSON on the last line:

```ts
import { command } from "terrarium/command";

const world = town({ agents: { ...scripted(), Reporter: command(["bun", "examples/own-agent/agent.ts"]) } });
```

The request has `agent`, `about` (its instructions), `task`, `see` and `thread`. [`examples/own-agent/agent.ts`](examples/own-agent/agent.ts) is a complete program that needs no model, and `bun run own-agent` runs the town with it as the paper's reporter. A command runs with your permissions.

## What is inside

| Path | Contents |
|---|---|
| [`src/world.ts`](src/world.ts) | The log, programs, workflows, agents, permissions and going on after a restart |
| [`src/state.ts`](src/state.ts) | Working out the state from events, and what led to an event |
| [`src/compile.ts`](src/compile.ts) | Loading a program from text and noting its lines |
| [`src/file.ts`](src/file.ts), [`src/command.ts`](src/command.ts) | A log in a file, and a program as an agent |
| [`examples/town/`](examples/town) | The town, its programs, its agents and the terminal version |
| [`test/`](test) | Tests, including one that cuts the town's log after every line and checks that it ends up the same |

The runtime has no dependencies. Everything but `file.ts` and `command.ts` also runs in a web page. [docs/reference.md](docs/reference.md) lists what a program can do, every event the runtime records, and the format of the log.

## Limits

- One process at a time may use a log. The whole log is kept in memory.
- Work outside the runtime, such as sending an email from a program, can happen twice if the process ends before the result is recorded.
- A program that has changed cannot always finish work the old one began. When the two disagree, the Thread records an error and stops there.
- Programs run with all the rights of the process or page around them. Permissions decide which events a Machine accepts. They do not contain code.
- There is no clock. Something outside has to send an event when a day begins.
- It is a study at version 0.1, written for one person's machines. The interface may change.

## What we learned

Recording what a program did is not enough to run it again safely. The program also has to see what it saw the first time. When a program is repeated, the runtime shows it the state from just before each recorded step, and it catches up with the present only when it reaches something new.

## Related work

- [Temporal](https://docs.temporal.io/workflows) repeats a workflow against its recorded history. Use it, or something like it, for work that has to survive in production.
- [Event sourcing](https://martinfowler.com/eaaDev/EventSourcing.html) keeps changes and works out the state from them.
- [Erlang](https://www.erlang.org/doc/system/conc_prog.html) builds systems from small processes that keep their own state and send one another messages.
- [Matrix](https://matrix.org/docs/matrix-concepts/rooms_and_events/) puts messages, software and people in rooms with a shared history of events.

## License

[MIT](LICENSE). Made by William Chen at Idyllic Labs.
