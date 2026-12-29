import { spawn } from "node:child_process";
import type { Agent } from "./types";

/** Lets any program be an agent. It gets the request as JSON on standard
    input and answers with JSON on the last line it prints. */
export function command(line: string[], { seconds = 180 } = {}): Agent {
  return (request, signal) => new Promise((resolve, reject) => {
    const child = spawn(line[0], line.slice(1), { signal: AbortSignal.any([signal, AbortSignal.timeout(seconds * 1000)]), stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err += d; });
    child.on("error", reject);
    // A program that never reads its input is still allowed to answer.
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify(request));
    child.on("close", (code) => {
      const last = out.trim().split("\n").at(-1) ?? "";
      if (code) return reject(new Error(err.trim().split("\n").at(-1) || `${line[0]} ended with code ${code}.`));
      try { resolve(JSON.parse(last)); } catch { reject(new Error(`${line.join(" ")} did not end with a line of JSON.`)); }
    });
  });
}
