import { program } from "terrarium";

export default program({
  async "tool.wanted"({ thread, event, from, set, send }) {
    const { for: name, kind } = event.data;
    const want = { for: name, kind, from };
    if (thread.props.where !== "On the shelf") {
      await set({ line: [...thread.props.line, want] });
      return;
    }
    await set({ where: `Kept for ${want.for}` });
    await send(want.from, "tool.ready", { tool: thread.key });
  },

  async "tool.returned"({ thread, set, askYou, send }) {
    const line = [...thread.props.line];
    if (!line.length) return set({ where: "On the shelf" });

    // Others may join the line while you think.
    const choice = await askYou(
      `Who gets the ${thread.key}?`,
      line.map((w) => w.for),
    );
    const next = line.find((w) => w.for === choice);
    const rest = [...thread.props.line]
      .filter((w) => w.for !== choice);
    await set({ where: `Kept for ${next.for}`, line: rest });
    await send(next.from, "tool.ready", { tool: thread.key });
  },
});
