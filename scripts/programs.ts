/* Copies the town's program files into examples/town/sources.ts, so that a
   page, which cannot read files, has their text too. */
import { readdirSync } from "node:fs";

const folder = new URL("../examples/town/programs/", import.meta.url).pathname;
const texts = await Promise.all(readdirSync(folder).filter((f) => f.endsWith(".ts")).sort().map(async (f) => [f, await Bun.file(folder + f).text()]));
export const made = `/* Made by scripts/programs.ts from the files in programs/. */\nexport const sources: Record<string, string> = ${JSON.stringify(Object.fromEntries(texts), null, 2)};\n`;
if (import.meta.main) await Bun.write(new URL("../examples/town/sources.ts", import.meta.url), made);
