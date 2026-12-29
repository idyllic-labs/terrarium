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

  async "tool.returned"({ thread, set, send }) {
    // A repair goes ahead of practice.
    const line = [...thread.props.line];
    const next = line.find((w) => w.kind === "repair")
      ?? line[0];
    if (!next) return set({ where: "On the shelf" });

    const rest = line.filter((w) => w !== next);
    await set({ where: `Kept for ${next.for}`, line: rest });
    await send(next.from, "tool.ready", { tool: thread.key });
  },
});
