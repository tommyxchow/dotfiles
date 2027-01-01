// Your requests as a board on Home, and another list of work on it, drawn whole through Docs.
import "../../test/midday.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { findAll, host, icons, kids, loadMod, style, text, theme, windowOf } from "../../test/fake-host.mjs";
import { homePage, later } from "../../test/home-pages.mjs";
import { keepRows } from "../../test/kept-rows.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
const { NEEDS, WORK } = await loadMod("../shared/home-data.js");
const { day } = await loadMod("../shared/format.js");
const { columnsIn, BoardStrip, GAP, LEAST, MOST, PAD } = await loadMod("tc-docs/board-strip.js");
const { NAMES } = await loadMod("tc-docs/board-view.js");
const { cardsIn, linkOf, namedIn, pictureIn } = await loadMod("tc-docs/board-source.js");
const { needs_words } = (await loadMod("../shared/look.js")).dress(theme());

const HOUR = 3_600_000,
  CLEAR = { open: 0, older: 0, quiet: { kind: "clear", says: "Nothing needs you" }, items: [] };
const want = (number, stands, ago = 2 * HOUR, more = {}) => ({
  id: `ask-${number}`,
  number,
  stands,
  title: `Ask ${number}`,
  more: "",
  by: stands === "working" ? "worker" : "",
  links: [],
  asked: Date.now() - 9 * HOUR,
  at: Date.now() - ago,
  went: Date.now() - ago,
  ...more,
});
const LOOKED = { "home.looked": JSON.stringify({ since: Date.now() - HOUR, at: Date.now() }) },
  BOARD = { ...LOOKED, "home.asked": "board" };
// Half of a 4K screen with the sidebar open, as the page has it.
async function mod(list, { localStorage = BOARD, width = 1500, height = 1650, ...state } = {}) {
  const held = { list },
    page = await homePage({
      shared: {
        [NEEDS]: { at: Date.now(), ...CLEAR, atWork: ["worker", "hq"] },
        [WORK]: { at: Date.now(), agents: [], loose: [] },
      },
      localStorage,
      width,
      height,
      ...state,
    });
  Object.defineProperty(page.it.log, "asks", { get: () => held.list, set() {} });
  return { ...page, held };
}
const isCard = (n) => /^(asked-\d+|board-card-[^-]+)$/.test(n.elementId ?? ""),
  // Each column's name with its count, and its cards.
  headings = (page) =>
    findAll(page.at("section-asked"), (n) => /^board-name-/.test(n.elementId ?? "")).map((n) => text(n)),
  columns = (page) => headings(page).filter((name) => !/\D0$/.test(name)),
  cards = (page, id) =>
    findAll(page.at(`board-column-requests-${id}-box`) ?? page.at("section-asked"), isCard).map((n) => n.elementId);
// Each one a swipe of its own, since one that began up or down stays that way.
const wheel = (x, y, shift = false) => ({ delta: { x, y }, modifiers: { shift }, touch_phase: "started" });
// What folds has gone from its place once the page's timers have run.
const waited = (page) => {
  const due = [];
  page.cx.timer.after = (_ms, then) => due.push(then);
  return () => {
    for (let i = 0; i < 4; i++) for (const then of due.splice(0)) then(page.cx);
    page.draw();
  };
};

test("a narrower board tells its arrows when the new last column comes into sight", async () => {
  const page = await mod([want(1, "next"), want(2, "working"), want(3, "needs-you"), want(4, "answered")]),
    { strip } = page.it.board;
  page.draw();
  strip.step(1, page.cx);
  strip.moving = null;
  const dim = style(page.at("board-right"), "text_color");
  assert.ok(strip.atEnd);
  page.docs.width = 700;
  page.draw();
  assert.notEqual(style(page.at("board-right"), "text_color"), dim);
  const told = [];
  strip.views = new Map([
    ["board-strip", { entity: "strip" }],
    ["board-arrows", { entity: "arrows" }],
  ]);
  strip.step(1, { ...page.cx, notify: (id) => told.push(id) });
  assert.ok(strip.atEnd);
  assert.ok(told.includes("arrows"));
  strip.moving = null;
  assert.equal(style(page.at("board-right"), "text_color"), dim);
});

test("a board that ends inside the page fades where a column goes on past it, on the side that has more", async () => {
  const page = await mod([want(1, "next"), want(2, "working"), want(3, "needs-you"), want(4, "answered")]),
    { strip } = page.it.board,
    fades = () => ["left", "right"].filter((side) => page.at(`board-fades-${side}`));
  const step = (way) => {
    strip.step(way, page.cx);
    strip.moving = null;
    page.draw();
  };
  page.docs.width = 700;
  page.draw();
  assert.deepEqual(
    fades(),
    ["right"],
    "it opens at what needs you, in the middle, with a whole column at its left edge",
  );
  while (!strip.atStart) step(-1);
  assert.deepEqual(fades(), ["right"]);
  while (!strip.atEnd) step(1);
  assert.deepEqual(fades(), ["left"]);
  // An open card makes the board taller than its columns were counted, so the fade goes by the board and not by a height of its own.
  assert.equal(style(page.at("board-fades-left"), "bottom"), 0);
  // Dragged until 5px of a column are left, it's only over those, and not over the whole one after it.
  const { each } = page.it.board.lies,
    pressed = (x) => ({ position: { x }, pressed_button: "left" });
  strip.down(pressed(0), page.cx);
  strip.drags(pressed(strip.px - (each - 5)), page.cx);
  assert.equal(Math.round(strip.px), each - 5);
  page.draw();
  assert.equal(Math.round(style(page.at("board-fades-left"), "w")), 5);
});

test("a column is never too narrow to read nor wider than its words need, and the next one shows a little", () => {
  assert.deepEqual(columnsIn(1100, 40, 3), { fits: true, whole: 3, each: MOST }, "three have no reason to be wider");
  for (const [room, beyond] of [
    [1004, 40],
    [560, 0],
    [700, 12],
    [1300, 76],
  ]) {
    const { fits, whole, each } = columnsIn(room, beyond, 7);
    assert.equal(fits, false);
    assert.ok(each >= LEAST, `${each} in ${room}`);
    const peeks = room + beyond - whole * (each + GAP);
    assert.ok(peeks >= 30, `${peeks} of the next one shows in ${room}`);
  }
  assert.equal(columnsIn(1004, 40, 7).whole, 4, "four on half of a 4K screen");
  assert.deepEqual(columnsIn(200, 0, 3), { fits: false, whole: 1, each: 200 - 36 - GAP });
  assert.deepEqual(columnsIn(2360, 76, 7), { fits: true, whole: 7, each: 330 });
});

test("Home opens on the list, and keeps the board once it's picked", async () => {
  const page = await mod([want(1, "next"), want(2, "working")], { localStorage: LOOKED });
  assert.ok(page.at("asked-group-next"), "the list the first time");
  assert.equal(page.at("board"), null);
  page.click("asked-as-board");
  assert.deepEqual(columns(page), ["Not started1", "Working1"]);
  assert.equal(localStorage.getItem("home.asked"), "board");
  page.click("asked-as-list");
  assert.ok(page.at("asked-group-next"));
  assert.equal(page.at("board"), null);
});

test("each request is under where it stands, with what's new on top and narrow empty columns", async () => {
  const page = await mod([
    want(1, "needs-you"),
    want(2, "working", 3 * HOUR),
    want(3, "working", 0.5 * HOUR),
    want(4, "next"),
    want(5, "live", 0.2 * HOUR),
    want(6, "answered", 2 * HOUR),
  ]);
  assert.deepEqual(headings(page), ["Not started1", "Needs you1", "Working2", "Finished2"]);
  assert.deepEqual(cards(page, "working"), ["asked-3", "asked-2"]);
  assert.equal(page.at("board-empty"), null);
  const some = await mod([want(2, "working")]);
  assert.deepEqual(headings(some), ["Not started0", "Needs you0", "Working1", "Finished0"]);
  const widths = some.it.board.lies.all.map(({ each }) => each);
  assert.ok([0, 1, 3].every((i) => widths[i] < widths[2]));
});

test("a column's name has the color its group has in the list", async () => {
  const LIST = [want(1, "needs-you"), want(2, "working"), want(3, "next"), want(4, "answered")],
    colors = (page) =>
      ["Needs you", "Working", "Not started", "Finished"].map((name) => {
        const words = findAll(page.at("section-asked"), (n) => text(n) === name && style(n, "text_color"));
        return style(words[0], "text_color");
      }),
    // In light a board has them a shade deeper, since its columns are darker than the page (`onLane` in shared/look.js).
    theme = new Proxy(
      { background: "#101010", foreground: "#f0f0f0", working_words: "#d0a215", finished_words: "#879a39" },
      { get: (all, key) => (key === "look" ? undefined : (all[key] ?? "#808080")) },
    ),
    board = colors(await mod(LIST, { theme }));
  assert.deepEqual(board, colors(await mod(LIST, { theme, localStorage: LOOKED })));
  assert.notEqual(board[1], board[3]);
});

test("a column is one shape, with corners its cards' run level with, and an empty one is as tall as the rest", async () => {
  const page = await mod([want(1, "next"), want(2, "working"), want(3, "needs-you")]);
  assert.equal(columns(page).length, 3);
  page.held.list = [want(1, "next"), want(3, "needs-you")];
  assert.ok(headings(page).includes("Working0"));
  const boxes = ["needs-you", "working", "next"].map((id) => page.at(`board-column-requests-${id}-box`)),
    [corner, wide] = ["rounded", "w"].map((name) => style(boxes[1], name));
  assert.ok(corner && wide && style(boxes[1], "bg"), "one with nothing in it has the shape too");
  assert.ok(boxes.every((box) => style(box, "rounded") === corner));
  assert.ok(wide < style(boxes[0], "w"));
  for (const id of ["asked-1", "asked-3"])
    assert.deepEqual(
      ["rounded", "w"].map((name) => style(page.at(id), name)),
      [corner - PAD, style(boxes[0], "w") - 2 * PAD],
    );
  assert.ok(page.at("board-columns").calls.some(([name]) => name === "items_stretch"));
  // Each card keeps its own room under it, so a column that ends in one has no more than that.
  const under = (id) =>
    style(findAll(page.at(`board-column-requests-${id}-box`), (n) => style(n, "pt") === NAMES)[0], "pb");
  assert.equal(under("next"), 0);
  assert.equal(under("working"), PAD, "and one that ends in words has it itself");
});

test("a column's name covers the cards that go by under it, and each has its own place", async () => {
  const page = await mod([want(1, "next"), want(2, "working"), want(3, "needs-you")]),
    names = findAll(page.at("board"), (n) => /^board-name-/.test(n.elementId ?? "")),
    wide = style(page.at("board-column-requests-next-box"), "w");
  // One after the other they fell behind their columns by a part of a pixel each, and the last let its cards show beside it.
  assert.deepEqual(
    names.map((name) => Math.round(style(name, "left") - names.indexOf(name) * (wide + GAP))),
    names.map(() => PAD / 2),
  );
  assert.ok(
    names.every(
      (name) => style(name, "w") === style(page.at(name.elementId.replace("name", "column") + "-box"), "w") - PAD,
    ),
  );
});

test("a column's mark starts by what's drawn of it just inside its cards' edge, and every name in one place after it", async () => {
  const { flushMark, stateMark } = await loadMod("../shared/work-states.js"),
    t = theme(),
    drawnFrom = (id) => {
      const mark = kids(flushMark(t, id, true))[0];
      return style(mark, "ml");
    };
  assert.deepEqual(["blocked", "next"].map(drawnFrom).map(Math.abs), [0, 0], "drawn up to their own edge");
  assert.ok(["working", "done", "shipped"].every((id) => drawnFrom(id) < 0));
  assert.equal(new Set(["blocked", "working", "done"].map((id) => style(flushMark(t, id, true), "w"))).size, 1);
  assert.ok(stateMark(t, "done"));
  const page = await mod([want(1, "next"), want(2, "working"), want(3, "needs-you")]),
    card = PAD;
  for (const name of findAll(page.at("board"), (n) => /^board-name-/.test(n.elementId ?? ""))) {
    const from = PAD / 2 + style(name, "px");
    assert.ok(from > card && from <= card + 4, `${from} where a card starts at ${card}`);
  }
});

test("a column's count of what waits its turn leaves out one that waits for you", async () => {
  const now = Date.now(),
    agents = [{ address: "nav", name: "nav", state: "blocked", steps: [] }],
    page = await mod([want(1, "working", HOUR, { by: "nav" }), want(2, "working", 2 * HOUR, { by: "totals" })], {
      shared: { [NEEDS]: { at: now, ...CLEAR, atWork: [] }, [WORK]: { at: now, agents, loose: [] } },
    });
  assert.doesNotMatch(text(page.at("asked-1")), /Waiting its turn/);
  assert.deepEqual(columns(page), ["Not started1", "Needs you1"]);
});

test("only active requests count as Working on the board and list, even when the log still says working", async () => {
  const list = [
      want(1, "working", HOUR, { by: "Nav" }),
      want(2, "working", 2 * HOUR, { by: "totals" }),
      want(3, "working", 21 * 24 * HOUR, { by: "" }),
    ],
    now = Date.now(),
    shared = (more) => ({ [NEEDS]: { at: now, ...CLEAR, ...more }, [WORK]: { at: now, agents: [], loose: [] } });
  const page = await mod(list, { shared: shared({ atWork: ["nav", "hq"] }) });
  assert.deepEqual(columns(page), ["Not started2", "Working1"]);
  assert.deepEqual(cards(page, "working"), ["asked-1"]);
  assert.deepEqual(cards(page, "next"), ["asked-2", "asked-3"]);
  assert.doesNotMatch(text(page.at("asked-1")), /Waiting/);
  assert.match(text(page.at("asked-2")), /Waiting its turn/);
  assert.deepEqual(
    ["asked-1", "asked-2"].map((id) => icons(page.at(id)).includes("circle-dots.svg")),
    [false, true],
  );
  page.click("asked-3");
  assert.match(text(page.at("asked-3")), /Waiting its turn/);
  page.click("asked-as-list");
  assert.equal(text(page.at("asked-group-working")), "Working1");
  assert.equal(text(page.at("asked-group-next")), "Not started2");
  page.click("asked-group-next");
  page.click("asked-2");
  assert.match(text(page.at("asked-2")), /waiting its turn/);
  assert.ok(list.every((ask) => ask.stands === "working"));
});

test("a column goes by when each request came to stand there, as the list does, whatever else was said of it since", async () => {
  const page = await mod([
    want(1, "needs-you", 3 * HOUR, { at: Date.now() - 0.1 * HOUR }),
    want(2, "needs-you", HOUR),
    want(3, "next", 0.2 * HOUR, { asked: Date.now() - 30 * HOUR }),
    want(4, "next", 5 * HOUR, { asked: Date.now() - 6 * HOUR }),
  ]);
  assert.deepEqual(cards(page, "needs-you"), ["asked-2", "asked-1"]);
  assert.deepEqual(cards(page, "next"), ["asked-4", "asked-3"]);
});

test("the columns are the list's groups by the same names, in the order work goes, with what's new to you on top of Finished", async () => {
  const soon = new Date(Date.now() + 5 * 24 * HOUR),
    page = await mod(
      [
        want(1, "live", 3 * HOUR),
        want(2, "next", HOUR, { more: `From ${soon.getMonth() + 1}/${soon.getDate()} on` }),
        want(3, "needs-you"),
        want(4, "working"),
        want(5, "next", 30 * HOUR),
        want(6, "answered", 0.2 * HOUR),
      ],
      { height: 2100 },
    ),
    inBoard = columns(page);
  assert.deepEqual(inBoard, ["Not started21 starts later", "Needs you1", "Working1", "Finished2"]);
  assert.deepEqual(cards(page, "next"), ["asked-5", "asked-2"], "one that waits for a date is last");
  assert.match(text(page.at("asked-2")), /From \w+ \d+$/, "and says from when, as in the list");
  page.it.board.strip.go(1, page.cx); // It doesn't fit beside the others.
  assert.deepEqual(cards(page, "finished"), ["asked-6", "asked-1"]);
  assert.ok(page.at("new-asked-6"));
  page.click("asked-as-list");
  // A column says how one stands, and the list has what needs you on top and the new ones by themselves besides.
  assert.deepEqual(
    ["needs-you", "new", "working", "next", "finished"].map((id) => text(page.at(`asked-group-${id}`))),
    [inBoard[1], "New since you looked1Mark all as seen", inBoard[2], inBoard[0], "Finished1"],
  );
});

test("a request's title is never out of sight as it opens, also one of a line that nothing had measured", async () => {
  const page = await mod([want(1, "working"), want(2, "working")], { localStorage: LOOKED });
  waited(page);
  page.click("asked-1");
  assert.match(text(page.at("asked-1")), /Ask 1/);
  assert.notEqual(style(page.at("asked-1-title-eases"), "h"), 0);
});

test("a card says what helps you pick the next one, and the rest once it's open", async () => {
  const note = "Say which day it shows. It's the day it was first sent or the day you resent it.",
    page = await mod([want(1, "needs-you", 2 * HOUR, { more: note }), want(2, "next")]);
  const shut = text(page.at("asked-1")),
    finish = waited(page);
  assert.match(shut, /^Ask 1/);
  assert.match(shut, /\d+:\d\d[ap]m$/, "the same time as the list has");
  assert.doesNotMatch(shut, /You\sasked/);
  page.click("asked-1");
  assert.match(text(page.at("asked-1")), /You\sasked/);
  page.click("asked-1");
  finish();
  assert.doesNotMatch(text(page.at("asked-1")), /You\sasked/);
});

test("a request shows one label from its recorded part or project, even beside an action", async () => {
  const page = await mod([
    want(1, "needs-you", HOUR, { on: "home-asked", project: "dotfiles", copy: "Copy me" }),
    want(2, "next", HOUR, { on: "agents" }),
    want(3, "working", HOUR, { project: "dream-house", by: "nav" }),
    want(4, "live", HOUR, { project: "dotfiles", on: "none" }),
    want(5, "next", HOUR, { title: "Search the Docs", project: "frosty" }),
    want(6, "next"),
  ]);
  const read = (n) => text(page.at(`asked-${n}`));
  assert.match(read(1), /^Ask 1Home.*Copy/);
  assert.match(read(2), /^Ask 2Sidebar/);
  assert.match(read(3), /^Ask 3Dream house/);
  assert.match(read(4), /^Ask 4Setup/);
  assert.match(read(5), /^Search the DocsFrosty/);
  assert.match(read(6), /^Ask 6Everyday/);
  page.click("asked-3");
  assert.match(read(3), /Nav/, "the session is still named in the open request");
});

test("what you do about one that needs you is in sight on its card, open or shut", async () => {
  const copy = "mail.example.com TXT v=1",
    page = await mod([
      want(1, "needs-you", HOUR, { copy, links: ["https://domains.example.com/shop"] }),
      want(2, "next", HOUR, { links: ["https://example.com/plan"] }),
    ]);
  assert.match(text(page.at("asked-1")), /Copy and open/);
  assert.equal(page.at("asked-1-to"), null, "its link is where that goes");
  assert.ok(page.at("asked-2-to"));
  assert.doesNotMatch(text(page.at("asked-1")), /Not now/);
  page.click("asked-1");
  assert.match(text(page.at("asked-1")), /Copy and open.*Not now/);
});

test("what's before the time on a card has the same gap to it, however wide that is", async () => {
  const day = 24 * HOUR,
    page = await mod(
      [HOUR, day, 3 * day].map((ago, i) =>
        want(i + 1, "answered", ago, {
          asked: Date.now() - 9 * day,
          more: "Yes.",
          links: i === 1 ? ["https://example.com/a"] : [],
        }),
      ),
      { localStorage: { ...BOARD, "home.looked": JSON.stringify({ since: Date.now() - 8 * day, at: Date.now() }) } },
    );
  for (const n of [1, 2, 3]) {
    const corner = findAll(page.at(`asked-${n}`), (one) =>
        kids(one).some((kid) => kid.elementId === `new-asked-${n}`),
      ).at(-1),
      when = kids(corner).at(-1);
    assert.equal(kids(corner).at(-2).elementId, `new-asked-${n}`, "the dot is right before it");
    assert.deepEqual([style(when, "min_w"), style(when, "w")], [undefined, undefined], "it's as wide as its words");
  }
});

test("an open card says when over its two parts, and not in its corner as well", async () => {
  const page = await mod([want(1, "live", 50 * HOUR), want(2, "needs-you", 50 * HOUR)], {
      localStorage: { ...BOARD, "home.looked": JSON.stringify({ since: Date.now() - 72 * HOUR, at: Date.now() }) },
    }),
    when = day(Date.now() - 50 * HOUR),
    says = (id) => text(page.at(id)).replaceAll("\u00a0", " ");
  for (const id of ["asked-1", "asked-2"]) {
    assert.ok(says(id).endsWith(when), says(id));
    page.click(id);
    page.draw();
    assert.ok(!says(id).endsWith(when), says(id));
    assert.match(says(id), /You asked/);
  }
});

test("an open card has your own words, as in the list", async () => {
  const said = "can the menu stop jumping?",
    page = await mod([
      want(1, "needs-you", HOUR, { said, links: ["https://example.com/plan"] }),
      want(2, "next", HOUR, { said }),
    ]);
  assert.doesNotMatch(text(page.at("asked-1")) + text(page.at("asked-2")), /You\sasked/);
  for (const id of ["asked-1", "asked-2"]) page.click(id);
  assert.match(text(page.at("asked-1")), /Open.*Not now.*You\sasked .*can the menu stop jumping\?/, "no button moves");
  assert.match(text(page.at("asked-2")), /You\sasked .*can the menu stop jumping\?/);
});

test("a card's link opens nothing the list wouldn't", async () => {
  const links = ["http://example.com/x"],
    page = await mod([want(1, "needs-you", HOUR, { links }), want(2, "next", HOUR, { links })]);
  assert.equal(page.at("asked-1-to"), null);
  assert.ok(page.at("asked-2-to"));
});

test("a card that leaves the board closes up as it last was", async () => {
  const page = await mod([want(1, "next", HOUR, { more: "Two lines of it" }), want(2, "next"), want(3, "working")]),
    due = [];
  page.cx.timer.after = (_ms, then) => due.push(then);
  assert.deepEqual(cards(page, "next"), ["asked-2", "asked-1"]);
  page.held.list = [want(2, "next"), want(3, "working")];
  page.draw();
  assert.match(text(page.at("board-column-requests-next-box") ?? page.at("section-asked")), /Ask 1Two lines of it/);
  for (let i = 0; i < 4; i++) for (const then of due.splice(0)) then(page.cx);
  page.draw();
  assert.deepEqual(cards(page, "next"), ["asked-2"]);
});

test("one that's settled goes for good without a word more from it", async () => {
  const page = await mod([want(1, "next"), want(2, "next"), want(3, "working")], {
    exec: async () => ({ code: 0, stdout: "", stderr: "" }),
  });
  page.cx.timer.after = () => {};
  page.click("asked-1");
  page.click("asked-1-drop");
  assert.match(text(page.at("asked-1")), /Undo/);
  for (let s = 1; s < 12; s++)
    await later(s * 1000, async () => {
      page.tick();
      page.draw();
    });
});

test("one you did on its card stays as it was, says what comes and gives Undo", async () => {
  const page = await mod([want(1, "needs-you", HOUR, { more: "Paste it there", copy: "x" }), want(3, "working")]);
  page.cx.timer.after = () => {};
  page.click("asked-1");
  const had = text(page.at("asked-1-body"));
  page.click("asked-1-did");
  assert.equal(text(page.at("asked-1-body")), had, "what's over the button stays");
  assert.match(text(page.at("asked-1-taken")), /^You did it, sending in a moment$/);
  assert.equal(text(page.at("asked-1-undo")), "Undo");
  assert.equal(page.at("asked-1-start"), null);
  page.click("asked-1-undo");
  assert.equal(page.at("asked-1-taken"), null);
  assert.ok(page.at("asked-1-did"), "and it's open as it was");
});
test("a shut card says that there's a note you haven't sent", async () => {
  const page = await mod([want(1, "needs-you", HOUR, { copy: "x" }), want(3, "working")], {
    shared: {
      [NEEDS]: { at: Date.now(), ...CLEAR },
      [WORK]: { at: Date.now(), agents: [], loose: [] },
      "tc.asks.words": { drafts: { 1: { words: "Ask them first", at: Date.now() } }, pressed: [] },
    },
  });
  assert.match(text(page.at("asked-1")), /Unsent note: Ask them first/);
});
test("a pause stays in Working until the sidebar drops the name after five minutes", async () => {
  const { Picks } = await loadMod("tc-side/picks.js"),
    { Nods } = await loadMod("tc-side/nods.js"),
    { atWorkIn, groupOf, placeIn } = await loadMod("tc-docs/asked-one.js"),
    ask = want(1, "working", HOUR, { by: "Nav" }),
    at = Date.now(),
    terminal = { name: "Nav", address: "a", state: "live", status: "working", labels: {}, program: { agent: true } };
  await mod([ask], { terminals: [terminal] });
  const picks = new Picks(),
    nods = new Nods();
  picks.sees(at - 1);
  assert.ok(picks.atWork.includes("nav"));
  terminal.status = "idle";
  for (const elapsed of [0, 299_999, 300_000]) {
    const now = at + elapsed;
    picks.sees(now);
    nods.look("a", true, at, now);
    const group = (state) => {
      const agent = { name: "Nav", address: "a", state, sleeps: nods.sleeps("a") };
      return groupOf(placeIn(ask, atWorkIn({ needs: { atWork: picks.atWork }, work: { agents: [agent] } }), now));
    };
    assert.equal(group("idle"), elapsed < 300_000 ? "working" : "next", `idle at ${elapsed}`);
    assert.equal(group("waiting"), elapsed < 300_000 ? "working" : "waiting", `waiting at ${elapsed}`);
    assert.equal(picks.works.names.has("nav"), elapsed < 180_000, "picks keep their own three minutes");
  }
});

test("the sidebar's active name keeps each nonblocked state in Working", async () => {
  const at = Date.now(),
    { atWorkIn, groupOf, placeIn } = await loadMod("tc-docs/asked-one.js"),
    ask = want(1, "working", 600_000, { by: "Nav" }),
    terminal = {
      address: "a",
      name: "Nav",
      state: "live",
      created_ms: at - HOUR,
      labels: {},
      program: { agent: true },
    };
  await mod([ask], { terminals: [terminal] });
  const group = (state) => {
    terminal.status = ["idle", "done"].includes(state) ? state : "working";
    const agent = { address: "a", name: "Nav", state, since: at - 1000, sleeps: false },
      work = atWorkIn({ needs: { at, atWork: ["nav"] }, work: { agents: [agent] } });
    return groupOf(placeIn(ask, work, at));
  };
  assert.deepEqual(
    Object.fromEntries(
      ["working", "idle", "done", "waiting", "shipped", "wrong", "blocked"].map((state) => [state, group(state)]),
    ),
    {
      working: "working",
      idle: "working",
      done: "working",
      waiting: "working",
      shipped: "working",
      wrong: "working",
      blocked: "needs-you",
    },
  );
});

test("a shell wait after a ten-minute turn stays in Working before and after its row catches up", async () => {
  const at = Date.now(),
    { shownStatus } = await loadMod("../shared/waiting.js"),
    { Picks } = await loadMod("tc-side/picks.js"),
    { atWorkIn, groupOf, placeIn } = await loadMod("tc-docs/asked-one.js"),
    ask = want(1, "working", 600_000, { by: "Nav" }),
    terminal = {
      address: "a",
      name: "Nav",
      state: "live",
      status: "working",
      status_ms: at - 600_000,
      created_ms: at - HOUR,
      labels: {},
      program: { agent: true },
      report: { app: "claude-code", state: "done" },
      records: { b1: { state: "working", app: "claude-code", title: "bun test" } },
    };
  await mod([ask], { terminals: [terminal] });
  assert.equal(shownStatus(terminal), "waiting");
  const picks = new Picks();
  for (const [state, elapsed] of [
    ["working", 0],
    ["waiting", 1000],
    ["waiting", 300_000],
  ]) {
    picks.sees(at + elapsed);
    const agent = { address: "a", name: "Nav", state, since: at, sleeps: elapsed >= 300_000 },
      work = atWorkIn({ needs: { at, atWork: picks.atWork }, work: { agents: [agent] } });
    assert.ok(picks.atWork.includes("nav"));
    assert.equal(groupOf(placeIn(ask, work, at + elapsed)), "working", `${state} at ${elapsed}`);
  }
});

test("a cloud pause follows atWork even when its last note is old", async () => {
  const at = Date.now(),
    { atWorkIn, groupOf, placeIn } = await loadMod("tc-docs/asked-one.js"),
    ask = want(1, "working", 600_000, { by: "Nav" }),
    row = { id: "c", name: "Nav", repo: { repo: "x" }, started: at - HOUR };
  await mod([ask]);
  for (const change of [
    { stands: "idle", state: "idle", since: at - 1000, seen: at - 1000 },
    ...[1000, 360_000].map((age) => ({ stands: "waiting", note: { at: at - age, step: "review", waits: true } })),
  ]) {
    const group = (atWork) =>
      groupOf(placeIn(ask, atWorkIn({ needs: { at, atWork }, work: { cloud: [{ ...row, ...change }] } }), at));
    assert.equal(group(["nav"]), "working", change.stands);
    assert.equal(group([]), change.stands === "idle" ? "next" : "waiting");
  }
});

test("the board keeps a brief pause in Working and still shows what a session waits for", async () => {
  const agent = { name: "nav", address: "nav", state: "blocked", steps: [] },
    page = await mod([want(1, "working", HOUR, { by: "nav" }), want(2, "working", HOUR, { by: "pay" })]),
    { requestsAs } = await loadMod("tc-docs/asked-board.js"),
    says = (state, atWork = ["nav", "pay"]) => {
      const view = {
        ...page.it,
        needs: { atWork },
        crew: { all: [{ ...agent, state }] },
        requests: page.held.list,
        held: { asks: null },
      };
      const { cards, says } = requestsAs(view, "Your requests");
      return cards.toSorted((a, b) => a.id - b.id).map((card) => [card.state, says(card).state, card.waits]);
    };
  const active = ["working", null, false];
  assert.deepEqual(says("blocked"), [["needs-you", null, false], active], "its column's name says it");
  assert.deepEqual(says("idle"), [active, active]);
  assert.deepEqual(says("waiting"), [["working", "waiting", true], active]);
  assert.deepEqual(says("waiting", ["pay"]), [["waiting", "waiting", true], active]);
  assert.deepEqual(says("done"), [active, active]);
  assert.deepEqual(says("working"), [active, active]);
});

test("the newest Nav owns the request in either order, including when opened from search", async () => {
  const { stepsOf } = await loadMod("../shared/steps.js"),
    at = Date.now(),
    agents = [
      { address: "older", name: "Nav", state: "blocked", steps: stepsOf({ now: "plan" }) },
      { address: "newer", name: "Nav", state: "working", steps: stepsOf({ now: "build" }) },
    ],
    terminals = agents.map(({ address, name }, i) => ({
      address,
      name,
      state: "live",
      created_ms: at - 1000 + i,
      labels: {},
      program: { agent: true },
    }));
  for (const reverse of [false, true]) {
    const page = await mod([want(1, "working", HOUR, { by: "Nav" })], {
      terminals: reverse ? terminals.toReversed() : terminals,
      shared: {
        [NEEDS]: { at, ...CLEAR, atWork: ["nav"] },
        [WORK]: { at, agents: reverse ? agents.toReversed() : agents, loose: [] },
      },
    });
    assert.deepEqual(columns(page), ["Working1"]);
    assert.match(text(page.at("asked-1")), /Build/);
    const quick = { ...page.cx, sleep: async () => {}, spawn: (fn) => void fn(quick) },
      brought = [];
    page.it.board.strip.bringsIn = (column) => brought.push(column);
    page.it.openAsk(1, quick);
    await page.settle();
    assert.deepEqual([...new Set(brought)], ["working"]);
    page.click("asked-1-session");
    assert.equal(windowOf(host.ran.at(-1)), "newer");
    assert.doesNotMatch(text(page.at("asked-1")), /stopped and needs you/);
    page.click("asked-as-list");
    assert.equal(text(page.at("asked-group-working")), "Working1");
  }
});

test("the first Board layout shows the Search column even when the old strip was elsewhere", async () => {
  const page = await mod([want(1, "next"), want(2, "working"), want(3, "needs-you"), want(4, "live")], { width: 700 });
  const { strip } = page.it.board;
  page.draw();
  strip.at = 0;
  page.it.openAsk(4, page.cx);
  page.draw();
  assert.ok(strip.ids.slice(strip.at, strip.at + strip.whole).includes("finished"));
});

test("Back restores a Board column even while the last jump still has a scroll anchor", async () => {
  const page = await mod(
      Array.from({ length: 111 }, (_, i) => want(i + 1, "next")),
      { width: 790, height: 375 },
    ),
    { board } = page.it,
    id = "requests-next",
    scroll = board.scrollOf(id);
  page.draw();
  Object.assign(scroll, { y: 2300, viewport: 600, content: 10000 });
  page.docs.openAsk(56, page.cx);
  page.draw();
  board.brings(id, "56", page.cx, 3200);
  scroll.y = 3200;
  assert.ok(board.glide.anchor(scroll));
  page.docs.go("back", page.cx);
  assert.equal(board.glide.anchor(scroll), null);
  assert.equal(scroll.offset().y, 2300);
});

test("Search brings the card into the visible part of a column taller than Home", async () => {
  const page = await mod(
      Array.from({ length: 369 }, (_, i) => want(i + 1, i < 111 ? "next" : "live", 2 * HOUR + i * 1000)),
      { width: 790, height: 375 },
    ),
    { board, rings } = page.it,
    scroll = board.scrollOf("requests-finished"),
    quick = { ...page.cx, sleep: async () => {} };
  page.draw();
  Object.assign(scroll, { viewport: 600, content: 20000 });
  page.it.requestsTop = () => rings.at.top + 900 + rings.at.gap;
  const went = [];
  page.it.openAsk(142, { ...quick, spawn: (fn) => void fn(quick) }, { goes: async (_scroll, y) => went.push(y) });
  page.draw();
  await page.settle();
  const column = board.column("requests-finished").now,
    i = column.cards.findIndex(({ id }) => id === "142"),
    at = rings.at.top + 900 + rings.at.gap + board.head + NAMES + 8 + column.tops[i] - board.glide.goal - went.at(-1);
  assert.ok(at >= rings.at.top && at < 375, `card starts ${at}px down the 375px pane`);
  assert.ok(column.tops[i] - board.glide.goal > 22, "the title clears both column fades");
  const before = board.glide.goal;
  column.tops = column.tops.map((top, index) => (index >= i ? top + 400 : top));
  rings.look(page.cx);
  await page.settle();
  assert.equal(board.glide.goal, before + 400, "a card above grew inside the column");
  assert.equal(went.length, 1, "only the column needs to move");
  scroll.y = board.glide.goal;
  rings.look(page.cx);
  board.glide.stop();
  scroll.viewport += 124;
  scroll.y = before + 400 - 124;
  rings.look(page.cx);
  await page.settle();
  assert.equal(board.glide.goal, before + 400, "opening the card grew the column after its first scroll");
  scroll.y = board.glide.goal;
  rings.look(page.cx);
  scroll.y += 120;
  column.tops = column.tops.map((top, index) => (index >= i ? top + 80 : top));
  rings.look(page.cx);
  await page.settle();
  assert.equal(page.it.list.aim, null, "dragging the column's own bar ends the jump");
});

test("a request follows the address in its own project across case, filters and views", async () => {
  const { stepsOf } = await loadMod("../shared/steps.js"),
    at = Date.now(),
    agents = [
      { name: "cart", address: "a", state: "working", steps: stepsOf({ now: "build" }) },
      { name: "Cart", address: "b", state: "blocked", steps: stepsOf({ now: "review" }) },
    ],
    list = ["SHOP", "billing", "notes"].map((project, i) => want(i + 1, "working", HOUR, { project, by: "CART" })),
    page = await mod(list, {
      terminals: agents.map(({ address, name }, i) => ({
        address,
        name,
        state: "live",
        created_ms: at - 1000 + i,
        labels: {},
        program: { agent: true },
      })),
      shared: {
        "tc.projects": {
          active: ["shop", "billing", "notes"],
          of: { a: "shop", b: "billing" },
          names: { cart: "billing" },
          spaces: {},
        },
        [NEEDS]: { at, ...CLEAR, atWork: ["cart"] },
        [WORK]: { at, agents, loose: [] },
      },
    });
  assert.deepEqual(columns(page), ["Not started1", "Needs you1", "Working1"]);
  assert.match(text(page.at("asked-1")), /Build/);
  assert.match(text(page.at("asked-2")), /Review/);
  page.click("asked-3");
  assert.equal(page.at("asked-3-session"), null);
  for (const [n, project, status] of [
    [1, "shop", /has been on it/],
    [2, "billing", /stopped and needs you/],
  ]) {
    host.state.shared["tc.projects.only"] = project;
    page.click(`asked-${n}`);
    for (const view of ["board", "list", "timeline"]) {
      if (view !== "board") page.click(`asked-as-${view}`);
      assert.match(text(page.at(`asked-${n}`)), status);
      page.click(`asked-${n}-session`);
      assert.equal(windowOf(host.ran.at(-1)), agents[n - 1].address);
    }
    page.click("asked-as-board");
  }
});

test("Go to session prefers a project match, then a working namesake with an unknown folder", async () => {
  const at = Date.now(),
    active = ["shop", "billing"],
    page = await mod(
      active.map((project, i) => want(i + 1, "working", HOUR, { by: "Cart", project })),
      {
        terminals: ["known", "unknown"].map((address, i) => ({
          address,
          name: "cart",
          state: "live",
          status: "working",
          created_ms: at - 1000 + i,
          labels: {},
          program: { agent: true },
        })),
        shared: {
          "tc.projects": { active, of: { known: "shop" }, names: { cart: "shop" }, spaces: {} },
          [NEEDS]: { at, ...CLEAR, atWork: ["cart"] },
          [WORK]: { at, agents: [], loose: [] },
        },
      },
    );
  assert.deepEqual(columns(page), ["Working2"]);
  for (const [number, address] of [
    [1, "known"],
    [2, "unknown"],
  ]) {
    page.click(`asked-${number}`);
    page.click(`asked-${number}-session`);
    assert.equal(windowOf(host.ran.at(-1)), address);
  }
});

test("local and cloud names share neither a stop nor a step, including cloud rows without steps", async () => {
  const at = Date.now(),
    { stepsOf } = await loadMod("../shared/steps.js"),
    agent = { name: "nav", address: "a", state: "working", steps: stepsOf({ now: "plan" }) },
    cloud = [
      { id: "c1", name: "Nav", stands: "blocked", repo: { repo: "shop" }, note: { step: "build", at } },
      { id: "c2", name: "NAV", stands: "blocked", repo: { repo: "billing" }, note: { step: "review", at } },
      { id: "c3", name: "nav", stands: "working", repo: { repo: "notes" } },
    ],
    active = ["shop", "billing", "notes"],
    list = active.map((project, i) => want(i + 1, "working", HOUR, { by: "nav", project }));
  for (const rows of [cloud, cloud.toReversed()]) {
    const page = await mod(list, {
      terminals: [{ address: "a", name: "nav", state: "live", labels: {}, program: { agent: true } }],
      shared: {
        "tc.projects": { active, of: { a: "shop" }, names: { nav: "shop" }, spaces: {} },
        [NEEDS]: { at, ...CLEAR, atWork: ["nav"] },
        [WORK]: { at, agents: [agent], cloud: rows, loose: [] },
      },
    });
    assert.deepEqual(columns(page), ["Needs you1", "Working2"]);
    assert.match(text(page.at("asked-1")), /Plan/);
    assert.match(text(page.at("asked-2")), /Review/);
    assert.doesNotMatch(text(page.at("asked-3")), /Plan|Build|Review|Waiting/);
    for (const n of [2, 3]) {
      host.state.shared["tc.projects.only"] = active[n - 1];
      page.click(`asked-${n}`);
      assert.match(text(page.at(`asked-${n}`)), n === 2 ? /stopped and needs you/ : /has been on it/);
      assert.equal(page.at(`asked-${n}-session`), null);
    }
  }
});

test("a working namesake can't restart stale cloud work with or without a step", async () => {
  const at = Date.now(),
    active = ["shop", "billing", "notes", "fresh"],
    list = active.map((project, i) => want(i + 1, "working", HOUR, { by: "Nav", project })),
    cloud = active.slice(1).map((repo) => ({
      id: repo,
      name: "NAV",
      repo: { repo },
      started: at - HOUR,
      note: repo === "billing" ? { step: "review", at: at - HOUR } : null,
      push: repo === "fresh" ? { at } : null,
      stands: null,
    })),
    page = await mod(list, {
      terminals: [
        { address: "a", name: "nav", state: "live", status: "working", labels: {}, program: { agent: true } },
      ],
      shared: {
        "tc.projects": { active, of: { a: "shop" }, names: { nav: "shop" }, spaces: {} },
        [NEEDS]: { at, ...CLEAR, atWork: ["nav"] },
        [WORK]: { at, agents: [], cloud, loose: [] },
      },
    });
  assert.deepEqual(cards(page, "working").sort(), ["asked-1", "asked-4"]);
  assert.doesNotMatch(text(page.at("asked-2")), /Review/);
  for (const n of [2, 3]) assert.match(text(page.at(`asked-${n}`)), /Waiting its turn/);
});

test("a blocked namesake stays blocked before its sidebar row arrives", async () => {
  const at = Date.now(),
    active = ["shop", "billing"],
    page = await mod(
      active.map((project, i) => want(i + 1, "working", HOUR, { by: "nav", project })),
      {
        terminals: ["a", "b"].map((address, i) => ({
          address,
          name: "Nav",
          state: "live",
          status: i ? "blocked" : "working",
          labels: {},
          program: { agent: true },
        })),
        shared: {
          "tc.projects": { active, of: { a: "shop", b: "billing" }, names: { nav: "shop" }, spaces: {} },
          [NEEDS]: { at, ...CLEAR, atWork: ["nav"] },
          [WORK]: { at, agents: [], loose: [] },
        },
      },
    );
  assert.deepEqual(cards(page, "working"), ["asked-1"]);
  assert.deepEqual(cards(page, "needs-you"), ["asked-2"]);
  assert.match(text(page.at("asked-2")), /Waiting for your answer/);
});

test("a closed namesake's grace period can't restart stale cloud work or a blocked terminal", async () => {
  const { steadyAtWork } = await loadMod("../shared/at-work.js"),
    at = Date.now(),
    atWork = Object.keys(steadyAtWork({ nav: 0 }, [], at)),
    row = { id: "c", name: "Nav", repo: { repo: "billing" }, started: at - HOUR, stands: null },
    blocked = { address: "b", name: "NAV", state: "live", status: "blocked", labels: {}, program: { agent: true } };
  for (const [terminals, cloud, reason, agents = []] of [
    [[], [row], /Waiting its turn/],
    [[], [{ ...row, note: { step: "review", at: at - HOUR } }], /Waiting its turn/],
    [[blocked], [], /Waiting for your answer/],
    ...[
      ["blocked", /Waiting for your answer/],
      ["error", /Waiting for your answer/],
      ["waiting", /Waiting for a job/],
      ["idle", null],
      ["done", null],
    ].map(([status, why]) => [
      [{ ...blocked, status, status_ms: at - HOUR }],
      [],
      why,
      [{ address: "b", name: "NAV", state: "working" }],
    ]),
  ]) {
    const page = await mod([want(1, "working", HOUR, { by: "nav", project: "billing" })], {
      terminals,
      shared: {
        "tc.projects": { active: ["billing"], of: { b: "billing" }, names: {}, spaces: {} },
        [NEEDS]: { at, ...CLEAR, atWork },
        [WORK]: { at, agents, cloud, loose: [] },
      },
    });
    if (reason) assert.match(text(page.at("asked-1")), reason);
    else assert.deepEqual(columns(page), ["Working1"], "an old terminal timestamp can't override atWork");
    assert.doesNotMatch(text(page.at("asked-1")), /Review/);
  }
});

test("a failed session can't borrow Working from a namesake before or after its row arrives", async () => {
  const at = Date.now(),
    active = ["shop", "billing", "notes"],
    page = await mod(
      active.map((project, i) => want(i + 1, "working", HOUR, { by: "nav", project })),
      {
        terminals: ["a", "b", "c"].map((address, i) => ({
          address,
          name: "Nav",
          state: "live",
          status: i ? "error" : "working",
          labels: {},
          program: { agent: true },
        })),
        shared: {
          "tc.projects": { active, of: { a: "shop", b: "billing", c: "notes" }, names: { nav: "shop" }, spaces: {} },
          [NEEDS]: { at, ...CLEAR, atWork: ["nav"] },
          [WORK]: { at, agents: [{ address: "c", name: "Nav", state: "wrong" }], loose: [] },
        },
      },
    );
  assert.deepEqual(cards(page, "working"), ["asked-1"]);
  assert.match(text(page.at("asked-2")), /Waiting for your answer/);
});

test("what HQ does this minute says nothing of a request it has had for days, and one that waits for you is over those of a stopped session", async () => {
  const at = Date.now(),
    of = (status, asks) =>
      mod(asks, {
        terminals: [{ address: "h", state: "live", status, labels: { "tc.agent": "hq" }, program: { agent: true } }],
        shared: {
          [NEEDS]: { at, ...CLEAR, atWork: ["hq"] },
          [WORK]: { at, agents: [], loose: [] },
        },
      });
  for (const status of ["blocked", "waiting"]) {
    const page = await of(status, [want(1, "working", 48 * HOUR, { by: "hq" }), want(2, "working", 48 * HOUR)]);
    assert.deepEqual(columns(page), ["Not started2"], status);
    assert.match(text(page.at("asked-1")), /Waiting its turn/);
  }
  const page = await of("blocked", [
    want(1, "working", HOUR / 2, { by: "hq" }),
    want(2, "needs-you", HOUR / 4, { more: "Paste it", copy: "x" }),
  ]);
  assert.deepEqual(cards(page, "needs-you"), ["asked-2", "asked-1"]);
});

test("a lane can narrow a name to one project, and Everyday doesn't borrow it", async () => {
  const at = Date.now(),
    agent = { name: "cart", address: "a", state: "working" },
    page = await mod(
      ["Projects", "Everyday"].map((project, i) => want(i + 1, "working", HOUR, { by: "cart", project })),
      {
        terminals: [{ address: "a", name: "cart", state: "live", labels: {}, program: { agent: true } }],
        shared: {
          "tc.projects": { active: ["shop"], of: { a: "shop" }, names: { cart: "shop" }, spaces: {} },
          [NEEDS]: { at, ...CLEAR, atWork: ["cart"] },
          [WORK]: { at, agents: [agent], loose: [] },
        },
      },
    );
  assert.deepEqual(cards(page, "working"), ["asked-1"]);
  page.click("asked-2");
  assert.equal(page.at("asked-2-session"), null);
});

test("a session without a terminal only counts as active in its own project", async () => {
  const at = Date.now(),
    active = ["shop", "billing"],
    page = await mod(
      active.map((project, i) => want(i + 1, "working", HOUR, { by: "cart", project })),
      {
        shared: {
          "tc.projects": { active, of: {}, names: {}, spaces: {} },
          [NEEDS]: { at, ...CLEAR, atWork: ["cart"], alone: [{ name: "Cart", project: "shop" }] },
          [WORK]: { at, agents: [], loose: [] },
        },
      },
    );
  assert.deepEqual(cards(page, "working"), ["asked-1"]);
});

test("a shared name without a project or a unique newest owner gives no session or step", async () => {
  const at = Date.now(),
    { stepsOf } = await loadMod("../shared/steps.js"),
    agents = ["a", "b"].map((address) => ({
      name: "nav",
      address,
      state: "working",
      steps: stepsOf({ now: "build" }),
    })),
    cloud = [
      { id: "old", name: "pay", started: at - HOUR, stands: "blocked", note: { step: "review", at } },
      { id: "new", name: "pay", started: at, stands: "working" },
    ];
  for (const reverse of [false, true]) {
    const page = await mod([want(1, "working", HOUR, { by: "nav" }), want(2, "working", HOUR, { by: "pay" })], {
      terminals: agents.map(({ name, address }) => ({
        name,
        address,
        state: "live",
        created_ms: at,
        labels: {},
        program: { agent: true },
      })),
      shared: {
        "tc.projects": {
          active: ["shop", "billing"],
          of: { a: "shop", b: reverse ? "shop" : "billing" },
          names: { nav: "shop" },
          spaces: {},
        },
        [NEEDS]: { at, ...CLEAR, atWork: ["nav", "pay"] },
        [WORK]: { at, agents, cloud: reverse ? cloud.toReversed() : cloud, loose: [] },
      },
    });
    assert.doesNotMatch(text(page.at("asked-1")), /Build/);
    page.click("asked-1");
    assert.equal(page.at("asked-1-session"), null);
    assert.doesNotMatch(text(page.at("asked-2")), /Review|Waiting/);
    assert.deepEqual(cards(page, "working"), ["asked-2"]);
  }
});

test("when HQ is checking, the original session's step and shortcut don't follow the check", async () => {
  const at = Date.now(),
    { stepsOf } = await loadMod("../shared/steps.js"),
    agent = { name: "nav", address: "a", state: "blocked", steps: stepsOf({ now: "plan" }) },
    page = await mod([want(1, "working", 1000, { by: "nav", did: at })], {
      terminals: [
        { address: "a", name: "nav", state: "live", labels: {}, program: { agent: true } },
        {
          address: "b",
          name: "hq",
          state: "live",
          labels: { "tc.agent": "hq" },
          program: { agent: true },
          status: "working",
        },
      ],
      shared: {
        [NEEDS]: { at, ...CLEAR, atWork: ["hq"], checks: { 1: { who: "HQ", has: true } } },
        [WORK]: { at, agents: [agent], loose: [] },
      },
    });
  assert.deepEqual(columns(page), ["Working1"]);
  assert.match(text(page.at("asked-1")), /HQ is checking it/);
  assert.doesNotMatch(text(page.at("asked-1")), /Nav|Plan/);
  page.click("asked-1");
  assert.match(text(page.at("asked-1")), /HQ is checking it/);
  assert.equal(page.at("asked-1-session"), null);
});

test("only this computer's labeled HQ owns a check or an HQ shortcut", async () => {
  const at = Date.now(),
    local = {
      address: "t1",
      name: "hq",
      state: "live",
      labels: { "tc.agent": "hq" },
      program: { agent: true },
      status: "working",
    },
    remote = { ...local, address: "mac/t1", status: "blocked" },
    other = { ...local, address: "t2", labels: {}, created_ms: at },
    list = [
      want(1, "working", 1000, { by: "Nav", did: at }),
      want(2, "needs-you", HOUR, { by: "HQ", project: "shop" }),
      want(3, "working", 1000, { by: "hq" }),
    ];
  for (const terminals of [
    [remote, other, local],
    [local, other, remote],
    [other, remote],
  ]) {
    const page = await mod(list, {
      terminals,
      shared: {
        "tc.projects": { active: ["shop"], of: { t2: "shop" }, names: { hq: "shop" }, spaces: {} },
        [NEEDS]: { at, ...CLEAR, atWork: ["hq"], checks: { 1: { who: "HQ", has: true } } },
        [WORK]: { at, agents: [], loose: [] },
      },
    });
    const here = terminals.includes(local);
    assert.deepEqual(
      columns(page).filter((name) => name.startsWith("Working")),
      here ? ["Working2"] : [],
    );
    page.click("asked-2");
    if (here) {
      page.click("asked-2-session");
      assert.equal(windowOf(host.ran.at(-1)), "t1");
    } else assert.equal(page.at("asked-2-session"), null);
  }
});

test("an unnamed request stays with HQ between turns, but moves when HQ needs you", async () => {
  for (const status of ["idle", "blocked"]) {
    const page = await mod(
      ["", "hq"].map((by, i) => want(i + 1, "working", 600_000, { by })),
      {
        terminals: [
          {
            name: "HQ",
            address: "t7",
            state: "live",
            labels: { "tc.agent": "hq" },
            program: { agent: true },
            status,
            status_ms: Date.now() - 1000,
          },
        ],
      },
    );
    assert.deepEqual(columns(page), [status === "idle" ? "Working2" : "Needs you2"]);
    assert.equal(text(page.at("asked-1")).includes("Waiting for your answer"), status === "blocked");
    const dots = findAll(page.at("asked-1"), (el) => style(el, "bg") === needs_words);
    assert.equal(dots.length, 0, "the red dot is by its column's name");
    page.click("asked-1");
    assert.equal(text(page.at("asked-1")).includes("Waiting for your answer"), status === "blocked");
  }
});

test("a sidebar that never spoke keeps Working after the loading screen times out", async () => {
  const at = Date.now(),
    page = await mod(
      [want(1, "working", 600_000, { by: "nav" }), want(2, "working", 600_000, { by: "nav", did: at - 1000 })],
      {
        shared: { [WORK]: { at, agents: [{ address: "n", name: "nav", state: "working" }], loose: [] } },
      },
    );
  delete host.state.shared[NEEDS];
  page.it.skeleton.over = true;
  page.it.awake = at - 9000;
  page.draw();
  assert.deepEqual(columns(page), ["Working1", "Waiting1"]);
  assert.match(text(page.at("asked-2")), /Waiting for a check/);
  assert.doesNotMatch(text(page.at("section-asked")), /Status unavailable/);
  page.click("asked-as-list");
  assert.equal(text(page.at("asked-group-working")), "Working1");
  assert.doesNotMatch(text(page.at("section-asked")), /Status unavailable/);
});

test("before the sidebar reports, the list and board keep working requests where the log put them", async () => {
  const at = Date.now(),
    page = await mod([want(1, "working", HOUR, { by: "nav" }), want(2, "working")], {
      shared: { [WORK]: { at, agents: [{ address: "n", name: "nav", state: "idle" }], loose: [] } },
    });
  assert.deepEqual(columns(page), ["Working2"]);
  assert.doesNotMatch(text(page.at("section-asked")), /Status unavailable/);
  host.state.shared[NEEDS] = { at, ...CLEAR };
  page.click("asked-as-list");
  assert.equal(text(page.at("asked-group-working")), "Working2");
  assert.doesNotMatch(text(page.at("section-asked")), /Status unavailable/);
  host.state.shared[NEEDS] = { at, ...CLEAR, atWork: [] };
  assert.equal(text(page.at("asked-group-next")), "Not started2");
});

test("stale status, pending checks and background work never claim a request is active", async () => {
  const list = [want(1, "working", HOUR, { by: "nav" }), want(2, "working", HOUR, { by: "nav", did: Date.now() })];
  for (const more of [
    { stale: true, atWork: ["nav"] },
    { at: Date.now() - HOUR, atWork: ["nav"] },
  ]) {
    const page = await mod(list, { shared: { [NEEDS]: { ...CLEAR, at: Date.now(), ...more } } });
    assert.deepEqual(columns(page), ["Waiting2"]);
    assert.match(text(page.at("asked-1")), /Status unavailable/);
    assert.match(text(page.at("asked-2")), /Waiting for a check/);
    page.click("asked-1");
    assert.match(text(page.at("asked-1")), /Status unavailable/);
  }
  const page = await mod(list, {
    shared: { [NEEDS]: { ...CLEAR, at: Date.now(), atWork: ["nav"], checks: { 2: { who: null, has: false } } } },
  });
  assert.deepEqual(columns(page), ["Working1", "Waiting1"]);
  assert.match(text(page.at("asked-2")), /Checked once HQ is open/);
  page.click("asked-as-list");
  assert.match(text(page.at("asked-2")), /Checked once HQ is open/);
  const sent = await mod(list, {
    shared: { [NEEDS]: { ...CLEAR, at: Date.now(), atWork: ["nav"], checks: { 2: { who: "Nav", has: true } } } },
  });
  assert.deepEqual(columns(sent), ["Working2"]);
  assert.match(text(sent.at("asked-2")), /Nav is checking it/);
});

test("a card at work says the step its session is at, and nothing where none is known", async () => {
  const { stepsOf } = await loadMod("../shared/steps.js"),
    { requestsAs } = await loadMod("tc-docs/asked-board.js"),
    list = [
      want(1, "working", HOUR, { by: "nav" }),
      want(2, "working", HOUR, { by: "gone" }),
      want(3, "working"),
      want(4, "needs-you", HOUR, { by: "nav" }),
    ],
    page = await mod(list),
    says = (step, state = "working", atWork = ["nav"]) => {
      const crew = { all: [{ name: "nav", address: "nav", state, steps: step && stepsOf(step) }] },
        needs = { ...page.it.needs, atWork, stale: false },
        view = { ...page.it, needs, rest: null, crew, requests: list, held: { asks: null } },
        { cards, says } = requestsAs(view, "Your requests");
      return cards.toSorted((a, b) => a.id - b.id).map((card) => says(card).step);
    };
  assert.deepEqual(says({ now: "build" }), ["Build", null, null, null]);
  assert.deepEqual(says({ now: "review" }, "blocked", []), ["Review", null, null, null]);
  assert.deepEqual(says({ now: "build" }, "finished", []), [null, null, null, null], "it waits its turn");
  assert.deepEqual(says(null), [null, null, null, null]);
});

test("Working pairs a known step with its own time, including work in the cloud", async () => {
  const { stepsOf } = await loadMod("../shared/steps.js"),
    { howLong } = await loadMod("tc-side/step-times.js"),
    now = Date.now(),
    agent = (name, step, time) => ({
      name,
      address: name,
      state: "working",
      since: now - HOUR,
      steps: step && stepsOf({ now: step }),
      time,
    }),
    agents = [
      agent("nav", "build", howLong("build", 12 * 60_000, [], now - HOUR, now)),
      agent("pay", "review", null),
      agent("other", null, null),
    ],
    cloud = [
      { id: "remote", name: "banner", stands: "working", note: { step: "uat", since: now - 64 * 60_000, at: now } },
    ],
    list = ["nav", "pay", "banner", "other", "gone"].map((by, i) => want(i + 1, "working", HOUR, { by, on: "inbox" })),
    page = await mod(list, {
      shared: {
        [NEEDS]: { at: now, ...CLEAR, atWork: ["nav", "pay", "banner", "other"] },
        [WORK]: { at: now, agents, cloud, loose: [] },
      },
    }),
    read = (n) => text(page.at(`asked-${n}`));
  assert.equal(read(1), "Ask 1InboxBuild\u200312m");
  assert.equal(read(2), "Ask 2InboxReview", "the agent's hour at work isn't the step's time");
  assert.equal(read(3), "Ask 3InboxUAT\u20031h 4m");
  assert.equal(read(4), `Ask 4Inbox${day(list[3].at)}`);
  assert.equal(read(5), "Ask 5InboxWaiting its turn");
  assert.ok(icons(page.at("asked-1")).includes("ring.svg"));
  assert.ok(icons(page.at("asked-5")).includes("circle-dots.svg"));
  page.click("asked-1");
  assert.match(read(1), /InboxBuild\u200312m$/, "the step stays in sight beside the label when open");
});

test("a cloud session waiting on a question keeps its own step and mark", async () => {
  const at = Date.now(),
    cloud = [
      { id: "remote", name: "banner", stands: "blocked", state: "needs", note: { step: "review", at } },
      { id: "other", name: "cart", stands: "blocked", state: "needs" },
    ],
    page = await mod([want(1, "working", HOUR, { by: "banner" }), want(2, "working", HOUR, { by: "cart" })], {
      shared: {
        [NEEDS]: { at, ...CLEAR, atWork: [] },
        [WORK]: { at, agents: [], cloud, loose: [] },
      },
    });
  assert.equal(text(page.at("asked-1")), "Ask 1EverydayReview");
  assert.ok(!icons(page.at("asked-1")).includes("circle-dots.svg"));
  assert.doesNotMatch(text(page.at("asked-2")), /Waiting its turn/);
  page.click("asked-1");
  assert.match(text(page.at("asked-1")), /stopped and needs you/);
  page.click("asked-2");
  assert.match(text(page.at("asked-2")), /stopped and needs you/);
});

test("opening a working card keeps the status of the newest terminal with its name", async () => {
  const { stepsOf } = await loadMod("../shared/steps.js"),
    at = Date.now(),
    agents = [
      { address: "older", name: "nav", state: "blocked", steps: stepsOf({ now: "plan" }) },
      { address: "newer", name: "nav", state: "working", steps: stepsOf({ now: "build" }) },
    ],
    page = await mod([want(1, "working", HOUR, { by: "nav" })], {
      terminals: agents.map(({ address, name }, i) => ({
        address,
        name,
        created_ms: at - 1000 + i,
        state: "live",
        labels: {},
        program: { agent: true },
      })),
      shared: {
        [NEEDS]: { at, ...CLEAR, atWork: ["nav"] },
        [WORK]: { at, agents, loose: [] },
      },
    });
  assert.match(text(page.at("asked-1")), /Build$/);
  page.click("asked-1");
  assert.doesNotMatch(text(page.at("asked-1")), /stopped and needs you/);
});

test("a long title is cut at three lines and whole once the card is open", async () => {
  const title = "Move every saved card and billing address to the new checkout tables, one country at a time, slowly "
      .repeat(2)
      .trim(),
    page = await mod([want(1, "working", HOUR, { title }), want(2, "next")]);
  assert.match(text(page.at("asked-1")), /…/);
  page.click("asked-1");
  assert.equal(text(page.at("asked-1")).replaceAll(" ", "").includes(title.replaceAll(" ", "")), true);
});

// A turn of the wheel over a column, as Herdr gives it: to what's inside first, then to the list that scrolls, which moves before its own handler
// runs, and then to the page. Says how far the column and the page went.
const thePage = (page) => findAll(page.draw(), (n) => n.elementId === "page-home" && n.handlers.on_scroll_wheel)[0];
function turnOver(page, id, y, { x = 0, shift = false } = {}) {
  const e = { delta: { x, y }, modifiers: { shift }, touch_phase: "moved" },
    name = `board-scroll-requests-${id}`,
    scroll = page.it.board.scrollOf(`requests-${id}`),
    was = scroll.y,
    { stop_propagation } = page.cx;
  let goes = true;
  page.cx.stop_propagation = () => (goes = false);
  const list = page.at(name),
    hears = (el) => goes && el?.handlers.on_scroll_wheel?.(e, page.cx);
  hears(page.at(`${name}-in`));
  if (goes && list.calls.some(([call]) => call === "overflow_y_scroll"))
    scroll.y = Math.max(0, Math.min(scroll.content - scroll.viewport, scroll.y - (y || x)));
  hears(list);
  hears(page.at("board"));
  hears(thePage(page));
  page.cx.stop_propagation = stop_propagation;
  return { column: scroll.y - was, page: goes ? -y : 0 };
}
const forty = () => Array.from({ length: 40 }, (_, i) => want(i + 1, "next", (i + 2) * HOUR));
async function longOne(list = forty()) {
  const page = await mod(list),
    scroll = page.it.board.scrollOf("requests-next");
  page.draw();
  Object.assign(scroll, { content: 4000, viewport: 600 });
  // Its timers wait till a test says that the wheel has rested.
  const due = [];
  page.cx.timer.after = (ms, then) => due.push({ ms, then });
  return {
    page,
    scroll,
    rested: (test) =>
      later(300, async () => {
        for (const { then } of due.splice(0)) then(page.cx);
        page.draw();
        await test();
      }),
  };
}

test("a column with more than fits scrolls with no press, and draws only what's near", async () => {
  const { page } = await longOne(),
    near = cards(page, "next").length;
  assert.ok(near > 5 && near < 40, `${near} are drawn`);
  assert.doesNotMatch(text(page.at("board")), /Show (all|less)/);
  assert.equal(columns(page)[0], "Not started40");
  assert.deepEqual(turnOver(page, "next", -120), { column: 120, page: 0 }, "the first turn moves it at once");
});

test("at its last card a column keeps the turn it's in, and the next one is the page's", async () => {
  const { page, scroll, rested } = await longOne();
  scroll.y = 3350;
  assert.deepEqual(turnOver(page, "next", -120), { column: 50, page: 0 });
  assert.deepEqual(turnOver(page, "next", -120), { column: 0, page: 0 }, "the same swipe, still going");
  await rested(async () => {
    assert.deepEqual(turnOver(page, "next", -120), { column: 0, page: 120 });
    assert.deepEqual(
      turnOver(page, "next", 120),
      { column: 0, page: -120 },
      "turned back at once it's the page's still",
    );
  });
});

test("up from the top of a column is the page's, and a column whose cards all fit never takes the wheel", async () => {
  const { page } = await longOne();
  assert.deepEqual(turnOver(page, "next", 120), { column: 0, page: -120 });
  const few = await mod([want(1, "next"), want(2, "working")]);
  assert.deepEqual(turnOver(few, "next", -120), { column: 0, page: 120 });
  assert.deepEqual(turnOver(few, "next", 120), { column: 0, page: -120 });
});

test("a page that's moving goes on as a column comes under the pointer, till the wheel rests", async () => {
  const { page, rested } = await longOne(),
    turn = { delta: { x: 0, y: -120 }, modifiers: {}, touch_phase: "moved" };
  thePage(page).handlers.on_scroll_wheel(turn, page.cx);
  assert.deepEqual(turnOver(page, "next", -120), { column: 0, page: 120 });
  assert.deepEqual(turnOver(page, "next", -120), { column: 0, page: 120 });
  await rested(async () => assert.deepEqual(turnOver(page, "next", -120), { column: 120, page: 0 }));
});

test("a board has a draggable bar right through to its last column only when it overflows", async () => {
  const { page } = await longOne([...forty(), want(50, "working"), want(51, "needs-you"), want(52, "answered")]),
    { strip } = page.it.board,
    cx = { notify() {}, stop_propagation() {}, timer: { after() {} } };
  assert.ok(page.at("board-thumb"));
  page.at("board-thumb").handlers.on_mouse_down({ position: { x: 0 } }, cx);
  page.draw();
  page.at("board-thumb").handlers.on_window_mouse_move({ position: { x: 2000 }, pressed_button: "left" }, cx);
  page.at("board-thumb").handlers.on_window_mouse_up({}, cx);
  assert.equal(strip.atEnd, true);
  assert.equal(strip.drag, null);
  page.at("board-thumb").handlers.on_mouse_down({ position: { x: 0 } }, cx);
  strip.leave();
  assert.ok(strip.isStill);
  const { page: one } = await longOne();
  assert.ok(!one.at("board-thumb"));
});

test("a swipe sideways over a long column moves the board, and the column not a pixel", async () => {
  const { page } = await longOne([...forty(), want(50, "working"), want(51, "needs-you"), want(52, "answered")]),
    { strip } = page.it.board;
  assert.equal(strip.fits, false);
  assert.deepEqual(turnOver(page, "next", 0, { x: -90 }), { column: 0, page: 0 });
  assert.ok(strip.at > 0);
  const { page: one } = await longOne();
  assert.ok(one.it.board.strip.fits);
  assert.equal(turnOver(one, "next", 0, { x: -90 }).column, 0, "nor with nowhere for the board to go");
});

test("a column that scrolls is cut inside a card, and fades where there's more", async () => {
  const { page } = await longOne(),
    { now } = page.it.board.columns.get("requests-next"),
    tops = now.cards.slice(0, 20).reduce((all, card) => [...all, all.at(-1) + now.guess(card)], [0]),
    cut = tops.findLast((top) => top <= now.tall);
  assert.ok(now.tall - cut >= 24, "a line of the next one's title shows");
  assert.ok(
    findAll(page.at("board-column-requests-next-box"), (n) => n.arg?.id === "board-scroll-requests-next-more").length,
  );
});

test("a card you open far down stays drawn as its column goes back up, and the board gets as much taller", async () => {
  const { page, scroll } = await longOne();
  page.click("asked-38");
  const row = page.at("board-row-requests-next-38"),
    tall = () =>
      Math.max(
        ...findAll(page.at("board-column-requests-next-box"), (n) => style(n, "min_h") > 100).map((n) =>
          style(n, "min_h"),
        ),
      ),
    was = tall();
  row.handlers.on_size_change({ height: 500 }, page.cx);
  assert.ok(tall() > was + 300, `${was} and then ${tall()}`);
  scroll.y = 3000;
  page.it.board.columns.get("requests-next").now.tops = null;
  assert.ok(cards(page, "next").includes("asked-38"));
});

test("every column has a scroll of its own, made before any draw", async () => {
  const { Board } = await loadMod("tc-docs/board-view.js"),
    board = new Board(),
    many = board.spare.length;
  assert.ok(many >= 16, "your requests' four and another list's twelve");
  const all = Array.from({ length: many + 1 }, (_, i) => board.scrollOf(`c${i}`));
  assert.equal(new Set(all.slice(0, many)).size, many);
  assert.equal(all[many], all[0], "one more takes the first one's");
  assert.equal(board.scrollOf("c5"), all[5]);
});

test("a swipe and Shift with the wheel go sideways, and an ordinary wheel is the page's", () => {
  const strip = new BoardStrip(),
    cx = { stopped: 0, stop_propagation: () => cx.stopped++, notify() {}, timer: { after() {} }, spawn() {} };
  strip.stands("requests", ["a", "b", "c", "d", "e", "f"], { whole: 4, pitch: 250 });
  assert.equal(strip.wheel(wheel(0, -120), cx), false);
  assert.deepEqual([strip.at, cx.stopped], [0, 0]);
  strip.wheel(wheel(-125, 0), cx);
  assert.ok(strip.at > 0);
  assert.equal(cx.stopped, 1, "and the page stays where it is");
  const was = strip.at;
  strip.wheel(wheel(0, -125, true), cx);
  assert.ok(strip.at > was, "Shift with the wheel");
  strip.stands("requests", ["a", "b"], { whole: 4, pitch: 250 });
  assert.equal(strip.wheel(wheel(-125, 0), cx), false, "with all of it in sight there's nowhere to go");
});

test("dragging the empty board moves it to a column's edge, and a press on a card never does", () => {
  const strip = new BoardStrip(),
    cx = { notify() {}, stop_propagation() {}, timer: { after() {} }, spawn() {} },
    at = (x) => ({ position: { x, y: 0 }, pressed_button: "left" });
  strip.stands("requests", ["a", "b", "c", "d", "e", "f"], { whole: 4, pitch: 250 });
  strip.onCard = true;
  strip.down(at(900), cx);
  strip.drags(at(500), cx);
  assert.equal(strip.at, 0);
  strip.down(at(900), cx);
  strip.drags(at(898), cx);
  assert.equal(strip.at, 0, "a press that shakes a little is no drag");
  strip.drags(at(700), cx);
  assert.equal(strip.at, 200 / 250);
  strip.up(cx);
  assert.equal(strip.drag, null);
  assert.equal(strip.first, "b", "it goes on to the nearest one");
  strip.down(at(900), cx);
  strip.drags({ ...at(400), pressed_button: null }, cx);
  assert.equal(strip.drag, null, "let go outside the window");
});

test("the place is kept by its column when others come and go, and for the next time", () => {
  localStorage.removeItem("home.board.at");
  const cx = { notify() {}, timer: { after() {} }, spawn() {} },
    all = ["a", "b", "c", "d", "e", "f"],
    strip = new BoardStrip();
  strip.stands("requests", all, { whole: 3, pitch: 250 });
  strip.step(1, cx);
  assert.deepEqual([strip.at, strip.first], [2, "c"]);
  strip.moving = null;
  strip.stands("requests", ["b", "c", "d", "e", "f"], { whole: 3, pitch: 250 });
  assert.equal(strip.at, 1, "one that's gone from its left moves nothing in sight");
  const again = new BoardStrip();
  again.stands("requests", all, { whole: 3, pitch: 250 });
  assert.equal(again.at, 2);
  again.stands("other", ["x", "y", "z", "w"], { whole: 3, pitch: 250 });
  assert.equal(again.at, 0, "another list has a place of its own");
});

test("a card that changes state opens in its new column as it closes in the old one, and nothing moves under the pointer", async () => {
  const one = want(1, "next"),
    page = await mod([one, want(2, "next"), want(3, "working")]);
  assert.deepEqual(cards(page, "next"), ["asked-2", "asked-1"]);
  const hovers = page.at("section-asked").handlers;
  hovers.on_mouse_move({}, page.cx);
  page.held.list = [{ ...one, stands: "working", at: Date.now() }, want(2, "next"), want(3, "working")];
  assert.deepEqual(cards(page, "next"), ["asked-2", "asked-1"], "not while the pointer is on it");
  hovers.on_hover(false, page.cx);
  page.draw();
  assert.ok(cards(page, "working").includes("asked-1"));
  assert.deepEqual(columns(page), ["Not started1", "Working2"]);
});

test("a card changing columns keeps both places still until it has landed, even when the first column empties or fills", async (t) => {
  const { setStill } = await import("../../shared/motion.js");
  t.after(() => setStill(false));
  for (const still of [false, true]) {
    for (const move of ["empty", "fill", "neither"]) {
      const filling = move === "fill",
        list = [want(1, filling ? "working" : "next"), want(2, "needs-you"), want(3, "working"), want(4, "answered")],
        page = await mod(list, { width: 1532, height: 2160 }),
        { board } = page.it,
        positions = () => {
          page.draw();
          return board.lies.all.map(({ x }) => x - board.strip.px);
        };
      setStill(still);
      if (move === "neither") list.push(want(5, "next"));
      const before = positions();
      list[0] = want(1, filling ? "next" : "working");
      for (const ms of [0, 16, 160, 320]) {
        const during = later(ms, positions);
        if (still && move !== "neither") assert.notDeepEqual(during, before, "reduced motion moves at once");
        else assert.deepEqual(during, before, `${move}, ${ms}ms`);
      }
      const after = later(600, positions);
      if (move === "neither") assert.deepEqual(after, before);
      else assert.ok(filling ? after[1] > before[1] : after[1] < before[1], move);
    }
  }
});

test("Waiting comes and goes only once the card that did it has landed, and at once for one you have open", async (t) => {
  const { setStill } = await import("../../shared/motion.js");
  t.after(() => setStill(false));
  const asleep = (number) => want(number, "working", HOUR, { by: "nav", did: Date.now() });
  for (const [move, still, open] of [
    ["wakes", false],
    ["sleeps", false],
    ["wakes", true],
    ["sleeps", true],
    ["sleeps", false, true],
  ]) {
    const list = [want(1, "next"), want(2, "needs-you"), want(3, "working"), want(4, "answered")],
      wakes = move === "wakes",
      [was, then] = wakes ? [asleep(5), want(5, "working")] : [want(5, "working"), asleep(5)],
      page = await mod([...list, was], { width: 1532, height: 2160 }),
      { board } = page.it,
      stands = () => {
        page.draw();
        return board.lies.all.map(({ id, x }) => [id, x - board.strip.px]);
      };
    setStill(still);
    stands();
    if (open) page.click("asked-5");
    const before = stands(),
      says = `${move}${still ? " with reduced motion" : ""}${open ? " while open" : ""}`;
    assert.equal(board.strip.ids.includes("waiting"), wakes, says);
    page.held.list = [...list, then];
    for (const ms of [0, 16, 160, 320]) {
      const during = later(ms, stands);
      if (still || open) assert.equal(board.strip.ids.includes("waiting"), !wakes, says);
      else assert.deepEqual(during, before, `${says}, ${ms}ms`);
    }
    later(600, stands);
    assert.equal(board.strip.ids.includes("waiting"), !wakes, `${says}, landed`);
    assert.ok(cards(page, wakes ? "working" : "waiting").includes("asked-5"), says);
  }
});

test("what needs you is in sight as Home opens, however narrow it is, and where you left the board is kept", async () => {
  const all = [want(1, "next"), want(2, "working"), want(3, "needs-you"), want(4, "answered")],
    kept = JSON.stringify({ requests: "next" }),
    page = await mod(all, { width: 560, localStorage: { ...BOARD, "home.board.at": kept } }),
    { strip } = page.it.board,
    inSight = () => strip.ids.slice(strip.at, strip.at + strip.whole);
  page.draw();
  assert.ok(strip.whole < 3 && inSight().includes("needs-you"), `${inSight()}`);
  assert.equal(localStorage.getItem("home.board.at"), kept);
  strip.go(0, page.cx);
  strip.moving = null;
  page.draw();
  assert.equal(strip.at, 0, "only as you come");
  page.show("agents");
  page.show("home");
  page.draw();
  page.show("agents");
  page.held.list = all.filter(({ stands }) => stands !== "needs-you");
  page.show("home");
  page.draw();
  assert.equal(strip.at, 0, "back where you left it once nothing needs you");
  page.held.list = all;
  page.show("agents");
  page.show("home");
  page.draw();
  assert.ok(inSight().includes("needs-you"), "and each time you do");
});

test("Needs you fills before Working, and the card you have open stays as wide and where it is", async () => {
  for (const [open, box] of [
    [1, "next"],
    [2, "working"],
    [4, "finished"],
  ]) {
    const all = [want(1, "next"), want(2, "working"), want(4, "answered")],
      page = await mod(all, { width: 840 }),
      { strip } = page.it.board;
    page.draw();
    strip.bringsIn(box, page.cx);
    strip.moving = null;
    page.click(`asked-${open}`);
    page.draw();
    const from = () => Math.round(page.it.board.lies.all[strip.ids.indexOf(box)].x - strip.px),
      was = [strip.pitch, from()];
    page.held.list = [...all, want(3, "needs-you")];
    page.draw();
    assert.deepEqual(strip.ids, ["next", "needs-you", "working", "finished"]);
    assert.deepEqual([strip.pitch, from()], was, box);
    page.draw();
    assert.deepEqual(from(), was[1], `${box} in the next draw too`);
    page.click(`asked-${open}`);
    page.draw();
    assert.equal(page.it.board.kept.many, 4, "laid out anew once it's shut");
  }
});

test("at its end the last column stops at the edge of its room, and the card you have open there doesn't move for another", () => {
  const strip = new BoardStrip(),
    cx = { timer: { after: () => ({}) }, notify() {} },
    room = 3 * 250 - GAP + 40,
    right = () => strip.starts.at(-1) - GAP - strip.px;
  strip.stands("requests", ["a", "b", "c", "d"], { whole: 3, pitch: 250, room });
  assert.equal(strip.px, 0);
  strip.step(1, cx);
  strip.moving = null;
  assert.equal(right(), room);
  assert.ok(strip.atEnd);
  const from = () => strip.starts[strip.ids.indexOf("d")] - strip.px,
    was = from(),
    five = ["a", "b", "new", "c", "d"];
  for (const _ of "twice") {
    strip.stands("requests", five, { whole: 3, pitch: 250, room, anchor: "d" });
    assert.ok(Math.abs(from() - was) < 0.01, `${was} and then ${from()}`);
  }
  strip.stands("requests", five, { whole: 3, pitch: 250, room });
  assert.equal(right(), room, "and once it's shut");
});

test("every column that shows has its cards, one that peeks and one that opens beside an open card too", async () => {
  const all = [want(1, "next"), want(2, "working"), want(3, "needs-you"), want(4, "answered")],
    page = await mod(all);
  page.draw();
  assert.deepEqual([page.it.board.strip.at, page.it.board.strip.whole], [0, 3]);
  const { strip, lies } = page.it.board;
  assert.ok(lies.room - 3 * strip.pitch >= 124, "the peek has room for the Finished heading");
  assert.deepEqual(cards(page, "finished"), ["asked-4"], "only its edge shows");
  const one = await mod([want(2, "working")]);
  one.click("asked-2");
  one.held.list = [want(2, "working"), want(3, "needs-you")];
  one.draw();
  assert.deepEqual(cards(one, "needs-you"), ["asked-3"]);
});

test("only a focused board takes left and right, leaving the page keys and typing alone", async () => {
  const page = await mod([want(1, "next"), want(2, "working"), want(3, "needs-you"), want(4, "answered")]);
  const { docs, cx } = page,
    { strip } = page.it.board;
  let taken = 0;
  cx.stop_propagation = () => taken++;
  const key = (keystroke) => docs.key({ key: keystroke, keystroke }, cx);
  page.draw();
  docs.handle.is_focused = () => true;
  key("right");
  assert.equal(strip.at, 1);
  for (const press of ["right", "down", "pageup"]) key(press);
  docs.handle.is_focused = () => false;
  key("left");
  assert.equal(strip.at, 1);
  docs.handle.is_focused = () => true;
  key("left");
  assert.equal(strip.at, 0);
  page.click("asked-as-list");
  key("right");
  assert.equal(taken, 2);
});

test("an open card keeps its width when more columns arrive and three fit again when it closes", async () => {
  const page = await mod([want(1, "next")], { width: 1920 }),
    { strip } = page.it.board;
  page.click("asked-1");
  page.draw();
  const pitch = strip.pitch;
  page.held.list = [want(1, "next"), want(2, "working"), want(3, "needs-you"), want(4, "answered")];
  page.draw();
  assert.equal(strip.pitch, pitch);
  assert.equal(strip.whole, 2);
  assert.ok(page.it.board.lies.room - 2 * pitch >= 36);
  page.click("asked-1");
  page.draw();
  assert.equal(strip.whole, 3);
  assert.ok(page.it.board.lies.room - 3 * strip.pitch >= 124);
  assert.deepEqual(cards(page, "finished"), ["asked-4"]);
});

test("a card that left the board while it was open has no say in how wide the columns are", async () => {
  const page = await mod([want(1, "next"), want(2, "working")]);
  page.click("asked-1");
  page.held.list = [want(2, "working")];
  page.draw();
  page.held.list = [want(5, "next"), want(2, "working"), want(3, "needs-you"), want(4, "answered")];
  page.draw();
  page.draw();
  assert.equal(page.it.board.kept.many, 4);
});

test("a page that starts to move draws no more than the columns that show", async () => {
  const { Board } = await loadMod("tc-docs/board-view.js"),
    board = new Board(),
    own = { entity: {} },
    told = [],
    cx = { notify: (one) => told.push(one ?? "the whole page"), timer: { after: (_ms, then) => then(cx) } };
  board.views = new Map([["board-column-a", own]]);
  for (const id of ["a", "b"]) board.column(id).now = { isLong: true };
  board.turns.at = 0;
  cx.timer.after = () => {};
  board.turned(cx);
  assert.deepEqual(told, [own.entity]);
});

test("every project has the same columns, even where it has nothing in them", async () => {
  const { drawBoard, Board } = await loadMod("tc-docs/board-view.js"),
    page = await mod([want(1, "next")]),
    board = new Board(),
    names = (of, state) => {
      const source = {
        id: "requests",
        of,
        name: "",
        columns: [{ id: "a" }, { id: "b" }],
        cards: [{ id: "1", title: "One", state }],
      };
      return drawBoard(page.it.t ?? {}, { board }, source, { room: 1000, left: 0, beyond: 40 }).all.map(
        ({ name, id }) => id,
      );
    };
  assert.deepEqual(names("shop", "a"), ["requests-a", "requests-b"]);
  assert.deepEqual(names("shop", "b"), ["requests-a", "requests-b"], "one that empties keeps its place");
  assert.deepEqual(names("billing", "b"), ["requests-a", "requests-b"]);
});

test("a draw of the board works out no request again that stayed as it was", async () => {
  let reads = 0;
  const list = Array.from({ length: 400 }, (_, i) => {
      const { links, ...ask } = want(i + 1, i < 5 ? "next" : "live", (i + 1) * HOUR);
      return Object.defineProperty(ask, "links", { enumerable: true, get: () => (reads++, links) });
    }),
    page = await mod(list);
  page.draw();
  reads = 0;
  page.draw();
  assert.ok(reads < 400, "each draw went through all you ever asked, and Herdr stopped it at 50 ms (2026-12-26)");
  page.held.list = [{ ...want(1, "next"), title: "Another title" }, ...list.slice(1)];
  page.draw();
  assert.match(text(page.at("section-asked")), /Another title/);
});

test("a column that empties while you're there keeps its place even after you leave", async () => {
  const page = await mod([want(1, "next"), want(2, "working")]);
  assert.deepEqual(columns(page), ["Not started1", "Working1"]);
  page.held.list = [want(1, "working"), want(2, "working")];
  assert.deepEqual(headings(page), ["Not started0", "Needs you0", "Working2", "Finished0"]);
  const place = page.at("board-empty-requests-next"),
    card = findAll(page.at("board"), (n) => /^board-row-requests-working-/.test(n.elementId ?? ""))[0];
  assert.equal(text(place), "Nothing here");
  assert.ok(card && style(place, "h") >= 60, "as tall as a short card");
  assert.ok(!place.handlers?.on_click && !place.handlers?.on_hover, "and there's nothing to press");
  page.show("agents");
  page.show("home");
  assert.deepEqual(headings(page), ["Not started0", "Needs you0", "Working2", "Finished0"]);
});

test("a column and its cards are drawn again when what they say changes", async () => {
  const page = await mod([want(1, "next"), want(2, "working"), want(3, "needs-you")]),
    stale = keepRows(page.cx, page.it.views, () => page.draw());
  assert.deepEqual(stale(), []);
  for (const list of [
    [want(1, "next", 2 * HOUR, { title: "Other words" }), want(2, "working"), want(3, "needs-you")],
    [want(1, "next", 2 * HOUR, { more: "A note now" }), want(2, "working"), want(3, "needs-you")],
    [want(1, "next", 2 * HOUR, { links: ["https://example.com/a"] }), want(2, "working"), want(3, "needs-you")],
    [want(1, "next"), want(2, "working", HOUR, { by: "nav-flicker" }), want(3, "needs-you")],
    [want(1, "working"), want(2, "working"), want(3, "needs-you")],
  ]) {
    page.held.list = list;
    assert.deepEqual(stale(), [], JSON.stringify(list.map(({ title, more, stands }) => [title, more, stands])));
  }
});

test("a card is drawn again when its request was begun elsewhere, or its session is on another terminal", async () => {
  const { start } = await loadMod("../shared/request-do.js"),
    ask = want(1, "needs-you", HOUR, { links: ["https://domains.example.com/shop"], went: 1 }),
    page = await mod([ask, want(2, "working", HOUR, { by: "nav-flicker" })]),
    stale = keepRows(page.cx, page.it.views, () => page.draw());
  assert.match(text(page.at("asked-1")), /^(?!.*I've done it)/);
  start(ask);
  await later(2500, async () => {
    assert.deepEqual(stale(), []);
    page.draw();
    assert.match(text(page.at("asked-1")), /I've done it/);
  });
});

test("in the timeline every row keeps the same room for its hour, so what's before it ends on one line", async () => {
  const page = await mod(
    [1, 2.4, 30].map((hours, i) => want(i + 1, "working", HOUR, { asked: Date.now() - hours * HOUR })),
  );
  page.click("asked-as-timeline");
  const wide = findAll(page.at("section-asked"), (n) => /^asked-\d+-when$/.test(n.elementId ?? "")).map((n) =>
    style(n, "w"),
  );
  assert.equal(wide.length, 3);
  assert.equal(new Set(wide).size, 1, `${wide}`);
});

// ---- what went live today besides

const live = (id, by, title, ago = HOUR, more = {}) => ({
  id,
  kind: "shipped",
  at: Date.now() - ago,
  by,
  title,
  change: null,
  repo: "shop",
  links: [],
  ...more,
});
const today = (page) => [
  ...new Set(
    findAll(page.at("section-asked"), (n) => /^(asked-\d+|landed-s\d+)$/.test(n.elementId ?? "")).map(
      (n) => n.elementId,
    ),
  ),
];

test("what came of a request is said once, as that request, and the rest that went live is beside it", async () => {
  const { landedOn } = await loadMod("../shared/landed.js"),
    entries = [
      live("s1", "nav", "The menu stays", HOUR),
      live("s2", "nav", "A test for it", 4 * HOUR),
      live("s3", "pay", "Refunds go out", 2 * HOUR),
      live("s4", "hq", "The board landed", 3 * HOUR),
    ],
    alone = (...asks) => landedOn(entries, asks).alone.map(({ entry }) => entry.id);
  assert.deepEqual(alone(), ["s1", "s2", "s3", "s4"]);
  assert.deepEqual(alone(want(1, "live", 0.9 * HOUR, { by: "nav", went: Date.now() - 0.9 * HOUR })), [
    "s2",
    "s3",
    "s4",
  ]);
  assert.deepEqual(alone(want(1, "live", 9 * HOUR, { by: null, title: "refunds go out" })), ["s1", "s2", "s4"]);
  assert.deepEqual(alone(want(1, "working", HOUR, { by: "nav", went: Date.now() - HOUR })), ["s1", "s2", "s3", "s4"]);
  assert.deepEqual(alone(want(1, "live", HOUR, { by: "hq", went: Date.now() - HOUR })), ["s1", "s2", "s3", "s4"]);
});

test("only a request that went live today takes what went live today", async () => {
  const { landedOn } = await loadMod("../shared/landed.js"),
    // Noon is the hour here (test/midday.mjs).
    entries = [live("s1", "nav", "Update the packages", 2 * HOUR)],
    alone = (stands, ago, more = {}) =>
      landedOn(entries, [want(1, stands, ago, { by: "nav", went: Date.now() - ago, ...more })]).alone.map(
        ({ entry }) => entry.id,
      );
  assert.deepEqual(alone("live", 1 * HOUR), [], "marked live an hour after its work was");
  assert.deepEqual(alone("live", 16 * HOUR), ["s1"], "yesterday's stands under Yesterday");
  assert.deepEqual(
    alone("done", 30 * 24 * HOUR, { by: "", title: "Update the packages" }),
    ["s1"],
    "so does last month's",
  );
  assert.deepEqual(alone("answered", 1 * HOUR), ["s1"], "an answer isn't something that went live");
  assert.deepEqual(alone("live", 5 * HOUR), ["s1"], "it was live before this was");
});

test("a change two sessions closed on is the request's all the same", async () => {
  const { landedOn } = await loadMod("../shared/landed.js"),
    entries = [live("s1", "hq", "The menu stays", HOUR), live("s2", "nav", "The menu stays", 2 * HOUR)];
  assert.deepEqual(landedOn(entries, [want(1, "live", HOUR, { by: "nav", went: Date.now() - HOUR })]).alone, []);
});

test("Finished has all that went live, and makes the board no taller than its newest few", async () => {
  const entries = Array.from({ length: 58 }, (_, i) => live(`s${i}`, `one-${i}`, `Change ${i}`, (i + 1) * 60_000)),
    asks = [want(1, "live", 90_000, { went: Date.now() - 90_000 }), want(2, "next")],
    page = await mod(asks, { height: 2100 });
  Object.defineProperty(page.it.log, "entries", { get: () => entries, set() {} });
  assert.deepEqual(columns(page), ["Not started1", "Finished59"]);
  assert.deepEqual(
    today(page).slice(0, 5),
    ["asked-2", "asked-1", ...[0, 1, 2].map((n) => `landed-s${n}`)],
    "one you haven't seen is on top",
  );
  const { now } = page.it.board.columns.get("requests-finished");
  assert.deepEqual([now.first, now.isLong], [7, true]);
  assert.match(text(page.at("landed-s0")), /^Change 0\S+$/, "one nobody asked for says only what it is and when");
  page.click("asked-as-list");
  assert.match(text(page.at("section-asked")), /New since you looked1Mark all as seenAsk 1.*Not started1Finished58$/);
  page.click("asked-group-finished");
  assert.ok(page.at("landed-s0"));
});

test("nothing that lands moves the list while the pointer is on it", async () => {
  const entries = [live("s1", "nav", "The menu stays")],
    page = await mod([want(1, "live", 2 * HOUR), want(2, "next")]);
  let now = entries;
  Object.defineProperty(page.it.log, "entries", { get: () => now, set() {} });
  assert.deepEqual(columns(page), ["Not started1", "Finished2"]);
  const { handlers } = page.at("section-asked");
  handlers.on_mouse_move({}, page.cx);
  page.draw();
  now = [live("s2", "pay", "Refunds go out", 1000), ...entries];
  assert.deepEqual(columns(page), ["Not started1", "Finished2"]);
  handlers.on_hover(false, page.cx);
  assert.deepEqual(columns(page), ["Not started1", "Finished3"]);
});

// ---- another list of work

const TICKETS = {
  columns: [
    { id: "doing", name: "In progress", mark: "working" },
    { id: "done", name: "Done", mark: "done" },
  ],
  cards: [
    {
      id: "1",
      title: "Refunds go out twice",
      state: "doing",
      person: "Rosa Lind",
      priority: "Urgent",
      kind: "Bug",
      when: "2026-12-20T10:00:00Z",
      link: "https://tickets.example.com/1",
      note: "Only on Fridays",
    },
    { id: "2", title: "A map of the parcel's way", state: "done" },
  ],
};
function homeWith(file) {
  const home = tempFolder("board-");
  mkdirSync(`${home}/.config/tc`, { recursive: true });
  if (file !== undefined)
    writeFileSync(`${home}/.config/tc/board.json`, typeof file === "string" ? file : JSON.stringify(file));
  return home;
}
const NAMED = { name: "Tickets", command: ["node", "/home/you/bin/tickets.mjs"] };
// `answers` has what each run says, the last one for every run after it.
async function other(file, answers = [TICKETS], { localStorage = BOARD, home = homeWith(file), ...more } = {}) {
  const runs = [],
    page = await mod([want(1, "next")], {
      home,
      localStorage,
      // It's started by run-list.mjs, which ends all of it at the limit.
      exec: async (node, [starts, ms, program, ...args], options) => {
        if (!/\/run-list\.mjs$/.test(starts)) return { code: 1, stdout: "", stderr: "no" };
        assert.ok(
          node === "node" && Number(ms) < options.timeout,
          "it's over before Herdr ends only the first program",
        );
        runs.push([program, args, options]);
        const said = answers.length > 1 ? answers.shift() : answers[0];
        if (said instanceof Error) throw said;
        if (said instanceof Promise) return said; // One that never ends.
        return typeof said === "string"
          ? { code: 0, stdout: said, stderr: "" }
          : (said.code ?? 0)
            ? said
            : { code: 0, stdout: JSON.stringify(said), stderr: "" };
      },
      ...more,
    });
  page.cx.sleep = async () => {};
  // The file is read from the disk, which takes as long as it does.
  const settle = async () => {
    do await page.settle();
    while (page.it.other.looking);
    await page.settle();
  };
  page.tick();
  await settle();
  return { ...page, settle, runs, home };
}

test("with no file nothing runs and there's no more to pick", async () => {
  const page = await other(undefined);
  assert.deepEqual(page.runs, []);
  assert.equal(page.at("asked-as-other"), null);
  for (const key of ["home.board.said", "home.board.named", "home.board.next"]) assert.ok(!localStorage.getItem(key));
});

test("the command in the file runs straight, and its cards fill the same board in its own columns", async () => {
  const page = await other(NAMED);
  assert.deepEqual(
    page.runs.map(([program, args]) => [program, args]),
    [["node", ["/home/you/bin/tickets.mjs"]]],
  );
  assert.ok(page.runs[0][2].timeout > 0, "one that hangs is given up");
  assert.equal(text(page.at("asked-as-other")), "Tickets");
  page.click("asked-as-other");
  assert.deepEqual(columns(page), ["In progress1", "Done1"]);
  const [card] = findAll(page.at("section-asked"), isCard);
  assert.match(text(card), /^Refunds go out twiceOnly on FridaysRosa Lind/);
  assert.match(text(page.at("section-asked")), /Tickets\d open.*Checked \d/);
  page.click(card.elementId);
  assert.match(text(page.at(card.elementId)), /Bug, Urgent priority, with Rosa Lind/);
  page.click(`${card.elementId}-go`);
  assert.deepEqual(page.opened, ["https://tickets.example.com/1"]);
});

const LINK = "https://tickets.example.com/7",
  ticket = (more) => ({ id: "7", title: "Refunds go out twice", state: "doing", ...more });
async function withTicket(more) {
  const page = await other(NAMED, [{ columns: TICKETS.columns, cards: [ticket(more)] }], {
    localStorage: { ...BOARD, "home.asked": "other" },
  });
  const [card] = findAll(page.at("section-asked"), isCard);
  return { page, card, id: card.elementId };
}

test("a ticket's number is the first thing on its card, and a press on it opens the ticket and not the card", async () => {
  const { page, card, id } = await withTicket({ number: "ABC-41", link: LINK });
  assert.match(text(card), /^ABC-41Refunds go out twice/);
  assert.ok(icons(page.at(`${id}-number`)).includes("arrow-up-right.svg"));
  assert.equal(page.at(`${id}-to`), null, "one way to it is enough");
  let stopped = 0;
  page.at(`${id}-number`).handlers.on_click({}, { ...page.cx, stop_propagation: () => stopped++ });
  assert.deepEqual(page.opened, [LINK]);
  assert.equal(stopped, 1, "or the card would open as well");
  assert.doesNotMatch(text(page.at(id)), /Open/, "the card stays shut");
});

test("a number with no page to go to is only words, and a card without one is as it was", async () => {
  const bare = await withTicket({ number: "ABC-41", link: "javascript:alert(1)" });
  assert.match(text(bare.card), /^ABC-41/);
  assert.equal(bare.page.at(`${bare.id}-number`), null);
  const none = await withTicket({ link: LINK });
  assert.match(text(none.card), /^Refunds/);
  assert.ok(none.page.at(`${none.id}-to`), "its link is in its corner");
});

test("every priority a list gives has its mark on the shut card, the high ones brighter, with its word on hover", async () => {
  const { levelOf, priorityMark } = await loadMod("tc-docs/ticket-marks.js"),
    drawn = (says, isOver) => {
      const mark = priorityMark({ foreground: "bright", dim: "quiet" }, "a", says, isOver);
      return style(findAll(mark, (n) => style(n, "text_color"))[0], "text_color");
    };
  for (const [says, mark] of [
    ["Urgent", "urgent"],
    ["High", "high"],
    ["Medium", "medium"],
    ["Low", "low"],
    ["Someday", "other"],
  ]) {
    const { page, card, id } = await withTicket({ priority: says }),
      el = page.at(`${id}-priority`);
    assert.deepEqual(icons(el), [`priority-${mark}.svg`]);
    assert.doesNotMatch(text(card), new RegExp(says), "its word isn't on the card");
    assert.equal(el.calls.find(([name]) => name === "accessibility_label")[1][0], `${says} priority`);
    page.click(id);
    assert.match(text(page.at(id)), new RegExp(`${says} priority`));
  }
  assert.deepEqual(
    ["Urgent", "High", "Medium", "Low", "Someday"].map((says) => drawn(says)),
    ["bright", "bright", "quiet", "quiet", "quiet"],
  );
  assert.equal(drawn("Urgent", true), "quiet", "a finished one asks for nothing");
  assert.deepEqual(
    ["Highest", "P0", "P1 - soon", "normal", "Lowest", "p3", "Not urgent"].map((says) => levelOf(says).mark),
    ["urgent", "urgent", "high", "medium", "low", "low", "other"],
  );
  for (const none of ["None", "No priority", null]) {
    const { page, id } = await withTicket({ priority: none });
    assert.equal(page.at(`${id}-priority`), null);
  }
});

test("the two boards are neighbors, and an ordered second list fades at both page edges", async () => {
  const ids = ["later", "first", "last", "now", "soon", "end"],
    page = await other(
      NAMED,
      [
        {
          columns: ids.map((id) => ({ id, name: id })),
          cards: ids
            .slice(1)
            .reverse()
            .map((state) => ({ state, title: state })),
        },
      ],
      { width: 700, localStorage: { ...BOARD, "home.asked": "other" } },
    );
  assert.match(text(page.at("section-asked")), /ListBoardTicketsTimeline/);
  assert.deepEqual(
    headings(page),
    ids.map((id, i) => id + Number(i > 0)),
  );
  assert.ok(page.at("board-fades-right"));
  assert.ok(page.at("board-thumb"));
  const { strip } = page.it.board;
  strip.go(strip.end, page.cx);
  strip.moving = null;
  assert.ok(page.at("board-fades-left"));
  assert.equal(page.at("board-fades-right"), null);
  const { all, room } = page.it.board.lies;
  assert.equal(all.at(-1).x + all.at(-1).each - strip.px, room);
});

test("a column out of sight is as tall as it is once drawn, so the board stays as tall while it goes sideways", async () => {
  const ids = ["a", "b", "c", "d", "e", "f"],
    card = (id, state) => ({ id, title: "One", state }),
    page = await other(
      NAMED,
      [
        {
          columns: ids.map((id) => ({ id, name: id, mark: "ready" })),
          cards: [
            ...ids.map((id) => card(`${id}1`, id)),
            ...Array.from({ length: 30 }, (_, i) => card(`f${i + 2}`, "f")),
          ],
        },
      ],
      { width: 700, localStorage: { ...BOARD, "home.asked": "other" } },
    ),
    [one, long] = ["e", "f"].map((id) => {
      const [box] = findAll(page.at("board"), (n) => new RegExp(`^board-column-.*-${id}-box$`).test(n.elementId ?? ""));
      return style(box, "h") - NAMES;
    });
  assert.ok(one > 0 && long > one);
  assert.equal(
    long,
    page.it.board.columns.get([...page.it.board.columns.keys()].find((id) => id.endsWith("-f"))).now.tall + 2,
  );
});

test("the last answer is kept with its age, and a run that fails is one quiet line", async () => {
  const page = await other(NAMED, [TICKETS, { code: 1, stdout: "", stderr: "no network" }], {
    localStorage: { ...BOARD, "home.asked": "other" },
  });
  assert.match(text(page.at("section-asked")), /Checked \d/);
  await later(11 * 60_000, async () => {
    page.tick();
    await page.settle();
    assert.equal(page.runs.length, 2);
    assert.match(
      text(page.at("section-asked")),
      /Couldn't get these again\. They're from [\d:]+[ap]m\. It said: no network/,
    );
    assert.deepEqual(columns(page), ["In progress1", "Done1"]);
  });
  const kept = Object.fromEntries(
    ["home.board.said", "home.board.named", "home.board.next"].map((key) => [key, localStorage.getItem(key)]),
  );
  const again = await other(NAMED, [new Error("gone")], {
    localStorage: { ...BOARD, "home.asked": "other", ...kept },
    home: page.home,
  });
  assert.deepEqual(columns(again), ["In progress1", "Done1"], "it's there from the start");
});

test("a first failure explains why in place of cards and Try again brings them back", async () => {
  const page = await other(NAMED, [{ code: 1, stderr: "No connection\r\nmore detail", stdout: "" }, TICKETS], {
    localStorage: { ...BOARD, "home.asked": "other" },
  });
  const body = text(page.at("section-asked"));
  assert.match(body, /Couldn't read.*No connection.*Try again/);
  assert.doesNotMatch(body, /more detail/);
  for (const key of ["home.board.said", "home.board.named", "home.board.next"])
    assert.doesNotMatch(localStorage.getItem(key) ?? "", /No connection|more detail/);
  page.click("board-again");
  await page.settle();
  assert.deepEqual(columns(page), ["In progress1", "Done1"]);
  assert.equal(page.at("board-again"), null);
});

test("a command that fails from the start runs again when it's due, and not before", async () => {
  const page = await other(NAMED, [new Error("no network"), new Error("no network"), TICKETS], {
    localStorage: { ...BOARD, "home.asked": "other" },
  });
  assert.equal(page.runs.length, 1);
  for (const s of [1, 2, 3, 30, 31, 61])
    await later(s * 1000, async () => {
      page.it.boards && (page.it.boards.here = Date.now());
      page.tick();
      await page.settle();
    });
  assert.equal(page.runs.length, 2);
  assert.match(text(page.at("section-asked")), /no network/);
  await later(122_000, async () => {
    page.tick();
    await page.settle();
    assert.deepEqual(columns(page), ["In progress1", "Done1"]);
  });
});

test("two Homes run it once between them and both show what it said", async () => {
  const { OtherBoard } = await loadMod("tc-docs/board-source.js"),
    home = homeWith(NAMED);
  let runs = 0;
  await other(NAMED, [TICKETS], {
    home,
    exec: async () => ({
      code: 0,
      stdout: JSON.stringify({
        cards: [{ title: `Run ${++runs}`, state: "a", number: "abc-1", link: "https://t.example/1" }],
      }),
      stderr: "",
    }),
  });
  const cx = { notify() {}, spawn: (work) => work(cx), sleep: async () => {} },
    pages = [new OtherBoard(), new OtherBoard()],
    rest = () => new Promise((done) => setImmediate(done)),
    was = runs;
  for (let s = 0; s <= 25 * 60; s += 4)
    await later(s * 1000, async () => {
      for (const page of pages) {
        page.tick(cx);
        do await rest();
        while (page.looking);
        for (let i = 0; i < 4; i++) await rest();
      }
    });
  assert.ok(runs - was <= 3, `${runs - was} runs in 25 minutes`);
  assert.deepEqual(
    pages.map((page) => page.source().cards[0].title),
    [`Run ${runs}`, `Run ${runs}`],
  );
  const { toldKept } = await loadMod("../shared/tell.js");
  assert.deepEqual(toldKept("tc.tickets"), { "ABC-1": "https://t.example/1" }, "for the agents' rows in the sidebar");
  // Another command that doesn't run leaves none of the last one's pages there.
  writeFileSync(`${home}/.config/tc/board.json`, JSON.stringify({ ...NAMED, command: ["node", "/other.mjs"] }));
  host.state.exec = async () => ({ code: 1, stdout: "", stderr: "No." });
  await later(26 * 60_000, async () => {
    pages[0].tick(cx);
    do await rest();
    while (pages[0].looking);
  });
  assert.deepEqual(toldKept("tc.tickets"), {});
});

test("a file that can't be read says what it needs, and runs nothing", async () => {
  for (const file of [
    "{",
    { name: "Tickets" },
    { name: "Tickets", command: "node tickets.mjs" },
    { name: "T", command: [] },
  ]) {
    const page = await other(file, [TICKETS], { localStorage: { ...BOARD, "home.asked": "other" } });
    assert.deepEqual(page.runs, []);
    assert.match(text(page.at("section-asked")), /Couldn't read ~\/\.config\/tc\/board\.json/);
  }
});

test("a file that's only in the way for a moment takes nothing away", async () => {
  const page = await other(NAMED, [TICKETS], { localStorage: { ...BOARD, "home.asked": "other" } }),
    file = `${page.home}/.config/tc/board.json`;
  rmSync(file);
  mkdirSync(file); // Reading it fails, and it is there.
  await later(30_000, async () => {
    page.tick();
    await page.settle();
    assert.deepEqual(columns(page), ["In progress1", "Done1"]);
    assert.ok(localStorage.getItem("home.board.said"));
  });
});

test("with a Linux inside Windows the file is the one in that Linux", async () => {
  const page = await other(NAMED, [TICKETS], {
    home: "/home/ada",
    settings: { wsl: "Ubuntu" },
    exec: async (program, args) =>
      program === "cat" && args.at(-1) === "/home/ada/.config/tc/board.json"
        ? { code: 0, stdout: JSON.stringify(NAMED), stderr: "" }
        : { code: 1, stdout: "", stderr: "no" },
  });
  assert.equal(text(page.at("asked-as-other")), "Tickets");
  while (page.it.other.runs) await page.settle(); // Or it could end in the next test, and take a turn there.
});

test("a run that Herdr ended partway doesn't keep the next one from its turn", async () => {
  // Nothing after the place it was cut off at runs, so nobody ever says it's over.
  const page = await other(NAMED, [new Promise(() => {}), TICKETS], {
    localStorage: { ...BOARD, "home.asked": "other" },
  });
  assert.equal(page.runs.length, 1);
  // Home ticks on, so a file that can't be read just once only makes it a little later.
  for (const s of [60, 90, 120])
    await later(s * 1000, async () => {
      page.tick();
      await page.settle();
    });
  assert.equal(page.runs.length, 2);
});

test("a large answer is gone through in short steps", async () => {
  const { cardsSoon } = await loadMod("tc-docs/board-source.js"),
    text = JSON.stringify({
      cards: Array.from({ length: 480 }, (_, i) => ({
        id: i,
        title: `Card ${i}`,
        state: "a",
        note: "a\n\n".repeat(600),
      })),
    }),
    real = Date.now;
  let now = real(),
    since = 0,
    longest = 0;
  // Each look at the clock is a millisecond later, so what's counted is the work between two rests and never this computer's speed.
  Date.now = () => (since++, ++now);
  try {
    const said = await cardsSoon(text, {
      sleep: async () => {
        longest = Math.max(longest, since);
        since = 0;
      },
    });
    assert.deepEqual(said, cardsIn(text));
  } finally {
    Date.now = real;
  }
  assert.ok(longest > 0 && longest < 40, `${longest}`);
});

test("taking the file away takes the list and all that was kept of it", async () => {
  const page = await other(NAMED, [TICKETS], { localStorage: { ...BOARD, "home.asked": "other" } });
  assert.ok(localStorage.getItem("home.board.said"));
  rmSync(`${page.home}/.config/tc/board.json`);
  await later(30_000, async () => {
    page.tick();
    await page.settle();
    assert.equal(page.at("asked-as-other"), null);
    assert.deepEqual(columns(page), ["Not started1"], "your requests, still as a board");
    assert.ok(!localStorage.getItem("home.board.said"));
  });
});

test("what a command prints is only data, and what isn't a card is left out", () => {
  for (const no of ["", "no", "[]", "{}", '{"cards":{}}', "null", 7, undefined]) assert.equal(cardsIn(no), null);
  const { columns, cards } = cardsIn(
    JSON.stringify({
      columns: [{ id: "a", name: "A\u001b[2J\nb", mark: "constructor" }, null, 3, { name: "no id" }],
      cards: [
        {
          id: 7,
          title: `x${"y".repeat(900)}`,
          state: "a",
          link: "javascript:alert(1)",
          picture: "/etc/a.png",
          when: "soon",
          extra: 1,
        },
        { id: 7, title: "the same id", state: "a" },
        { title: "\u202egnirts", state: "new one" },
        { title: "", state: "a" },
        { title: "no state" },
        "a string",
      ],
    }),
  );
  assert.deepEqual(columns, [
    { id: "a", name: "A [2J b", mark: null },
    { id: "new one", name: "new one", mark: null },
  ]);
  assert.equal(cards.length, 2);
  assert.equal(cards[0].id, "7");
  assert.equal(cards[0].title.length, 400);
  assert.deepEqual([cards[0].link, cards[0].picture, cards[0].when, "extra" in cards[0]], [null, null, null, false]);
  assert.equal(cards[1].title, "gnirts");
  assert.equal(
    cardsIn(JSON.stringify({ cards: Array.from({ length: 900 }, (_, i) => ({ id: i, title: "t", state: "a" })) })).cards
      .length,
    500,
  );
  assert.equal(
    cardsIn(JSON.stringify({ cards: Array.from({ length: 900 }, (_, id) => ({ id, title: "t", state: "a" })) })).all,
    900,
  );
  const twice = cardsIn(JSON.stringify({ cards: [1, 2, 3].map(() => ({ title: "Same words", state: "a" })) })).cards;
  assert.equal(new Set(twice.map(({ id }) => id)).size, 3, "two with the same words and no id are two");
  const long = cardsIn(
    JSON.stringify({ cards: [1, 2, 3].map((n) => ({ title: `${"The same start ".repeat(9)}${n}`, state: "a" })) }),
  ).cards;
  assert.ok(new Set(long.map(({ id }) => id)).size === 3 && long.every(({ id }) => id.length <= 100));
  assert.equal(
    cardsIn('\ufeff{"cards":[{"title":"One","state":"a"}]}').cards.length,
    1,
    "as an old PowerShell writes it",
  );
  assert.ok(namedIn('\ufeff{"name":"T","command":["node"]}').command);
});

test("only a web address is a link, and only a picture of your own is shown", () => {
  for (const yes of ["https://a.example.com/x?y=1#z", "http://localhost:3000/"]) assert.equal(linkOf(yes), yes);
  // The same one twice, since a pattern that keeps its place would let the second through.
  for (const no of [
    "file:///etc/passwd",
    "javascript:x",
    "ftp://a",
    "https://",
    "https:///x",
    "https://a b",
    "https://a\u202eb",
    "https://a\u202eb",
    "//a",
    5,
    null,
  ])
    assert.equal(linkOf(no), null, String(no));
  assert.equal(pictureIn("~/a/b.png", "/home/you"), "/home/you/a/b.png");
  assert.equal(pictureIn("C:\\Users\\you\\a.PNG", "C:\\Users\\you"), "C:/Users/you/a.PNG");
  for (const no of [
    "/etc/a.png",
    "~/../x/a.png",
    "~/a.svg",
    "https://a/b.png",
    "\\\\there\\c\\a.png",
    "/home/you2/a.png",
    "~/%2e%2e/you2/a.png",
    "~/%2E%2E%2Fa.png",
  ])
    assert.equal(pictureIn(no, "/home/you"), null, no);
  assert.equal(pictureIn("~/50% off.png", "/home/you"), "/home/you/50% off.png");
  assert.deepEqual(namedIn(JSON.stringify(NAMED)), NAMED);
});
