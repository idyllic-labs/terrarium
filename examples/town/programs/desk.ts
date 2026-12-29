import { program } from "terrarium";

// Each Machine's own Thread. You write, and its main agent
// answers from the rows of its tables.
export default program({
  async "message.posted"(here) {
    const { thread, event, rows, ask, send } = here;
    const tables = ["stories", "tools", "topics", "lessons"];
    const seen = tables.flatMap((table) => rows(table));
    const answer = await ask(thread.machine, event.data.text, {
      rows: seen.map((row) => row.props),
    });
    await send(thread.address, "message.answered", {
      text: answer,
    });
  },
});
