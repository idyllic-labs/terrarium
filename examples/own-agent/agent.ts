/* An agent is any program that reads one JSON request from standard input and
   prints its answer as JSON on the last line. This one needs no model. To use
   one, send `about`, `task` and `see` to it here and print what comes back. */
const { task, see } = JSON.parse(await Bun.stdin.text()) as { task: string; see: { note: string } };

console.error(`Task: ${task}`);
const words = see.note.split(/\s+/);
console.log(JSON.stringify({
  text: `${words.slice(0, 5).join(" ")}\n\n${see.note} Reported in ${words.length} words.`,
  needs: /plank|board/i.test(see.note) ? "drill" : null,
}));

export {};
