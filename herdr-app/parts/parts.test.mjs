// The board holds every shared part that draws, in what it takes from them, and its checks find what they say they do. So does the
// finder that reads a marked photo of a real screen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { focus_handle, loadMod, theme } from "../test/fake-host.mjs";
import { drawnTwice, encodePng, still } from "../board.mjs";
import { decodePng } from "../settle.mjs";
import { CODES, PHOTOS, cuts, offLine, overlaps, read as ink } from "./ink.mjs";
import { JOBS } from "./tc-parts/colors.js";
import { SAME, SCENES, boxesIn, colorOf } from "./same.mjs";

const at = (path) => new URL(path, import.meta.url);

// ---- the board (board.mjs)

const shared = readdirSync(at("../shared/")).filter((name) => name.endsWith(".js")),
  read = (path) => readFileSync(at(path), "utf8"),
  board = readdirSync(at("./tc-parts/"))
    .filter((name) => name.endsWith(".js"))
    .map((name) => ({ name, text: read(`./tc-parts/${name}`) }));

test("what the board takes from a shared part is still there, since it opens blank without it", () => {
  const gone = board.flatMap(({ name: from, text }) =>
    [...text.matchAll(/^import \{([^}]+)\} from "\.\/(shared|docs|side)\/(.+)";$/gm)].flatMap(
      ([, names, kind, file]) => {
        if (file === "probe.js") return [];
        const part = read(kind === "shared" ? `../shared/${file}` : `../mods/tc-${kind}/${file}`);
        return names
          .split(",")
          .map((name) => name.trim().split(" as ")[0])
          .filter(Boolean)
          .filter(
            (name) =>
              !new RegExp(
                `^export (const ([^;]*[\\s,])?|class |(async )?function )${name}\\b|^export \\{[^}]*\\b${name}\\b`,
                "m",
              ).test(part),
          )
          .map((name) => `${from} takes ${name} from ${kind}/${file}`);
      },
    ),
  );
  assert.deepEqual(gone, []);
});

// What draws but isn't a part to look at by itself, and why.
const NOT_ALONE = {
  // Only ever inside a part that's on the board.
  "cardHead, cardWords, cardTop, cardIcon, askLine": "in the cards",
  "choiceRows, choiceWords, checkMark, letterAt": "in a question's card",
  "Pieces, withButton, freshFill, Colored, CodeColors, drawColors, linkTips": "in a doc",
  "appIcon, centered, faced, metal": "in the buttons and the icons",
  stepLight: "in the steps of one that works",
  // Only how something moves, waits or is put in its place.
  "Glide, Finishes, Shine, HandOver, Placing, RowViews, Slides, KeepTyping, lights, shaded, tipRoom, scrollAnchor, Wait":
    "nothing to see",
  "TabStrip, Counted, Gists, ActivityLog, LogReader, ChatCopy": "keeps what the parts draw",
  PageRow: "the row over a page, drawn as the page's own",
  scrollBar: "there only while a pointer is on what scrolls",
  flare: "there only as something that failed comes in",
};
// One that only puts others together: it takes the theme first and gives back one of ours.
const PUTS =
  /^export (const \w+ = \(t, [^=]*=>|function \w+\(t, [^{]*\{\s*return)\s*\[?(\w+(Button|Icon|Lamp|Edge|Mark|Card|Row|Line)|turning|edge|lamp|pagesAt|lit|mark)\(/;
test("a shared part that draws is on the board, or its place is said here", () => {
  // Taking a part or writing of it isn't drawing it.
  const on = board.map(({ text }) => text.replace(/^import [^;]+;$/gm, "").replace(/(^|\s)\/\/.*$/gm, "")).join("\n"),
    known = new Set(Object.keys(NOT_ALONE).flatMap((names) => names.split(", "))),
    all = [];
  for (const file of shared) {
    const text = read(`../shared/${file}`);
    if (!/from "gpui-(kit|base)"/.test(text)) continue;
    for (const piece of text.split(/^(?=export |const |function |class |let |\/\/)/m)) {
      const found = /^export (const|function|class) (\w+)/.exec(piece);
      if (!found) continue;
      const draws =
        found[1] === "class" ||
        /\b(div|h_flex|v_flex|svg|image)\(|\.child(ren)?\(|\.bg\(/.test(piece.slice(found[0].length)) ||
        PUTS.test(piece);
      if (draws) all.push({ name: found[2], file });
    }
  }
  assert.ok(all.length > 80, "the parts are found at all");
  const missing = all.filter(({ name }) => !known.has(name) && !new RegExp(`\\b${name}\\b`).test(on));
  assert.deepEqual(
    missing.map(({ name, file }) => `${name} in shared/${file}`),
    [],
    "add it to parts/tc-parts/sections.js, or to NOT_ALONE here with why",
  );
  const names = new Set(all.map(({ name }) => name));
  assert.deepEqual(
    [...known].filter((name) => !names.has(name)),
    [],
    "in NOT_ALONE, and gone",
  );
});

test("each color of a theme is on the board with its job", () => {
  const jobs = new Set(JOBS.flatMap(([, colors]) => colors.map(([name]) => name))),
    named = new Set(
      readdirSync(at("../themes/")).flatMap((file) => Object.keys(JSON.parse(read(`../themes/${file}`)).colors)),
    );
  assert.ok(named.size > 20);
  assert.deepEqual(
    [...named].filter((name) => !jobs.has(name)),
    [],
  );
});

// Herdr itself is what draws them for real; this is so a part that stopped taking what the board gives it is known in CI.
test("each part on the board draws", async () => {
  const { SECTIONS } = await loadMod("../parts/tc-parts/sections.js"),
    { Motion } = await import("../shared/motion.js"),
    { Tips } = await import("../shared/tip.js"),
    { dress } = await import("../shared/look.js");
  const cx = {
    theme: () => ({ ...theme(), typography: { mono: "Mono", mono_md: { size: 13 } } }),
    notify() {},
    spawn() {},
    timer: { after() {}, every() {} },
    focus_handle,
    new: (View) => new View(),
  };
  const failed = [];
  for (const { id, parts } of SECTIONS)
    for (const { name, make, draw } of parts) {
      const motion = new Motion();
      motion.tips = new Tips();
      const v = {
        motion,
        made: make?.(cx),
        held: (draw) => ["", "@over", "@down"].map((end) => ["", draw(end)]),
      };
      try {
        motion.drawing(cx, () => {
          const t = dress(motion.on(theme(), cx));
          for (const [, el] of draw(t, v, cx)) assert.ok(typeof el === "function" ? el() : el);
        });
      } catch (error) {
        failed.push(`${id}: ${name}: ${error.message}`);
      }
    }
  assert.deepEqual(failed, []);
});

// Five photos in which each leaf is lit in its number, as ink.js lights them.
const lit = (width, height, leaves) =>
  Array.from({ length: PHOTOS }, (_, photo) => {
    const data = Buffer.alloc(width * height * 4);
    for (const { n, boxes } of leaves)
      for (const [x, y, w, h] of boxes)
        for (let dy = 0; dy < h; dy++)
          for (let dx = 0; dx < w; dx++)
            for (let light = 0; light < 3; light++)
              if ((CODES[n] >> (3 * photo + light)) & 1) data[((y + dy) * width + x + dx) * 4 + light] = 255;
    return { width, height, data };
  });
const leaf = (n, kind, says, boxes, more) => ({ n, part: "p", kind, says, size: 14, row: ["r"], boxes, ...more });

test("words over other words are found, and words side by side aren't", () => {
  const leaves = [
    leaf(0, "words", "Needs you", [[2, 4, 20, 10]]),
    leaf(1, "words", "11:10pm", [[19, 4, 20, 10]]),
    leaf(2, "words", "Apart", [[42, 4, 10, 10]]),
  ];
  assert.deepEqual(overlaps(ink(lit(60, 20, leaves), leaves)), [
    { part: "p", says: "“Needs you” and “11:10pm” are over each other" },
  ]);
});

test("what an open window keeps is told apart file by file, or it would never be used again", () => {
  const places = still().map(([, to]) => to);
  assert.ok(places.length > 50);
  assert.equal(new Set(places).size, places.length);
});

test("a word pushed out altogether counts as cut, and one never laid out doesn't", () => {
  const word = {
    kind: "words",
    part: "rows: Menu",
    says: "from a session far away",
    cuts: true,
    read: false,
    whole: 144,
  };
  assert.deepEqual(
    [0, 20, 144, null].map((box) => cuts([{ ...word, box }]).length),
    [1, 1, 0, 0],
  );
});

test("words with no room are found, unless something shows the rest", () => {
  const one = leaf(0, "words", "A long name", [], { cuts: true, box: 40, whole: 90 });
  assert.equal(cuts([one]).length, 1);
  assert.deepEqual(
    cuts([
      { ...one, read: true },
      { ...one, whole: 40 },
      { ...one, cuts: false },
    ]),
    [],
  );
});

test("an icon off the middle of its words is found", () => {
  const row = (n, y, top) => [
    leaf(n, "icon", "mods/x/check.svg", [[2, top, 10, 10]], { row: [y] }),
    leaf(n + 1, "words", "H", [[16, y, 6, 10]], { row: [y] }),
  ];
  const leaves = [...row(0, 4, 4), ...row(2, 24, 24), ...row(4, 44, 46)];
  ink(lit(30, 60, leaves), leaves);
  assert.deepEqual(
    offLine(leaves).map(({ says }) => says),
    ["check.svg is 2.0px lower beside “H” than it is elsewhere"],
  );
});

test("no icon is drawn two ways, and a sheet written as a PNG reads back the same", () => {
  assert.deepEqual(drawnTwice(), []);
  const data = Buffer.from(Array.from({ length: 5 * 4 * 4 }, (_, i) => (i % 4 === 3 ? 255 : (i * 37) % 256)));
  const back = decodePng(encodePng({ width: 5, height: 4, data }));
  assert.deepEqual([back.width, back.height, Buffer.compare(Buffer.from(back.data), data)], [5, 4, 0]);
});

// ---- the same thing on real screens (photos.sh parts)

test("each thing to line up is in a scene there is", () => {
  for (const [what, places] of SAME)
    for (const [where, scene] of places) assert.ok(SCENES[scene], `${what}, ${where}: no scene ${scene}`);
});

test("a marked photo says where each thing is, also with one inside another", () => {
  const width = 8,
    height = 6,
    data = Buffer.alloc(width * height * 4, 20);
  const fill = (color, x, y, w, h) => {
    for (let dy = 0; dy < h; dy++)
      for (let dx = 0; dx < w; dx++)
        data.writeUInt32BE(parseInt(`${color.slice(1)}ff`, 16), ((y + dy) * width + x + dx) * 4);
  };
  fill(colorOf(0), 1, 1, 6, 4);
  fill(colorOf(1), 3, 2, 2, 2);
  assert.deepEqual(boxesIn({ width, height, data }, [colorOf(0), colorOf(1), colorOf(2)]), [
    [1, 1, 6, 4],
    [3, 2, 2, 2],
    null,
  ]);
});
