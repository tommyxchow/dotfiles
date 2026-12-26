// What better.mjs keeps from day to day, in a file of its own, since day.mjs writes there too and better.mjs reads day.mjs.
// hq/start-worker.sh adds a line there for each session on trial with a shorter chat.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const STATE = path.join(os.homedir(), ".local", "state", "retro");
const KEPT = path.join(STATE, "better.jsonl");

// Only ever adds a line, so two programs at once lose nothing of each other's. It starts one too, in case the last was cut off.
export function add(line, file = KEPT) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `\n${JSON.stringify(line)}\n`);
}
// Every change and rule, and the newest numbers and findings of each day.
export function readKept(file = KEPT) {
  let text = "";
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  const lines = text.split("\n").flatMap((line) => {
      try {
        return [JSON.parse(line)];
      } catch {
        return []; // Blank, or cut off as the computer stopped.
      }
    }),
    dayOf = (one) => (one.numbers ? `numbers ${one.day}` : one.found ? `found ${one.day}` : ""),
    newest = new Map(lines.map((one) => [dayOf(one), one]));
  return lines.filter((one) => !dayOf(one) || newest.get(dayOf(one)) === one);
}

// A rule's name in what a day found. One commit can bring two.
export const foundBy = ({ rule, pattern }) => `${rule} ${pattern}`;
// How often each rule's pattern is in a day's rows, for day.mjs, which has just read them.
export function countRules(rows, kept, day) {
  const tried = kept.filter((one) => one.rule && one.day <= day);
  return Object.fromEntries(
    tried.map((one) => [foundBy(one), rows.filter((row) => new RegExp(one.pattern, "i").test(row)).length]),
  );
}
