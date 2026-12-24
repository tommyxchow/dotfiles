import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, nested, find, text } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const settle = () => new Promise((resolve) => setImmediate(resolve));
const PLANS = "/fake/home/.claude/plans",
  key = (name) => `~/.claude/plans/${name}.md`;
const HQ = {
  address: "t14",
  name: "hq",
  state: "live",
  labels: { "tc.agent": "hq" },
  report: { app: "claude-code" },
  cwd: "/work",
  created_ms: 1,
};
const asking = (title, ...numbers) =>
  `# ${title}\n\nVerdict: needs you: ${numbers.join(" and ")}.\n\n${numbers
    .map((n) => `## ${n}. Which for ${n}?\n\n- **a. This.** Recommended: it fits.\n- **b. That.** It lasts.\n`)
    .join("\n")}`;
// From the first to ask to the last.
const DOCS = { one: asking("One", 10), three: asking("Three", 30), two: asking("Two", 20, 21) };

// The page on the first doc, with what the sidebar says it can send told as it tells it, `asks` changing that.
async function open({ docs: bodies = DOCS, asks = (all) => all, first = "one", width = 1400, hc } = {}) {
  const files = Object.fromEntries(Object.entries(bodies).map(([name, body]) => [`${name}.md`, body])),
    old = Date.now() - 60_000,
    names = Object.keys(files);
  host.reset({
    appHome: tempFolder("docs-onward-"),
    window: { platform: "windows", visible: true },
    exec: async () => ({
      code: 0,
      stdout: names.map((name, i) => `${old + i * 1000} ${files[name].length} ${PLANS}/${name}`).join("\n"),
      stderr: "",
    }),
    readTextFile: async (path) => files[path.slice(path.lastIndexOf("/") + 1)] ?? null,
    hc: hc ?? (async () => ({ code: 0, stdout: "", stderr: "" })),
    terminals: [HQ],
    shared: {
      "tc.docs.answers": Object.fromEntries(
        Object.keys(bodies).map((name) => [key(name), { from: { address: "t14", name: "hq" }, said: {} }]),
      ),
    },
  });
  const { tell, told } = await loadMod("../shared/tell.js"),
    { TO_SEND, HOME_ANSWERS } = await loadMod("../shared/home-data.js"),
    { answersTo } = await loadMod("../shared/doc-answers.js"),
    { questionsIn } = await loadMod("tc-docs/questions.js");
  tell(HOME_ANSWERS, []);
  tell(TO_SEND, null);
  const cx = {
    new: (View, props) => nested(View, props, cx),
    bind_keys() {},
    notify() {},
    theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }),
    stop_propagation() {},
    sleep: settle,
    write_to_clipboard() {},
    focus_handle: () => ({ focus() {} }),
    timer: { every() {}, after() {} },
  };
  cx.spawn = (fn) => {
    fn(cx);
  };
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    docs = new Docs();
  docs.init(null, cx);
  docs.born = Infinity;
  docs.pieces.ahead = Infinity;
  // It starts with the docs it read last, of the test before.
  const isRead = () =>
    docs.docs
      ?.map(({ size }) => size)
      .sort()
      .join() ===
    Object.values(files)
      .map((body) => body.length)
      .sort()
      .join();
  for (let i = 0; i < 50 && !isRead(); i++) await settle();
  assert.ok(isRead());
  docs.width = width;
  docs.show(key(first), cx);
  const sidebar = () =>
    tell(TO_SEND, {
      at: Date.now(),
      asks: asks(
        docs.docs.flatMap((doc) =>
          questionsIn(doc).map((q) => {
            const { pick, note, sent } = answersTo(doc).said[q.key] ?? {};
            return {
              id: `question ${doc.path}#${q.key}`,
              doc: doc.key,
              key: q.key,
              path: doc.path,
              number: q.id,
              title: q.title,
              to: { name: "HQ", address: "t14", app: "claude-code" },
              pick: pick ?? null,
              note: note ?? "",
              answered: Boolean(pick || note),
              sent: Boolean(sent),
              busy: false,
              failed: null,
            };
          }),
        ),
      ),
    });
  const draw = () => {
      sidebar();
      return docs.render(cx);
    },
    at = (id) => find(draw(), id);
  return {
    docs,
    cx,
    draw,
    at,
    sidebar,
    // As far apart as two presses that are both meant.
    click: async (id, event = {}) => {
      docs.answers.turnedAt = 0;
      at(id).handlers.on_click(event, cx);
      await settle();
    },
    // One right behind the last.
    slips: async (id) => {
      at(id).handlers.on_click({}, cx);
      await settle();
    },
    says: (id) => {
      const el = at(id);
      return el && text(el);
    },
    tabs: () => docs.open.map((one) => one.slice(one.lastIndexOf("/") + 1, -3)),
    title: () => docs.doc().title,
    said: (name) =>
      Object.values(host.state.shared["tc.docs.answers"][key(name)].said).map(({ pick, sent }) => [
        pick,
        Boolean(sent),
      ]),
    pressed: () => told(HOME_ANSWERS),
    // The sidebar sends what was pressed, as Herdr has it a moment later.
    goes: async (which = () => true) => {
      const { keepAnswers } = await loadMod("../shared/doc-answers.js");
      for (const { all = [] } of told(HOME_ANSWERS))
        for (const { id } of all.filter(which)) {
          const doc = docs.docs.find((one) => id.includes(one.path));
          if (!doc) continue;
          const { said } = answersTo(doc),
            q = questionsIn(doc).find((one) => id.endsWith(`#${one.key}`));
          keepAnswers(doc, { said: { ...said, [q.key]: { ...said[q.key], sent: Date.now() } } });
        }
      sidebar();
      const { now } = Date;
      try {
        // Long enough for why one didn't go to be told.
        for (let i = 0; i < 30; i++) {
          Date.now = () => now() + i * 200;
          sidebar();
          await settle();
        }
      } finally {
        Date.now = now;
      }
      sidebar();
    },
  };
}

test("once every question has a pick the bar takes you on, then sends them all after the last", async () => {
  const p = await open();
  assert.equal(p.at("answers-on"), null, "not before");
  assert.equal(p.says("recommend"), "Use recommended");
  await p.click("recommend");
  assert.deepEqual([p.says("answers-on"), p.says("answers-send")], ["Next", "Send to HQ"]);
  assert.match(p.at("answers-on").tip, /^Three\nCloses this one\. Ctrl\+click keeps it open\.$/);
  await p.click("answers-on");
  assert.deepEqual([p.title(), p.tabs(), p.said("one")], ["Three", ["three"], [["a", false]]], "kept, not sent");
  await p.click("recommend");
  await p.click("answers-on");
  assert.deepEqual([p.title(), p.tabs()], ["Two", ["two"]]);
  const [first, second] = (await loadMod("tc-docs/questions.js")).questionsIn(p.docs.doc());
  await p.click(`choice-${first.key}-b`);
  assert.equal(p.at("answers-on"), null, "one of its two is still open");
  await p.click(`choice-${second.key}-a`);
  assert.deepEqual([p.says("answers-all"), p.at("answers-send"), p.at("answers-on")], ["Send 4", null, null]);
  assert.match(p.at("answers-all").tip, /^Sends /);
  await p.click("answers-all");
  assert.deepEqual(
    p.pressed().map(({ all, talks }) => [all.length, talks]),
    [[4, []]],
  );
  assert.equal(p.at("answers-all"), null, "it looks sent from the press");
  await p.goes();
  assert.match(p.says("answer-told"), /^All 4 sent to HQ/);
  assert.deepEqual([p.docs.answers.failed, p.docs.answers.busy, p.docs.answers.onWay.size], [null, 0, 0]);
  assert.deepEqual(p.said("two"), [
    ["b", true],
    ["a", true],
  ]);
  assert.equal(p.docs.pile().length, 0, "and none of them asks any more");
  p.docs.go("back", p.cx);
  assert.equal(p.title(), "Three");
});

test("Next takes over the tab of a doc you're through with, and leaves one that still asks, or that you ask it to keep", async () => {
  const after = async (event, does = (p) => p.click("recommend"), byKeys = false) => {
    const p = await open();
    await does(p);
    p.docs.answers.turnedAt = 0;
    if (p.at("answers-on") && !byKeys) await p.click("answers-on", event);
    else p.docs.runCommand(event ? "next-ask-keep" : "next-ask", p.cx);
    await settle();
    return [p.title(), p.tabs()];
  };
  assert.deepEqual(await after(), ["Three", ["three"]]);
  assert.deepEqual(await after({ modifiers: { control: true } }), ["Three", ["one", "three"]]);
  assert.deepEqual(JSON.parse(localStorage.getItem("tabs.kept")), [key("one")], "as its pin would");
  assert.deepEqual(await after(true, undefined, true), ["Three", ["one", "three"]]);
  const pinned = async (p) => {
    await p.click("recommend");
    p.docs.runCommand(`keep=${key("one")}`, p.cx);
  };
  assert.deepEqual(await after(undefined, pinned), ["Three", ["one", "three"]]);
  assert.deepEqual(await after(undefined, () => {}), ["Three", ["one", "three"]], "nothing picked yet");
  assert.deepEqual(await after(undefined, (p) => p.docs.runCommand("answer=10b", p.cx)), ["Three", ["three"]]);
});

test("a doc with a comment that hasn't gone keeps its tab, and the last Send takes it along", async () => {
  const p = await open(),
    { keepComments } = await loadMod("../shared/doc-comments.js");
  await p.click("recommend");
  keepComments(p.docs.doc(), {
    list: [{ id: "c1", text: "Too tight", at: 1, on: { kind: "doc" } }],
  });
  assert.deepEqual([p.says("answers-on"), p.says("answers-send")], ["Next", "Send to HQ"]);
  await p.click("answers-on");
  assert.deepEqual(p.tabs(), ["one", "three"]);
  await p.click("recommend");
  await p.click("answers-on");
  await p.click("recommend");
  assert.equal(p.says("answers-all"), "Send 4 and 1 comment");
  await p.click("answers-all");
  assert.deepEqual(
    p.pressed()[0].talks.map(({ path, ways }) => [path.split("/").at(-1), ways]),
    [["one.md", ["c1 Too tight"]]],
  );
  const { COMMENTED } = await loadMod("../shared/doc-comments.js");
  assert.deepEqual(
    host.state.shared[COMMENTED].map((one) => one.key),
    [key("one")],
    "the Inbox knows of it by then",
  );
  await p.goes();
  assert.match(
    p.says("answer-told"),
    /^Couldn't send your comment\. Still in the Inbox\./,
    "a comment that stays is said too",
  );
});

test("a quick second press on Use recommended doesn't turn the page", async () => {
  const p = await open();
  await p.click("recommend");
  await p.slips("answers-on");
  assert.equal(p.title(), "One");
  await p.click("answers-on");
  assert.equal(p.title(), "Three");
});

test("a question that no doc has comes after the docs, in the Inbox, and goes with the rest", async () => {
  let pick = null;
  const extra = () => ({
      id: "question board-9",
      doc: null,
      key: "9",
      path: null,
      number: "9",
      title: "Rename the board?",
      to: { name: "HQ", address: "t14" },
      pick,
      note: "",
      answered: Boolean(pick),
      sent: false,
      busy: false,
      failed: null,
    }),
    p = await open({ docs: { one: DOCS.one }, asks: (all) => [...all, extra()] });
  await p.click("recommend");
  assert.equal(p.says("answers-on"), "Next: 9");
  assert.match(p.at("answers-on").tip, /^9\. Rename the board\?\nIt's in no doc/);
  await p.click("answers-on");
  assert.deepEqual(
    p.pressed().map(({ id, show }) => [id, show]),
    [["question board-9", true]],
  );
  assert.deepEqual([p.title(), p.tabs()], ["One", ["one"]], "the doc stays up");
  assert.deepEqual([p.at("answers-on"), p.at("answers-all"), p.says("answers-send")], [null, null, "Send to HQ"]);
  pick = "a";
  assert.equal(p.says("answers-all"), "Send 2");
});

test("where the Inbox can't send a doc's answers, Send comes first, and the way on still stands beside it", async () => {
  const p = await open({ asks: (all) => all.filter(({ number }) => number !== "10") });
  await p.click("recommend");
  assert.deepEqual([p.says("answers-on"), p.says("answers-send")], ["Next", "Send to HQ"]);
  assert.equal(p.at("answers-on").tip, "Three\nSend this one from here: it can't go with the others");
  await p.click("answers-on");
  assert.deepEqual([p.title(), p.tabs()], ["Three", ["one", "three"]], "its answer is only there");
});

test("with no sidebar to send them, each doc has its own Send, as before", async () => {
  const p = await open({ docs: { one: DOCS.one }, asks: () => [] });
  await p.click("recommend");
  assert.deepEqual([p.at("answers-on"), p.at("answers-all"), p.says("answers-send")], [null, null, "Send to HQ"]);
});

test("answers that didn't go come back in the bar they were sent from, with why", async () => {
  const failed = new Map(),
    p = await open({
      docs: { one: DOCS.one, three: DOCS.three },
      asks: (all) => all.map((ask) => ({ ...ask, failed: failed.get(ask.number) ?? null })),
    });
  await p.click("recommend");
  await p.click("answers-on");
  await p.click("recommend");
  assert.equal(p.says("answers-all"), "Send 2");
  await p.click("answers-all");
  failed.set("10", "Couldn't send to HQ: it's waiting on a prompt. It's still here.");
  await p.goes(({ id }) => !id.includes("one.md"));
  assert.match(
    p.says("answer-told"),
    /^Couldn't send to HQ: it's waiting on a prompt\. Still in the Inbox\./,
    "said where it was sent from, though this doc's own answer went",
  );
  assert.equal(p.says("next-after"), "Next", "to the one that has it");
  failed.clear();
  // Sent from the Inbox, so nothing here heard of it.
  const { answersTo, keepAnswers } = await loadMod("../shared/doc-answers.js"),
    { keepComments } = await loadMod("../shared/doc-comments.js"),
    one = p.docs.docs.find((doc) => doc.title === "One"),
    { said } = answersTo(one),
    [k] = Object.keys(said);
  keepAnswers(one, { said: { ...said, [k]: { ...said[k], sent: Date.now() } } });
  p.sidebar();
  assert.equal(p.at("answer-told"), null, "gone once that one is sent another way");
  keepComments(p.docs.doc(), { list: [{ id: "c1", text: "Nice", at: 1, on: { kind: "doc" } }] });
  p.draw();
  assert.equal(
    p.docs.answers.failedOn(p.docs.doc()),
    null,
    "and it stays gone when the bar has something else to send",
  );
});

test("Send takes the words as they are at the press, also those just typed", async () => {
  const p = await open({ docs: { one: DOCS.one, three: DOCS.three } });
  await p.click("recommend");
  await p.click("answers-on");
  await p.click("recommend");
  assert.equal(p.says("answers-all"), "Send 2");
  const [q] = (await loadMod("tc-docs/questions.js")).questionsIn(p.docs.doc()),
    note = p.docs.answers.notes.get(p.docs.answers.noteKey(p.docs.doc(), q));
  const button = p.at("answers-all");
  note.input.set_value("but not on a phone");
  note.input.listeners.change?.({}, p.cx);
  button.handlers.on_click({}, p.cx);
  await settle();
  const { answersTo } = await loadMod("../shared/doc-answers.js");
  assert.equal(answersTo(p.docs.doc()).said[q.key].note, "but not on a phone");
  assert.equal(p.pressed()[0].all.length, 2);
});

test("a second press right behind Next doesn't act on the doc it opened", async () => {
  const phone = (title) => `# ${title}\n\nVerdict: needs you: try it on ${title}.\n`,
    p = await open({ docs: { phone: phone("Phone"), tablet: phone("Tablet"), watch: phone("Watch") }, first: "phone" });
  await p.click("answers-on");
  const second = p.title();
  assert.notEqual(second, "Phone");
  await p.slips("answers-on");
  assert.equal(p.title(), second);
  await p.click("answers-on");
  assert.notEqual(p.title(), second);
});

test("a double click on Next in the row goes on by one doc", async () => {
  const p = await open();
  p.docs.runCommand("next-ask", p.cx);
  p.docs.runCommand("next-ask", p.cx);
  await settle();
  assert.equal(p.title(), "Three");
  p.docs.answers.turnedAt = 0;
  p.docs.runCommand("next-ask", p.cx);
  await settle();
  assert.equal(p.title(), "Two");
});

test("one that comes back says so while another is still held, and can be sent again from there", async () => {
  const how = new Map(),
    p = await open({
      docs: { one: DOCS.one, three: DOCS.three },
      asks: (all) =>
        all.map((ask) => ({
          ...ask,
          ...(ask.number === "30" && { to: { name: "nav", address: "t2", app: "claude-code" } }),
          ...how.get(ask.number),
        })),
    }),
    { keepAnswers, answersTo } = await loadMod("../shared/doc-answers.js"),
    { questionsIn } = await loadMod("tc-docs/questions.js");
  await p.click("recommend");
  await p.click("answers-on");
  await p.click("recommend");
  await p.click("answers-all");
  assert.equal(p.says("answer-told"), "Both sent at " + p.says("answer-told").split(" at ")[1]);
  // The other session has a draft in its box.
  const three = p.docs.doc(),
    [q] = questionsIn(three),
    { now } = Date;
  how.set("10", { failed: "Couldn't send to HQ: it's waiting on a prompt. It's still here." });
  try {
    for (let i = 0; i < 40; i++) {
      Date.now = () => now() + i * 200;
      keepAnswers(three, { sending: Date.now(), goes: { [q.key]: Date.now() } });
      p.sidebar();
      await settle();
    }
    assert.match(p.says("answer-told"), /^Couldn't send to HQ: it's waiting on a prompt/);
    assert.ok(p.docs.answers.sendsAll, "the other is still waited for");
    p.docs.show(key("one"), p.cx);
    assert.equal(p.says("answers-send"), "Send to HQ");
    const { said } = answersTo(three);
    keepAnswers(three, { sending: null, goes: null, said: { ...said, [q.key]: { ...said[q.key], sent: Date.now() } } });
    for (let i = 0; i < 20; i++) {
      p.sidebar();
      await settle();
    }
  } finally {
    Date.now = now;
  }
  assert.equal(p.docs.answers.sendsAll, false);
  assert.deepEqual(p.said("one"), [["a", false]]);
});

test("Next in the row keeps a doc whose send failed, as the bar's does", async () => {
  const p = await open();
  await p.click("recommend");
  p.docs.answers.failed = { key: p.docs.doc().key, text: "Couldn't send to HQ" };
  p.docs.answers.turnedAt = 0;
  p.docs.runCommand("next-ask", p.cx);
  await settle();
  assert.deepEqual([p.title(), p.tabs()], ["Three", ["one", "three"]]);
});

test("a doc that needs you with nothing to pick has a quiet way on, and stays", async () => {
  const p = await open({
    docs: { phone: "# Phone\n\nVerdict: needs you: try it on your phone.\n", three: DOCS.three },
    first: "phone",
  });
  assert.equal(p.says("answers-on"), "Next");
  await p.click("answers-on");
  assert.deepEqual([p.title(), p.tabs()], ["Three", ["phone", "three"]]);
});

test("the last doc sends the one answer there is, in words for one", async () => {
  const p = await open({ docs: { three: DOCS.three }, first: "three" }),
    { inboxAsks, toSend } = await loadMod("tc-docs/onward.js");
  await p.click("recommend");
  p.sidebar();
  p.docs.answers.sendEvery(p.docs.doc(), () => ({ asks: toSend(inboxAsks()), talks: [] }), p.cx);
  await settle();
  assert.match(p.says("answer-told"), /^Sent to HQ/);
});

test("an answer picked in the Inbox counts in the bar's Send at once", async () => {
  let picked = false;
  const more = (answered) => (all) => [
      ...all,
      {
        ...all[0],
        id: "351",
        doc: null,
        key: "351",
        path: null,
        number: "351",
        title: "Rename the board?",
        pick: answered ? "a" : null,
        answered,
      },
    ],
    p = await open({ docs: { one: DOCS.one, three: DOCS.three }, asks: (all) => more(picked)(all) });
  await p.click("recommend");
  await p.click("answers-on");
  await p.click("recommend");
  await p.click("answers-on");
  assert.equal(p.says("answers-all"), "Send 2");
  let draws = 0;
  p.cx.notify = () => draws++;
  const { wake } = await loadMod("../shared/tell.js"),
    { TO_SEND } = await loadMod("../shared/home-data.js"),
    hears = async () => {
      p.sidebar();
      wake(TO_SEND);
      await settle();
    };
  await hears();
  assert.equal(draws, 0, "nothing it says has changed");
  picked = true;
  await hears();
  assert.equal(draws, 1);
  assert.equal(p.says("answers-all"), "Send 3");
});

test("what the sidebar tells reads nothing of the kept tabs, since that would be from the sidebar's own storage", async () => {
  const p = await open(),
    { wake } = await loadMod("../shared/tell.js"),
    { TO_SEND } = await loadMod("../shared/home-data.js");
  p.docs.runCommand(`keep=${key("one")}`, p.cx);
  await p.click("recommend");
  assert.equal(p.says("answers-on"), "Next");
  let draws = 0;
  p.cx.notify = () => draws++;
  const { getItem } = localStorage;
  localStorage.getItem = (name) => (name === "tabs.kept" ? null : getItem.call(localStorage, name));
  try {
    p.sidebar();
    wake(TO_SEND);
    await settle();
  } finally {
    localStorage.getItem = getItem;
  }
  assert.equal(draws, 0);
});

test("once all of the last doc has gone, Close is where Next was: it goes back to where you came from, and Back opens the doc again", async () => {
  const p = await open({ docs: { three: DOCS.three, read: "# Read\n\nNothing to do.\n" }, first: "read" });
  p.docs.show(key("three"), p.cx);
  assert.equal(p.at("close-doc"), null, "it still asks");
  await p.click("recommend");
  assert.equal(p.at("close-doc"), null, "a pick hasn't gone yet");
  await p.click("answers-send");
  assert.equal(p.says("close-doc"), "Close");
  assert.doesNotMatch(p.says("answer-bar"), /No other doc/, "Close says that");
  p.at("close-doc").handlers.on_click({ click_count: 2 }, p.cx);
  assert.equal(p.title(), "Three", "the second press of a double click on Send isn't one on Close");
  await p.click("close-doc");
  assert.deepEqual([p.title(), p.tabs()], ["Read", ["read"]]);
  p.docs.go("back", p.cx);
  assert.equal(p.title(), "Three");
});

test("Close goes past a doc that has closed since, to the list where nothing else is open", async () => {
  const p = await open({ docs: { three: DOCS.three, read: "# Read\n\nNothing to do.\n" }, first: "read" });
  p.docs.show(key("three"), p.cx);
  p.docs.close(key("read"), p.cx);
  await p.click("recommend");
  await p.click("answers-send");
  await p.click("close-doc");
  assert.deepEqual([p.docs.active, p.tabs()], [null, []]);
});

test("while another doc needs you, Next stays where Close would be", async () => {
  const p = await open();
  await p.click("recommend");
  await p.click("answers-send");
  assert.ok(p.at("next-after"));
  assert.equal(p.at("close-doc"), null);
});

test("there's no Close while a send is on its way, or once it has failed", async () => {
  let arrive;
  const p = await open({
    docs: { three: DOCS.three, read: "# Read\n\nNothing to do.\n" },
    first: "three",
    hc: () => new Promise((resolve) => (arrive = resolve)),
  });
  await p.click("recommend");
  await p.click("answers-send");
  assert.ok(p.at("answer-told"));
  assert.equal(p.at("close-doc"), null, "on its way");
  p.docs.show(key("read"), p.cx);
  p.docs.show(key("three"), p.cx);
  assert.equal(p.at("close-doc"), null, "still on its way, though the bar has forgotten");
  arrive({ code: 9, stdout: "", stderr: '{"error":{"kind":"blocked"}}' });
  await settle();
  await settle();
  assert.equal(p.at("close-doc"), null, "it came back");
  await p.click("answers-send");
  arrive({ code: 0, stdout: "", stderr: "" });
  for (let i = 0; i < 5; i++) await settle();
  assert.ok(p.at("close-doc"));
});

test("a doc that asks nothing has Close from where its words end, and not while a comment waits", async () => {
  const p = await open({ docs: { read: "# Read\n\nNothing to do.\n" }, first: "read" }),
    scroll = p.docs.scrolls.get(key("read"));
  scroll.viewport = 800;
  scroll.content = 700;
  p.docs.heights.clear();
  p.docs.laidOut = null;
  assert.equal(p.at("close-doc"), null, "not all laid out yet, so it only looks short");
  scroll.content = 3000;
  p.docs.doc().blocks.forEach((_b, i) => p.docs.heights.set(`${key("read")}|${i + 1}`, 1000));
  p.docs.heights.set(`${key("read")}|0`, 100);
  p.draw();
  assert.equal(p.at("close-doc"), null, "still reading");
  assert.ok(p.at("comment-whole"));
  scroll.y = 2100;
  assert.equal(p.says("close-doc"), "Close");
  scroll.y = 0;
  assert.ok(p.at("close-doc"), "it stays, so the bar changes once");
  p.at("close-doc").handlers.on_click({ click_count: 2 }, p.cx);
  assert.equal(p.title(), "Read", "the end of a double click on what stood there isn't a press on it");
  p.docs.runCommand("comment=open 1", p.cx);
  p.docs.comments.input.set_value("Half a tho");
  p.docs.comments.input.listeners.change?.({}, p.cx);
  assert.equal(p.at("close-doc"), null);
});

test("a doc that asks for something with nothing to pick has no Close", async () => {
  const p = await open({ docs: { phone: "# Phone\n\nVerdict: needs you: try it on your phone.\n" }, first: "phone" }),
    scroll = p.docs.scrolls.get(key("phone"));
  Object.assign(scroll, { viewport: 800, content: 300 });
  assert.equal(p.at("close-doc"), null);
});
