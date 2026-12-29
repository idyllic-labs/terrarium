/* Programs can be loaded as text, so that they can be edited while the World
   runs. The text runs with all the rights of the page or process around it. */
import { program, type Program } from "./types";

/** Turn the text of a program file into a program. It has to be TypeScript
    that is also JavaScript, which is what you get without type annotations. */
export function compile(source: string): Program {
  const body = source.split("\n").map((line, i) => line
    .replace(/^import\b.*$/, "")
    .replace(/^export default\b/, "return")
    // Each effect is told which line it is on, and the log keeps it.
    .replace(/(^|[^.\w$])(set|write|send|call|ask|askYou)\(/g, `$1$2.at(${i + 1})(`)).join("\n");
  let made: unknown;
  try { made = new Function("program", `"use strict";${body}`)(program); }
  catch (error) {
    const hint = error instanceof SyntaxError && /[\w)\]}?]\s*:\s*(string|number|boolean|any|unknown|void|Promise|Here|Data)\b/.test(source) ? " Leave out the type annotations." : "";
    throw new Error((error instanceof Error ? error.message : String(error)).replace(/\.?$/, ".") + hint);
  }
  const on = (made as Program | undefined)?.on;
  if (!on || typeof on !== "object") throw new Error("The file has to end with: export default program({ ... })");
  for (const [type, behavior] of Object.entries(on)) if (typeof behavior !== "function") throw new Error(`"${type}" has to be a function.`);
  return { on };
}
