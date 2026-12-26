// What HQ writes down once and every other place follows from. An event is written whole, in one place, before anything else changes, and then its
// steps change the rest. Each step finds its own work done when it runs again, so a run that was cut off anywhere is finished by the next one.
// record.mjs has the events there are and the steps of each. Nothing here knows what they change.
//
// ~/.local/state/hq/events/<year>-<month>.jsonl holds one JSON object a line, only ever added to: an event, { id, at, event, … }, and after it
// { done: <its id>, at, said, whole } with what a step that's done said by the step's name, and whether that was the last of them, and { of: <its id>,
// at, … } with more to it.

import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { alone } from "../../../../bin/today.mjs";

export const HQ = path.join(os.homedir(), ".local", "state", "hq");
export const EVENTS = path.join(HQ, "events");

// Adds a line that's on the disk when this returns. It starts one of its own, even after one that a full disk cut off.
function add(line) {
  fs.mkdirSync(EVENTS, { recursive: true });
  fs.appendFileSync(path.join(EVENTS, `${line.at.slice(0, 7)}.jsonl`), `\n${JSON.stringify(line)}\n`, { flush: true });
}

// The events of the last two months, the oldest first, each with what its steps have `said` and whether it `isDone`.
const MONTHS = 2;
export function eventsNow() {
  const files = fs.existsSync(EVENTS) ? fs.readdirSync(EVENTS).filter((name) => /^\d{4}-\d\d\.jsonl$/.test(name)) : [],
    events = new Map();
  for (const name of files.sort().slice(-MONTHS))
    for (const words of fs.readFileSync(path.join(EVENTS, name), "utf8").split("\n")) {
      let line;
      try {
        line = JSON.parse(words);
      } catch {
        continue; // Blank, or cut off, and then nothing else had changed yet.
      }
      const its = events.get(line.done);
      if (line.of && events.has(line.of))
        Object.assign(events.get(line.of), { ...line, of: undefined, at: events.get(line.of).at });
      if (line.event) events.set(line.id, { ...line, said: {}, isDone: false });
      else if (its) Object.assign(its, { said: { ...its.said, ...line.said }, isDone: its.isDone || line.whole });
    }
  return [...events.values()];
}

// Writes an event down, for its steps to follow.
export function writeDown(event, now = Date.now()) {
  const line = {
    id: `${now.toString(36)}-${randomBytes(3).toString("hex")}`,
    at: new Date(now).toISOString(),
    ...event,
  };
  add(line);
  return { ...line, said: {}, isDone: false };
}

// Adds to what's written down of an event, as for words that are about to go.
export function alsoWrite(event, more) {
  add({ of: event.id, at: new Date().toISOString(), ...more });
  Object.assign(event, more);
}

// Runs the steps of `event`, `steps` by the event's name, each with every event there is, and gives what each said by the step's name. A step that
// throws, as on a file another program holds, is `{ later: <why> }`: the others still run, and the next run does only what's left, since what's
// done may have been changed on purpose since. One that's all done runs from the start, for when it's given again.
export function follow(event, all, steps) {
  const its = steps[event.event] ?? [],
    said = { ...event.said };
  for (const step of its) {
    if (!event.isDone && event.said[step.name]) continue;
    try {
      said[step.name] = step(event, all) ?? {};
    } catch (err) {
      said[step.name] = { later: err.message };
      continue;
    }
    const whole = its.every(({ name }) => said[name] && !said[name].later);
    if (!event.isDone)
      add({ done: event.id, at: new Date().toISOString(), said: { [step.name]: said[step.name] }, whole });
  }
  return said;
}

// One program at a time does any of this. The next goes on at once where the one before was killed.
export const inTurn = (work) =>
  alone(path.join(HQ, "events.lock"), work, { waits: 10_000, stale: 60_000, what: "HQ's board and lists" });

const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const TRIES = 40;
// The file `file` becomes what `change` makes of its text, in one step: whoever reads it has the old one or the new one, never half of it. One that
// somebody saved in the meantime is read again. `change` gives null for nothing to do, and a file that isn't there is null to it.
// A save in the instant between the last look and the rename would still be lost, since no system can compare and replace in one step.
export function swap(file, change) {
  const real = fs.existsSync(file) ? fs.realpathSync(file) : file,
    aside = `${real}.recording`,
    read = () => (fs.existsSync(real) ? fs.readFileSync(real) : null);
  for (let tries = 1; ; tries++) {
    const was = read(),
      now = change(was && textOf(was, file));
    if (now === null) return fs.rmSync(aside, { force: true });
    fs.mkdirSync(path.dirname(real), { recursive: true });
    fs.writeFileSync(aside, now, { flush: true, ...(was && { mode: fs.statSync(real).mode }) });
    const is = read();
    if (was ? is?.equals(was) : !is)
      try {
        return fs.renameSync(aside, real);
      } catch (err) {
        // Windows says these of a file another program has open.
        if (!["EPERM", "EACCES", "EBUSY"].includes(err.code) || tries >= TRIES) throw err;
      }
    else if (tries >= TRIES) throw new Error(`${file} changes too often to write to`);
    nap(5 + Math.random() * 20);
  }
}
// Text whose bytes would come back the same, or it throws: writing back what couldn't be read would lose it.
function textOf(bytes, file) {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw Object.assign(new Error(`${file} isn't written in UTF-8`), { unreadable: true });
  }
}
