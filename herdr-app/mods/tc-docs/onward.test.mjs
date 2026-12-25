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
  // And until when each asked is kept, or one you go past in between counts as asking anew.
  const isNoted = () =>
    docs.docs.every((doc) => !questionsIn(doc).length || host.state.shared["tc.docs.answers"]?.[doc.key]?.asks);
  for (let i = 0; i < 50 && !isNoted(); i++) await settle();
  assert.ok(isNoted());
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
    remove(name) {
      names.splice(names.indexOf(`${name}.md`), 1);
      delete files[`${name}.md`];
      docs.docs = docs.docs.filter((doc) => doc.key !== key(name));
    },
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
    // Its key, as far from the last as two that are both meant.
    async keyed() {
      docs.answers.turnedAt = 0;
      draw();
      find(docs.render(cx), "docs").handlers["on_action tc-docs-send"]({}, cx);
      await settle();
    },
  };
}
// Until what was sent has arrived, or is back.
const lands = async () => {
  for (let i = 0; i < 20; i++) await settle();
};
// Every message that went, and `fails`, which has those that have it in them come back.
function mailbox() {
  const box = { went: [], fails: null, waits: null };
  box.hc = async (args) => {
    const words = args.join(" ");
    if (box.waits) await box.waits;
    if (box.fails && words.includes(box.fails)) return { code: 9, stdout: "", stderr: '{"error":{"kind":"blocked"}}' };
    if (args[0] === "send") box.went.push(words);
    return { code: 0, stdout: "", stderr: "" };
  };
  return box;
}

test("one button sends a doc's answers and opens the next that needs you, and on the last it says Send", async () => {
  const box = mailbox(),
    p = await open({ hc: box.hc });
  assert.equal(p.says("answers-send"), "Send to HQ", "not before it's answered");
  await p.click("recommend");
  assert.deepEqual([p.says("answers-send"), p.at("answers-on"), p.at("answers-all")], ["Send and next", null, null]);
  assert.match(
    p.at("answers-send").tip,
    /^Send to HQ, then open “Three”.*\nCloses this one\. Ctrl\+click keeps it open\.$/,
  );
  await p.click("answers-send");
  assert.deepEqual([p.title(), p.tabs()], ["Three", ["three"]]);
  await lands();
  assert.deepEqual([p.said("one"), box.went.length], [[["a", true]], 1]);
  await p.click("recommend");
  await p.click("answers-send");
  assert.deepEqual([p.title(), p.tabs()], ["Two", ["two"]]);
  await lands();
  assert.equal(p.says("answers-send"), "Send to HQ", "it's the last");
  assert.doesNotMatch(p.at("answers-send").tip ?? "", /then open/);
  await p.click("recommend");
  assert.equal(p.says("answers-send"), "Send to HQ");
  assert.match(p.at("answers-send").tip, /^Send to HQ/);
  await p.click("answers-send");
  await lands();
  assert.deepEqual([p.title(), box.went.length, p.docs.pile().length], ["Two", 3, 0]);
  assert.match(p.says("answer-told"), /^All sent to HQ/);
  assert.deepEqual([p.docs.answers.failures.size, p.docs.answers.busy, p.docs.answers.onWay.size], [0, 0, 0]);
  p.docs.go("back", p.cx);
  assert.equal(p.title(), "Three");
});

test("the next doc opens without waiting for the send", async () => {
  const box = mailbox();
  let arrive;
  box.waits = new Promise((resolve) => (arrive = resolve));
  const p = await open({ hc: box.hc });
  await p.click("recommend");
  await p.click("answers-send");
  assert.deepEqual([p.title(), p.tabs(), p.said("one")], ["Three", ["three"], [["a", false]]]);
  arrive();
  await lands();
  assert.deepEqual(p.said("one"), [["a", true]]);
});

test("while a question is still open, Send takes what's answered and stays", async () => {
  const box = mailbox(),
    p = await open({ hc: box.hc, first: "two" }),
    [first] = (await loadMod("tc-docs/questions.js")).questionsIn(p.docs.doc());
  await p.click(`choice-${first.key}-b`);
  assert.equal(p.says("answers-send"), "Send to HQ");
  await p.click("answers-send");
  await lands();
  assert.deepEqual([p.title(), box.went.length], ["Two", 1]);
  await p.click("recommend");
  assert.equal(p.says("answers-send"), "Send and next", "the other is all that's left");
});

test("a doc whose send fails is back beside the one you're on, says why, and has all you wrote, also once the next one went", async () => {
  const box = mailbox(),
    p = await open({ hc: box.hc }),
    { keepComments, commentsOn } = await loadMod("../shared/doc-comments.js"),
    { questionsIn } = await loadMod("tc-docs/questions.js"),
    one = p.docs.doc(),
    [q] = questionsIn(one),
    note = p.docs.answers.notes.get(p.docs.answers.noteKey(one, q));
  const notes = [];
  host.state.notify = (note) => notes.push(note);
  box.fails = "not on a phone";
  await p.click("recommend");
  note.input.set_value("but not on a phone");
  note.input.listeners.change?.({}, p.cx);
  keepComments(one, { list: [{ id: "c1", text: "Too tight", at: 1, on: { kind: "doc" } }] });
  await p.click("answers-send");
  assert.equal(p.title(), "Three");
  await p.click("recommend");
  await p.click("answers-send");
  assert.equal(p.title(), "Two");
  await lands();
  assert.equal(box.went.length, 1, "only the second went");
  assert.deepEqual(p.tabs(), ["one", "two"]);
  const [told] = notes;
  assert.equal(notes.length, 1);
  assert.match(told.title, /^Couldn't send to HQ/);
  assert.match(told.body, /is still on “One”/);
  assert.match(told.action.name, /one\.md$/, "a press on it opens the doc");
  await p.click("recommend");
  assert.equal(p.says("answers-send"), "Send and next", "it asks again, so this isn't the last");
  p.docs.show(key("one"), p.cx);
  assert.match(p.says("answer-aside"), /^Couldn't send to HQ: .* Your answers and comments are still here\.$/);
  assert.equal(p.docs.answers.said(one)[q.key].note, "but not on a phone");
  assert.equal(commentsOn(one).list[0].text, "Too tight");
  box.fails = null;
  await p.click("answers-send");
  await lands();
  assert.match(box.went.at(-1), /but not on a phone[^]*Too tight/);
  assert.equal(p.docs.answers.failedOn(one), null);
});

test("Undo on a doc you went on from has its answer back to change and send again", async () => {
  const box = mailbox(),
    p = await open({ hc: box.hc });
  await p.click("recommend");
  await p.click("answers-send");
  await lands();
  p.docs.go("back", p.cx);
  assert.equal(p.title(), "One");
  await p.click("undo-done");
  assert.deepEqual(p.said("one"), [["a", false]]);
  await p.click("answers-send");
  await lands();
  assert.deepEqual([p.said("one"), box.went.length], [[["a", true]], 2]);
});

test("Send takes the words as they are at the press, also those just typed", async () => {
  const box = mailbox(),
    p = await open({ hc: box.hc });
  await p.click("recommend");
  const [q] = (await loadMod("tc-docs/questions.js")).questionsIn(p.docs.doc()),
    note = p.docs.answers.notes.get(p.docs.answers.noteKey(p.docs.doc(), q)),
    button = p.at("answers-send");
  note.input.set_value("but not on a phone");
  note.input.listeners.change?.({}, p.cx);
  p.docs.answers.turnedAt = 0;
  button.handlers.on_click({}, p.cx);
  await lands();
  assert.match(box.went[0], /but not on a phone/);
  assert.equal(p.title(), "Three");
});

test("a doc's comments go with its answers, and one with nothing to pick goes on once your words have gone", async () => {
  const box = mailbox(),
    phone = "# Phone\n\nVerdict: needs you: try it on your phone.\n",
    p = await open({ docs: { one: DOCS.one, phone, three: DOCS.three }, hc: box.hc }),
    { keepComments } = await loadMod("../shared/doc-comments.js"),
    comments = (id, text) => keepComments(p.docs.doc(), { list: [{ id, text, at: 1, on: { kind: "doc" } }] });
  await p.click("recommend");
  comments("c1", "Too tight");
  await p.click("answers-send");
  await lands();
  assert.match(box.went[0], /^send[^]*10a[^]*Too tight/);
  assert.deepEqual([p.title(), p.tabs()], ["Phone", ["phone"]]);
  assert.deepEqual([p.at("answers-send"), p.at("answers-on")], [null, null], "Next is in the row at the top");
  comments("c2", "It scrolls fine");
  assert.equal(p.says("answers-send"), "Send and next");
  await p.click("answers-send");
  await lands();
  assert.match(box.went[1], /It scrolls fine/);
  assert.deepEqual([p.title(), p.tabs()], ["Three", ["phone", "three"]], "it still asks, so its tab stays");
});

test("a comment on a doc that never asked sends and stays, with the way on beside it", async () => {
  const box = mailbox(),
    p = await open({ docs: { one: DOCS.one, read: "# Read\n\nNothing to do.\n" }, first: "read", hc: box.hc }),
    { keepComments } = await loadMod("../shared/doc-comments.js");
  keepComments(p.docs.doc(), { list: [{ id: "c1", text: "Nice", at: 1, on: { kind: "doc" } }] });
  assert.equal(p.says("answers-send"), "Send to HQ");
  await p.click("answers-send");
  await lands();
  assert.equal(p.title(), "Read");
});

test("Send goes back to a doc you skipped, and Next in the row sends nothing", async () => {
  const box = mailbox(),
    p = await open({ docs: { one: DOCS.one, three: DOCS.three }, hc: box.hc });
  await p.click("recommend");
  p.docs.answers.turnedAt = 0;
  p.docs.runCommand("next-ask", p.cx);
  await settle();
  assert.deepEqual([p.title(), p.said("one"), box.went], ["Three", [["a", false]], []], "kept, not sent");
  await p.click("recommend");
  assert.equal(p.says("answers-send"), "Send and next");
  await p.click("answers-send");
  await lands();
  assert.deepEqual([p.title(), p.says("answers-send"), box.went.length], ["One", "Send to HQ", 1]);
});

test("a doc you ask to keep keeps its tab as you go on, by Ctrl+click or its pin", async () => {
  const after = async (event, does = () => {}) => {
    const p = await open();
    await p.click("recommend");
    does(p);
    await p.click("answers-send", event);
    await lands();
    return [p.title(), p.tabs()];
  };
  assert.deepEqual(await after({ modifiers: { control: true } }), ["Three", ["one", "three"]]);
  assert.deepEqual(JSON.parse(localStorage.getItem("tabs.kept")), [key("one")], "as its pin would");
  const pinned = (p) => p.docs.runCommand(`keep=${key("one")}`, p.cx);
  assert.deepEqual(await after(undefined, pinned), ["Three", ["one", "three"]]);
});

test("Next in the row takes over the tab of a doc you've answered, and leaves one that still asks, or that you keep", async () => {
  const after = async (command, does = (p) => p.click("recommend")) => {
    const p = await open();
    await does(p);
    p.draw();
    p.docs.answers.turnedAt = 0;
    p.docs.runCommand(command, p.cx);
    await settle();
    return [p.title(), p.tabs()];
  };
  assert.deepEqual(await after("next-ask"), ["Three", ["three"]]);
  assert.deepEqual(await after("next-ask-keep"), ["Three", ["one", "three"]]);
  assert.deepEqual(await after("next-ask", () => {}), ["Three", ["one", "three"]], "nothing picked yet");
  assert.deepEqual(await after("next-ask", (p) => p.docs.runCommand("answer=10b", p.cx)), ["Three", ["three"]]);
});

test("a quick second press right behind one that turned the page doesn't act on what it opened", async () => {
  const box = mailbox(),
    p = await open({ hc: box.hc }),
    three = p.docs.docs.find(({ title }) => title === "Three");
  p.docs.answers.recommend(three); // Picked before, so its Send is ready.
  await p.click("recommend");
  await p.slips("answers-send");
  assert.equal(p.title(), "One", "right behind Use recommended");
  await p.click("answers-send");
  assert.equal(p.title(), "Two", "the one that has only to be sent comes last");
  p.docs.show(key("three"), p.cx);
  await p.slips("answers-send");
  p.at("answers-send").handlers.on_click({ click_count: 2 }, p.cx);
  await lands();
  assert.deepEqual([p.title(), box.went.length], ["Three", 1]);
});

test("Ctrl+Enter does what the button does, once for as long as it's held", async () => {
  const box = mailbox(),
    p = await open({ docs: { one: DOCS.one, three: DOCS.three }, hc: box.hc });
  await p.keyed();
  await lands();
  assert.deepEqual([p.title(), box.went], ["One", []], "nothing is picked");
  p.docs.runCommand("comment=whole Fine by me", p.cx);
  p.docs.keyedAt = 0;
  p.cx.propagate = () => {};
  await p.keyed();
  await lands();
  assert.deepEqual(box.went, [], "the bar has Add there, and no Send");
  p.docs.comments.leave();
  p.docs.keyedAt = 0;
  p.docs.answers.recommend(p.docs.docs.find(({ title }) => title === "Three"));
  await p.click("recommend");
  let focused = 0;
  p.docs.handle = { ...p.docs.handle, focus: () => focused++ };
  await p.keyed();
  assert.equal(focused, 1, "the box you typed in goes with its doc, so the page has the keyboard for the next press");
  await p.keyed();
  await lands();
  assert.deepEqual([p.title(), box.went.length], ["Three", 1], "the next doc's answer needs a press of its own");
  p.docs.keyedAt -= 1900;
  await p.keyed();
  await lands();
  assert.equal(box.went.length, 1, "on a Mac a held key can take that long to come again");
  find(p.draw(), "docs").handlers.on_key_up({ key: "enter" }, p.cx);
  await p.keyed();
  await lands();
  assert.equal(box.went.length, 2);
});

test("a question that no doc has comes after the last doc's Send, in the Inbox", async () => {
  const box = mailbox(),
    extra = {
      id: "question board-9",
      doc: null,
      key: "9",
      path: null,
      number: "9",
      title: "Rename the board?",
      to: { name: "HQ", address: "t14" },
      pick: null,
      note: "",
      answered: false,
      sent: false,
      busy: false,
    },
    p = await open({ docs: { one: DOCS.one }, asks: (all) => [...all, extra], hc: box.hc });
  await p.click("recommend");
  assert.equal(p.says("answers-send"), "Send to HQ");
  await p.click("answers-send");
  await lands();
  assert.equal(p.says("next-after"), "Next: 9. Rename the board?");
  await p.click("next-after");
  assert.deepEqual(
    p.pressed().map(({ id, show }) => [id, show]),
    [["question board-9", true]],
  );
});

test("with nobody to send to it copies, and stays for you to paste", async () => {
  const p = await open();
  host.state.terminals = [];
  await p.click("recommend");
  assert.equal(p.says("answers-send"), "Copy answers");
  await p.click("answers-send");
  await lands();
  assert.equal(p.title(), "One");
});

test("a double click on Next in the row goes on by one doc", async () => {
  const p = await open();
  p.docs.runCommand("next-ask", p.cx);
  p.docs.answers.turnedAt = Date.now(); // However slow the computer is.
  p.docs.runCommand("next-ask", p.cx);
  await settle();
  assert.equal(p.title(), "Three");
  p.docs.answers.turnedAt = 0;
  p.docs.runCommand("next-ask", p.cx);
  await settle();
  assert.equal(p.title(), "Two");
});

test("Next in the row keeps a doc whose send failed", async () => {
  const p = await open();
  await p.click("recommend");
  p.docs.answers.failures.set(p.docs.doc().key, {
    keys: p.docs.answers.waiting(p.docs.doc()).map((q) => q.key),
    text: "Couldn't send to HQ",
  });
  p.docs.answers.turnedAt = 0;
  p.docs.runCommand("next-ask", p.cx);
  await settle();
  assert.deepEqual([p.title(), p.tabs()], ["Three", ["one", "three"]]);
});

test("an answer given in the Inbox to a question in no doc changes where Next goes at once", async () => {
  let picked = false;
  const extra = (all) => [
      ...all,
      {
        ...all[0],
        id: "351",
        doc: null,
        key: "351",
        path: null,
        number: "351",
        title: "Rename the board?",
        pick: picked ? "a" : null,
        answered: picked,
      },
    ],
    p = await open({ docs: { one: DOCS.one }, asks: extra }),
    { wake } = await loadMod("../shared/tell.js"),
    { TO_SEND } = await loadMod("../shared/home-data.js"),
    hears = async () => {
      p.sidebar();
      wake(TO_SEND);
      await settle();
    };
  p.draw();
  assert.equal(p.docs.bar().pile.next.title, "Rename the board?");
  await lands();
  let draws = 0;
  p.cx.notify = () => draws++;
  await hears();
  assert.equal(draws, 0, "nothing it says has changed");
  picked = true;
  await hears();
  assert.equal(draws, 1);
  assert.equal(p.docs.bar().pile.next, null);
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

test("Send stays on a doc with a question it couldn't read, which waits for you in chat", async () => {
  const box = mailbox(),
    p = await open({
      docs: {
        one: `${DOCS.one.replace("needs you: 10.", "needs you: answer both.")}\n## 11. Which size?\n\n- **b. Big.**\n- **c. Small.**\n`,
        three: DOCS.three,
      },
      hc: box.hc,
    });
  await p.click("recommend");
  assert.equal(p.says("answers-send"), "Send to HQ");
  await p.click("answers-send");
  await lands();
  assert.deepEqual([p.title(), box.went.length], ["One", 1]);
});

test("a doc that has waited for days goes on to the next one too, and keeps its tab", async () => {
  const box = mailbox(),
    p = await open({ hc: box.hc }),
    all = structuredClone(host.state.shared["tc.docs.answers"]);
  all[key("one")].asks = { ...all[key("one")].asks, at: Date.now() - 3 * 86_400_000 };
  host.state.shared["tc.docs.answers"] = all;
  p.docs.show(key("three"), p.cx);
  p.docs.show(key("one"), p.cx);
  await p.click("recommend");
  assert.equal(p.says("answers-send"), "Send and next");
  assert.equal(p.docs.onward(p.docs.doc()).under, null, "its tab stays, so nothing says it closes");
  await p.click("answers-send");
  await lands();
  assert.deepEqual([p.title(), box.went.length], ["Three", 1]);
  assert.ok(p.tabs().includes("one"));
});

test("why a send failed is gone once that went another way, also with a new comment waiting", async () => {
  const box = mailbox(),
    p = await open({ hc: box.hc }),
    { say } = await loadMod("../shared/doc-answers.js"),
    { keepComments } = await loadMod("../shared/doc-comments.js"),
    { questionsIn } = await loadMod("tc-docs/questions.js"),
    one = p.docs.doc();
  box.fails = "10a";
  await p.click("recommend");
  await p.click("answers-send");
  await lands();
  assert.match(p.docs.answers.failedOn(one), /^Couldn't send to HQ/);
  say(one, questionsIn(one)[0], { sent: Date.now() });
  keepComments(one, { list: [{ id: "c1", text: "Another thought", at: 1, on: { kind: "doc" } }] });
  assert.equal(p.docs.answers.failedOn(one), null);
});

test("a send that Docs lost as it closed has its doc's tab back, and a press on the notice opens it", async () => {
  const p = await open(),
    one = p.docs.doc(),
    notes = [];
  p.docs.show(key("two"), p.cx);
  p.docs.close(key("one"), p.cx);
  host.state.notify = (note) => notes.push(note);
  p.docs.answers.tellLost(one, "Couldn't tell whether it got to HQ.");
  assert.ok(p.tabs().includes("one"));
  assert.match(notes[0].action.name, /one\.md$/);
});

test("a doc deleted while its send was failing gets no tab, and the notice says it's gone", async () => {
  const box = mailbox(),
    p = await open({ hc: box.hc }),
    notes = [];
  let arrives;
  box.waits = new Promise((resolve) => (arrives = resolve));
  box.fails = "10a";
  host.state.notify = (note) => notes.push(note);
  await p.click("recommend");
  await p.click("answers-send");
  await lands();
  p.remove("one");
  arrives();
  await lands();
  assert.ok(!p.docs.open.includes(key("one")));
  assert.match(notes[0].body, /“One” was deleted meanwhile\.$/);
  assert.equal(notes[0].action, undefined);
});
