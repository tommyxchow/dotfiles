// What was read from each doc, saved between starts. Working out what 290 docs say takes about five seconds and reading their files a
// tenth of one, so a start takes what it worked out last time for every doc whose text is still the same to the letter. Nothing here is
// ever shown for a doc that says something else by now, so what's lost, broken or old only makes a start slower.

import { appHome, readTextFile } from "herdr";
import * as fs from "fs/promises";
import { aboutToSave, recallAbout } from "./about.js";
import { questionsToSave, recallQuestions } from "./questions.js";
import { recallWorth, worthToSave } from "./reads.js";
import { hash } from "./shared/markdown.js";
import { slash } from "./shared/docs-open.js";

// The code that says what's read from a doc, and how it's saved. What it worked out before one of these changed doesn't count.
// saved-docs.test.mjs fails when one is missing.
export const READERS = [
  "docs.js",
  "about.js",
  "tldr.js",
  "questions.js",
  "reads.js",
  "saved-docs.js",
  "shared/markdown.js",
  "shared/quotes.js",
  "shared/questions.js",
  "shared/answer-text.js",
  "shared/custom.js",
  "shared/decision.js",
  "shared/docs-page.js",
  "shared/format.js",
];
// Docs keep to the same one of these files by their path, so a doc that's saved again writes a small part of it all.
const PARTS = 32,
  FOLDER = "docs-saved",
  MADE_BY = "made-by.txt";
const partOf = (path) => parseInt(hash(path), 36) % PARTS || 0;
const fileOf = (name) => `${slash(appHome())}/${FOLDER}/${name}`;
// "" when there's none yet, or none it may read, which Herdr throws at once and not as a promise.
const read = async (name) => {
  try {
    return await fs.readFile(fileOf(name), "utf8");
  } catch {
    return "";
  }
};
// A file is pieces with a letter between them that no text has: its code's name, what it holds, and then for each doc the few things a
// list shows, its text, and the rest. Cutting it there takes no time, and the rest, which is most of it, is taken apart only for a doc
// that's opened or searched.
const CUT = "\0";

let id = null, // This code's short name, which each file has. Null until it's known, and nothing is saved before that.
  ours = null, // The name of the code this copy is, as it first found it.
  since = 0, // When it was read.
  code = null; // The code itself, until the folder has it under that name. It's long, so it isn't kept for longer.
const signs = Array(PARTS).fill(null), // What each file holds, as signOf has it.
  wrote = Array(PARTS).fill(-Infinity);

// Every doc as it was saved, by path: { stamp, text, docAt }, where `stamp` is its stampOf and `docAt` makes the doc,
// with what says where and when it is. `each` runs the reads, so many at a time (atMost).
export async function savedDocs(each = (ask) => ask()) {
  const [texts, made, ...parts] = await Promise.all([
    Promise.all(
      READERS.map((name) => each(() => readTextFile(`${slash(appHome())}/mods/tc-docs/${name}`)).catch(() => null)),
    ),
    each(() => read(MADE_BY)),
    ...signs.map((_, i) => each(() => read(`${i}.txt`))),
  ]);
  const all = new Map();
  signs.fill(null);
  wrote.fill(-Infinity);
  if (texts.some((text) => text == null)) return all;
  const own = [new Date().getFullYear(), ...texts].join("\n").replaceAll(CUT, ""); // A title leaves out this year.
  ours ??= hash(own);
  if (ours !== hash(own)) return all; // Newer code is there already, and what this copy works out isn't its.
  since = Date.now();
  const [name, by] = made.split(CUT);
  if (by !== own) {
    code = own;
    id = ours;
    return all;
  }
  id = copied(name);
  for (const [i, part] of parts.entries()) {
    const [name, sign, ...pieces] = part.split(CUT);
    if (name !== id || pieces.pop() !== END) continue; // Of other code, or cut short as it was written.
    try {
      const its = [];
      for (let n = 0; n < pieces.length; n += 3) {
        const [short, text, rest] = pieces.slice(n, n + 3),
          { path, stamp, long, doc, extra } = JSON.parse(short);
        if (rest.length !== long) throw new Error("some of it is lost");
        its.push([path, { stamp, text, docAt: (where) => recall(wholeOnceAsked({ ...doc, ...where }, rest), extra) }]);
      }
      for (const one of its) all.set(...one);
      signs[i] = copied(sign);
    } catch (e) {
      console.log(`tc-docs: can't use ${i}.txt of what it saved: ${e?.message ?? e}`); // It's written again.
    }
  }
  return all;
}
// The engine cuts a text without copying it, so a piece that's kept would keep the whole file it was cut from: 8 MB in all for 298 docs.
const copied = (piece) => piece.replace(/^./, (c) => c);
// The long parts are copied a few ms at a time once the list is up, since all of them at once would hold it back.
const uncopied = [];
export function copyLong(ms = 5) {
  for (const until = Date.now() + ms; uncopied.length && Date.now() < until;) uncopied.pop()();
}
// What a copy of the code that's out still holds.
export function forgetSaved() {
  id = code = null;
  uncopied.length = 0;
}
// The doc, with its long parts taken from `rest` the first time anything asks for one, and the same ones from then on.
function wholeOnceAsked(doc, rest) {
  let whole = null;
  uncopied.push(() => (rest &&= copied(rest)));
  const ask = (name) => () => {
    whole ??= JSON.parse(rest);
    rest = null;
    return whole[name];
  };
  for (const name of LONG) Object.defineProperty(doc, name, { enumerable: true, get: ask(name) });
  return doc;
}

const LONG = ["body", "blocks"],
  END = "end";
// What's worked out of a doc and kept for each version of it, which is saved with it.
const extraOf = (doc) => ({ about: aboutToSave(doc), questions: questionsToSave(doc), worth: worthToSave(doc) });
function recall(doc, { about, questions, worth }) {
  recallAbout(doc, about);
  recallQuestions(doc, questions);
  recallWorth(doc, worth);
  return doc;
}
// When a file was saved and how big it was then.
export const stampOf = ({ at, size }) => `${at} ${size}`;
const signOf = (docs) => hash(docs.map(({ doc }) => `${stampOf(doc)} ${doc.path}`).join("\n"));
// The rest stays in memory as text until it's asked for, and one letter past these makes the engine keep the whole of it at two bytes a
// letter: 8 MB more for 298 docs.
const WIDE = /[^\x00-\x7f]/g;
// The text a doc was read from and all that's in it, but for what says where and when it is.
function toSave({ doc, text }) {
  const { path, body, blocks, key: _key, task: _task, at, size, repeats: _repeats, ...short } = doc;
  const rest = JSON.stringify({ body, blocks }).replace(
    WIDE,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
  return [
    JSON.stringify({ path, stamp: stampOf({ at, size }), long: rest.length, doc: short, extra: extraOf(doc) }),
    text,
    rest,
  ];
}

// Writes one file that no longer has what `docs` say, of { doc, text }, and gives whether another is left to do. One at a time, each
// second, takes a few ms, and one that keeps changing is written twice a minute.
// New code is live before Herdr loads it, so the old code could save its own work under the new code's name in that moment: it's
// gone within a second, so nothing is saved until this one has run for longer.
const LATER = 30_000,
  SETTLED = 5000;
export function saveOne(docs, now = Date.now()) {
  if (id === null) return false;
  if (now - since < SETTLED) return true;
  const parts = signs.map(() => []);
  for (const one of docs) {
    one.part ??= one.text.includes(CUT) ? -1 : partOf(one.doc.path); // Kept, since that's most of the work.
    parts[one.part]?.push(one);
  }
  const due = parts.flatMap((part, i) => (signOf(part) === signs[i] || (!part.length && !signs[i]) ? [] : [i])),
    i = due.find((i) => now - wrote[i] >= LATER);
  if (i === undefined) return due.length > 0;
  const sign = signOf(parts[i]);
  signs[i] = sign;
  wrote[i] = now;
  const files = [[`${i}.txt`, [id, sign, ...parts[i].flatMap((one) => toSave(one)), END]]];
  if (code) files.unshift([MADE_BY, [id, code]]);
  write(files).then(
    () => (code = null),
    (e) => {
      signs[i] = null;
      console.log(`tc-docs: can't save what it read: ${e?.message ?? e}`);
    },
  );
  return true;
}
async function write(files) {
  const texts = files.map(([name, pieces]) => [fileOf(name), pieces.join(CUT)]);
  await fs.mkdir(fileOf("").slice(0, -1), { recursive: true });
  for (const [file, text] of texts) await fs.writeFile(file, text);
}
