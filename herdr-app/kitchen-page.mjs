// The Kitchen sink as a page in Docs: which of its sections are out of date, and the page made from what kitchen-sink.mjs drew.
//
// The page is ~/docs/ui-board/plan.md, all of it written here but what's under "Details", which a session writes by hand. Its pictures are out of that folder, since that one is backed
// up each night, in ~/.local/state/kitchen-sink, with page.json, which says what the page shows and what it was drawn from.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { decodePng, encodePng } from "./settle.mjs";
import { toolPng, withNote } from "../plugins/tc/skills/uat/picture.mjs";

const hashOf = (...parts) =>
  parts.reduce((sum, part) => sum.update(part).update("\0"), createHash("sha1")).digest("hex");
const slash = (path) => path.replaceAll("\\", "/");

// ---- what each section is drawn from

const SECTION = /^const \w+ = \{\n {2}id: "([\w-]+)",\n(?:.*\n)*?^\};$/gm;
const IMPORT = /^(?:import|export)\s+(?:([\w*{][^"]*?)\s+from\s+)?"(\.\.?\/[^"]+)";$/gm;

// A name that's used, and not the name of a field or the first word of a text.
const USED = /(?<!["'`\w]|(?<!\.\.)\.)\w+(?![\w:])/g;
// The names a piece of code gives: what it declares, and those after the first of a list.
const namesIn = (piece) => {
  const [, first] = /^(?:export )?(?:const|let|class|(?:async )?function) (\w+|[{[][^=]*[}\]] =)/.exec(piece) ?? [];
  return first
    ? [...first.matchAll(/\w+/g), ...piece.matchAll(/^ {2}(?=(\w+) = )/gm)].map((one) => one[1] ?? one[0])
    : [];
};

// Each section's id with a hash of all the code that has a part in how it looks: the section, and every file that what it uses
// takes something from. Icons, themes, fonts and the made-up facts count for all of them. A new hash with the same look only costs a
// drawing, and one that stays the same where the look changed would leave an old picture up, so where in doubt a file counts. `look` is
// what the pictures take from outside the repo.
export function sectionHashes(app, look = "") {
  const at = (...path) => slash(join(app, ...path)),
    kept = new Map();
  const text = (file) => {
    // One checkout can have a file with Windows line ends where another hasn't.
    if (!kept.has(file)) kept.set(file, existsSync(file) ? readFileSync(file, "utf8").replaceAll("\r\n", "\n") : "");
    return kept.get(file);
  };
  // Where an import goes: to what's shared, to a panel's own copy beside the parts, or to a file beside this one.
  const where = (from, path) => {
    if (path.startsWith("./shared/")) return at("shared", path.slice(9));
    const beside = dirname(from) === at("parts/tc-parts") && /^\.\/([a-z]+)\/(.+)$/.exec(path);
    return beside ? at("mods", `tc-${beside[1]}`, beside[2]) : slash(join(dirname(from), path));
  };
  const taken = new Map(),
    takenBy = (file) => taken.get(file) ?? taken.set(file, listed(file)).get(file),
    listed = (file) =>
      [...text(file).matchAll(IMPORT)].map(([, , path]) => {
        const to = where(file, path);
        if (!existsSync(to)) throw new Error(`${file} takes something from ${path}, which isn't there`); // Or its changes would go unseen.
        return to;
      });
  const all = (files) => {
    const seen = new Set(),
      next = [...files];
    while (next.length) {
      const file = next.pop();
      if (seen.has(file)) continue;
      seen.add(file);
      next.push(...takenBy(file));
    }
    return seen;
  };
  const folder = (path, accept = () => true) =>
    existsSync(at(path))
      ? readdirSync(at(path), { recursive: true, withFileTypes: true })
          .filter((one) => one.isFile() && accept(one.name))
          .map((one) => slash(join(one.parentPath, one.name)))
          .sort()
      : [];
  const bytes = [
    ...folder("themes"),
    ...folder("mods", (name) => /\.(svg|png)$/.test(name)),
    ...folder("../fonts", (name) => /\.(ttf|otf)$/.test(name)),
  ].map((file) =>
    hashOf(file.slice(slash(app).length), /\.(ttf|otf|png)$/.test(file) ? readFileSync(file) : text(file)),
  );
  const lists = ["pages.js", "sections.js"].map((name) => at("parts/tc-parts", name)),
    ours = folder("parts/tc-parts", (name) => name.endsWith(".js")).filter((file) => !lists.includes(file)),
    base = [...all([...ours.filter((file) => !/\/(main|small)\.js$/.test(file)), at("stand-ins.mjs")])],
    // probe.js is what makes a thing look pointed at, and is put among the shared ones only in the window.
    more = ["kitchen-sink.mjs", "parts/probe.js"].map((file) => text(at(file))),
    always = hashOf(look, ...bytes, ...ours.map(text), ...base.map(text), ...more);
  return Object.fromEntries(
    lists.flatMap((file) => {
      const code = text(file),
        takes = [...code.matchAll(IMPORT)].flatMap(([, names = "", path]) =>
          names
            .replace(/[{}]/g, "")
            .split(",")
            .map((name) => [name.trim().split(" as ").at(-1), where(file, path)])
            .filter(([name]) => name),
        ),
        // What's outside the sections, by the names each piece of it gives. One that gives none counts for all.
        rest = code
          .replace(SECTION, "")
          .replace(IMPORT, "")
          .split(/^(?=\S)(?=[^\s)}\]/])/m)
          .filter((piece) => !/^export const SECTIONS = \[[^\]]*\];\s*$/.test(piece)) // Only their order.
          .map((piece) => ({ piece, names: namesIn(piece) }));
      return [...code.matchAll(SECTION)].map(([own, id]) => {
        const used = [own],
          words = new Set(own.match(USED));
        for (let left = rest, more = true; more;) {
          const now = left.filter(({ names }) => !names.length || names.some((name) => words.has(name)));
          left = left.filter((one) => !now.includes(one));
          for (const { piece } of now) (used.push(piece), piece.match(USED)?.forEach((word) => words.add(word)));
          more = now.length > 0;
        }
        const files = [
          ...all(takes.filter(([name, from]) => words.has(name) && !lists.includes(from)).map(([, from]) => from)),
        ];
        return [id, hashOf(always, ...used.sort(), ...files.sort().map(text))];
      });
    }),
  );
}

// ---- the page

const MOST = 12; // Of what changed, drawn before and after. The rest are named.
const PICTURE = /^[\w-]+-[0-9a-f]{10}(-light)?\.png$/;
const EMPTY = { sections: {}, parts: {}, order: [], changed: [], past: null };
export const placesIn = (home, state) => ({
  doc: slash(join(home, "docs/ui-board/plan.md")),
  folder: slash(join(state, "kitchen-sink")),
  said: slash(join(state, "kitchen-sink/page.json")),
  wrote: slash(join(state, "kitchen-sink/page.md")), // The page's own text, to tell it from what was written by hand.
});
export function pageIn({ said }) {
  try {
    return { ...EMPTY, ...JSON.parse(readFileSync(said, "utf8")) };
  } catch {
    return EMPTY;
  }
}
// The sections to draw: those whose code has changed, and those with a picture that's gone.
export function staleIn(page, hashes, places = null) {
  const there = new Set(places && existsSync(places.folder) ? readdirSync(places.folder) : []),
    gone = new Set(
      Object.entries(places ? page.parts : {})
        .filter(([, { picture }]) => !["", "-light"].every((end) => there.has(`${picture}${end}.png`)))
        .map(([id]) => sectionOf(id)),
    );
  return Object.keys(hashes).filter((id) => page.sections[id] !== hashes[id] || gone.has(id));
}
const sectionOf = (part) => part.split(": ")[0];

const when = (at) => {
  const day = new Date(at);
  const hour = day.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${day.getMonth() + 1}/${day.getDate()} at ${hour.replace(/\s*([AP]M)$/, (_, half) => half.toLowerCase())}`;
};
const commitLink = ({ commit, repo }) =>
  commit
    ? `, from ${repo ? `[\`${commit.slice(0, 9)}\`](${repo}/commit/${commit})` : `\`${commit.slice(0, 9)}\``}`
    : "";

// `busy` is a sentence on the drawing that's under way or that didn't work.
export function pageText(page, folder, { busy = "" } = {}) {
  const picture = (name, says) => `![${says}](${folder}/${name}.png)`,
    { parts, order, changed } = page,
    shown = changed.filter(({ id }) => parts[id]).slice(0, MOST),
    more = changed.filter(({ id }) => parts[id]).slice(MOST);
  const sections = Object.groupBy(
    order.filter((id) => parts[id]),
    (id) => parts[id].section,
  );
  // A part by its name alone, and its section too where another has the same one.
  const names = Object.groupBy(Object.values(parts), ({ name }) => name),
    called = ({ name, section }) => (names[name].length > 1 ? `${section}: ${name}` : name);
  const lines = [
    "# Kitchen sink",
    "Verdict: good, nothing for you",
    "**Why you have this:** You asked for one page with every part of Herdr in every state, so no detail or edge case gets missed.",
    "## Where it stands",
    `${order.length ? `Drawn ${when(page.at)}${commitLink(page)}. ` : ""}${busy || "Opening this page draws it again by itself after an install that changed how something looks."}`,
  ];
  if (changed.length)
    lines.push(
      "## What changed",
      `${changed.length === 1 ? "One part looks" : `${changed.length} parts look`} different since the drawing before this one${page.past ? `, from ${when(page.past.at)}` : ""}.${more.length ? ` The first ${MOST} are here, and the others are named after them.` : ""}`,
      ...shown.flatMap(({ id, was, framed }) => [
        `### ${called(parts[id])}`,
        ...(was
          ? [
              picture(was, "Before"),
              framed ? picture(framed, "After, what's different in a frame") : picture(parts[id].picture, "After"),
            ]
          : [picture(parts[id].picture, "New here")]),
      ]),
      ...(more.length
        ? [`Also changed: ${more.map(({ id }) => `${parts[id].name} in ${parts[id].section}`).join(", ")}.`]
        : []),
    );
  for (const [name, ids] of Object.entries(sections)) {
    lines.push(`## ${name}`, ...leftOut(parts[ids[0]].sectionNot));
    for (const id of ids) {
      const { name: part, says = [], picture: file, not } = parts[id];
      // The states in words too, since Find doesn't read a picture.
      lines.push(`### ${part}`, ...(says.length > 1 ? [says.join(" · ")] : []), picture(file, part), ...leftOut(not));
    }
  }
  return `${lines.join("\n\n")}\n`;
}
const leftOut = (not = {}) => {
  const by = Map.groupBy(Object.entries(not), ([, why]) => why),
    all = [...by].map(([why, of]) => `${AND.format(of.map(([state]) => WORDS[state] ?? state))}, since ${why}`);
  return all.length ? [`Left out: ${all.join("; ")}.`] : [];
};
const AND = new Intl.ListFormat("en");
const WORDS = {
  over: "pointed at",
  down: "pressed",
  off: "switched off",
  busy: "under way",
  full: "far too much",
  long: "a long name",
};

// Whether two pictures look the same. A gradient comes out a shade off from one drawing to the next, and so do some of the pixels at the
// edges of a drawing.
const SHADE = 3,
  FAINT = 16, // As far off as this counts for a fifth.
  EDGE = 48,
  FEW = 3000; // Three to a pixel, so 200 of them, or a thousand faint ones.
export function alike(one, other) {
  const [a, b] = [one, other].map(decodePng);
  if (a.width !== b.width || a.height !== b.height || a.data.length !== b.data.length) return false;
  let few = 0;
  for (let i = 0; i < a.data.length; i++) {
    const off = Math.abs(a.data[i] - b.data[i]);
    if (off > SHADE && (off > EDGE || (few += off > FAINT ? 5 : 1) > FEW)) return false;
  }
  return true;
}

// `now` with a frame round each spot where it differs from `was`, or null where that's most of it, or where the two aren't one size.
const CELL = 8,
  SPOTS = 12, // More than this many frames say nothing.
  BLUE = { dark: [0x43, 0x85, 0xbe], light: [0x20, 0x5e, 0xa6] }; // The look's own, for what's new to you.
export function framed(was, now, theme) {
  const [a, b] = [was, now].map(decodePng),
    { width, height, data } = b;
  if (a.width !== width || a.height !== height) return null;
  const wide = Math.ceil(width / CELL),
    clear = new Set(), // Those with more than a shade off, where there are any.
    off = new Set();
  for (let i = 0; i < data.length; i++)
    if (Math.abs(a.data[i] - data[i]) > SHADE) {
      const x = (i >> 2) % width,
        y = Math.floor((i >> 2) / width),
        cell = Math.floor(y / CELL) * wide + Math.floor(x / CELL);
      off.add(cell);
      if (Math.abs(a.data[i] - data[i]) > EDGE) clear.add(cell);
    }
  let boxes = [];
  while (off.size) {
    const [first] = off,
      near = [first],
      box = { isClear: false, x: Infinity, y: Infinity, right: 0, foot: 0 };
    off.delete(first);
    while (near.length) {
      const at = near.pop(),
        [x, y] = [at % wide, Math.floor(at / wide)];
      Object.assign(box, {
        isClear: box.isClear || clear.has(at),
        x: Math.min(box.x, x),
        y: Math.min(box.y, y),
        right: Math.max(box.right, x + 1),
        foot: Math.max(box.foot, y + 1),
      });
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const next = (y + dy) * wide + x + dx;
          if (x + dx >= 0 && x + dx < wide && off.delete(next)) near.push(next);
        }
    }
    boxes.push(box);
  }
  if (clear.size) boxes = boxes.filter(({ isClear }) => isClear);
  const size = boxes.reduce((sum, { x, y, right, foot }) => sum + (right - x) * (foot - y), 0) * CELL * CELL;
  if (!boxes.length || boxes.length > SPOTS || size > (width * height) / 2) return null;
  const dot = (x, y) => {
    if (x >= 0 && y >= 0 && x < width && y < height) data.set(BLUE[theme], (y * width + x) * 4);
  };
  for (const { x, y, right, foot } of boxes) {
    const [left, top, end, low] = [x * CELL - 3, y * CELL - 3, right * CELL + 2, foot * CELL + 2];
    for (const line of [0, 1]) {
      for (let at = left; at <= end; at++) (dot(at, top + line), dot(at, low - line));
      for (let at = top; at <= low; at++) (dot(left + line, at), dot(end - line, at));
    }
  }
  return encodePng(b);
}

// Docs finds the light copy by its note, which must come first.
const pair = (dark, light) => [
  toolPng(dark, "kitchen-page.mjs"),
  withNote(toolPng(light, "kitchen-page.mjs"), { theme: "light" }),
];

// What the page is after a drawing. `drawn` is each part of the sections drawn, in their order, as { id, name, says, section, sectionNot, not, dark,
// light }, the last two its pictures as bytes, and `order` is every part there is. What didn't draw keeps its old picture.
export function redrawn(page, { drawn, order, hashes, sections, at: drawnAt, commit, repo }, folder) {
  mkdirSync(folder, { recursive: true });
  const parts = Object.fromEntries(Object.entries(page.parts).filter(([id]) => order.includes(id))),
    changed = [],
    first = !page.order.length;
  for (const { id, name, says, section, sectionNot, not, dark, light } of drawn) {
    const at = (name) => ["", "-light"].map((end) => join(folder, `${name}${end}.png`)),
      was = page.parts[id]?.picture ?? null,
      pictures = pair(dark, light);
    const slug = id
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 60);
    let file = `${slug}-${hashOf(dark, light).slice(0, 10)}`;
    if (was && was !== file && at(was).every((path, i) => existsSync(path) && alike(readFileSync(path), pictures[i])))
      file = was;
    at(file).forEach((path, i) => existsSync(path) || writeFileSync(path, pictures[i]));
    // With the old one gone there's nothing to compare with.
    const isGone = was && !at(was).every((path) => existsSync(path));
    if (was !== file && !first && !isGone) {
      const [dim, bright] =
          was && changed.length < MOST
            ? ["dark", "light"].map((theme, i) => framed(readFileSync(at(was)[i]), pictures[i], theme))
            : [],
        mark = dim && bright && `${slug}-framed-${hashOf(dim, bright).slice(0, 10)}`;
      if (mark) pair(dim, bright).forEach((it, i) => writeFileSync(at(mark)[i], it));
      changed.push({ id, was, ...(mark && { framed: mark }) });
    }
    parts[id] = { name, says, section, sectionNot, not, picture: file };
  }
  const looks = changed.length > 0;
  return {
    sections: {
      ...Object.fromEntries(Object.entries(page.sections).filter(([id]) => hashes[id])),
      ...Object.fromEntries(sections.map((id) => [id, hashes[id]])),
    },
    parts,
    order,
    // A drawing with nothing new in it leaves the last change up.
    changed: looks ? changed : page.changed,
    past: looks ? { at: page.at } : page.past,
    at: drawnAt,
    commit,
    repo,
  };
}
const docOf = ({ doc }) => (existsSync(doc) ? readFileSync(doc, "utf8") : "");
const blocksOf = (text) => text.split(/\n(?:[ \t]*\n)+/).filter((one) => one.trim());
// The page's text, with what a session wrote under Details as it was. Nothing written by hand is lost anywhere else either: what's above that
// heading, or in a doc without it, goes under it too, unless it's what was written here the last time.
const wholeText = (page, places, more) => {
  const old = docOf(places).replaceAll("\r\n", "\n"),
    from = old.search(/^##[ \t]+details[ \t]*$/im),
    ours = new Set(
      blocksOf(existsSync(places.wrote) ? readFileSync(places.wrote, "utf8") : "").map((one) => one.trim()),
    ),
    kept = blocksOf(from < 0 ? old : old.slice(0, from)).filter((one) => !ours.has(one.trim())),
    by = from < 0 ? "" : `${old.slice(from).trimEnd()}\n`;
  return [
    pageText(page, places.folder, more),
    ...(by ? [by] : kept.length ? ["## Details\n"] : []),
    ...(kept.length ? [`${["### Kept from above", ...kept].join("\n\n").trimEnd()}\n`] : []),
  ].join("\n");
};
// Whether the doc says what `page` does, and not that a drawing is under way or didn't work.
export const isSaid = (page, places) => docOf(places) === wholeText(page, places);
export function savePage(page, places, more) {
  mkdirSync(places.folder, { recursive: true });
  mkdirSync(dirname(places.doc), { recursive: true });
  writeFileSync(places.said, JSON.stringify(page));
  writeFileSync(places.doc, wholeText(page, places, more));
  writeFileSync(places.wrote, pageText(page, places.folder, more));
  // Pictures no longer on the page. The folder is only ours.
  const used = new Set([
    ...Object.values(page.parts).map(({ picture }) => picture),
    ...page.changed.flatMap(({ was, framed }) => [was, framed]),
  ]);
  for (const file of readdirSync(places.folder))
    if (PICTURE.test(file) && !used.has(file.replace(/(-light)?\.png$/, "")))
      rmSync(join(places.folder, file), { force: true });
}
