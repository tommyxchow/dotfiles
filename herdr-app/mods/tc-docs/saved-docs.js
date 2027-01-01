// What was read from each doc, saved between starts. Working out what 290 docs say takes about five seconds and reading their files a
// tenth of one, so a start takes what it worked out last time for every doc whose text is still the same to the letter. Nothing here is
// ever shown for a doc that says something else by now, so what's lost, broken or old only makes a start slower.

import { appHome, readTextFile } from "herdr";
import * as fs from "fs/promises";
import { aboutToSave, recallAbout } from "./about.js";
import { headsOf, pictureSourcesOf } from "./docs.js";
import { questionsToSave, recallQuestions } from "./questions.js";
import { READERS } from "./own-code.js";
import { together } from "./shared/carry-on.js";
import { recallWorth, worthToSave } from "./reads.js";
import { hash } from "./shared/markdown.js";
import { slash } from "./shared/doc-paths.js";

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

const nothing = () => ({
  id: null, // This code's short name, which each file has. Null until it's known, and nothing is saved before that.
  since: 0, // When it was read.
  code: null, // The code itself, until the folder has it under that name. It's long, so it isn't kept for longer.
  signs: Array(PARTS).fill(null), // What each file holds, as signOf has it.
  wrote: Array(PARTS).fill(-Infinity),
  uncopied: [], // The long parts still to copy (copyLong).
  asText: new WeakMap(), // By a doc: what gives its long parts as they were saved, or null once they were asked for.
});
let folder = together("docs.saved", globalThis.TC_DOCS_CODE, nothing), // With the docs themselves (store.js), or a next copy would never save.
  ours = null; // The name of the code this copy is, as it first found it.

// Every doc as it was saved, by path: { stamp, text, docAt }, where `stamp` is its stampOf and `docAt` makes the doc
// with its place and the matching source file (the saved text can hold a whole part). `each` runs the reads, so many at a time.
export async function savedDocs(each = (ask) => ask()) {
  const code = globalThis.TC_DOCS_CODE; // In a panel that's one file it's known, and nothing has to be read for it.
  const [texts, made, ...parts] = await Promise.all([
    code
      ? [code]
      : Promise.all(
          READERS.map((name) => each(() => readTextFile(`${slash(appHome())}/mods/tc-docs/${name}`)).catch(() => null)),
        ),
    each(() => read(MADE_BY)),
    ...folder.signs.map((_, i) => each(() => read(`${i}.txt`))),
  ]);
  const all = new Map();
  folder.signs.fill(null);
  folder.wrote.fill(-Infinity);
  if (texts.some((text) => text == null)) return all;
  const own = [new Date().getFullYear(), ...texts].join("\n").replaceAll(CUT, ""); // A title leaves out this year.
  ours ??= hash(own);
  if (ours !== hash(own)) return all; // Newer code is there already, and what this copy works out isn't its.
  folder.since = Date.now();
  const [name, by] = made.split(CUT);
  if (by !== own) {
    Object.assign(folder, { code: own, id: ours });
    return all;
  }
  folder.id = copied(name);
  for (const [i, part] of parts.entries()) {
    const [name, sign, ...pieces] = part.split(CUT);
    if (name !== folder.id || pieces.pop() !== END) continue; // Of other code, or cut short as it was written.
    try {
      const its = [];
      for (let n = 0; n < pieces.length; n += 3) {
        const [short, text, rest] = pieces.slice(n, n + 3),
          { path, stamp, long, doc, extra } = JSON.parse(short);
        if (rest.length !== long) throw new Error("some of it is lost");
        its.push([
          path,
          { stamp, text, docAt: (where, source) => recall(wholeOnceAsked({ ...doc, ...where }, rest, source), extra) },
        ]);
      }
      for (const [path, one] of its) all.set(path, one);
      folder.signs[i] = copied(sign);
    } catch (e) {
      console.log(`tc-docs: can't use ${i}.txt of what it saved: ${e?.message ?? e}`); // It's written again.
    }
  }
  return all;
}
// The engine cuts a text without copying it, so a piece that's kept would keep the whole file it was cut from: 8 MB in all for 298 docs.
const copied = (piece) => piece.replace(/^./, (c) => c);
// The long parts are copied a few ms at a time once the list is up, since all of them at once would hold it back.
export function copyLong(ms = 5) {
  const { uncopied } = folder;
  for (const until = Date.now() + ms; uncopied.length && Date.now() < until;) uncopied.pop()();
}
// What a copy of the code that's out still holds.
export function forgetSaved() {
  folder = nothing();
}
// Most bodies are just the file with the title and verdict blanked. For the others
// keep only changed lines. The sidebar compares bodies without asking for blocks.
function bodyOf(body, text) {
  const blank = /^\n*/.exec(body)[0].length,
    from = text.length - (body.length - blank);
  if (text.endsWith(body.slice(blank))) return { blank, from };
  const source = text.split("\n"),
    lines = body.split("\n");
  return { count: lines.length, edits: lines.flatMap((line, i) => (line === source[i] ? [] : [[i, line]])) };
}
// The doc, with its long parts taken from `rest` the first time anything asks for one, and the same ones from then on.
function wholeOnceAsked(doc, rest, source, fromFile = true) {
  let blocks = null;
  if (fromFile) folder.uncopied.push(() => (rest &&= copied(rest)));
  const ask = () => {
    if (!blocks) {
      blocks = JSON.parse(rest).blocks;
      for (const block of blocks) if (Array.isArray(block.text)) block.text = source.slice(...block.text);
      rest = null;
    }
    return blocks;
  };
  Object.defineProperty(doc, "blocks", { enumerable: true, get: ask });
  Object.defineProperty(doc, "body", {
    enumerable: true,
    get() {
      const { blank, from, count, edits } = this.bodySource;
      if (!edits) return "\n".repeat(blank) + source.slice(from);
      const lines = source.split("\n");
      lines.length = count;
      for (const [i, line] of edits) lines[i] = line;
      return lines.join("\n");
    },
  });
  folder.asText.set(doc, () => rest);
  return doc;
}

// A first read has no saved copy. Keep the list's answers now so the index and the sidebar
// don't have to open the page again. Do this only before anyone has seen its blocks.
export function closedDoc(doc, text) {
  const extra = extraOf(doc, text);
  return recall(wholeOnceAsked(doc, longOf(doc, text), text, false), extra);
}

// A listing, a new date or a failed read changes only what the list says.
// A spread would open every page read ahead. Share even the first request for its blocks.
export function docWith(previous, fields) {
  const doc = Object.assign(Object.defineProperties({}, Object.getOwnPropertyDescriptors(previous)), fields);
  const kept = folder.asText.get(previous);
  if (kept) folder.asText.set(doc, kept);
  recallAbout(doc, aboutToSave(previous));
  recallQuestions(doc, questionsToSave(previous));
  recallWorth(doc, worthToSave(previous));
  return doc;
}

const LONG = ["body", "blocks"],
  END = "end";
// What's worked out of a doc and kept for each version of it, which is saved with it.
const extraOf = (doc, text) => ({
  body: doc.bodySource ?? bodyOf(doc.body, text),
  heads: headsOf(doc),
  pictures: pictureSourcesOf(doc),
  about: aboutToSave(doc),
  questions: questionsToSave(doc),
  worth: worthToSave(doc),
});
function recall(doc, { body, heads, pictures, about, questions, worth }) {
  Object.defineProperty(doc, "bodySource", { value: body });
  Object.defineProperty(doc, "searchHeads", { value: heads });
  Object.defineProperty(doc, "pictureSources", { value: pictures });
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
// Its long parts as text, which takes 3 to 14 ms for a long doc. The nine or so docs in a file are written together, and one nobody has asked
// for the long parts of still has them as they were saved.
const longOf = (doc, text) => {
  const kept = folder.asText.get(doc)?.();
  if (kept) return kept;
  // Most paragraphs are already in the source. Only borrow an exact match, going forward
  // so that a long doc with many paragraphs doesn't scan from the top each time.
  // A wrapped paragraph has normalized line endings, so it can't match CRLF.
  // Other edits (like hidden comments) can miss too. Each miss scans the whole
  // remaining file, so allow two before keeping the rest as written.
  const crlf = text.includes("\r\n");
  let from = 0,
    misses = 0;
  const blocks = doc.blocks.map((block) => {
    if (block.text.length < 24 || misses >= 2 || (crlf && block.text.includes("\n"))) return block;
    const at = text.indexOf(block.text, from);
    if (at < 0) {
      misses++;
      return block;
    }
    from = at + block.text.length;
    return { ...block, text: [at, from] };
  });
  return JSON.stringify({ blocks }).replace(WIDE, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
};
// What's left out of the short part: the long ones, and what says where and when it is.
const APART = new Set([...LONG, "path", "key", "task", "at", "size", "repeats"]);
// The text a doc was read from and all that's in it, but for what says where and when it is.
function toSave({ doc, text }) {
  const { path, at, size } = doc,
    short = Object.fromEntries(
      Object.keys(doc)
        .filter((name) => !APART.has(name))
        .map((name) => [name, doc[name]]),
    ),
    extra = extraOf(doc, text),
    rest = longOf(doc, text);
  return [JSON.stringify({ path, stamp: stampOf({ at, size }), long: rest.length, doc: short, extra }), text, rest];
}

// Writes one file that no longer has what `docs` say, of { doc, text }, and gives whether another is left to do. One at a time, each
// second, takes a few ms, and one that keeps changing is written twice a minute.
// New code is live before Herdr loads it, so the old code could save its own work under the new code's name in that moment: it's
// gone within a second, so nothing is saved until this one has run for longer.
const LATER = 30_000,
  SETTLED = 5000;
export function saveOne(docs, now = Date.now()) {
  if (folder.id === null) return false;
  if (now - folder.since < SETTLED) return true;
  const parts = folder.signs.map(() => []);
  for (const one of docs) {
    one.part ??= one.text.includes(CUT) ? -1 : partOf(one.doc.path); // Kept, since that's most of the work.
    parts[one.part]?.push(one);
  }
  const due = parts.flatMap((part, i) =>
      signOf(part) === folder.signs[i] || (!part.length && !folder.signs[i]) ? [] : [i],
    ),
    i = due.find((i) => now - folder.wrote[i] >= LATER);
  if (i === undefined) return due.length > 0;
  const sign = signOf(parts[i]);
  folder.signs[i] = sign;
  folder.wrote[i] = now;
  const files = [[`${i}.txt`, [folder.id, sign, ...parts[i].flatMap((one) => toSave(one)), END]]];
  if (folder.code) files.unshift([MADE_BY, [folder.id, folder.code]]);
  write(files).then(
    () => (folder.code = null),
    (e) => {
      folder.signs[i] = null;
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
