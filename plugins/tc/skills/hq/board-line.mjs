#!/usr/bin/env node
// For hq: one line of the board, by its name. HQ wrote a small Python script or a sed for each about 2,300 times in the week to 2027-01-01.
//
//   board-line.sh <name>                        prints it
//   board-line.sh <name> "<the line>"           writes it whole, where it stands, or as a new one at the end of Workers, and prints what it was
//   board-line.sh <name> "<the line>" --in "Needs you"      a new one at the end of that section
//   board-line.sh <name> --swap "<old>" "<new>"   changes these words in it, which have to be there once. More pairs can follow, each with its --swap
//   board-line.sh <name> --gone                 takes it off, and prints what it said
//
// {now} in what's written becomes the time it is, like 4:12am 1/1. HQ typed the time by hand, and 26 lines of 2026-12-31 were 2 to 7 minutes
// ahead, so a typed time that hasn't come yet is refused, apart from one to wait for, like "at 4:30am". A line of - is read from stdin, for
// one with quotes in it.
//
// Run it through board-line.sh, since Git Bash hands Node "/review" as a path in its own folder.
//
// The name is what the line starts with: nav-flicker for "- nav-flicker: …" or "- nav-flicker (t7g): …", and 7 for the question "- **7.** …". A line
// with no such name goes by how it starts, as "- Main is red". Nothing changes unless exactly one line fits. The line may come with its
// "- nav-flicker: " in front or without. A new question goes above "Last question this session: 6", which then says 7.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hold, plainWhy, replaceFile } from "../../../../bin/replace-file.mjs";
import { clock } from "../../../../herdr-app/shared/format.js";

export class Refused extends Error {}
const isNumber = (name) => /^\d+$/.test(name),
  isStart = (name) => name.startsWith("- "),
  startOf = (name) => (isNumber(name) ? `- **${name}.**` : isStart(name) ? name : `- ${name}:`),
  LAST = /^(Last question this session: )(\d+)/;

// How far ahead a guess of the time it is has been, and more.
const AHEAD_MS = 15 * 60_000,
  TIME =
    /(?:\b(at|by|until|till|before|after|from|around|about|to|for|the|next|resets|due)\s+)?\b(1[0-2]|[1-9]):([0-5]\d)\s?([ap]m)\b(?: (\d{1,2}\/\d{1,2})\b)?/gi;
const dayOf = (at) => `${at.getMonth() + 1}/${at.getDate()}`;
// `was` is the line as it stands, whose times were written before.
export function timed(text, was = "", now = Date.now()) {
  const today = new Date(now);
  for (const [said, toCome, hour, minute, half, day] of text.matchAll(TIME)) {
    const at = new Date(now).setHours((hour % 12) + (half.toLowerCase() === "pm" ? 12 : 0), Number(minute), 0, 0);
    if (toCome || (day && day !== dayOf(today)) || was.includes(said) || at <= now || at - now > AHEAD_MS) continue;
    throw new Refused(
      `${said} hasn't come yet, since it's ${clock(now)}. Write {now} for the time it is, or "at ${said}" for one to wait for`,
    );
  }
  return text.replaceAll("{now}", () => `${clock(now)} ${dayOf(today)}`);
}

// How `one` starts when it's the line of this name, with what stands in brackets after it, else null.
function headOf(one, name) {
  const start = startOf(name);
  if (one.startsWith(start)) return start;
  const plain = `- ${name}`,
    brackets = one.startsWith(`${plain} (`) && /^ \((?:[^()]|\([^()]*\))*\):/.exec(one.slice(plain.length));
  return brackets ? plain + brackets[0] : null;
}

// `swaps` are [old, new] pairs, made in turn.
export function changed(board, name, { line, into, swaps, gone } = {}, now = Date.now()) {
  const lines = board.split("\n"),
    start = startOf(name),
    its = (one) => headOf(one, name),
    found = lines.flatMap((one, i) => (its(one) ? [i] : []));
  if (found.length > 1) throw new Refused(`${found.length} lines start with "${start}"`);
  const [at] = found,
    was = lines[at]?.replace(/\r$/, ""),
    // A line keeps the ending it had.
    end = (i) => (lines[i]?.endsWith("\r") ? "\r" : "");
  const done = (now) => ({ board: lines.join("\n"), was, now });
  if (line !== undefined) {
    if (/[\r\n]/.test(line)) throw new Refused("a board line is one line");
    if (!line.trim()) throw new Refused("the line is empty. Use --gone to take it off");
    const text = timed(line, was, now);
    // One known only by how it starts can change that too.
    if (isStart(name) && !text.startsWith("- ")) throw new Refused('give the line whole, with its "- " in front');
    const next =
      isStart(name) || its(text)
        ? text
        : its(`- ${text}`)
          ? `- ${text}`
          : `${(was && its(was)) || start} ${text.replace(/^- /, "")}`;
    if (was !== undefined) {
      if (into !== undefined) throw new Refused(`it's on the board already: ${was}`);
      lines[at] = next + end(at);
      return done(next);
    }
    if (isStart(name)) throw new Refused(`no line starts with "${start}"`);
    const close = lines.find((one) => one.startsWith(`- ${name} `));
    if (close) throw new Refused(`a line of that name is written another way, so fix its start first: ${close}`);
    const section = into ?? "Workers",
      head = lines.findIndex((one) => one.trimEnd() === `## ${section}`);
    if (head < 0) throw new Refused(`the board has no section "${section}"`);
    let last = lines.findIndex((one, i) => i > head && one.startsWith("## "));
    if (last < 0) last = lines.length;
    while (!lines[last - 1].trim()) last--;
    if (isNumber(name)) {
      const count = lines.findIndex((one, i) => i > head && i < last && LAST.test(one));
      if (count >= 0) {
        lines[count] = lines[count].replace(LAST, (_, words, n) => words + Math.max(Number(n), Number(name)));
        last = count;
      }
    }
    lines.splice(last, 0, next + end(last - 1));
    return done(next);
  }
  if (was === undefined) {
    const near = lines.filter((one) => one.startsWith("- ") && one.toLowerCase().includes(name.toLowerCase()));
    throw new Refused(
      `no line starts with "${start}"${near.length ? `. Near it:\n${near.map((one) => one.slice(0, 120)).join("\n")}` : ""}`,
    );
  }
  if (gone) {
    // A question's line can have more under it, set in.
    let more = 1;
    while (/^\s+\S/.test(lines[at + more] ?? "")) more++;
    const took = lines.splice(at, more).join("\n").replaceAll("\r", "");
    return { ...done(undefined), was: took };
  }
  if (swaps) {
    let next = was;
    for (const [old, words] of swaps) {
      const times = old ? next.split(old).length - 1 : 0;
      if (times !== 1) throw new Refused(`"${old}" is in that line ${times} times: ${next}`);
      if (/[\r\n]/.test(words)) throw new Refused("a board line is one line");
      next = next.replace(old, () => words);
    }
    next = timed(next, was, now);
    if (!next.startsWith("- ") || (!isStart(name) && !its(next)))
      throw new Refused("that would change its name. Write the line whole instead");
    lines[at] = next + end(at);
    return done(next);
  }
  return { board, was, now: was };
}

// { name, change }, or null for what isn't one of the ways above.
export function wanted([name, ...rest]) {
  if (!name || /^-(?! )/.test(name)) return null;
  if (!rest.length) return { name };
  if (rest[0] === "--gone" && rest.length === 1) return { name, change: { gone: true } };
  if (rest[0] === "--swap") {
    const swaps = [];
    for (let i = 0; i < rest.length; i += 3) {
      if (rest[i] !== "--swap" || rest[i + 2] === undefined) return null;
      swaps.push([rest[i + 1], rest[i + 2]]);
    }
    return { name, change: { swaps } };
  }
  if (rest[0].startsWith("--")) return null; // Mistyped, and never what a line says.
  if (rest.length === 1) return { name, change: { line: rest[0] } };
  if (rest[1] === "--in" && rest.length === 3) return { name, change: { line: rest[0], into: rest[2] } };
  return null;
}

async function main(args) {
  const asked = wanted(args);
  if (!asked) {
    console.error(
      'usage: board-line.sh <name> ["<the line>" or - for stdin [--in "<section>"] | --swap "<old>" "<new>" ... | --gone]',
    );
    return 64;
  }
  if (asked.change?.line === "-") asked.change.line = fs.readFileSync(0, "utf8").trimEnd();
  const file = path.join(process.env.HOME || os.homedir(), ".local/state/hq/board.md");
  let letGo = null;
  try {
    // Two calls at once would each write the board as they read it. The second waits its turn.
    for (let tries = 0; asked.change && !(letGo = hold(`${file}.lock`)); tries++) {
      if (tries === 100) throw new Refused("another command has held the board for five seconds");
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const { board, was, now } = changed(fs.readFileSync(file, "utf8"), asked.name, asked.change);
    if (asked.change) {
      fs.writeFileSync(`${file}.new`, board);
      replaceFile(`${file}.new`, file);
    }
    console.log(now === undefined ? `Gone: ${was}` : now);
    if (asked.change?.line !== undefined && was !== undefined && was !== now) console.log(`It was: ${was}`);
    return 0;
  } catch (error) {
    console.error(`Nothing changed: ${error instanceof Refused ? error.message : plainWhy(error)}`);
    return 1;
  } finally {
    letGo?.();
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = await main(process.argv.slice(2));
