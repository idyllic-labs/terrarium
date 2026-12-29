/* One program starts some work and is closed before the agent answers.
   Another opens the same log and finishes it. */
import { rmSync } from "node:fs";
import { program, World, type Agent } from "terrarium";
import { file } from "terrarium/file";

const log = ".terrarium/restart.jsonl";
rmSync(log, { force: true });

const desk = {
  id: "desk", name: "Desk",
  tables: {
    letters: {
      program: program({
        async "letter.arrived"({ event, set, ask }) {
          await set({ stage: "Reading" });
          const reply = await ask("Clerk", "Answer this letter.", { letter: event.data.text });
          await set({ stage: "Answered", reply });
        },
      }),
    },
  },
};
const show = (world: World) => world.events.map((e) => `${e.seq} ${e.type}`).join(", ");
const never: Agent = () => new Promise(() => {});

const monday = new World({ machines: [desk], journal: file(log), agents: { Clerk: never } });
monday.send("desk/letters/ivy", "letter.arrived", { text: "Is the hall free on Friday?" });
await new Promise((r) => setTimeout(r, 20));
monday.close();
console.log("Monday   ", show(monday));

const tuesday = new World({ machines: [desk], journal: file(log), agents: { Clerk: () => "Yes, from six." } });
await tuesday.settled();
console.log("Tuesday  ", show(tuesday));
console.log(tuesday.state.get("desk/letters/ivy")!.props);
