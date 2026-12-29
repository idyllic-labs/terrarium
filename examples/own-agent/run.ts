/* The town, with a program of your own as the paper's Reporter. */
import { command } from "terrarium/command";
import { scripted } from "../town/agents";
import { town } from "../town/town";

const mine = command(["bun", new URL("agent.ts", import.meta.url).pathname], { seconds: 30 });
const world = town({ agents: { ...scripted(), Reporter: mine } });

world.send("paper/stories/footbridge", "note.received", { text: "Two planks are missing from the footbridge." });
await world.settled();
console.log(world.state.get("paper/stories/footbridge"));
