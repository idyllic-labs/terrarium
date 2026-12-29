import { program, World } from "terrarium";

const kitchen = {
  id: "kitchen", name: "Kitchen",
  tables: {
    jars: {
      start: { left: 2 },
      program: program({
        async "scoop.taken"({ thread, set, send }) {
          const left = thread.props.left - 1;
          await set({ left });
          if (!left) await send("shop/lists/saturday", "jar.empty", { what: thread.key });
        },
      }),
    },
  },
};

const shop = {
  id: "shop", name: "Shop",
  tables: {
    lists: {
      start: { buy: [] },
      accepts: { "jar.empty": ["kitchen"] },
      program: program({
        async "jar.empty"({ thread, event, set }) {
          await set({ buy: [...thread.props.buy, event.data.what] });
        },
      }),
    },
  },
};

const world = new World({ machines: [kitchen, shop] });
world.send("kitchen/jars/coffee", "scoop.taken");
world.send("kitchen/jars/coffee", "scoop.taken");
await world.settled();

for (const e of world.events) console.log(e.seq, e.cause ? `because of ${e.cause}` : "from outside", e.thread, e.type, JSON.stringify(e.data));
