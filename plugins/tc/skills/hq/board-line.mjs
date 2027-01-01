#!/usr/bin/env node
// For hq: one line of the board, by its name. HQ wrote a small Python script or a sed for each about 2,300 times in the week to 2027-01-01.
//
//   board-line.sh <name>                        prints it
//   board-line.sh <name> "<the line>"           writes it whole, where it stands, or as a new one at the end of Workers, and prints what it was
//   board-line.sh <name> "<the line>" --in "Needs you"      a new one at the end of that section
//   board-line.sh <name> --swap "<old>" "<new>"   changes these words in it, which have to be there once
//   board-line.sh <name> --gone                 takes it off, and prints what it said
//
// Run it through board-line.sh, since Git Bash hands Node "/review" as a path in its own folder.
//
// The name is what the line starts with: nav-flicker for "- nav-flicker: …" or "- nav-flicker (t7g): …", and 7 for the question "- **7.** …". Nothing changes unless
// exactly one line fits. The line may come with its "- nav-flicker: " in front or without.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hold, plainWhy, replaceFile } from "../../../../bin/replace-file.mjs";

export class Refused extends Error {}
const startOf = (name) => (/^\d+$/.test(name) ? `- **${name}.**` : `- ${name}:`);

export function changed(board, name, { line, into, swap, gone } = {}) {
  const lines = board.split("\n"),
    start = startOf(name),
    // How a line of this name starts, with what stands in brackets after it.
    its = (one) =>
      one.startsWith(start)
        ? start
        : one.startsWith(`- ${name} (`)
          ? (/^- \S+ \((?:[^()]|\([^()]*\))*\):/.exec(one)?.[0] ?? null)
          : null,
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
    const now = its(line) ? line : `${(was && its(was)) || start} ${line.replace(/^- /, "")}`;
    if (was !== undefined) {
      if (into !== undefined) throw new Refused(`it's on the board already: ${was}`);
      lines[at] = now + end(at);
      return done(now);
    }
    const close = lines.find((one) => one.startsWith(`- ${name} `));
    if (close) throw new Refused(`a line of that name is written another way, so fix its start first: ${close}`);
    const section = into ?? "Workers",
      head = lines.findIndex((one) => one.trimEnd() === `## ${section}`);
    if (head < 0) throw new Refused(`the board has no section "${section}"`);
    let last = lines.findIndex((one, i) => i > head && one.startsWith("## "));
    if (last < 0) last = lines.length;
    while (!lines[last - 1].trim()) last--;
    lines.splice(last, 0, now + end(last - 1));
    return done(now);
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
  if (swap) {
    const [old, now] = swap,
      times = old ? was.split(old).length - 1 : 0;
    if (times !== 1) throw new Refused(`"${old}" is in that line ${times} times: ${was}`);
    if (/[\r\n]/.test(now)) throw new Refused("a board line is one line");
    const next = was.replace(old, () => now);
    if (!its(next)) throw new Refused("that would change its name. Write the line whole instead");
    lines[at] = next + end(at);
    return done(next);
  }
  return { board, was, now: was };
}

function wanted([name, ...rest]) {
  if (!name || name.startsWith("-")) return null;
  if (!rest.length) return { name };
  if (rest[0] === "--gone" && rest.length === 1) return { name, change: { gone: true } };
  if (rest[0] === "--swap" && rest.length === 3) return { name, change: { swap: [rest[1], rest[2]] } };
  if (rest[0].startsWith("--")) return null; // Mistyped, and never what a line says.
  if (rest.length === 1) return { name, change: { line: rest[0] } };
  if (rest[1] === "--in" && rest.length === 3) return { name, change: { line: rest[0], into: rest[2] } };
  return null;
}

async function main(args) {
  const asked = wanted(args);
  if (!asked) {
    console.error('usage: board-line.sh <name> ["<the line>" [--in "<section>"] | --swap "<old>" "<new>" | --gone]');
    return 64;
  }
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
