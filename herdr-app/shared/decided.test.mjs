import { test } from "node:test";
import assert from "node:assert/strict";
import { answersIn, entriesOf, linesIn } from "./activity.js";
import { answered, decision, recorded, toldIn } from "./decision.js";
import { host, loadMod, text } from "../test/fake-host.mjs";

const { logDecision } = await loadMod("../shared/decided.js");
const menu = {
  id: 41,
  key: "m",
  title: "Should the menu stay open after a pick?",
  options: [
    { letter: "a", label: "stay open", why: "Less clicking." },
    { letter: "b", label: "close at once" },
  ],
};
// As Docs reads one from a doc, its words with Markdown in them.
const tax = {
  id: "42",
  key: "t",
  title: "Which tax line goes **first**",
  options: [
    { letter: "a", label: { text: "" }, body: { text: "The state's, as `now`." } },
    { letter: "b", label: { text: "The county's." }, body: { text: "It changes more often." } },
  ],
};

test("one answer says what was picked, then the question, with what lost under it", () => {
  assert.deepEqual(decision([menu], { m: { pick: "a" } }), {
    title: "41a: Stay open. Should the menu stay open after a pick?",
    more: "41. Should the menu stay open after a pick? Picked a, stay open. Over b, close at once.",
  });
});

test("a note with no pick sends a question back, and the title says so rather than that it was decided", () => {
  assert.deepEqual(decision([menu], { m: { pick: null, note: "Ask me\nlater" } }), {
    title: "Sent back 41: Ask me later",
    more: "41. Should the menu stay open after a pick? Your note: Ask me later.",
  });
  assert.equal(
    decision([menu, tax], { m: { pick: "a" }, t: { note: "why not both" } }).title,
    "41a: Stay open, sent back 42",
  );
  assert.equal(
    decision([menu, tax], { m: { note: "no" }, t: { note: "why" } }).title,
    "Sent back 41 and 42: Should the menu stay open after a pick?; Which tax line goes first",
  );
  const long = decision([menu, tax], { m: { pick: "a", note: "" }, t: { note: "word ".repeat(60) } }),
    one = decision([menu], { m: { note: "word ".repeat(60) } });
  for (const { title } of [long, one]) assert.ok(title.length <= 140, title);
  assert.match(one.title, /word…$/);
});

test("the answers go in the record word for word, each with its doc and the terminal that asked", () => {
  assert.deepEqual(
    recorded(
      [menu, { ...tax, path: "/docs/tax.md" }],
      { m: { pick: "a", note: " " }, t: { pick: null, note: " two\n  lines " } },
      { to: "t7", path: "/docs/a.md" },
    ),
    [
      {
        id: "41",
        key: "m",
        title: "Should the menu stay open after a pick?",
        pick: "a",
        says: "stay open",
        why: "Less clicking.",
        doc: "/docs/a.md",
        to: "t7",
      },
      {
        id: "42",
        key: "t",
        title: "Which tax line goes first",
        note: "two\n  lines",
        back: true,
        doc: "/docs/tax.md",
        to: "t7",
      },
    ],
  );
  // What was recommended is there whatever was picked, and when it was sent back, since nothing else keeps it.
  const offered = { ...tax, options: tax.options.map((one) => ({ ...one, recommended: one.letter === "b" })) },
    rec = (said) =>
      answersIn([
        JSON.stringify({ id: "e1", at: "2026-12-21T09:00:00Z", answers: recorded([offered], { t: said }, {}) }),
      ])[0].rec;
  assert.deepEqual([rec({ pick: "a" }), rec({ pick: "b" }), rec({ note: "neither" })], ["b", "b", "b"]);
  // One that's live already says so, for the line of what you picked (picked.js).
  const kept = (pick) => recorded([{ ...tax, kept: "b" }], { t: { pick } }, {}),
    live = (answers) => answersIn([JSON.stringify({ id: "e1", at: "2026-12-21T09:00:00Z", answers })])[0].live;
  assert.deepEqual([live(kept("b")), live(kept("a"))], [true, undefined]);
  const [read] = answersIn([
    JSON.stringify({ id: "e1", at: "2026-12-21T09:00:00Z", answers: recorded([tax], { t: { pick: "b" } }, {}) }),
  ]);
  assert.deepEqual(
    [read.pick, read.says],
    ["b", "The county's"],
    "and the choice's words are there for whoever reads it",
  );
});

test("a direct answer follows the terminal, a missing asker gets no id, and HQ keeps only its own", async () => {
  const answers = [];
  host.reset({
    terminals: [
      { address: "t7", name: "nav", state: "live", program: { agent: true }, labels: { "tc.session": "new" } },
      {
        address: "t1",
        name: "keeper",
        state: "live",
        program: { agent: true },
        labels: { "tc.agent": "hq", "tc.session": "boss" },
      },
    ],
    exec: async (_, args) => {
      answers.push(...JSON.parse(args.find((arg) => arg.startsWith("--answers=")).slice(10)));
      return { code: 0 };
    },
  });
  for (const to of [{ to: "t7" }, { by: "nav", to: null }, { by: "hq", to: "t1" }, { by: "nav", to: "t1" }])
    await logDecision([menu], { m: { pick: "a" } }, to);
  assert.deepEqual(
    answers.map((a) => a.asker),
    ["new", undefined, "boss", undefined],
  );
});

test("it runs activity with whose question it was and its doc, whatever the words start with", async () => {
  const ran = [];
  host.reset({
    home: "C:\\Users\\me",
    exec: async (...call) => {
      ran.push(call);
      return { code: 0, stdout: "", stderr: "" };
    },
  });
  await logDecision([{ ...menu, id: null }], { m: { note: "--no" } }, { by: "nav", to: "t7", path: "/docs/a.md" });
  const [command, args] = ran[0];
  assert.equal(command, "node");
  assert.deepEqual(args, [
    "C:/Users/me/.local/bin/activity",
    "add",
    "decided",
    "--more=Should the menu stay open after a pick? Your note: --no.",
    "--by=nav",
    "--link=/docs/a.md",
    '--answers=[{"key":"m","title":"Should the menu stay open after a pick?","note":"--no","back":true,"doc":"/docs/a.md","to":"t7"}]',
    "--",
    "Sent back a question: --no",
  ]);
});

const line = (id, at, asks, said, more = {}) =>
  JSON.stringify({
    id,
    at: `2026-12-21T${at}:00Z`,
    kind: "decided",
    ...decision(asks, said),
    answers: recorded(asks, said, { path: "/docs/a.md" }),
    ...more,
  });

test("the log's answers read back with what was picked and all it beat, the newest first, and one batch in the order it was asked", () => {
  const colors = {
    id: "43",
    key: "c",
    title: "Which color?",
    options: [
      { letter: "a", label: "Red; b, or so" },
      { letter: "b", label: "Is it blue?" },
      { letter: "c", label: "" },
    ],
  };
  const all = answered(
    linesIn([
      [
        line("e1", "09:00", [tax], { t: { pick: "b" } }, { by: "nav" }),
        line("e2", "10:00", [menu, colors], { m: { pick: "a", note: "Over b, never.\nReally." }, c: { pick: "b" } }),
      ].join("\n"),
    ]),
  );
  assert.deepEqual(
    all.map(({ id, pick, says, over, note, entry, by, doc }) => ({ id, pick, says, over, note, entry, by, doc })),
    [
      {
        id: "41",
        pick: "a",
        says: "stay open",
        over: [{ letter: "b", says: "close at once" }],
        note: "Over b, never.\nReally.",
        entry: "e2",
        by: "",
        doc: "/docs/a.md",
      },
      {
        id: "43",
        pick: "b",
        says: "Is it blue?",
        over: [
          { letter: "a", says: "Red; b, or so" },
          { letter: "c", says: "" },
        ],
        note: "",
        entry: "e2",
        by: "",
        doc: "/docs/a.md",
      },
      {
        id: "42",
        pick: "b",
        says: "The county's",
        over: [{ letter: "a", says: "The state's, as now" }],
        note: "",
        entry: "e1",
        by: "nav",
        doc: "/docs/a.md",
      },
    ],
  );
});

test("a question answered again is there once, as it stands, and one sent back since isn't decided", () => {
  const twice = (last) =>
    answered(
      linesIn([line("e1", "09:00", [menu], { m: { pick: "a" } }), line("e2", "10:00", [menu], { m: last })]),
    ).map(({ pick, entry }) => [pick, entry]);
  assert.deepEqual([twice({ pick: "b" }), twice({ pick: null, note: "Ask me later" })], [[["b", "e2"]], []]);
});

test("a pick changed in chat and written down by its title is the one that shows, and never another session's question", () => {
  const typed = (id, title, by = "hq") =>
      JSON.stringify({ id, at: `2026-12-20T11:00:0${id}Z`, kind: "decided", title, by }),
    gave = line("e1", "09:00", [menu], { m: { pick: "a", note: "for now" } }, { by: "nav" }),
    read = (...lines) =>
      answered(linesIn([lines.join("\n")])).map(({ id, title, pick, says, note, over, entry }) => [
        ...[id, title, pick, says, note, over.length, entry],
      ]);
  assert.deepEqual(read(gave, typed("1", "41B: Close at once")), [
    ["41", menu.title, "b", "Close at once", "", 0, "1"],
  ]);
  assert.deepEqual(
    read(gave, typed("1", "41b: Close at once"), typed("2", "41a: Stay open after all"))[0][3],
    "Stay open after all",
  );
  const [same] = read(gave, typed("1", "41a: It stays open"));
  assert.deepEqual([same[3], same[4], same[6]], ["stay open", "for now", "e1"], "the same one written down again");
  const back = line("e1", "09:00", [menu], { m: { pick: null, note: "Ask me later" } }, { by: "nav" });
  assert.deepEqual(
    read(back, typed("1", "41a: Stay open"))[0].slice(3, 5),
    ["Stay open", ""],
    "one sent back is answered by it",
  );
  assert.equal(read(gave, typed("1", "41b: Something of its own", "tabs"))[0][2], "a", "another session's 41");
  const own = line("e1", "09:00", [menu], { m: { note: "Something in between" } }, { by: "nav" }).replace(
    '"back":true,',
    "",
  );
  assert.deepEqual(read(own, typed("1", "41b: Close at once"))[0].slice(2, 5), [
    "b",
    "Close at once",
    "Something in between",
  ]);
  const asked = (id, by) => line("e1", "09:00", [{ ...menu, id }], { m: { pick: "a" } }, { by });
  assert.equal(read(asked(4, "nav"), typed("1", "4b: HQ's own fourth"))[0][2], "a", "a doc counts its own from 1");
  assert.equal(read(asked(141, "hq"), typed("1", "141b: Close at once", "nav"))[0][2], "b", "one HQ asked for nav");
  assert.equal(read(asked(41, "hq"), typed("1", "41b: Close at once", "nav"))[0][2], "a", "a doc can have a 41 too");
  // The 4 of a doc is another question once it starts over. `line` is of the 21st and `typed` of the 20th.
  const old = asked(4, "nav").replace("2026-12-21", "2026-12-19"),
    just = asked(4, "nav").replace("2026-12-21T09", "2026-12-20T09");
  assert.equal(read(old, typed("1", "4b: Close at once", "nav"))[0][2], "a");
  assert.equal(read(just, typed("1", "4b: Close at once", "nav"))[0][2], "b");
  const both = line("e1", "09:00", [menu, tax], { m: { pick: "a" }, t: { pick: "a" } }, { by: "nav" });
  assert.deepEqual(
    read(both, typed("1", "41b and 42b: Close at once; The county's"))
      .map(([, , pick, says]) => [pick, says])
      .sort(),
    [
      ["b", "Close at once"],
      ["b", "The county's"],
    ],
  );
  assert.equal(read(both, typed("1", "41b and 42b: Both of the others"))[0][2], "a", "words that can't be told apart");
  const [{ by }] = answered(linesIn([[gave, typed("1", "41b: Close at once")].join("\n")]));
  assert.equal(by, "nav", "it's still nav's question, so it stays in its project");
});

test("an answer in words, or one from a log written another way, still has its question and what was said", () => {
  const name = { id: 7, key: "n", title: "What is it called?", options: [] };
  const [said, other] = answered(
    linesIn([
      line("e2", "11:00", [name], { n: { note: "Home" } }),
      line("e1", "10:00", [menu], { m: { pick: "a" } }, { more: "He took the first one." }),
    ]),
  );
  assert.deepEqual([said.title, said.pick, said.note, said.over], ["What is it called?", null, "Home", []]);
  assert.deepEqual([other.pick, other.says, other.over], ["a", "stay open", []]);
});

test("a question with no number is told apart by its own key", () => {
  const ask = { key: "k1", title: "When", options: [{ letter: "a", label: "Now" }] };
  assert.deepEqual(
    answered(linesIn([line("e1", "09:00", [ask], { k1: { pick: "a" } })])).map(({ row, key, id }) => [row, key, id]),
    [["/docs/a.md#k1", "k1", null]],
  );
});

test("an entry's answers read back with what each beat, and one whose story says something else is left in its own words", () => {
  const told = (...args) => toldIn(entriesOf(linesIn([line(...args)]))[0]);
  const both = told("e1", "09:00", [menu, tax], { m: { pick: "a", note: "for now" }, t: { pick: "b" } });
  assert.deepEqual(
    both.map(({ id, pick, says, over, note }) => [id, pick, says, over.map((one) => one.says), note]),
    [
      ["41", "a", "stay open", ["close at once"], "for now"],
      ["42", "b", "The county's", ["The state's, as now"], ""],
    ],
  );
  assert.deepEqual(
    told("e1", "09:00", [menu], { m: { pick: null, note: "Ask me later" } }).map(({ back, note, over }) => [
      back,
      note,
      over,
    ]),
    [[true, "Ask me later", []]],
  );
  const asked = "41. Should the menu stay open after a pick?";
  for (const more of [
    "He took the first one.",
    `${asked} Over the phone he said Over b.`,
    `${asked} Picked a, stay open. He wants to look again Friday.`,
    `${asked} He wants the calmer one.`,
    `${asked} Picked a, stay open. Over b, close at once. Your note: only for now.`,
  ])
    assert.equal(told("e1", "09:00", [menu], { m: { pick: "a" } }, { more }), null);
  assert.equal(toldIn({ more: "No answers here." }), null);
});

test("the log has whose question on HQ's board each answer was to, for a request that waits on it", () => {
  const line = (key, who) => ({ key, id: key, title: "Which?", options: [{ letter: "a", label: "One" }], who }),
    [nav, own] = recorded(
      [{ ...line("4", "nav"), board: [{ letter: "a", label: "One" }], path: "/docs/nav.md" }, line("5", "menu")],
      { 4: { pick: "a" }, 5: { pick: "a" } },
      {},
    );
  assert.deepEqual([nav.who, own.who], ["nav", undefined], "one in a doc has that doc's own number");
});
