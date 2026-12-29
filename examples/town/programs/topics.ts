import { program } from "terrarium";

export default program({
  async "page.marked"({ thread, event, set, send }) {
    const marks = thread.props.marks + 1;
    await set({ marks, stage: "Unclear" });
    await send("class/lessons/tomorrow", "topic.unclear", {
      topic: thread.props.title,
      question: event.data.question,
    });
  },
});
