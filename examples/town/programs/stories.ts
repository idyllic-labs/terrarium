import { program } from "terrarium";

export default program({
  async "note.received"(here) {
    const { thread, event, set, call, write, send } = here;
    await set({ stage: "Looking into it" });
    const notice = await call("look-into-it", {
      note: event.data.text,
    });
    await write("Notice", notice.text);

    if (notice.needs) {
      const { needs } = notice;
      await set({ stage: `Waiting for the ${needs}` });
      await send(`shed/tools/${needs}`, "tool.wanted", {
        for: `the ${thread.key}`,
        kind: "repair",
      });
    } else await set({ stage: "Ready to print" });
  },

  async "tool.ready"({ event, thread, set, askYou, send }) {
    await set({ stage: "Needs you" });
    const answer = await askYou(
      `The ${event.data.tool} is free. Print the notice?`,
      ["Print it", "Hold it"],
    );
    if (answer === "Hold it") {
      return set({ stage: "On hold" });
    }

    await set({ stage: "Printed" });
    await send("class/lessons/tomorrow", "repair.announced", {
      what: thread.props.title,
    });
  },
});
