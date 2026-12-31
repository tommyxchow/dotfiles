// Who wrote a line and a file's history, as Git tells them, and the words for it. Nothing here is of Herdr's, so Node tests it directly.

import { subject } from "./gist.js";
import { day } from "./format.js";
import { called } from "./session-name.js";

// Reads write nothing under .git, which the folder's watch would see.
export const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false"];

// A line that was only set in further is still whose it was. The file is as it is on disk, so what isn't committed says so, or as it was in
// the commit `at`.
export const blameArgs = (path, line, at = null) => [
  ...READ,
  "--literal-pathspecs",
  "blame",
  "-w",
  "--porcelain",
  "-L",
  `${line},${line}`,
  ...(at ? [at] : []),
  "--",
  path,
];
// { sha, line, author, at, subject, path }, or { loose } for a line no commit has. `line` and `path` are where it was in that commit.
export function parseBlame(out) {
  const [first = "", ...rest] = out.split(/\r?\n/),
    [, sha, line] = /^\^?([0-9a-f]{40,64}) (\d+) \d+/.exec(first) ?? [];
  if (!sha) return null;
  if (/^0+$/.test(sha)) return { loose: true };
  const said = (name) => rest.find((one) => one.startsWith(`${name} `))?.slice(name.length + 1) ?? "";
  return {
    sha,
    line: Number(line),
    author: said("author"),
    at: Number(said("author-time")) * 1000,
    subject: said("summary"),
    path: said("filename"),
  };
}
// What Git says of a file it doesn't have yet.
export const isNew = (stderr) => /no such path|no such ref|fatal: no such/i.test(stderr);

// A commit's title without its kind and without the number GitHub puts at its end, which is said on its own.
const NUMBER = / \(#(\d+)\)$/;
export const titleOf = (words) => subject(words.replace(NUMBER, ""));
export const numberOf = (words) => NUMBER.exec(words)?.[1] ?? null;

// "own-ide, yesterday 11:52pm": the session that made it, where Herdr knows that, or else its author.
export const byLine = ({ author, at, subject }, by = null, now = Date.now()) =>
  [
    `${by ? called(by) : author || "Nobody by name"}, ${day(at, { now, time: true, within: true })}`,
    numberOf(subject) && `in #${numberOf(subject)}`,
  ]
    .filter(Boolean)
    .join(", ");

// What a commit says after its title, without the lines about who it was written with. The first paragraph, and only its start where that's long.
const TRAILER = /^[A-Z][\w-]*(?:-[\w]+)*: \S/,
  SAYS_MOST = 220;
export function whyOf(message) {
  const [, ...parts] = message
      .replace(/\r/g, "")
      .trim()
      .split(/\n\s*\n/),
    first = parts.find((part) => !TRAILER.test(part.trim())) ?? "";
  // Its list, if it has one, is for whoever opens it.
  return shortened(
    first
      .split(/\n\s*[-*] /)[0]
      .replace(/\s+/g, " ")
      .trim(),
  );
}
export function shortened(words, most = SAYS_MOST) {
  if (words.length <= most) return words;
  const ends = [...words.slice(0, most).matchAll(/[.!?]["”')]?(?= )/g)].at(-1);
  if (ends && ends.index > most / 3) return words.slice(0, ends.index + ends[0].length);
  // Else at the end of a thought, where one is near.
  const cut = words.slice(0, words.lastIndexOf(" ", most - 1)),
    thought = cut.search(/[,;:] [^,;:]*$/);
  return `${thought > most / 2 ? cut.slice(0, thought) : cut}…`;
}

// A file's commits, the newest first, each with the name the file had in it.
export const HISTORY_MOST = 200;
export const historyArgs = (path) => [
  ...READ,
  "-c",
  "core.quotePath=false",
  "--literal-pathspecs",
  "log",
  "--follow",
  `-n${HISTORY_MOST}`,
  "--format=%x00%H%x1f%an%x1f%at%x1f%s",
  "--name-only",
  "--",
  path,
];
export const parseHistory = (out) =>
  out
    .split("\0")
    .slice(1)
    .map((entry) => {
      const [head, ...names] = entry.split(/\r?\n/),
        [sha, author, at, subject] = head.split("\x1f");
      return { sha, author, at: Number(at) * 1000, subject, path: names.find(Boolean) ?? "" };
    });
