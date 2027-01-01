// Takes a still of the window for shared/stills.js, and puts it on top of the doc they're all in.
//
//   node still.mjs '{"app", "home", "folder", "view": {"width", "height"}, "parts", "title", "facts", "said", "failure"}'
//
// `said` is what saidOnStills() gives. It prints {"src", "free", "gone", "copy", "size"}: the new one's file name, those that could go, the names
// of those that have gone already, and the copy Herdr draws, which is the one the page would make itself (doc-pictures.mjs) and goes as those
// do. It deletes nothing, since you can write on an old one while this one is taken. That's a step of its own, with what's said by then:
//
//   node still.mjs '{"folder", "free", "said"}'
//
// It prints {"gone"}, the names of those it let go of. Exit 1 says why there's none, and then nothing changed.
// `herdr-app shot` is Herdr's own picture of its window, so it needs no screen capture, and nothing here leaves this computer.

import { execFile } from "node:child_process";
import { copyFile, link, mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import { crc32 } from "node:zlib";
import { noteIn } from "../tc-docs/close-up.mjs";
import { idOf } from "../tc-docs/picture-id.mjs";

const DAY_MS = 86_400_000;
// Past MOST, at about 3 MB each, the oldest go of those no comment needs. One nobody said anything about was a slip, or only a look, so it's
// gone after an hour. How long the others stay is KEPT_MS in shared/stills.js.
export const MOST = 40,
  UNSAID_MS = 3_600_000;
const NAME = /^still-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)(?:-\d+)?\.png$/;
const two = (n) => String(n).padStart(2, "0");
export const takenAt = (src) => {
  const [, y, m, d, h, min, s] = NAME.exec(src) ?? [];
  return y ? new Date(+y, m - 1, +d, +h, +min, +s).getTime() : 0;
};
export function nameAt(at, taken = []) {
  const d = new Date(at),
    name = `still-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
  for (let i = 1; ; i++) {
    const src = `${name}${i > 1 ? `-${i}` : ""}.png`;
    if (!taken.includes(src)) return src;
  }
}

// A doc's or a session's name can have anything in it, and here it's in a heading or a picture's caption.
const flat = (words) =>
  String(words)
    .replace(/[\\[\](){}<>`*_~|#!]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const short = (words, most) =>
  words.length > most
    ? `${words
        .slice(0, most - 1)
        .toWellFormed()
        .trimEnd()}…`
    : words;
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const said = (at, whole = false) => {
  const d = new Date(at);
  return `${MONTHS[d.getMonth()]} ${d.getDate()} at ${d.getHours() % 12 || 12}:${two(d.getMinutes())}${whole ? `:${two(d.getSeconds())}` : ""}${d.getHours() < 12 ? "am" : "pm"}`;
};
// A comment keeps the first 400 letters of the part it's on, and the file's name has to be among them. The caption goes along with each comment,
// so it has the first of the facts, as many as fit whole, and the rest stand under the picture. With its second in it, no two are the same.
const CAPTION = 320;
export function sectionOf({ src, at, title, facts }) {
  const caption = [`Taken ${said(at, true)}`],
    rest = facts.map((fact) => flat(fact).replace(/^./, (first) => first.toUpperCase()));
  while (rest.length && [...caption, rest[0]].join(". ").length <= CAPTION) caption.push(rest.shift());
  return `## ${said(at)}, ${short(flat(title), 90)}\n\n![${caption.join(". ")}](${src})\n${rest.length ? `\n${rest.join(". ")}\n` : ""}`;
}
const HEAD = `# Comments on Herdr

Verdict: good, nothing for you: pictures of this window that you commented on, kept on this PC only
`;
// Each still in the doc, newest first, with its heading and the words it's in, so a doc that was edited by hand keeps what it says of each.
export function stillsIn(text) {
  return text
    .split(/^(?=## )/m)
    .filter((part) => part.startsWith("## "))
    .flatMap((part) => {
      const src = /\]\((still-[\w-]+\.png)\)/.exec(part)?.[1];
      return src ? [{ src, title: /^## (.*)/.exec(part)[1].trim(), part: `${part.trimEnd()}\n` }] : [];
    });
}
// A comment on the picture names it by its file, and one on the words around it only by the heading, which two of the same minute can share and
// a session can reword.
const isIn = ({ src, title }, name) => name !== null && (name === src || name === title);
// Which could go, by what's said of them. `stills` are newest first. A comment that needs its still and doesn't name its file holds them all,
// since a heading can't tell which it is.
export function freeOf(stills, said, now) {
  if (said.some(([name, isNeeded]) => isNeeded && !NAME.test(name ?? ""))) return [];
  let count = 0;
  return stills.filter((still) => {
    if (!NAME.test(still.src)) return false; // A hand-edited section can link another file.
    const its = said.filter(([name]) => isIn(still, name));
    if (its.some(([, isNeeded]) => isNeeded)) return false;
    const stays = its.length ? its.some(([, , isRecent]) => isRecent) : now - takenAt(still.src) < UNSAID_MS;
    return !(stays && count++ < MOST);
  });
}

// What close-up.mjs reads from a picture: which part of the window is where, in the picture's own pixels.
export function withNote(png, note) {
  const data = Buffer.concat([Buffer.from("iTXtherdr\0\0\0\0\0", "latin1"), Buffer.from(JSON.stringify(note))]),
    length = Buffer.alloc(4),
    sum = Buffer.alloc(4);
  length.writeUInt32BE(data.length - 4);
  sum.writeUInt32BE(crc32(data));
  const first = 8 + 12 + png.readUInt32BE(8); // After the header, which has to lead.
  return Buffer.concat([png.subarray(0, first), length, data, sum, png.subarray(first)]);
}

const LATELY_MS = 60_000;
// What went wrong in a panel in the last minute, newest first, as "tc-docs: stopped at …".
export function errorsIn(text, now) {
  return text
    .split("\n")
    .flatMap((line) => {
      try {
        const one = JSON.parse(line),
          at = Date.parse(one.last ?? one.at),
          where = /\.js:\d+/.test(one.trace?.[0]) ? ` in ${one.trace[0]}` : ""; // A draw that was cut off has only counts there.
        return now - at < LATELY_MS ? [{ at, says: `${one.panel}: ${one.says}${where}` }] : [];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.at - a.at)
    .slice(0, 3)
    .map(({ says }) => says);
}
const FRESH_MS = 60_000;
export function busyIn(text, now) {
  try {
    const { at, busy, memory } = JSON.parse(text);
    return now - at < FRESH_MS ? `PC ${busy}% busy, memory ${memory}% full` : null;
  } catch {
    return null;
  }
}

const run = promisify(execFile);
const readOr = (file) => readFile(file, "utf8").catch(() => "");
const readDoc = (folder) =>
  readFile(join(folder, "stills.md"), "utf8").catch((e) => {
    if (e.code === "ENOENT") return "";
    throw e; // One that's there and can't be read isn't an empty one, or this would write over it.
  });
// Written beside it and put in its place whole, since Docs can read it at any moment.
async function putDoc(folder, parts) {
  const doc = join(folder, "stills.md");
  await writeFile(`${doc}.new`, [HEAD, ...parts].join("\n"));
  await rename(`${doc}.new`, doc);
}
// All there are, newest first: those in the doc, and files it doesn't have, as where another program held one that went.
const allOf = (old, files) => [
  ...old,
  ...files
    .filter((file) => NAME.test(file) && !old.some(({ src }) => src === file))
    .sort()
    .reverse()
    .map((src) => ({ src, title: null })),
];
// The note right after the PNG header remembers the generated body, including
// any facts below the caption. Older captures can only tell us the shape.
const bodyOf = (part) => part.slice(part.indexOf("\n") + 1).trim();
async function hasNotes(folder, { src, part }) {
  if (!part) return false;
  const body = bodyOf(part);
  let file;
  try {
    file = await open(join(folder, src), "r");
    const { buffer, bytesRead } = await file.read(Buffer.alloc(64 << 10)),
      note = noteIn(buffer.subarray(0, bytesRead));
    if (note?.bodyCrc != null) return note.bodyCrc !== crc32(body);
    if (!note && bytesRead === buffer.length) return true;
    return !/^!\[Taken [^\n\]]+\]\(still-[\w-]+\.png\)$/.test(body);
  } catch {
    return true;
  } finally {
    await file?.close();
  }
}
// Lets go of those that were free as the new one was taken and still are.
export async function drop({ folder, free, said }, { now = Date.now() } = {}) {
  const text = await readDoc(folder),
    old = stillsIn(text),
    goes = [];
  for (const one of freeOf(allOf(old, await readdir(folder)), said, now))
    if (free.includes(one.src) && !(await hasNotes(folder, one))) goes.push(one);
  const there = old.filter((one) => !goes.includes(one));
  if (there.length < old.length) {
    // A hand edit while the PNG headers were read wins. Try again next press.
    if (text !== (await readDoc(folder))) return { gone: [] };
    await putDoc(
      folder,
      there.map(({ part }) => part),
    );
  }
  // Only once the doc no longer shows them.
  for (const { src } of goes) await rm(join(folder, src), { force: true }).catch(() => {});
  return { gone: goes.map(({ src }) => src) };
}
export async function take(
  { app, home, folder, view, parts, title, facts, said, failure = null },
  {
    now = Date.now(),
    shoot = (file) =>
      run("herdr-app", ["shot", file], {
        env: { ...process.env, HERDR_APP_HOME: app },
        timeout: 9000,
        windowsHide: true,
      }),
  } = {},
) {
  await mkdir(folder, { recursive: true });
  const state = `${home}/.local/state`,
    fresh = join(folder, `new-${process.pid}.png`);
  try {
    // The shot first, so it's the window as it was pressed, and the rest is read meanwhile.
    const [, files, machine, errors, commit] = await Promise.all([
      shoot(fresh),
      readdir(folder),
      readOr(`${state}/herdr-machine.json`),
      readOr(app === `${home}/.config/herdr-app` ? `${state}/herdr-errors.jsonl` : `${app}/herdr-errors.jsonl`),
      readOr(`${app}/commit.txt`),
    ]);
    const png = await readFile(fresh),
      by = png.readUInt32BE(16) / view.width,
      src = nameAt(now, files),
      wrong = errorsIn(errors, now);
    const all = [
      ...facts,
      commit.trim() && `commit ${commit.trim().slice(0, 9)}`,
      busyIn(machine, now),
      failure && `the notice said: ${failure}`,
      ...wrong.map((one, i) => (i ? `also ${one}` : `errors in the last minute: ${one}`)),
    ].filter(Boolean);
    const panels = parts.map(({ cap, box }) => ({ cap, box: box.map((px) => Math.round(px * by)) }));
    const mine = sectionOf({ src, at: now, title, facts: all });
    await writeFile(join(folder, src), withNote(png, { panels, marks: [], bodyCrc: crc32(bodyOf(mine)) }));
    const path = `${folder}/${src}`,
      copy = `docs-ready/${idOf(path, await stat(path))}.png`;
    await mkdir(`${app}/docs-ready`, { recursive: true });
    await link(path, `${app}/${copy}`).catch(() => copyFile(path, `${app}/${copy}`));
    const old = stillsIn(await readDoc(folder));
    await putDoc(folder, [mine, ...old.map(({ part }) => part)]);
    for (const file of files)
      if (/^new-\d+\.png$/.test(file)) await rm(join(folder, file), { force: true }).catch(() => {});
    return {
      src,
      free: freeOf(allOf(old, files), said, now).map((one) => one.src),
      gone: said
        .filter(([name, isNeeded]) => NAME.test(name ?? "") && !files.includes(name) && !isNeeded)
        .map(([name]) => name),
      copy,
      size: { width: png.readUInt32BE(16), height: png.readUInt32BE(20) },
    };
  } finally {
    await rm(fresh, { force: true }).catch(() => {});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const ask = JSON.parse(process.argv[2]);
    console.log(JSON.stringify(await (ask.free ? drop(ask) : take(ask))));
  } catch (e) {
    console.error(String(e.stderr || e.message).trim());
    process.exitCode = 1;
  }
}
