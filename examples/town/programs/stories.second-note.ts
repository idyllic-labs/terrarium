import { program } from "terrarium";

export default program({
  async "note.received"(here) {
    const { thread, event, set, call, write, send } = here;
    const notes = [...thread.props.notes, event.data.text];
    await set({ notes });
    if (notes.length < 2) {
      await set({ stage: "Waiting for a second note" });
      return;
    }

    await set({ stage: "Looking into it" });
    const notice = await call("look-into-it", {
      note: notes.join(" "),
    });
    await write("Notice", notice.text);

    const { needs } = notice;
    if (!needs) return set({ stage: "Ready to print" });
    await set({ stage: `Waiting for the ${needs}` });
    await send(`shed/tools/${needs}`, "tool.wanted", {
      for: `the ${thread.key}`,
      kind: "repair",
    });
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
