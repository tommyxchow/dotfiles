// Links written in a doc that lead nowhere: a file that isn't there, or a section the doc doesn't have. Each gets the wavy line Files has under
// a mistake in code, and its tooltip says why (link-says.js). What's known stands in a set the page looks up as it draws. It's found once for
// each version of a doc, after a draw and never in one, from the folders its links name. Nothing on the web is asked for.

import { div } from "gpui-kit";
import { home, settings } from "herdr";
import { sectionOf, resolvePath } from "./markdown.js";
import { isAskedFor, isOtherAddress, missingOf, partsOf } from "./open-file.js";
import { isWeb } from "./outward.js";
import { marksFor, softMarks, wavy } from "./soft-marks.js";
import { itemsOf, readRuns, runsOf } from "./word-boxes.js";

const NONE = new Set(),
  REST = 200, // In ms. The page is up and still by then.
  AGAIN = 30_000, // A file that was missing can have been written since.
  LINK = /\]\((?!https?:)/i;

// The path a link to a file has from the doc at `from`, as a press on it has (tc-docs/main.js, openFile), or null for any other link.
export function fileOf(link, from) {
  const url = link.replace(/^~(?=[\\/])/, home());
  if (!url || url.startsWith("#") || isWeb(url) || isOtherAddress(url)) return null;
  const file = partsOf(url).path.replace(/^file:\/\/(?![/\\]|[a-z]:)/i, "//"),
    path = resolvePath(file, from ?? "");
  // Looking for `//host/share` would sign in to that host.
  return !path || path.startsWith("//") || (!from && !/^(?:[a-z]:|file:|[\\/])/i.test(file)) ? null : path;
}

export class DeadLinks {
  constructor() {
    this.known = new WeakMap(); // By a doc's blocks, which are new ones for each version of it.
  }
  // The links in a doc that are known to lead nowhere.
  of(doc) {
    return this.known.get(doc.blocks)?.dead ?? NONE;
  }
  // As a doc, { path, title, blocks, tldr }, is drawn: the first time, and for one with a missing file now and then, it's looked at.
  look(doc, cx) {
    const had = this.known.get(doc.blocks);
    if (had && Date.now() < had.until) return;
    const own = had ?? { dead: NONE, until: 0 };
    own.until = Infinity;
    this.known.set(doc.blocks, own);
    cx.spawn?.(async (cx) => {
      await cx.sleep(REST);
      const { dead, files } = await deadIn(doc),
        isSame = dead.size === own.dead.size && [...dead].every((url) => own.dead.has(url));
      own.until = files ? Date.now() + AGAIN : Infinity;
      own.dead = dead;
      if (!isSame) cx.notify();
    });
  }
}
// `files` is whether one of them is a file, which can come.
async function deadIn(doc) {
  const links = new Set(
      // What its top card says stands outside its blocks.
      [...doc.blocks, ...[doc.verdict?.text, doc.why, doc.news].map((text) => ({ kind: "text", text }))]
        .filter(({ kind, text }) => kind !== "code" && LINK.test(text ?? ""))
        .flatMap(({ text }) => readRuns(text).flatMap(({ url }) => (url ? [url] : []))),
    ),
    dead = new Set([...links].filter((url) => url.startsWith("#") && sectionOf(doc, url) === null)),
    files = [...links]
      .map((url) => [url, fileOf(url, doc.path)])
      .filter(([, path]) => path && !isAskedFor(path, doc.path)),
    missing = files.length ? await missingOf(files.map(([, path]) => path)) : NONE,
    gone = files.filter(([, path]) => missing.has(path));
  for (const [url] of gone) dead.add(url);
  return { dead, files: gone.length > 0 };
}

// Where the links `dead` has are in a paragraph's Markdown, as [from, to].
export const deadPlaces = (source, dead) =>
  itemsOf(source).flatMap(({ before, words }) => {
    const out = [];
    let last = null;
    for (const { text, url, cuts } of runsOf(words)?.runs ?? []) {
      const [own, its] = cuts.at(-1),
        to = before.length + its + text.length - own;
      // One with bold or code in it is several runs.
      if (url && last === url) out.at(-1)[1] = to;
      else if (dead.has(url)) out.push([before.length + cuts[0][1], to]);
      last = dead.has(url) ? url : null;
    }
    return out;
  });

// The wavy lines, on the box right around a paragraph's text, as wide as it. `source` is the Markdown just as it's drawn, and `style` how, as softMarks has it.
export const deadLines = (t, id, source, dead, style) => (el) => {
  if (!dead?.size || !LINK.test(source)) return el;
  const marks = deadPlaces(source, dead).map((place) => [...place, null, { at: (box) => line(t, box, style.size) }]),
    rooms = marksFor(t)?.rooms;
  if (!marks.length || !rooms) return el;
  const name = `${id}-dead`;
  return el.relative().child(
    div()
      .id(name)
      .absolute()
      .inset_0()
      .on_size_change(({ width }, cx) => {
        const room = width / (settings().zoom ?? 1);
        if (Math.abs((rooms.get(name) ?? 0) - room) < 0.1) return;
        rooms.set(name, room);
        cx.notify();
      })
      .children(softMarks(t, name, source, marks, { ...style, room: rooms.get(name) ?? 0 }).behind),
  );
};
const line = (t, { x, y, width, height }, size) =>
  wavy(div(), t.error, Math.ceil(width / (size / 5)))
    .absolute()
    .left(x)
    .top(y)
    .w(width)
    .h(height)
    .overflow_hidden()
    .text_size(size)
    .line_height(`${height}px`);
