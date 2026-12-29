import { program } from "terrarium";

export default program({
  async "topic.unclear"({ event, set, call, write, send }) {
    const { topic } = event.data;
    await set({ stage: "Being rewritten", about: topic });
    const page = await call("plan-a-lesson", event.data);
    await write("Tomorrow", page.text);
    await set({ stage: "Ready", drill: "Asked for" });
    await send("shed/tools/drill", "tool.wanted", {
      for: "the lesson", kind: "practice",
    });
  },

  async "tool.ready"({ set }) {
    await set({ drill: "Yes" });
  },

  async "repair.announced"({ thread, event, set, write }) {
    const { what } = event.data, page = thread.files.Tomorrow;
    const line = `On Saturday we mend the ${what.toLowerCase()}.`;
    await write("Tomorrow", `${page}\n\n${line}`);
    await set({ outing: what });
  },
});
