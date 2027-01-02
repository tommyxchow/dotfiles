// The Kitchen sink holds every shared part that draws, in what it takes from them, and its checks find what they say they do. So does the
// finder that reads a marked photo of a real screen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { findAll, focus_handle, host, loadMod, nested, style, text, theme } from "../test/fake-host.mjs";
import { DRAWS_FOR, drawnTwice, still } from "../kitchen-sink.mjs";
import { decodePng, encodePng } from "../settle.mjs";
import {
  CODES,
  PHOTOS,
  alone,
  cuts,
  folds,
  nearly,
  offLine,
  onPictures,
  overlaps,
  read as ink,
  sharing,
  signs,
  twoLooks,
  uneven,
  unseen,
} from "./ink.mjs";
import { looseIn } from "../test/loose-ends.mjs";
import { JOBS } from "./tc-parts/colors.js";
import { readReply, writeReply } from "./tc-parts/reply.js";
import { PAGE_STATES, STATES } from "./tc-parts/states.js";
import { SAME, SCENES, boxesIn, colorOf } from "./same.mjs";
import { tempFolder } from "../test/temp-folder.mjs";

const at = (path) => new URL(path, import.meta.url);

// ---- the Kitchen sink (kitchen-sink.mjs)

const shared = readdirSync(at("../shared/")).filter((name) => name.endsWith(".js")),
  read = (path) => readFileSync(at(path), "utf8"),
  sink = readdirSync(at("./tc-parts/"))
    .filter((name) => name.endsWith(".js"))
    .map((name) => ({ name, text: read(`./tc-parts/${name}`) }));

test("work sync checks the same commit across all four workflows", () => {
  const guide = read("../../docs/upstream.md");
  const hq = read("../../plugins/tc/skills/hq/SKILL.md");
  assert.match(hq, /work sync.*`waits\.md`/i);
  for (const name of ["mac", "mac-window", "empty-room", "check"]) {
    for (const text of [guide, read("../../CLAUDE.md"), read("../../plugins/tc/skills/hq/references/waits.md")])
      assert.ok(text.includes(`\`${name}.yml\``), name);
    assert.ok(
      guide.includes(`runs ${name} "head_sha=$sha"`) ||
        (name === "mac-window" && guide.includes('runs mac-window "page=$page"')),
      name,
    );
  }
});
test("a hung layout step fails before the job is cut off", () => {
  const text = read("../../.github/workflows/empty-room.yml");
  assert.ok(
    Number(text.match(/kitchen-sink\.mjs .*--check\s+timeout-minutes: (\d+)/)?.[1]) <
      Number(text.match(/timeout-minutes: (\d+)/)[1]),
  );
});
test("both full checks run several times daily and on demand", () => {
  for (const name of ["empty-room", "mac"]) {
    const triggers = read(`../../.github/workflows/${name}.yml`).split("permissions:")[0];
    assert.match(triggers, /^  workflow_dispatch:/m);
    assert.match(triggers, /cron: '\d+ \d+,\d+,\d+ \* \* \*'/);
    assert.doesNotMatch(triggers, /^  push:/m);
  }
});

test("empty room covers every panel and part once, with separate windows for the sidebar and Home", async () => {
  const { SECTIONS } = await loadMod("../parts/tc-parts/sections.js"),
    workflow = read("../../.github/workflows/empty-room.yml"),
    windows = [...workflow.matchAll(/sections:\s*([\w -]+)/g)].map(([, list]) => list.trim().split(/\s+/));
  // The two reference sheets of swatches and icons aren't panels or controls.
  const expected = SECTIONS.map(({ id }) => id).filter((id) => id !== "colors" && id !== "icons");
  assert.deepEqual(windows.flat().sort(), expected.sort());
  for (const id of ["sidebar", "home-page"])
    assert.deepEqual(
      windows.find((ids) => ids.includes(id)),
      [id],
    );
});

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
  measureFonts: "invisible samples laid out off screen to measure the current font",
  "factsLine, runsLine": "in the cards, a chart's heading and a question's page",
  dragBar: "unseen, under a scroll bar",
  dragCursor: "unseen, over the whole window while something is dragged",
  topTips: "the round corners at the top of a pane that lies under another",
  pinTile: "in the two rows of tabs, for a pinned one and for Today",
  "turning, allTurning": "small windows onto a wheel, which the hills, Home's ponds and the fireworks are made of",
  inBlocks: "the z and the dots over an animal, in every row of agents and on the hills",
  ringedMark: "in the dot on an icon, and in the mark on a tab's picture",
  // Only ever inside a part that's in the kitchen sink.
  pairWords: "under a before and an after, in a doc and enlarged",
  "cardHead, cardWords, cardTop, cardIcon, askLine": "in the cards",
  "optionRow, choiceRows, choiceWords, pickWords, checkMark, letterAt, pencil, fieldSend": "in a question's card",
  "Pieces, withButton, freshFill, Colored, CodeColors, drawColors, linkTips": "in a doc",
  "Unseen, outOfSight": "around the parts of a doc that are drawn only to learn how tall they are, where nothing shows",
  "DeadLinks, deadLines, wavy": "under a link in a doc that leads nowhere, and a mistake in Files",
  "softly, softMark, softMarks, wetOver, codeMarks, codeStrikes": "in what changed in a doc",
  "oldLabel, readThrough": "the folded summary and the removed heading in What changed in a doc",
  dressed: "on the figures of Home's page and the hills",
  "programMark, smallAnimal, centered, faced, metal": "in the buttons and the icons",
  tabName: "in the row over a page",
  TabNames: "measures the same name offscreen in the window and Docs rows",
  sendIcon: "in the arrow that sends what's in a field",
  boxEdge: "over a picture on Today's front page, and as one grows",
  cornersOver: "in a picture's round corners, and on Today's front page",
  "navButton, navFace": "in the pages' row, and Files and Changes are the same",
  "withMarks, wrapMarked": "on the words a search found, in Search",
  flushMark: "over the columns of a board",
  turningRing: "in the mark of one that works, and in its steps",
  "stepRing, rowRing": "in the steps of one that works, which stands still here",
  "entryLine, iconFirst": "in Activity under the pull requests in the sidebar's Lists",
  // Only how something moves, waits or is put in its place.
  "Glide, Finishes, Shine, HandOver, Placing, RowViews, Slides, KeepTyping, OwnWords, PageWords, Standing, lights, shaded, tipRoom, scrollAnchor, outAtEnd, Wait, Waits":
    "nothing to see",
  "TabStrip, TabDrag, Counted, Gists, ActivityLog, LogReader, ChatCopy, Thumbs": "keeps what the parts draw",
  sidebarGrip: "an edge you drag, with nothing of its own to see",
  sidePanel: "behind the whole sidebar, and the sample of the light has a box like it",
  PageEdge: "the edge on the board, as a page's own view",
  PageRow: "the row over a page, drawn as the page's own",
  OffRow: "over the whole window, only while a tab is dragged off its row",
  enlarges: "over a picture, only while a pointer is on it",
  firstIcon: "the icon of each row and heading in the sidebar's Lists",
  sectionLine: "between two of the sidebar's sections, which goes by the window's layout",
  focusRing: "around each kind of text box, which are there with the keyboard in them",
  flare: "there only as something that failed comes in",
  keyStop: "over a cloud row's steps, only with the keyboard on it",
  wordLink: "a name in a sentence, which Question in the Inbox has, and what ends the line under a recap's headline",
  stopAround: "around what you press on a recap, only with the keyboard on it",
  Plays: "it draws nothing itself: it says which drawing of a move an animal is in",
  changing: "the fade between two poses in Agent rows",
  petOf: "the hill drawing that Agent rows uses for Went wrong and Needs you",
  rowIcon: "what `agentIcon` draws in the middle of a move, which is there only while you rest on the row",
  loopBits: "what `workOver` lays over an animal in Agent rows, and Home over its own",
  "pixelBox, pixelTail": "around what an animal on the hills says, whose card in the tooltips has the first",
  failSign: "before the words of what failed, which A push that failed and A list with none have",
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

test("each box you type in has the same soft ring while it has the keyboard", async () => {
  const { dress } = await import("../shared/look.js"),
    { field } = await import("../shared/field.js"),
    { commentBox } = await import("../shared/comments.js"),
    { wordsBox } = await import("../shared/own-words.js"),
    { InputState, h_flex } = await import("../test/fake-modules/gpui-base.mjs"),
    t = dress(theme()),
    input = InputState.new(),
    own = (focused) => ({ input, focused, leave() {}, keep() {} }),
    at = { answer: {}, hasChoices: true, padX: 8, padY: 8, gap: 8, line: 20, mark: 14 };
  const kinds = {
    search: (on) => field(t, "f", input, on),
    comment: (on) => commentBox(h_flex(), t, on),
    "your own words": (on) => wordsBox(t, "w", own(on), at),
  };
  const rings = (el) => findAll(el, (n) => style(n, "border_color") === `${t.focus}38`).length;
  for (const [name, box] of Object.entries(kinds))
    assert.deepEqual([rings(box(true)), rings(box(false))], [1, 0], name);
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
test("every named distance is drawn in the kitchen sink, with what it's for", async () => {
  const { DISTANCE_JOBS } = await loadMod("../parts/tc-parts/sections.js"),
    { distance } = await loadMod("../shared/look.js");
  assert.deepEqual(Object.keys(DISTANCE_JOBS), Object.keys(distance));
});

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
    blank = [],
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
        picks: (_name, start, t) => [start, t, () => {}],
        turns: (_name, start, draw) => draw(start, () => {}),
      };
      try {
        motion.drawing(cx, () => {
          const t = dress(motion.on(theme(), cx));
          const cells = draw(t, v, cx);
          for (const [says, el] of cells) {
            const one = typeof el === "function" ? el() : el;
            assert.ok(one);
            if (name === "A push that failed" && says === "Handed off, session closed") {
              assert.match(text(one), /Given to HQ, which has closed/);
              assert.doesNotMatch(text(one), /Fix it/);
            }
            if (id === "home" && !text(one).trim()) blank.push(`${name}: ${says}`); // Home draws nothing until it's told what's there.
            loose.push(...looseIn(one).map((words) => `${id}: ${name}: ${words}`));
          }
          drawn.push({ name, not, code: `${draw} ${make}`, captions: cells.map(([says]) => says) });
        });
      } catch (error) {
        failed.push(`${id}: ${name}: ${error.message}`);
      }
    }
  assert.deepEqual([failed, blank], [[], []]);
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

test("a made-up page has each of Files' lists for itself, and its folder of unsaved edits is made and empty", async () => {
  const { worldOf, within } = await import("./tc-parts/sink-world.js"),
    files = await import("./tc-parts/sink-fs.js");
  await loadMod("tc-files/drafts.js");
  const shared = Object.keys(globalThis.tcFileEdits).filter((name) => name !== "asked"); // What a start asks, which a page never does.
  assert.deepEqual(Object.keys(worldOf().edits).sort(), shared.sort(), "add it to `edits` in sink-world.js");
  const given = { "/home/shop/a.js": "x" },
    folder = "/home/.config/herdr-app/unsaved-edits";
  await within(worldOf({ files: given }), async () => {
    const all = [files.readdir(folder), files.mkdir(folder), files.readdir(folder), files.exists(`${folder}/a.json`)];
    assert.deepEqual(
      (await Promise.allSettled(all)).map(({ status, value }) => value ?? status),
      ["rejected", "fulfilled", [], false],
    );
  });
  assert.deepEqual(Object.keys(given), ["/home/shop/a.js"]);
});

// Whole pages, each read from its made-up Herdr the way main.js there has it read.
test("each page in the kitchen sink draws from its made-up facts", async () => {
  const { SECTIONS } = await loadMod("../parts/tc-parts/pages.js"),
    made = await import("./tc-parts/sink-world.js");
  const home = tempFolder("herdr-sink-"); // In the app a made-up page writes nothing (sink-fs.js).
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
            if (page.says === "Still reading request history") {
              // In Node the empty temp folder answers on the next turn. The photo's file system holds it.
              view.render(quiet());
              assert.ok(view.results.waiting, "start the query before the photo clock advances");
            }
            await settle();
            world.rounds++;
            for (const tick of world.ticks) tick(cx);
            await settle();
            page.later?.(cx);
            await settle();
            const one = view.render(quiet());
            assert.ok(one);
            assert.doesNotMatch(text(one), /\b(?:undefined|NaN|Invalid Date)\b|�/u, `${id}: ${name}: ${page.says}`);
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
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); // A page can still be writing its last file there.
  }
  assert.deepEqual(failed, []);
  assert.deepEqual([...new Set(loose)], [], LOOSE);
});

// A file of `shared/` as kitchen-sink.mjs has it, with the made-up Herdr in the real one's place.
function withMadeUp(name) {
  const world = new URL("./tc-parts/sink-world.js", import.meta.url).href,
    file = new URL(`../shared/${name}`, import.meta.url),
    code = readFileSync(file, "utf8")
      .replaceAll('from "herdr"', `from "${world}"`)
      .replaceAll("globalThis.tcLists", "globalThis.sinkLists")
      .replace(/from "(\.[^"]+)"/g, (_all, path) => `from "${new URL(path, file).href}"`);
  return import(`data:text/javascript,${encodeURIComponent(code)}`);
}

// Herdr cut the opening of a full page off, since each look at a session compared all of them.
test("a made-up page's sessions are kept for it, and each page has its own", async () => {
  const made = await import("./tc-parts/sink-world.js"),
    { terminals } = await withMadeUp("lists.js"),
    pageOf = (address) => made.worldOf({ terminals: [{ address, labels: {} }] }),
    seen = [];
  try {
    for (const one of [pageOf("t1"), pageOf("t2")]) {
      made.enter(one);
      one.terminals = null; // Asked for again it would fail.
      seen.push(terminals()[0].address, terminals()[0].address);
    }
  } finally {
    made.enter(made.base);
    delete globalThis.sinkLists;
  }
  assert.deepEqual(seen, ["t1", "t1", "t2", "t2"]);
});

// The kitchen sink swaps these words for real time as it copies motion.js, so there they have to be.
test("how long a draw has gone on is told by real time on a made-up page", () => {
  const code = readFileSync(new URL("../shared/motion.js", import.meta.url), "utf8");
  for (const words of DRAWS_FOR) assert.equal(code.split(words).length, 2, words);
});

// One copy of each shared value serves every real panel, and those run in the same engine as the kitchen sink.
test("what a made-up page reads is its own, and no real panel gets it", async () => {
  const made = await import("./tc-parts/sink-world.js"),
    { read } = await withMadeUp("one-read.js"),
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

test("a made-up page keeps only timers it can reach and runs them when due", async () => {
  const made = await import("./tc-parts/sink-world.js"),
    page = made.worldOf(),
    close = made.openWorld(page),
    cx = made.quiet({}, page);
  try {
    const reads = [];
    cx.timer.every(30_000, () => reads.push("folder"));
    assert.equal(page.ticks.length, 0, "the page closes before its first folder check");
    const timer = cx.timer.every(4000, () => reads.push(page.rounds));
    for (page.rounds = 1; page.rounds <= 6; page.rounds++) {
      if (page.rounds === 5) timer.cancel();
      for (const tick of page.ticks) tick(cx);
    }
    assert.deepEqual(reads, [2, 4]);
  } finally {
    close();
  }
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

test("a small digit with a row too faint to see is one line as tall as it is, and two lines stay two", () => {
  const digit = leaf(
      0,
      "words",
      "2",
      [
        [4, 2, 5, 3],
        [4, 6, 5, 4],
      ],
      { size: 10.5 },
    ),
    two = leaf(1, "words", "Two lines", [
      [20, 2, 20, 10],
      [20, 20, 20, 10],
    ]);
  ink(lit(50, 40, [digit, two]), [digit, two]);
  assert.deepEqual(
    digit.lines.map(({ top, bottom }) => [top, bottom]),
    [[2, 9]],
  );
  assert.equal(two.lines.length, 2);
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
    leaf(n + 1, "words", "HIK"[n / 2], [[16, y, 6, 10]], { row: [y] }),
  ];
  const leaves = [...row(0, 4, 4), ...row(2, 24, 24), ...row(4, 44, 46)];
  ink(lit(30, 60, leaves), leaves);
  assert.deepEqual(
    offLine(leaves).map(({ says }) => says),
    ["check.svg is 2.0px lower beside “K” than it is elsewhere"],
  );
});

test("an icon beside a capital that runs into a letter with a tail is measured too", () => {
  const row = (n, y, by) => [
    leaf(n, "icon", "mods/x/robot.svg", [[2, y + by, 10, 10]], { row: [y] }),
    leaf(
      n + 1,
      "words",
      "Agents",
      [
        [16, y, 9, 10],
        [25, y + 3, 6, 10],
      ],
      { row: [y] },
    ),
  ];
  const leaves = [...row(0, 4, 0), ...row(2, 24, 0), ...row(4, 44, 2)];
  ink(lit(40, 70, leaves), leaves);
  assert.equal(offLine(leaves).length, 1);
});

// Words with no line height of their own land a pixel high everywhere, so nothing said so while each icon was only held to itself.
test("an icon that fills its box and is a pixel low everywhere is found, and one whose shape is off its middle isn't", () => {
  const rows = (tall, by) =>
    ["H", "I", "K", "D"].flatMap((says, i) => [
      leaf(2 * i, "icon", "mods/x/fox.svg", [[2, 4 + i * 20 + by, 10, tall]], { row: [i] }),
      leaf(2 * i + 1, "words", says, [[16, 4 + i * 20 + (tall - 10) / 2, 6, 10]], { row: [i] }),
    ]);
  const at = (leaves) => (ink(lit(30, 90, leaves), leaves), offLine(leaves).map(({ says }) => says));
  assert.deepEqual(at(rows(14, 1)), ["fox.svg is 1.0px lower beside “H” than their middle, and in 3 more places"]);
  assert.deepEqual(at(rows(14, 0)), []);
  const figure = rows(14, 2).map((one) => ({ ...one, says: one.says.replace("x/fox", "x/animal-fox-calls") }));
  assert.deepEqual(at(figure), [], "a figure stands on a line of its own");
  assert.deepEqual(at(rows(8, 1)), [], "one as low as this has a shape that is, like a bubble with its tail");
});

test("what's usual for an icon is told by different places, not by one that's drawn often", () => {
  const row = (n, says, by, { part = "p", size = 14 } = {}) => [
    leaf(n, "icon", "mods/x/bell.svg", [[2, 2 + n * 8 + by, 10, 10]], { part, row: [n] }),
    leaf(n + 1, "words", says, [[16, 2 + n * 8, 6, 10]], { part, size, row: [n] }),
  ];
  const at = (leaves) => (
      ink(lit(30, 200, leaves), leaves),
      offLine(leaves).map(({ part, says }) => `${part}: ${says}`)
    ),
    right = [...row(0, "H", 0), ...row(2, "I", 0), ...row(4, "K", 0)],
    many = [6, 8, 10, 12, 14].flatMap((n) => row(n, "D", 1, { part: `page ${n}` }));
  assert.deepEqual(
    at([...right, ...many]),
    ["page 6: bell.svg is 1.0px lower beside “D” than it is elsewhere, and in 4 more places"],
    "a card's mistake on five pages is no rule, and is one mistake",
  );
  assert.deepEqual(
    at([...right, ...row(6, "D", 1, { part: "small", size: 13 })]),
    ["small: bell.svg is 1.0px lower beside “D” than it is elsewhere"],
    "too few of that size",
  );
  const low = [6, 8, 10, 12].flatMap((n) => row(n, "DBEP"[n / 2 - 3], 1, { part: "low" }));
  assert.equal(at([...right, ...low]).length, 1, "what's right in a few places can be in the others");
});

// Text drawn as blocks of 8px, `at` how far down each of its lines is and `x` how far in.
const line = (n, says, at, { x = 2, wide = 30, ...more } = {}) =>
  leaf(
    n,
    "words",
    says,
    [at].flat().map((y, i) => [x, y, [wide].flat()[i] ?? wide, 8]),
    { size: 13, within: [n + 100, "column"], ...more },
  );
const found = (finds, leaves, [width, height] = [120, 160]) => {
  ink(lit(width, height, leaves), leaves);
  return finds(leaves).map(({ says }) => says);
};

test("a line a few pixels further from the next is found, also where what's over it is in a box of its own", () => {
  // An agent's card before 67b3be66b: 23px between what it used and its share, and 27 to how full it is.
  const used = ["used", "column"],
    card = (last) => [
      line(0, "12:45pm to now", 2, { within: [1, "row", ...used] }),
      line(1, "$52", 2, { x: 60, within: [2, "row", ...used] }),
      line(2, "15% of today's use", 25, { within: [3, ...used] }),
      line(3, "Context 91% full", last),
    ];
  assert.deepEqual(found(uneven, card(52)), [
    "“Context 91% full” is 27px under the line over it, and “15% of today's use” 23px",
  ]);
  assert.deepEqual(found(uneven, card(48)), []);
  const all = (...at) => at.map((y, i) => line(i, `Line ${i}`, y));
  assert.deepEqual(found(uneven, all(2, 22, 46, 66)), ["“Line 2” is 24px under the line over it, and “Line 1” 20px"]);
  // A request on Home before it, under its title, each line broken by hand and a text of its own.
  const came = (...at) =>
    ["Stop the jump", "The nav keeps its shape", "so nothing jumps.", "It waits two seconds."].map((says, i) =>
      line(i, says, at[i]),
    );
  assert.deepEqual(found(uneven, came(2, 26, 46, 70)), [
    "“It waits two seconds.” is 24px under the line over it, and “so nothing jumps.” 20px",
  ]);
  assert.deepEqual(found(uneven, came(2, 26, 46, 66)), [], "a title may have more under it");
});

test("a gap that parts two groups isn't uneven, nor are a list's items, another size or two columns side by side", () => {
  const all = (...at) => at.map((y, i) => line(i, `Line ${i}`, y));
  assert.deepEqual(found(uneven, all(2, 22, 50, 70)), []);
  const code = [2, 22, 46, 66].map((y, i) => ({ ...line(i, `Line ${i}`, y), code: true }));
  assert.deepEqual(found(uneven, code), [], "code, whose last line the page's foot cuts");
  assert.deepEqual(
    found(uneven, [line(0, "One item of two lines", [2, 20]), line(1, "Two", 42), line(2, "Three", 64)]),
    [],
  );
  const question = [line(0, "Which date is on it once it", 2), line(1, "went out again?", 20), line(2, "tax", 42)];
  assert.deepEqual(found(uneven, question), [], "its own lines and whose it is");
  assert.deepEqual(found(uneven, [line(0, "Title", 2, { size: 15 }), line(1, "One", 26), line(2, "Two", 46)]), []);
  const beside = (n, x, ...at) =>
    at.map((y, i) => line(n + i, `Line ${n + i}`, y, { x, within: [n + i, `side ${n}`, "both"] }));
  assert.deepEqual(found(uneven, [...beside(0, 2, 2, 22, 42), ...beside(3, 60, 2, 26, 50)]), []);
});

test("closed lines that fold stand as far from each other, however wide that is", () => {
  // Reads under Decided before 299f2ed4: 38px, where the others stand 30 apart.
  const row = (n, says, y) => [
      leaf(n, "icon", "mods/tc-docs/chevron-right.svg", [[2 + ((n / 2) % 2), y, 5, 8]], { row: [y] }), // A pixel off, as the photo has it.
      line(n + 1, says, y, { x: 23 }),
    ],
    all = (...at) => at.flatMap((y, i) => row(2 * i, ["Picks", "Decided", "Reads"][i], y));
  assert.deepEqual(found(folds, all(2, 32, 70)), [
    "“Reads” is 38px under the line that folds over it, and “Decided” 30px",
  ]);
  assert.deepEqual(found(folds, all(2, 32, 62)), []);
  assert.deepEqual(found(folds, all(2, 32, 100)), [], "one far off is in another group");
  assert.deepEqual(found(folds, [...all(2, 32, 70), line(6, "A row", 52, { x: 16 })]), [], "with a row between them");
});

test("Markdown that shows is found, and not where it's drawn or in code", () => {
  const says = (words, more) => found(signs, [line(0, words, 2, more)]).length;
  assert.deepEqual(found(signs, [line(0, "- Two stoves", 2)]), ["“- Two stoves” shows the signs of its Markdown"]);
  assert.equal(says("**Rain jackets** for all"), 1);
  assert.deepEqual(
    [says("- Two", { prose: true }), says("- Two", { code: true }), says("8 - 2, or 2 * 4"), says("+ 3 more")],
    [0, 0, 0, 0],
  );
});

test("what a page has to have in sight is missed when it isn't, or when it isn't at the foot", () => {
  const page = { part: "p", tall: 160 },
    top = line(0, "Title", 2),
    bar = (y) => leaf(1, "icon", "mods/x/bubble.svg", [[40, y, 10, 10]]),
    says = (wants, ...leaves) => found((all) => unseen(all, [{ ...page, ...wants }]), leaves);
  assert.deepEqual(says({ shows: "The help pages" }, top, line(1, "The help pages open", 40)), []);
  assert.deepEqual(says({ shows: "The help pages" }, top, line(1, "The help pages open", [])), [
    "“The help pages” isn't in sight",
  ]);
  assert.deepEqual(says({ foot: "bubble.svg" }, top, bar(130)), []);
  assert.deepEqual(says({ foot: "bubble.svg" }, top, bar(60)), ["bubble.svg isn't at the foot"]);
  assert.deepEqual(says({ foot: "bubble.svg" }, top), ["bubble.svg isn't at the foot"]);
});

test("a word alone on the last line is found, and not two of them, a long text's or a page's own paragraph", () => {
  const wraps = (says, wide, more) =>
    found(alone, [
      line(
        0,
        says,
        wide.map((_, i) => 2 + 19 * i),
        { wide, ...more },
      ),
    ]);
  assert.deepEqual(wraps("The push to main has failed", [100, 24]), [
    "“failed” is alone on the last line of “The push to main has failed”",
  ]);
  assert.deepEqual(wraps("The push to main has just failed", [90, 46]), []);
  assert.deepEqual(wraps("Unbreakable", [100, 20]), []);
  assert.deepEqual(
    wraps("One text that goes on for four whole lines and then it ends here", [100, 100, 100, 100, 18]),
    [],
  );
  assert.deepEqual(wraps("The push to main has failed", [100, 24], { prose: true }), []);
  assert.deepEqual(wraps("the same, as a few words", [100, 24], { part: "colors: Trouble" }), []);
});

test("lines that nearly start or end on one edge are found", () => {
  assert.deepEqual(found(nearly, [line(0, "One", 2), line(1, "Two", 22, { x: 6 })]), [
    "“Two” starts 4px off the line over it, “One”",
  ]);
  assert.deepEqual(found(nearly, [line(0, "One", 2), line(1, "Two", 22, { x: 4 }), line(2, "In", 42, { x: 16 })]), []);
  const text = { prose: true };
  assert.deepEqual(
    found(nearly, [line(0, "Why you have it", 2, text), line(1, "- One\n- Two", 22, { x: 6, ...text })]),
    [],
    "a list, whose bullet stands beside the text's edge",
  );
  const row = (n, y, x) => [
    line(n, `Name ${n}`, y, { within: [n, `row ${n}`, "list"] }),
    line(n + 1, `${n}`, y, { x, wide: 10, within: [n + 1, `row ${n}`, "list"] }),
  ];
  assert.deepEqual(found(nearly, [...row(0, 2, 80), ...row(2, 22, 84)]), [
    "“Name 2” ends 4px off the line over it, “Name 0”",
  ]);
  assert.deepEqual(found(nearly, [...row(0, 2, 80), ...row(2, 22, 80)]), []);
  assert.deepEqual(found(nearly, [...row(0, 2, 40), ...row(2, 22, 44)]), [], "a count right after its name");
  const week = (n, y, x, wide) => [
    line(n, "1", y, { within: [n, `row ${n}`, "list"], wide: 8 }),
    line(n + 1, "7", y, { x, wide, within: [n + 1, `row ${n}`, "list"] }),
  ];
  assert.deepEqual(found(nearly, [...week(0, 2, 83, 8), ...week(2, 22, 79, 16)]), [], "in the middle of a column");
  const middle = [line(0, "Nothing here", 2, { x: 10, wide: 100 }), line(1, "Ask for one", 22, { x: 14, wide: 92 })];
  assert.deepEqual(found(nearly, middle), [], "two lines in the middle");
  const button = [
    leaf(0, "icon", "mods/x/check.svg", [[2, 2, 10, 8]]),
    line(1, "nav-flicker", 2, { x: 16 }),
    line(2, "Go to", 22, { x: 12 }),
  ];
  assert.deepEqual(found(nearly, button), [], "a name after its icon, and a button's words");
  const under = [button[0], button[1], line(2, "What it does", 22, { x: 20 })];
  assert.equal(found(nearly, under).length, 1, "what's under it starts further in, which no icon explains");
});

test("a pixel that only looks like a line of its own is none", () => {
  const says = "Push to main",
    push = leaf(0, "words", says, [
      [2, 2, 70, 8],
      [2, 24, 1, 1],
    ]);
  assert.deepEqual(found(alone, [push]), []);
});

test("words under what floats over a page aren't over each other, nor is code in its colors", () => {
  const pair = (a, b) =>
    overlaps([
      {
        a: { kind: "words", says: "Send it", ink: {}, ...a },
        b: { kind: "words", says: "Draft", ink: {}, ...b },
        px: 40,
      },
    ]).length;
  assert.equal(pair({ page: true, floats: null }, { page: true, floats: null }), 1);
  assert.equal(pair({ page: true, floats: 7 }, { page: true, floats: null }), 0);
  assert.equal(pair({ page: true, floats: 7 }, { page: true, floats: 7 }), 1, "both in one menu");
  assert.equal(pair({ floats: 7 }, { floats: null }), 1, "a part floats over nothing");
  const over = (says) => pair({ kind: "icon", says: `mods/tc-docs/${says}` }, {});
  assert.deepEqual([over("land-view-night.png"), over("check.svg")], [0, 1], "a step's name is in front of the hills");
  assert.equal(pair({ prose: true, says: "It waits." }, { says: "11:10pm" }), 1, "a time that runs into a doc's words");
  const block = (says) => [
    leaf(0, "words", says, [[2, 4, 40, 10]], { prose: true }),
    leaf(1, "words", "const", [[39, 4, 12, 10]]),
  ];
  const overIn = (leaves) => overlaps(ink(lit(60, 20, leaves), leaves)).length;
  assert.deepEqual(
    [overIn(block("```\nconst to = 2;\n```")), overIn(block("It waits."))],
    [0, 1],
    "code in its colors",
  );
});

test("an icon a few far pixels were taken for is measured without them", () => {
  const icon = (more) => leaf(0, "icon", "mods/x/plane.svg", [[4, 4, 10, 10], ...more], { row: ["one"] }),
    count = leaf(1, "words", "1", [[20, 5, 4, 8]], { row: ["one"], size: 13 });
  assert.deepEqual(found(offLine, [icon([]), count]), []);
  const far = [icon([[4, 140, 2, 2]]), count];
  assert.deepEqual(found(offLine, far), []);
  assert.deepEqual(far[0].ink.bottom, 14);
  const under = [icon([[4, 140, 2, 2]]), leaf(1, "words", "11:10pm", [[12, 4, 20, 10]])];
  assert.equal(overlaps(ink(lit(60, 160, under), under)).length, 1, "and what it lies over is still found");
});

test("two that only seem to mix where neither stands aren't over each other", () => {
  const leaves = [leaf(0, "words", "Up here", [[2, 2, 20, 8]]), leaf(1, "words", "Down there", [[2, 60, 20, 8]])],
    photos = lit(60, 80, leaves),
    put = (code, x, y) => {
      for (const [photo, { data }] of photos.entries())
        for (let light = 0; light < 3; light++)
          if ((code >> (3 * photo + light)) & 1) data[(y * 60 + x) * 4 + light] = 255;
    };
  for (let i = 0; i < 9; i++) {
    const [x, y] = [40 + (i % 2) * 3, 14 + Math.floor(i / 2) * 5];
    put(CODES[0], x, y);
    put(CODES[1], x, y + 2);
    put(CODES[0] | CODES[1], x, y + 1);
  }
  assert.deepEqual(overlaps(ink(photos, leaves)), []);
});

test("an icon that's only seen far from its own middle has no place, and stops nothing", () => {
  const leaves = [
    leaf(0, "icon", "mods/x/plane.svg", [
      [100, 2, 12, 5],
      [2, 150, 12, 4],
    ]),
    leaf(1, "words", "11:10pm", [[109, 2, 20, 4]]),
  ];
  assert.deepEqual(overlaps(ink(lit(140, 160, leaves), leaves)), []);
  assert.deepEqual(offLine(leaves), []);
});

test("a button on a picture is found, and what plays a video isn't", () => {
  const picture = leaf(0, "picture", "sky.svg", [
      [2, 2, 100, 10],
      [2, 40, 100, 10],
    ]),
    icon = (name, y) => leaf(1, "icon", `mods/x/${name}.svg`, [[80, y, 10, 10]]);
  assert.deepEqual(found(onPictures, [picture, icon("chevron-right", 20)]), ["chevron-right.svg lies on a picture"]);
  assert.deepEqual(found(onPictures, [picture, icon("chevron-right", 60)]), []);
  assert.deepEqual(found(onPictures, [picture, icon("play", 20)]), []);
});

test("one state or one session with two icons is found, and one name for two things isn't", () => {
  const one = (n, part, icon, says, more) => [
    leaf(n, "icon", `mods/x/${icon}.svg`, [[2, 2 + n * 12, 8, 8]], { part, row: [n], ...more }),
    leaf(n + 1, "words", says, [[14, 2 + n * 12, 20, 8]], { part, row: [n], ...more }),
  ];
  assert.deepEqual(found(twoLooks, [...one(0, "Home", "check", "Finished"), ...one(2, "Tabs", "rocket", "Finished")]), [
    "“Finished” has check in Home, and rocket in Tabs",
  ]);
  const session = (page, icon) => [
    ...one(0, "Home", "claude-14", "tax", { page }),
    ...one(2, "Tabs", icon, "tax", { page }),
  ];
  assert.equal(found(twoLooks, session(true, "opencode-14")).length, 1);
  assert.deepEqual(found(twoLooks, session(true, "claude-30")), [], "in another size");
  assert.deepEqual(found(twoLooks, session(true, "file-text")), [], "a doc of that name");
  assert.deepEqual(found(twoLooks, session(false, "opencode-14")), [], "parts have made-up sessions of their own");
});

test("a session's name under a question that wraps is no next sentence of it", () => {
  const asks = (last) => [
    line(0, "Which date goes on an invoice that came back", 2),
    line(1, "and went out again a week later?", 20),
    line(2, last, 42),
  ];
  assert.deepEqual(found(uneven, asks("Invoice export")), []);
  assert.equal(found(uneven, asks("It is the second date.")).length, 1);
});

test("where a capital runs on into a letter with a tail, there's no middle to go by", () => {
  const icon = leaf(0, "icon", "mods/x/bot.svg", [[2, 3, 10, 8]], { row: ["r"], size: 13 }),
    words = (gap) =>
      leaf(
        1,
        "words",
        "Agents",
        [
          [16, 3, 8, 9],
          [24 + gap, 5, 6, 10],
        ],
        { row: ["r"], size: 13 },
      );
  assert.deepEqual(found(offLine, [icon, words(1)]), []);
  assert.deepEqual(found(offLine, [icon, words(0)]), []);
});

test("the first photo keeps every measurement even when the reply exceeds Herdr's 1 MiB file limit", async () => {
  const file = "sink-out-7.json",
    files = new Map(),
    read = (name) => files.get(name),
    write = async (name, text) => {
      assert.ok(!files.has(file), "the reader sees the reply only after all of it is there");
      assert.ok(Buffer.byteLength(text) <= 2 ** 20, "Text file exceeds 1 MiB");
      files.set(name, Buffer.from(text).toString());
    };
  for (const reply of [
    { n: 7, dark: true },
    {
      n: 7,
      leaves: Array.from({ length: 6000 }, (_, n) => ({
        n,
        says: "mods/tc-side/turns-cars-3-head.svg",
        chain: Array(20).fill([n, null]),
      })),
    },
    { n: 7, says: "山".repeat(350_000) + "🌉".repeat(200_000) },
  ]) {
    files.clear();
    await writeReply(file, reply, write);
    assert.deepEqual(readReply(file, read), reply);
  }
});

test("what a page's own views draw has numbers of its own, kept over all five photos", async () => {
  const { cutOff, drawsSvg, ink: asked, inkOf, SPARE } = await loadMod("../parts/tc-parts/ink.js"),
    was = { ...asked },
    draws = (view, many) =>
      inkOf("page", view, () => {
        for (let i = 0; i < many; i++) drawsSvg("mods/tc-docs/check.svg");
      }),
    views = () => [...asked.views].map(([view, { first, leaves }]) => [view, first, leaves.length]);
  try {
    draws("one", 3);
    Object.assign(asked, { photo: 0, views: new Map(), next: 40, color() {} });
    draws("one", 3);
    draws("other", 2);
    draws("one", 3);
    assert.deepEqual(views(), [
      ["one", 40, 3],
      ["other", 43 + SPARE, 2],
    ]);
    assert.deepEqual([asked.leaves, asked.first], [was.leaves, was.first], "and the part round them goes on");
    assert.deepEqual(cutOff(), []);
    // Herdr ends a draw that takes too long there and then, with nothing after it run, not even a `finally`.
    Object.assign(asked, { views: new Map([["cut", { page: "page", first: 40, leaves: Array(30), isCut: true }]]) });
    asked.next = 40 + 30 + SPARE;
    draws("other", 2);
    assert.deepEqual(cutOff(), ["page"]);
    draws("cut", 50);
    assert.deepEqual(views(), [
      ["cut", 72 + 2 * SPARE, 50],
      ["other", 70 + SPARE, 2],
    ]);
    assert.deepEqual(cutOff(), [], "one that's whole before the first photo is taken");
    asked.views.get("cut").isCut = true;
    asked.photo = 2;
    draws("cut", 50);
    assert.deepEqual(cutOff(), ["page"], "its numbers aren't the same in every photo");
  } finally {
    Object.assign(asked, was);
  }
});

test("a redraw in the same photo keeps the first photo's numbers only for the same things in order", async () => {
  const { cutOff, drawsSvg, ink: asked, inkOf } = await loadMod("../parts/tc-parts/ink.js"),
    was = { ...asked },
    draw = (view, names) => inkOf("page", view, () => names.forEach((name) => drawsSvg(`mods/tc-docs/${name}.svg`)));
  try {
    const original = ["check", "copy"];
    for (const names of [original, original.toReversed(), ["check"], [...original, "x"]]) {
      Object.assign(asked, { photo: 0, views: new Map(), next: 40, color() {} });
      draw("row", original);
      draw("next", ["plus"]);
      assert.deepEqual(cutOff(), []);
      asked.photo = 1;
      draw("row", ["check"]);
      asked.views.get("row").isCut = true; // Herdr stopped after the first icon, before the shot.
      assert.deepEqual(cutOff(), ["page"]);
      draw("row", names);
      if (names === original) {
        assert.deepEqual(cutOff(), []);
        assert.equal(asked.views.get("row").first, 40);
        asked.photo = 2;
        draw("row", original.toReversed());
        assert.deepEqual(cutOff(), ["page"], "a later photo still has to match");
      } else assert.deepEqual(cutOff(), ["page"], "the five photos couldn't be read together");
    }
  } finally {
    Object.assign(asked, was);
  }
});

test("the hills' turning drawings take no number, and two things on one number are named", async () => {
  const { drawsIcon, drawsSvg, ink: asked } = await loadMod("../parts/tc-parts/ink.js"),
    was = { ...asked };
  try {
    for (const photo of [null, 0]) {
      const lit = [];
      Object.assign(asked, { photo, first: 0, leaves: [], boxes: null, color: (color) => lit.push(color) });
      drawsSvg("mods/tc-side/turns-cars-3-tail.svg");
      drawsIcon("mods/tc-side/turns-cars-3-head.svg");
      drawsSvg("mods/tc-docs/check.svg");
      assert.deepEqual(
        asked.leaves.map(({ says }) => says),
        ["mods/tc-docs/check.svg"],
      );
      if (photo === 0) assert.deepEqual(lit.slice(0, 2), ["#00000000", "#00000000"], "nor are they in the photos");
    }
  } finally {
    Object.assign(asked, was);
  }
  const leaves = [
    { n: 4, part: "sidebar: Lists", says: "Decided" },
    { n: 5, part: "sidebar: Lists", says: "Reads" },
    { n: 4 + CODES.length, part: "sidebar: Foot", says: "CPU" },
  ];
  assert.deepEqual(sharing(leaves), ["sidebar: Lists", "sidebar: Foot"]);
  assert.deepEqual(sharing(leaves.slice(0, 2)), []);
});

test("a view that has nothing at first has numbers of its own all the same", async () => {
  const { drawsSvg, ink: asked, inkOf, SPARE } = await loadMod("../parts/tc-parts/ink.js"),
    was = { ...asked },
    draws = (view, many) =>
      inkOf("page", view, () => {
        for (let i = 0; i < many; i++) drawsSvg("mods/tc-docs/check.svg");
      });
  try {
    Object.assign(asked, { photo: 0, views: new Map(), next: 40, color() {} });
    draws("empty", 0);
    draws("other", 2);
    draws("empty", 3);
    assert.deepEqual(
      [...asked.views.values()].map(({ first }) => first),
      [40, 40 + SPARE],
    );
  } finally {
    Object.assign(asked, was);
  }
});

test("a draw that's cut off has used the numbers it got to", async () => {
  const { drawsSvg, ink: asked, inkOf, SPARE } = await loadMod("../parts/tc-parts/ink.js"),
    was = { ...asked };
  try {
    Object.assign(asked, { photo: 0, views: new Map(), next: 40, color() {} });
    inkOf("page", "one", () => {
      drawsSvg("mods/tc-docs/check.svg");
      drawsSvg("mods/tc-docs/check.svg");
      assert.equal(asked.next, 42 + SPARE);
    });
  } finally {
    Object.assign(asked, was);
  }
});

test("what floats is known in the photos too, where nothing is filled", async () => {
  const { ink: asked, unlights } = await loadMod("../parts/tc-parts/ink.js"),
    was = { ...asked },
    ran = [],
    element = Object.fromEntries(
      ["absolute", "bg", "shadow_2xl"].map((name) => [
        name,
        function () {
          ran.push(name);
          return this;
        },
      ]),
    );
  unlights(element);
  try {
    Object.assign(asked, { photo: 0, leaves: [] });
    const menu = Object.create(element).absolute().bg("#111111");
    assert.deepEqual([menu.loose, menu.filled, ran], [true, true, ["absolute"]]);
    assert.equal(Object.create(element).shadow_2xl().raised, true);
  } finally {
    Object.assign(asked, was);
  }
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

test("the made-up docs have one of each kind, so none is on the Kitchen sink twice", async () => {
  const { KIND_DOCS } = await import("./tc-parts/made-up.js"),
    { KINDS, aboutOf } = await loadMod("tc-docs/about.js");
  assert.deepEqual(KIND_DOCS.map((doc) => aboutOf(doc).kind.id).sort(), KINDS.map(({ id }) => id).sort());
});
