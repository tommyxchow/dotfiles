// The Kitchen sink holds every shared part that draws, in what it takes from them, and its checks find what they say they do. So does the
// finder that reads a marked photo of a real screen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { focus_handle, host, loadMod, nested, theme } from "../test/fake-host.mjs";
import { drawnTwice, still } from "../kitchen-sink.mjs";
import { decodePng, encodePng } from "../settle.mjs";
import { CODES, PHOTOS, cuts, offLine, overlaps, read as ink } from "./ink.mjs";
import { looseIn } from "../test/loose-ends.mjs";
import { JOBS } from "./tc-parts/colors.js";
import { PAGE_STATES, STATES } from "./tc-parts/states.js";
import { SAME, SCENES, boxesIn, colorOf } from "./same.mjs";

const at = (path) => new URL(path, import.meta.url);

// ---- the Kitchen sink (kitchen-sink.mjs)

const shared = readdirSync(at("../shared/")).filter((name) => name.endsWith(".js")),
  read = (path) => readFileSync(at(path), "utf8"),
  sink = readdirSync(at("./tc-parts/"))
    .filter((name) => name.endsWith(".js"))
    .map((name) => ({ name, text: read(`./tc-parts/${name}`) }));

test("what the kitchen sink takes from a shared part is still there, since it opens blank without it", () => {
  const gone = sink.flatMap(({ name: from, text }) =>
    [...text.matchAll(/^import \{([^}]+)\} from "\.\/([a-z]+)\/(.+)";$/gm)].flatMap(([, names, kind, file]) => {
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
    }),
  );
  assert.deepEqual(gone, []);
});

// What draws but isn't a part to look at by itself, and why.
const NOT_ALONE = {
  // Only ever inside a part that's in the kitchen sink.
  "cardHead, cardWords, cardTop, cardIcon, askLine": "in the cards",
  "choiceRows, choiceWords, pickWords, checkMark, letterAt": "in a question's card",
  "Pieces, withButton, freshFill, Colored, CodeColors, drawColors, linkTips": "in a doc",
  "inHand, zs, dressed": "on the figures of Home's page and the hills",
  "programMark, centered, faced, metal": "in the buttons and the icons",
  tabName: "in the row over a page",
  "navButton, navFace": "in the pages' row, and Files and Changes are the same",
  stepLight: "in the steps of one that works",
  // Only how something moves, waits or is put in its place.
  "Glide, Finishes, Shine, HandOver, Placing, RowViews, Slides, KeepTyping, OwnWords, lights, shaded, tipRoom, scrollAnchor, outAtEnd, Wait, Waits":
    "nothing to see",
  "TabStrip, TabDrag, Counted, Gists, ActivityLog, LogReader, ChatCopy, Thumbs": "keeps what the parts draw",
  sidePanel: "behind the whole sidebar, and the sample of the light has a box like it",
  PageEdge: "the edge on the board, as a page's own view",
  PageRow: "the row over a page, drawn as the page's own",
  OffRow: "over the whole window, only while a tab is dragged off its row",
  enlarges: "over a picture, only while a pointer is on it",
  shadeBeside: "the last of the gap beside a pane, where the window's light ends",
  sectionLine: "between two of the sidebar's sections, which goes by the window's layout",
  scrollBar: "there only while a pointer is on what scrolls, and in a card taller than one gets",
  flare: "there only as something that failed comes in",
};
// One that only puts others together: it takes the theme first and gives back one of ours.
const PUTS =
  /^export (const \w+ = \(t, [^=]*=>|function \w+\(t, [^{]*\{\s*return)\s*\[?(\w+(Button|Icon|Edge|Mark|Card|Row|Line)|turning|edge|pagesAt|lit|mark)\(/;
const all = shared.flatMap((file) => {
  const text = read(`../shared/${file}`);
  if (!/from "gpui-(kit|base)"/.test(text)) return [];
  const pieces = text.split(/^(?=export |const |function |class |let |\/\/)/m).map((piece) => ({
    piece: piece.replace(/\/\/.*$/gm, ""),
    names: [
      ...(/^(?:export )?(?:const|function|class) (\w+)/.exec(piece)?.slice(1) ?? []),
      ...[...piece.matchAll(/^ {2}(\w+) = /gm)].map(([, name]) => name),
    ],
    isOut: piece.startsWith("export "),
  }));
  // With what it calls in its own file and gives to no other, or a state one of those has would never be asked for.
  const whole = (own) => {
    const used = new Set([own]);
    for (const { piece } of used)
      for (const one of pieces)
        if (!one.isOut && one.names.some((name) => new RegExp(`\\b${name}\\(`).test(piece))) used.add(one);
    return [...used].map(({ piece }) => piece).join("\n");
  };
  return pieces.flatMap((own) => {
    const { piece } = own,
      found = /^export (const|function|class) (\w+)/.exec(piece);
    if (!found) return [];
    const draws =
      found[1] === "class" ||
      /\b(div|h_flex|v_flex|svg|image)\(|\.child(ren)?\(|\.bg\(/.test(piece.slice(found[0].length)) ||
      PUTS.test(piece);
    return draws ? [{ name: found[2], file, code: whole(own) }] : [];
  });
});
test("a shared part that draws is in the kitchen sink, or its place is said here", () => {
  // Taking a part or writing of it isn't drawing it.
  const on = sink.map(({ text }) => text.replace(/^import [^;]+;$/gm, "").replace(/(^|\s)\/\/.*$/gm, "")).join("\n"),
    known = new Set(Object.keys(NOT_ALONE).flatMap((names) => names.split(", ")));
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

test("each color of a theme is in the kitchen sink with its job", () => {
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

const LOOSE = "draw these through `pretty` or, as Markdown, `heldWords` (shared/pretty.js), or keep them on one line";
// Herdr itself is what draws them for real; this is so a part that stopped taking what it's given is known in CI.
test("each part in the kitchen sink draws, in each state its code has", async () => {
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
  const failed = [],
    loose = [],
    drawn = [];
  for (const { id, parts } of SECTIONS)
    for (const { name, make, draw, pages, not = {} } of parts) {
      if (pages) continue; // The next test's.
      const motion = new Motion();
      motion.tips = new Tips();
      const v = {
        motion,
        made: make?.(cx),
        held: (draw) => HELD.map(([says, end]) => [says, draw(end)]),
      };
      try {
        motion.drawing(cx, () => {
          const t = dress(motion.on(theme(), cx));
          const cells = draw(t, v, cx);
          for (const [, el] of cells) {
            const one = typeof el === "function" ? el() : el;
            assert.ok(one);
            loose.push(...looseIn(one).map((words) => `${id}: ${name}: ${words}`));
          }
          drawn.push({ name, not, code: `${draw} ${make}`, captions: cells.map(([says]) => says) });
        });
      } catch (error) {
        failed.push(`${id}: ${name}: ${error.message}`);
      }
    }
  assert.deepEqual(failed, []);
  assert.deepEqual([...new Set(loose)], [], LOOSE);
  const missing = all.flatMap(({ name, code }) => {
    const on = drawn.filter((part) => new RegExp(`\\b${name}\\b`).test(part.code));
    return on.length // One only inside others is in NOT_ALONE.
      ? Object.entries(STATES)
          .filter(
            ([state, { code: has, says }]) =>
              has.test(code) && !on.some(({ not, captions }) => not[state] || captions.some((one) => says.test(one))),
          )
          .map(([state]) => `${name} in "${on.map((part) => part.name).join('", "')}": ${state}`)
      : [];
  });
  assert.deepEqual(
    missing,
    [],
    "draw it in sections.js with a caption that says so (states.js), or say why `not` there",
  );
});
test("what's held pointed at goes on after the kitchen sink's own names for things", () => {
  const { text } = sink.find(({ name }) => name === "main.js"),
    [ink, probe] = ["./ink.js", "./shared/probe.js"].map((file) => text.indexOf(`"${file}"`));
  assert.ok(ink > 0 && probe > ink, "or every button on it is drawn at rest");
});
const HELD = [
  ["Resting", ""],
  ["Pointed at", "@over"],
  ["Pressed", "@down"],
];

// Every panel we have, each with what can go wrong with a page.
test("each panel is in the kitchen sink, in each state a page can be in", async () => {
  const { SECTIONS } = await loadMod("../parts/tc-parts/pages.js"),
    text = read("./tc-parts/pages.js");
  assert.deepEqual(
    readdirSync(at("../mods/"))
      .filter((name) => /^tc-/.test(name) && !text.includes(`"./${name.slice(3)}/main.js"`))
      .sort(),
    [],
    "add a page of it to parts/tc-parts/pages.js",
  );
  const missing = SECTIONS.flatMap(({ id, parts, not = {} }) => {
    const captions = parts.flatMap(({ pages }) => pages.map(({ says }) => says));
    return Object.entries(PAGE_STATES)
      .filter(([state, says]) => !not[state] && !captions.some((one) => says.test(one)))
      .map(([state]) => `${id}: ${state}`);
  });
  assert.deepEqual(missing, [], "draw it in pages.js with a caption that says so (states.js), or say why `not` there");
});

// Whole pages, each read from its made-up Herdr the way main.js there has it read.
test("each page in the kitchen sink draws from its made-up facts", async () => {
  const { SECTIONS } = await loadMod("../parts/tc-parts/pages.js"),
    made = await import("./tc-parts/sink-world.js");
  const home = mkdtempSync(join(tmpdir(), "herdr-sink-")); // In the app a made-up page writes nothing (sink-fs.js).
  host.reset({ appHome: home });
  const plain = host.state,
    { exec, readTextFile } = made;
  globalThis.sinkHost = (one) => {
    host.state = { ...plain, ...one, window: { ...plain.window, ...one.window }, exec, readTextFile };
  };
  const cx = {
    theme: () => ({ ...theme(), typography: { mono: "Mono", mono_md: { size: 13 } } }),
    notify() {},
    stop_propagation() {},
    spawn: (does) => does(cx),
    sleep: () => Promise.resolve(),
    timer: { after() {}, every() {} },
    focus_handle,
    new: (View, props) => nested(View, props, quiet()),
  };
  const quiet = () => made.quiet(cx, made.world.now),
    settle = async () => {
      for (let i = 0; i < 12; i++) await new Promise((done) => setImmediate(done));
    },
    failed = [],
    loose = [];
  try {
    for (const { id, parts } of SECTIONS)
      for (const { name, pages } of parts)
        for (const page of pages) {
          const world = made.worldOf(page.world()),
            close = made.openWorld(world);
          world.failed = (error) => (page.error ??= error);
          made.enter(world);
          try {
            const { view } = page.open(quiet());
            await settle();
            for (const tick of world.ticks) tick(cx);
            await settle();
            page.later?.(cx);
            await settle();
            const one = view.render(quiet());
            assert.ok(one);
            loose.push(...looseIn(one).map((words) => `${id}: ${name}: ${words}`));
          } catch (error) {
            page.error = error;
          }
          close();
          made.enter(made.base);
          if (page.error) failed.push(`${id}: ${name}: ${page.says}: ${page.error.stack.slice(0, 400)}`);
        }
  } finally {
    delete globalThis.sinkHost;
    host.state = plain;
    rmSync(home, { recursive: true, force: true });
  }
  assert.deepEqual(failed, []);
  assert.deepEqual([...new Set(loose)], [], LOOSE);
});

// One copy of each shared value serves every real panel, and those run in the same engine as the kitchen sink.
test("what a made-up page reads is its own, and no real panel gets it", async () => {
  const made = await import("./tc-parts/sink-world.js"),
    world = new URL("./tc-parts/sink-world.js", import.meta.url).href,
    file = new URL("../shared/one-read.js", import.meta.url),
    // As kitchen-sink.mjs has it, with the made-up Herdr in the real one's place.
    code = readFileSync(file, "utf8")
      .replaceAll('from "herdr"', `from "${world}"`)
      .replace(/from "(\.[^"]+)"/g, (_all, path) => `from "${new URL(path, file).href}"`),
    { read } = await import(`data:text/javascript,${encodeURIComponent(code)}`),
    key = "tc.test.made-up",
    seen = [];
  try {
    for (const pick of ["a", "b"]) {
      made.enter(made.worldOf({ shared: { [key]: { pick } } }));
      seen.push(read(key).pick);
    }
  } finally {
    made.enter(made.base);
  }
  assert.deepEqual(seen, ["a", "b"]);
  assert.equal(globalThis.tcWrote.copies.has(key), false);
});

// Or the same code gives another picture on a busy computer, and the page says that something changed.
test("a made-up page's time goes by its rounds, and what one page read is gone in the next", async () => {
  const made = await import("./tc-parts/sink-world.js"),
    [one, other] = [made.worldOf(), made.worldOf()],
    pause = (ms) => new Promise((done) => setTimeout(done, ms)),
    ran = [],
    timers = [],
    cx = made.quiet(
      {
        sleep: () => null,
        timer: { after: (ms, does) => void timers.push(() => does(cx)) },
        spawn: (does) => does(cx),
      },
      one,
    );
  const close = made.openWorld(one);
  try {
    made.enter(one);
    const from = Date.now();
    await pause(30);
    assert.equal(Date.now(), from, "it stands still for however long a round takes");
    cx.sleep(100);
    assert.equal(Date.now(), from + 1, "and yet a thing after another is later");
    one.rounds++;
    assert.equal(Date.now(), from + 2001);
    cx.timer.after(200, () => ran.push("long"));
    cx.timer.after(1, () => ran.push("short"));
    cx.timer.after(1, () => ran.push("cancelled")).cancel();
    assert.deepEqual([one.next.length, one.due], [1, 1], "one for its next round, and one it waits for");
    timers[0]();
    assert.deepEqual([ran, one.due], [["short"], 0]);
    let forgot = 0;
    made.between.forget = () => forgot++;
    made.within(one, () => {});
    assert.equal(forgot, 0, "the same page goes on");
    made.within(other, () => {});
    assert.equal(forgot, 2, "into another, and back");
  } finally {
    close();
    made.between.forget = null;
    made.enter(made.base);
  }
});

// Herdr refuses the 1025th of them, and every page is there at once (2026-12-24, from 8 or 9 parts on it left out).
test("what a made-up page still waits for as it's done counts no more, and goes nowhere", async () => {
  const made = await import("./tc-parts/sink-world.js"),
    one = made.worldOf(),
    turn = () => new Promise((done) => setImmediate(done)),
    out = new Set(),
    ran = [],
    host = {
      sleep: () => null,
      spawn: (does) => {
        const task = does(host).finally(() => out.delete(task));
        out.add(task);
        return { cancel() {}, is_done: () => !out.has(task) };
      },
    },
    cx = made.quiet(host, one),
    close = made.openWorld(one);
  one.failed = (error) => ran.push(error.message);
  const waits = cx.spawn(async (cx) => {
      await cx.sleep(5000);
      ran.push("woke");
    }),
    whole = cx.spawn(async () => ran.push("done"));
  let breaks;
  cx.spawn(() => new Promise((_done, fail) => (breaks = fail)));
  await turn();
  assert.deepEqual([out.size, ran, whole.is_done(), waits.is_done()], [2, ["done"], true, false]);
  close();
  breaks(new Error("late"));
  await turn();
  assert.deepEqual([out.size, ran, waits.is_done()], [0, ["done"], false]);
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

test("a page that Herdr cut off is drawn again, and what isn't on the sheet any more isn't waited for", async () => {
  const { drawnWhole, isCut } = await import("./tc-parts/sink-world.js"),
    page = { view: { name: "page" }, made: { draws: 0, cuts: new Set(["a sidebar that's gone"]), views: [] } },
    part = { view: { name: "part" }, isCut: false, pages: [page] };
  let fails = 2,
    asks = 0;
  const cx = {
    sleep: async () => {},
    notify(view) {
      asks++;
      if (view !== page.view) return;
      page.made.draws++;
      if (fails-- > 0) page.made.cuts.add(view);
    },
  };
  await drawnWhole(cx, [part]);
  assert.equal(isCut(part), false);
  assert.equal(page.made.draws, 3);
  await drawnWhole(cx, [part]);
  assert.equal(asks, 6, "a whole one is left alone");
  page.made.cuts.add(page.view);
  await drawnWhole({ ...cx, notify() {} }, [part], 3);
  assert.equal(isCut(part), true, "one that never draws is still cut off");
});
