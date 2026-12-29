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
    // Whoever asked first gets it.
    const [next, ...line] = thread.props.line;
    if (!next) return set({ where: "On the shelf" });

    await set({ where: `Kept for ${next.for}`, line });
    await send(next.from, "tool.ready", { tool: thread.key });
  },
});
