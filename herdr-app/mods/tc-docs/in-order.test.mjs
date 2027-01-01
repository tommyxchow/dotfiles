import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, nested, find, findAll, style, text } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { openDocs } from "../../test/open-docs.mjs";

const settle = () => new Promise((resolve) => setImmediate(resolve));
const HOME = "/fake/home",
  DAY = 86_400_000;

// Every part the list has: cards, one that has waited long, two of a task in one row, and days back to the older ones.
const asks = (title) =>
    `# ${title}\n\nVerdict: needs you: 1.\n\n## 1. Which?\n\n- **a. This.** Recommended: it fits.\n- **b. That.** It lasts.\n`,
  read = (title) => `# ${title}\n\nVerdict: good, nothing for you\n\nWords.\n`;
const DOCS = {
  "ask-one/plan.md": [asks("Ask one"), 0],
  "ask-two/plan.md": [asks("Ask two"), 1],
  "ask-old/plan.md": [asks("Ask old"), 9],
  "new-one/plan.md": [read("New one"), 0.1],
  "new-two/plan.md": [read("New two"), 1],
  "task/plan.md": [read("Task plan"), 2],
  "task/notes.md": [read("Task notes"), 5],
  "week/research.md": [read("What to pick"), 4],
  "old/plan.md": [read("Old plan"), 20],
  "older/plan.md": [read("Older plan"), 200],
};
const UNREAD = ["New one", "New two"];

async function open(more = {}) {
  const docsHere = { ...DOCS, ...more };
  const at = Date.now() - 1000;
  host.reset({
    appHome: tempFolder("docs-order-"),
    window: { platform: "windows", visible: true },
    exec: async () => ({
      code: 0,
      stdout: Object.entries(docsHere)
        .map(([name, [body, days]]) => `${at - days * DAY} ${body.length} ${HOME}/docs/${name}`)
        .join("\n"),
      stderr: "",
    }),
    readTextFile: async (path) => docsHere[path.slice(`${HOME}/docs/`.length)]?.[0] ?? null,
    hc: async () => ({ code: 0, stdout: "", stderr: "" }),
  });
  const later = [];
  const cx = {
    new: (View, props) => nested(View, props, cx),
    bind_keys() {},
    notify() {},
    theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }),
    stop_propagation() {},
    sleep: settle,
    write_to_clipboard() {},
    focus_handle: () => ({ focus() {}, is_focused: () => cx.focused }),
    focused: true,
    timer: { every() {}, after: (ms, then) => later.push({ ms, then }) },
  };
  cx.spawn = (fn) => {
    fn(cx);
  };
  const docs = await openDocs(cx),
    store = await loadMod("tc-docs/store.js");
  assert.equal(docs.docs?.length, Object.keys(docsHere).length);
  Object.assign(docs, { width: 1400, height: 2000 });
  const doc = (title) => docs.docs.find((one) => one.title === title);
  for (const title of UNREAD) store.markUnread(doc(title));
  const draw = () => docs.render(cx);
  return {
    docs,
    cx,
    doc,
    draw,
    store,
    title: () => docs.doc()?.title ?? null,
    tabs: () => docs.open.map((key) => docs.doc(key).title),
    at: (id) => find(draw(), id),
    preview(id) {
      if (!docs.cards.shows(id)) {
        const row = find(draw(), `row-${id}`),
          start = later.length;
        row.handlers.on_hover(true, cx);
        for (const { then } of later.splice(start).sort((a, b) => a.ms - b.ms)) then(cx);
      }
      return find(draw(), `${id}-inside`);
    },
    click: async (id) => {
      find(draw(), id).handlers.on_click({}, cx);
      await settle();
    },
    async key(key, more = {}) {
      docs.key({ key, keystroke: key, ...more }, cx);
      await settle();
    },
  };
}
// The docs down the drawn list, with every part open.
function listed(p) {
  const { docs, cx } = p;
  docs.show(null, cx);
  p.draw();
  const { sections } = docs.lastList;
  for (const { key, more, older } of sections) {
    if (!docs.isOpen(key)) docs.fold(key, cx);
    if (more && !docs.isOpen(`rest:${key}`)) docs.fold(`rest:${key}`, cx);
    const past = key.replace("kind:", "older:");
    if (older && !docs.isOpen(past)) docs.fold(past, cx);
  }
  for (const folder of [`${HOME}/docs/task`]) if (!docs.isOpen(folder)) docs.fold(folder, cx);
  const keys = findAll(p.draw(), (el) => /^doc-~.*\.md$/.test(el.elementId ?? "")).map((el) => el.elementId.slice(4));
  return [...new Set(keys)].map((key) => docs.doc(key).title);
}
const ordered = ({ docs }) => {
  docs.putInOrder();
  return docs.order.all.map(({ key }) => docs.doc(key).title);
};

test("the arrows go through the docs as the list has them, by day and by kind, with some pinned and some at work", async () => {
  const p = await open(),
    all = Object.keys(DOCS).length;
  for (const by of ["day", "kind"]) {
    p.docs.group(by);
    assert.deepEqual(ordered(p), listed(p), by);
    assert.equal(ordered(p).length, all, by);
  }
  for (const title of ["Old plan", "Ask old", "New two"]) p.docs.pin(p.doc(title).key, true);
  p.docs.inProgress = () => [p.doc("What to pick"), p.doc("New one"), p.doc("Ask two")];
  for (const by of ["day", "kind"]) {
    p.docs.group(by);
    assert.deepEqual(ordered(p), listed(p), `${by}, pinned`);
  }
  assert.deepEqual(
    p.docs.order.parts.slice(0, 3).map(([name, keys]) => [name, keys.length]),
    [
      ["Needs you", 2],
      ["Pinned", 3],
      ["In progress", 2],
    ],
  );
});

test("a press goes to the next doc in the order there was when you opened the first, though reading it moves it in the list", async () => {
  const p = await open();
  p.docs.show(p.doc("New one").key, p.cx);
  assert.deepEqual(p.docs.order.parts[2], ["Unread", UNREAD.map((title) => p.doc(title).key)]);
  for (const title of UNREAD) p.store.markRead(p.doc(title));
  assert.match(style(p.at("turn-on"), "accessibility_label"), /New two/);
  assert.match(text(p.preview("turn-on")), /^Next.*New two.*Words/s);
  await p.click("turn-on");
  assert.equal(p.title(), "New two");
  assert.match(text(p.preview("turn-on")), /^Next.*Last 7 days/);
  assert.match(text(p.preview("turn-back")), /^Previous.*New one/s, "still the one before it");
  p.docs.go("back", p.cx);
  assert.equal(p.title(), "New one");
  p.docs.show(null, p.cx);
  p.docs.show(p.doc("New one").key, p.cx);
  assert.notEqual(p.docs.order.parts[2][0], "Unread", "from the list it's as the list is now");
  // A file from outside the docs isn't one of them, and on the way back they're as they were.
  p.store.markUnread(p.doc("New two"));
  const file = { ...p.docs.doc(), key: "~/code/README.md", path: `${HOME}/code/README.md`, visits: true };
  p.docs.visitors.set(file.key, file);
  p.docs.show(file.key, p.cx);
  assert.equal(p.at("turn-on"), null);
  p.docs.go("back", p.cx);
  assert.equal(p.title(), "New one");
  assert.notEqual(p.docs.order.parts[2][0], "Unread");
  // From Home or the Inbox it's as the list is now, whatever was open.
  p.docs.takes({ path: p.doc("New two").path }, p.cx);
  assert.deepEqual([p.title(), p.docs.order.parts[2][0]], ["New two", "Unread"]);
});

test("going through the docs leaves one tab, and one that was there, is pinned or holds your words stays", async () => {
  const p = await open(),
    { keepComments } = await loadMod("../shared/doc-comments.js");
  p.docs.show(p.doc("Old plan").key, p.cx); // Had a tab before.
  p.docs.show(null, p.cx);
  p.docs.show(p.doc("New one").key, p.cx);
  await p.click("turn-on");
  await p.click("turn-on");
  assert.deepEqual([p.title(), p.tabs()], ["Task plan", ["Old plan", "Task plan"]]);
  keepComments(p.docs.doc(), { list: [{ id: "c1", text: "Too tight", at: 1, on: { kind: "doc" } }] });
  await p.click("turn-on");
  assert.deepEqual(p.tabs(), ["Old plan", "Task plan", "Task notes"], "a comment that hasn't gone");
  p.docs.pin(p.docs.doc().key, true);
  await p.click("turn-on");
  assert.deepEqual(p.tabs(), ["Task notes", "Old plan", "Task plan", "What to pick"]);
  await p.click("turn-on");
  assert.deepEqual([p.title(), p.tabs().includes("What to pick")], ["Old plan", false]);
  await p.click("turn-on");
  assert.ok(p.tabs().includes("Old plan"), "its tab was there before you came");
});

test("a doc with a tab already keeps its place in the row, and one whose answer didn't arrive keeps its tab", async () => {
  const p = await open(),
    { questionsIn } = await loadMod("tc-docs/questions.js"),
    { keepAnswers } = await loadMod("../shared/doc-answers.js");
  for (const title of ["Ask two", "Old plan"]) {
    p.docs.show(p.doc(title).key, p.cx);
    p.docs.show(null, p.cx);
  }
  p.docs.show(p.doc("Ask one").key, p.cx);
  assert.deepEqual(p.tabs(), ["Ask two", "Old plan", "Ask one"]);
  await p.click("turn-on");
  assert.deepEqual([p.title(), p.tabs()], ["Ask two", ["Ask two", "Old plan"]]);
  await p.click("turn-back");
  const one = p.docs.doc(),
    [q] = questionsIn(one);
  keepAnswers(one, { said: { [q.key]: { pick: "a", sent: null } }, lost: { [q.key]: { why: "gone" } } });
  await p.click("turn-on");
  assert.ok(p.tabs().includes("Ask one"));
});

test("words you were typing stay with their doc as an arrow turns the page", async () => {
  const p = await open(),
    { questionsIn } = await loadMod("tc-docs/questions.js");
  p.docs.show(p.doc("Ask one").key, p.cx);
  p.draw();
  const one = p.docs.doc(),
    [q] = questionsIn(one),
    note = () => p.docs.answers.notes.get(p.docs.answers.noteKey(one, q));
  note().input.set_value("but not on a phone");
  note().input.listeners.change?.({}, p.cx);
  await p.click("turn-on");
  assert.equal(p.title(), "Ask two");
  assert.equal(p.docs.answers.said(one)[q.key].note, "but not on a phone");
  assert.ok(p.tabs().includes("Ask one"), "its tab stays, since they haven't gone");
  await p.click("turn-back");
  p.draw();
  assert.equal(note().input.value(), "but not on a phone");
});

test("only arrows with a destination show, and a doc that's gone is passed over", async () => {
  const p = await open();
  p.docs.show(p.doc("Ask one").key, p.cx);
  assert.equal(p.at("turn-back"), null);
  await p.key("left");
  assert.equal(p.title(), "Ask one");
  p.docs.docs = p.docs.docs.filter(({ title }) => title !== "Ask two");
  await p.click("turn-on");
  assert.equal(p.title(), "Ask old");
  p.docs.show(null, p.cx);
  p.docs.show(p.doc("Older plan").key, p.cx);
  assert.equal(p.at("turn-on"), null);
  await p.key("right");
  assert.equal(p.title(), "Older plan");
  assert.ok(p.at("turn-back"));
});

test("a square arrow clears the comment margin when its destination goes away under the pointer", async () => {
  const p = await open();
  p.docs.show(p.doc("Old plan").key, p.cx);
  const button = p.at("turn-on"),
    bar = p.at("turn-on-bar");
  assert.equal(style(bar, "w"), style(button, "size"));
  assert.equal(style(button, "w"), undefined);
  bar.handlers.on_hover(true, p.cx);
  assert.equal(p.docs.comments.covered, true);
  await p.click("turn-on");
  assert.equal(p.at("turn-on"), null);
  assert.equal(p.docs.comments.covered, false);
});

test("the left and right keys turn the page too, but not from a box, held down, or over a large picture", async () => {
  const p = await open();
  p.docs.show(p.doc("Ask one").key, p.cx);
  await p.key("right", { is_held: true });
  await p.key("right", { keystroke: "shift-right" });
  p.cx.focused = false;
  await p.key("right");
  p.cx.focused = true;
  assert.equal(p.title(), "Ask one");
  await p.key("right");
  assert.equal(p.title(), "Ask two");
  await p.key("left");
  assert.equal(p.title(), "Ask one");
});

test("a key into another section says its name over the bar for a moment, and an arrow, whose card just said it, doesn't", async () => {
  const p = await open();
  p.docs.show(p.doc("Ask two").key, p.cx);
  await p.click("turn-on");
  assert.equal(p.docs.said.now, null);
  p.docs.show(p.doc("Ask two").key, p.cx);
  await p.key("right");
  assert.equal(p.docs.said.now.words, "Section: Still waiting");
  await p.key("right");
  assert.equal(p.docs.said.now.words, "Section: Unread");
  await p.key("right");
  assert.equal(p.docs.said.now, null, "the same one");
});

test("the arrows cover no words and are as far from them on both sides, in every pane with room for them", async () => {
  const p = await open({
      "listed/plan.md": [
        "# Listed\n\nVerdict: good, nothing for you.\n\n## One\n\na\n\n## Two\n\nb\n\n## Three\n\nc",
        6,
      ],
    }),
    spots = () =>
      ["turn-back-bar", "turn-on-bar"].map((id) => {
        const el = p.at(id);
        return el && { left: style(el, "left"), wide: style(el, "w") };
      });
  let lists = 0;
  for (const [title, height] of [
    ["New one", 2000],
    ["Listed", 2000],
    ["Listed", 220],
  ])
    for (const wide of [false, true])
      for (const width of [2400, 1470, 1110, 735, 600]) {
        p.docs.show(p.doc(title).key, p.cx);
        Object.assign(p.docs, { width, height });
        p.docs.setWide(p.docs.doc(), wide);
        p.docs.motion.shapes.clear(); // As it opens at this width, with nothing still easing over.
        const { left, column, outlined, list } = p.docs.across(p.docs.doc()),
          [back, on] = spots(),
          says = `${title}, ${width} × ${height}${wide ? ", its text too" : ""}`;
        lists += outlined;
        assert.ok(back && on, says);
        assert.ok(back.left >= 0 && back.left + back.wide < left, says);
        assert.equal(left - back.left - back.wide, on.left - left - column, says);
        assert.ok(on.left + on.wide < (outlined && height < 300 ? list : width), says);
        if (title === "Listed" && width === 1110 && !wide)
          assert.equal(left - back.left - back.wide, height > 300 ? 16 : 4, says);
      }
  assert.ok(lists > 3);
  p.docs.width = 340;
  assert.deepEqual([p.at("turn-back"), Boolean(p.at("to-top"))], [null, true]);
});

test("as the list of sections comes or goes the text eases to its new place, and the bar and arrows go along", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const p = await open({
    "listed/plan.md": ["# Listed\n\nVerdict: good, nothing for you.\n\n## One\n\na\n\n## Two\n\nb\n\n## Three\n\nc", 6],
  });
  const { key } = p.doc("Listed"),
    due = [];
  p.cx.timer.after = (_ms, then) => due.push(then);
  p.docs.show(key, p.cx);
  Object.assign(p.docs, { width: 1400, height: 900 });
  const [text, back] = [`scroll-${key}`, "turn-back-bar-in"],
    left = (id) => style(p.at(id), "left"),
    // How far the text and the arrow are from their places, in the first draw, in the next, and once it's all over.
    goes = (width) => {
      p.docs.width = width;
      const seen = [[left(text), left(back)]];
      for (const then of due.splice(0)) then(p.cx);
      seen.push([left(text), left(back)]);
      t.mock.timers.tick(2000);
      return [...seen, [left(text), left(back)]];
    };
  assert.equal(left(text), undefined, "a page that opens is in its place");
  const place = () => p.docs.across(p.docs.doc()).left,
    listed = place(),
    [first, then, end] = goes(1050),
    alone = place();
  assert.notEqual(listed, alone);
  assert.deepEqual(first, [listed - alone, listed - alone], "first it's drawn where it was");
  assert.deepEqual(then, [0, 0]);
  assert.deepEqual(end, [undefined, undefined], "and at rest it has nothing on it");
  assert.equal(goes(1400)[0][0], alone - listed, "and back");

  const eases = (id) => p.at(id).calls.some(([what, [of]]) => what === "transition" && of === "left"),
    turn = (width) => {
      p.docs.width = width;
      return left(text);
    },
    next = () => {
      for (const then of due.splice(0)) then(p.cx);
      return [left(text), eases(text)];
    };
  turn(1050);
  assert.equal(eases("turn-back-bar"), false, "the arrow's own place follows the page's edge at once");
  next();
  t.mock.timers.tick(90 + 100);
  const half = turn(1400);
  assert.ok(half < 0 && half > alone - listed, "crossing back midway, it's where it had got to");
  assert.equal(eases(text), false, "at once");
  assert.deepEqual(next(), [half, true]);
  assert.deepEqual(next(), [0, true], "and goes back from there");

  t.mock.timers.tick(2000);
  p.draw();
  p.docs.show("home", p.cx);
  p.docs.width = 1050;
  p.draw();
  p.docs.show(key, p.cx);
  assert.equal(left(text), undefined, "back on it at another width, it's in its place");
});

test("the end link names and previews the right arrow's destination even with questions or no margins", async () => {
  const p = await open();
  p.docs.show(p.doc("Ask one").key, p.cx);
  assert.match(text(p.at("next-doc")), /Ask two/);
  p.docs.show(p.doc("New one").key, p.cx);
  p.docs.width = 340;
  const next = p.docs.around(p.docs.doc()).on.doc;
  assert.equal(text(p.at("next-doc")), `Next${next.title}`);
  assert.match(text(p.preview("next-doc")), /New two.*Words/s);
  await p.click("next-doc");
  assert.equal(p.docs.doc().key, next.key);
  p.docs.width = 1400;
  while (p.docs.around(p.docs.doc()).on) await p.click("turn-on");
  assert.equal(p.at("next-doc"), null);
});

test("an update in the middle goes on in the same order", async () => {
  const p = await open();
  p.docs.show(p.doc("New one").key, p.cx);
  const { InOrder } = await loadMod("tc-docs/in-order.js");
  assert.deepEqual(new InOrder().parts, p.docs.order.parts);
});

test("a pick the Inbox has too, whose send failed, keeps its doc's tab", async () => {
  const p = await open(),
    { questionsIn } = await loadMod("tc-docs/questions.js"),
    { keepAnswers } = await loadMod("../shared/doc-answers.js"),
    { tell } = await loadMod("../shared/tell.js"),
    { TO_SEND } = await loadMod("../shared/home-data.js");
  p.docs.show(p.doc("Ask one").key, p.cx);
  const one = p.docs.doc(),
    [q] = questionsIn(one),
    ask = {
      id: `question ${one.path}#${q.key}`,
      doc: one.key,
      key: q.key,
      path: one.path,
      number: q.id,
      title: q.title,
    };
  keepAnswers(one, { said: { [q.key]: { pick: "a", note: "", sent: null } } });
  tell(TO_SEND, {
    at: Date.now(),
    asks: [{ ...ask, to: null, pick: "a", note: "", answered: true, sent: false, busy: false, failed: null }],
  });
  p.docs.answers.failures.set(one.key, { keys: [q.key], text: "It didn't go" });
  await p.click("turn-on");
  tell(TO_SEND, null);
  assert.deepEqual(p.tabs(), ["Ask one", "Ask two"]);
});

test("the place you had scrolled to is there on the way back, however soon you pressed", async () => {
  const p = await open();
  p.docs.show(p.doc("New one").key, p.cx);
  p.draw();
  const doc = p.docs.doc();
  let y = 0;
  Object.assign(p.docs.scrolls.get(doc.key), {
    offset: () => ({ x: 0, y }),
    viewport_size: () => ({ width: 1400, height: 40 }),
    content_size: () => ({ width: 1400, height: 1e4 }),
  });
  [null, ...doc.blocks].forEach((_block, i) => p.docs.heights.set(`${doc.key}|${i}`, 100));
  p.docs.held = null;
  assert.ok(p.docs.measured(doc));
  const { placeIn } = await loadMod("tc-docs/places.js");
  y = 150;
  await p.click("turn-on");
  assert.ok(!p.tabs().includes("New one"));
  assert.ok(placeIn(doc), "it's kept");
});

test("with one project picked, a doc of another leaves your order as it was, and from the Inbox it has its place among all", async () => {
  const p = await open(),
    { showOnly, PROJECTS } = await loadMod("../shared/projects.js");
  const other = p.doc("Old plan");
  p.docs.projectOf = (doc) => (doc.key === other.key ? "billing" : "shop");
  host.state.shared[PROJECTS] = { active: ["shop", "billing"], of: {}, names: {}, spaces: {} };
  showOnly("shop");
  try {
    for (const by of ["day", "kind"]) {
      p.docs.group(by);
      assert.deepEqual(ordered(p), listed(p), by);
      assert.ok(!ordered(p).includes("Old plan"));
    }
    p.docs.show(null, p.cx);
    p.docs.show(p.doc("New one").key, p.cx);
    const before = p.docs.order.parts;
    p.store.markRead(p.doc("New two"));
    p.docs.show(other.key, p.cx); // A link in it.
    assert.equal(p.at("turn-on"), null);
    p.docs.go("back", p.cx);
    assert.deepEqual(p.docs.order.parts, before);
    p.docs.takes({ path: other.path }, p.cx);
    assert.ok(p.at("turn-on"));
    assert.ok(p.docs.order.has(p.doc("New one").key));
  } finally {
    showOnly(null);
  }
});

test("closing a tab goes on in the same order", async () => {
  const p = await open();
  p.docs.show(p.doc("Older plan").key, p.cx);
  p.docs.show(null, p.cx);
  p.docs.show(p.doc("New one").key, p.cx);
  const before = p.docs.order.parts;
  p.store.markRead(p.doc("New one"));
  p.docs.close(p.doc("New one").key, p.cx);
  assert.equal(p.title(), "Older plan");
  assert.deepEqual(p.docs.order.parts, before);
});

test("a doc that's up gets its arrows once their destinations are known, even with no order kept yet", async () => {
  const p = await open();
  p.docs.show(p.doc("New one").key, p.cx);
  p.docs.order.set(null);
  await p.docs.load(p.cx);
  assert.match(text(p.preview("turn-on")), /New two/);
  const { docs } = p.docs;
  p.docs.visitors.set(p.docs.active, p.docs.doc()); // As a reload has the one that's up before the others.
  p.docs.docs = null;
  assert.equal(p.at("turn-on"), null);
  assert.equal(p.at("turn-back"), null);
  p.docs.docs = docs;
});

test("the preview names the destination project and waits until the next hover for a late picture", async () => {
  const p = await open({ "new-two/plan.md": [read("New two") + "\n![Preview](receipt.png)\n", 1] }),
    next = p.doc("New two"),
    picture = `${next.key}|receipt.png`,
    images = () => findAll(p.preview("turn-on"), (el) => el.kind === "image").map((el) => el.arg);
  p.docs.show(p.doc("New one").key, p.cx);
  p.docs.findProject = (doc) => (doc === next ? "billing" : "shop");
  p.docs.images.set(picture, { hash: next.hash, reading: true, path: "previous-version.png" });
  assert.match(text(p.preview("turn-on")), /billing/);
  assert.deepEqual(images(), []);
  p.docs.images.set(picture, { hash: next.hash, path: "ready.png", size: { width: 900, height: 600 } });
  assert.deepEqual(images(), [], "nothing moves while the card is open");
  p.docs.cards.reset();
  assert.deepEqual(images(), ["ready.png"]);
  await p.click("turn-on");
  assert.equal(p.docs.doc(), next);
  assert.equal(p.at("turn-on-inside"), null);
});

test("the pictures of the docs beside the open one draw nothing as they come", async () => {
  const p = await open();
  p.docs.show(p.doc("New one").key, p.cx);
  let news = 0;
  p.docs.pictureNews = () => news++;
  const next = p.doc("New two"),
    block = { kind: "image", src: "a.png", text: "![a](a.png)" };
  p.docs.imageOf(block, next, p.cx, () => p.docs.doc()?.key !== next.key);
  for (let i = 0; i < 30; i++) await settle();
  assert.equal(news, 0);
  p.docs.imageOf({ ...block, src: "b.png" }, next, p.cx);
  for (let i = 0; i < 30; i++) await settle();
  assert.ok(news > 0);
});

// Each write to Herdr's shared state has it draw every panel, about 60ms with the sidebar and the tabs, in the middle of the slide.
test("turning the page writes nothing to shared state, however fast, and the tab has the doc you came to", async () => {
  const p = await open(),
    { docShown } = await loadMod("../shared/doc-tab.js");
  Object.assign(host.state, {
    panes: [{ pane: "p1", tab: "t1", mod: "tc-docs" }],
    spaces: [{ id: "s1", active: true, tabs: [{ id: "t1", active: true }] }],
  });
  Object.assign(p.docs, { me: "p1", at: "t1", settled: true });
  p.docs.show(p.doc("New one").key, p.cx);
  p.docs.arrivesUntil = 0;
  p.docs.comeBack();
  // What the page says of itself. The lists of docs are written once in here, whenever they've been read.
  const wrote = () => [...globalThis.tcWrote.keys].filter((key) => /shown|shows|bar|places/.test(key));
  globalThis.tcWrote.keys.clear();
  for (const id of ["turn-on", "turn-on", "turn-back"]) await p.click(id); // Each before the one before it has landed.
  p.docs.arrivesUntil = 0;
  p.docs.comeBack();
  assert.deepEqual(wrote(), []);
  assert.equal(docShown("p1").title, p.title());
  p.docs.close();
  assert.ok(wrote().includes("tc.docs.shown"), "as the panel goes, what waits is written");
});

test("a doc you leave for Home before it's in is still told, since the Inbox goes by it", async () => {
  const p = await open(),
    { hear } = await loadMod("../shared/tell.js"),
    { SHOWN } = await loadMod("../shared/doc-tab.js"),
    held = {};
  Object.assign(host.state, {
    panes: [{ pane: "p1", tab: "t1", mod: "tc-docs" }],
    spaces: [{ id: "s1", active: true, tabs: [{ id: "t1", active: true }] }],
  });
  Object.assign(p.docs, { me: "p1", at: "t1", settled: true });
  p.docs.show(p.doc("New one").key, p.cx);
  p.docs.arrivesUntil = 0;
  p.docs.comeBack();
  let heard = 0;
  hear(held, { spawn: (run) => run({}) }, [SHOWN], () => heard++);
  await p.click("turn-on");
  assert.equal(heard, 0);
  p.docs.show("home", p.cx);
  await settle();
  assert.equal(heard, 1);
});

test("the page beside one that closed a doc has it in its menu of closed docs, without a draw", async () => {
  const p = await open();
  let said = 0;
  p.docs.sayBarSoon = () => said++;
  p.docs.seeClosed(p.cx);
  p.docs.seeClosed(p.cx);
  assert.equal(said, 0);
  localStorage.setItem("tabs.closed", JSON.stringify([{ key: p.doc("New two").key, at: 1 }]));
  p.docs.seeClosed(p.cx);
  p.docs.seeClosed(p.cx);
  assert.equal(said, 1);
});
