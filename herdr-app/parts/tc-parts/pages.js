// Our whole pages on the kitchen sink, each made by its own panel out of made-up facts (made-up-week.js) and at a size of its own. A
// page's state is a line: what it shows, how big it is, what the made-up computer has, and what to do to the panel once it's open.

import Ask from "./ask/main.js";
import { quiet, world } from "./sink-world.js";
import Changes from "./changes/main.js";
import Docs from "./docs/main.js";
import Files from "./files/main.js";
import { keepDraft } from "./files/drafts.js";
import { LONG } from "./made-up.js";
import { BRANCH, FILE, LINK, NAMES, statements } from "./worst-day.js";
import { empty, first, heavy, modelReply, numbers, oneDay, things } from "./made-up-numbers.js";
import {
  CHANGED,
  CHANGED_A_LOT,
  FILES,
  HOME,
  BOARD_FILE,
  manyAsked,
  NOTHING,
  atWork,
  busy,
  calmDay,
  checkedOut,
  dayPage,
  gitOf,
  lines,
  manyDocs,
  everySection,
  manyPrs,
  newAsks,
  nothingWaits,
  numbered,
  recapped,
  withReport,
  sessions,
  staged,
  toDo,
  week,
  worked,
} from "./made-up-week.js";
import RightClick from "./menu/main.js";
import NoticeMod from "./notice/main.js";
import Pane from "./pane/main.js";
import Search from "./search/main.js";
import SessionHead from "./session/main.js";
import { anchorOf } from "./docs/comment-store.js";
import { parseDoc } from "./docs/docs.js";
import { questionsIn } from "./docs/questions.js";
import { markOpened, markRead } from "./docs/store.js";
import { NEEDS, TO_SEND, WORK } from "./shared/home-data.js";
import { addNotice } from "./shared/notices.js";
import { FRAME } from "./shared/frame.js";
import { TOP_ROW } from "./shared/folded.js";
import { SHADE } from "./shared/open-menu.js";
import { tell } from "./shared/tell.js";
import SheetSide from "./side/main.js";
import Tabs from "./tabs/main.js";

// `then(panel, cx)` runs right after the panel is made, and `later` once it has read what there is, for what a press would have done.
// With `side` the sidebar is there too, out of sight, since some of what a page shows is what that tells it.
const page = (
  says,
  Panel,
  [w, h],
  {
    world = {},
    options,
    then,
    later,
    before,
    side: beside,
    bg = "background",
    recolors = false,
    rests,
    shows,
    foot,
  } = {},
) => {
  let it = null;
  const one = {
    says,
    w,
    h,
    bg,
    rests, // How long that takes, where 20 ms isn't enough.
    shows, // The first words of something that has to be in sight.
    foot, // An icon that has to be at its foot, by its file.
    recolors, // What it did `later` is done again after a change of theme.
    world: () => week(typeof world === "function" ? world() : world),
    open: (cx) => {
      before?.();
      if (beside) one.beside = cx.new(SheetSide, { part: "lists" });
      return cx.new(
        class extends Panel {
          init(given, cx) {
            super.init(given, cx);
            it = this;
            then?.(this, cx);
          }
        },
        options,
      );
    },
    later: later && ((cx) => later(it, quiet(cx))),
  };
  return one;
};
const part = (name, pages) => ({ name, pages });

// ---- the sidebar

const lists = (says, size, more) => page(says, SheetSide, size, { bg: "sidebar", options: { part: "lists" }, ...more });
// Its lists begin under the row with the pages, as in the window, so its panel does too.
const side = (px) => ({
  layout: {
    id: "root",
    children: [
      { id: "sidebar", size: { px }, children: [{ id: "sidebar-top", size: { px: 46 } }, { id: "sidebar-lists" }] },
    ],
  },
});
const top = (px) => ({
  ...side(px),
  focused: { space: "shop", tab: "t-docs", pane: "p-docs", terminal: null, cwd: null, shown: null, agent: null },
  shared: { "tc.docs.unread": 2, "tc.agents.stuck": 1, "tc.activity.news": 1 },
});
const folded = (px) => ({
  ...side(px),
  shared: {
    "tc.side.picks": { from: Date.now() - 3_600_000, its: {} }, // The last hour's are picks, and the rest is under Decided.
    "tc.docs.reads": ["invoice-export", "releases"].map((task) => ({
      ...{ path: `${HOME}/docs/${task}/plan.md`, title: `About ${task}`, says: "One page wins.", minutes: 4 },
      ...{ pictures: 0, why: "", at: Date.now(), points: [] },
    })),
  },
});
// Each fold as it was left: every one open, or every one shut.
const opened = (px, isShut = false) => ({
  ...nothingWaits(),
  ...folded(px),
  localStorage: {
    "inbox.decided": String(!isShut),
    "reads.open": String(!isShut),
    ...Object.fromEntries(
      ["cloud", "reviews", "prs", "pushes", "folder", "activity"].map((id) => [`${id}.folded`, String(isShut)]),
    ),
  },
});
// Every other one is another by now, so none of its changes run together.
const packed = (what) => Array.from({ length: 56 }, (_, i) => (i % 2 ? `Thing ${i}` : `A ${what} thing, ${i}`));
const WAITS = { files: null, exec: () => undefined };
const SIDEBAR = {
  id: "sidebar",
  name: "Sidebar",
  parts: [
    part("Lists", [
      lists("A normal week", [430, 1000], { world: side(430) }),
      lists("As narrow as it goes", [268, 1000], { world: side(268) }),
      lists("Folded", [48, 1000], { world: side(48) }),
    ]),
    part("Lists, full and empty", [
      lists("Far more than fits, the longest names", [430, 1000], { world: { set: "heavy", ...side(430) } }),
      lists("Questions to go through", [430, 700], { world: () => ({ board: manyAsked(), ...side(430) }) }),
      lists("One session, no HQ", [268, 420], { world: { set: "few", ...NOTHING, ...side(268) } }),
      lists("None", [268, 420], { world: { set: [], ...NOTHING, ...side(268) } }),
      lists("Still reading", [268, 420], {
        world: { set: [], ...NOTHING, ...side(268), machines: [{ name: null, layout: "loading" }] },
      }),
      lists("Couldn't read HQ's board", [268, 420], {
        world: { set: "few", ...NOTHING, ...side(268), files: { [BOARD_FILE]: new Error("Access is denied.") } },
      }),
    ]),
    part("Lists, with lines that fold", [
      lists("Picks, Decided and Reads, all closed", [430, 1000], {
        world: () => ({ ...nothingWaits(), ...folded(430) }),
      }),
      lists("Decided and Reads open", [430, 1000], { world: () => opened(430) }),
      lists("Every section folded", [430, 700], { world: () => opened(430, true) }),
    ]),
    part("Lists, with a row in each section", [
      lists("Under the agents", [430, 960], {
        world: () => {
          const { clouds, ...more } = everySection(),
            { localStorage: kept, ...all } = opened(430);
          return {
            ...{ ...all, ...more },
            localStorage: { ...kept, "inbox.decided": "false", "reads.open": "false", cloud: JSON.stringify(clouds) },
          };
        },
        shows: "commits in", // Under Unpushed, over Activity.
      }),
    ]),
    part("Lists, with things to do that have nothing to pick", [
      lists("As wide as it starts", [430, 640], { world: () => ({ ...toDo(), ...side(430) }), shows: "Paste tonight" }),
      lists("As narrow as it goes", [268, 640], { world: () => ({ ...toDo(), ...side(268) }), shows: "Paste" }),
    ]),
    part("Lists, with the number of each one's pull request or ticket", [
      lists("As wide as it starts", [430, 1000], { world: () => ({ ...nothingWaits(), ...numbered(), ...side(430) }) }),
      lists("As narrow as it goes", [268, 1000], { world: () => ({ ...nothingWaits(), ...numbered(), ...side(268) }) }),
    ]),
    part("Lists, with many pull requests", [
      lists("24 of them, over Activity", [430, 1000], {
        world: () => ({ ...nothingWaits(), work: manyPrs(), ...side(430) }),
        shows: "The help pages open", // In Activity.
      }),
    ]),
    part("The pages' row", [
      page("Docs open, with something on three of them", SheetSide, [430, 50], {
        bg: "sidebar",
        options: { part: "top" },
        world: top(430),
      }),
      page("Narrow", SheetSide, [268, 50], { bg: "sidebar", options: { part: "top" }, world: top(268) }),
    ]),
    part("Foot", [
      page("As wide as it starts", SheetSide, [430, 44], {
        bg: "sidebar",
        options: { part: "foot" },
        world: side(430),
      }),
      page("Narrow", SheetSide, [268, 44], { bg: "sidebar", options: { part: "foot" }, world: side(268) }),
      page("Still reading CPU and RAM", SheetSide, [480, 44], {
        bg: "sidebar",
        options: { part: "foot" },
        world: { ...side(480), ...WAITS },
      }),
    ]),
  ],
};

// ---- the pages Docs has

const docs = (
  says,
  [w, h],
  { page = null, does = [], world, then, like = () => null, waited, tells, once, ...more } = {},
) =>
  page_(says, [w, h], {
    world: (given = typeof world === "function" ? world() : world) => ({
      focused: { space: "shop", tab: "t-docs", pane: "p-docs", terminal: null, cwd: null, shown: null, agent: null },
      ...given,
      shared: { ...(page && { "tc.docs.shows": { "p-docs": page } }), ...given?.shared }, // What the pane showed last.
      localStorage: {
        ...(page && { active: page }),
        ...given?.localStorage,
        // A skeleton is as large as what was there the last time, which is the page before it here.
        ...Object.fromEntries(
          ["home.shapes", "docs.shape"].flatMap((key) =>
            like()?.kept?.getItem(key) ? [[key, like().kept.getItem(key)]] : [],
          ),
        ),
      },
    }),
    then: (it, cx) => {
      it.docs = null; // Or it would have the last one's.
      Object.assign(it, { width: w, height: h });
      it.isIn("p-docs");
      // One still reading just opened, for as long as the photos take, or it would say it can't tell and have no skeleton again.
      if (world === WAITS) it.home.awake = Date.now() + 600_000;
      it.wait.start(cx, () => !it.docs && !it.error);
      then?.(it, cx);
    },
    later: (it, cx) => {
      if (waited) it.home.awake = 0; // It's been up for a while.
      tells?.(it);
      for (const command of does) it.runCommand(command, cx);
      once?.(it, cx);
    },
    ...more,
  });
const page_ = (says, size, more) => page(says, Docs, size, more);
const HOME_WEEK = docs("A normal week", [900, 900], { page: "home", side: true }),
  LIST = docs("By day", [640, 900], {}),
  NONE = { set: [], pages: {}, ...NOTHING },
  HQ_ONLY = () => ({ ...NONE, board: "# Board\n", set: sessions().filter((k) => k.labels["tc.agent"] === "hq") });
const HOMES = {
  id: "home-page",
  name: "Home and Agents",
  parts: [
    part("Home", [HOME_WEEK, docs("Still reading", [900, 900], { page: "home", world: WAITS, like: () => HOME_WEEK })]),
    part("Home and Agents on first open", [
      docs("First read, no saved sizes", [1040, 900], { page: "home", world: WAITS }),
      docs("Agents, waiting for the sidebar", [900, 520], { page: "agents", world: WAITS }),
    ]),
    // With few cards over it, so Today is on it too, and not only the first screen of it.
    part("Home, down to its foot", [
      docs("A busy day, two requests open", [900, 1140], {
        page: "home",
        side: true,
        world: { ...NONE, log: busy() },
        then: ({ home: { list } }) => {
          for (const id of ["working", "finished"]) list.hand.open(id, { all: true });
          for (const number of [4, 6]) list.turn(number, true);
        },
      }),
    ]),
    part("Home, with new requests of a few days", [
      docs("Each with its dot and when", [900, 300], {
        page: "home",
        side: true,
        world: () => ({
          ...{ ...NONE, log: newAsks() },
          localStorage: { "home.looked": JSON.stringify({ since: Date.now() - 8 * 86_400_000, at: Date.now() }) },
        }),
      }),
    ]),
    part("Home, with nothing waiting", [
      docs("You can go, three ideas, and what starts next", [900, 900], {
        page: "home",
        side: true,
        world: calmDay,
        then: ({ home: { list } }) => list.hand.open("next", { all: true }),
      }),
    ]),
    part("Home, narrow and empty", [
      docs("Narrow", [400, 900], { page: "home", side: true }),
      docs("A headline on two lines", [218, 354], { page: "home", side: true, world: () => ({ board: manyAsked() }) }),
      docs("Nothing yet", [620, 520], { page: "home", side: true, world: NONE }),
      docs("Only HQ", [620, 520], { page: "home", side: true, world: HQ_ONLY }),
    ]),
    part("Agents", [
      docs("Table", [900, 430], { page: "agents", side: true }), // Ends between two rows, or a cut one reads as empty.
      docs("Wider, far more than fits", [1060, 520], { page: "agents", side: true, world: { set: "heavy" } }),
      docs("Narrow", [390, 520], { page: "agents", side: true }),
    ]),
    part("Agents, with no local workers", [
      docs("None", [517, 260], { page: "agents", side: true, world: NONE }),
      docs("Only HQ", [517, 260], { page: "agents", side: true, world: HQ_ONLY }),
      docs("After work", [390, 400], {
        page: "agents",
        side: true,
        world: () => ({ ...HQ_ONLY(), log: worked(6, 1) }),
      }),
      docs("Three background jobs", [517, 400], {
        page: "agents",
        world: () => ({ ...HQ_ONLY(), log: worked(6, 1) }),
        tells: () => {
          const at = Date.now(),
            alone = ["fix-totals", "export-orders", "receipt-copy"].map((name) => ({ name, project: "shop" }));
          tell(NEEDS, { at, items: [], open: 0, older: 0, alone });
          tell(WORK, { at, agents: [], loose: [] });
        },
      }),
      docs("Couldn't hear from the sidebar", [517, 260], {
        page: "agents",
        waited: true,
        world: { ...NONE, layout: { id: "root", children: [] } },
      }),
    ]),
  ],
};
// The command for it asks whichever page is up, which isn't this one.
const shows = (view) => (it) => it.activity.calendar.show(view);
const showsDay = (it) => {
  const { calendar } = it.activity;
  calendar.show("week");
  calendar.opened = calendar.week().days[1].day;
  calendar.work();
};
const daysBack = (days) => (it, cx) => it.activity.goDay(Date.now() - days * 86_400_000, cx),
  picksDay = (it, cx) => {
    daysBack(3)(it, cx);
    it.activity.calendar.dates.setOpen(true, cx);
  };
const opensReport = (it, cx) => {
  daysBack(1)(it, cx);
  it.activity.open("r1", true);
  cx.notify();
};
const PLAN = "~/docs/nav-flicker/plan.md";
// Today's front page, as it is at a part of the day, with so many at work.
const front = (says, size, at, { isQuiet = false, many = 0 } = {}) =>
  docs(says, size, {
    tells: () => tell(WORK, { at: Date.now(), agents: atWork(many), loose: [] }),
    world: { pages: dayPage(isQuiet) },
    does: ["open=~/docs/today/plan.md", `today=${at}`],
    rests: 250,
  });
// What the sidebar tells for the walk: a question that no doc asks, with `picked` its answer so far, and the plan's two.
const walks =
  (picked = null) =>
  ({ docs }) => {
    const doc = docs.find(({ path }) => path.endsWith("nav-flicker/plan.md")).key,
      id = "question 42",
      title = "Save the rule?",
      options = [
        { letter: "a", name: "Yes", why: "It has come up three times.", recommended: true },
        { letter: "b", name: "No", why: "It's one more thing to keep.", recommended: false },
      ];
    const ask = (more) => ({ doc: null, key: null, path: null, pick: null, note: "", ...more });
    tell(NEEDS, {
      at: Date.now(),
      items: [
        { id, kind: "question", number: "42", title, from: "HQ", answer: { options, picked, note: "", to: "HQ" } },
      ],
    });
    tell(TO_SEND, {
      at: Date.now(),
      asks: [
        ask({ id, number: "42", title }),
        ...questionsIn(docs.find(({ key }) => key === doc)).map(({ key, id: number, title }) =>
          ask({ id: `question ${number}`, doc, key, number, title, picture: true }),
        ),
      ],
    });
  };
// With words selected in the open doc, and with a picture of it enlarged: what the pointer would have done.
const selects = (words) => (it) => {
    const doc = it.doc();
    Object.assign(it, {
      pane: { x: 0, y: 0 },
      picked: {
        ...{ doc, hash: doc.hash, over: false, at: { x: 300, y: 260 }, y: 0 },
        parts: new Map([[doc.blocks.findIndex(({ text }) => text?.includes(words)) + 1, words]]),
        olds: new Set(),
      },
    });
  },
  enlarges = (it) =>
    it.openImage({
      path: "mods/tc-docs/light-needs-dark.png",
      size: { width: 1600, height: 900 },
      alt: "The light while something needs you",
    });
// A picture with comments on three spots, each answered, and the last answer unread. `large` enlarges it and `opens` keeps one's card up.
const LONG_ANSWER = Array.from(
    { length: 6 },
    (_, i) =>
      `${i + 1}. It says the step it's on, then what it last said, cut at the end of the line so nothing under it moves.`,
  ).join("\n\n"),
  PICTURED = "pictured/plan.md",
  pinTalk = ({ large = false, opens = null, writes = false, changes = false, many = false } = {}) => {
    const text = `# How it looks\n\nVerdict: good, nothing for you\n\n![The light](light.png)\n\nIt fades in once.\n`,
      key = `~/docs/${PICTURED}`,
      index = 0,
      on = (x, y) => ({
        ...anchorOf({ key, ...parseDoc("plan.md", text) }, index),
        spot: { x, y, of: [1600, 900], src: "light.png" },
      }),
      size = { width: 1600, height: 900 },
      at = Date.now() - 3_600_000,
      by = { address: null, name: "Nav flicker", app: null };
    const said = [
      ["The glow starts too early", "It now waits for the second frame.", 500, 300],
      ["Can this part say what it waits for? It's most of the screen and says nothing", LONG_ANSWER, 800, 560],
      ["Too dark", "Left as it is, since that's the theme's own color.", 1380, 700],
      ...(many ? [["Say when it ends", "It ends with the press.", 300, 700]] : []),
    ];
    return {
      world: {
        pages: { [PICTURED]: [text, 1] },
        shared: {
          "tc.docs.comments": {
            [key]: {
              list: said.map(([text, , x, y], i) => ({ id: `talk-${i}`, on: on(x, y), text, at, sent: at })),
              drafts: [],
            },
          },
          "tc.docs.threads": Object.fromEntries(
            said.map(([, text], i) => [
              `talk-${i}`,
              { replies: [{ at: at + 60_000, by, text }], seen: many || i < 2 ? 1 : 0 },
            ]),
          ),
        },
      },
      does: [`open=${key}`],
      tells: (it) => {
        it.imageOf = () => ({ path: "mods/tc-docs/light-needs-dark.png", size });
        it.images.set(`${key}|light.png`, { path: "mods/tc-docs/light-needs-dark.png", size, reading: false });
      },
      once: (it, cx) => {
        const doc = it.doc();
        if (large) it.enlarge(doc);
        if (opens === null) return;
        it.pinCards.press(`${large ? "pin" : "small-pin"}-talk-${opens}`, `talk-${opens}`, cx);
        if (writes) it.pinCards.opens(() => it.comments.reply(doc, `talk-${opens}`), cx);
        if (changes) it.pinCards.opens(() => it.comments.edit(doc, `talk-${opens}`), cx);
      },
      rests: 250,
    };
  };
// The reader remembers previous versions by path, even across pages drawn on the same sheet.
function changedDoc(folder, before, now, ready) {
  const file = `${folder}/plan.md`,
    key = `~/docs/${file}`;
  return {
    world: { pages: { [file]: [now, 5] } },
    then: (it) => {
      const doc = { key, path: key, ...parseDoc("plan.md", before) };
      markOpened(doc);
      markRead(doc);
      ready?.(it);
    },
    does: [`open=${key}`],
    rests: 250,
  };
}
const trip = (bullets) =>
  `# What to pack\n\nVerdict: good, nothing for you\n\nIt rains there in May.\n\n${bullets.map((one) => `- ${one}\n`).join("")}\nThe rest is in the car.\n`;
const ferry = (later) =>
  [
    "# Crossing the bay",
    later ? "### Getting to the pier" : "### Directions",
    "Take the road past the station.",
    ...(later ? ["Check the weather.", "Pack a raincoat."] : []),
    later ? "## Evening crossings" : "## High tide",
    "The ferry leaves at six. Bring a ticket and a map for the return trip.",
  ].join("\n\n");
const ASTRAY = `# Where the packing list went

Verdict: good, nothing for you

TL;DR:
- The [list](gone/list.md) moved, and [the plan](plan.md) stayed.

It was in [the old folder, with the maps and everything else we took along last May](../packing/list.md), and [this one](plan.md) says so.

- See [what we left at home](#left-at-home) first.
- Then [the weather](https://example.com/weather).
`;
const DOCS = {
  id: "docs-page",
  name: "Docs",
  parts: [
    part("List", [
      LIST,
      docs("Narrow", [390, 940], {}),
      /* Its last row shows whole, or a cut one reads as empty. */ docs("By kind", [640, 900], { does: ["view=kind"] }),
    ]),
    part("List, with where the work of each stands", [
      docs("By day", [640, 620], { world: () => staged() }),
      docs("By kind", [640, 620], { world: () => staged(), does: ["view=kind"] }),
      docs("Narrow", [390, 760], { world: () => staged() }),
    ]),
    part("List, full and waiting", [
      docs("Far more than fits", [640, 900], { world: { pages: manyDocs() } }),
      docs("Still reading", [390, 900], { world: WAITS, like: () => LIST }),
    ]),
    part("Searching the list", [
      docs("A search", [517, 340], { does: ["search=invoice"] }),
      docs("A search with no match", [517, 340], { does: ["search=zebra"] }),
    ]),
    part("List with nothing to show", [
      docs("None", [517, 260], { world: { pages: {} } }),
      docs("Couldn't read them", [517, 260], {
        world: { exec: () => ({ code: 16, stderr: "Access is denied." }) },
      }),
    ]),
    part("A doc", [
      docs("Two questions", [900, 900], { does: [`open=${PLAN}`] }),
      docs("One answered, and a comment", [900, 900], {
        does: [`open=${PLAN}`, "answer=20a", "comment=whole Does this also hold with no network?"],
      }),
    ]),
    part("A picture with comments on three spots", [
      docs("Each with the number of its row", [900, 900], pinTalk()),
      docs("Four, all answered and read", [640, 700], pinTalk({ many: true })),
    ]),
    part("The card at a pin", [
      docs("With a long answer", [900, 900], pinTalk({ opens: 1 })),
      docs("Replying in it", [640, 640], pinTalk({ opens: 0, writes: true })),
      docs("Enlarged", [900, 700], pinTalk({ large: true, opens: 1 })),
    ]),
    part("Changing your own comment at a pin", [
      docs("With a long answer", [900, 1250], pinTalk({ opens: 1, changes: true })),
    ]),
    part("Statements, full width and beside the folded sidebar", [
      docs("Six choices and forty pictures", [900, 1100], {
        world: { pages: { "statements/plan.md": [statements(), 1] } },
        does: ["open=~/docs/statements/plan.md"],
        shows: "Send only the statements",
      }),
      docs("An answer and a comment beside the folded sidebar", [272, 434], {
        world: { pages: { "statements/plan.md": [statements(), 1] } },
        does: ["open=~/docs/statements/plan.md", "answer=47a", "comment=whole Does this work offline?", "comment=add"],
        shows: "1 unsent comment",
      }),
    ]),
    part("A doc, short or with less in it", [
      docs("A short one", [640, 460], { does: ["open=~/docs/x/plan.md"], foot: "message-square.svg" }),
      docs(
        "Two bullets taken out",
        [640, 560],
        changedDoc(
          "trip",
          trip(["Boots", "**Rain jackets** for all", "Two stoves, from the shed", "A map"]),
          trip(["Boots", "A map"]),
        ),
      ),
      docs(
        "28 changes, some of them seen",
        [640, 560],
        changedDoc("trip-list", trip(packed("old")), trip(packed("new")), (it) => {
          // Those in sight have been seen, which takes someone at the computer.
          const all = it.seen.all.bind(it.seen);
          it.seen.all = (pieces, stop) => stop.at < 12 || all(pieces, stop);
        }),
      ),
    ]),
    part("Headings before and after a change", [
      docs("New paragraphs above a renamed heading", [390, 820], {
        ...changedDoc("ferry", ferry(false), ferry(true)),
        shows: "~~High tide~~", // The visible old heading is Markdown with a strike through it.
      }),
    ]),
    part("A doc with links that lead nowhere", [
      docs("In its words, a list and its TL;DR", [640, 560], {
        world: { pages: { "lost/plan.md": [ASTRAY, 5] } },
        does: ["open=~/docs/lost/plan.md"],
        rests: 1200,
      }),
    ]),
    part("Today, as a front page", [
      front("In the day", [900, 1040], "day", { many: 2 }),
      front("With twelve at work", [1060, 960], "day", { many: 12 }),
    ]),
    part("Today, as a front page late at night", [front("Narrow", [517, 1040], "night", { many: 3 })]),
    part("Today on a quiet day", [
      front("Nothing yet", [640, 560], "morning", { isQuiet: true }),
      front("Nothing yet, and two at work", [640, 620], "morning", { isQuiet: true, many: 2 }),
    ]),
    part("The walk through every question", [
      docs("One that's in no doc, picked", [900, 460], { tells: walks("a"), does: ["tour"] }),
      docs("One in its doc", [900, 700], { tells: walks(), does: ["tour", "tour=skip"], rests: 250 }),
      docs("Narrow, none picked", [390, 460], { tells: walks(), does: ["tour"] }),
      docs("With the sidebar folded and the window at its smallest", [218, 354], {
        tells: walks("a"),
        does: ["tour"],
        shows: "Send and next",
      }),
    ]),
    part("A doc, finding your way", [
      docs("Find", [640, 700], { does: [`open=${PLAN}`, "find=session"], rests: 250 }),
      docs("What's selected", [640, 460], {
        does: [`open=${PLAN}`],
        once: selects("A slow session shows the gray shape"),
      }),
      docs("A picture of it, enlarged", [640, 460], { does: [`open=${PLAN}`], once: enlarges }),
      docs("Its contents, on a narrow page", [390, 700], { does: [`open=${PLAN}`, "contents"] }),
    ]),
  ],
};
const ACTIVITY = {
  id: "activity-page",
  name: "Activity",
  not: {
    failed: "a log it can't read is one with nothing in it",
    full: "a day shows all it has",
  },
  parts: [
    part("Stories", [
      docs("A normal week", [640, 900], { page: "activity" }),
      docs("Narrow", [390, 900], { page: "activity" }),
      docs("Still reading", [517, 340], { page: "activity", world: WAITS }),
      docs("Nothing yet", [517, 340], { page: "activity", world: { ...NOTHING } }),
    ]),
    part("An open report", [
      docs("With code and a table", [640, 640], {
        page: "activity",
        rests: 250,
        world: withReport(),
        later: opensReport,
      }),
    ]),
    part("Another day, and the small month to pick one from", [
      docs("Yesterday", [640, 640], { page: "activity", rests: 250, world: { log: worked() }, later: daysBack(1) }),
      docs("The small month", [640, 640], { page: "activity", rests: 250, world: { log: worked() }, later: picksDay }),
      docs("Narrow", [390, 640], { page: "activity", rests: 250, world: { log: worked() }, later: picksDay }),
      docs("Nothing on it", [517, 340], {
        page: "activity",
        rests: 250,
        world: { log: worked() },
        later: daysBack(30),
      }),
    ]),
    part("A day with its recap", [
      docs("Yesterday", [1060, 900], { page: "activity", rests: 250, world: { log: recapped() }, later: daysBack(1) }),
      docs("Narrow", [390, 900], { page: "activity", rests: 250, world: { log: recapped() }, later: daysBack(1) }),
    ]),
    part("A week", [
      docs("Week", [1060, 900], { page: "activity", then: shows("week"), world: { log: worked() } }),
      docs("Narrow", [390, 800], { page: "activity", then: shows("week"), world: { log: worked() } }),
    ]),
    part("A week with a day open", [
      docs("Week", [1060, 900], { page: "activity", then: showsDay, world: { log: worked() } }),
      docs("Narrow", [390, 900], { page: "activity", then: showsDay, world: { log: worked() } }),
    ]),
    part("A week, far more than fits", [
      docs("Week", [1060, 1100], { page: "activity", then: showsDay, world: { log: worked(60) } }),
    ]),
    part("A month", [
      docs("Month", [1060, 900], { page: "activity", then: shows("month"), world: { log: worked() } }),
      docs("Narrow", [390, 640], { page: "activity", then: shows("month"), world: { log: worked() } }),
    ]),
  ],
};

// Both saved periods and the Models reply come from one fixed moment.
const kept = (make, now) => ({
    ...Object.fromEntries(
      [
        ["week", 7],
        ["month", 30],
      ].flatMap(([name, many]) => {
        const span = make(now, many),
          at = `${HOME}/.local/state/analytics/${name}`;
        return [
          [`${at}.json`, JSON.stringify(span)],
          [`${at}-things.json`, JSON.stringify(things(span))],
        ];
      }),
    ),
  }),
  analytics = (
    says,
    size,
    { make = numbers, exec: run = () => undefined, month = false, split = "who", models = false, later } = {},
  ) =>
    docs(says, size, {
      page: "analytics",
      world: () => {
        const now = Date.now();
        return {
          ...(make ? { files: kept(make, now) } : NOTHING),
          // Only its own program is never done. With the docs' listing unanswered too, every page after it waits for that.
          exec: (program, args) =>
            !args.includes("--page")
              ? {}
              : models
                ? { code: 0, stdout: JSON.stringify(modelReply(now, make)) }
                : run(program, args),
          localStorage: { "analytics.period": month ? "month" : "week", "analytics.split": split },
        };
      },
      then: (it, cx) => {
        if (models) it.analytics.view = "models";
        it.analytics.isSlow = true; // As after 400 ms.
        it.analytics.tick(cx, true);
      },
      rests: 250,
      ...(later && { later: (it, cx) => void it.analytics.pick(later, cx) }),
    });
const ANALYTICS = {
  id: "analytics-page",
  name: "Analytics",
  parts: [
    part("A week", [analytics("A normal week", [900, 1560])]),
    part("Narrow", [analytics("Narrow, beside a session and the side panel", [390, 2040])]),
    part("By project", [analytics("By project", [900, 700], { split: "project" })]),
    part("Models", [
      analytics("Models this week", [900, 830], { models: true }),
      analytics("By project, with unpriced calls", [390, 1800], { models: true, split: "project", make: heavy }),
      analytics("No model counts", [390, 400], { models: true, make: empty }),
    ]),
    part("A month", [analytics("A month", [900, 1560], { month: true })]),
    part("One thing's own time, with its dot picked", [
      analytics("One of them open", [900, 1560], { later: { day: 3, nth: 4 } }),
    ]),
    part("Less to go by", [analytics("The first days, with the usage still being read", [900, 1300], { make: first })]),
    part("An old count", [analytics("One day of usage, counted yesterday", [900, 700], { make: oneDay })]),
    part("Nothing to go by", [
      analytics("Nothing done, and no HQ", [900, 520], { make: empty }),
      analytics("Still reading, for the first time", [900, 520], { make: null }),
      analytics("Couldn't work them out", [900, 300], {
        make: null,
        exec: () => ({ code: 1, stderr: "The activity log couldn't be read: EACCES" }),
      }),
    ]),
    part("More than fits", [analytics("Far more than fits, the longest names", [900, 1560], { make: heavy })]),
  ],
};

// ---- Changes and Files

const shop = (changed, more) => ({
  git: gitOf(changed, more),
  files: checkedOut(),
  focused: {
    space: "shop",
    tab: "t-shell",
    pane: "p-shell",
    terminal: "sh",
    cwd: `${HOME}/Developer/shop`,
    shown: null,
    agent: null,
  },
});
const changes = (says, size, world, more) =>
  page(says, Changes, size, { world: { props: { bare: true }, ...world }, ...more });
const asList = { then: (it) => (it.looseView = "list") };
// The report on a pull request, which `opened` has up in place of the files. The words are set here, since git has no such pull request.
const REPORT = {
  pull: "https://github.com/ada/shop/pull/12",
  commit: "b".repeat(40),
  base: "a".repeat(40),
  what: "Shop is a small online store. A customer's invoice now takes a discount off once and rounds the total to the cent. Before, two discounts could each round it, so a bill was sometimes a cent off.",
  risk: {
    level: "medium",
    why: "An invoice sent before this can show another total when it's opened again. No test covers an invoice in a currency without cents.",
    guess: "Old invoices are worked out again each time they're opened.",
  },
  flow: {
    before: ["Take the discount off", "Round", "Add the tax", "Round"],
    after: ["Take the discount off", "Add the tax", "Round once"],
  },
  parts: [
    ["Take the discount off once", "The discount comes off the whole order, not off every line.", "high", 210, 34],
    ["Round once, at the end", "Everything before the last step keeps its fractions of a cent.", "medium", 96, 12],
    ["Wait for the sign-in", "The links stay hidden until the sign-in is checked.", "low", 74, 8],
  ].map(([title, says, risk, add, del], i) => ({
    ...{ title, says, risk, add, del },
    files: [{ path: `src/${["invoice", "skeleton", "nav"][i]}.js`, add, del }],
  })),
  left: [
    {
      why: "Generated code",
      ...{ add: 412, del: 380 },
      files: lines(9, (i) => ({ path: `src/made/part-${i}.js`, add: 46 - i, del: 42 })),
    },
  ],
};
// As long as a report's may be.
const LONG_SAYS =
  "Every kind of discount comes off the whole order once, before the tax, and never off each line, so a line with two of them no longer has a total that's off by one cent.";
const LONG_TITLE = "Take every kind of discount off exactly once";
// The session that writes one, stopped at a question of Claude Code's.
const WRITER_ASKS = {
  ...{ address: "t-report", state: "live", name: "report-12", agent: "claude-code", cwd: `${HOME}/Developer/shop` },
  ...{ status: "blocked", turn: 1, labels: {} },
};
const WRITER_LIMITED = {
  ...{ ...WRITER_ASKS, address: "t-limit", status: "error" },
  report: {
    app: "claude-code",
    state: "error",
    msg: "You've hit your 5-hour limit · resets 7pm (America/Los_Angeles)",
  },
};
const WRITER_FAILED = {
  ...WRITER_ASKS,
  address: "t-error",
  status: "error",
  report: { app: "claude-code", state: "error" },
};
const reported = (
  says,
  size,
  { report = REPORT, wrong = null, since = null, asked = null, opened = true, picks } = {},
) =>
  changes(
    says,
    size,
    { ...shop(CHANGED), terminals: [WRITER_ASKS, WRITER_LIMITED, WRITER_FAILED] },
    {
      rests: 250,
      later: (it, cx) =>
        cx.spawn(async (cx) => {
          while (!it.reader.page?.sections.size) await cx.sleep(10);
          it.refresh = () => {}; // It would ask GitHub for a pull request that isn't there, and wait.
          Object.assign(it.options, { compare: "pull", pull: REPORT.pull }); // The same object, since what's still being read is given up for another.
          it.reader.page.summary = { ...it.reader.page.summary, title: "Take the discount off once" };
          if (asked) it.reader.report.note(REPORT.pull, { at: Date.now() - 75_000, to: null, had: null, ...asked });
          it.reader.showReport({ text: "", to: null, base: null, report, since, wrong }, cx);
          if (opened) it.reader.openReport(true, cx);
          if (picks !== undefined) it.reader.report.pick(picks, cx);
        }),
    },
  );
const CHANGES = {
  id: "changes-page",
  name: "Changes",
  parts: [
    part("Reader", [changes("A branch", [640, 1000], shop(CHANGED)), changes("Narrow", [390, 1000], shop(CHANGED))]),
    part("List", [
      changes("One column", [420, 700], shop(CHANGED), asList),
      changes("Beside the diff, far more than fits", [1000, 700], shop(CHANGED_A_LOT, { branch: BRANCH }), asList),
    ]),
    part("Commenting on lines", [
      changes("Lines picked", [1000, 700], shop(CHANGED), {
        ...asList,
        later: (it) => {
          it.sel = { path: it.open, a: 3, b: 4, side: null };
        },
      }),
    ]),
    part("The report on a pull request", [
      reported("A normal one, with one part's files open", [700, 900], { picks: 0 }),
      reported("Narrow", [440, 1100]),
    ]),
    part("The report, full and behind", [
      reported("The longest words, eight parts, high risk", [700, 1100], {
        report: {
          ...REPORT,
          risk: { ...REPORT.risk, level: "high" },
          flow: undefined,
          parts: lines(8, (i) => ({
            ...REPORT.parts[i % 3],
            title: LONG_TITLE,
            says: LONG_SAYS,
            add: 4000 / i ** 2,
          })).map((one) => ({ ...one, add: Math.round(one.add) })),
        },
      }),
      reported("Commits came after it", [700, 900], { since: { commits: 2, parts: [1], fresh: ["src/tax.js"] } }),
    ]),
    part("Its press, over the files", [
      reported("One to open", [700, 460], { opened: false }),
      reported("None yet, narrow", [440, 460], { report: null, opened: false }),
      reported("Being written", [700, 460], { report: null, opened: false, asked: {} }),
      reported("A new one being written, with one to read meanwhile", [700, 460], { opened: false, asked: {} }),
    ]),
    part("Its press, when the session waits for you", [
      reported("With no report yet", [700, 460], { report: null, opened: false, asked: { to: "t-report" } }),
      reported("Narrow", [440, 460], { report: null, opened: false, asked: { to: "t-report" } }),
      reported("With one to read meanwhile", [700, 460], { opened: false, asked: { to: "t-report" } }),
      reported("The same, narrow", [440, 460], { opened: false, asked: { to: "t-report" } }),
      reported("In the one before", [700, 460], { asked: { to: "t-report" } }),
    ]),
    part("Its press, when the session stopped", [
      reported("At its usage limit", [700, 460], { report: null, opened: false, asked: { to: "t-limit" } }),
      reported("On an error", [700, 460], { report: null, opened: false, asked: { to: "t-error" } }),
    ]),
    part("Its press, when it went wrong", [
      reported("Couldn't start", [700, 460], {
        report: null,
        opened: false,
        asked: { why: "Claude Code isn't installed" },
      }),
      reported("Wrong, since it doesn't match git", [700, 460], {
        ...{ report: null, opened: false },
        wrong: "It doesn't cover src/tax.js",
      }),
      reported("A new one that couldn't start, in the one before", [700, 460], {
        since: { commits: 2, parts: [1], fresh: [] },
        asked: { why: "Claude Code isn't installed" },
      }),
    ]),
    part("With nothing to show", [
      changes("Still reading", [380, 300], WAITS),
      changes("No changes", [380, 300], shop({}, { commits: 0 })),
      changes("No repo", [380, 300], { exec: () => ({ code: 128, stderr: "fatal: not a git repository" }) }),
      changes("Git failed", [380, 300], {
        exec: (_program, args) =>
          args.includes("--show-toplevel") ? { stdout: "C:/x\n" } : { code: 128, stderr: "fatal: index file corrupt" },
      }),
    ]),
  ],
};
const files = (says, size, world, more) =>
  page(says, Files, size, { world: { props: { bare: true }, ...world }, ...more });
const opens = (path) => ({
  later: (it, cx) => {
    it.runCommand(`open=${path}`, cx);
  },
});
// A file with words typed in it: `from` is the file as it was when that began, and what's on disk is the made-up one.
const INVOICE = "src/invoice.js";
const typedIn = ({ from = (text) => text, to = null, path = INVOICE, both = false, opens = true } = {}) => ({
  later: (it, cx) => {
    const abs = `${HOME}/Developer/shop/${path}`,
      text = checkedOut()[abs];
    if (to) keepDraft(abs, from(text), to(text));
    if (opens) it.show({ path, editing: true, takes: true }, cx);
    if (both)
      cx.spawn(async (cx) => {
        while (!it.edit.now) await cx.sleep(20);
        it.edit.showBoth(cx);
      });
    cx.notify();
  },
});
const COLORED = `:root {
  --paper: #fafaf7;
  --ink: #1c1b19;
  --accent: oklch(63.7% 0.237 25.331);
  --line: rgb(0 0 0 / 12%);
}

#add {
  color: #333;
  background: linear-gradient(90deg, #ff5f6d, #ffc371 50%, #47cf73);
}
`;
const lineOf = (text, n) => text.split("\n")[n];
const without = (n) => (text) => text.split("\n").toSpliced(n, 1).join("\n"),
  adds = (n) => (text) =>
    text
      .split("\n")
      .toSpliced(n, 1, `${lineOf(text, n)} // Rounds down`)
      .join("\n");
// The card of a line, as if Git and the notes had said this.
const WROTE = {
  commit: {
    ...{ sha: "c".repeat(40), line: 4, path: "src/invoice.js", author: "Sam Lee", at: Date.now() - 26 * 3_600_000 },
    subject: "fix(invoice): the total rounds each line once (#41)",
  },
  by: "nav",
  ask: "The total on an invoice is a cent off now and then",
  doc: "docs/invoice/plan.md",
  why: "Each line was rounded and then the sum again, so a bill with many small lines came out a cent high.",
};
// What a press in the open file's code does, once that's read.
const inCode = (then, path = INVOICE) => ({
  later: (it, cx) => {
    it.show({ path }, cx);
    cx.spawn(async (cx) => {
      while (!it.code?.layout) await cx.sleep(20);
      then(it, cx);
      cx.notify();
    });
  },
});
const wroteLine = (line, said) =>
  inCode((it, cx) => it.who.card.open({ line, lit: true, draw: (t) => it.who.draw(t, it.file, said) }, cx));
const HISTORY = {
  note: "3 commits",
  rows: [
    "fix(invoice): the total rounds each line once (#41)",
    "feat(invoice): a line can have a discount",
    "start",
  ].map((subject, i) => ({
    key: `${i}`,
    sha: `${i}`.repeat(40),
    author: "Sam Lee",
    at: Date.now() - (i * 40 + 26) * 3_600_000,
    subject,
    path: "",
  })),
};
// A name with Ctrl held over it, as if this had been found.
const peekAt = (line, word, where, count) =>
  inCode((it, cx) => {
    const from = Math.max(0, it.code.code.raw(line).indexOf(word)),
      name = { word, line, from, to: from + word.length },
      uses = count === undefined ? null : { count },
      found = { name, path: INVOICE, code: it.code.code, uses, ...where };
    it.code.link = name;
    it.names.open(name, it.code, (t) => it.names.draw(t, found), cx);
  });
// What a check would have said of these lines, each as [line, the letters it's about, in plain words, whether it only warns].
const wrongAt = (all, then = () => {}) =>
  inCode((it, cx) => {
    const found = all.map(([line, word, says, isWarning = false, own = `${says}.`]) => {
      const words = it.code.code.raw(line),
        at = Math.max(0, words.indexOf(word));
      return {
        line,
        at,
        to: at + word.length,
        says,
        own,
        rule: "TS2554",
        by: "Type check",
        isWarning,
        words,
      };
    });
    it.problems.tick = () => {}; // Nothing is really checked here.
    it.problems.known.set(it.file.abs, {
      found,
      count: it.code.code.count,
      ran: [],
      failed: [],
      why: null,
      at: Date.now(),
    });
    then(it, cx);
  });
const USES = (() => {
  const files = [
    { path: INVOICE, uses: 0, hits: [{ line: 11, text: "export function rounded(amount) {", isMade: true }] },
    {
      path: "src/nav.js",
      hits: [
        { line: 2, text: 'import { rounded } from "./invoice.js";' },
        { line: 31, text: "  total.textContent = rounded(sum(rows));" },
      ],
    },
  ];
  return {
    ...{ count: 2, query: "rounded", whole: true, numberChars: 2 },
    rows: files.flatMap((group) => [{ group }, ...group.hits.map((hit) => ({ path: group.path, hit }))]),
  };
})();
const FILES_PAGE = {
  id: "files-page",
  name: "Files",
  not: { narrow: "each is as narrow as its panel gets" },
  parts: [
    part("Files", [
      files("The tree", [336, 560], shop(CHANGED)),
      files("A file", [336, 560], shop(CHANGED), { ...opens("src/invoice.js:5"), recolors: true }),
      files(
        "One full of colors",
        [336, 560],
        { ...shop(CHANGED), files: checkedOut({ "theme.css": COLORED }) },
        opens("theme.css"),
      ),
      files("Far more than fits", [336, 560], {
        ...shop(CHANGED),
        files: checkedOut({
          [`${FILE}.js`]: "",
          [`${FILE}.test.js`]: "",
          ...Object.fromEntries(lines(340, (i) => [`part-${i}.js`, ""])),
        }),
      }),
      files("Beside a page", [900, 560], shop(CHANGED), opens("README.md")),
    ]),
    part("A small edit", [
      files("Nothing typed yet", [336, 420], shop(CHANGED), typedIn()),
      files("Unsaved", [336, 420], shop(CHANGED), typedIn({ to: adds(4) })),
      files("Changed on disk too", [336, 420], shop(CHANGED), typedIn({ from: without(8), to: adds(4) })),
      files("Unsaved in a file you left", [336, 420], shop(CHANGED), typedIn({ to: adds(4), opens: false })),
    ]),
    part("Both versions", [
      files("In lines apart", [336, 420], shop(CHANGED), typedIn({ from: without(8), to: adds(4), both: true })),
      files("In the same line", [900, 420], shop(CHANGED), typedIn({ from: without(4), to: adds(4), both: true })),
    ]),
    part("Who wrote a line", [
      files("With what was asked for", [336, 560], shop(CHANGED), wroteLine(3, WROTE)),
      files(
        "Nobody noted who asked",
        [336, 560],
        shop(CHANGED),
        wroteLine(3, { ...WROTE, by: null, ask: null, doc: null }),
      ),
      files("In no commit yet", [336, 560], shop(CHANGED), wroteLine(3, { loose: true })),
      files("Near the foot", [336, 300], shop(CHANGED), wroteLine(5, WROTE)),
      files("A file's history", [900, 420], shop(CHANGED), {
        ...inCode((it, cx) => it.side.open({ ...it.history.list(it.file), load: async () => HISTORY }, cx)),
      }),
    ]),
    part("Where a name is defined", [
      files("From another line", [336, 420], shop(CHANGED), peekAt(5, "sum", { line: 10, at: 16 }, 3)),
      files("Still counting", [336, 420], shop(CHANGED), peekAt(5, "sum", { line: 10, at: 16 })),
      files(
        "Right where it is",
        [336, 420],
        shop(CHANGED),
        peekAt(10, "rounded", { line: 10, at: 16, isHere: true }, 1),
      ),
      files("One of several", [336, 420], shop(CHANGED), peekAt(5, "sum", { line: 10, at: 16, others: 3 }, 0)),
      files(
        "Its uses",
        [900, 420],
        shop(CHANGED),
        inCode((it, cx) => {
          it.code.pick({ start: 0, end: 0 });
          it.names.listUses({ name: { word: "rounded" }, asked: Promise.resolve(USES) }, cx, false);
        }),
      ),
    ]),
    part("Problems under a line", [
      files("One", [336, 420], shop(CHANGED), wrongAt([[5, "sum", "This needs 2 values, and gets 1"]])),
      files("A warning", [336, 420], shop(CHANGED), wrongAt([[5, "sum", "Nothing uses sum", true]])),
      files(
        "Long, and several on a line",
        [336, 420],
        shop(CHANGED),
        wrongAt([
          [5, "sum", "This has to be a list of the invoice's rows, each with an amount in cents, and it's undefined"],
          [5, "rows", "This needs 2 values, and gets 1"],
          [5, "discount", "Here discount can be undefined"],
          [5, "return", "Some ways through this give nothing back"],
          [5, "-", "This never runs"],
        ]),
      ),
      files(
        "Pressed, in the check's own words",
        [336, 420],
        shop(CHANGED),
        wrongAt(
          [[5, "sum", "This needs 2 values, and gets 1", false, "Expected 2 arguments, but got 1."]],
          (it, cx) => {
            const { found: all } = it.problems.said;
            it.problems.card.open({ line: 5, draw: (t) => it.problems.draw(t, all) }, cx);
          },
        ),
      ),
    ]),
    part("Finding in the open file", [
      files(
        "Found",
        [900, 300],
        shop(CHANGED),
        inCode((it, cx) => it.find.start(cx, "invoice")),
      ),
      files(
        "Found, in a narrow panel",
        [336, 300],
        shop(CHANGED),
        inCode((it, cx) => it.find.start(cx, "rows")),
      ),
      files(
        "Nothing found",
        [336, 300],
        shop(CHANGED),
        inCode((it, cx) => it.find.start(cx, "zebra")),
      ),
    ]),
    part("Finding a file", [
      files("The files opened last", [336, 420], shop(CHANGED), {
        later: (it, cx) => {
          it.recalls = [INVOICE, "index.html"].map((path) => ({ path, hits: [] }));
          cx.notify();
        },
      }),
      files("Go to file", [336, 420], shop(CHANGED), { later: (it, cx) => it.runCommand("quick-open=in", cx) }),
      files("Search", [336, 420], shop(CHANGED), { later: (it, cx) => it.runCommand("search=banner", cx) }),
      files("Search with no match", [336, 420], shop(CHANGED), {
        later: (it, cx) => it.runCommand("search=zebra", cx),
      }),
    ]),
    part("With nothing to show", [
      files("None", [336, 300], { ...shop({}), files: checkedOut({}) }),
      files("Still reading", [336, 300], WAITS),
      files("Couldn't read it", [336, 300], { exec: () => ({ code: 1, stderr: "Access is denied." }) }),
    ]),
  ],
};

// ---- Search, the tabs, notices, and what opens over a page

const search = (says, words, more = {}) =>
  page(says, Search, [517, 480], {
    bg: "popover",
    ...more,
    // Start a held search before the photo clock advances past the delay for bars.
    [more.world === WAITS ? "then" : "later"]: words && ((it, cx) => (it.input.set_value(words), it.asks(words, cx))),
  });
const tabs = (says, w, world, then) => page(says, Tabs, [w, FRAME + TOP_ROW], { bg: "sidebar", world, then });
const wide = (px) => ({ window: { width: px } });
const told = (notice) => () => void addNotice(notice);
// As the row of tabs opens it, which says which notice it's about.
const card = (says, notice, h) =>
  page(says, NoticeMod, [380, h], {
    world: { props: { overlay: "o", card: 1 } },
    before: () => {
      addNotice(notice);
      globalThis.tcNotices.card = { of: 1, id: "o", lit: false };
    },
  });
const FAILED = {
  title: "Couldn't send to nav-flicker",
  body: "It's back in its doc, with what you wrote.",
  level: "error",
};
const TOP = {
  id: "search-tabs",
  name: "Search, tabs and notices",
  parts: [
    part("Search", [
      search("As it opens"),
      search("A few letters", "in", { world: { set: "heavy", pages: manyDocs() } }),
      search("Some have only a part of it", "invoice zebra"),
      search("No match", "zebra"),
      search("Still reading request history", "zebra", { world: WAITS }),
      search("None open yet", null, { world: NONE }),
    ]),
    part("Tabs", [
      tabs("A normal week", 1040, wide(1040)),
      tabs("Few", 700, { set: "few", ...wide(700) }),
      tabs("Two more pinned, on one of them", 1040, () => {
        const world = wide(1040);
        return { ...world, shared: { "tc.tabs.pins": { ids: ["t-docs", "t-nav"] } } };
      }),
      tabs("Far more than fit", 700, { set: "heavy", ...wide(700) }),
      tabs("Something failed", 1040, { set: "few", ...wide(1040) }, told(FAILED)),
      tabs("Some news", 1040, { set: "few", ...wide(1040) }, told({ title: "Saved", body: "", level: "success" })),
      tabs(
        "A computer that needs a login",
        1040,
        { set: "few", ...wide(1040) },
        told({ title: "studio", body: "studio needs login; run hc machine login studio", level: "warning" }),
      ),
    ]),
    part("A notice in full", [
      card("Something failed", FAILED, 140),
      card(
        "The longest",
        {
          ...FAILED,
          body: `${NAMES.join(", ")}\n${LINK}\n${"The program said this, and then said it again. ".repeat(14)}`,
        },
        340,
      ),
    ]),
    part("Over a pane", [
      page("A session", Pane, [640, 36], { world: { props: { pane: "p-k2" } } }),
      page("A shell", Pane, [640, 36], { world: { props: { pane: "p-shell" } } }),
      page("Narrow", Pane, [260, 36], { world: { props: { pane: "p-k2" } } }),
      page("Zoomed, pointed at", Pane, [640, 36], {
        world: { props: { pane: "p-k2" } },
        then: (it) => {
          it.hovered = true;
          world.now.panes.find(({ pane }) => pane === "p-k2").zoomed = true;
        },
      }),
    ]),
    part("Over a session's window", [
      page("Needs you", SessionHead, [760, 48], {
        bg: "popover",
        side: true,
        world: { props: { terminal: "k2", overlay: "o" } },
      }),
      page("At work", SessionHead, [760, 48], {
        bg: "popover",
        side: true,
        world: { props: { terminal: "k3", overlay: "o" } },
      }),
    ]),
  ],
};
// With the room each has for its shadow (shared/open-menu.js), so one that ends too soon is seen here.
const ask = (says, props, h, world) =>
  page(says, Ask, [400 + 2 * SHADE.left, h + 2 * SHADE.bottom], { world: { props, ...world } });
const menu = (says, props, h) =>
  page(says, RightClick, [212 + SHADE.left + SHADE.right, h + SHADE.top + SHADE.bottom], {
    world: { props: { overlay: "o", ...props } },
  });
const OVER = {
  id: "over-page",
  name: "Questions and menus over a page",
  not: { failed: "what fails goes in a notice", narrow: "they have one width" },
  parts: [
    part("Before it closes", [
      ask("One at work", { close: "tab", id: "t-k8" }, 180),
      ask("A whole space", { close: "space", id: "shop" }, 250),
      ask("Far more than fits", { close: "space", id: "shop" }, 320, { set: "heavy" }),
      ask("Nothing in it", { close: "tab", id: "t-shell" }, 140),
    ]),
    part("Name", [
      ask("Empty", { title: "New space", command: { name: "space.new", args: {} } }, 150),
      ask("The longest", { title: "Rename tab", name: LONG, command: { name: "tab.rename", args: {} } }, 150),
    ]),
    part("Menu", [
      menu("New tab, still reading which agents there are", { tab: "new" }, 304),
      menu("A tab", { tab: "tab", target: { id: "t-k2" } }, 226),
      menu("A space", { tab: "space", target: { id: "shop", git: null } }, 110),
      menu("A page", { tab: "page", target: "docs" }, 220),
    ]),
  ],
};

export const SECTIONS = [SIDEBAR, HOMES, DOCS, ACTIVITY, ANALYTICS, CHANGES, FILES_PAGE, TOP, OVER].map((section) => ({
  ...section,
  alone: true,
  pages: true,
}));
