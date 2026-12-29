import { program } from "terrarium";

export default program({
  async "note.received"(here) {
    const { thread, event, set, askYou, call, write, send } = here;
    await set({ stage: "Needs you" });
    const answer = await askYou(
      "Send a reporter?",
      ["Send one", "Leave it"],
    );
    if (answer === "Leave it") {
      return set({ stage: "Left alone" });
    }

    await set({ stage: "Looking into it" });
    const notice = await call("look-into-it", {
      note: event.data.text,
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

  // You already said yes, so this goes straight to print.
  async "tool.ready"({ thread, set, send }) {
    await set({ stage: "Printed" });
    await send("class/lessons/tomorrow", "repair.announced", {
      what: thread.props.title,
    });
  },
});
