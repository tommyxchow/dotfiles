import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, nested, find, findAll, style, text } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { openDocs, overlay } from "../../test/open-docs.mjs";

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
    { stillDown, takeOff } = await loadMod("../shared/written-down.js"),
    { answersTo } = await loadMod("../shared/doc-answers.js"),
    { questionsIn } = await loadMod("tc-docs/questions.js");
  tell(HOME_ANSWERS, []);
  takeOff(() => true);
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
  const docs = await openDocs(cx);
  assert.deepEqual(
    docs.docs.map(({ size }) => size).sort(),
    Object.values(files)
      .map((body) => body.length)
      .sort(),
  );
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
    pressed: () => [...stillDown(), ...told(HOME_ANSWERS)].sort((a, b) => a.at - b.at), // With the words written down for it.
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
  assert.match(p.at("answers-send").tip, /^Send to HQ, then open “Three”.*\nCloses this one\. Ctrl\+click pins it\.$/);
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
  const pinned = (p) => p.docs.runCommand(`pin=${key("one")}`, p.cx);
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
  assert.deepEqual(await after("next-ask-pin"), ["Three", ["one", "three"]]);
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

test("Ctrl+Enter does what the button does, once for as long as it's held", async (t) => {
  const box = mailbox(),
    p = await open({ docs: { one: DOCS.one, three: DOCS.three }, hc: box.hc });
  // Only the time between key events counts, however long it takes to draw and send.
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  await p.keyed();
  await lands();
  assert.deepEqual([p.title(), box.went], ["One", []], "nothing is picked");
  p.docs.runCommand("comment=whole Fine by me", p.cx);
  t.mock.timers.tick(2500);
  p.cx.propagate = () => {};
  await p.keyed();
  await lands();
  assert.deepEqual(box.went, [], "the bar has Add there, and no Send");
  p.docs.comments.leave();
  t.mock.timers.tick(2500);
  p.docs.answers.recommend(p.docs.docs.find(({ title }) => title === "Three"));
  await p.click("recommend");
  let focused = 0;
  p.docs.handle = { ...p.docs.handle, focus: () => focused++ };
  await p.keyed();
  assert.equal(p.title(), "Three", "after 2500 ms without a repeat, a fresh press advances");
  assert.equal(focused, 1, "the box you typed in goes with its doc, so the page has the keyboard for the next press");
  await p.keyed();
  await lands();
  assert.deepEqual([p.title(), box.went.length], ["Three", 1], "the next doc's answer needs a press of its own");
  t.mock.timers.tick(1900);
  await p.keyed();
  await lands();
  assert.equal(box.went.length, 1, "on a Mac a held key can take that long to come again");
  t.mock.timers.tick(2499);
  await p.keyed();
  await lands();
  assert.equal(box.went.length, 1, "a repeat just before 2500 ms still counts as held");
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
  await p.docs.learned; // Or its draw can come among the ones counted here.
  await settle();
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
  assert.equal(p.says("close-doc"), "Close doc");
  assert.doesNotMatch(p.says("answer-bar"), /No other doc/, "Close says that");
  p.at("close-doc").handlers.on_click({ click_count: 2 }, p.cx);
  assert.equal(p.title(), "Three", "the second press of a double click on Send isn't one on Close");
  await p.click("close-doc");
  assert.deepEqual([p.title(), p.tabs()], ["Read", ["read"]]);
  p.docs.go("back", p.cx);
  assert.equal(p.title(), "Three");
});

test("a pinned doc has no Close at its foot, and once all of it has gone the button there goes back and leaves its tab", async () => {
  const p = await open({ docs: { three: DOCS.three, read: "# Read\n\nNothing to do.\n" }, first: "read" });
  assert.ok(p.at("close-doc"));
  p.docs.runCommand(`pin=${key("read")}`, p.cx);
  assert.equal(p.at("close-doc"), null);
  p.docs.show(key("three"), p.cx);
  p.docs.runCommand(`pin=${key("three")}`, p.cx);
  await p.click("recommend");
  await p.click("answers-send");
  assert.equal(p.says("close-doc"), "Back");
  await p.click("close-doc");
  assert.deepEqual([p.title(), p.tabs().toSorted()], ["Read", ["read", "three"]]);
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

test("a doc that asks nothing has Close from the start, and closing it halfway through a comment keeps the words and says so", async () => {
  const p = await open({ docs: { read: "# Read\n\nNothing to do.\n" }, first: "read" }),
    scroll = p.docs.scrolls.get(key("read")),
    notes = [];
  host.state.notify = (note) => notes.push(note.title);
  Object.assign(scroll, { viewport: 800, content: 3000 });
  assert.equal(p.says("close-doc"), "Close doc");
  p.at("close-doc").handlers.on_click({ click_count: 2 }, p.cx);
  assert.equal(p.title(), "Read", "the end of a double click on what stood there isn't a press on it");
  p.docs.runCommand("comment=open 1", p.cx);
  p.docs.comments.input.set_value("Half a tho");
  p.docs.comments.input.listeners.change?.({}, p.cx);
  assert.equal(p.at("close-doc"), null, "Send has its place while there's something to send");
  p.docs.comments.input.set_value("");
  p.docs.comments.input.listeners.change?.({}, p.cx);
  assert.ok(p.at("close-doc"));
  p.docs.comments.input.set_value("Half a tho");
  p.docs.comments.input.listeners.change?.({}, p.cx);
  p.docs.closeToBack(p.docs.doc(), p.cx);
  assert.deepEqual(p.tabs(), []);
  assert.deepEqual(notes, ["Your comment is kept"]);
  p.docs.show(key("read"), p.cx);
  assert.equal(p.docs.comments.box.text, "Half a tho");
});

test("Close is back the moment a comment goes, and stays while it's on its way", async () => {
  let arrive;
  const p = await open({
    docs: { read: "# Read\n\nNothing to do.\n" },
    first: "read",
    hc: () => new Promise((resolve) => (arrive = resolve)),
  });
  p.docs.runCommand("comment=open 1", p.cx);
  p.docs.comments.input.set_value("Shorter, please");
  p.docs.comments.input.listeners.change?.({}, p.cx);
  await p.click("answers-send");
  assert.match(p.says("answer-told"), /^Sent to HQ/);
  assert.ok(p.at("close-doc"), "on its way");
  arrive({ code: 0, stdout: "", stderr: "" });
  await lands();
  assert.ok(p.at("close-doc"));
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

// The walk through every question that needs you, from the Inbox's button (shared/tour.js). `loose` is one that no doc asks.
const loose = (more = {}) => ({
  id: "question 5||",
  doc: null,
  key: "5",
  path: null,
  number: "5",
  title: "Push it?",
  to: { name: "HQ", address: "t14", app: "claude-code" },
  pick: null,
  note: "",
  answered: false,
  sent: false,
  busy: false,
  ...more,
});
const LOOSE_ITEM = {
  id: "question 5||",
  kind: "question",
  number: "5",
  title: "Push it?",
  from: "HQ",
  answer: {
    to: "HQ",
    at: "t14",
    app: null,
    picked: null,
    note: "",
    busy: false,
    failed: null,
    options: [
      { letter: "a", name: "Yes", why: "It's green.", recommended: true },
      { letter: "b", name: "No", why: "", recommended: false },
    ],
  },
};
async function walk({ asks = (all) => [...all, loose()], ...more } = {}) {
  const page = await open({ asks, ...more }),
    { tell } = await loadMod("../shared/tell.js"),
    { NEEDS } = await loadMod("../shared/home-data.js"),
    item = structuredClone(LOOSE_ITEM);
  tell(NEEDS, { at: Date.now(), open: 1, items: [item], requests: [], older: 0, went: [], quiet: null });
  page.sidebar();
  page.docs.answers.turnedAt = 0;
  page.docs.takes({ tour: true }, page.cx);
  return {
    ...page,
    item,
    // Where it says it is, by the bar's first words.
    place: () => /\d+ of \d+/.exec(text(page.draw()))?.[0],
    on: () => page.docs.doc()?.title ?? page.docs.asking,
    at: page.at,
  };
}

test("the last answer can scroll clear of a question bar that wrapped to three lines", async () => {
  const page = await walk({ asks: PICTURED, width: 218 });
  const bar = page.at("float-ask-in");
  assert.ok(bar.handlers.on_size_change);
  bar.handlers.on_size_change({ width: 168, height: 102 }, page.cx);
  const column = findAll(page.draw(), (el) => style(el, "pb") && find(el, "own-ask")).at(-1);
  assert.ok(style(column, "pb") >= 102 + style(page.at("float-ask"), "bottom"));
});

test("the walk asks one question at a time: the quick ones first, Send opens the next, and it says how far you are", async () => {
  const box = mailbox(),
    page = await walk({
      hc: box.hc,
      asks: (all) => [...all.map((ask) => ({ ...ask, picture: ask.number !== "30" })), loose()],
    });
  assert.deepEqual([page.on(), page.place(), page.says("answers-send")], ["Three", "1 of 5", "Send and next"]);
  assert.equal(page.at("recommend"), null, "nothing in its bar but the ways on");
  assert.equal(page.docs.bar().pile, null, "and the row has no second count and Next");
  const q = async (letter) => {
    const { questionsIn } = await loadMod("tc-docs/questions.js"),
      doc = page.docs.doc(),
      { answersTo } = await loadMod("../shared/doc-answers.js"),
      asked = questionsIn(doc).find(({ key }) => !answersTo(doc).said[key]?.pick);
    await page.click(`choice-${asked.key}-${letter}`);
  };
  await q("a");
  await page.click("answers-send");
  assert.deepEqual([page.on(), page.place()], ["question 5||", "2 of 5"], "one that no doc asks has a page of its own");
  assert.match(page.says("ask-title"), /5\. Push it\?/);
  await page.click("ask-answer-a");
  assert.deepEqual(page.pressed().at(-1).letter, "a");
  page.item.answer.picked = "a";
  await page.click("answers-send");
  assert.equal(page.pressed().at(-1).send, true);
  assert.deepEqual([page.on(), page.place()], ["One", "3 of 5"]);
  await q("b");
  await page.click("answers-send");
  assert.deepEqual([page.on(), page.place()], ["Two", "4 of 5"]);
  await q("a");
  await page.click("answers-send");
  assert.deepEqual([page.on(), page.place()], ["Two", "5 of 5"], "a doc's second question is next, in the same doc");
  assert.equal(page.says("answers-send"), "Send to HQ", "the last one only sends");
  await q("b");
  await page.click("answers-send");
  await lands();
  assert.equal(page.docs.tour, null);
  assert.equal(box.went.length, 4, "each answer went once");
});

test("on the walk Send answers at a doc's second question too, and the second press of a double click says nothing there", async () => {
  const page = await walk({ asks: (all) => all.filter(({ number }) => number !== "30" && number !== "10") }),
    { questionsIn } = await loadMod("tc-docs/questions.js"),
    [first, second] = questionsIn(page.docs.doc()),
    lacks = () => page.docs.answers.lacks;
  assert.equal(page.on(), "Two");
  page.docs.goToChange = () => {};
  await page.click(`choice-${first.key}-a`);
  await page.click("answers-send");
  await page.slips("answers-send");
  assert.equal(lacks(), null, "it came too soon to be about this one");
  await page.click("answers-send");
  assert.equal(lacks(), page.docs.answers.noteKey(page.docs.doc(), second));
});

test("a double click that lands on a Send with nothing picked says nothing", async () => {
  const p = await open({ hc: mailbox().hc });
  p.docs.goToChange = () => {};
  await p.click("recommend");
  await p.click("answers-send", { click_count: 1 });
  p.draw();
  await p.click("answers-send", { click_count: 2 });
  assert.deepEqual([p.title(), p.docs.answers.lacks], ["Three", null]);
});

test("the send key on a question's own page with nothing picked says what it waits for", async () => {
  const page = await walk({ asks: () => [loose()] });
  await page.keyed();
  assert.match(text(page.at("own-ask")), /^(Pick one of these|Write your answer)/);
});

test("a written answer on a question's own page goes through the same Send from inside the field", async (t) => {
  t.after(() => globalThis[Symbol.for("tc.handed")].clear());
  const page = await walk({ asks: () => [loose()] });
  page.draw();
  page.docs.writing.follow(page.cx);
  const { input } = page.docs.writing.own;
  input.listeners.focus({}, page.cx);
  input.set_value("Only on Monday");
  input.listeners.change({}, page.cx);
  assert.ok(find(page.at("own-ask"), "ask-send"));
  await page.click("ask-send");
  assert.deepEqual(
    page
      .pressed()
      .filter((p) => p.send)
      .map((p) => [p.letter, p.note]),
    [[null, "Only on Monday"]],
  );
});

test("a question on its own page takes your own words, alone or with a pick, and keeps them when you go on without sending", async () => {
  const page = await walk({ asks: () => [loose()] }),
    handed = () => page.pressed().map(({ words, letter, note, send }) => words ?? [letter, note, send]),
    { writing } = page.docs,
    type = (words) => {
      page.draw();
      writing.follow(page.cx);
      writing.own.input.listeners.focus({}, page.cx);
      writing.own.input.set_value(words);
      writing.own.input.listeners.change({}, page.cx);
    };
  assert.match(text(page.at("own-ask")), /Write your own answer$/);
  await page.click("answers-send");
  assert.deepEqual(handed(), [], "nothing to send yet");
  type("Not before Friday");
  const arrow = page.at("ask-send").handlers.on_click;
  await page.click("ask-answer-b");
  page.docs.answers.turnedAt = 0;
  arrow({}, page.cx);
  assert.deepEqual(handed(), ["Not before Friday", ["b", "Not before Friday", false]]);
  type("Not before Monday");
  page.docs.show(key("one"), page.cx);
  assert.equal(handed().at(-1), "Not before Monday", "kept as the page is left");
  page.docs.takes({ tour: true }, page.cx);
  type("Not this week");
  writing.own.input.set_value("Not this week\n");
  writing.own.input.set_selected_range({ start: 14, end: 14 });
  writing.own.input.listeners.change({}, page.cx);
  writing.own.input.listeners.submit({ shift: false }, page.cx);
  assert.deepEqual(handed().slice(-2), ["Not this week", ["b", "Not this week", true]]);
});

test("Send on a question's own page goes with the pick and the choices it shows, not with ones that changed since", async () => {
  const page = await walk({ asks: () => [loose()] }),
    { tell, told } = await loadMod("../shared/tell.js"),
    { NEEDS } = await loadMod("../shared/home-data.js"),
    becomes = (change) => {
      const now = structuredClone(LOOSE_ITEM);
      change(now.answer);
      tell(NEEDS, { ...told(NEEDS), items: [now] });
    };
  becomes((answer) => (answer.picked = "a"));
  const send = page.at("answers-send").handlers.on_click,
    [{ name }] = LOOSE_ITEM.answer.options;
  page.docs.answers.turnedAt = 0;
  becomes((answer) => {
    answer.picked = "b";
    answer.options[0].name = "Something else by now";
  });
  send({}, page.cx);
  await settle();
  const { letter, name: says, send: goes } = page.pressed().at(-1);
  assert.deepEqual([letter, says, goes], ["a", name, true]);
});

test("a retained Tour Send can't confirm a newly drawn note for the same choice", async () => {
  globalThis[Symbol.for("tc.handed")]?.clear();
  const page = await walk({ asks: () => [loose()] }),
    { tell, told } = await loadMod("../shared/tell.js"),
    { NEEDS } = await loadMod("../shared/home-data.js"),
    show = (note) => {
      const item = structuredClone(LOOSE_ITEM);
      Object.assign(item.answer, { picked: "a", note, draft: note });
      tell(NEEDS, { ...told(NEEDS), items: [item] });
      page.draw();
      page.docs.writing.follow(page.cx);
      return page.at("answers-send").handlers.on_click;
    },
    old = show("Only Friday"),
    current = show("Only Monday");
  page.docs.answers.turnedAt = 0;
  old({}, page.cx);
  assert.deepEqual(page.pressed(), []);
  current({}, page.cx);
  assert.deepEqual(
    page.pressed().map(({ letter, note }) => [letter, note]),
    [["a", "Only Monday"]],
  );
});

test("a second Enter sends nothing on the question that just came up, and the page has the keyboard there", async () => {
  const next = { ...loose(), id: "question 6||", number: "6", key: "6||" },
    page = await walk({ asks: () => [loose(), next] }),
    { tell, told } = await loadMod("../shared/tell.js"),
    { NEEDS } = await loadMod("../shared/home-data.js"),
    { writing } = page.docs;
  const six = { ...structuredClone(LOOSE_ITEM), id: next.id, number: "6" };
  six.answer.picked = "a";
  tell(NEEDS, { ...told(NEEDS), items: [page.item, six] });
  page.draw();
  writing.follow(page.cx);
  assert.equal(page.docs.asking, "question 5||");
  let blurred = 0;
  const { input } = writing.own; // The one that had the keyboard as both came.
  input.blur = () => blurred++;
  input.listeners.focus({}, page.cx);
  input.set_value("Not yet");
  input.listeners.change({}, page.cx);
  const oldArrow = page.at("ask-send").handlers.on_click;
  assert.match(page.at("ask-send").tip, /Send to HQ, then open/);
  const sends = () => page.pressed().filter(({ send }) => send);
  input.listeners.submit({ shift: false }, page.cx);
  assert.deepEqual([page.docs.asking, blurred, sends().length], ["question 6||", 1, 1]);
  input.listeners.submit({ shift: false }, page.cx);
  assert.equal(sends().length, 1, "nor one that's still on its way to the box that went");
  page.draw();
  writing.follow(page.cx);
  const enters = () => writing.own.input.listeners.submit({ shift: false }, page.cx);
  enters();
  assert.equal(sends().length, 1, "it may have come just before the page did");
  page.docs.answers.turnedAt = 0;
  enters();
  assert.equal(sends().length, 1, "or be held down");
  oldArrow({}, page.cx);
  assert.equal(sends().length, 1, "a late press on the previous field can't send the next pick");
  page.docs.keyUp({ key: "enter" }, page.cx);
  page.docs.answers.turnedAt = 0;
  enters();
  assert.equal(sends().length, 2);
});

test("what's typed on Home or a question's own page reaches the sidebar though its tab closes right after the last key", async () => {
  const { stillDown } = await loadMod("../shared/written-down.js");
  for (const on of ["home", "alone"]) {
    const { docs, cx, item, draw } = await walk({ asks: () => [loose()] });
    draw();
    const words = on === "home" ? docs.home.typing : docs.writing,
      { input } = words.own;
    if (on === "home") words.look([{ ...item, key: item.id }], item.id, cx);
    words.follow(cx);
    input.listeners.focus({}, cx);
    input.set_value(`Not yet, ${on}`);
    input.listeners.change({}, cx);
    docs.close(undefined, cx);
    assert.equal(stillDown().at(-1)?.words, `Not yet, ${on}`);
  }
});

test("a question reworded on its own page keeps what you're typing in its box, and another with its number doesn't get it", async () => {
  let line = loose();
  const page = await walk({ asks: () => [line] }),
    { writing } = page.docs,
    { input } = writing.own,
    { tell, told } = await loadMod("../shared/tell.js"),
    { NEEDS } = await loadMod("../shared/home-data.js"),
    becomes = (id, title, thread) => {
      line = { ...line, id };
      tell(NEEDS, { ...told(NEEDS), items: [{ ...structuredClone(LOOSE_ITEM), id, title, thread }] });
      page.sidebar();
      page.draw();
      writing.follow(page.cx);
      page.draw();
    };
  tell(NEEDS, { ...told(NEEDS), items: [{ ...structuredClone(LOOSE_ITEM), thread: "push" }] });
  page.draw();
  writing.follow(page.cx);
  input.listeners.focus({}, page.cx);
  input.set_value("Half a th");
  input.listeners.change({}, page.cx);
  becomes("question 5|now|", "Push it now?", "push");
  assert.equal(page.docs.asking, "question 5|now|");
  assert.deepEqual([input.value(), writing.own.focused], ["Half a th", true]);
  becomes("question 5|backups|", "Delete the backups?", "backups");
  assert.equal(writing.own.input.value(), "");
  assert.equal(page.pressed().at(-1).words, "Half a th");
});

test("one you skip is back at the end, one set aside is not, and going elsewhere keeps your place", async () => {
  const page = await walk({ asks: (all) => all });
  assert.deepEqual([page.on(), page.place()], ["One", "1 of 4"]);
  await page.click("skip-question");
  assert.deepEqual([page.on(), page.place()], ["Three", "1 of 4"]);
  await page.click("aside-question");
  assert.deepEqual(
    page.pressed().map(({ id, aside }) => [/three/.test(id), aside]),
    [[true, true]],
  );
  assert.deepEqual([page.on(), page.place()], ["Two", "2 of 4"]);
  page.docs.show(null, page.cx);
  assert.equal(page.place(), undefined);
  page.docs.show(key("two"), page.cx);
  assert.equal(page.place(), "2 of 4");
  await page.click("skip-question");
  await page.click("skip-question");
  assert.deepEqual([page.on(), page.place()], ["One", "2 of 4"]);
});

test("a question answered elsewhere while its page is up gives way to the next, and a reload is still at the same one", async () => {
  let gone = false;
  const page = await walk({
    asks: (all) => [...all.map((ask) => ({ ...ask, picture: true })), ...(gone ? [] : [loose()])],
  });
  assert.equal(page.on(), "question 5||");
  const again = await loadMod("tc-docs/main.js"),
    { default: Docs } = again,
    after = new Docs();
  after.init(null, page.cx);
  assert.equal(after.asking, "question 5||");
  assert.ok(after.cameAt > 0 && after.askScroll, "and goes on as the one before did");

  gone = true;
  page.sidebar();
  page.docs.cameAt = 0;
  page.docs.answers.turnedAt = 0;
  page.docs.passGone(page.cx);
  assert.deepEqual([page.on(), page.place()], ["One", "2 of 5"]);
  assert.ok(!page.docs.answers.meant(), "a press just then was for the one before");
});

test("a second quick press on Send and next never sends the next one's answer, says so, and one after a look does", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const page = await walk({ hc: mailbox().hc, asks: (all) => [...all.slice(0, 1), loose()] }),
    { questionsIn } = await loadMod("tc-docs/questions.js"),
    sends = () => page.pressed().filter(({ send }) => send).length,
    // As a hand does it, so the guard of a page that just turned counts too.
    press = async (ms, click_count) => {
      page.at("answers-send");
      t.mock.timers.tick(ms);
      page.at("answers-send").handlers.on_click({ click_count }, page.cx);
      await settle();
    };
  page.item.answer.picked = "a"; // You went past it before.
  await page.click(`choice-${questionsIn(page.docs.doc())[0].key}-a`, { click_count: 1 });
  await press(1000, 1);
  assert.equal(page.on(), "question 5||");
  for (const n of [2, 3]) {
    await press(320, n);
    assert.deepEqual([sends(), page.says("answers-send")], [0, "Press again"]);
  }
  await press(320, 4);
  assert.equal(sends(), 1);
});

test("a walk started while the sidebar hasn't told Docs its questions yet waits for them", async () => {
  const page = await walk({ asks: (all) => [...all.map((ask) => ({ ...ask, picture: true })), loose()] }),
    { tell, told } = await loadMod("../shared/tell.js"),
    { ASKING, TO_SEND } = await loadMod("../shared/home-data.js"),
    has = told(TO_SEND);
  page.docs.me = "p1";
  const again = () => {
    tell(TO_SEND, undefined);
    page.docs.takes({ tour: true }, page.cx);
    page.docs.arrivesUntil = 0; // The page has come in.
    assert.deepEqual([page.on(), page.docs.pageId()], [null, "docs"], "the list, where the sidebar tells it");
  };
  again();
  page.docs.tick(page.cx);
  assert.deepEqual([page.on(), Object.keys(told(ASKING) ?? {})], [null, []]);
  tell(TO_SEND, has);
  page.docs.tick(page.cx);
  assert.deepEqual([page.on(), page.place()], ["question 5||", "1 of 5"]);
  assert.deepEqual(Object.keys(told(ASKING)), ["p1"], "so the sidebar goes on sharing what its page shows");

  again();
  page.docs.show(key("one"), page.cx);
  page.docs.arrivesUntil = 0;
  tell(TO_SEND, has);
  page.docs.tick(page.cx);
  assert.equal(page.on(), "One", "you went on meanwhile");
});

const PICTURED = (all) => [...all.map((ask) => ({ ...ask, picture: true })), loose({ onBoard: true })];

// Four in one doc and one in another, the walk at the first of the four, with what `has` of the doc's comments waiting.
const FOUR = { one: asking("One", 67, 68, 69, 70), two: asking("Two", 80) };
async function walkFour({ comments = [], ...more } = {}) {
  const box = mailbox(),
    page = await walk({ hc: box.hc, docs: FOUR, asks: (all) => all, ...more }),
    { questionsIn } = await loadMod("tc-docs/questions.js"),
    { keepComments } = await loadMod("../shared/doc-comments.js"),
    asked = questionsIn(page.docs.doc());
  assert.deepEqual([page.on(), page.place()], ["One", "1 of 5"]);
  const says = (...words) =>
    keepComments(page.docs.doc(), {
      list: words.map((text, i) => ({ id: `c${i}`, text, at: 1, on: { kind: "doc" } })),
    });
  if (comments.length) says(...comments);
  return {
    ...page,
    box,
    asked,
    comment: says,
    picks: (n, letter) => page.click(`choice-${asked.find(({ id }) => id === `${n}`).key}-${letter}`),
    send: async () => {
      await page.click("answers-send");
      await lands();
    },
    // The answers in each message, and its comments.
    went: () => box.went.map((words) => words.match(/\b(?:\d\d[ab]\b|Note \d)/g)),
  };
}

test("on the walk one Send takes every answer and comment in the doc, says so first, and goes on to the next doc", async () => {
  const page = await walkFour({ comments: ["Note 1", "Note 2"] });
  for (const n of [67, 68, 69, 70]) await page.picks(n, "a");
  assert.equal(page.says("answers-send"), "Send 4 and 2 comments");
  assert.match(page.at("answers-send").tip, /^Send to HQ, then open “[^”]*80\?”/);
  await page.send();
  assert.deepEqual(page.went(), [["67a", "68a", "69a", "70a", "Note 1", "Note 2"]]);
  assert.deepEqual([page.on(), page.place()], ["Two", "5 of 5"]);
});

test("on the walk Send leaves the one without an answer and goes on to it, from the one it's at or from another", async () => {
  const page = await walkFour();
  await page.picks(67, "a");
  assert.equal(page.says("answers-send"), "Send and next", "one answer is what it always was");
  const wide = style(page.at("answers-send"), "min_w");
  await page.picks(69, "b");
  assert.equal(page.says("answers-send"), "Send 2");
  assert.equal(style(page.at("answers-send"), "min_w"), wide, "so nothing in the bar moves as you pick");
  await page.send();
  assert.deepEqual(page.went(), [["67a", "69b"]]);
  assert.deepEqual([page.on(), page.place(), page.docs.touring().ask.number], ["One", "3 of 5", "68"]);
  await page.picks(70, "a");
  assert.equal(page.says("answers-send"), "Send 1", "not and next: the one it's at has no answer");
  assert.doesNotMatch(page.at("answers-send").tip, /then open/);
  await page.send();
  assert.deepEqual(page.went().at(-1), ["70a"]);
  assert.deepEqual([page.place(), page.docs.touring().ask.number], ["4 of 5", "68"]);
  page.comment("Note 1");
  assert.equal(page.says("answers-send"), "Send 1 comment");
  await page.send();
  assert.deepEqual([page.went().at(-1), page.docs.touring().ask.number], [["Note 1"], "68"]);
  await page.click("answers-send");
  assert.equal(page.docs.answers.lacks, page.docs.answers.noteKey(page.docs.doc(), page.asked[1]));
  assert.equal(page.box.went.length, 3);
});

test("on the walk a question you set aside never goes, also before the Inbox has heard, and one you skipped only with a new answer", async () => {
  const page = await walkFour();
  for (const n of [67, 68, 69]) await page.picks(n, "a");
  await page.click("aside-question");
  assert.equal(page.docs.touring().ask.number, "68");
  await page.click("skip-question");
  assert.deepEqual([page.docs.touring().ask.number, page.says("answers-send")], ["69", "Send and next"]);
  await page.send();
  assert.deepEqual(page.went(), [["69a"]]);
  await page.picks(68, "b");
  await page.picks(70, "a");
  assert.equal(page.says("answers-send"), "Send 2");
  await page.send();
  assert.deepEqual(page.went().at(-1), ["68b", "70a"]);
  assert.equal(page.on(), "Two");
  assert.deepEqual(page.said("one")[0], ["a", false], "its pick is kept");
});

test("on the walk answers that didn't arrive are all asked again, and go once", async () => {
  const page = await walkFour();
  page.box.fails = "68a";
  for (const n of [67, 68]) await page.picks(n, "a");
  const { left } = page.docs.tour;
  await page.send();
  assert.deepEqual(page.docs.tour.left.slice(-2), left.slice(0, 2));
  assert.equal(page.docs.touring().ask.number, "69");
  page.box.fails = null;
  await page.picks(69, "a");
  assert.equal(page.says("answers-send"), "Send 3");
  await page.send();
  assert.deepEqual(page.went(), [["67a", "68a", "69a"]]);
});

const typesIn = (page, n, words) => {
  const { docs, cx } = page;
  page.draw();
  docs.answers.tick(docs.doc());
  const q = page.asked.find(({ id }) => id === `${n}`),
    { input } = docs.answers.notes.get(docs.answers.noteKey(docs.doc(), q));
  input.listeners.focus?.({}, cx);
  input.set_value(words);
  input.listeners.change({}, cx);
  return q;
};

test("on the walk an answer you wrote goes with the rest, also one still in its box", async () => {
  const page = await walkFour();
  await page.picks(67, "a");
  typesIn(page, 69, "Only on Monday");
  await page.send();
  assert.equal(page.box.went.length, 1);
  assert.match(page.box.went[0], /67a[^]*69[^]*Only on Monday/);
  assert.equal(page.docs.touring().ask.number, "68");
});

for (const [n, goesOn] of [
  [67, true],
  [69, false],
])
  test(`the arrow of an answer you wrote for ${n} ${goesOn ? "says" : "doesn't say"} that the walk goes on`, async () => {
    const page = await walkFour(),
      { key: of } = typesIn(page, n, "Only on Monday");
    assert.equal(/then open/.test(JSON.stringify(page.at(`note-send-${of}`).tip)), goesOn);
    await page.send(); // Or its words would still be there in the next test.
  });

test("on the walk one you skipped with no answer goes once you give it one", async () => {
  const page = await walkFour();
  await page.click("skip-question");
  await page.picks(67, "a");
  await page.picks(68, "a");
  assert.equal(page.says("answers-send"), "Send 2");
  await page.send();
  assert.deepEqual(page.went(), [["67a", "68a"]]);
});

test("what you set aside or skipped stays behind as Herdr starts again, before the sidebar has said anything", async () => {
  const { tell } = await loadMod("../shared/tell.js"),
    { TO_SEND } = await loadMod("../shared/home-data.js"),
    { sayAtRest } = await loadMod("../shared/at-rest.js");
  for (const heard of [false, true]) {
    let aside = false;
    const page = await walkFour({ asks: (all) => all.map((one) => (one.number === "67" ? { ...one, aside } : one)) }),
      { docs, cx } = page;
    for (const n of [67, 68, 69]) await page.picks(n, "a");
    await page.click("aside-question");
    await page.click("skip-question");
    if (heard) {
      aside = true;
      sayAtRest([{ path: docs.doc().path, key: page.asked[0].key, id: "67" }]);
      page.sidebar();
      page.draw();
    }
    tell(TO_SEND, undefined);
    Object.assign(docs, { walkList: [], heardAsks: null, tour: null });
    docs.walkAgain();
    // `page.at` has the sidebar tell them again, so these press what's drawn before that.
    const presses = async (name) => {
      const el = find(docs.render(cx), name);
      docs.answers.turnedAt = 0;
      el.handlers.on_click({}, cx);
      await lands();
    };
    const { left } = docs.tour;
    await presses("skip-question");
    await presses("aside-question");
    assert.deepEqual(docs.tour.left, left, "nowhere to go on to yet");
    await presses("answers-send");
    assert.deepEqual(page.went(), [["69a"]]);
    page.sidebar();
    docs.cameAt = 0;
    docs.passGone(cx);
    docs.passGone(cx);
    assert.equal(docs.touring().ask.number, "70");
    await page.picks(70, "a");
    await page.send();
    assert.deepEqual(page.went(), [["69a"], ["70a"]], "still without those two");
    sayAtRest([]);
  }
});

test("on the walk one you skipped and then sent is no longer skipped when it didn't arrive", async () => {
  const page = await walkFour();
  await page.picks(67, "a");
  do await page.click("skip-question");
  while (page.docs.touring().ask.number !== "67");
  page.box.fails = "67a";
  await page.send();
  page.box.fails = null;
  page.docs.show(key("one"), page.cx);
  await page.send();
  assert.deepEqual(page.went(), [["67a"]]);
});

test("one you skipped stays behind also when its question goes by another id", async () => {
  let id = null;
  const page = await walkFour({ asks: (all) => all.map((one) => (id && one.number === "67" ? { ...one, id } : one)) }),
    { docs } = page,
    goes = () => docs.mayGo(docs.doc()).includes(page.asked[0].key);
  await page.picks(67, "a");
  while (!docs.tour.done.length) await page.click("skip-question");
  docs.show(key("one"), page.cx);
  assert.equal(goes(), false);
  id = "question 67|reworded|";
  page.sidebar();
  page.draw();
  assert.equal(goes(), false);
});

test("on the walk an answer changed while its Send waits behind another is asked again", async () => {
  const { say } = await loadMod("../shared/doc-answers.js");
  const page = await walkFour();
  let go;
  page.box.waits = new Promise((done) => (go = done));
  await page.picks(67, "a");
  await page.click("answers-send");
  await page.picks(69, "a");
  await page.picks(70, "b");
  await page.click("answers-send");
  say(page.docs.doc(), page.asked[2], { pick: "b" });
  go();
  await lands();
  await lands();
  assert.deepEqual(page.went(), [["67a"], ["70b"]]);
  const { left } = page.docs.tour;
  assert.ok(left.some((id) => id.endsWith(page.asked[2].key)));
});

test("one taken back in the Inbox right before the press doesn't go along unsaid", async () => {
  let aside = false;
  const page = await walkFour({ asks: (all) => all.map((one) => (one.number === "69" ? { ...one, aside } : one)) });
  aside = true;
  page.sidebar();
  await page.picks(67, "a");
  await page.picks(69, "a");
  const el = page.at("answers-send");
  assert.equal(page.says("answers-send"), "Send and next");
  aside = false;
  page.sidebar();
  page.docs.answers.turnedAt = 0;
  el.handlers.on_click({}, page.cx);
  await lands();
  assert.deepEqual(page.went(), []);
  await page.send();
  assert.deepEqual(page.went(), [["67a", "69a"]]);
});

test("on the walk a second press right behind Send sends nothing twice", async () => {
  const page = await walkFour({ comments: ["Note 1"] });
  for (const n of [67, 68, 69, 70]) await page.picks(n, "a");
  const old = page.at("answers-send").handlers.on_click;
  page.docs.answers.turnedAt = 0;
  old({}, page.cx);
  old({}, page.cx);
  page.docs.answers.turnedAt = 0;
  old({}, page.cx);
  await lands();
  assert.deepEqual(page.went(), [["67a", "68a", "69a", "70a", "Note 1"]]);
});

test("on the walk, Send over an enlarged picture takes every answer in the doc, and its button counts them", async () => {
  const docs4 = { ...FOUR, one: FOUR.one.replace("## 67", "![A look](look.png)\n\n## 67") },
    page = await walkFour({ docs: docs4, comments: ["Note 1", "Note 2"] }),
    { docs } = page,
    look = { path: "docs-images/look.png", size: { width: 2000, height: 1000 } };
  docs.height = 900;
  docs.imageOf = () => look;
  for (const n of [67, 69, 70]) await page.picks(n, "a");
  docs.images.set(`${key("one")}|look.png`, { hash: docs.doc().hash, ...look });
  const { blocks } = docs.doc();
  docs.openImage({ ...look, alt: "A look" }, null, {
    doc: docs.doc(),
    blocks,
    index: blocks.findIndex(({ kind }) => kind === "image"),
  });
  assert.deepEqual(
    [page.says("zoomed-send"), page.at("zoomed-send").tip],
    ["Send 5", "Send 2 comments and 3 answers to HQ"],
  );
  await page.click("zoomed-send");
  await lands();
  assert.deepEqual(page.went(), [["67a", "69a", "70a", "Note 1", "Note 2"]]);
});

test("on the walk one you picked for and skipped or set aside keeps its pick, and doesn't go with the one it's at", async () => {
  const box = mailbox();
  let aside = null;
  const page = await walk({
      hc: box.hc,
      asks: (all) =>
        all.filter(({ doc }) => doc === key("two")).map((ask) => ({ ...ask, aside: ask.number === aside })),
    }),
    { questionsIn } = await loadMod("tc-docs/questions.js"),
    picks = (n, letter) => page.click(`choice-${questionsIn(page.docs.doc())[n].key}-${letter}`),
    sends = () => page.at("answers-send").handlers.on_click && page.click("answers-send");
  assert.deepEqual([page.on(), page.place()], ["Two", "1 of 2"]);
  await picks(0, "a");
  await page.click("skip-question");
  assert.equal(page.place(), "1 of 2");
  await sends();
  await lands();
  assert.equal(box.went.length, 0, "nothing is picked for this one yet");
  await picks(1, "b");
  await sends();
  await lands();
  assert.equal(box.went.length, 1);
  assert.match(box.went[0], /21b/);
  assert.doesNotMatch(box.went[0], /20a/);
  assert.deepEqual(page.said("two").sort(), [
    ["a", false],
    ["b", true],
  ]);
  assert.deepEqual([page.on(), page.place()], ["Two", "2 of 2"], "the one you skipped is back, with its pick");
  await sends();
  await lands();
  assert.match(box.went[1], /20a/);
});

test("on the walk, Send over an enlarged picture leaves behind what you set aside, as the bar's own does", async () => {
  const box = mailbox();
  let aside = null;
  const page = await walk({
      hc: box.hc,
      first: "two",
      docs: { two: DOCS.two.replace("## 20", "![A look](look.png)\n\n## 20") },
      asks: (all) => all.map((ask) => ({ ...ask, aside: ask.number === aside })),
    }),
    { docs } = page,
    { questionsIn } = await loadMod("tc-docs/questions.js"),
    [first, second] = questionsIn(docs.doc()).map(({ key }) => key);
  docs.height = 900;
  docs.imageOf = () => ({ path: "docs-images/look.png", size: { width: 2000, height: 1000 } }); // The file isn't there.
  await page.click(`choice-${first}-a`);
  aside = "20";
  await page.click("aside-question");
  assert.equal(page.place(), "2 of 2");
  const says = async (words) => {
    if (docs.marking.on) await page.click("zoomed-comment"); // Still on after the last one, so this ends it.
    await page.click("zoomed-comment");
    docs.comments.input.set_value(words);
    docs.comments.input.listeners.change({}, page.cx);
    await page.click("comment-add");
  };
  const image = docs.doc().blocks.findIndex(({ kind }) => kind === "image");
  docs.images.set(`${key("two")}|look.png`, { hash: docs.doc().hash, ...docs.imageOf() });
  docs.openImage({ ...docs.imageOf(), alt: "A look" }, null, {
    doc: docs.doc(),
    blocks: docs.doc().blocks,
    index: image,
  });
  page.draw();
  assert.ok(!page.at("zoomed-send"), "with nothing to send there's no button to press in vain");
  await says("Too dark");
  assert.equal(page.at("zoomed-send").tip, "Send 1 comment to HQ");
  await page.click("zoomed-send");
  await lands();
  assert.match(box.went.join(), /Too dark/);
  assert.doesNotMatch(box.went.join(), /\b20a\b/);
  await page.click("zoomed-x");
  await page.click(`choice-${second}-b`);
  docs.openImage({ ...docs.imageOf(), alt: "A look" }, null, {
    doc: docs.doc(),
    blocks: docs.doc().blocks,
    index: image,
  });
  page.draw();
  await says("And small");
  assert.equal(page.at("zoomed-send").tip, "Send 1 comment and 1 answer to HQ");
  await page.click("zoomed-send");
  await lands();
  assert.match(box.went[1], /\b21b\b/);
  assert.doesNotMatch(box.went[1], /\b20a\b/, "the one the walk is at goes along, and the other keeps its pick");
  assert.deepEqual(page.said("two").sort(), [
    ["a", false],
    ["b", true],
  ]);
  // The picture is still up, and the walk stays under it until that's closed, or the next Send would be for another question.
  const goesOn = () => {
    aside = "20";
    page.sidebar();
    docs.cameAt = 0;
    docs.passGone(page.cx);
  };
  goesOn();
  await says("And blurry");
  assert.equal(page.at("zoomed-send").tip, "Send 1 comment to HQ");
  await page.click("zoomed-send");
  await lands();
  assert.doesNotMatch(box.went[2], /\b20a\b/);
  await page.click("zoomed-x");
  goesOn();
  assert.equal(docs.tour, null);
  // Off the walk too, what's set aside is no part of a comment on a picture, also over one opened from the Inbox, which goes by no walk.
  const along = () => docs.mayGoAlong(docs.doc());
  assert.deepEqual(along(), [second]);
  aside = null;
  page.sidebar();
  assert.equal(along(), null, "all of them");
  docs.tour = { left: [`question ${docs.doc().path}#${second}`], done: [], skipped: [], on: key("two") };
  assert.deepEqual(along(), [first, second]);
  aside = "21";
  page.sidebar();
  assert.deepEqual(along(), [first], "not the one the walk is at, set aside in the Inbox meanwhile");
  aside = null;
  page.sidebar();
  docs.onlyPicture = {};
  assert.equal(along(), null, "all of them");
});

const paired = DOCS.two.replace("## 20", "## Look\n\n![Before: a](old.png) ![After: b](new.png)\n\nWords.\n\n## 20");
async function enlargePair(page) {
  const { docs } = page;
  docs.height = 900;
  for (const src of ["old.png", "new.png"])
    docs.images.set(`${key("two")}|${src}`, {
      hash: docs.doc().hash,
      path: `docs-images/${src}`,
      size: { width: 2000, height: 1000 },
    });
  docs.enlarge(docs.doc());
  return overlay(page);
}

test("a pair whose doc moves while it's up still takes a comment", async () => {
  const page = await walk({ first: "two", docs: { two: paired }, asks: (all) => all }),
    { docs, at } = await enlargePair(page),
    { exec, readTextFile } = host.state;
  assert.ok(at("zoomed-comment"));
  host.state.exec = async (...all) => {
    const said = await exec(...all);
    return { ...said, stdout: said.stdout.replaceAll("/two.md", "/moved.md") };
  };
  host.state.readTextFile = (path) => readTextFile(path.replace("/moved.md", "/two.md"));
  await docs.load(page.cx);
  assert.equal(docs.doc().key, key("moved"));
  assert.ok(docs.zoomed.pair);
  at("zoomed-comment").handlers.on_click({}, page.cx);
  docs.comments.input.set_value("Too dark");
  docs.comments.input.listeners.change({}, page.cx);
  at("comment-add").handlers.on_click({}, page.cx);
  assert.deepEqual(
    docs.comments.waiting(docs.doc()).map((one) => one.text),
    ["Too dark"],
  );
});

test("Send on a pair excludes a skipped pick from both the button and the message", async () => {
  const box = mailbox(),
    page = await walk({ hc: box.hc, first: "two", docs: { two: paired }, asks: (all) => all });
  await page.click(`choice-${page.docs.touring().ask.key}-a`);
  await page.click("skip-question");
  assert.equal(page.docs.touring().ask.number, "21");
  const { docs, at } = await enlargePair(page);
  at("zoomed-comment").handlers.on_click({}, page.cx);
  docs.comments.input.set_value("Too dark");
  docs.comments.input.listeners.change({}, page.cx);
  at("comment-add").handlers.on_click({}, page.cx);
  const send = at("zoomed-send");
  send.handlers.on_click({}, page.cx);
  await lands();
  assert.equal(box.went.length, 1);
  assert.match(box.went[0], /Too dark/);
  assert.doesNotMatch(box.went[0], /\b20a\b/);
  assert.equal(send.tip, "Send 1 comment to HQ");
  assert.deepEqual(page.said("two"), [["a", false]]);
});

for (const why of ["without the page's list", "picked after the button was drawn"])
  test(`Send on a pair leaves an answer behind ${why}`, async () => {
    const box = mailbox(),
      page = await walk({ hc: box.hc, first: "two", docs: { two: paired }, asks: (all) => all }),
      choice = `choice-${page.docs.touring().ask.key}-a`,
      late = why.startsWith("picked");
    if (!late) await page.click(choice);
    const { docs, at } = await enlargePair(page);
    if (!late) delete docs.onlyPicture.pair.just;
    at("zoomed-comment").handlers.on_click({}, page.cx);
    docs.comments.input.set_value("More space");
    docs.comments.input.listeners.change({}, page.cx);
    at("comment-add").handlers.on_click({}, page.cx);
    const send = at("zoomed-send");
    assert.equal(send.tip, "Send 1 comment to HQ");
    if (late) await page.click(choice);
    send.handlers.on_click({}, page.cx);
    await lands();
    assert.match(box.went[0], /More space/);
    assert.doesNotMatch(box.went[0], /\b20a\b/);
  });

test("a comment added elsewhere after the pair showed Send stays behind", async () => {
  const box = mailbox(),
    page = await walk({ hc: box.hc, first: "two", docs: { two: paired }, asks: (all) => all }),
    { docs, at } = await enlargePair(page);
  at("zoomed-comment").handlers.on_click({}, page.cx);
  docs.comments.input.set_value("More space");
  docs.comments.input.listeners.change({}, page.cx);
  at("comment-add").handlers.on_click({}, page.cx);
  const send = at("zoomed-send");
  assert.equal(send.tip, "Send 1 comment to HQ");
  const other = page.docs.comments,
    doc = page.docs.doc();
  other.open(
    doc,
    doc.blocks.findIndex((block) => block.text === "Words."),
  );
  other.input.set_value("Still writing");
  other.input.listeners.change({}, page.cx);
  other.add(doc);
  send.handlers.on_click({}, page.cx);
  await lands();
  assert.match(box.went[0], /More space/);
  assert.doesNotMatch(box.went[0], /Still writing/);
  assert.deepEqual(
    other.waiting(doc).map(({ text }) => text),
    ["Still writing"],
  );
});

test("sending over a pair leaves the walk on its question until the pair closes", async () => {
  const box = mailbox(),
    page = await walk({ hc: box.hc, first: "two", docs: { two: paired, three: DOCS.three }, asks: (all) => all }),
    { docs, cx } = page;
  if (page.on() !== "Two") await page.click("skip-question");
  const [first, next] = docs.tour.left;
  await page.click(`choice-${docs.touring().ask.key}-a`);
  const large = await enlargePair(page);
  await large.docs.answers.send(large.docs.doc(), cx, { just: large.docs.mayGoAlong(large.docs.doc()) });
  await lands();
  assert.match(box.went[0], /\b20a\b/);
  const props = host.state.props;
  host.state.props = {};
  page.sidebar();
  docs.cameAt = 0;
  docs.passGone(cx);
  assert.equal(docs.tour.left[0], first);
  host.state.props = props;
  large.docs.key({ key: "escape", keystroke: "escape" }, cx);
  large.docs.key({ key: "escape", keystroke: "escape" }, cx); // The first sends it back, and this one doesn't wait for that.
  host.state.props = {};
  docs.passGone(cx);
  assert.equal(docs.tour.left[0], next);
});

test("the walk waits under an enlarged picture whose question was sent, and goes on once that's closed", async () => {
  const page = await walk({ first: "two", docs: { two: DOCS.two }, asks: (all) => all }),
    { docs } = page,
    [at, next] = docs.tour.left,
    goesOn = () => {
      page.sidebar();
      docs.cameAt = 0;
      docs.passGone(page.cx);
    };
  await page.click(`choice-${docs.touring().ask.key}-a`);
  docs.openImage({ path: "docs-images/look.png", size: { width: 2000, height: 1000 }, alt: "A look" });
  await docs.answers.send(docs.doc(), page.cx, { just: docs.mayGoAlong(docs.doc()) });
  await lands();
  goesOn();
  assert.deepEqual([Boolean(docs.zoomed), docs.tour.left[0]], [true, at]);
  docs.closeImage();
  goesOn();
  assert.equal(docs.tour.left[0], next);
});

test("the walk started from the Inbox shows its question, also with a picture of the same doc up", async () => {
  const page = await walk({ asks: (all) => all }),
    { docs } = page;
  assert.equal(page.on(), "One");
  docs.openImage({ path: "docs-images/look.png", size: { width: 2000, height: 1000 }, alt: "A look" });
  docs.takes({ tour: true }, page.cx);
  assert.deepEqual([docs.zoomed, page.on(), page.place()], [null, "One", "1 of 4"]);
});

test("after Send on the walk the page goes to the question it's at, and never slides on to one set aside or live", async () => {
  for (const rests of ["aside", "live"]) {
    const box = mailbox(),
      page = await walk({
        hc: box.hc,
        first: "two",
        docs: { two: asking("Two", 20, 21, 22) },
        asks: (all) => all.map((ask) => ({ ...ask, [rests]: ask.number === "21" })),
      }),
      { docs } = page,
      { questionsIn } = await loadMod("tc-docs/questions.js"),
      asked = questionsIn(docs.doc()),
      went = [];
    // As a page that's been drawn, with only the first question in view.
    let y = 0;
    Object.assign(docs.scrolls.get(key("two")), {
      offset: () => ({ x: 0, y }),
      viewport_size: () => ({ width: 1400, height: 400 }),
    });
    [null, ...docs.doc().blocks].forEach((_block, i) => docs.heights.set(`${key("two")}|${i}`, 100));
    docs.jump = (doc, index) => {
      went.push(questionsIn(doc).find(({ at }) => at === index)?.id);
      y = docs.tops(doc)[index + 1];
    };
    page.draw();
    docs.pieces.movedAt = 0;
    const sends = async (nth) => {
      await page.click(`choice-${asked[nth].key}-a`);
      went.length = 0;
      await page.click("answers-send");
      docs.arrivesUntil = 0;
      for (let i = 0; i < 3; i++) docs.arrive(page.cx);
      await lands();
      docs.arrive(page.cx);
    };
    await sends(0);
    assert.deepEqual([docs.touring()?.ask.number, went], ["22", ["22"]]);
    await sends(2);
    assert.deepEqual([docs.tour, went], [null, []], "and once the walk is over it stays");
  }
});

test("an answer from a question's own page that the sidebar didn't take is said, and asked again", async () => {
  let more = {};
  const page = await walk({ asks: (all) => PICTURED(all).map((ask) => (ask.doc ? ask : { ...ask, ...more })) }),
    { tell, told } = await loadMod("../shared/tell.js"),
    { HOME_ANSWERS } = await loadMod("../shared/home-data.js");
  page.item.answer.picked = "a";
  await page.click("answers-send");
  assert.deepEqual([page.on(), page.pressed().at(-1).late], ["One", true]);
  const looks = (ms) => {
    const now = Date.now;
    Date.now = () => now() + ms;
    try {
      page.sidebar();
      page.docs.seeWent(page.cx);
    } finally {
      Date.now = now;
    }
  };
  looks(5000);
  assert.equal(page.docs.wentAlone.size, 1, "the sidebar hasn't looked yet");
  assert.ok(told(HOME_ANSWERS).length);
  tell(HOME_ANSWERS, []);
  looks(5000);
  assert.ok(!page.docs.tour.left.includes("question 5||"));
  looks(10_000);
  assert.equal(page.docs.tour.left.at(-1), "question 5||");
  assert.equal(page.docs.wentAlone.size, 0);

  // Reworded before the sidebar looked, which drops a press on the one before.
  page.docs.tour = { ...page.docs.tour, left: ["question 5||"] };
  page.docs.askAlone("question 5||");
  page.docs.answers.turnedAt = 0;
  page.item.answer.picked = "a";
  page.docs.picks.now.clear();
  page.docs.sendAlone(page.cx);
  assert.equal(page.docs.wentAlone.size, 1);
  more = { id: "question 5 in other words" };
  tell(HOME_ANSWERS, []);
  looks(20_000);
  looks(30_000);
  assert.equal(page.docs.tour.left.at(-1), "question 5 in other words");
});

test("two pages with a question of their own up each say so, and Ctrl+Enter sends there", async () => {
  const page = await walk({ asks: PICTURED }),
    { tell, told } = await loadMod("../shared/tell.js"),
    { ASKING } = await loadMod("../shared/home-data.js");
  tell(ASKING, { p2: Date.now() });
  page.docs.me = "p1";
  page.docs.sayAsking();
  assert.deepEqual(Object.keys(told(ASKING)).sort(), ["p1", "p2"]);
  page.item.answer.picked = "a";
  page.docs.answers.turnedAt = 0;
  page.docs.sendByKey(page.cx);
  assert.deepEqual([page.on(), page.pressed().at(-1).send], ["One", true]);
  page.docs.sayAsking();
  assert.deepEqual(Object.keys(told(ASKING)), ["p2"], "the other one's is still up");
});

test("the walk stays where it is while HQ is closed or the sidebar can't tell, and follows a question that's reworded", async () => {
  let hq = true,
    more = {};
  const page = await walk({
      asks: (all) => PICTURED(all).flatMap((ask) => (ask.doc ? [ask] : hq ? [{ ...ask, ...more }] : [])),
    }),
    { tell, told } = await loadMod("../shared/tell.js"),
    { TO_SEND } = await loadMod("../shared/home-data.js"),
    looks = () => {
      page.sidebar();
      tell(TO_SEND, { ...told(TO_SEND), hq });
      page.docs.cameAt = 0;
      page.docs.passGone(page.cx);
      return page.on();
    };
  hq = false;
  assert.equal(looks(), "question 5||");
  tell(TO_SEND, { ...told(TO_SEND), at: Date.now() - 10 * 60_000 });
  page.docs.passGone(page.cx);
  assert.deepEqual([page.docs.asking, page.docs.touring()?.of], ["question 5||", 5]);
  hq = true;
  more = { id: "question 5 in other words", title: "Push it now?" };
  page.docs.answers.turnedAt = 0;
  assert.equal(looks(), "question 5 in other words");
  assert.ok(!page.docs.answers.meant());
});

test("Next never leads to a question that's live already or set aside, and a reload opens the list you went to", async () => {
  const { outsideDocs } = await loadMod("tc-docs/onward.js");
  assert.deepEqual(
    outsideDocs([loose({ live: true }), loose({ aside: true }), loose({ id: "open" })], []).map(({ id }) => id),
    ["open"],
  );
  const page = await walk({ asks: PICTURED });
  assert.equal(page.docs.asking, "question 5||");
  page.docs.show(null, page.cx);
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    after = new Docs();
  after.init(null, page.cx);
  assert.equal(after.asking ?? null, null);
});

test("a question answered elsewhere or reworded while its doc is up doesn't stop the walk there", async () => {
  const { questionsIn } = await loadMod("tc-docs/questions.js");
  const start = async (asks) => {
    const change = { of: (ask) => ask },
      page = await walk({ asks: (all) => asks(all).map((ask) => change.of(ask)) });
    const looks = () => {
      page.sidebar();
      page.docs.cameAt = 0;
      page.docs.passGone(page.cx);
      page.docs.answers.turnedAt = 0;
    };
    return { ...page, change, looks };
  };
  const two = await start((all) => all.filter(({ doc }) => doc !== key("one")));
  two.docs.show(key("two"), two.cx);
  two.docs.tour = { ...two.docs.tour, on: key("two"), left: two.docs.walkAsks().map(({ id }) => id) };
  const mine = two.docs.walkAsks().filter(({ doc }) => doc === key("two")),
    others = two.docs.walkAsks().filter(({ doc }) => doc !== key("two"));
  two.docs.tour.left = [mine[0], ...others, mine[1]].map(({ id }) => id);
  two.change.of = (ask) => (ask.id === mine[0].id ? { ...ask, answered: true, sent: true } : ask);
  two.looks();
  assert.deepEqual([two.on(), two.docs.tour.left[0]], ["Two", mine[1].id], "what else this doc asks is next");
  await two.click(`choice-${questionsIn(two.docs.doc())[1].key}-b`);
  assert.ok(two.at("answers-send").handlers.on_click, "and it can be sent");

  const one = await start((all) => all);
  assert.equal(one.on(), "One");
  const [first] = one.docs.tour.left;
  one.change.of = (ask) => (ask.id === first ? { ...ask, id: `${first} in other words`, key: "other" } : ask);
  one.looks();
  assert.deepEqual([one.on(), one.docs.touring().ask.key, one.place()], ["One", "other", "1 of 4"], "reworded");
  one.change.of = (ask) => (ask.id === first ? { ...ask, answered: true, sent: true } : ask);
  one.docs.tour.left[0] = first;
  one.looks();
  assert.deepEqual([one.on() === "One", one.place()], [false, "2 of 4"], "with nothing left here, the next doc");

  const later = await start((all) => all);
  const [at] = later.docs.tour.left;
  later.docs.show(null, later.cx);
  later.change.of = (ask) => (ask.id === at ? { ...ask, answered: true, sent: true } : ask);
  later.sidebar();
  later.docs.show(key("one"), later.cx);
  later.looks();
  assert.deepEqual([later.on(), later.docs.touring()], ["One", null], "one you open later by hand stays open");
});

test("Back from a doc opened on a question's own page goes to that page, and its place in the walk", async () => {
  const page = await walk({ asks: PICTURED });
  page.docs.show(key("two"), page.cx);
  assert.deepEqual([page.on(), page.docs.touring()], ["Two", null]);
  page.docs.go("back", page.cx);
  assert.deepEqual([page.on(), page.place()], ["question 5||", "1 of 5"]);
  page.docs.show(null, page.cx);
  page.docs.show(key("two"), page.cx);
  page.docs.go("back", page.cx);
  assert.deepEqual([page.docs.doc() ?? null, page.docs.asking], [null, null], "the list is still the list");
});

test("an answer from a doc on the walk that didn't go is asked again at the end", async () => {
  const box = mailbox(),
    page = await walk({ hc: box.hc, asks: (all) => all });
  const [first] = page.docs.tour.left;
  box.fails = "10a";
  await page.click("choice-" + (await loadMod("tc-docs/questions.js")).questionsIn(page.docs.doc())[0].key + "-a");
  await page.click("answers-send");
  await lands();
  assert.equal(page.docs.tour.left.at(-1), first);
  assert.ok(!page.docs.tour.done.includes(first));
});

test("a doc you open yourself stays, also when the sidebar tells only later that its question was answered", async () => {
  const change = { of: (ask) => ask },
    page = await walk({ asks: (all) => all.map((ask) => change.of(ask)) }),
    { tell, told } = await loadMod("../shared/tell.js"),
    { TO_SEND } = await loadMod("../shared/home-data.js"),
    [at] = page.docs.tour.left;
  page.docs.show(null, page.cx);
  tell(TO_SEND, { ...told(TO_SEND), at: Date.now() - 4 * 60_000 });
  change.of = (ask) => (ask.id === at ? { ...ask, answered: true, sent: true } : ask);
  page.docs.show(key("one"), page.cx);
  page.sidebar();
  page.docs.cameAt = 0;
  page.docs.passGone(page.cx);
  assert.deepEqual([page.on(), page.docs.touring()], ["One", null]);
});

test("a question whose doc stopped asking it while HQ still does is asked on a page of its own", async () => {
  const page = await walk({ asks: (all) => all }),
    { setDone } = await loadMod("tc-docs/store.js"),
    [at] = page.docs.tour.left;
  assert.equal(page.on(), "One");
  setDone(page.docs.doc(), true);
  page.docs.cameAt = 0;
  page.docs.passGone(page.cx);
  assert.equal(page.on(), "One", "a save is told in a moment");
  page.docs.strays = 1;
  page.docs.passGone(page.cx);
  assert.deepEqual([page.docs.asking, page.place()], [at, "1 of 4"]);
  page.docs.keepTour(null);
  page.docs.takes({ tour: true }, page.cx);
  assert.equal(page.docs.asking, at, "and from the start too");
});
