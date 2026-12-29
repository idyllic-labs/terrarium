# Reference

## Addresses

| Address | What it is |
|---|---|
| `paper` | A Machine's own Thread |
| `paper/stories/footbridge` | A Thread in the `stories` table, with the key `footbridge` |
| `paper/stories/footbridge/15` | The work of a workflow that event 15 called |

You can send events to the first two. A Thread is made when it is first sent something.

## A Machine

```ts
type Machine = {
  id: string;                          // begins every address in the Machine
  name: string;
  about?: string;
  tables: Record<string, Table>;
  workflows?: Record<string, Workflow>;
  agents?: Record<string, string>;     // the name of each agent, and its instructions
  program?: Program;                   // for the Machine's own Thread
};
type Table = {
  name?: string;
  start?: object;                      // the values a new Thread begins with
  program?: Program;
  accepts?: Record<string, string[]>;  // { "tool.wanted": ["paper", "class"] }
};
```

A Machine can always send events to its own Threads. An event from another Machine has to be listed in `accepts`.

## What a program can do

`program({ "event.type": async (here) => { ... } })` makes a program. A behavior and a workflow receive the same things:

| Name | What it does |
|---|---|
| `event`, `input` | The event, and its data. In a workflow, `input` is what it was called with |
| `from` | The address that sent the event |
| `thread` | `address`, `machine`, `table`, `key`, and the current `props` and `files` |
| `rows(table)` | Every Thread in one of this Machine's tables |
| `set(props)` | Changes some values in the Thread's row |
| `write(name, text)` | Saves a new version of a file |
| `send(address, type, data)` | Sends an event to a Thread. Throws if the other Machine does not accept it |
| `call(workflow, input)` | Calls a workflow in a Thread of its own and waits for its result |
| `ask(agent, task, see)` | Asks an agent and waits for its answer |
| `askYou(question, choices)` | Asks a person and waits for one of the choices |

Behaviors for different events run side by side. Read `thread.props` just before you change it, and nothing can come between the two:

```ts
await set({ line: [...thread.props.line, want] });
```

If a value was read before an `await`, it may be out of date after it.

### Running again

When a log is opened, unfinished programs run again from the first line. The runtime finds each effect by its place, so a program has to do the same things in the same order when it sees the same state. Avoid deciding what to do from the time or a random number. Get those from an event.

## A World

```ts
const world = new World({ machines, agents, programs, journal, stopped, delay, now, depth });
```

Only `machines` is needed. `agents` is one function for all of them, or one for each name. `programs` replaces the programs of tables or single Threads. `depth` is how long a chain of causes may get before the World stops reacting, 60 unless you set it.

| Member | What it does |
|---|---|
| `send(address, type, data, by)` | Sends an event from outside |
| `open(address, props, files)` | Makes a Thread with something in it |
| `answer(seq, choice)` | Answers a question that waits for a person |
| `program(target, program)` | Changes the program of a table (`shed/tools`) or of one Thread (`shed/tools/drill`) |
| `stop()`, `start()`, `running` | Stops every agent, and lets them go on |
| `unfinished()`, `needsYou()`, `atWork` | What has not ended, what waits for a person, and what agents are doing now |
| `events`, `state` | The log, and every Thread as it is now |
| `on(listener)` | Hears each event as it is recorded, and `null` when agents are stopped or started |
| `settled()` | Resolves when nothing more will happen by itself |
| `close()` | Lets go of the log |

`fold(world.events.slice(0, 20))` is the state at event 20. `why(world.events, 20)` is the chain that led to it.

## The events the runtime records

| Type | Data |
|---|---|
| `thread.opened`, `props.changed` | The values |
| `file.saved` | `name`, `text` |
| `workflow.called`, `workflow.returned`, `workflow.failed` | `workflow` with `input`, `result` or `error` |
| `agent.asked`, `agent.replied`, `agent.stopped`, `agent.failed` | `agent` with `task` and `see`, `reply` or `error` |
| `person.asked`, `person.answered` | `question` and `choices`, `answer` |
| `behavior.failed` | `event`, `error` |
| `send.refused` | `to`, `type` |
| `program.changed` | `target`, `version`, and `source` if it was given |

A program can react to any of these. Names that begin like them are kept for the runtime.

## The log

`file("town.jsonl")` from `terrarium/file` keeps one line of JSON for each event:

```json
{"seq":24,"at":1767225600000,"thread":"shed/tools/drill","type":"props.changed","data":{"line":[{"for":"the footbridge","kind":"repair","from":"paper/stories/footbridge"}]},"by":"shed","cause":23,"step":1,"line":8}
```

- `cause` is the event this one came from, and `step` its place among the things that event led to.
- `from` is the Thread that sent it, when that is another Thread.
- `runs` is the program that reacts to it, such as `shed/tools@2`.
- `line` is the line of the program, when the program was loaded with `compile`.

A line such as `{"done":23}` means that the reaction to event 23 has finished. A last line that was cut short is dropped when the file is opened. Any object with `read()` and `write(line)` can take the place of the file.

## Programs from text

`compile(source)` turns the text of a program file into a program, and gives each effect its line number. The text has to be TypeScript without type annotations, and has to end in `export default program({ ... })`. It can use what JavaScript offers, and no imports. Only load text you trust.
