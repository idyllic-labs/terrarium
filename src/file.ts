import { closeSync, existsSync, mkdirSync, openSync, readFileSync, truncateSync, writeSync } from "node:fs";
import { dirname } from "node:path";
import type { Journal } from "./types";

/** Keeps the log in a file, one line at a time. A line that was cut short when
    the computer stopped is dropped. One World at a time may use the file. */
export function file(path: string): Journal {
  let out: number | undefined;
  return {
    read() {
      if (!existsSync(path)) return [];
      const bytes = readFileSync(path), end = bytes.lastIndexOf(10) + 1;
      if (end < bytes.length) truncateSync(path, end);
      return bytes.subarray(0, end).toString("utf8").split("\n").filter(Boolean);
    },
    write(line) {
      if (out === undefined) { mkdirSync(dirname(path), { recursive: true }); out = openSync(path, "a"); }
      writeSync(out, `${line}\n`);
    },
    // The file is closed when the process ends. Tests and tools can do it sooner.
    ...{ close() { if (out !== undefined) closeSync(out); out = undefined; } },
  };
}
