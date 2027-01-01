import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { BOARDS, MOVES } from "../../parts/moves.js";
import {
  host,
  loadMod,
  find,
  findAll,
  seen as visible,
  style,
  text as drawn,
  theme,
  windowOf,
} from "../../test/fake-host.mjs";
import { keepRows } from "../../test/kept-rows.mjs";
import {
  BOARD,
  DOC_ID,
  EMPTY,
  FONT,
  FONT_LINE,
  GONE,
  HOME,
  LOOK,
  MENU,
  MENU_LINE,
  NINE,
  OWN_ANSWERS,
  PICKED,
  PICKS,
  REWORDED,
  RUNS,
  SIZE_LINE,
  STEPS,
  TEN,
  TEXT,
  answerHQ,
  answers,
  asked,
  asking,
  board,
  boardSaid,
  both,
  checked,
  claude,
  click,
  docWith,
  docsHas,
  enter,
  heardOf,
  held,
  hq,
  inDocs,
  inbox,
  latest,
  lightNow,
  lines,
  logged,
  menuIn,
  missed,
  moving,
  nameOfAsked,
  needs,
  next,
  nextAt,
  oneCopy,
  only,
  open,
  overRow,
  ownBox,
  panel,
  pickIn,
  plain,
  pointed,
  redraw,
  reopen,
  says,
  saysOn,
  seen,
  settle,
  shared,
  short,
  sidebar,
  spin,
  stillDown,
  tap,
  text,
  textPx,
  turn,
  type,
  unfold,
  unsentIn,
  went,
  worded,
  writeDown,
  wrote,
  setLatest,
} from "../../test/sections.fixture.mjs";

test("Inbox lists HQ's questions with who asked and the pick, then the docs no question names, and counts both", async () => {
  const { ids, row } = await open();

  assert.deepEqual(ids(), ["section-answer", "question-9", "question-10", `row-needs-${needs[1].path}`]);
  assert.equal(text(row("section-answer")), "Inbox3Use all recommended");
  assert.equal(text(row("question-10")), "10Menu lookNav menuPicks");
});
test("a question's number starts where the other rows' icons do, and one of two digits has no more room than they have", async () => {
  const { row } = await open(),
    { ICON } = await loadMod("../shared/look.js");
  for (const n of ["9", "10"]) {
    const start = findAll(row(`question-row-${n}`), (el) => text(el) === n && style(el, "w") !== undefined)[0],
      number = findAll(start, (el) => text(el) === n).at(-1);
    assert.deepEqual(
      [style(start, "w"), style(number, "w"), style(number, "text_center")],
      [ICON, undefined, undefined],
    );
  }
});
test("a question with no choices to read opens its doc, or when it names none the Docs page has, a box to answer it in", async () => {
  const held = "## Needs you\n- 10. fonts: the serif font, on hold. In ~/.claude/plans/picks.md.\n",
    opens = [[`tc-docs.read=${PICKS}#10`, undefined]];
  const outside = held.replace("~/.claude/plans/picks.md", "~/notes/picks.md");
  for (const [files, ran] of [
    [{ [BOARD]: held, [PICKS]: "# Picks" }, opens],
    [{ [BOARD]: held }, []],
    [{ [BOARD]: outside, [`${HOME}/notes/picks.md`]: "# Picks" }, []],
  ]) {
    const { row, cx } = await open({ files });
    click(row("question-row-10"), cx);
    assert.deepEqual([host.ran, Boolean(row("own-10"))], [ran, !ran.length]);
  }
  const { row, cx } = await open();
  click(row(`needs-${needs[1].path}`), cx);
  assert.deepEqual(host.ran, [[`tc-docs.read=${needs[1].path}`, undefined]]);
});
test("something to do with nothing to pick has a Done button, and one press answers it", async () => {
  const { row, cx, sent } = await answerHQ({
    files: {
      [BOARD]: `## Needs you\n- 9. note (to do): paste tonight's note in the work chat.\n- 10. fonts (to do): which font? In ~/.claude/plans/picks.md.\n- 12. card (to do): renew the card.\n- 13. look (to do): tidy the look. In ~/.claude/plans/picks.md.\n`,
      [PICKS]: "# Picks",
    },
  });
  assert.deepEqual(
    ["9", "10", "12", "13"].map((id) => text(row(`done-${id}`) ?? "")),
    ["Done", "", "Done", ""],
    "a question wants words, and one that names a doc is dealt with there",
  );
  for (const id of ["9", "12"]) {
    click(row(`done-${id}`), cx);
    await settle();
  }
  assert.equal(sent.length, 2);
  // With what was done, since HQ can have given the number to something else by the time it's read.
  assert.match(sent[0][2], /^9: Done \(paste tonight's note in the work chat\)$/im);
  assert.match(sent[1][2], /^12: Done \(renew the card\)$/im);
  assert.deepEqual([row("done-9"), row("own-9")], [null, null]);
  assert.ok(!host.ran.some(([command]) => command.startsWith("tc-docs.read=")), "nor did its row open the doc");
  const picks = await answerHQ();
  assert.ok(picks.row("question-9") && !picks.row("done-9"), "one with choices has those");
  // Nor does one HQ didn't mark, whose Done could be a yes to something, or one that's marked by mistake.
  for (const asks of ["a: approve deleting the old backups", "a: paste the note", "a (to do): is it ready to ship?"])
    assert.ok(!(await answerHQ({ files: { [BOARD]: `## Needs you\n- 9. ${asks}\n` } })).row("done-9"), asks);
});
test("a Done that waits behind a draft in HQ says what it was for, though the number asks something else by then", async () => {
  const files = { [BOARD]: "## Needs you\n- 9. note (to do): paste tonight's note in the work chat.\n" },
    went = [];
  let box = "draft";
  const { cx, row, sections } = await answerHQ({
    files,
    hc: async (args) => (args[0] === "send" && went.push(args[2]), { code: 0, stdout: "", stderr: "" }),
  });
  host.state.boxes = () => box;
  cx.sleep = () => settle();
  click(row("done-9"), cx);
  cx.frames();
  for (let i = 0; i < 10; i++) await settle();
  assert.equal(went.length, 0);
  files[BOARD] = "## Needs you\n- 9. shop: publish the shop.\n";
  await sections.inbox.load(cx);
  box = "empty";
  for (let i = 0; i < 60; i++) await settle();
  for (const words of went) assert.match(words, /^9: Done \(paste tonight's note in the work chat\)$/im);
});
test("a Done pressed on a line another window has read anew goes nowhere", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: nextAt() });
  const files = { [BOARD]: "## Needs you\n- 9. note (to do): paste tonight's note in the work chat.\n" },
    { cx, row, sent } = await answerHQ({ files }),
    other = await panel(cx, true);
  await other.load(cx);
  const done = row("done-9");
  t.mock.timers.tick(50);
  files[BOARD] = "## Needs you\n- 9. note (to do): delete the old notes.\n";
  await other.load(cx);
  click(done, cx);
  for (let i = 0; i < 4; i++) {
    await settle();
    cx.frames?.();
  }
  assert.equal(sent.length, 0);
});
test("an answer opened to be changed has no Done, since that would leave the first one standing", async () => {
  const page = await answerHQ({
      files: {
        [BOARD]: "## Needs you\n- 9. note (to do): paste tonight's note.\n- 12. card (to do): renew the card.\n",
      },
    }),
    { cx, row, sections } = page;
  sections.answering.reopen({
    id: "9",
    key: "k9",
    title: "Paste tonight's note",
    pick: null,
    note: "on Friday",
    at: Date.now() - 5000,
    by: "note",
    row: "r1",
  });
  sections.inbox.write(cx);
  type("", cx);
  click(row("question-row-12"), cx);
  sections.inbox.write(cx);
  await settle();
  const again = sections.inbox.answers().groups.find((group) => group.again);
  assert.ok(again);
  assert.doesNotMatch(text(sections.inbox.question(theme(), again, again.asks[0], 308)), /Done/);
});
// The row was drawn before what each does, and its Done pressed after.
test("a late press on Done writes over nothing, and sends nothing you didn't see", async () => {
  const { setAside } = await loadMod("../shared/at-rest.js");
  const board = (line) => `## Needs you\n- 9. note (to do): ${line}\n`,
    TO_DO = "paste tonight's note in the work chat.",
    said = () => Object.values(host.state.shared["tc.side.answers"]?.said ?? {}).map(({ note }) => note);
  const typed = ({ row, cx, sections }, words) => {
    unfold(row, "9", cx);
    type(words, cx);
    sections.inbox.write(cx);
    cx.frames?.();
  };
  const now = (line) => async (page) => {
    const read = host.state.readTextFile;
    host.state.readTextFile = async (path) => (path === BOARD ? (line ? board(line) : "## Needs you\n") : read(path));
    await page.sections.inbox.load(page.cx);
  };
  for (const [what, act, notes, sends] of [
    ["words kept for later", (page) => (typed(page, "not yet"), unfold(page.row, "9", page.cx)), ["not yet"], 0],
    ["words still in the box", ({ row, cx }) => (unfold(row, "9", cx), type("not yet", cx)), null, 0],
    [
      "a Send under way",
      (page) => (typed(page, "not yet"), unfold(page.row, "9", page.cx), tap(page.row("send-9"), page.cx)),
      ["not yet"],
      1,
    ],
    [
      "an answer that has gone",
      async (page) => {
        typed(page, "on Friday");
        enter(page.cx);
        await settle();
      },
      ["on Friday"],
      1,
    ],
    ["a question worded anew", now("should the note go to the whole team?"), [], 0],
    ["something else to do", now("delete the old key."), [], 0],
    ["a question that's gone", now(null), [], 0],
    [
      "one you've set aside",
      ({ sections }) => {
        const [ask] = sections.inbox.answers().groups[0].asks;
        setAside(nameOfAsked(ask), null);
      },
      [],
      0,
    ],
    [
      "words from Home while Herdr has no layout yet",
      ({ sections }) => {
        const [ask] = sections.inbox.answers().groups[0].asks,
          id = nameOfAsked(ask);
        writeDown({ box: "home 9", id, words: "not yet, on Friday", had: "", read: null, ask, at: Date.now() });
        host.state.machines = [{ name: null, layout: "connecting" }];
      },
      [],
      0,
    ],
  ]) {
    const page = await answerHQ({ files: { [BOARD]: board(TO_DO) } }),
      done = page.row("done-9");
    assert.ok(done);
    await act(page);
    click(done, page.cx);
    for (let i = 0; i < 4; i++) {
      await settle();
      page.cx.frames?.();
    }
    assert.ok(!page.sent.some(([, , words]) => /Done/.test(words)), what);
    assert.equal(page.sent.length, sends, what);
    if (notes) assert.deepEqual(said().filter(Boolean), notes, what);
    else assert.ok(!said().includes("Done"), what);
  }
});
test("a closed question shows a button that opens its doc at that question, and opens nothing else", async () => {
  const { row, cx } = await open();
  let stopped = 0;
  cx.stop_propagation = () => {
    stopped++;
  };
  assert.equal(row("question-open-10").tip, "Open its doc at this question");
  click(row("question-open-10"), cx);
  assert.deepEqual(host.ran, [[`tc-docs.read=${PICKS}#10`, undefined]]);
  assert.equal(stopped, 1, "or the press would open its choices too");
  assert.deepEqual(
    [row("question-open-9"), /No doc/.test(text(row("question-row-9")))],
    [null, false],
    "it names no doc",
  );

  const unnumbered = asking({ questions: [{ ...asking().questions[0], id: null }] }),
    doc = await open({ terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [unnumbered] } });
  click(doc.row(`question-open-${PICKS}-k1`), doc.cx);
  assert.deepEqual(host.ran, [[`tc-docs.read=${PICKS}#k1`, undefined]]);
});
test("a question from a session with no name yet still says on Home who gets its answer", async () => {
  const doc = asking({ to: { address: "t7", name: null } }),
    { sections } = await answerHQ({ terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] } }),
    [item] = sections.inbox.forHome().items;
  assert.equal(item.answer.to, "An agent");
});
test("one press takes every recommended pick, sends nothing, and leaves a pick already made", async () => {
  const other = asking({ key: "~/other.md", path: "/other.md", to: { address: "t7", name: "other" } });
  const { row, cx, sent } = await answerHQ({ shared: { "tc.docs.needs": [], "tc.docs.questions": [other] } });
  for (const id of ["question-row-10", "choice-10-b"]) click(row(id), cx);
  assert.equal(row("recommend-all").tip, "Pick 9A, 1A\nNothing goes out until you press Send");
  assert.ok(style(row("recommend-all"), "border_color"), "it's a button, and isn't words alone");
  let stopped = 0;
  cx.stop_propagation = () => {
    stopped++;
  };
  click(row("recommend-all"), cx);
  assert.equal(stopped, 1, "or the press would fold the section too");
  assert.deepEqual([text(row("send-all")), row("send-all").tip], ["Send 3", "Sends 3 answers\nHQ 9A, 10B\nOther 1A"]);
  assert.deepEqual(sent, []);
  assert.equal(row("recommend-all"), null, "nothing is left to take");
  const heading = row("section-answer").handlers;
  heading.on_click({ click_count: 2 }, cx);
  assert.ok(row("question-10"), "pressed twice, the second one lands on the heading and doesn't fold it");
  for (const click_count of [1, 2]) {
    row("section-answer").handlers.on_click({ click_count }, cx);
    assert.equal(
      Boolean(row("question-10")),
      click_count === 2,
      "a double click on the heading itself folds and unfolds",
    );
  }
});
test("the Undo for all stays beside what's left to recommend, and takes back those of an earlier press too", async () => {
  const { row, cx } = await answerHQ();
  click(row("recommend-all"), cx);
  const n = Number(/Take back (\d+)/.exec(row("untake-all").tip)[1]);
  for (const id of ["question-row-9", "choice-9-a"]) click(row(id), cx);
  assert.ok(row("recommend-all"), "one is left again");
  assert.match(row("untake-all").tip, new RegExp(`Take back ${n - 1} pick`));
  click(row("recommend-all"), cx);
  assert.match(row("untake-all").tip, new RegExp(`Take back ${n} pick`));
  click(row("untake-all"), cx);
  assert.equal(row("untake-all"), null);
  assert.equal(row("send-all"), null);
});
test("the picks one press took are taken back with one more, but not what you picked yourself, nor once one is sent", async () => {
  const { row, cx, sent } = await answerHQ();
  assert.equal(row("untake-all"), null);
  for (const id of ["question-row-10", "choice-10-b", "recommend-all"]) click(row(id), cx);
  const took = text(row("untake-all"));
  assert.deepEqual([took, row("untake-all").tip], ["Undo", "Take back 1 pick\nNothing has gone out"]);
  click(row("untake-all"), cx);
  assert.deepEqual([row("untake-all"), row("send-9"), Boolean(row("send-10")), sent], [null, null, true, []]);
  assert.ok(row("recommend-all"), "it can be pressed again");

  click(row("recommend-all"), cx);
  for (const id of ["question-row-9", "send-9"]) click(row(id), cx);
  await settle();
  assert.equal(row("untake-all"), null, "what went can't be taken back here");
});
test("one press leaves a question with nothing recommended to you, on the board or in a doc", async () => {
  const none = asking({
    key: "~/other.md",
    path: "/other.md",
    to: { address: "t7", name: "other" },
    questions: [
      {
        ...asking().questions[0],
        options: [
          { letter: "a", label: "Delete them", why: "", recommended: false },
          { letter: "b", label: "Keep them", why: "", recommended: false },
        ],
      },
    ],
  });
  const { row, cx, sent } = await answerHQ({
    files: {
      [BOARD]: `${board}- 11. hq: delete the old copies? (a: yes / b: no)\n- 12 (old copies): delete them? a yes / b no.\n`,
      [PICKS]: "# Picks",
    },
    shared: { "tc.docs.needs": [], "tc.docs.questions": [none] },
  });
  assert.equal(
    row("recommend-all").tip,
    "Pick 9A, 10A\n11 has nothing to pick, so it needs your own words\nNothing goes out until you press Send",
  );
  click(row("recommend-all"), cx);
  assert.deepEqual([row("send-all").tip, sent], ["Sends 9A, 10A to HQ", []]);
  // Each can be taken back before it goes.
  click(row("question-row-10"), cx);
  click(row("choice-10-a"), cx);
  assert.deepEqual([row("send-all"), row("send-10"), Boolean(row("send-9"))], [null, null, true]);
});
test("while an answer is on its way, one press takes the picks of those left, for the same session too", async () => {
  const other = asking({ key: "~/other.md", path: "/other.md", to: { address: "t7", name: "other" } });
  const { row, cx } = await open({
    shared: { "tc.docs.needs": [], "tc.docs.questions": [other] },
    hc: () => new Promise(() => {}),
  });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  assert.equal(row("recommend-all").tip, "Pick 9A, 1A\nNothing goes out until you press Send");
});
test("a question opens in place to its choices, one question at a time, and its doc is a button away", async () => {
  const { row, cx } = await open();
  assert.equal(row("choice-10-a"), null);

  click(row("question-row-10"), cx);
  assert.equal(text(row("choice-10-a")), "AThree sectionsRecommended");
  assert.equal(text(row("choice-10-b")), "BOne list");
  click(row("question-open-10"), cx);
  assert.deepEqual(host.ran, [[`tc-docs.read=${PICKS}#10`, undefined]]);

  click(row("question-row-9"), cx);
  assert.equal(row("choice-10-a"), null);
  assert.equal(row("question-open-9"), null, "it names no doc");
  click(row("question-row-9"), cx);
  assert.equal(row("choice-9-a"), null);
});
test("an open question's quiet line has Copy at its end, and leaves out words with no room for a word or two", async () => {
  const { div } = await import("gpui-kit");
  const page = await open({ terminals: [{ ...hq, report: {} }] }),
    { cx } = page,
    { Motion } = await import("../../shared/motion.js"),
    { dress } = await import("../../shared/look.js"),
    row = (id) => find({ children: page.sections.rows(dress(new Motion().on(theme(), cx)), 362) }, id);
  assert.equal(row("question-10-copy"), null, "only the one you're on");
  click(row("question-row-10"), cx);
  assert.ok(row("question-10-copy"));
  const { inbox } = latest,
    owner = { name: "invoice-export", address: "t9", app: null, project: null },
    end = () => div().size(44),
    line = (room, more) =>
      text(inbox.says(theme(), "x", owner, "Every invoice exports", room, { end: end(), ...more })),
    name = textPx("invoice-export", TEXT);
  assert.match(line(name + 90, { ends: 44 }), /^Invoice export$/);
  assert.match(line(name + 90), /Every invoice exports/, "a line whose words can't go keeps them");
  assert.match(line(name + 400, { ends: 44 }), /^Invoice exportEvery invoice exports/);
});
// ---- the press, and what it does two frames later

test("a pick shows at once, and a Send looks sent at once, though it's kept and sent two frames later and isn't kept as gone until it has", async () => {
  let ends;
  const { row, cx, sent } = await answerHQ({
      hc: (args) => {
        sent.push(args);
        return new Promise((resolve) => {
          ends = resolve;
        });
      },
    }),
    kept = () => JSON.stringify(host.state.shared["tc.side.answers"]);
  click(row("question-row-10"), cx);
  row("question-10");
  const before = kept();
  tap(row("choice-10-b"), cx);
  assert.deepEqual(
    [style(row("choice-10-b-picked"), "opacity"), text(row("send-10")), kept()],
    [1, "Send", before],
    "keeping it draws every mod, so that waits",
  );
  cx.frames();
  assert.deepEqual(
    boardSaid().map(([pick]) => pick),
    ["b"],
  );

  const picked = kept();
  tap(row("send-10"), cx);
  assert.deepEqual(
    [text(row("section-answer")), kept(), sent.length],
    ["Inbox2Use recommended", picked, 0],
    "off the count from the press",
  );
  assert.match(text(row("question-10")), /Sent 10B: one list/);
  assert.equal(row("choice-10-a").handlers.on_click, undefined, "too late to change");
  tap(row("send-10"), { stop_propagation() {} });
  cx.frames();
  await settle();
  assert.deepEqual([sent.length, row("question-10")], [1, null], "it goes once, and its row with it");
  assert.deepEqual(
    boardSaid().map(([pick, , sent]) => [pick, sent]),
    [["b", false]],
    "kept as one still to send, for a reload",
  );
  ends({ code: 0, stdout: "", stderr: "" });
  await settle();
  await settle();
  assert.match(went("10"), /Sent 10B/);
});
test("a pick and its Send both pressed within two frames go as that pick", async () => {
  const { row, cx, sent } = await answerHQ();
  click(row("question-row-10"), cx);
  row("question-10");
  tap(row("choice-10-b"), cx);
  tap(row("send-10"), cx);
  cx.frames();
  await settle();
  assert.match(sent[0][2], /^10b\n/);
});
test("a Send that can't go any more once its press has shown says so, and so does one that fails", async () => {
  const other = board.replace("three sections / b: one list", "tabs / b: one list"),
    cases = [
      [
        (page) => {
          page.files[BOARD] = other;
          return page.sections.load(page.cx);
        },
        /didn't go to HQ: the question changed or went away while it waited/,
      ],
      [
        (page) => {
          page.files[BOARD] = "## Needs you\n";
          return page.sections.load(page.cx);
        },
        /didn't go to HQ: it wasn't there when this one's turn came|didn't go to HQ: the question changed or went away/,
      ],
      [
        () => {
          host.state.terminals = [{ ...hq, address: "t9" }];
        },
        /Couldn't send to HQ: it started again while this one waited/,
      ],
      [() => {}, /Couldn't send to HQ: down/],
    ];
  for (const [i, [change, why]] of cases.entries()) {
    const files = { [BOARD]: board, [PICKS]: "# Picks" },
      page = await open({
        files,
        hc: async (args) => {
          sent.push(args);
          return { code: 1, stdout: "", stderr: "down" };
        },
      }),
      sent = [];
    page.files = files;
    const { row, rows, cx } = page;
    unfold(row, "10", cx);
    click(row("choice-10-b"), cx);
    tap(row("send-10"), cx);
    await change(page);
    const drawn = cx.redraws;
    cx.frames();
    await settle();
    await settle();
    assert.ok(cx.redraws > drawn, "drawn again, or it would stay dim and say nothing");
    assert.equal(sent.length, i === 3 ? 1 : 0);
    assert.match(text({ children: rows() }), why);
    assert.doesNotMatch(text({ children: rows() }), /Sent/);
    if (i !== 3) continue;
    // Its name in that line is the way there, while that session still runs.
    const there = () => findAll({ children: rows() }, (el) => /^send-failed-.*-session$/.test(el.elementId ?? ""));
    assert.equal(there().length, 1);
    click(there()[0], cx);
    assert.deepEqual(host.ran.at(-1), ["pane.focus", { pane: "p1" }]);
    host.state.terminals = [{ ...hq, state: "finished" }];
    assert.equal(there().length, 0);
  }
});
test("a reload between a press and what it does loses neither the pick nor the words, and sends nothing by itself", async () => {
  const page = await answerHQ(),
    { row, cx, sent } = page;
  unfold(row, "10", cx);
  type("but keep the count", cx);
  row("question-10");
  tap(row("choice-10-b"), cx);
  const first = new (await startedOver("picked"))(cx, true);
  await first.load(cx);
  page.cx.after.splice(0); // The old one's timers stop.
  assert.deepEqual(boardSaid(), [["b", "but keep the count", false]]);

  const bare = await answerHQ();
  click(bare.row("question-row-10"), bare.cx);
  bare.row("question-10");
  tap(bare.row("choice-10-b"), bare.cx); // With no words, no box hands it on.
  // All of a new copy's code is loaded again, so only what outlives that has it.
  const { Answering } = await loadMod("tc-side/answering.js?bare");
  new Answering().catchUp();
  assert.deepEqual(
    boardSaid().map(([pick, , sent]) => [pick, sent]),
    [["b", false]],
  );

  const again = await answerHQ();
  unfold(again.row, "10", again.cx);
  click(again.row("choice-10-b"), again.cx);
  type("and the names", again.cx);
  again.row("question-10");
  tap(again.row("send-10"), again.cx);
  const second = new (await startedOver("sending"))(again.cx, true);
  await second.load(again.cx);
  assert.deepEqual([boardSaid(), sent.length + again.sent.length], [[["b", "and the names", false]], 0]);
});
// ---- the box for your own words

test("an answer typed under a question goes on Enter, with every word on screen and to that question alone", async () => {
  const { row, cx, sent } = await answerHQ();
  click(row("question-row-9"), cx);
  click(row("choice-9-a"), cx);
  unfold(row, "10", cx);
  assert.deepEqual([text(row("own-hint-10")), row("send-10")], ["Write your own answer", null]);
  type("Two lists,", cx);
  assert.equal(row("own-hint-10"), null);
  assert.ok(find(row("own-10"), "send-10"), "in the field, from the first letter");
  enter(cx, { shift: true });
  assert.deepEqual([sent.length, ownBox().value()], [0, "Two lists,\n"], "Shift and Enter is a new line");
  type("Two lists,\nside by side", cx);
  enter(cx);
  await settle();
  assert.equal(sent.length, 1);
  assert.match(sent[0][2], /^10: Two lists,\n +side by side\n/, "sent before it had been kept");
  assert.doesNotMatch(sent[0][2], /9a/, "that one waits for its own Send");
  assert.match(went("10"), /Sent your note: Two lists, side by side$/);
});
test("words typed on a pick go with it as a note, from the pick's Send, and Enter with nothing to send does nothing", async () => {
  const { row, cx, sent } = await answerHQ();
  unfold(row, "10", cx);
  enter(cx);
  await settle();
  assert.deepEqual([sent.length, ownBox().value()], [0, ""]);
  click(row("choice-10-b"), cx);
  assert.equal(text(row("own-hint-10")), "Add a note");
  type("for now", cx);
  assert.equal(find(row("own-10"), "send-10"), null, "one Send, on the pick");
  click(find(row("choice-10-b"), "send-10"), cx);
  await settle();
  assert.match(sent[0][2], /^10b\n10: for now\n/);
});
test("Enter over selected words sends them, not what's left without them", async () => {
  const { row, cx, sent } = await answerHQ(),
    box = () => ownBox();
  unfold(row, "10", cx);
  type("Two lists", cx);
  row("send-10");
  box().set_value("\n");
  box().set_selected_range({ start: 1, end: 1 });
  box().listeners.change({}, cx);
  box().listeners.submit({}, cx);
  cx.frames();
  await settle();
  assert.match(sent[0][2], /^10: Two lists\n/);
});
test("what's typed is still there after a pick, a redraw and a fold, and each question keeps its own", async () => {
  const { row, cx, sections } = await answerHQ();
  unfold(row, "10", cx);
  type("Two lists", cx);
  click(row("choice-10-a"), cx);
  row("question-10");
  latest.inbox.write(cx);
  assert.deepEqual([ownBox().value(), boardSaid()], ["Two lists", [["a", "Two lists", false]]]);
  type("Two lists, please", cx);
  click(row("question-row-9"), cx);
  assert.equal(findAll(row("own-9"), (n) => n.kind === "textarea").length, 0, "drawn before the box has followed");
  assert.equal(text(row("own-9")), "Write your own answer");
  latest.inbox.write(cx);
  assert.equal(ownBox().value(), "", "none of the other question's words");
  type("Not yet", cx);
  unfold(row, "10", cx);
  assert.deepEqual(
    [ownBox().value(), ownBox().selected_range().start],
    ["Two lists, please", 17],
    "to go on at its end",
  );
  click(row("section-answer"), cx);
  await sections.load(cx);
  click(row("section-answer"), cx);
  latest.inbox.write(cx);
  assert.deepEqual([ownBox().value(), text(row("send-all"))], ["Two lists, please", "Send 2"]);
});
test("the box and its doc's have one note: each takes the other's words, and an answer from either is of what it shows", async (t) => {
  const now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  const doc = asking(),
    id = `${PICKS}-k1`,
    { keepAnswers } = await loadMod("../shared/doc-answers.js"),
    said = () => host.state.shared["tc.docs.answers"]?.[doc.key]?.said.k1;
  const { row, cx, sent } = await answerHQ({
    terminals: [],
    files: {},
    shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] },
  });
  unfold(row, id, cx);
  type("Neither", cx);
  assert.equal(said()?.note, undefined, "not on every key, since each write draws every panel again");
  latest.inbox.tick(cx);
  assert.equal(said()?.note, undefined);
  t.mock.timers.setTime(now + 600);
  latest.inbox.tick(cx);
  assert.equal(said().note, "Neither");
  row(DOC_ID);
  keepAnswers({ key: doc.key }, { said: { k1: { ...said(), note: "Neither, ask again" } } });
  await latest.inbox.send(latest.inbox.own.at.id, cx);
  assert.deepEqual([sent.length, ownBox().value()], [0, "Neither, ask again"], "shown before it can go");
  click(row(DOC_ID), cx);
  await settle();
  assert.match(sent[0][2], /Neither, ask again/);
});
test("a question answered elsewhere while you type stays open with your words, still to go", async () => {
  const doc = asking(),
    id = `${PICKS}-k1`,
    { keepAnswers } = await loadMod("../shared/doc-answers.js");
  const { row, cx, sections } = await answerHQ({
      terminals: [],
      files: {},
      shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] },
    }),
    draw = () => {
      sections.inbox.part(theme(), false, 362, cx);
      sections.inbox.write(cx);
    };
  unfold(row, id, cx);
  draw();
  type("But keep the count", cx);
  keepAnswers(
    { key: doc.key },
    { said: { k1: { pick: "a", note: "", sent: Date.now(), asked: { title: doc.questions[0].title } } } },
  );
  draw();
  assert.deepEqual([ownBox().value(), Boolean(row(`own-${id}`))], ["But keep the count", true]);
  assert.equal(
    sections.answering.answer(
      sections.inbox
        .answers()
        .groups.flatMap((g) => g.asks)
        .find((ask) => ask.key === "k1"),
    ).sent,
    null,
    "your words haven't gone",
  );
});
test("words typed on an answer that went change it, and taking them out again puts it back", async () => {
  const { row, cx, sections } = await answerHQ();
  unfold(row, "10", cx);
  click(row("choice-10-a"), cx);
  click(row("send-10"), cx);
  await settle();
  reopen("10", cx);
  sections.inbox.write(cx);
  assert.equal(row("send-10"), null);
  type("with counts", cx);
  assert.ok(row("send-10"));
  type("", cx);
  assert.equal(row("send-10"), null, "what went stands");
  sections.inbox.own.keep();
  assert.deepEqual(boardSaid(), [["a", undefined, true]]);
});
for (const typing of [true, false])
  for (const [what, line] of [
    ["reworded", "menu look? (a, pick: three sections / b: one list)"],
    ["given another choice", "menu look (a, pick: three sections / b: one list / c: neither)"],
    ["worded as if it were new", "how should the menu open on a phone? (a, pick: from the side / b: full screen)"],
  ])
    test(`an answer you wrote stays with a question that's ${what}, ${typing ? "with its box still open" : "folded"}`, async () => {
      const files = { [BOARD]: plain },
        { row, cx, sections, sent } = await answerHQ({ files });
      unfold(row, "10", cx);
      type("Two lists", cx);
      if (!typing) unfold(row, "10", cx);
      files[BOARD] = `## Needs you\n- 10. nav-menu: ${line}.\n`;
      await sections.load(cx);
      sections.inbox.part(theme(), false, 480, cx);
      sections.inbox.write(cx);
      assert.equal(row("left-over-0"), null);
      if (typing) assert.deepEqual([ownBox().value(), Boolean(row("own-10"))], ["Two lists", true]);
      else assert.match(text(row("question-10")), /Your note: Two lists/);
      click(row("send-10"), cx);
      await settle();
      assert.match(sent[0][2], /^10: Two lists\n/);
    });
for (const [what, line] of [
  ["its line is gone", "9. hq: save the rule (pick a: yes)"],
  ["its number went to another session's question", "10. fonts: which font? (a, pick: Inter / b: Geist)"],
])
  for (const typing of [true, false])
    test(`an answer you wrote and never sent stays over the list when ${what}, ${typing ? "typed in" : "folded"}`, async () => {
      const files = { [BOARD]: plain },
        { row, cx, sections, sent } = await answerHQ({ files });
      unfold(row, "10", cx);
      type("Two lists", cx);
      if (!typing) unfold(row, "10", cx);
      files[BOARD] = `## Needs you\n- ${line}.\n`;
      await sections.load(cx);
      sections.inbox.part(theme(), false, 480, cx);
      sections.inbox.write(cx);
      assert.match(text(row("left-over-0")), /^Menu look\s*No longer asked, never sent\s*Two lists\s*Send to HQCopy$/);
      assert.ok(row("left-over-0").handlers.on_key_up, "what's copied from it has its own spaces (shared/pretty.js)");
      assert.equal(ownBox().value(), "", "never an answer to what's asked now");
      assert.doesNotMatch(text(row("question-10") ?? row("question-9")), /Two lists/);
      assert.match(sections.inbox.answers().missed.join(), /Two lists/, "the folded sidebar says it too");
      files[BOARD] = plain;
      await sections.load(cx);
      assert.equal(row("left-over-0"), null, "its line is back, and so is the answer");
      assert.match(text(row("question-10")), /Two lists/);
      files[BOARD] = `## Needs you\n- ${line}.\n`;
      await sections.load(cx);
      click(row("put-away-0"), cx);
      assert.deepEqual([row("left-over-0"), sent], [null, []]);
    });
for (const by of ["put-away-0", "send-left-0"])
  test(`words that came for a question already gone don't come back with it after ${by === "put-away-0" ? "Dismiss" : "their own Send"}`, async () => {
    const files = { [BOARD]: plain },
      { row, cx, sections } = await answerHQ({ files }),
      { inbox } = sections,
      { id, answer } = inbox.forHome().items.find(({ number }) => number === "10");
    files[BOARD] = GONE;
    await sections.load(cx);
    writeDown({ box: "home 10", id, words: "Two lists", had: "", read: null, ask: answer.ask, at: nextAt() });
    inbox.fromHome(cx);
    assert.deepEqual(stillDown(), []);
    assert.match(text(row("left-over-0")), /Two lists/);
    click(row(by), cx);
    for (let i = 0; i < 3; i++) await settle();
    assert.equal(row("left-over-0"), null);
    files[BOARD] = plain;
    await sections.load(cx);
    assert.doesNotMatch(text(row("question-10")), /Two lists/);
  });
for (const what of ["a question of HQ's with a doc, once HQ has closed", "a doc's question, once it isn't asked"])
  test(`words you dismiss don't come back with ${what}`, async () => {
    const isBoard = what.includes("HQ"),
      doc = isBoard ? docWith([LOOK]) : asking(),
      { row, cx, sections } = await answerHQ({
        ...(!isBoard && { terminals: [] }),
        files: isBoard ? { [BOARD]: board, [PICKS]: "# Picks" } : {},
        shared: { "tc.docs.needs": [], "tc.docs.questions": [doc].flat() },
      }),
      { inbox, answering } = sections,
      { terminals } = host.state,
      waiting = () => inbox.answers().groups.flatMap((group) => answering.waiting(group)).length;
    unfold(row, isBoard ? "10" : `${PICKS}-k1`, cx);
    type("Two lists", cx);
    inbox.own.keep();
    assert.equal(waiting(), 1);
    if (isBoard) host.state.terminals = terminals.filter(({ address }) => address === "t9");
    host.state.shared["tc.docs.questions"] = [];
    redraw(inbox, cx);
    assert.match(text(row("left-over-0")), /Two lists/);
    click(row("put-away-0"), cx);
    host.state.terminals = terminals;
    host.state.shared["tc.docs.questions"] = [doc].flat();
    redraw(inbox, cx);
    assert.deepEqual([row("left-over-0"), waiting()], [null, 0]);
  });
test("words you dismiss while HQ is closed don't come back where it has put the question in other words since", async () => {
  const files = { [BOARD]: plain },
    { row, cx, sections } = await answerHQ({ files }),
    { inbox, answering } = sections,
    { terminals } = host.state;
  unfold(row, "10", cx);
  type("Two lists", cx);
  inbox.own.keep();
  host.state.terminals = [];
  files[BOARD] = plain.replace(/menu look/i, "now that search is in, menu look");
  assert.notEqual(files[BOARD], plain);
  await sections.load(cx);
  redraw(inbox, cx);
  assert.match(text(row("left-over-0")), /Two lists/);
  click(row("put-away-0"), cx);
  host.state.terminals = terminals;
  await sections.load(cx);
  redraw(inbox, cx);
  assert.ok(row("question-10"));
  assert.deepEqual(
    [row("left-over-0"), inbox.answers().groups.flatMap((group) => answering.waiting(group))],
    [null, []],
  );
});
for (const typed of ["yes\nand keep the counts", "keep the counts\nyes", "yes"])
  test(`dismissing old words leaves ${JSON.stringify(typed)} for another question HQ gave the number since`, async () => {
    const files = { [BOARD]: lines(`10. ${MENU_LINE}`) },
      { row, cx } = await pending(files);
    unfold(row, "10", cx);
    type("yes", cx);
    click(row("send-10"), cx);
    await settle();
    // Its send never says how it went, so nobody knows whether HQ has it.
    const Inbox = await startedOver(`numbered-anew-${typed.length}`),
      inbox = new Inbox(cx, true);
    await inbox.load(cx);
    host.state.shared[OWN_ANSWERS] = {
      ...host.state.shared[OWN_ANSWERS],
      sending: { hq: Date.now() - 60_000 },
    };
    for (let i = 0; i < 2; i++) inbox.answering.resume(cx);
    await settle();
    files[BOARD] = lines(`10. ${WAY_IN}`);
    await inbox.load(cx);
    redraw(inbox, cx);
    const asked = () => inbox.answers().groups[0].asks[0];
    inbox.answering.note(asked(), typed);
    redraw(inbox, cx);
    const at = inbox.answers().left.findIndex(({ ask }) => ask.title !== asked().title);
    click(find(inbox.leftOver(theme(), inbox.answers().left[at], at), `put-away-${at}`), cx);
    assert.equal(inbox.answering.answer(asked()).note, typed);
  });
for (const isGuessed of [true, false])
  test(`Dismiss leaves words in a doc that still asks, once HQ has closed and ${isGuessed ? "nobody knows whose it is" : "it asks more than the Inbox shows"}`, async () => {
    const more = [1, 2, 3, 4, 5].map((n) => ({ ...LOOK, key: `m${n}`, id: `${20 + n}`, title: `More ${n}` })),
      doc = docWith([LOOK]),
      { row, cx, sections } = await answerHQ({
        files: { [BOARD]: board, [PICKS]: "# Picks" },
        shared: { "tc.docs.needs": [], "tc.docs.questions": doc },
      }),
      { inbox } = sections;
    unfold(row, "10", cx);
    type("Two lists", cx);
    inbox.own.keep();
    host.state.terminals = host.state.terminals.filter(({ address }) => address === "t9");
    host.state.shared["tc.docs.questions"] = isGuessed
      ? [{ ...doc[0], to: { address: "t5", name: "fix-sign-in", guessed: true } }]
      : docWith([LOOK, ...more]);
    redraw(inbox, cx);
    assert.match(text(row("left-over-0")), /Two lists/);
    click(row("put-away-0"), cx);
    redraw(inbox, cx);
    assert.equal(row("left-over-0"), null);
    assert.match(JSON.stringify(host.state.shared), /Two lists/, "it's in the doc's own box");
  });
test("HQ rewording a question keeps a pick whose choice still says the same with what's typed, and clears one that's gone", async () => {
  for (const [choices, kept, sends] of [
    ["a, pick: three sections / b: one list / c: neither", "a", /^10a\n10: Two lists\n/],
    ["a, pick: one list / b: three sections", null, /^10: Two lists\n/],
  ]) {
    const files = { [BOARD]: plain },
      { row, cx, sections, sent } = await answerHQ({ files });
    unfold(row, "10", cx);
    click(row("choice-10-a"), cx);
    type("Two lists", cx);
    files[BOARD] = `## Needs you\n- 10. nav-menu: which menu, now that search is in it? (${choices}).\n`;
    await sections.load(cx);
    redraw(sections.inbox, cx);
    const [ask] = sections.inbox.answers().groups[0].asks;
    assert.equal(sections.answering.answer(ask).pick ?? null, kept);
    assert.deepEqual([ownBox().value(), Boolean(row("own-10")), row("left-over-0")], ["Two lists", true, null]);
    click(row("send-10"), cx);
    await settle();
    assert.match(sent[0][2], sends);
    assert.deepEqual(sections.inbox.answers().left, []);
  }
});
// Send all is no look at each answer, so one whose question has other words by now waits for its own Send.
const HOURS = 3600e3,
  deletes = "now that search is in it, delete the old menu? (a, pick: three sections / b: one list)",
  askedIn = (doc, line, n = 10) =>
    `## Needs you\n- ${n}. nav-menu: ${line}.${doc ? " In ~/.claude/plans/picks.md." : ""}\n`;
// A page with question 10, its doc's or not, and `press`: Send all, as if there was another to go with it. It gives how many it takes
// and how many messages went.
async function allSent(inDoc, first = "menu look (a, pick: three sections / b: one list)", shared) {
  const files = { [BOARD]: askedIn(inDoc, first), [PICKS]: "# Picks" },
    page = await answerHQ({
      files,
      ...(inDoc && { shared: shared ?? worded("three sections", "one list", "Menu look") }),
    }),
    { row, cx, sections, sent } = page,
    { inbox } = sections;
  const read = async (text) => {
    files[BOARD] = text;
    await sections.load(cx);
    redraw(inbox, cx);
  };
  const said = (change, id = "k1") => {
    const key = asking().key,
      all = host.state.shared["tc.docs.answers"];
    const kept = all[key] ?? { from: null, said: {} };
    host.state.shared["tc.docs.answers"] = {
      ...all,
      [key]: { ...kept, said: { [id]: { ...kept.said[id], ...change } } },
    };
    redraw(inbox, cx);
  };
  // The doc's question becomes another, or gets other choices, as its session saves it.
  const turns = (key, title, a = "three sections", b = "one list") => {
    const now = worded(a, b, title)["tc.docs.questions"];
    now[0].questions[0].key = key;
    host.state.shared["tc.docs.questions"] = now;
    page.tick();
    redraw(inbox, cx);
  };
  return {
    ...page,
    files,
    inbox,
    read,
    said,
    turns,
    says: (line) => read(line ? askedIn(inDoc, line) : GONE),
    write(words) {
      unfold(row, "10", cx);
      type(words, cx);
      unfold(row, "10", cx);
      redraw(inbox, cx);
    },
    picks(letter) {
      unfold(row, "10", cx);
      click(row(`choice-10-${letter}`), cx);
      redraw(inbox, cx);
      if (row(`choice-10-${letter}`)) unfold(row, "10", cx);
    },
    async press() {
      redraw(inbox, cx);
      const all = inbox.takes().flatMap(([, asks]) => asks);
      inbox.saysIt.set(null, inbox.saysOf(inbox.takes()));
      inbox.send(null, cx);
      redraw(inbox, cx);
      await settle();
      await settle();
      return [all.length, sent.length];
    },
  };
}
// What an answer picked or written on a doc's own page keeps of what it said there.
const docsRead = async (title = "Menu look", a = "three sections", b = "one list") =>
  (await loadMod("../shared/read-words.js")).readInDoc({
    title,
    options: [
      { letter: "a", label: a },
      { letter: "b", label: b },
    ],
  });
for (const [what, lines, goes] of [
  ["another question", [deletes], false],
  ["another question, which was worded again", [deletes, `should we ${deletes}`], false],
  ["another question, which was gone for a while", [deletes, null, deletes], false],
  ["another question while it was gone", [null, deletes], false],
  ["other choices", ["menu look (a, pick: one list / b: three sections)"], false],
  ["the same in other words", ["the menu look? (a, pick: three sections / b: one list)"], true],
])
  for (const inDoc of [false, true])
    test(`Send all ${goes ? "takes" : "leaves"} an answer whose line became ${what}, ${inDoc ? "with its doc" : "in no doc"}`, async () => {
      const { says, write, press, sent } = await allSent(inDoc);
      write("Yes, all of it");
      for (const line of lines) await says(line);
      assert.deepEqual(await press(), goes ? [1, 1] : [0, 0]);
      if (goes) return;
      // Answered again under the new words, it goes with the rest.
      write("Yes, but keep a copy");
      assert.deepEqual(await press(), [1, 1]);
      assert.match(sent[0][2], /^10: Yes, but keep a copy\n/);
    });
test("an answer that Send all leaves goes with its own Send, where you read the question", async () => {
  const more =
      "- 11. fonts: which font? (a, pick: serif / b: sans).\n- 12. icons: which icons? (a, pick: thin / b: bold).\n",
    { write, read, row, cx, inbox, sent } = await allSent(false);
  await read(askedIn(false, "menu look (a, pick: three sections / b: one list)") + more);
  write("Yes, all of it");
  click(row("recommend-all"), cx);
  redraw(inbox, cx);
  assert.equal(text(row("send-all")), "Send 3");
  await read(askedIn(false, deletes) + more);
  redraw(inbox, cx);
  assert.deepEqual([text(row("send-all")), row("send-all").tip], ["Send 2", "Sends 11A, 12A to HQ"]);
  click(row("send-all"), cx);
  await settle();
  await settle();
  redraw(inbox, cx);
  assert.deepEqual([sent.length, /Yes, all of it/.test(sent[0][2])], [1, false]);
  click(row("send-10"), cx);
  await settle();
  await settle();
  assert.match(sent[1][2], /^10: Yes, all of it/);
});
test("Send all leaves a yes whose line came back as the opposite, and takes one that only has a new number", async () => {
  const yes = (line) => `${line} (a, pick: yes / b: no)`,
    page = await allSent(true, yes("keep the old menu"), worded("yes", "no", "Keep the old menu"));
  page.picks("a");
  await page.says(null);
  await page.says(yes("delete the old menu"));
  assert.deepEqual(await page.press(), [0, 0]);
  for (const inDoc of [false, true]) {
    const { write, read, press } = await allSent(inDoc);
    write("Yes, all of it");
    await read(askedIn(inDoc, "menu look (a, pick: three sections / b: one list)", 12));
    assert.deepEqual(await press(), [1, 1], `${inDoc}`);
  }
});
test("Send all still leaves an old answer that something other than you changed", async () => {
  const named = worded("drop it", "one list", "Now that search is in it, delete the old menu?");
  const joins = async (page, answers = {}) => {
    Object.assign(host.state.shared, { ...named, "tc.docs.answers": answers });
    await page.read(askedIn(true, deletes));
  };
  const other = await allSent(false);
  other.picks("a");
  other.write("Yes, all of it");
  await other.says(deletes);
  await joins(other);
  assert.deepEqual(await other.press(), [0, 0], "its doc has another choice a");
  const noted = await allSent(false);
  noted.write("Yes, all of it");
  await noted.says(deletes);
  await joins(noted, {
    [asking().key]: {
      from: null,
      said: { k1: { pick: null, note: "from the doc", read: await docsRead() } },
    },
  });
  assert.deepEqual(await noted.press(), [0, 0], "its doc has a note of its own");
  const typed = await allSent(false);
  typed.picks("a");
  typed.write("Yes, all of it");
  await typed.says(deletes);
  const { groups } = typed.inbox.answers(),
    [{ title }] = groups[0].asks;
  typed.inbox.answering.hear(
    [
      {
        at: Date.now() + 5,
        typed: "t1",
        id: "10",
        key: "board-10",
        title,
        pick: "b",
        says: "one list",
        note: "",
        who: "nav-menu",
      },
    ],
    groups,
  );
  assert.deepEqual(await typed.press(), [0, 0], "it was answered in chat");
  const redone = await allSent(true);
  redone.picks("a");
  redone.write("Yes, all of it");
  await redone.says(deletes);
  redone.said({ pick: null });
  assert.deepEqual(await redone.press(), [0, 0], "its doc took the pick off");
});
test("Send all leaves what you were typing as another window read the line's new words first", async () => {
  const { Inbox } = await loadMod("tc-side/inbox.js");
  for (const early of ["", "Yes"])
    for (const late of [false, true]) {
      const { row, cx, files, inbox, press, says, sections } = await allSent(false),
        other = new Inbox(cx, true);
      await other.load(cx);
      unfold(row, "10", cx);
      if (early) {
        type(early, cx);
        inbox.own.keep();
      }
      if (!late) type("Yes, all of it", cx);
      files[BOARD] = askedIn(false, deletes);
      for (const typed = Date.now(); Date.now() === typed;) await settle(); // So what comes next is later.
      await other.load(cx);
      if (late) type("Yes, all of it", cx); // This window still has the old words up.
      assert.deepEqual(await press(), [0, 0], `${early} ${late}, before it reads them`);
      await says(deletes);
      assert.equal(sections.answering.answer(inbox.answers().groups[0].asks[0]).note, "Yes, all of it");
      assert.deepEqual(await press(), [0, 0], `${early} ${late}`);
    }
});
test("Send all leaves an old answer however long its line was gone", async (t) => {
  const now = Date.now;
  t.after(() => (Date.now = now));
  for (const inDoc of [false, true]) {
    let later = 0;
    Date.now = () => now() + later;
    const { write, says, read, press } = await allSent(inDoc);
    write("Yes, all of it");
    await says(deletes);
    await says(null);
    later = 25 * HOURS;
    await read(GONE.replace("yes", "yes, now"));
    await says(deletes);
    assert.deepEqual(await press(), [0, 0], `${inDoc}`);
  }
});
test("Send all never takes an answer from HQ's words to its doc's, or from its doc's to HQ's", async (t) => {
  const now = Date.now;
  t.after(() => (Date.now = now));
  let later = 0;
  Date.now = () => now() + later;
  const yes = (line) => `${line} (a, pick: yes / b: no)`,
    keeps = () => allSent(true, yes("delete the old menu"), worded("yes", "no", "Keep the old menu")),
    picked = { pick: "a", note: null, read: await docsRead() };
  // Its line goes, and the doc still asks, so the answer would go to the doc's session.
  const page = await keeps();
  page.picks("a");
  await page.says(null);
  assert.deepEqual(await page.press(), [0, 0], "a yes to HQ's words");
  const held = await keeps();
  held.write("Yes, and the icons too");
  await held.says(yes("rename the old menu"));
  await held.says(null);
  assert.deepEqual(await held.press(), [0, 0], "one that was held already");
  // What HQ first calls a doc's question asks what the doc does.
  const short = await allSent(true, "menu (a, pick: three sections / b: one list)");
  short.said(picked);
  assert.deepEqual(await short.press(), [1, 1]);
  // Once that had other words, it no longer does, however it comes back.
  const gone = await allSent(true);
  await gone.says(deletes);
  await gone.says(null);
  later += 25 * HOURS;
  await gone.read(GONE.replace("yes", "yes, now"));
  await gone.says(deletes);
  gone.said(picked);
  assert.deepEqual(await gone.press(), [0, 0], "it was gone for a day");
  const other = await allSent(true);
  await other.read(askedIn(true, deletes).replace("nav-menu", "fonts"));
  other.said(picked);
  assert.deepEqual(await other.press(), [0, 0], "it's another worker's");
});
test("Send all leaves an answer that's part to its doc's words and part to HQ's", async () => {
  const page = await allSent(false, "delete the old menu? (a, pick: three sections / b: one list)");
  page.write("Yes, delete it");
  Object.assign(host.state.shared, {
    ...worded("three sections", "one list", "Menu look"),
    "tc.docs.answers": {
      [asking().key]: {
        from: null,
        said: { k1: { pick: "a", note: null, read: await docsRead() } },
      },
    },
  });
  await page.read(askedIn(true, "menu look (a, pick: three sections / b: one list)"));
  assert.deepEqual(await page.press(), [0, 0]);
});
test("Send all leaves an answer whose doc became another question, whatever HQ's line says", async () => {
  const menu = "menu look (a, pick: three sections / b: one list)",
    turned = "Now that search is in it, delete the old menu?";
  // HQ's line first and the doc after it, and the other way around.
  for (const [first, then] of [
    ["line", "doc"],
    ["doc", "line"],
  ]) {
    const page = await allSent(true),
      turn = { line: () => page.says(deletes), doc: () => page.turns("k2", turned) };
    page.write("Yes, all of it");
    await turn[first]();
    assert.deepEqual(await page.press(), [0, 0], `the ${first} alone`);
    await turn[then]();
    assert.deepEqual(await page.press(), [0, 0], `the ${then} too`);
  }
  const both = await allSent(true);
  both.write("Yes, all of it");
  await both.says(deletes);
  both.said({ pick: "a", read: await docsRead() });
  both.turns("k2", turned);
  assert.deepEqual(await both.press(), [0, 0], "with a pick made in the doc before it turned");
  // HQ's line says it shorter, so only that was on screen.
  const short = await allSent(true, "menu (a, pick: three sections / b: one list)");
  short.write("Yes, all of it");
  short.turns("k2", turned);
  assert.deepEqual(await short.press(), [0, 0], "and HQ's line, in words of its own, doesn't");
  const typing = await allSent(true, "menu (a, pick: three sections / b: one list)");
  unfold(typing.row, "10", typing.cx);
  type("Yes, all of it", typing.cx);
  typing.turns("k2", turned);
  assert.deepEqual(await typing.press(), [0, 0], "while it was still being typed");
  const same = await allSent(true, "menu (a, pick: three sections / b: one list)");
  same.write("Yes, all of it");
  assert.deepEqual(await same.press(), [1, 1], "nor does the doc");
  const gone = await allSent(true);
  gone.write("Yes, all of it");
  gone.turns("k2", turned);
  await gone.says(null);
  assert.deepEqual(await gone.press(), [0, 0], "and HQ's line went");
  const swapped = await allSent(true);
  swapped.picks("a");
  swapped.write("Yes, all of it");
  swapped.turns("k2", "Menu look", "one list", "three sections");
  assert.deepEqual(await swapped.press(), [0, 0], "its a and b are swapped");
  const late = await allSent(true);
  late.tick();
  late.turns("k2", turned);
  late.said({ pick: "a", note: null, read: await docsRead(turned) }, "k2");
  assert.deepEqual(await late.press(), [0, 0], "picked in the doc, while HQ's line still asks what the doc did");
  await late.says(deletes);
  assert.deepEqual(await late.press(), [1, 1], "until HQ's line asks that too");
  // Another worker's line stood in for it, and was answered.
  const stood = await allSent(true);
  await stood.read(askedIn(true, deletes).replace("nav-menu", "fonts"));
  stood.write("Yes, delete it");
  await stood.says(menu);
  assert.deepEqual(await stood.press(), [0, 0], "the first line is back");
});
test("Send all leaves what you were typing as HQ's line went", async () => {
  const went = await allSent(
    true,
    "delete the old menu (a, pick: yes / b: no)",
    worded("yes", "no", "Keep the old menu"),
  );
  unfold(went.row, "10", went.cx);
  type("Yes, please do", went.cx);
  await went.says(null);
  assert.deepEqual(await went.press(), [0, 0], "typed to HQ's words, and only the doc asks now");
});
test("an answer picked in a doc goes with Send all while HQ's line asks what it did as you picked", async () => {
  const picked = { pick: "a", note: null, read: await docsRead() };
  const page = await allSent(true);
  page.said(picked);
  assert.deepEqual(await page.press(), [1, 1]);
  const turned = await allSent(true);
  await turned.says(deletes);
  turned.said(picked);
  assert.deepEqual(await turned.press(), [0, 0], "the doc still has the old words, so you saw only those");
  // Once HQ's line has the doc's words again, the doc has shown you what it asks.
  await turned.says("menu look? (a, pick: three sections / b: one list)");
  assert.deepEqual(await turned.press(), [1, 1]);
});
test("words typed stay through a new number, a reload while HQ rewords, and a line that was off the board for a while", async () => {
  const other = "## Needs you\n- 12. nav-menu: which menu, then? (a, pick: three sections / b: one list).\n",
    renumbered = plain.replace("- 10.", "- 12.");
  for (const [next, number] of [
    [renumbered, "12"],
    [other.replace("- 12.", "- 10."), "10"],
  ])
    for (const gone of [false, true]) {
      const files = { [BOARD]: plain },
        { row, cx, sections } = await answerHQ({ files });
      unfold(row, "10", cx);
      type("Two lists", cx);
      if (gone) {
        files[BOARD] = GONE;
        await sections.load(cx);
        redraw(sections.inbox, cx);
        assert.match(text(row("left-over-0")), /Two lists/);
      }
      files[BOARD] = next;
      await sections.load(cx);
      redraw(sections.inbox, cx);
      const { groups, left } = sections.inbox.answers(),
        ask = groups[0].asks.find(({ id }) => id === number);
      assert.deepEqual([sections.answering.answer(ask).note, left], ["Two lists", []], `${number} ${gone}`);
    }
  const files = { [BOARD]: plain },
    page = await answerHQ({ files });
  unfold(page.row, "10", page.cx);
  type("Two li", page.cx);
  const Inbox = await startedOver("reworded"),
    inbox = new Inbox(page.cx, true);
  files[BOARD] = other.replace("- 12.", "- 10.");
  await inbox.load(page.cx);
  inbox.write(page.cx);
  redraw(inbox, page.cx);
  const [ask] = inbox.answers().groups[0].asks;
  assert.deepEqual([inbox.answering.answer(ask).note, inbox.answers().left], ["Two li", []]);
});
test("words whose question is gone can be copied, or sent to HQ with what they were about, and stay if that fails", async () => {
  const files = { [BOARD]: plain };
  let fails = true;
  const sent = [],
    { row, cx, sections } = await open({
      files,
      hc: async (args) => {
        sent.push(args);
        return fails
          ? { code: 1, stdout: "", stderr: '{"error":{"kind":"blocked"}}' }
          : { code: 0, stdout: "", stderr: "" };
      },
    });
  unfold(row, "10", cx);
  type("Two lists", cx);
  files[BOARD] = GONE;
  await sections.load(cx);
  redraw(sections.inbox, cx);
  const copied = [];
  click(row("copy-left-0"), { ...cx, write_to_clipboard: (words) => copied.push(words) });
  assert.deepEqual([copied, Boolean(row("left-over-0"))], [["Two lists"], true]);
  click(row("send-left-0"), cx);
  await settle();
  await settle();
  assert.match(text(row("left-over-0")), /Couldn't send to HQ: .*prompt.*Two lists/);
  fails = false;
  click(row("send-left-0"), cx);
  await settle();
  await settle();
  assert.equal(
    sent.at(-1)[2],
    'On question 10, "Menu look", which isn\'t asked any more: Two lists\n\nAnswered in the sidebar.',
  );
  assert.equal(row("left-over-0"), null);
});
const pending = async (files) => {
  const sent = [],
    ends = [],
    page = await open({ files, hc: (args) => (sent.push(args[2]), new Promise((resolve) => ends.push(resolve))) });
  return {
    ...page,
    sent,
    arrive: async () => {
      ends.shift()({ code: 0, stdout: "", stderr: "" });
      for (let i = 0; i < 4; i++) await settle();
    },
  };
};
test("as one worker's numbers move, each answer goes with its own words, to one line, and is sent once", async () => {
  for (const [after, now] of [
    [
      [`10. ${FONT_LINE}`, `11. ${SIZE_LINE}`],
      ["10 font words", "11 size words"],
    ],
    [
      [`10. ${SIZE_LINE}`, `11. ${MENU_LINE}`, `12. ${FONT_LINE}`],
      ["10 size words", "11", "12 font words"],
    ],
    [
      [`11. ${REWORDED}`, `12. ${SIZE_LINE}`, `13. ${FONT_LINE}`],
      ["11", "12 size words", "13 font words"],
    ],
  ]) {
    const files = { [BOARD]: lines(`10. ${MENU_LINE}`, `11. ${FONT_LINE}`, `12. ${SIZE_LINE}`) },
      page = await answerHQ({ files });
    wrote(page, "11", "font words");
    wrote(page, "12", "size words");
    files[BOARD] = lines(...after);
    await page.sections.load(page.cx);
    assert.deepEqual(says(page), [now, []]);
    click(page.row("send-all"), page.cx);
    await settle();
    assert.deepEqual(
      page.sent.map((args) => args[2].match(/font words|size words/g).sort()),
      [["font words", "size words"]],
    );
  }
});
test("an answer on its way as HQ rewords its question isn't one to send again, nor is one that may have arrived", async () => {
  for (const write of [true, false]) {
    const files = { [BOARD]: lines(`10. ${MENU_LINE}`) },
      page = await pending(files),
      { row, cx, sections, sent, arrive } = page;
    unfold(row, "10", cx);
    if (write) type("menu words", cx);
    else click(row("choice-10-a"), cx);
    click(row("send-10"), cx);
    await settle();
    files[BOARD] = lines(`10. ${REWORDED}`);
    await sections.load(cx);
    assert.deepEqual(says(page), [["10"], []]);
    await arrive();
    assert.deepEqual([says(page), row("send-10"), row("send-all"), sent.length], [[["10"], []], null, null, 1]);
  }
  const files = { [BOARD]: lines(`10. ${MENU_LINE}`) },
    { row, cx } = await pending(files);
  unfold(row, "10", cx);
  type("menu words", cx);
  click(row("send-10"), cx);
  await settle();
  const Inbox = await startedOver("maybe"),
    inbox = new Inbox(cx, true);
  await inbox.load(cx);
  const kept = host.state.shared["tc.side.answers"];
  host.state.shared["tc.side.answers"] = { ...kept, sending: { hq: Date.now() - 60_000 } };
  for (let i = 0; i < 2; i++) inbox.answering.resume(cx);
  await settle();
  files[BOARD] = lines(`10. ${REWORDED}`);
  await inbox.load(cx);
  redraw(inbox, cx);
  const [one] = inbox.answers().left,
    el = inbox.leftOver(theme(), one, 0);
  assert.deepEqual([one.why, find(el, "send-left-0"), Boolean(find(el, "copy-left-0"))], ["maybe", null, true]);
});
test("words that went from a reworded question aren't back to send when HQ takes its old words again", async () => {
  const files = { [BOARD]: lines(`10. ${MENU_LINE}`) },
    page = await pending(files),
    { row, cx, sections, sent, arrive } = page,
    { answering } = sections,
    [was] = answering.now()[0].asks;
  wrote(page, "10", "menu words");
  files[BOARD] = lines(`10. ${MENU_LINE.replace("menu look", "the menu look")}`);
  await sections.load(cx);
  answering.keep(was, { note: "menu words", asked: { id: "10", of: "Menu look" } }); // From a box that still showed the old ones.
  redraw(sections.inbox, cx);
  unfold(row, "10", cx);
  click(row("send-10"), cx);
  await settle();
  await arrive();
  files[BOARD] = lines(`10. ${MENU_LINE}`);
  await sections.load(cx);
  redraw(sections.inbox, cx);
  assert.deepEqual([Boolean(row("send-10")), Boolean(row("send-all")), sent.length], [false, false, 1]);
  assert.ok(answering.answer(answering.now()[0].asks[0]).sent);
});
test("words sent from a row whose question is gone aren't offered again, by a reload or by the question coming back", async () => {
  const files = { [BOARD]: lines(`10. ${MENU_LINE}`) },
    page = await pending(files),
    { row, cx, sections, arrive } = page;
  wrote(page, "10", "menu words");
  files[BOARD] = GONE;
  await sections.load(cx);
  redraw(sections.inbox, cx);
  click(row("send-left-0"), cx);
  await settle();
  const Inbox = await startedOver("left"),
    inbox = new Inbox(cx, true);
  await inbox.load(cx);
  redraw(inbox, cx);
  const el = inbox.leftOver(theme(), inbox.answers().left[0], 0);
  assert.match(text(el), /Still on its way to HQmenu words$/);
  const { answering } = inbox;
  answering.leavingOf = () => ({ to: { name: "nav-flicker", address: "t9" }, at: Date.now() });
  const program = { name: "Claude Code", agent: true, icon: "icons/claude.svg" };
  host.state.terminals = [
    ...host.state.terminals,
    { address: "t9", name: "nav-flicker", state: "live", program, labels: {} },
  ];
  const its = inbox.leftOver(theme(), inbox.answers().left[0], 0);
  delete answering.leavingOf;
  assert.match(text(its), /to Nav flicker/);
  assert.ok(find(its, "left-over-0-session"), "whose name is pressed to go there");
  files[BOARD] = lines(`10. ${MENU_LINE}`);
  await sections.load(cx);
  assert.deepEqual(says(page)[0], ["10"], "not in its box while they're on their way");
  await arrive();
  assert.deepEqual(says(page), [["10"], []]);
});
test("words on a question that's in a doc too go with HQ's line under another number or other choices, and leave the doc", async () => {
  const inDoc = "In ~/.claude/plans/picks.md";
  for (const [next, pick] of [
    [`12. ${MENU_LINE}. ${inDoc}`, "a"],
    ["10. nav: how should it open (a, pick: side / b: full). In ~/.claude/plans/picks.md", null],
    [`10. ${REWORDED}. ${inDoc}`, "a"],
  ]) {
    const files = { [BOARD]: lines(`10. ${MENU_LINE}. ${inDoc}`), [PICKS]: "# Picks" },
      options = [
        { letter: "a", label: "x one", why: "", recommended: true },
        { letter: "b", label: "y one", why: "", recommended: false },
      ],
      page = await answerHQ({
        files,
        shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": docWith([{ ...LOOK, options }]) },
      }),
      { row, cx, sections } = page;
    unfold(row, "10", cx);
    click(row("choice-10-a"), cx);
    type("menu words", cx);
    unfold(row, "10", cx);
    files[BOARD] = lines(next);
    await sections.load(cx);
    assert.deepEqual(says(page), [[`${next.slice(0, 2)} menu words`], []], next);
    sections.answering.link(sections.inbox.answers().groups); // As its next tick does.
    assert.deepEqual(says(page), [[`${next.slice(0, 2)} menu words`], []], next);
    const [ask] = sections.inbox.answers().groups[0].asks;
    assert.equal(sections.answering.answer(ask).pick ?? null, pick, next);
    const inIt = Object.values(host.state.shared["tc.docs.answers"]).flatMap(({ said }) => Object.values(said));
    assert.equal(inIt.filter(({ note }) => note === "menu words").length, ask.doc ? 1 : 0, next);
  }
});
const NEARLY = "nav: menu look? (a, pick: x one / b: y one)",
  WIDER = "nav: menu look (a, pick: x one / b: y one / c: z)";
test("an answer on its way stays out through two rewordings, and one that may have arrived keeps saying so", async () => {
  for (const first of [NEARLY, WIDER]) {
    const files = { [BOARD]: lines(`10. ${MENU_LINE}`) },
      page = await pending(files),
      { row, cx, sent, arrive } = page;
    unfold(row, "10", cx);
    type("menu words", cx);
    click(row("send-10"), cx);
    await settle();
    await turn(page, files, lines(`10. ${first}`));
    await turn(page, files, lines(`10. ${REWORDED}`));
    await arrive();
    page.tick();
    assert.deepEqual([says(page), row("send-10"), sent.length], [[["10"], []], null, 1], first);
  }
  for (const [first, second] of [
    [NEARLY, REWORDED],
    [WIDER, REWORDED],
  ]) {
    const files = { [BOARD]: lines(`10. ${MENU_LINE}`) },
      { row, cx } = await pending(files);
    unfold(row, "10", cx);
    type("menu words", cx);
    click(row("send-10"), cx);
    await settle();
    const Inbox = await startedOver(`twice-${first.length}`),
      inbox = new Inbox(cx, true);
    await inbox.load(cx);
    host.state.shared["tc.side.answers"] = {
      ...host.state.shared["tc.side.answers"],
      sending: { hq: Date.now() - 60_000 },
    };
    for (let i = 0; i < 2; i++) inbox.answering.resume(cx);
    await settle();
    files[BOARD] = lines(`10. ${first}`);
    await inbox.load(cx);
    redraw(inbox, cx);
    assert.match(text({ children: inbox.rows(theme(), 362) }), /HQ may have this already/, first);
    files[BOARD] = lines(`10. ${second}`);
    await inbox.load(cx);
    redraw(inbox, cx);
    assert.deepEqual(
      inbox.answers().left.map(({ why }) => why),
      ["maybe"],
      first,
    );
  }
});
test("the box you type in stays open when another window reads the reworded question first", async () => {
  const files = { [BOARD]: lines(`10. ${MENU_LINE}`) },
    page = await answerHQ({ files }),
    { Inbox } = await loadMod("tc-side/inbox.js"),
    other = new Inbox(page.cx, true);
  await other.load(page.cx);
  unfold(page.row, "10", page.cx);
  type("menu wo", page.cx);
  files[BOARD] = lines(`10. ${REWORDED}`);
  await other.load(page.cx);
  await turn(page, files, files[BOARD]);
  assert.deepEqual(
    [says(page), ownBox().value(), Boolean(page.row("own-10"))],
    [[["10 menu wo"], []], "menu wo", true],
  );
});
test("a question that comes back in its old words doesn't share its answer with the one that had its number", async () => {
  const files = { [BOARD]: lines(`10. ${MENU_LINE}`) },
    page = await answerHQ({ files });
  await turn(page, files, lines(`10. ${FONT_LINE}`));
  await turn(page, files, lines(`12. ${FONT_LINE}`, `10. ${MENU_LINE}`));
  wrote(page, "10", "menu words");
  await turn(page, files, lines(`12. ${FONT_LINE}`, `10. ${REWORDED}`));
  page.tick();
  assert.deepEqual(says(page), [["12", "10 menu words"], []]);
});
test("words that went elsewhere leave the doc with what it had been sent, or with none", async () => {
  const options = [
      { letter: "a", label: "x one", why: "", recommended: true },
      { letter: "b", label: "y one", why: "", recommended: false },
    ],
    asked = docWith([{ ...LOOK, options }]),
    line = `${MENU_LINE}. In ~/.claude/plans/picks.md`,
    inDoc = () =>
      Object.values(host.state.shared["tc.docs.answers"])
        .flatMap(({ said }) => Object.values(said))
        .map(({ pick, note, sent }) => [pick, note ?? null, Boolean(sent)]);
  const joined = async () => {
    const files = { [BOARD]: lines(`10. ${line}`), [PICKS]: "# Picks" };
    return {
      files,
      page: await answerHQ({ files, shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": asked } }),
    };
  };
  {
    const { files, page } = await joined();
    wrote(page, "10", "menu words");
    host.state.shared["tc.docs.questions"] = [];
    await turn(page, files, GONE);
    click(page.row("send-left-0"), page.cx);
    for (let i = 0; i < 4; i++) await settle();
    assert.deepEqual([inDoc(), host.state.shared["tc.side.answers"].sending], [[[null, null, false]], {}]);
    host.state.shared["tc.docs.questions"] = asked;
    await turn(page, files, lines(`10. ${line}`));
    page.tick();
    assert.deepEqual([says(page), page.row("send-10"), page.sent.length], [[["10"], []], null, 1]);
  }
  for (const next of [
    `12. ${line}`,
    "10. nav: how should it open (a, pick: side / b: full). In ~/.claude/plans/picks.md",
  ]) {
    const { files, page } = await joined();
    unfold(page.row, "10", page.cx);
    click(page.row("choice-10-b"), page.cx);
    click(page.row("send-10"), page.cx);
    for (let i = 0; i < 4; i++) await settle();
    reopen("10", page.cx);
    page.sections.inbox.write(page.cx);
    type("more", page.cx);
    page.sections.inbox.own.keep();
    await turn(page, files, lines(next));
    page.tick();
    assert.deepEqual([says(page)[0], inDoc()], [[`${next.slice(0, 2)} more`], [["b", null, true]]], next);
  }
});
const WAY_IN = "nav: which way in (a, pick: tabs / b: rail)";
test("a new answer to a reworded question isn't taken for the one that may have arrived", async () => {
  for (const kind of ["pick", "words"]) {
    const files = { [BOARD]: lines(`10. ${MENU_LINE}`) },
      { row, cx } = await pending(files);
    unfold(row, "10", cx);
    if (kind === "pick") click(row("choice-10-a"), cx);
    else type("menu words", cx);
    click(row("send-10"), cx);
    await settle();
    const Inbox = await startedOver(`new-${kind}`),
      inbox = new Inbox(cx, true);
    await inbox.load(cx);
    host.state.shared["tc.side.answers"] = {
      ...host.state.shared["tc.side.answers"],
      sending: { hq: Date.now() - 60_000 },
    };
    for (let i = 0; i < 2; i++) inbox.answering.resume(cx);
    await settle();
    const turned = async (line) => {
      files[BOARD] = lines(`10. ${line}`);
      await inbox.load(cx);
      redraw(inbox, cx);
      const [group] = inbox.answers().groups,
        { pick = null, note = null } = inbox.answering.answer(group.asks[0]);
      return { group, has: pick ?? note };
    };
    const { group, has } = await turned(WAY_IN);
    assert.equal(has, null);
    if (kind === "pick") inbox.answering.pick(group, group.asks[0], "a");
    else inbox.answering.note(group.asks[0], "quite new");
    assert.equal(inbox.answering.failure(group, group.asks[0]), null, kind);
    const next = await turned("nav: which way in, then (a, pick: tabs / b: home)");
    assert.equal(next.has, kind === "pick" ? "a" : "quite new");
  }
});
// Whether an older send may have arrived was asked of the answer with the pick that's only pressed, which asks that again (2026-12-25).
for (const [how, line] of [
  ["reworded", "nav: which menu do you want (a, pick: x one / b: full / c: none)"],
  ["given its number", "nav: how wide should the page be (a, pick: 900 wide / b: 1200 wide / c: full)"],
])
  test(`a changed answer still draws with a pick just pressed, where one sent to the question that was ${how} may have arrived`, async () => {
    const files = { [BOARD]: lines(`10. ${MENU_LINE}`, "11. nav: the other one (a, pick: q / b: r)") },
      { row, cx } = await pending(files);
    unfold(row, "10", cx);
    click(row("choice-10-a"), cx);
    click(row("send-10"), cx);
    await settle();
    const Inbox = await startedOver(`loop-${how}`),
      inbox = new Inbox(cx, true),
      { answering } = inbox;
    await inbox.load(cx);
    host.state.shared["tc.side.answers"] = {
      ...host.state.shared["tc.side.answers"],
      sending: { hq: Date.now() - 60_000 },
    };
    for (let i = 0; i < 2; i++) answering.resume(cx);
    await settle();
    assert.equal(host.state.shared["tc.side.answers"].lost.length, 1);
    files[BOARD] = lines(`10. ${line}`, "11. nav: the other one (a, pick: q / b: r)");
    await inbox.load(cx);
    host.state.hc = async () => ({ code: 0, stdout: "", stderr: "" });
    const now = (id) => {
      for (const group of inbox.answers().groups)
        for (const ask of group.asks) if (ask.id === id) return { group, ask };
    };
    const press = (id, letter) => answering.press([{ ...now(id), letter }], cx);
    cx.timer.after = () => {}; // So what's pressed is only pressed until `keepAll`.
    press("10", "b");
    answering.keepAll();
    await answering.release(answering.hold([[now("10").group, [now("10").ask]]]), cx);
    assert.ok(answering.answer(now("10").ask).sent, "it went");
    press("10", "c");
    answering.keepAll();
    press("10", "a");
    assert.equal(answering.answer(now("10").ask).pick, "a");
    redraw(inbox, cx);
    press("11", "b");
    assert.equal(answering.answer(now("11").ask).pick, "b", "and another one can be answered");
  });
test("one row that can't be drawn says so in its place, and a pick that can't be worked out is left out, so the others still show", async (t) => {
  const said = t.mock.method(console, "error", () => {}),
    { row, cx, sections } = await pending({
      [BOARD]: lines("10. nav: one (a, pick: x / b: y)", "11. nav: two (a, pick: q / b: r)"),
    }),
    { inbox } = sections,
    { question } = inbox;
  inbox.question = function (t, group, ask, ...rest) {
    if (ask.id === "10") throw new Error("broken");
    return question.call(this, t, group, ask, ...rest);
  };
  for (let i = 0; i < 3; i++) redraw(inbox, cx);
  assert.match(text(row("cant-show-10")), /^Question 10 couldn't be shown here\. It still waits for you\.$/);
  assert.ok(row("question-row-11"));
  assert.equal(said.mock.callCount(), 1, "said once in the log, not at each draw");
  // Send for all and Use recommended take only what you can see.
  const keyOf = (id) => inbox.inSight.has(`question ${id}`);
  assert.deepEqual([keyOf("10"), keyOf("11")], [false, true]);
  delete inbox.question;
  for (let i = 0; i < 2; i++) redraw(inbox, cx);
  assert.deepEqual([keyOf("10"), row("cant-show-10")], [true, null]);

  const { answering } = inbox,
    [group] = inbox.answers().groups,
    { picked } = answering;
  answering.press([{ group, ask: group.asks[0], letter: "b" }], cx);
  answering.picked = () => {
    throw new Error("broken");
  };
  assert.equal(answering.answer(group.asks[0]).pick ?? null, null);
  redraw(inbox, cx);
  assert.ok(row("question-row-10") && row("question-row-11"));
  answering.picked = picked;
});
test("words that didn't go say so on the reworded question, and stop once they went", async () => {
  const files = { [BOARD]: lines(`10. ${MENU_LINE}`) },
    ends = [],
    page = await open({ files, hc: () => new Promise((resolve) => ends.push(resolve)) }),
    { row, cx, sections } = page;
  const end = async (code) => {
    ends.shift()({ code, stdout: "", stderr: code ? "down" : "" });
    for (let i = 0; i < 4; i++) await settle();
    page.tick();
    redraw(sections.inbox, cx);
  };
  const told = () => {
    const { groups, missed } = sections.inbox.answers();
    return [groups[0] ? sections.answering.failure(groups[0], groups[0].asks[0]) : null, missed];
  };
  unfold(row, "10", cx);
  type("menu words", cx);
  click(row("send-10"), cx);
  await settle();
  await turn(page, files, lines(`10. ${WAY_IN}`));
  await end(1);
  assert.deepEqual(told(), ["Couldn't send to HQ: down. Your answer is still here.", []]);
  click(row("send-10"), cx);
  await settle();
  await end(0);
  assert.deepEqual(told(), [null, []]);
});
test("what you typed after a pause goes on in its box, whichever window reads the reworded question first", async () => {
  for (const [kept, now] of [
    ["menu wo", "menu words"],
    ["menu words", "my menu words"],
    ["menu words", "menu words too"],
  ])
    for (const first of ["other", "other, and it rests before mine", "mine"]) {
      const files = { [BOARD]: lines(`10. ${MENU_LINE}`) },
        page = await answerHQ({ files }),
        { Inbox } = await loadMod("tc-side/inbox.js"),
        other = new Inbox(page.cx, true);
      await other.load(page.cx);
      unfold(page.row, "10", page.cx);
      type(kept, page.cx);
      page.sections.inbox.own.keep();
      type(now, page.cx);
      files[BOARD] = lines(`10. ${REWORDED}`);
      if (first !== "mine") await other.load(page.cx);
      if (first.includes("rests")) page.sections.inbox.own.keep(false);
      await page.sections.load(page.cx);
      if (first === "mine") await other.load(page.cx);
      assert.deepEqual([says(page), ownBox().value()], [[[`10 ${now}`], []], now], first);
    }
});

test("your box keeps its words while only another window knows the question was reworded, and what you do there counts", async () => {
  for (const [then, now] of [
    [null, "menu words"],
    ["menu words too", "menu words too"],
    ["", ""],
  ]) {
    const files = { [BOARD]: lines(`10. ${MENU_LINE}`) },
      page = await answerHQ({ files }),
      { inbox } = page.sections,
      { Inbox } = await loadMod("tc-side/inbox.js"),
      other = new Inbox(page.cx, true),
      rests = () => {
        if (inbox.own.typed) inbox.own.typed = inbox.own.since = 1;
        inbox.tick(page.cx);
        other.tick(page.cx);
        other.fromHome(page.cx);
        for (const one of [other, inbox]) redraw(one, page.cx);
      };
    await other.load(page.cx);
    unfold(page.row, "10", page.cx);
    type("menu words", page.cx);
    files[BOARD] = lines(`10. ${REWORDED}`);
    await other.load(page.cx);
    for (let i = 0; i < 3; i++) {
      rests();
      assert.equal(ownBox().value(), "menu words");
    }
    if (then !== null) type(then, page.cx);
    for (let i = 0; i < 3; i++) {
      rests();
      assert.equal(ownBox().value(), now);
    }
    await page.sections.load(page.cx);
    for (let i = 0; i < 3; i++) rests();
    assert.deepEqual([says(page), ownBox().value()], [[[`10 ${now}`.trim()], []], now]);
  }
});
test("only the words that went leave a doc's answer, and a pick that didn't go stays", async () => {
  const options = [
      { letter: "a", label: "x one", why: "", recommended: true },
      { letter: "b", label: "y one", why: "", recommended: false },
    ],
    line = `${MENU_LINE}. In ~/.claude/plans/picks.md`,
    others = [2, 3, 4, 5].map((n) => ({ ...LOOK, options, id: String(n), key: `q${n}`, title: `Q ${n}` }));
  for (const how of ["sent", "moved"]) {
    const files = { [BOARD]: lines(`10. ${line}`), [PICKS]: "# Picks" },
      page = await answerHQ({
        files,
        shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": docWith([{ ...LOOK, options }, ...others]) },
      });
    unfold(page.row, "10", page.cx);
    click(page.row("choice-10-b"), page.cx);
    type("menu words", page.cx);
    unfold(page.row, "10", page.cx);
    await turn(page, files, GONE);
    const all = host.state.shared["tc.docs.answers"],
      [[doc, { said }]] = Object.entries(all),
      [key] = Object.keys(said);
    host.state.shared["tc.docs.answers"] = {
      ...all,
      [doc]: { ...all[doc], said: { [key]: { ...said[key], note: "menu words\nand a second line" } } },
    };
    redraw(page.sections.inbox, page.cx);
    if (how === "sent") click(page.row("send-left-0"), page.cx);
    else await turn(page, files, lines(`12. ${line}`));
    for (let i = 0; i < 4; i++) await settle();
    page.tick();
    const { pick, note, sent } = host.state.shared["tc.docs.answers"][doc].said[key];
    assert.deepEqual([pick, note, sent], [how === "sent" ? "b" : null, "and a second line", null], how);
  }
});
test("a yes stays with what it was to, and the words beside it go on", async () => {
  const files = { [BOARD]: lines("10. nav: save the rule (a, pick: yes / b: no)") },
    page = await answerHQ({ files });
  unfold(page.row, "10", page.cx);
  click(page.row("choice-10-a"), page.cx);
  type("if it's short", page.cx);
  unfold(page.row, "10", page.cx);
  await turn(page, files, lines("10. nav: delete the backups (a, pick: yes / b: no)"));
  page.tick();
  const [ask] = page.sections.inbox.answers().groups[0].asks;
  assert.deepEqual([page.sections.answering.answer(ask).pick ?? null, says(page)[0]], [null, ["10 if it's short"]]);
});
for (const [what, now] of [
  ["is taken off", GONE],
  ["gets another choice", plain.replace("one list)", "one list / c: neither)")],
])
  test(`words on their way are never called unsent, or sent again, when their line ${what} meanwhile`, async () => {
    const files = { [BOARD]: plain },
      { row, cx, sections, sent, ends } = await held(files);
    unfold(row, "10", cx);
    type("Two lists", cx);
    enter(cx);
    await settle();
    files[BOARD] = now;
    await sections.load(cx);
    redraw(sections.inbox, cx);
    assert.equal(row("left-over-0"), null, "while it's sending");
    ends[0]();
    await settle();
    await settle();
    redraw(sections.inbox, cx);
    assert.deepEqual([row("left-over-0"), row("send-10"), sent.length], [null, null, 1]);
    files[BOARD] = plain;
    await sections.load(cx);
    redraw(sections.inbox, cx);
    assert.doesNotMatch(
      text(row("question-10") ?? row("question-9") ?? { children: [] }),
      /Two lists/,
      "nor when it's back",
    );
  });
test("words on a doc's question stay over the list once nothing asks it, with HQ and without, and go back to it", async () => {
  const doc = asking(),
    { row, cx, sections } = await answerHQ({
      terminals: [],
      files: {},
      shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] },
    }),
    id = `${PICKS}-k1`;
  unfold(row, id, cx);
  type("Neither", cx);
  sections.inbox.own.keep();
  host.state.shared["tc.docs.questions"] = [];
  redraw(sections.inbox, cx);
  assert.match(text(row("left-over-0")), /^Where does sign-in go\?\s*No longer asked, never sent\s*NeitherCopy$/);
  host.state.shared["tc.docs.questions"] = [doc];
  redraw(sections.inbox, cx);
  assert.equal(row("left-over-0"), null);

  const files = { [BOARD]: board, [PICKS]: "# Picks" },
    hqs = await answerHQ({ files, shared: { "tc.docs.needs": [], "tc.docs.questions": docWith([LOOK]) } });
  unfold(hqs.row, "10", hqs.cx);
  type("Two lists", hqs.cx);
  hqs.sections.inbox.own.keep();
  files[BOARD] = GONE;
  host.state.shared["tc.docs.questions"] = [];
  await hqs.sections.load(hqs.cx);
  redraw(hqs.sections.inbox, hqs.cx);
  assert.match(text(hqs.row("left-over-0")), /Two listsSend to HQCopy$/);
});
test("words left over aren't offered to a session whose agent has quit, since its shell would run them", async () => {
  const doc = asking(),
    nav = { address: doc.to.address, state: "live", program: claude, agent: "claude-code" },
    { row, cx, sections } = await answerHQ({
      terminals: [nav],
      files: {},
      shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] },
    });
  unfold(row, `${PICKS}-k1`, cx);
  type("don't run `git push` yet", cx);
  sections.inbox.own.keep();
  host.state.shared["tc.docs.questions"] = [{ ...doc, questions: [] }];
  redraw(sections.inbox, cx);
  assert.ok(row("send-left-0"), "while it runs");
  host.state.terminals = [{ ...nav, program: { name: "bash", shell: true, agent: false } }];
  redraw(sections.inbox, cx);
  assert.equal(row("send-left-0"), null);
  assert.match(text(row("left-over-0")), /git push.*Copy$/);
});
test("words that went from their doc's page aren't called unsent", async () => {
  const doc = asking(),
    { row, cx, sections } = await answerHQ({
      terminals: [],
      files: {},
      shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] },
    });
  unfold(row, `${PICKS}-k1`, cx);
  type("Neither", cx);
  sections.inbox.own.keep();
  const kept = host.state.shared["tc.docs.answers"][doc.key];
  Object.assign(host.state.shared, {
    "tc.docs.questions": [],
    "tc.docs.answers": { [doc.key]: { ...kept, said: { k1: { ...kept.said.k1, sent: Date.now() } } } },
  });
  redraw(sections.inbox, cx);
  assert.deepEqual([row("left-over-0"), sections.inbox.answers().missed], [null, []]);
});
test("words kept here and a note its doc turns out to have are both there", async () => {
  const { row, cx, sections } = await answerHQ();
  unfold(row, "10", cx);
  type("my own words", cx);
  sections.inbox.own.keep();
  redraw(sections.inbox, cx);
  const [doc] = docWith([LOOK]);
  Object.assign(host.state.shared, {
    "tc.docs.questions": [doc],
    "tc.docs.answers": { [doc.key]: { said: { k10: { pick: null, note: "from the doc" } } } },
  });
  redraw(sections.inbox, cx);
  sections.inbox.answering.link(sections.inbox.answers().groups);
  redraw(sections.inbox, cx);
  assert.equal(ownBox().value(), "from the doc\nmy own words");
});
test("a doc's question reworded while you type keeps its box open, with the newest words", async () => {
  const doc = asking(),
    { row, cx, sections } = await answerHQ({
      terminals: [],
      files: {},
      shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] },
    });
  unfold(row, `${PICKS}-k1`, cx);
  type("Neither", cx);
  sections.inbox.own.keep();
  type("Neither, ask again", cx);
  const kept = host.state.shared["tc.docs.answers"][doc.key];
  Object.assign(host.state.shared, {
    "tc.docs.answers": { [doc.key]: { ...kept, said: { k2: kept.said.k1 } } },
    "tc.docs.questions": docWith([{ ...doc.questions[0], key: "k2", title: "Where does the sign-in go?" }]),
  });
  redraw(sections.inbox, cx);
  assert.deepEqual([Boolean(row(`own-${PICKS}-k2`)), ownBox().value()], [true, "Neither, ask again"]);
  sections.inbox.own.keep();
  assert.equal(host.state.shared["tc.docs.answers"][doc.key].said.k2.note, "Neither, ask again");
});
test("the box stays open when HQ gives a question its doc has too another choice", async () => {
  const files = { [BOARD]: board, [PICKS]: "# Picks" },
    { row, cx, sections } = await answerHQ({
      files,
      shared: { "tc.docs.needs": [], "tc.docs.questions": docWith([LOOK]) },
    });
  unfold(row, "10", cx);
  type("Two lists", cx);
  redraw(sections.inbox, cx);
  files[BOARD] = board.replace("b: one list)", "b: one list / c: neither)");
  await sections.load(cx);
  redraw(sections.inbox, cx);
  assert.deepEqual([Boolean(row("own-10")), ownBox().value()], [true, "Two lists"]);
});
test("words over the list go back to their question when it's asked again in other words, or in a doc", async () => {
  for (const again of [
    plain.replace("menu look (", "the menu look? ("),
    plain.replace("list).", "list). In ~/.claude/plans/picks.md."),
  ]) {
    const files = { [BOARD]: plain, [PICKS]: "# Picks" },
      { row, cx, sections } = await answerHQ({ files });
    unfold(row, "10", cx);
    type("Two lists", cx);
    unfold(row, "10", cx);
    files[BOARD] = GONE;
    await sections.load(cx);
    redraw(sections.inbox, cx);
    assert.ok(row("left-over-0"));
    files[BOARD] = again;
    await sections.load(cx);
    redraw(sections.inbox, cx);
    assert.equal(row("left-over-0"), null);
    assert.match(text(row("question-10")), /Your note: Two lists/);
  }
});
test("what you wrote before HQ closed and what you type in its doc's row as HQ is back are both kept", async () => {
  const files = { [BOARD]: plain, [PICKS]: "# Picks" },
    { row, cx, sections } = await answerHQ({ files, shared: { "tc.docs.needs": [], "tc.docs.questions": [] } });
  unfold(row, "10", cx);
  type("Two lists", cx);
  sections.inbox.own.keep();
  host.state.terminals = [{ address: "t5", name: "fix-sign-in", state: "live", program: claude }];
  host.state.shared["tc.docs.questions"] = docWith([LOOK]);
  files[BOARD] = plain.replace("one list).", "one list). In ~/.claude/plans/picks.md.");
  await sections.load(cx);
  redraw(sections.inbox, cx);
  unfold(row, `${PICKS}-k10`, cx);
  type("And no icons", cx);
  host.state.terminals = [hq, ...host.state.terminals];
  await sections.load(cx);
  redraw(sections.inbox, cx);
  sections.inbox.own.keep();
  redraw(sections.inbox, cx);
  const [ask] = sections.inbox
    .answers()
    .groups.flatMap(({ asks }) => asks)
    .filter(({ id }) => id === "10");
  assert.equal(sections.answering.answer(ask).note, "Two lists\nAnd no icons");
  assert.equal(ownBox().value(), "Two lists\nAnd no icons");
});
test("words wait in sight while HQ is closed, and a letter typed as their line goes is among them", async () => {
  const files = { [BOARD]: plain },
    { row, cx, sections } = await answerHQ({ files });
  unfold(row, "10", cx);
  type("Two list", cx);
  sections.inbox.own.keep();
  type("Two lists", cx);
  host.state.terminals = [{ address: "t9", state: "live", program: claude }];
  redraw(sections.inbox, cx);
  assert.match(text(row("left-over-0")), /Not sent\. It waits for HQ to run again\.\s*Two listsCopy$/);
  host.state.terminals = [hq];
  redraw(sections.inbox, cx);
  assert.equal(row("left-over-0"), null);
  assert.deepEqual([Boolean(row("own-10")), ownBox().value()], [true, "Two lists"], "open as it was");
  type("Two lists.", cx);
  files[BOARD] = GONE;
  await sections.load(cx);
  type("Two lists. Yes", cx);
  redraw(sections.inbox, cx);
  assert.match(text(row("left-over-0")), /Two lists\. YesSend to HQCopy$/);
});
test("words go back to their question while another answer is on its way", async () => {
  const both = `${GONE}${plain.split("\n")[1]}\n`,
    files = { [BOARD]: both },
    { row, cx, sections, ends } = await held(files);
  unfold(row, "10", cx);
  type("Two lists", cx);
  files[BOARD] = GONE;
  await sections.load(cx);
  redraw(sections.inbox, cx);
  assert.ok(row("left-over-0"));
  unfold(row, "9", cx);
  click(row("choice-9-a"), cx);
  click(row("send-9"), cx);
  await settle();
  files[BOARD] = both;
  await sections.load(cx);
  redraw(sections.inbox, cx);
  assert.equal(row("left-over-0"), null);
  assert.match(text(row("question-10")), /Your note: Two lists/);
  ends[0]();
  await settle();
});
test("a question that got another choice stays shut while your words for it are on their way", async () => {
  const files = { [BOARD]: plain },
    { row, cx, sections, ends } = await held(files);
  unfold(row, "10", cx);
  type("Two lists", cx);
  enter(cx);
  await settle();
  files[BOARD] = plain.replace("one list)", "one list / c: neither)");
  await sections.load(cx);
  redraw(sections.inbox, cx);
  const [group] = sections.inbox.answers().groups;
  sections.inbox.answering.pick(group, group.asks[0], "b");
  assert.equal(sections.inbox.answering.answer(group.asks[0]).pick ?? null, null);
  ends[0]();
  await settle();
});
test("an open question says each choice's whole reason, and only one that's cut has a tooltip", async () => {
  const more =
      "It's three boxes on one settings page. HQ then checks that the build passes and moves the branch to main.",
    withReason = (more) => {
      const doc = asking();
      Object.assign(doc.questions[0].options[0], {
        label: "HQ does it,",
        why: "It's three boxes on one settings page.",
        more,
      });
      return doc;
    },
    page = await answerHQ({
      terminals: [],
      files: {},
      sidebarWidth: 430,
      shared: { "tc.docs.needs": [], "tc.docs.questions": [withReason(more)], "tc.docs.answers": {} },
    }),
    choice = () => page.row(`choice-${PICKS}-k1-a`),
    says = () => text(choice()).replace(/\s/g, "");
  unfold(page.row, `${PICKS}-k1`, page.cx);
  assert.equal(says(), `AHQdoesitRecommended${more}`.replace(/\s/g, ""));
  assert.equal(choice().tip, undefined);
  const long = `${more} ${more} ${more}`;
  host.state.shared["tc.docs.questions"] = [withReason(long)];
  redraw(page.sections.inbox, page.cx);
  assert.match(says(), /…$/);
  assert.ok(choice().tip.includes(long));
  // On Home one with no name goes by its first sentence, and has the rest under it.
  const bare = withReason("Send it by email. It skips the queue.");
  Object.assign(bare.questions[0].options[0], { label: "", why: "Send it by email." });
  host.state.shared["tc.docs.questions"] = [bare];
  redraw(page.sections.inbox, page.cx);
  const [{ name, why }] = page.sections.inbox.forHome().items[0].answer.options;
  assert.deepEqual([name, why], ["Send it by email", "It skips the queue."]);
});
test("a note its doc moves is followed there: unsent it stays in sight, and sent it isn't called unsent", async () => {
  const doc = asking(),
    saidBy = () => host.state.shared["tc.docs.answers"][doc.key].said,
    moved = (said) => {
      host.state.shared["tc.docs.answers"] = { [doc.key]: { ...host.state.shared["tc.docs.answers"][doc.key], said } };
    };
  const start = async () => {
    const page = await answerHQ({
      terminals: [],
      files: {},
      shared: { "tc.docs.needs": [], "tc.docs.questions": [doc], "tc.docs.answers": {} },
    });
    unfold(page.row, `${PICKS}-k1`, page.cx);
    return page;
  };
  const a = await start();
  click(a.row(`choice-${PICKS}-k1-b`), a.cx);
  type("but keep the count", a.cx);
  a.sections.inbox.own.keep();
  const was = saidBy().k1;
  moved({ k1: { ...was, note: "" }, k2: { ...was, pick: null } });
  host.state.shared["tc.docs.questions"] = [
    asking({
      questions: [
        {
          ...doc.questions[0],
          key: "k2",
          options: [...doc.questions[0].options, { letter: "c", label: "Neither", why: "", recommended: false }],
        },
      ],
    }),
  ];
  redraw(a.sections.inbox, a.cx);
  a.sections.inbox.answering.bringBack(a.sections.inbox.answers().groups);
  host.state.shared["tc.docs.questions"] = [];
  redraw(a.sections.inbox, a.cx);
  assert.match(text(a.row("left-over-0")), /but keep the countCopy$/);

  const b = await start();
  type("Neither of them", b.cx);
  b.sections.inbox.own.keep();
  moved({ k2: { ...saidBy().k1, sent: Date.now() } });
  host.state.shared["tc.docs.questions"] = [];
  redraw(b.sections.inbox, b.cx);
  assert.equal(b.row("left-over-0"), null);
});
test("words on their way from their doc's page aren't called unsent", async () => {
  const doc = asking(),
    { row, cx, sections } = await answerHQ({
      terminals: [],
      files: {},
      shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] },
    });
  unfold(row, `${PICKS}-k1`, cx);
  type("Neither", cx);
  sections.inbox.own.keep();
  const kept = host.state.shared["tc.docs.answers"][doc.key];
  Object.assign(host.state.shared, {
    "tc.docs.questions": [],
    "tc.docs.answers": { [doc.key]: { ...kept, sending: Date.now(), sendId: "page-1" } },
  });
  redraw(sections.inbox, cx);
  assert.equal(row("left-over-0"), null);
});
test("a short answer isn't taken for part of a longer word", async () => {
  const one = asking().questions[0],
    { row, cx, sections } = await answerHQ({
      terminals: [],
      files: {},
      shared: {
        "tc.docs.needs": [],
        "tc.docs.questions": docWith([one, { ...one, key: "k2", id: "2", title: "Keep the count?" }]),
      },
    });
  unfold(row, `${PICKS}-k1`, cx);
  type("no", cx);
  unfold(row, `${PICKS}-k2`, cx);
  type("I don't know, ask me later", cx);
  sections.inbox.own.keep();
  host.state.shared["tc.docs.questions"] = docWith([{ ...one, key: "k2", id: "2", title: "Keep the count?" }]);
  redraw(sections.inbox, cx);
  assert.match(text(row("left-over-0")), /sentnoCopy$/);
  const { merged } = await loadMod("../shared/doc-answers.js");
  assert.equal(merged({ note: "Not before Friday" }, { note: "No" }).note, "Not before Friday\nNo");
});
test("words you wrote are never lost, sent twice or called unsent, whatever happens and in whatever order", async (t) => {
  oneCopy(t);
  const LINES = {
    a: "menu look (a, pick: three sections / b: one list)",
    reworded: "the menu look? (a, pick: three sections / b: one list)",
    more: "menu look (a, pick: three sections / b: one list / c: neither)",
    other: "which font? (a, pick: Inter / b: Geist)",
  };
  const IN_DOC = {
    a: ["Three sections", "One list"],
    more: ["Three sections", "One list", "Neither"],
    other: ["Inter", "Geist"],
  };
  for (let run = 1; run <= RUNS; run++) {
    let seed = run * 7919,
      ten = "a",
      nine = true,
      inDoc = run % 2 > 0,
      words = 0;
    const next = () => {
        seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) | 0;
        return ((seed ^ (seed >>> 13)) >>> 0) / 2 ** 32;
      },
      any = (all) => all[Math.floor(next() * all.length)];
    const onBoard = () =>
      `## Needs you\n${nine ? "- 9. hq: save the rule (pick a: yes).\n" : ""}${ten ? `- 10. nav-menu: ${LINES[ten]}.${inDoc ? " In ~/.claude/plans/picks.md." : ""}\n` : ""}`;
    const files = { [BOARD]: onBoard(), [PICKS]: "# Picks" },
      { row, cx, sections, sent, ends } = await held(files),
      { inbox } = sections,
      { own, answering } = inbox,
      wrote = new Set(),
      again = new Set(),
      log = [];
    const asks = () =>
        inbox
          .answers()
          .groups.flatMap((group) =>
            group.asks.map((ask) => ({ group, ask, id: `${group.id}|${ask.boardKey ?? ask.key}` })),
          ),
      board = async () => {
        files[BOARD] = onBoard();
        await sections.load(cx);
      };
    const open = (id) => {
      const one = asks().find(({ ask }) => ask.id === id);
      if (one) answering.opened = answering.opened === one.id ? null : one.id;
    };
    const over = async (code) => {
      for (const end of ends.splice(0)) end(code);
      for (let i = 0; i < 3; i++) await settle();
    };
    const write = () => {
      if (
        !own.at ||
        own.at.id !== answering.opened ||
        own.behind ||
        answering.holds(own.at.group, own.at.ask) ||
        !row(`own-${own.at.ask.boardKey ? own.at.ask.id : `${own.at.group.id}-${own.at.ask.key}`}`)
      )
        return;
      const was = own.input.value();
      if (next() < 0.8) {
        const word = `w${++words}z`;
        wrote.add(word);
        type(was ? `${was} ${word}` : word, cx);
      } else {
        for (const word of [...wrote].filter((one) => was.includes(one))) wrote.delete(word);
        type("", cx);
      }
    };
    const soon = () => {
      if (next() < 0.6) cx.frames();
    }; // Else whatever comes next is between the press and what it does.
    const steps = {
      open10: () => open("10"),
      open9: () => open("9"),
      write,
      more: write,
      rest: () => own.typed && own.keep(),
      // A pick on words that went sends both, as the answer it is now.
      pick: () => {
        const one = asks().find(({ ask }) => ask.id === "10");
        if (!one) return;
        for (const word of wrote) if (answering.answer(one.ask).note?.includes(word)) again.add(word);
        answering.press([{ group: one.group, ask: one.ask, letter: "b" }], cx);
        soon();
      },
      send: async () => {
        if (own.at) {
          inbox.send(own.at.id, cx);
          soon();
          await settle();
        }
      },
      sendAll: async () => {
        inbox.send(null, cx);
        soon();
        await settle();
      },
      frames: () => cx.frames(),
      went: () => over(0),
      failed: () => over(1),
      line: () => {
        ten = any([null, "a", ...Object.keys(LINES)]);
        return board();
      },
      again: () => {
        ten = any([null, "a"]);
        return board();
      },
      nine: () => {
        nine = !nine;
        return board();
      },
      path: () => {
        inDoc = !inDoc;
        return board();
      },
      hq: () => {
        host.state.terminals =
          host.state.terminals[0].address === hq.address
            ? [{ address: "t9", state: "live", name: "other", program: claude }]
            : [hq];
      },
      doc: () => {
        const now = any([null, ...Object.keys(IN_DOC)]);
        host.state.shared["tc.docs.questions"] = now
          ? docWith([
              {
                key: `k-${now}`,
                id: "10",
                title: now === "other" ? "Which font?" : "Menu look",
                options: IN_DOC[now].map((label, i) => ({ letter: "abc"[i], label, why: "", recommended: !i })),
              },
            ])
          : [];
      },
    };
    redraw(inbox, cx);
    for (let i = 0; i < STEPS; i++) {
      const step = any(Object.keys(steps));
      log.push(step);
      await steps[step]();
      redraw(inbox, cx);
      await settle();
      const { left } = inbox.answers(),
        seen = [
          ...asks().map(({ ask }) => answering.answer(ask).note),
          ...left.map(({ note }) => note),
          ...Object.values(host.state.shared["tc.side.answers"]?.out ?? {})
            .flatMap(({ asks, next }) => [...asks, ...next])
            .map(({ note }) => note),
        ].join("\n");
      const failed = log.includes("failed"),
        said = `run ${run}: ${log.join(" ")}`;
      for (const word of wrote) {
        const times = sent.filter((one) => one.includes(word)).length;
        assert.ok(times || seen.includes(word), `${word} is lost, ${said}`);
        assert.ok(times < 2 || failed || again.has(word), `${word} went twice, ${said}`);
        assert.ok(
          !times || failed || again.has(word) || !left.some(({ note, why }) => why !== "maybe" && note.includes(word)),
          `${word} went and is called unsent, ${said}`,
        );
      }
    }
    await over(0);
  }
});
test("what's typed goes to the session that asks now, not to the one that asked when it was opened", async () => {
  const { row, cx, sent } = await answerHQ();
  unfold(row, "10", cx);
  type("Two lists", cx);
  row("send-10");
  host.state.terminals = [{ ...hq, address: "t9" }];
  click(row("send-10"), cx);
  await settle();
  assert.deepEqual(
    sent.map(([, to]) => to),
    ["t9"],
  );
});
test("a note its doc turns out to have is shown before it's sent, and never takes the place of what you typed", async () => {
  const joined = () => {
    const doc = asking({ questions: [{ ...asking().questions[0], id: "10" }] });
    Object.assign(host.state.shared, {
      "tc.docs.questions": [doc],
      "tc.docs.answers": { [doc.key]: { said: { k1: { pick: null, note: "from the doc" } } } },
    });
  };
  const { row, cx, sent } = await answerHQ();
  unfold(row, "10", cx);
  row("question-10");
  joined();
  const box = ownBox();
  box.set_value("\n");
  box.set_selected_range({ start: 1, end: 1 });
  box.listeners.change({}, cx);
  box.listeners.submit({}, cx);
  await settle();
  assert.deepEqual([sent.length, ownBox().value()], [0, "from the doc"]);

  const other = await answerHQ();
  unfold(other.row, "10", other.cx);
  joined();
  latest.inbox.part(theme(), false, 362, other.cx);
  type("my own words", other.cx);
  click(other.row("send-10"), other.cx);
  await settle();
  assert.equal(other.sent.length, 0, "you haven't seen the two together yet");
  redraw(latest.inbox, other.cx);
  assert.equal(ownBox().value(), "from the doc\nmy own words");
  click(other.row("send-10"), other.cx);
  await settle();
  assert.match(other.sent[0][2], /from the doc\n.*my own words/);
});
// The Inbox of a copy that starts now. What keeps the typing goes by when its copy began, and here every copy shares the
// one made as this file was loaded, which is long ago on a busy computer.
async function startedOver(name) {
  const { Inbox } = await loadMod(`tc-side/inbox.js?${name}`),
    { keeps } = await import("./own-words.js");
  keeps.born = Date.now();
  globalThis.tcBeats?.clear(); // The last copy's memory is gone, so only what it left in shared state says how long it's quiet.
  return Inbox;
}
test("words being typed go on after a reload, on the same question, once it's read", async () => {
  const page = await answerHQ();
  unfold(page.row, "10", page.cx);
  type("Two li", page.cx);
  const Inbox = await startedOver("again"),
    { cx } = page,
    inbox = new Inbox(cx, true);
  inbox.write(cx);
  assert.equal(inbox.answering.opened, null, "the board isn't read yet");
  await inbox.load(cx);
  inbox.write(cx);
  assert.equal(inbox.answering.opened, page.sections.inbox.answering.opened);
  for (let i = 0; i < 3; i++) {
    inbox.part(theme(), false, 362, cx);
    for (const fn of page.cx.after.splice(0)) fn(cx);
  }
  assert.deepEqual([ownBox(inbox).value(), inbox.wasTyping, boardSaid()], ["Two li", null, [[null, "Two li", false]]]);
});
test("a question you're writing an answer to keeps its box when its doc turns up", async () => {
  const files = { [BOARD]: "## Needs you\n- 10. fonts: the serif font, on hold. In ~/.claude/plans/picks.md.\n" },
    { row, cx, sections } = await answerHQ({ files });
  unfold(row, "10", cx);
  assert.equal(text(row("own-hint-10")), "Write your answer");
  type("Literata", cx);
  files[PICKS] = "# Picks";
  await sections.load(cx);
  row("question-10");
  sections.inbox.write(cx);
  assert.equal(ownBox().value(), "Literata");
  assert.equal(findAll(row("own-10"), (n) => n.kind === "textarea").length, 1);
});
// HQ's board asks 10 and names a doc Docs hasn't read yet. `joins` is Docs having read it.
const joins = () => {
  host.state.shared["tc.docs.questions"] = [
    asking({
      questions: [
        {
          key: "k10",
          id: "10",
          title: "Menu look",
          options: [
            { letter: "a", label: "Three sections", why: "", recommended: true },
            { letter: "b", label: "One list", why: "", recommended: false },
          ],
        },
      ],
    }),
  ];
};
for (const [how, go] of [
  ["Send", (row, cx) => click(row("send-10"), cx)],
  ["Enter", (_row, cx) => enter(cx)],
])
  test(`words taken out just after the doc was read don't go with ${how}`, async () => {
    const {
      row,
      cx,
      sent,
      sections: { inbox },
    } = await answerHQ();
    unfold(row, "10", cx);
    click(row("choice-10-a"), cx);
    type("rename it first", cx);
    inbox.own.keep();
    joins();
    row("send-10");
    type("", cx);
    assert.ok(inbox.answers().groups[0].asks[1].doc, "its doc has it now");
    go(row, cx);
    await settle();
    assert.equal(sent.length, 1);
    assert.match(sent[0][2], /^10a\n/);
    assert.doesNotMatch(sent[0][2], /rename/);
  });
// A reload with its box in a question that has no choices, and whose doc turned up since.
async function afterReload(words, name) {
  const files = { [BOARD]: "## Needs you\n- 10. fonts: the serif font, on hold. In ~/.claude/plans/picks.md.\n" },
    page = await answerHQ({ files }),
    { row, cx, sections } = page;
  unfold(row, "10", cx);
  type("Literata", cx);
  files[PICKS] = "# Picks";
  await sections.load(cx);
  row("question-10");
  type(words, cx);
  const Inbox = await startedOver(name),
    inbox = new Inbox(cx, true);
  return {
    ...page,
    inbox,
    was: sections.inbox.answering.opened,
    look: () => {
      inbox.part(theme(), false, 362, cx);
      for (const fn of cx.after.splice(0)) fn(cx);
    },
  };
}
test("a second Enter before the sidebar draws again doesn't send a note that only just turned up", async () => {
  const {
      row,
      cx,
      sent,
      sections: { inbox },
    } = await answerHQ(),
    doc = asking({ questions: [{ ...asking().questions[0], id: "10" }] });
  const draw = () => {
    inbox.part(theme(), false, 480, cx);
    for (const fn of cx.after.splice(0)) fn(cx);
    inbox.part(theme(), false, 480, cx);
  };
  const enter = async () => {
    const { input } = inbox.own;
    input.set_value(`${input.value()}\n`);
    input.set_selected_range({ start: input.value().length, end: input.value().length });
    input.listeners.change({}, cx);
    input.listeners.submit({}, cx);
    cx.frames();
    await settle();
  };
  unfold(row, "10", cx);
  draw();
  Object.assign(host.state.shared, {
    "tc.docs.questions": [doc],
    "tc.docs.answers": { [doc.key]: { said: { k1: { pick: null, note: "from the doc" } } } },
  });
  await enter();
  await enter();
  assert.deepEqual(sent, []);
  draw();
  await enter();
  assert.equal(sent.length, 1, "it goes once it has been on screen");
});
test("a note that turns up before the box is on its question is shown before a press sends it", async () => {
  const {
      row,
      cx,
      sent,
      sections: { inbox },
    } = await answerHQ(),
    draw = () => inbox.part(theme(), false, 480, cx),
    catchUp = () => {
      for (const fn of cx.after.splice(0)) fn(cx);
    };
  joins();
  draw();
  catchUp();
  draw();
  unfold(row, "9", cx);
  click(row("choice-9-a"), cx);
  catchUp();
  draw();
  click(row("question-row-10"), cx);
  draw(); // Drawn open, and its box follows after the draw.
  assert.notEqual(inbox.own.at?.id, inbox.answering.opened, "the box isn't there yet");
  const [doc] = host.state.shared["tc.docs.questions"];
  host.state.shared["tc.docs.answers"] = { [doc.key]: { said: { k10: { pick: null, note: "from the doc" } } } };
  await inbox.send(inbox.answering.opened, cx);
  assert.deepEqual(sent, []);
});
test("words taken out, or a pick taken back, just after the doc was read stay out through a rest, a fold and a reload", async () => {
  const {
      row,
      cx,
      sections: { inbox },
    } = await answerHQ(),
    said = () => {
      const { pick, note } = inbox.answering.answer(inbox.answers().groups[0].asks.find(({ id }) => id === "10"));
      return [pick, note];
    };
  unfold(row, "10", cx);
  click(row("choice-10-a"), cx);
  type("rename it first", cx);
  inbox.own.keep();
  joins();
  row("send-10");
  type("", cx);
  inbox.own.keep();
  inbox.write(cx);
  assert.deepEqual([ownBox().value(), ...said()], ["", "a", ""]);
  click(row("choice-10-a"), cx);
  assert.deepEqual(said(), [null, ""]);
  click(row("question-row-10"), cx);
  inbox.write(cx);
  unfold(row, "10", cx);
  assert.deepEqual([ownBox().value(), ...said()], ["", null, ""]);
  const Inbox = await startedOver("after"),
    again = new Inbox(cx, true);
  await again.load(cx);
  const { pick, note } = again.answering.answer(again.answers().groups[0].asks.find(({ id }) => id === "10"));
  assert.deepEqual([pick, note], [null, ""]);
});
test("Docs hears that an answer that went is being changed, also when its doc turned up while you typed", async () => {
  const {
      row,
      cx,
      sections: { inbox },
    } = await answerHQ(),
    told = () => host.ran.filter((args) => JSON.stringify(args).includes("changed=")).length;
  unfold(row, "10", cx);
  click(row("choice-10-a"), cx);
  click(row("send-10"), cx);
  await settle();
  inbox.answering.opened = inbox
    .answers()
    .groups[0].asks.filter(({ id }) => id === "10")
    .map((ask) => `hq|${ask.boardKey}`)[0];
  inbox.write(cx);
  type("rename it", cx);
  inbox.own.keep();
  const before = told();
  joins();
  type("rename it first", cx);
  inbox.own.keep();
  assert.equal(told(), before + 1);
});
test("a box that was empty as the sidebar was started over comes back too, for what you type next", async () => {
  const { cx, inbox, was, look } = await afterReload("", "emptied");
  await inbox.load(cx);
  inbox.write(cx);
  for (let i = 0; i < 3; i++) look();
  assert.deepEqual([inbox.answering.opened, inbox.own.at?.id, inbox.wasTyping], [was, was, null]);
  assert.deepEqual(boardSaid(), [[null, "", false]], "and what you took out stays out");
});
test("a question opened while a reload still waits for the board gives way to the one you were typing in", async () => {
  const { cx, inbox, was, look } = await afterReload("Litera", "waits");
  host.state.shared["tc.docs.questions"] = [asking({ path: `${HOME}/docs/x/plan.md`, key: "~/docs/x/plan.md" })];
  const [group] = inbox.answers().groups;
  inbox.answering.opened = `${group.id}|${group.asks[0].key}`;
  inbox.own.follow(inbox.answers().groups);
  await inbox.load(cx);
  inbox.write(cx);
  for (let i = 0; i < 3; i++) look();
  assert.deepEqual([inbox.answering.opened, ownBox(inbox).value()], [was, "Litera"]);
});
test("the folded sidebar's card has the same box, and typing in it keeps the card open", async () => {
  const { side, cx, tick, draw } = await sidebar(48, {}, "inbox"),
    up = () => Boolean(find(draw(), "answer-card-inside"));
  side.inbox.card.handle.is_focused = () => false;
  find(draw(), "answer-count").handlers.on_click({}, cx);
  side.inbox.write(cx);
  click(find(draw(), "question-row-10"), cx);
  side.inbox.write(cx);
  type("Two lists", cx, side.inbox);
  tick();
  tick();
  assert.ok(up() && find(draw(), "own-10"));
  assert.equal(ownBox(side.inbox).value(), "Two lists");
  ownBox(side.inbox).listeners.blur({}, cx);
  tick();
  tick();
  assert.ok(!up(), "until the keyboard goes elsewhere");
  assert.deepEqual(boardSaid(), [[null, "Two lists", false]]);
});
test("a dictation while the folded sidebar's card is up goes to the chat, and the card closes", async () => {
  const { cx, draw } = await sidebar(48, {}, "inbox");
  find(draw(), "answer-count").handlers.on_click({}, cx);
  find(draw(), "answer-card-inside").handlers.on_key_down({ key: "v", keystroke: "ctrl-v" }, cx);
  assert.equal(find(draw(), "answer-card-inside"), null);
  assert.ok(host.ran.some(([command]) => command === "tc-tabs.paste"));
});
async function renumbered(title) {
  const files = { [BOARD]: `## Needs you\n${MENU}\n`, [PICKS]: "# Picks" },
    page = await answerHQ({ files }),
    { row, cx, sections } = page;
  menuIn(title);
  await sections.load(cx);
  return {
    ...page,
    open: () => {
      click(row("question-row-10"), cx);
      row("question-10");
    },
    says: async (...lines) => {
      for (const said of lines) {
        files[BOARD] = `## Needs you\n${said}\n`;
        await sections.load(cx);
        sections.inbox.part(theme(), false, 480, cx);
      }
    },
  };
}
for (const [how, pick] of PICKED)
  for (const [when, wait] of [
    ["at once", () => {}],
    ["after the Inbox's next check", ({ tick }) => tick()],
  ])
    test(`an answer ${how} never goes to the question that took its number, ${when}`, async () => {
      const page = await renumbered(),
        { row, cx, sent } = page;
      if (how === "picked in Docs") page.tick(); // The Inbox has seen the two as one question, as it has five seconds after both are there.
      await pick(page);
      wait(page);
      await page.says(FONT);
      const said = text(row("question-10"));
      assert.match(said, /Which font/);
      assert.doesNotMatch(said, /Your pick|One list|Three sections/);
      const button = row("send-10");
      if (button?.handlers.on_click) {
        click(button, cx);
        await settle();
      }
      assert.deepEqual(sent, []);
    });
const STAYS = [
  ["gets another choice", [MENU.replace("one list", "one list / c: neither")]],
  ["has a choice written another way", [MENU.replace("three sections", "3 sections")]],
  ["gives way to another and comes back", [FONT, MENU]],
  [
    "comes back in its doc's words",
    [FONT, MENU.replace("menu look", "how should the nav menu look?")],
    "How should the nav menu look?",
  ],
];
for (const [what, lines, only] of STAYS)
  for (const title of only ? [only] : ["Menu look", "How should the nav menu look?"])
    test(`a pick not sent yet stays in the Inbox when its question ${what}, asked in its doc as ${title}`, async () => {
      const page = await renumbered(title),
        { row, cx, sent } = page;
      page.open();
      click(row("choice-10-b"), cx);
      click(row("question-row-10"), cx);
      await page.says(...lines);
      assert.match(text(row("question-10")), /Your pick 10b: One list/i);
      click(row("send-10"), cx);
      await settle();
      assert.match(sent[0][2], /^10b/);
    });
test("a doc whose question lost its number to another has its own row, with or without a pick for it that isn't sent", async () => {
  const page = await renumbered(),
    {
      row,
      cx,
      sections: { inbox },
    } = page,
    docs = () =>
      inbox
        .rows(theme(), 480)
        .map((one) => text(one))
        .filter((one) => /Pick a look/.test(one)).length;
  page.open();
  click(row("choice-10-b"), cx);
  assert.equal(docs(), 0);
  await page.says(FONT);
  assert.equal(docs(), 1);
  await inDocs(null);
  assert.equal(docs(), 1);
  await page.says(MENU);
  assert.equal(docs(), 0);
});
test("a new pick for an answer that went before its doc was read is told to Docs once", async () => {
  const page = await answerHQ({ files: { [BOARD]: `## Needs you\n${MENU}\n`, [PICKS]: "# Picks" } }),
    { row, cx } = page;
  click(row("question-row-10"), cx);
  row("question-10");
  click(row("choice-10-b"), cx);
  click(row("send-10"), cx);
  await settle();
  menuIn();
  host.ran.length = 0;
  const { answering, inbox } = page.sections,
    [group] = inbox.answers().groups;
  answering.pick(
    group,
    group.asks.find((ask) => ask.id === "10"),
    "a",
  );
  page.tick();
  await settle();
  assert.equal(host.ran.filter((one) => /changed=/.test(JSON.stringify(one))).length, 1);
});
test("a question is answered from the card over its row, and the row stays closed", async () => {
  const { row, cx, card, to, onto, press, sent, pass } = await overRow();
  to("10");
  assert.match(text(card("10")), /^10/);
  onto("10");
  assert.equal(row("send-10-card"), null);
  press("choice-10-b");
  assert.match(text(card("10")), /BOne listSendAdd a note$/);
  assert.deepEqual([text(row("send-10-card")), row("send-10-card").tip, row("choices-10")], ["Send", "To HQ", null]);
  click(row("send-10-card"), cx);
  await settle();
  assert.match(sent[0][2], /^10b\n/, "sent in small letters, as HQ has them");
  card("10");
  pass(500);
  assert.equal(card("10"), null, "done with, though the pointer is still on it");
});
test("the box under a card's choices opens the row, with the keyboard in its own box and what the card had", async () => {
  const { row, cx, sections, card, to, onto, press, pass } = await overRow();
  to("10");
  onto("10");
  assert.match(text(card("10")), /Write your own answer$/);
  press("choice-10-b");
  assert.match(text(card("10")), /Add a note$/);
  click(row("own-10-card"), cx);
  pass(100);
  const { own } = sections.inbox,
    { InputState } = await import("../../test/fake-modules/gpui-base.mjs");
  assert.equal(card("10"), null);
  assert.ok(row("choices-10"), "the row is open");
  assert.equal(own.at.id, sections.inbox.answering.opened);
  assert.equal(InputState.focused, own.input, "to type in at once");
  assert.equal(sections.inbox.answering.answer(own.at.ask).pick, "b");
});
test("Send is at the foot of a card that scrolls, with what it sends, and beside the pick in one that fits", async () => {
  const { sections, card, to, onto, press } = await overRow();
  const sends = () => findAll(card("10"), (n) => n.elementId === "send-10-card").length,
    beside = () => Boolean(find(find(card("10"), "choice-10-b"), "send-10-card"));
  to("10");
  onto("10");
  press("choice-10-b");
  assert.deepEqual([sends(), beside()], [1, true]);
  sections.inbox.cards.scroll.content = 900;
  assert.deepEqual([sends(), beside()], [1, false]);
  assert.match(text(card("10")), /Your pick B: one listSend$/);
});
test("an answer that didn't go says why at the foot of its card, whether or not the card scrolls", async () => {
  const { row, cx, sections, card, to, onto, press } = await overRow({
    hc: async () => ({ code: 1, stdout: "", stderr: "gone" }),
  });
  to("10");
  onto("10");
  press("choice-10-a");
  click(row("send-10-card"), cx);
  await settle();
  for (const content of [0, 900]) {
    sections.inbox.cards.scroll.content = content;
    const inside = card("10");
    assert.match(text(inside), /Couldn't send to HQ/);
    assert.doesNotMatch(text(find(inside, "question-10-says")), /Couldn't send/, "it's not in what scrolls");
  }
});
test("the card stays with a pick to send until a press elsewhere, which keeps it", async () => {
  const { row, card, to, onto, press, pass, leave, elsewhere } = await overRow();
  to("10");
  onto("10");
  press("choice-10-b");
  leave("10");
  pass(2000);
  assert.ok(card("10"), "with the pointer gone");
  elsewhere("10");
  pass(400);
  assert.equal(card("10"), null);
  assert.match(text(row("says-10")), /Your pick 10B: one listSend$/);
});
test("an answer from the card that didn't go is back on its row, with why", async () => {
  const { row, cx, card, to, onto, press, pass, leave } = await overRow({
    hc: async () => ({ code: 1, stdout: "", stderr: "gone" }),
  });
  to("10");
  onto("10");
  press("choice-10-a");
  leave("10");
  click(row("send-10-card"), cx);
  await settle();
  pass(1000);
  assert.match(text(row("question-10")), /Your pick 10A.*Couldn't send to HQ/);
  assert.equal(card("10"), null);
});
test("Send waits for one more press when what it would send isn't what it says", async () => {
  const { row, cx, card, to, onto, press, sent } = await overRow();
  menuIn();
  card("10");
  to("10");
  onto("10");
  press("choice-10-b");
  card("10");
  const button = row("send-10-card");
  await inDocs("a");
  click(button, cx);
  await settle();
  assert.deepEqual(sent, []);
  card("10");
  assert.ok(find(row("choice-10-a"), "send-10-card"));
  click(row("send-10-card"), cx);
  await settle();
  assert.match(sent[0][2], /^10a/);
});
test("a card says a choice's new words before it sends them, and stays where the board has its number twice", async () => {
  const doc = asking(),
    id = `${PICKS}-k1`,
    page = await overRow({
      files: {},
      terminals: [hq, { address: "t5", state: "live", name: "fix-sign-in", program: claude }],
      shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] },
    }),
    { row, cx, card, to, onto, press, sent } = page;
  to(id);
  onto(id);
  press(`choice-${id}-b`);
  card(id);
  const button = row(`send-${PICKS}-k1-card`),
    [q] = doc.questions;
  host.state.shared["tc.docs.questions"] = [
    { ...doc, questions: [{ ...q, options: [q.options[0], { ...q.options[1], label: "Delete everything" }] }] },
  ];
  click(button, cx);
  await settle();
  assert.deepEqual(sent, []);
  const twice = await overRow({
    files: { [BOARD]: `${board}\n- 10. hq: another ten? (a, pick: yes / b: no)\n`, [PICKS]: "# Picks" },
  });
  twice.to("10");
  twice.onto("10");
  twice.press("choice-10-b");
  twice.card("10");
  twice.pass(400);
  assert.ok(twice.card("10"));
});
test("going to another tab closes the card and keeps your pick", async () => {
  const {
    row,
    cx,
    card,
    to,
    onto,
    press,
    pass,
    sections: { inbox },
  } = await overRow();
  host.state.focused = { space: "s1", tab: "one" };
  to("10");
  onto("10");
  press("choice-10-b");
  inbox.closeIfLeft(cx);
  assert.ok(card("10"), "not while you stay");
  host.state.focused = { space: "s1", tab: "two" };
  inbox.closeIfLeft(cx);
  pass(400);
  assert.equal(card("10"), null);
  assert.match(text(row("says-10")), /Your pick 10B: one listSend$/);
});
test("a card whose number HQ gives to another question goes at once, and your pick stays with the first", async () => {
  const files = { [BOARD]: `## Needs you\n${MENU}\n`, [PICKS]: "# Picks" },
    page = await overRow({ files }),
    { row, cx, card, to, onto, press, pass, sections, sent } = page;
  menuIn();
  card("10");
  to("10");
  onto("10");
  press("choice-10-b");
  card("10");
  const button = row("send-10-card");
  files[BOARD] = `## Needs you\n${FONT}\n`;
  await sections.load(cx);
  click(button, cx);
  await settle();
  assert.deepEqual(sent, [], "a press as it changed sends nothing");
  assert.equal(card("10"), null);
  pass(1000);
  assert.doesNotMatch(text(row("question-10")), /Your pick/);
  files[BOARD] = `## Needs you\n${MENU}\n`;
  await sections.load(cx);
  card("10");
  assert.match(text(row("says-10")), /Your pick 10B: One list/);
});
test("a card offers no Send for a question its doc has dropped", async () => {
  const [one] = asking().questions,
    two = { ...one, key: "k2", id: "2", title: "What does it say?" },
    asks = (...questions) => {
      host.state.shared["tc.docs.questions"] = [asking({ questions })];
    };
  const page = await overRow({
      files: {},
      terminals: [hq, { address: "t5", state: "live", name: "fix-sign-in", program: claude }],
      shared: { "tc.docs.needs": [], "tc.docs.questions": [asking({ questions: [one, two] })] },
    }),
    { row, card, to, onto, press, open } = page;
  const [a, b] = [`${PICKS}-k1`, `${PICKS}-k2`];
  open(b);
  press(`choice-${b}-a`);
  open(b);
  to(a);
  onto(a);
  press(`choice-${a}-b`);
  card(a);
  assert.equal(row(`send-${PICKS}-k1-card`).tip, "To Fix sign in");
  asks(two);
  card(a);
  assert.match(text(row(`says-${a}`)), /No longer asked/);
  assert.deepEqual([row(`send-${PICKS}-k1-card`), row(`choice-${a}-b`).handlers.on_click ?? null], [null, null]);
});
test("picks go to HQ as one message, then the questions leave the list and stop counting", async () => {
  const { row, cx, sent } = await answerHQ();
  assert.deepEqual([row("send-10"), row("send-all")], [null, null], "nothing is picked beforehand");

  click(row("question-row-10"), cx);
  click(row("choice-10-b"), cx);
  click(row("question-row-10"), cx);
  assert.equal(text(row("question-row-10")), "10Menu lookNav menuYour pick 10B: one listSend");
  assert.deepEqual([text(row("send-10")), row("send-all")], ["Send", null], "one waiting needs no more than its own");
  click(row("recommend-all"), cx);
  assert.deepEqual(
    [text(row("send-all")), row("send-all").tip],
    ["Send 2", "Sends 9A, 10B to HQ"],
    "a choice already made stays",
  );
  click(row("send-all"), cx);
  await settle();

  assert.deepEqual(sent, [["send", "t1", "9a 10b\n\nAnswered in the sidebar."]]);
  assert.deepEqual([row("question-row-9"), row("question-row-10")], [null, null]);
  assert.equal(went("10"), "Menu lookNav menuSent 10B: one list");
  assert.deepEqual([row("send-10"), row("send-all")], [null, null]);
  assert.equal(text(row("section-answer")), "Inbox1", "the doc is what's left");
});
test("what's under the last question moves once, with it: the room under it goes as its row does", async (t) => {
  const { press, later, side, row } = await moving(t, {
    files: { [BOARD]: board.replace(/- 9.*\n/, "").replace(/ In ~.*/, "") },
    shared: { "tc.docs.needs": [] },
  });
  side.inbox.lately = [{ row: "#3", id: "3", at: Date.now() }];
  const under = () => [style(row("section-decided"), "mt"), style(row("question-10"), "mb")];
  assert.deepEqual(under(), [undefined, 16]);
  press("question-row-10", "choice-10-b", "send-10");
  for (let i = 0; i < 60 && row("question-10"); i++) {
    assert.deepEqual(under(), [undefined, 16]);
    later(200);
  }
  assert.equal(row("question-10"), null);
  assert.equal(under()[0], undefined);
});
test("an answer that waits has Send both now on its own row while the pointer keeps that row there", async (t) => {
  const { row, later, press, cx } = await moving(t, { hc: () => new Promise(() => {}) });
  host.state.window = { visible: true, active: true };
  row("sheet-inbox-part").handlers.on_hover(true, cx);
  press("question-row-10", "choice-10-b", "send-10");
  later(5000);
  assert.match(text(row("question-10")), /Sent 10B/, "a slow one still looks sent");
  host.state.shared["tc.send.drafts"] = { t1: Date.now() };
  assert.equal(row("late-hq"), null);
  assert.equal(text(row("both-10")), "Send both now");
  await settle(); // It's sent by then, and not in the next test.
});
test("a row of the Inbox draws again only when what's on it changed, and its Send still goes", async (t) => {
  const sent = [],
    hc = async (args) => (sent.push(args), { code: 0, stdout: "", stderr: "" }),
    page = await moving(t, { hc }),
    { row, later, press, cx } = page,
    { inbox } = page.side,
    { notify } = cx,
    told = [];
  cx.notify = (one) => {
    if (one) told.push([...inbox.parts.views].find(([, own]) => own.entity === one)?.[0]);
    return notify(one);
  };
  for (let i = 0; i < 3; i++) text(row("inbox-list")); // Its words, since a row here only draws once it's looked at.
  told.length = 0;
  text(row("inbox-list"));
  assert.deepEqual(told, [], "nothing changed");

  press("question-row-10", "choice-10-b", "question-row-10");
  assert.match(text(row("question-10")), /Your pick 10B/);
  assert.deepEqual([...new Set(told)], ["question-10"], "the one that was pressed");
  press("send-10");
  later(1000);
  await settle();
  assert.equal(sent.length, 1);
});
test("a row of the Inbox that's kept shows what it would if it were drawn again, whatever changed", async (t) => {
  const files = { [BOARD]: board, [PICKS]: "# Picks" },
    page = await moving(t, {
      hc: () => new Promise(() => {}),
      readTextFile: async (path) => files[path] ?? null,
      window: { visible: true, active: true },
      terminals: [
        hq,
        {
          address: "t2",
          state: "live",
          program: { ...claude, icon: "icons/claude.svg" },
          name: "nav-menu",
          labels: {},
        },
      ],
    }),
    { row, press, later, cx, side } = page,
    { inbox } = side;
  const { state } = host;
  const stale = keepRows(cx, inbox.parts, () => {
    page.draw();
    later(300); // What moves has come to rest.
  });
  inbox.parts.leave(cx); // Those made before it.
  later(50);
  assert.deepEqual(stale(), []);
  assert.ok(inbox.parts.views.has("question-10") && inbox.parts.views.has(`needs-${needs[1].path}`));
  const save = async (text) => {
    files[BOARD] = text;
    await inbox.load(cx);
  };
  const changes = {
    "a question opens": () => press("question-row-10"),
    "one is picked": () => press("choice-10-b"),
    "it closes": () => press("question-row-10"),
    "the pointer is on the list": () => row("sheet-inbox-part").handlers.on_hover(true, cx),
    "HQ words it another way": () => save(board.replace("save the rule", "save the longer rule")),
    "a new one comes": () => save(`${board}- 11. nav-menu: which font? (a, pick: serif / b: sans).\n`),
    "its session has something on": () => (state.shared = { ...state.shared, "tc.side.animals": { t2: "wolf" } }),
    "its session closes": () => (state.terminals = [hq]),
    "its session is back and stops": () =>
      (state.terminals = [hq, { address: "t2", state: "live", program: claude, name: "nav-menu", status: "blocked" }]),
    "a doc has another title": () =>
      (state.shared["tc.docs.needs"] = [needs[0], { ...needs[1], title: "Audit two", ask: "Choose one of these." }]),
    "a day goes by": () => later(86_400_000),
    "the sidebar gets wider": () => (state.sidebarWidth = 480),
    "it's sent": () => press("send-10"),
    "a slow one": () => later(5000),
    "someone types where it goes": () => (state.shared["tc.send.drafts"] = { t1: Date.now() }),
    "it takes long": () => later(60_000),
    "a second project starts": () =>
      (state.shared["tc.projects"] = {
        active: ["billing", "shop"],
        of: {},
        names: { "nav-menu": "billing" },
        spaces: {},
      }),
    "one of them is picked": () => (state.shared["tc.projects.only"] = "billing"),
  };
  for (const [what, change] of Object.entries(changes)) {
    await change();
    assert.deepEqual(stale(), [], what);
  }
});
test("what a doc's page sent and hasn't arrived is in the Inbox too, to who it's for, so leaving the page doesn't hide it", async (t) => {
  const {
      side: {
        inbox: { answering },
      },
    } = await moving(t),
    doc = docWith([LOOK])[0],
    now = Date.now();
  host.state.shared["tc.docs.questions"] = [doc];
  host.state.shared["tc.docs.answers"] = {
    [doc.key]: {
      from: null,
      said: { [LOOK.key]: { pick: "b" } },
      sending: now,
      sendId: "page-1",
      goes: { [LOOK.key]: now },
      goesTo: { address: "t7", name: "nav" },
    },
  };
  const late = (asked = []) =>
    answering.late([], new Set(asked)).map(({ group, asks }) => [group.to.name, answering.tagsOf(asks)]);
  assert.deepEqual(late(), []);
  t.mock.timers.tick(4000);
  assert.deepEqual(late(), [["nav", "10B"]]);
  assert.deepEqual(late([doc.path]), [], "once, where a question here is that doc's");
});
test("what Docs was sending when it closed says so under its question here, until it goes", async () => {
  const doc = asking(),
    says = "HQ may have this already: Docs closed while it was sending. Look there before you send again.",
    { sections } = await answerHQ({
      terminals: [],
      files: {},
      shared: {
        "tc.docs.needs": [],
        "tc.docs.questions": [doc],
        "tc.docs.answers": { [doc.key]: { said: { k1: { pick: "b" } }, lost: { k1: { to: "HQ", maybe: true } } } },
      },
    });
  const { answering } = sections,
    group = sections.inbox.answers().groups.find((one) => one.asks.some((ask) => ask.key === "k1")),
    ask = group.asks.find((one) => one.key === "k1");
  assert.equal(answering.failure(group, ask), says);
  host.state.shared["tc.docs.answers"][doc.key].said.k1.sent = Date.now();
  assert.equal(answering.failure(group, ask), null);
});
test("a question's choices open from nothing, and those of the one that was open close as they do", async (t) => {
  const { row, press, side } = await moving(t);
  const tall = (nr) => style(row(`choices-question-${nr}-fold`), "h");
  press("question-row-10");
  row("inbox-list");
  assert.equal(tall(10), 0);
  side.inbox.motion?.folds.clear();
  side.motion.folds.clear();
  assert.ok(row("choice-10-a"));
  press("question-row-9");
  assert.ok(row("choice-10-a"), "it's still there to close");
  assert.equal(tall(9), 0);
  assert.equal(side.motion.folds.get("choices-question-10").open, false);
});
test("when choices grow past the Inbox limit, the list eases only as far as it can grow", async (t) => {
  const { row, press, side, cx, later } = await moving(t);
  const room = () => row("inbox-room");
  const limit = style(room(), "max_h");
  side.inbox.scroll.viewport = limit - 49;
  press("question-row-10");
  assert.equal(style(room(), "h"), limit - 49);
  const choices = "choices-question-10";
  row(`${choices}-folded`).handlers.on_size_change({ height: 138 }, cx);
  cx.frames();
  assert.equal(style(room(), "h"), limit);
  assert.deepEqual(style(room(), "transition"), style(row(`${choices}-fold`), "transition"));
  assert.equal(style(row(`${choices}-fold`), "h"), 138, "the choices still open all the way");
  later(700);
  assert.equal(style(room(), "h"), undefined, "the list sizes itself again");
  press("question-row-10");
  later(700);
  side.inbox.scroll.viewport = limit - 200;
  press("question-row-10");
  row(`${choices}-folded`).handlers.on_size_change({ height: 138 }, cx);
  cx.frames();
  assert.equal(style(room(), "h"), undefined, "when there's room, just follow the choices");
});
test("choices with no room under their question are there at once, so the list can scroll to them, and others open", async (t) => {
  for (const [y, fits] of [
    [-2000, false],
    [2000, true],
  ]) {
    const { row, press, side, cx } = await moving(t),
      { folds, sizes } = side.motion,
      name = "choices-question-10";
    row("inbox-list");
    Object.assign(side.inbox.scroll, { offset: () => ({ x: 0, y }) });
    press("question-row-10");
    row("inbox-list");
    sizes.set(name, 120);
    assert.ok(folds.has(name));
    const at = side.inbox.laid.findIndex(({ id }) => id === "question 10");
    side.inbox.scroll.scrolledTo.length = 0;
    for (const fn of cx.after.splice(0)) if (fn.ms <= 50) fn(cx);
    assert.equal(folds.has(name), fits);
    assert.ok(side.inbox.scroll.scrolledTo.includes(at));
    t.mock.timers.reset();
  }
});
test("one opened under another that shuts keeps its place in the list, where the shutting would push it out over the top", async (t) => {
  for (const [y, shutsAtOnce] of [
    [150, true],
    [0, false],
  ]) {
    const { row, press, side, cx } = await moving(t),
      { folds, sizes } = side.motion,
      [over, name] = ["9", "10"].map((nr) => `choices-question-${nr}`);
    press("question-row-9");
    row("inbox-list");
    folds.clear();
    row("inbox-list");
    cx.after.length = 0;
    const { inbox } = side,
      starts = () =>
        inbox.tall(
          inbox.laid.slice(
            0,
            inbox.laid.findIndex(({ id }) => id === "question 10"),
          ),
        );
    sizes.set(over, 250).set(name, 20);
    inbox.heights.set("question 9", 300);
    inbox.most = () => ({ own: 2000 });
    Object.assign(inbox.scroll, { offset: () => ({ x: 0, y: y && starts() - 100 }) });
    press("question-row-10");
    row("inbox-list");
    assert.equal(folds.get(over)?.open, false);
    for (const fn of cx.after.splice(0)) if (fn.ms <= 50) fn(cx);
    assert.equal(folds.has(over), !shutsAtOnce);
    assert.ok(folds.has(name), "and it opens either way");
    t.mock.timers.reset();
  }
});
test("Keep, the words under a question and a press on another page open and close it like a press on it", async (t) => {
  const { row, press, side, cx } = await moving(t),
    { inbox, motion } = side,
    find = (nr) =>
      inbox
        .answers()
        .groups.flatMap((group) => group.asks.map((ask) => [group, ask]))
        .find(([, ask]) => ask.id === nr);
  press("question-row-9");
  row("inbox-list");
  motion.folds.clear();
  row("inbox-list");
  inbox.writeIn(...find("10"), cx);
  assert.deepEqual(
    ["9", "10"].map((nr) => motion.folds.get(`choices-question-${nr}`)?.open),
    [false, true],
  );
  motion.folds.clear();
  row("inbox-list");
  inbox.openAsk({ group: find("9")[0], ask: find("9")[1] }, cx);
  assert.deepEqual(
    ["9", "10"].map((nr) => motion.folds.get(`choices-question-${nr}`)?.open),
    [true, false],
  );
  motion.folds.clear();
  row("inbox-list");
  inbox.answering.closeAgain = () => (inbox.answering.opened = null);
  inbox.keepAsItIs(...find("9"), cx);
  assert.equal(motion.folds.get("choices-question-9")?.open, false);
});
test("a request in the Inbox opens and closes like a question does, and shuts the one that was open", async (t) => {
  const { foldOf } = await import("./request-rows.js");
  const { row, side, cx } = await moving(t),
    { inbox, motion } = side,
    now = () => ["1", "2"].map((nr) => motion.folds.get(foldOf(nr))?.open);
  row("inbox-list");
  inbox.openRequest({ number: 1 }, cx);
  assert.deepEqual(now(), [true, undefined]);
  inbox.openRequest({ number: 2 }, cx);
  assert.deepEqual(now(), [false, true]);
  inbox.openRequest({ number: 2 }, cx);
  assert.deepEqual(now(), [false, false]);
  inbox.openRequest({ number: 1 }, cx);
  inbox.settled.settle = () => {}; // Only how it closes, not what it saves.
  inbox.settleRequest({ number: 1 }, { state: "done" }, cx);
  assert.deepEqual(now(), [false, false], "and one you answer closes as it goes");
});
test("what a press brings into the Inbox doesn't wait to open up, and a question under a new key keeps its place", async (t) => {
  const { row, side } = await moving(t),
    { inbox, motion } = side,
    leaving = motion.leaving.bind(motion);
  let given = null;
  motion.leaving = (name, items, cx, how) => {
    if (name === "inbox") given ??= how;
    return leaving(name, items, cx, how);
  };
  row("inbox-list");
  given = null;
  row("inbox-list");
  assert.equal(given.comes({ rests: "aside" }), false);
  assert.equal(given.comes({ rests: "pick" }), false);
  assert.equal(given.comes({ key: "question 10" }), true);
  given = null;
  inbox.shownOf = "another project";
  row("inbox-list");
  assert.equal(given.comes, false);
  const [ask] = inbox.answers().groups.flatMap(({ asks }) => asks);
  assert.ok(given.goesOn({ ask }, { ask: { ...ask } }));
  assert.ok(!given.goesOn({ ask }, { request: {} }));
});
test("a question that comes while you look opens up, and one that came while you were away is just there", async (t) => {
  const { row, side, tick } = await moving(t),
    { inbox, motion } = side,
    whole = inbox.questions,
    comes = () => {
      inbox.questions = whole.filter(({ number }) => number !== "10");
      motion.lists.clear();
      row("inbox-list");
      motion.folds.clear();
      inbox.questions = whole;
      assert.ok(row("question-row-10"));
      return [...motion.folds.keys()].filter((id) => id.startsWith("inbox-question 10"));
    };
  assert.equal(comes().length, 0);
  // Nothing of it is drawn all the while, as in an Inbox at rest: 2026-12-26, that passed for having been away.
  for (let i = 0; i < 32; i++) {
    t.mock.timers.tick(250);
    tick();
  }
  assert.equal(comes().length, 1);
  t.mock.timers.tick(10_000);
  assert.equal(comes().length, 0);
});
test("the Inbox film opens and closes the choices and turns them back on the way open", async (t) => {
  const { row, press, later, cx, side } = await moving(t, { files: { [BOARD]: BOARDS[10] } });
  const { open, close = open, half = close } = MOVES.find(({ name }) => name === "inbox-question");
  const choices = () => ["choice-41-a", "choice-41-b"].filter((id) => row(id)).length;
  const clickRow = (steps) => {
    const [[id]] = steps;
    assert.ok(row(id), `the Inbox has no row named ${id}`);
    press(id);
  };
  assert.equal(choices(), 0);
  clickRow(open);
  later(700);
  assert.equal(choices(), 2);
  clickRow(close);
  later(700);
  assert.equal(choices(), 0);
  clickRow(open);
  const fold = "choices-question-41";
  row(`${fold}-folded`).handlers.on_size_change({ height: 138 }, cx);
  cx.frames();
  t.mock.timers.tick(150);
  assert.ok(side.motion.lasts(fold) > 0, "still opening at the halfway press");
  assert.equal(choices(), 2);
  assert.ok(half, "the film needs the halfway press");
  clickRow(half);
  assert.equal(side.motion.folds.get(fold)?.open, false);
  later(700);
  assert.equal(choices(), 0);
});
test("the choices stay in the draw of the press on their Send, so there's something to close from", async (t) => {
  const {
    row,
    press,
    cx,
    side: {
      inbox: { answering },
    },
  } = await moving(t);
  press("question-row-10", "choice-10-b");
  row("inbox-list");
  const open = answering.opened;
  assert.ok(open);
  tap(row("send-10"), cx);
  row("inbox-list");
  assert.match(text(row("question-10")), /Sent 10B/);
  assert.equal(answering.opened, open);
  assert.ok(row("choice-10-a"));
  cx.frames();
  assert.equal(answering.opened, null);
});
test("a press on an answered question before it has gone opens it again, to change what was sent", async (t) => {
  const { row, later, press } = await moving(t);
  press("question-row-10", "choice-10-b", "send-10");
  await settle();
  press("question-row-10");
  later(5000);
  assert.ok(row("choice-10-a"), "it stays while it's open");
  press("choice-10-a");
  assert.equal(text(find(row("choice-10-a"), "send-10")), "Send");
});
test("an answer that's only slow never comes back: Nothing needs you stays, and Decided says it's on its way", async (t) => {
  const arrives = [],
    { row, later, press } = await moving(t, {
      hc: () => new Promise((resolve) => arrives.push(resolve)),
      files: { [BOARD]: board.replace(/- 9.*\n/, "").replace(/ In ~.*/, "") },
      shared: { "tc.docs.needs": [] },
    });
  press("question-row-10", "choice-10-b", "send-10");
  for (let i = 0; i < 4; i++) {
    row("inbox-list");
    later(2000);
  }
  assert.equal(inboxSays(row("section-answer")), "Inbox, clear");
  assert.equal(row("late-hq"), null);
  assert.match(text(row("section-decided")), /10B is on its way to HQ/);
  host.state.shared["tc.send.drafts"] = { t1: Date.now() };
  assert.match(text(row("late-hq")), /^10B waits for what you typed in HQSend both now$/);
  assert.doesNotMatch(text(row("section-decided")) || "", /on its way/);
  host.state.shared["tc.send.drafts"] = {};
  await settle();
  arrives[0]({ code: 0, stdout: "", stderr: "" });
  await settle();
  await settle();
  assert.doesNotMatch(text(row("section-decided")) || "", /on its way/);
});
test("an answer held up by a draft says so in one quiet line, until it goes", async (t) => {
  const waits = [],
    { row, later, says, press } = await moving(t, { hc: () => new Promise((resolve) => waits.push(resolve)) }),
    line = () => {
      const el = row("late-hq");
      return el && seen(el).replace(/Send both now$/, "");
    };
  host.state.shared["tc.send.drafts"] = { t1: Date.now() };
  press("question-row-10", "choice-10-b", "send-10");
  assert.ok(says().some((words) => /Sent 10B/.test(words)));
  later(3900);
  assert.equal(line(), null);
  later(200);
  later(800);
  assert.deepEqual([line(), row("question-10")], ["10B waits for what you typed in HQ", null]);
  assert.match(text(row("section-answer")), /^Inbox2/, "it asks nothing of you");
  press("question-row-9", "choice-9-a", "send-9");
  later(2000);
  later(800);
  assert.match(line(), /^10B waits/, "the next one has its own four seconds");
  later(3000);
  row("inbox-list");
  later(1000);
  assert.match(line(), /^9A and 10B wait for what you typed in HQ$/);
  await settle();
  waits.shift()({ code: 0, stdout: "", stderr: "" });
  await settle();
  await settle();
  assert.equal(line(), null, "nothing holds the next one until its own look says so");
  host.state.shared["tc.send.drafts"] = { t1: Date.now() };
  assert.match(line(), /^9A waits/);
  await settle();
  waits.shift()({ code: 1, stdout: "", stderr: '{"error":{"kind":"blocked"}}' });
  await settle();
  await settle();
  assert.deepEqual(
    [line(), /waiting on a prompt/.test(text(row("question-9"))), /^Inbox2/.test(text(row("section-answer")))],
    [null, true, true],
    "back, with why",
  );
});
test("an answered question opened again while its answer is on its way can't be changed yet, and stays open as it arrives", async () => {
  let ends;
  const { row, cx, sections, sent } = await answerHQ({
    hc: (args) => {
      sent.push(args);
      return new Promise((resolve) => {
        ends = resolve;
      });
    },
  });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  const { group, ask } = sections.inbox
    .answers()
    .groups.flatMap((group) => group.asks.map((ask) => ({ group, ask })))
    .find(({ ask }) => ask.id === "10");
  sections.answering.opened = `${group.id}|${ask.boardKey}`;
  sections.answering.settle(sections.inbox.answers().groups);
  assert.deepEqual([row("choice-10-a").handlers.on_click, row("send-10")], [undefined, null]);
  await settle();
  ends({ code: 0, stdout: "", stderr: "" });
  await settle();
  await settle();
  sections.answering.settle(sections.inbox.answers().groups);
  assert.ok(row("choice-10-a").handlers.on_click);
});
test("a question that's taken back, or a send that fails, never shows a check", async (t) => {
  const files = { [BOARD]: board, [PICKS]: "# Picks" },
    page = await moving(t, {
      files,
      readTextFile: async (path) => files[path] ?? null,
      hc: async () => ({ code: 1, stdout: "", stderr: "no" }),
    }),
    { row, checked, press, side, cx } = page;
  press("question-row-10", "choice-10-b", "send-10");
  await settle();
  assert.equal(checked("10"), false);
  assert.match(text(row("send-failed-10")), /Couldn't send/);
  assert.match(text(row("section-answer")), /^Inbox3/);
  files[BOARD] = board.replace(/- 9.*\n/, "");
  row("question-row-9");
  await side.inbox.load(cx);
  assert.ok(!row("question-row-9") || !checked("9"));
  page.later(300);
  assert.equal(row("question-row-9"), null, "and it doesn't wait");
});
// Only the sidebar consumes Home's queue, sometimes in another window or long after the press.
async function homePress(doc = null) {
  const { Pressed } = await loadMod("tc-docs/answer-rows.js"),
    { tell } = await loadMod("../shared/tell.js"),
    { HOME_ANSWERS } = await loadMod("../shared/home-data.js"),
    files = { [BOARD]: plain },
    { sections, sent, cx } = await answerHQ(
      doc ? { terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] } } : { files },
    ),
    { inbox } = sections,
    home = new Pressed(),
    card = () => inbox.forHome().items.find(({ number }) => number === (doc ? "1" : "10")),
    press = ({ id, answer }, letter, send = false, late = false, page = home) =>
      page.press(id, answer, letter, send, cx, late),
    take = async () => {
      inbox.fromHome(cx);
      cx.frames();
      await settle();
    };
  tell(HOME_ANSWERS, []);
  return { inbox, cx, files, card, press, take, sent, other: new Pressed() };
}
for (const stage of ["queued", "held"])
  test(`a ${stage} Home Send stops when another window has read a newer board`, async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: nextAt() });
    const { inbox, cx, files, card, press, take, sent } = await homePress(),
      other = await panel(cx, true);
    await other.load(cx);
    const before = card();
    press(before, "a");
    press(before, "a", true);
    if (stage === "held") inbox.fromHome(cx);
    t.mock.timers.tick(50);
    files[BOARD] = plain.replace("menu look", "Delete it?");
    await other.load(cx);
    assert.equal(inbox.answering.isBehind(before.answer.ask), true);
    await take();
    assert.deepEqual(sent, []);
  });
test("an older sidebar leaves a newer board's Home pick and Send for the window that read it", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: nextAt() });
  const { cx, files, press, take, sent } = await homePress(),
    other = await panel(cx, true);
  await other.load(cx);
  t.mock.timers.tick(50);
  files[BOARD] = plain.replace("menu look", "Delete it?");
  await other.load(cx);
  const fresh = other.inbox.forHome().items.find(({ number }) => number === "10");
  press(fresh, "b");
  press(fresh, "b", true);
  await take();
  assert.deepEqual(sent, []);
  other.inbox.fromHome(cx);
  cx.frames();
  await settle();
  assert.deepEqual(
    sent.map((args) => args[2].split("\n")[0]),
    ["10b"],
  );
});
test("refreshing an older sidebar can't erase a pick it hasn't seen", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: nextAt() });
  const { inbox, cx, files, card, press, take, sent, other } = await homePress(),
    old = await panel(cx, true);
  await old.load(cx);
  t.mock.timers.tick(50);
  files[BOARD] = plain.replace("menu look", "Delete it?");
  await inbox.load(cx);
  const before = card();
  press(before, "a");
  await take();
  const picked = card();
  old.inbox.forHome();
  press(before, "b", false, false, other);
  press(picked, "a", true);
  press(before, "b", true, false, other);
  await take();
  await take();
  assert.deepEqual(
    sent.map((args) => args[2].split("\n")[0]),
    ["10b"],
  );
});
for (const confirm of ["a", "b"])
  test(`a stale words-only Send between Home picks can't split them before Send ${confirm}`, async () => {
    const { Pressed } = await loadMod("tc-docs/answer-rows.js"),
      { inbox, card, press, take, sent, other } = await homePress();
    pickIn(inbox, "10", { pick: null, note: "Keep it" });
    const before = card();
    press(before, "a");
    press(before, null, true, false, new Pressed());
    press(before, "b", false, false, other);
    if (confirm === "a") press(before, "a", true);
    else press(before, "b", true, false, other);
    await take();
    await take();
    assert.deepEqual(
      sent.map((args) => args[2].split("\n")[0]),
      confirm === "a" ? [] : ["10b"],
    );
    if (confirm === "a") assert.deepEqual([card().answer.picked, card().answer.draft], ["b", "Keep it"]);
  });
for (const [when, separate, delay, earlier] of [
  ["later", true, 0, false],
  ["at once", false, 0, false],
  ["after a slow redraw", true, 4000, false],
  ["after several changes", false, 0, true],
])
  test(`a second window picking B before it hears about A rules out Send A ${when}`, async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: nextAt() });
    const { card, press, take, sent, other } = await homePress(),
      before = card();
    if (earlier) {
      press(before, "b");
      await take();
    }
    press(card(), "a");
    await take();
    const picked = card();
    t.mock.timers.tick(delay);
    press(before, "b", false, false, other);
    if (separate) await take();
    press(picked, "a", true);
    await take();
    assert.deepEqual(sent, []);
    assert.equal(card().answer.picked, "b");
    press(card(), "b", true, false, other);
    await take();
    assert.deepEqual(
      sent.map((args) => args[2].split("\n")[0]),
      ["10b"],
    );
  });
test("a pick from the old question can't displace the current Home pick before Send", async () => {
  const doc = asking(),
    { card, press, take, sent, other } = await homePress(doc),
    old = card(),
    next = structuredClone(doc);
  next.questions[0].title = "Where does sign-out go?";
  host.state.shared["tc.docs.questions"] = [next];
  const current = card();
  press(current, "b");
  press(old, "a", false, false, other);
  press(current, "b", true);
  await take();
  assert.deepEqual(
    sent.map((args) => args[2].split("\n")[0]),
    ["1b"],
  );
});
for (const [change, initial, pick, note] of [
  ["a different pick", "a", "b", "Keep it"],
  ["a cancelled pick", "a", null, "Keep it"],
  ["a different note", "a", "a", "Keep this instead"],
  ["a different pick and note", "a", "b", "Keep this instead"],
  ["a pick added to words alone", null, "b", "Keep it"],
])
  test(`Home's Send leaves ${change} in another window untouched`, async () => {
    const { inbox, cx, card, press, take, sent } = await homePress(),
      other = await panel(cx, true);
    await other.load(cx);
    pickIn(inbox, "10", { pick: initial, note: "Keep it" });
    const before = card();
    pickIn(other.inbox, "10", { pick, note });
    press(before, before.answer.picked, true);
    await take();
    assert.deepEqual(sent, []);
    assert.deepEqual([card().answer.picked, card().answer.draft], [pick, note]);
    press(card(), pick, true);
    await take();
    assert.equal(sent.length, 1);
    assert.equal(sent[0][2], `${pick ? `10${pick}\n` : ""}10: ${note}\n\nAnswered in the sidebar.`);
  });
for (const [what, change] of [
  ["recipient", (doc) => (doc.to.address = "t6")],
  ["question", (doc) => (doc.questions[0].title = "Where does sign-out go?")],
  ["other option", (doc) => (doc.questions[0].options[1].label = "Settings")],
]) {
  for (const stage of ["queued", "held"])
    test(`a ${stage} Home confirmation stops when a doc changes its ${what} under the same key`, async () => {
      const doc = asking(),
        { inbox, cx, card, press, take, sent } = await homePress(doc);
      pickIn(inbox, "1", { pick: "a", note: "On Friday" });
      const was = card(),
        now = structuredClone(doc);
      press(was, "a", true);
      if (stage === "held") inbox.fromHome(cx);
      change(now);
      host.state.shared["tc.docs.questions"] = [now];
      await take();
      assert.deepEqual(sent, []);
      assert.equal(card().id, was.id);
      assert.deepEqual([card().answer.picked, card().answer.draft], ["a", "On Friday"]);
      press(card(), "a", true);
      await take();
      assert.deepEqual(
        sent.map((args) => args[1]),
        [now.to.address],
      );
    });
}
for (const stage of ["queued", "held"])
  test(`a ${stage} Home Send takes the comments its card had as they were, and leaves any other a draft`, async () => {
    const doc = asking(),
      { inbox, cx, card, press, take, sent } = await homePress(doc);
    saysOn(doc, { c1: "More room.", c2: "Same words.", c3: "Take it away." });
    pickIn(inbox, "1", { pick: "a", note: "Friday" });
    assert.equal(card().answer.comments, 3);
    press(card(), "a", true);
    if (stage === "held") inbox.fromHome(cx);
    saysOn(doc, { c1: "Less room.", c2: "Same words.", c4: "One more thing." });
    await take();
    assert.equal(sent.length, 1);
    assert.match(sent[0][2], /^1a\n1: Friday/);
    assert.match(sent[0][2], /Same words\./);
    assert.doesNotMatch(sent[0][2], /room|Take it|One more/);
    assert.deepEqual(unsentIn(doc), ["Less room.", "One more thing."]);
  });
test("two answers sent at once from Home both go, on a doc with a comment", async () => {
  const doc = asking(),
    { inbox, cx, press, sent } = await homePress(doc);
  doc.questions.push({ ...structuredClone(doc.questions[0]), key: "k2", id: "2", title: "Which view?" });
  host.state.shared["tc.docs.questions"] = [doc];
  saysOn(doc, { c1: "More room." });
  for (const id of ["1", "2"]) pickIn(inbox, id, { pick: "a" });
  for (const one of inbox.forHome().items) press(one, "a", true);
  inbox.fromHome(cx);
  cx.frames();
  await spin();
  assert.equal(sent.length, 2);
  assert.deepEqual(sent.map(([, , words]) => words.split("\n")[0]).sort(), ["1a", "2a"]);
  assert.equal(sent.filter(([, , words]) => /More room\./.test(words)).length, 1);
});
test("a stale Home pick doesn't replace the starting choice of a fresh window", async () => {
  const { inbox, card, press, take, sent, other } = await homePress(),
    old = card();
  pickIn(inbox, "10", { pick: "a" });
  const fresh = card();
  press(old, "a");
  press(fresh, "b", false, false, other);
  press(fresh, "b", true, false, other);
  await take();
  assert.deepEqual(
    sent.map((args) => args[2].split("\n")[0]),
    ["10b"],
  );
});
test("a stale Home Send can't separate the other window's pick from its delayed Send", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: nextAt() });
  const { card, press, take, sent, other } = await homePress(),
    before = card();
  press(before, "a");
  press(before, "b", false, false, other);
  press(before, "a", true);
  press(before, "b", true, false, other);
  t.mock.timers.tick(4000);
  await take();
  await take();
  assert.deepEqual(
    sent.map((args) => args[2].split("\n")[0]),
    ["10b"],
  );
});
for (const [where, wait, late] of [
  ["at once", 0, false],
  ["after a slow draw", 4000, false],
  ["after Tour has moved on", 60_000, true],
])
  test(`one rapid Home pick and Send still go together ${where}`, async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: nextAt() });
    const { press, card, take, sent } = await homePress(),
      before = card();
    press(before, "a");
    press(before, "a", true, late);
    t.mock.timers.tick(wait);
    await take();
    assert.equal(sent.length, 1);
    assert.match(sent[0][2], /^10a\n/);
  });
test("another window can change a pick while Home's pick and Send are still queued", async () => {
  const { press, card, take, sent, cx } = await homePress(),
    other = await panel(cx, true);
  await other.load(cx);
  const before = card();
  press(before, "a");
  pickIn(other.inbox, "10", { pick: "b" });
  press(before, "a", true);
  await take();
  assert.deepEqual(sent, []);
  assert.equal(card().answer.picked, "b");
});
test("two Home windows can pick before either hears back, and only the last pick can be confirmed", async () => {
  const { press, card, take, sent, other } = await homePress(),
    before = card();
  press(before, "a");
  press(before, "b", false, false, other);
  press(before, "a", true);
  await take();
  assert.deepEqual(sent, []);
  assert.equal(card().answer.picked, "b");
  press(card(), "b", true, false, other);
  await take();
  assert.equal(sent.length, 1);
  assert.match(sent[0][2], /^10b\n/);
});
test("an answer pressed on Home's card is kept and sent as one from here, and only as that card had it", async (t) => {
  const { HOME_ANSWERS } = await loadMod("../shared/home-data.js"),
    { tell, told } = await loadMod("../shared/tell.js"),
    sent = [],
    files = { [BOARD]: board, [PICKS]: "# Picks" },
    { side, cx, later } = await moving(t, {
      files,
      readTextFile: async (path) => files[path] ?? null,
      shared: { "tc.docs.needs": [] },
      hc: async (args) => {
        sent.push(args);
        return { code: 0, stdout: "", stderr: "" };
      },
    }),
    { inbox } = side,
    card = () => inbox.forHome().items.find(({ number }) => number === "10"),
    press = async (more) => {
      const { id, answer } = card(),
        name = answer.options.find(({ letter }) => letter === more.letter)?.name ?? null;
      tell(HOME_ANSWERS, [{ id, name, note: "", at: Date.now(), ...more }]);
      inbox.fromHome(cx);
      later(20);
      await settle();
      await settle();
    };
  assert.equal(card().answer.to, "HQ");
  assert.ok(card().answer.options.every(({ gives }) => !/drops/i.test(gives)));
  await press({ letter: "b" });
  assert.equal(card().answer.picked, "b");
  assert.equal(sent.length, 0, "picked isn't sent");
  await press({ letter: null });
  assert.equal(card().answer.picked, null, "and taken back");
  await press({ letter: "b", name: "Something else", send: true });
  await press({ letter: "b", at: Date.now() - 60_000, send: true });
  await press({ letter: "b", at: Date.now() - 6500, send: true });
  assert.equal(card().answer.picked, null, "a card with other words, and a press its card has given up on, do nothing");
  const { board: read } = inbox;
  inbox.board = undefined;
  tell(HOME_ANSWERS, [{ id: "any" }]);
  inbox.fromHome(cx);
  assert.equal(told(HOME_ANSWERS).length, 1, "kept until the board was read");
  inbox.board = read;
  await press({ letter: "b", note: "words this question doesn't have", send: true });
  assert.equal(sent.length, 0);
  assert.equal(card().answer.picked, null);
  await press({ letter: "b" });
  await press({ letter: "b", send: true });
  assert.equal(sent.length, 1);
  assert.equal(card(), undefined);
  assert.deepEqual(told(HOME_ANSWERS), []);
  inbox.fromHome(cx);
  later(20);
  await settle();
  assert.equal(sent.length, 1, "it goes once");
});
test("words typed on Home are the Inbox's own draft, go with Send, and are kept whatever became of their question", async (t) => {
  const { HOME_ANSWERS } = await loadMod("../shared/home-data.js"),
    { tell, told } = await loadMod("../shared/tell.js"),
    sent = [],
    files = { [BOARD]: board, [PICKS]: "# Picks" },
    { side, cx, later } = await moving(t, {
      files,
      readTextFile: async (path) => files[path] ?? null,
      shared: { "tc.docs.needs": [] },
      hc: async (args) => {
        sent.push(args);
        return { code: 0, stdout: "", stderr: "" };
      },
    }),
    { inbox } = side,
    card = () => inbox.forHome().items.find(({ number }) => number === "10"),
    its = () => inbox.answers().groups[0].asks.find(({ id }) => id === "10"),
    kept = () => inbox.answering.kept(its()).note ?? "";
  let at = Date.now();
  const hand = (words, had = "", more = {}) => {
      const { id, answer } = card();
      return { id, words, had, ask: answer.ask, read: answer.read, at: ++at, ...more };
    },
    take = async (...presses) => {
      tell(HOME_ANSWERS, presses);
      inbox.fromHome(cx);
      later(20);
      await settle();
      await settle();
    };
  await take(hand("Two lists ", "", { at: 1e15 }));
  assert.deepEqual([kept(), card().answer.note, card().answer.draft], ["Two lists ", "Two lists", "Two lists "]);
  assert.equal(inbox.forHome().heard, 1e15, "and Home hears of it");
  at = 1e15;

  await take({ ...hand("Two lists, please", "Two lists ") });
  assert.equal(kept(), "Two lists, please", "over what that box had");
  inbox.answering.note(its(), "Two lists, please\nAnd no icons");
  await take(hand("Two lists, thanks", "Two lists, please"));
  assert.match(kept(), /And no icons/, "what came from its doc meanwhile stays");
  assert.match(kept(), /Two lists, thanks/);

  const { id } = card();
  await take({ id, name: null, letter: null, note: "Two lists, thanks", send: true, at: Date.now() });
  assert.equal(sent.length, 0, "a Send of other words than are kept waits for another press");
  await take(
    { ...hand("Only this", kept()) },
    { id, name: null, letter: null, note: "Only this", send: true, at: Date.now() },
  );
  assert.equal(sent.length, 1);
  assert.match(sent[0].join(" "), /Only this/);

  // Answered from here while they typed: what they wrote is an answer still to send.
  const ask = its();
  await take({ id, words: "One more thing", had: "Only this", ask, read: null, at: ++at });
  assert.deepEqual([kept(), Boolean(inbox.answering.kept(its()).sent)], ["One more thing", false]);

  // HQ took it off its board.
  await take({
    id: "question gone",
    words: "Not lost",
    had: "",
    ask: { ...card().answer.ask, id: "77", boardKey: "77|gone", key: "77|gone", title: "What was it?", options: [] },
    read: null,
    at: ++at,
  });
  assert.ok(
    host.state.shared["tc.side.answers"].wrote.some(({ note }) => note === "Not lost"),
    "over the list",
  );
  assert.deepEqual(told(HOME_ANSWERS), []);
});
test("words from Home take the place of what they were typed over also while HQ is closed or the question is gone", async (t) => {
  const { HOME_ANSWERS } = await loadMod("../shared/home-data.js"),
    { tell } = await loadMod("../shared/tell.js"),
    files = { [BOARD]: plain },
    { cx, sections } = await answerHQ({ files }),
    { inbox } = sections,
    item = () => inbox.forHome().items.find(({ number }) => number === "10"),
    { id, answer } = item();
  let at = Date.now();
  const hand = (words, had) => {
    tell(HOME_ANSWERS, [{ id, words, had, ask: answer.ask, read: answer.read, at: ++at }]);
    inbox.fromHome(cx);
  };
  const { letter, name } = answer.options[1];
  tell(HOME_ANSWERS, [{ id, letter, name, note: "", ask: answer.ask, read: answer.read, at: ++at }]);
  inbox.fromHome(cx);
  assert.equal(item().answer.picked, letter);
  hand("Yes, delete them", "");
  files[BOARD] = "## Needs you\n";
  await sections.load(cx);
  assert.equal(item(), undefined);
  hand("No, keep them", "Yes, delete them");
  hand("No, keep them all", "No, keep them");
  assert.deepEqual(
    host.state.shared["tc.side.answers"].wrote.map(({ note }) => note),
    ["No, keep them all"],
  );
  files[BOARD] = plain;
  await sections.load(cx);
  inbox.part(theme(), false, 480, cx);
  assert.deepEqual([item().answer.draft, item().answer.picked], ["No, keep them all", letter]);
});
test("an answer in words from Home goes while the one to another question is still on its way", async (t) => {
  const { HOME_ANSWERS } = await loadMod("../shared/home-data.js"),
    { tell } = await loadMod("../shared/tell.js"),
    files = { [BOARD]: board, [PICKS]: "# Picks" },
    sent = [],
    goes = [],
    { side, cx, later } = await moving(t, {
      files,
      readTextFile: async (path) => files[path] ?? null,
      shared: { "tc.docs.needs": [] },
      hc: (args) => {
        sent.push(args.join(" "));
        return new Promise((done) => goes.push(() => done({ code: 0, stdout: "", stderr: "" })));
      },
    }),
    { inbox } = side,
    items = inbox.forHome().items.filter(({ answer }) => answer),
    hand = async ({ id, answer }, words) => {
      const at = Date.now();
      tell(HOME_ANSWERS, [
        { id, words, had: "", ask: answer.ask, read: answer.read, at },
        { id, name: null, letter: null, note: words, send: true, at },
      ]);
      inbox.fromHome(cx);
      later(20);
      await settle();
    };
  await hand(items[0], "The first");
  await hand(items[1], "The second");
  while (goes.length) {
    goes.shift()();
    for (let i = 0; i < 4; i++) await settle();
  }
  assert.match(sent.join("\n"), /The first[^]*The second/);
});
test("a question keeps its thread on Home where the Inbox goes on with its words, and one from another session with its number has its own", async () => {
  const files = { [BOARD]: plain },
    { cx, sections } = await answerHQ({ files }),
    thread = async (line) => {
      files[BOARD] = `## Needs you\n- ${line}.\n`;
      await sections.load(cx);
      return sections.inbox.forHome().items.find(({ number }) => number === "10").thread;
    },
    first = await thread("10. nav-menu: menu look (a, pick: three sections / b: one list)");
  assert.equal(await thread("10. nav-menu: menu look? (a, pick: three sections / b: one list)"), first);
  assert.equal(await thread("10. nav-menu: how should the menu open on a phone? (a, pick: from the side)"), first);
  assert.notEqual(await thread("10. fonts: which font? (a, pick: Inter / b: Geist)"), first);
});
test("words typed on Home wait while their question's answer is on its way, with what was pressed after them", async (t) => {
  const { HOME_ANSWERS, heardOf } = await loadMod("../shared/home-data.js"),
    { tell, told } = await loadMod("../shared/tell.js"),
    files = { [BOARD]: board, [PICKS]: "# Picks" },
    { side, cx } = await moving(t, {
      files,
      readTextFile: async (path) => files[path] ?? null,
      shared: { "tc.docs.needs": [] },
    }),
    { inbox } = side,
    { id, answer } = inbox.forHome().items.find(({ number }) => number === "10"),
    words = { id, words: "Later", had: "", ask: answer.ask, read: answer.read, at: Date.now() };
  const pick = { id, name: null, letter: null, note: "Later", send: true, at: Date.now() };
  inbox.answering.holds = () => true;
  tell(HOME_ANSWERS, [words, pick]);
  inbox.fromHome(cx);
  assert.deepEqual(told(HOME_ANSWERS), [words, pick]);
  assert.ok(heardOf(inbox.forHome(), id) < words.at, "so Home goes on showing them");
  // Another's, later, is kept meanwhile.
  const other = inbox.forHome().items.find((item) => item.answer && item.id !== id);
  inbox.answering.holds = (_group, ask) => ask.id === "10";
  tell(HOME_ANSWERS, [
    words,
    { id: other.id, words: "Now", had: "", ask: other.answer.ask, read: null, at: words.at + 9 },
  ]);
  inbox.fromHome(cx);
  assert.deepEqual(
    [told(HOME_ANSWERS), inbox.forHome().heard, inbox.forHome().held],
    [[words], words.at + 9, { [id]: words.at - 1 }],
    "which it hears of at once",
  );
  delete inbox.answering.holds;
  inbox.fromHome(cx);
  assert.deepEqual(told(HOME_ANSWERS), []);
  assert.deepEqual([inbox.forHome().heard, inbox.forHome().held], [words.at + 9, {}]);
  assert.equal(inbox.forHome().items.find(({ number }) => number === "10").answer.note, "Later");
});
test("a question pressed on Home opens in the Inbox, in the folded sidebar's card too, and nothing about it says where HQ is", async (t) => {
  const { HOME_ANSWERS } = await loadMod("../shared/home-data.js"),
    { tell } = await loadMod("../shared/tell.js"),
    { side, cx, row } = await moving(t, {
      files: { [BOARD]: board, [PICKS]: "# Picks" },
      shared: { "tc.docs.needs": [] },
    }),
    { inbox } = side;
  row("inbox-list");
  const items = inbox.forHome().items.filter(({ kind }) => kind === "question"),
    { id, address } = items.find(({ number }) => number === "10");
  assert.equal(address, undefined);
  const show = () => {
    tell(HOME_ANSWERS, [{ id, show: true, at: Date.now() }]);
    inbox.fromHome(cx);
  };
  inbox.answering.opened = null;
  show();
  assert.match(inbox.answering.opened, /10/);
  assert.ok(row("choice-10-b"), "with its choices");
  inbox.narrow = true;
  inbox.answering.opened = null;
  show();
  assert.ok(inbox.card.open);
  assert.match(inbox.answering.opened, /10/);
});
test("the window's light is red while something needs you, green for a moment as the last of it is settled, then calm", async (t) => {
  const { inbox } = (await moving(t)).side,
    { LINGERS } = await loadMod("../shared/finish.js"),
    SETTLED_MS = LINGERS.light,
    said = [];
  const cx = { timer: { after: (_ms, run) => run() } };
  const now = (red, more = 0) => {
    t.mock.timers.tick(more);
    Object.assign(inbox, { known: true, red });
    inbox.lights(cx);
    return said[said.push(lightNow()) - 1];
  };
  assert.equal(now(false), "calm", "nothing was settled, so there's nothing to be glad of");
  assert.equal(now(true), "needs");
  assert.equal(now(false), "settled");
  assert.equal(now(false, SETTLED_MS - 1), "settled");
  assert.equal(now(false, 1), "calm");
  const sees = (visible) => (host.state.window = { ...host.state.window, visible });
  sees(false);
  assert.equal(now(false, 10 * SETTLED_MS), "calm", "a look while the window is out of sight brings no green back");
  now(true);
  now(false);
  now(false, 10 * SETTLED_MS);
  sees(true);
  assert.equal(now(false), "settled", "it waits until you can see it");
  assert.equal(now(false, SETTLED_MS), "calm", "and then for its whole moment");
  now(true);
  now(false);
  assert.equal(now(true), "needs", "and something new ends it at once");
  inbox.known = false;
  inbox.red = false;
  inbox.lights(cx);
  assert.equal(lightNow(), "needs", "while it doesn't know yet, it says nothing");
  const all = (open) => (inbox.answers = () => ({ open, requests: [], missed: [] }));
  all(0);
  inbox.lightsAlone(cx);
  assert.equal(lightNow(), "settled", "with the sidebar hidden it's known without a draw");
  all(1);
  inbox.lightsAlone(cx);
  assert.equal(lightNow(), "needs");
  t.mock.timers.reset();
});
for (const how of ["is asked by its doc instead", "moves with its doc"])
  test(`one question that ${how} while its answer is on its way is still one, so no confetti`, async (t) => {
    for (const key of ["confetti", "confetti-dealt"]) localStorage.removeItem(key);
    const doc = asking(),
      [q] = doc.questions,
      moves = how.startsWith("moves"),
      ends = [];
    const files = {
      [BOARD]: moves
        ? "## Needs you\n"
        : `## Needs you\n- ${q.id}. nav: ${q.title} (${q.options.map((o) => `${o.letter}${o.recommended ? ", pick" : ""}: ${o.label}`).join(" / ")}). In ~/.claude/plans/picks.md.\n`,
      [PICKS]: "# Picks",
    };
    const page = await moving(t, {
        files,
        readTextFile: async (path) => files[path] ?? null,
        shared: { "tc.docs.needs": [], "tc.docs.questions": [{ ...doc, questions: [q] }] },
        hc: () => new Promise((resolve) => ends.push(resolve)),
      }),
      { row, press, later } = page,
      n = moves ? `${PICKS}-k1` : "1";
    row("inbox-list");
    press(`question-row-${n}`, `choice-${n}-a`, `send-${n}`);
    await settle();
    row("inbox-list");
    if (moves) {
      const to = { ...doc, questions: [q], key: "/moved/picks.md", path: "/moved/picks.md" },
        { [doc.key]: kept, ...rest } = host.state.shared["tc.docs.answers"];
      host.state.shared["tc.docs.answers"] = { ...rest, [to.key]: kept };
      docsHas(to);
    } else {
      files[BOARD] = "## Needs you\n";
      await page.side.inbox.load(page.cx);
    }
    row("inbox-list");
    later(1000);
    row("inbox-list");
    assert.equal(ends.length, 1);
    ends.forEach((end) => end({ code: 0, stdout: "", stderr: "" }));
    await settle();
    await settle();
    for (let i = 0; i < 6; i++) {
      row("inbox-list");
      later(1000);
    }
    assert.ok(!localStorage.getItem("confetti"));
    assert.equal(page.side.inbox.confetti.many, 0, "the Inbox is clear, so it starts over");
  });
test("folded, agents that stop asking count as they do open: each empty Inbox starts over, and one that was closed isn't dealt with", async (t) => {
  const stopped = (...names) =>
      names.map((name) => ({
        address: `t-${name}`,
        name,
        state: "live",
        status: "blocked",
        pane: `p-${name}`,
        program: claude,
      })),
    at = (...names) => names.map((name) => ({ ...stopped(name)[0], status: "working" }));
  const files = { [BOARD]: "## Needs you\n" },
    lies = async (...steps) => {
      for (const key of ["confetti", "confetti-dealt"]) localStorage.removeItem(key);
      const page = await moving(t, {
        terminals: [hq, ...stopped("nav", "tax")],
        agents: stopped("nav", "tax"),
        files,
        readTextFile: async (path) => files[path] ?? null,
        shared: { "tc.docs.needs": [] },
      });
      page.row("inbox-list"); // Drawn open first, so what was in it is remembered.
      host.state.sidebarWidth = 44;
      page.draw();
      for (const now of steps) {
        host.state.terminals = [hq, ...now];
        host.state.agents = now;
        for (let i = 0; i < 4; i++) {
          page.later(1000);
          page.draw();
        }
      }
      t.mock.timers.reset();
      return Boolean(localStorage.getItem("confetti"));
    };
  assert.equal(await lies(at("nav", "tax")), true, "both dealt with");
  assert.equal(await lies([]), false, "both closed");
  assert.equal(await lies([...at("nav"), ...stopped("tax")], at("nav")), false, "one dealt with and one closed");
  assert.equal(await lies([], stopped("one"), at("one"), stopped("two"), at("two")), false, "each came alone");
});
test("while the pointer is on the Inbox no row moves or leaves, and once it goes or rests for five seconds they catch up", async (t) => {
  const files = { [BOARD]: board, [PICKS]: "# Picks" },
    page = await moving(t, { files, readTextFile: async (path) => files[path] ?? null }),
    { row, later, cx, side, tick, checked } = page;
  host.state.window = { visible: true, active: true };
  const part = () => row("sheet-inbox-part").handlers,
    ids = () =>
      findAll(row("inbox-list"), (n) => /^question-row-\d+$|^needs-(?!open).*\.md$/.test(n.elementId ?? "")).map(
        (n) => n.elementId,
      ),
    write = async (lines) => {
      files[BOARD] = `## Needs you\n${lines.join("\n")}\n`;
      await side.inbox.load(cx);
    };
  const nine = "- 9. hq: save the rule (pick a: yes).",
    ten = board.split("\n")[2],
    eight = "- 8. hq: push it? (a, pick: yes / b: no)",
    before = ids();
  part().on_hover(true, cx);
  assert.equal(before.length, 3);
  await write([eight, ten]); // A new one on top, and one HQ dropped.
  assert.deepEqual(ids(), before);
  assert.match(text(row("section-answer")), /^Inbox3/, "the count is what's so");
  part().on_hover(false, cx);
  side.split.still.moves("agents");
  later(50);
  assert.deepEqual(ids(), before, "on its way to the agents it's on neither for a moment");
  side.split.still.leaves("agents", cx, () => {});
  later(50);
  row("question-row-9");
  later(500);
  assert.deepEqual([Boolean(row("question-row-8")), row("question-row-9")], [true, null]);

  // A doc dealt with says so in its place, and goes with the rest.
  part().on_hover(true, cx);
  host.state.shared["tc.docs.list"] = needs;
  host.state.shared["tc.docs.needs"] = [needs[0]];
  assert.ok(checked(needs[1].path));
  later(3000);
  row("inbox-list");
  later(700);
  assert.ok(row(`needs-${needs[1].path}`));
  later(1400);
  tick();
  await write([nine, eight, ten]);
  assert.ok(row("question-row-9"), "a pointer left lying there holds nothing");
  later(500);
  assert.equal(row(`needs-${needs[1].path}`), null);
});
test("a question HQ took back under the pointer keeps its place and can't be answered", async (t) => {
  const { row, press, write } = await pointed(t);
  press("question-row-10");
  assert.ok(row("choice-10-b"));
  await write();
  assert.deepEqual(
    [text(row("says-10")), row("choice-10-b").handlers.on_click, row("send-10")],
    ["Nav menuNo longer asked", undefined, null],
  );
  press("question-row-9");
  assert.deepEqual([text(row("says-9")), row("choice-9-a")], ["HQNo longer asked", null]);
});
test("an answer that doesn't go takes its row back at once with the pointer still on it, in its own place", async (t) => {
  let fails;
  const page = await pointed(t, 362, {
      hc: () =>
        new Promise((done) => {
          fails = () => done({ code: 1, stdout: "", stderr: "down" });
        }),
    }),
    { row, press, later, cx } = page;
  const order = () => {
    const all = text(row("inbox-list"));
    return [/One list or three|HQ/, /Nav menu/].map((one) => all.search(one));
  };
  press("question-row-9", "choice-9-a", "send-9");
  cx.frames?.();
  later(100);
  row("inbox-list");
  await settle();
  assert.match(text(row("says-9")), /Sent 9A/);
  fails();
  for (let i = 0; i < 6; i++) await settle();
  assert.match(text(row("says-9")), /Your pick 9A/);
  assert.ok(row("send-9"), "and it can be sent again");
  const [nine, ten] = order();
  assert.ok(nine >= 0 && nine < ten, "over the one under it, as before");
  assert.match(text(row("inbox-list")), /Couldn't send to HQ: down/);
});
test("Use all recommended leaves out a question that waits out of sight", async (t) => {
  const { row, press, write, over, later } = await pointed(t);
  await write(NINE, TEN, "- 12. hq: delete the old copies? (a, pick: yes / b: no)");
  assert.equal(row("question-row-12"), null);
  assert.doesNotMatch(row("recommend-all").tip, /12a/);
  press("recommend-all");
  assert.equal(row("send-all").tip, "Sends 9A, 10A to HQ");
  over(false);
  later(50);
  assert.match(row("recommend-all").tip, /^Pick 12A$/m, "it's there to take once you can see it");
});
test("Use all recommended leaves out a question that can't be undone", async (t) => {
  const { row, press, write, over, later } = await pointed(t);
  await write(NINE, TEN, "- 12. hq: delete the old copies? It can't be undone (a, pick: yes / b: no)");
  over(false);
  later(50);
  assert.ok(row("question-row-12"));
  assert.match(row("recommend-all").tip, /^Pick 9A, 10A$/m);
  assert.match(row("recommend-all").tip, /12 can't be undone, so it needs its own answer/);
  assert.equal(text(row("recommend-all")), "Use 2", "never all, with one it leaves");
  assert.doesNotMatch(text(row("question-row-12")), /its own answer/);
  press("recommend-all");
  assert.equal(row("send-all").tip, "Sends 9A, 10A to HQ");
  assert.match(text(row("question-row-12")), /Can't be undone, so it needs its own answer/, "and then it says why");
  press("question-row-12", "choice-12-a");
  assert.doesNotMatch(text(row("question-row-12")), /its own answer/);
});
test("Use all recommended says which question it leaves for having nothing to pick", async (t) => {
  const { row, press, write, over, later } = await pointed(t);
  await write(NINE, TEN, "- 12. hq: which two fonts go?");
  over(false);
  later(50);
  assert.match(row("recommend-all").tip, /^Pick 9A, 10A$/m);
  assert.match(row("recommend-all").tip, /12 has nothing to pick, so it needs your own words/);
  assert.equal(text(row("recommend-all")), "Use 2", "never all, with one it leaves");
  assert.doesNotMatch(text(row("question-row-12")), /your own words/);
  press("recommend-all");
  assert.match(text(row("question-row-12")), /Nothing to pick here, so it needs your own words/);
});
test("something to do isn't said to need your own words, since it has its Done", async (t) => {
  const { row, press, write, over, later } = await pointed(t);
  await write(NINE, TEN, "- 12. hq (to do): remove the two fonts");
  over(false);
  later(50);
  assert.doesNotMatch(row("recommend-all").tip, /your own words/);
  assert.equal(text(row("recommend-all")), "Use 2", "never all, with one it leaves");
  press("recommend-all");
  assert.doesNotMatch(text(row("question-row-12")), /your own words/);
  assert.ok(row("done-12"));
});
test("Use all recommended names no question with nothing to pick that's live or set aside", async (t) => {
  const { setAside } = await loadMod("../shared/at-rest.js"),
    { row, press, write, over, later, side, cx } = await pointed(t);
  await write(
    NINE,
    TEN,
    "- 12. hq: which two fonts go?",
    "- 13. hq: how should the page read",
    "- **14.** fonts (live now): serif reading font",
  );
  over(false);
  const asks = side.inbox.answers().groups.flatMap((group) => group.asks);
  for (const number of ["10", "13"]) setAside(`question ${asks.find(({ id }) => id === number).boardKey}`, "hq");
  for (let i = 0; i < 4; i++) {
    later(1000);
    row("inbox-list");
    cx.frames?.();
  }
  assert.match(row("recommend-all").tip, /^Pick 9A$/m);
  assert.match(row("recommend-all").tip, /12 has nothing to pick, so it needs your own words/);
  press("recommend-all");
  assert.match(text(row("question-row-12")), /Nothing to pick here/, "though a set-aside one still has a pick to take");
  assert.doesNotMatch(text(row("question-row-14")) ?? "", /Nothing to pick here/);
});
test("a sent question holds its place while the pointer is on the Inbox, however long it rests, so a click lands where it was aimed", async (t) => {
  const { row, later, press, cx, tick, side } = await moving(t),
    part = () => row("sheet-inbox-part").handlers;
  host.state.window = { visible: true, active: true };
  part().on_hover(true, cx);
  part().on_mouse_move({}, cx);
  side.split.still.rests("lists", true, cx);
  press("question-row-10", "choice-10-b", "send-10");
  await settle();
  press("question-row-9");
  for (let i = 0; i < 16; i++) {
    later(500);
    tick();
    assert.ok(row("question-row-10"), `still there ${(i + 1) / 2}s on`);
  }
  assert.equal(side.split.still.isHeld, false, "the list itself let go after five seconds");
  let drew = 0;
  side.split.still.told = () => {
    drew++;
  };
  part().on_hover(false, cx);
  side.split.still.rests("lists", false, cx);
  later(50);
  assert.ok(drew, "and leaving asks for the draw it goes in");
  row("question-row-10");
  later(500);
  assert.equal(row("question-row-10"), null);
});
test("sent answers go in the activity log as one decision, and answers that didn't go don't", async () => {
  const logged = [],
    answers = [],
    exec = async (_command, args) => {
      for (const arg of args) if (arg.startsWith("--answers=")) answers.push(...JSON.parse(arg.slice(10)));
      if (args[2] === "decided") logged.push(args.slice(3).filter((arg) => !arg.startsWith("--answers=")));
      return { code: 0, stdout: "{}", stderr: "" };
    };
  const { row, cx } = await answerHQ({
    exec,
    files: { [BOARD]: board.replace("nav-menu:", "nav-menu (t2):"), [PICKS]: "# Picks" },
    terminals: [
      { ...hq, labels: { ...hq.labels, "tc.session": "boss" } },
      { address: "t2", name: "nav-menu", state: "live", program: claude, labels: { "tc.session": "worker" } },
    ],
  });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  await settle();
  assert.deepEqual(
    answers.map(({ to, asker }) => [to, asker]),
    [["t1", "worker"]],
  );
  assert.deepEqual(logged, [
    [
      "--more=10. Menu look. Picked b, one list. Over a, three sections.",
      "--by=nav-menu",
      `--link=${PICKS}`,
      "--",
      "10b: One list. Menu look",
    ],
  ]);
  const failed = await open({ exec, hc: async () => ({ code: 1, stdout: "", stderr: "no" }) });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(failed.row(id), failed.cx);
  await settle();
  assert.equal(logged.length, 1);
});
test("an answer to a board line with only letters is logged as its doc's question, whose choices it was picked from", async () => {
  const titles = [],
    exec = async (_command, args) => {
      if (args[2] === "decided") titles.push(args.at(-1));
      return { code: 0, stdout: "{}", stderr: "" };
    };
  for (const line of ["(pick a)", "(a / b, pick b)", "(a, pick: three sections / b: one list)"]) {
    const { row, cx } = await answerHQ({
      exec,
      files: { [BOARD]: board.replace("(a, pick: three sections / b: one list)", line), [PICKS]: "# Picks" },
      shared: worded("Blue", "Red", "Which color?"),
    });
    for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
    await settle();
  }
  assert.deepEqual(titles, ["10b: Red. Which color?", "10b: Red. Which color?", "10b: Red. Menu look"]);
});
test("a sent answer can be changed and sent again, and stays sent after a restart", async () => {
  const { row, cx, sent } = await answerHQ();
  for (const id of ["question-row-9", "choice-9-a"]) click(row(id), cx);
  click(row("send-9"), cx);
  await settle();

  const again = await panel(cx, false),
    at = (id) => find({ children: again.rows(theme(), 362) }, id);
  await again.load(cx);
  setLatest(again);
  assert.equal(at("question-row-9"), null, "it left, and stays gone");
  assert.equal(went("9"), "Save the ruleHQSent 9A: yes");
  click(at("question-row-10"), cx);
  click(at("choice-10-a"), cx);
  click(at("choice-10-b"), cx);
  click(at("choice-10-b"), cx);
  assert.equal(at("send-10"), null, "a second click takes a pick back");
  reopen("9", cx);
  click(at("choice-9-a"), cx);
  assert.match(text(at("question-row-9")), /Sent \d+:\d\d[ap]m$/, "the same choice again changes nothing");
  assert.equal(sent.length, 1);
});
test("a send that fails says why and keeps the picks, and one under way can't be sent twice or changed", async () => {
  let finish;
  const { row, cx } = await open({
    hc: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  for (const id of ["question-row-10", "choice-10-a", "send-10"]) click(row(id), cx);
  assert.deepEqual([row("question-10"), text(row("section-answer"))], [null, "Inbox2Use recommended"]);

  await settle();
  finish({ code: 1, stdout: "", stderr: '{"error":{"kind":"blocked"}}' });
  await settle();
  assert.match(text(row("send-failed-10")), /^Couldn't send to HQ: it's waiting on a prompt/);
  assert.deepEqual([row("send-10").tip, text(row("section-answer"))], ["To HQ", "Inbox3Use recommended"]);
  click(row("question-row-10"), cx);
  click(row("choice-10-b"), cx);
  assert.equal(row("send-failed-10"), null);
});
test("an answer to a question HQ took off the board is forgotten", async () => {
  const files = { [BOARD]: board },
    { row, cx, sections } = await open({ files });
  for (const id of ["question-row-10", "choice-10-a"]) click(row(id), cx);
  files[BOARD] = null;
  await sections.load(cx);
  files[BOARD] = board;
  await sections.load(cx);
  assert.ok(row("send-10"), "a board that couldn't be read for a moment changes nothing");

  files[BOARD] = board.replace(/- 10.*\n/, "");
  await sections.load(cx);
  assert.deepEqual(host.state.shared["tc.side.answers"].said, {});
});
test("a row says whose it is, and a click on the name goes to that session while it's live", async () => {
  const menu = { address: "t2", state: "live", name: "nav-menu", program: claude },
    doc = {
      path: `${HOME}/docs/builtins-audit/plan.md`,
      title: "What ships",
      ask: "One line in the `builtins-audit` session.",
      at: Date.now(),
    };
  const { row, cx } = await open({
    terminals: [hq, menu],
    agents: [{ address: "t2", pane: "p2" }],
    shared: { "tc.docs.needs": [doc] },
  });
  click(row("owner-10"), cx);
  assert.deepEqual(host.ran.at(-1), ["pane.focus", { pane: "p2" }]);
  assert.equal(row("owner-10").tip, undefined, "it isn't cut, so there's nothing to add");
  // Its session has closed, so its task's folder names it, with nowhere to go.
  assert.equal(text(row(`says-${doc.path}`)), "Builtins auditOne line in the builtins-audit session.");
  assert.equal(row(`owner-${doc.path}`).handlers.on_click, undefined);
  assert.equal(row(`needs-${doc.path}`).tip, undefined, "a tooltip would open over the card");

  // A ticket's folder is in capitals and its session isn't.
  const ticket = { ...doc, path: `${HOME}/docs/ABC-12/plan.md` },
    its = await open({
      terminals: [hq, { ...menu, name: "abc-12" }],
      agents: [{ address: "t2", pane: "p2" }],
      shared: { "tc.docs.needs": [ticket] },
    });
  assert.equal(text(its.row(`owner-${ticket.path}`)), "ABC-12");
  click(its.row(`owner-${ticket.path}`), its.cx);
  assert.deepEqual(host.ran.at(-1), ["pane.focus", { pane: "p2" }]);

  const planner = {
    address: "t3",
    state: "live",
    labels: { "tc.agent": "audit-two", "tc.plan": doc.path.replaceAll("/", "\\") },
    program: claude,
  };
  const live = await open({
    terminals: [hq, planner, { ...planner, address: "t4", state: "exited" }],
    agents: [],
    shared: { "tc.docs.needs": [doc] },
  });
  assert.equal(text(live.row(`owner-${doc.path}`)), "Audit two", "a live session that calls it its plan comes first");
  click(live.row(`owner-${doc.path}`), live.cx);
  assert.equal(windowOf(host.ran.at(-1)), "t3");

  const loose = await open({ terminals: [hq], shared: { "tc.docs.needs": [needs[1]] } });
  assert.equal(text(loose.row(`says-${needs[1].path}`)), "Choose.", "a doc in no task's folder says only what it asks");
  assert.equal(loose.row(`owner-${needs[1].path}`), null);
});
test("a name two sessions share goes to this computer's newest, and another machine's plan isn't this one's doc", async () => {
  const at = (address, created_ms, more) => ({
      address,
      state: "live",
      name: "nav-menu",
      program: claude,
      created_ms,
      ...more,
    }),
    doc = { path: `${HOME}/docs/ABC-1/plan.md`, title: "Plan", ask: "Choose.", at: Date.now() };
  const { row, cx } = await open({
    terminals: [
      hq,
      at("vps/t3", 9),
      at("t2", 1),
      at("t4", 5),
      at("t6", 8, { state: "exited" }),
      { ...at("vps/t9", 7), name: "far", labels: { "tc.plan": "~/docs/ABC-1/plan.md" } },
    ],
    agents: [],
    shared: { "tc.docs.needs": [doc] },
  });
  click(row("owner-10"), cx);
  assert.equal(windowOf(host.ran.at(-1)), "t4");
  assert.equal(text(row(`owner-${doc.path}`)), "ABC-1");

  const planned = (address, created_ms, name) => ({
    ...at(address, created_ms),
    name,
    labels: { "tc.plan": doc.path },
  });
  const two = await open({
    terminals: [hq, planned("t2", 1, "old"), planned("t4", 5, "new")],
    shared: { "tc.docs.needs": [doc] },
  });
  assert.equal(text(two.row(`owner-${doc.path}`)), "New");
});
test("with no HQ, a doc's questions are answered here and go to the session that asked", async () => {
  const { ids, row, cx, sent } = await answerHQ({
    terminals: [],
    shared: { "tc.docs.needs": needs, "tc.docs.questions": [asking()] },
  });
  assert.deepEqual(ids(), ["section-answer", `question-${PICKS}-k1`, `row-needs-${needs[1].path}`]);

  click(row(`question-row-${PICKS}-k1`), cx);
  assert.equal(text(row(`choice-${PICKS}-k1-a`)), "AThe page you came fromRecommendedIt's what people expect.");
  click(row(`choice-${PICKS}-k1-a`), cx);
  assert.equal(host.state.shared["tc.docs.answers"][asking().key].said.k1.pick, "a", "kept where Docs keeps it");
  click(row(DOC_ID), cx);
  await settle();

  assert.deepEqual(sent, [["send", "t5", '1a\n\nAnswered in the sidebar, on "Picks".']]);
  assert.deepEqual(host.ran, [[`tc-docs.answered=${PICKS}`, undefined]]);
});
test("a title change during a sidebar send keeps the asking session on the answer", async () => {
  const answers = [],
    worker = {
      address: "t5",
      name: "fix-sign-in",
      state: "live",
      program: claude,
      labels: { "tc.session": "original" },
    },
    { row, cx } = await open({
      terminals: [worker],
      shared: { "tc.docs.needs": needs, "tc.docs.questions": [asking()] },
      hc: async () => {
        host.state.terminals = [{ ...worker, name: "sign-in-fixed" }];
        return { code: 0, stdout: "", stderr: "" };
      },
      exec: async (_, args) => {
        if (args[2] === "decided") answers.push(...JSON.parse(args.find((a) => a.startsWith("--answers=")).slice(10)));
        return { code: 0, stdout: "{}", stderr: "" };
      },
    });
  for (const id of [`question-row-${PICKS}-k1`, `choice-${PICKS}-k1-a`, DOC_ID]) click(row(id), cx);
  await settle();
  assert.deepEqual(
    answers.map(({ to, asker }) => [to, asker]),
    [["t5", "original"]],
  );
});
const TWO = (n, title) => ({ ...asking().questions[0], id: String(n), key: `${title}${n}`, title: `${title} ${n}?` });
test("with HQ here too, a doc's own questions have their choices, each doc's under its title, and go to its session", async () => {
  const other = `${HOME}/docs/export/plan.md`,
    docs = [
      asking({ questions: [TWO(1, "Name"), TWO(2, "Name")] }),
      asking({
        key: "~/docs/export/plan.md",
        path: other,
        title: "Export",
        to: { address: "t6", name: "export" },
        questions: [TWO(1, "Date")],
      }),
    ];
  const { ids, row, cx, sent, sections } = await answerHQ({
    files: { [BOARD]: "## Needs you\n" },
    shared: { "tc.docs.needs": [needs[0], { ...needs[0], path: other, title: "Export" }], "tc.docs.questions": docs },
  });
  const asks = sections.inbox.answers().groups.map(({ to, title, asks }) => [to.address, title, asks.length]);
  assert.deepEqual(asks, [
    ["t5", "Picks", 2],
    ["t6", "Export", 1],
  ]);
  assert.deepEqual(
    ids().filter((id) => /^(question|row-needs)/.test(id)),
    [`question-${PICKS}-Name1`, `question-${PICKS}-Name2`, `question-${other}-Date1`],
  );
  click(row(`question-row-${other}-Date1`), cx);
  click(row(`choice-${other}-Date1-a`), cx);
  click(row(`send-${other}-Date1`), cx);
  await settle();
  assert.deepEqual(sent, [["send", "t6", '1a\n\nAnswered in the sidebar, on "Export".']]);
});
test("a doc's question that HQ puts on its board shows once, there, with what was picked in the doc", async () => {
  const files = { [BOARD]: "## Needs you\n", [PICKS]: "# Picks" },
    { ids, row, cx, sections } = await answerHQ({
      files,
      shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": docWith([LOOK]) },
    });
  click(row(`question-row-${PICKS}-k10`), cx);
  click(row(`choice-${PICKS}-k10-b`), cx);
  files[BOARD] = board;
  await sections.load(cx);
  redraw(sections.inbox, cx);
  assert.deepEqual(
    ids().filter((id) => /k10|question-10|row-needs/.test(id)),
    ["question-10"],
  );
  const { groups } = sections.inbox.answers(),
    ask = groups[0].asks.find(({ id }) => id === "10");
  assert.equal(sections.answering.answer(ask).pick, "b");
});
test("a doc whose session has closed, with more than four questions, or with choices that can't be read stays one row", async () => {
  const [one] = asking().questions,
    five = [1, 2, 3, 4, 5].map((n) => ({ ...one, id: String(n), key: `k${n}` }));
  for (const more of [{ to: { address: null, name: "gone" } }, { questions: five }, { whole: false }]) {
    const { ids } = await open({
      terminals: [],
      shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": [asking(more)] },
    });
    assert.deepEqual(ids(), ["section-answer", `row-needs-${PICKS}`]);
  }
});
test("a board question its doc also asks has the doc's choices and the note written there, and still says it was sent once the doc drops it", async () => {
  const doc = asking({ questions: [{ ...asking().questions[0], id: "10" }] }),
    state = {
      "tc.docs.questions": [doc],
      "tc.docs.answers": { [doc.key]: { said: { k1: { pick: "b", note: "for now" } } } },
    };
  const page = await answerHQ({ shared: state });
  const { row, cx, sent } = page;
  click(row("question-row-10"), cx);
  assert.equal(text(row("choice-10-b")), "BHomeSend");
  latest.inbox.write(cx);
  assert.equal(row("own-10") && ownBox().value(), "for now");
  click(row("send-10"), cx);
  await settle();
  assert.deepEqual(sent, [["send", "t1", "10b (Home)\n10: for now\n\nAnswered in the sidebar."]]);

  reopen("10", cx);
  page.tick();
  host.state.shared["tc.docs.questions"] = [];
  assert.ok(row("choice-10-b"), "it stays open as the doc changes");
  assert.match(text(row("question-row-10")), /lookNav menuSent \d+:\d\d[ap]m$/, "open, its choices show which");
  assert.equal(text(row("choice-10-b")), "BHome");
  latest.inbox.write(cx);
  assert.equal(ownBox().value(), "for now");
  click(row("question-row-10"), cx);
  assert.match(went("10"), /lookNav menuSent 10B: Home. for now$/);
});
test("with no HQ running an old board asks nothing, and the docs still show", async () => {
  for (const terminals of [[], [{ ...hq, state: "finished" }], [{ ...hq, program: { name: "pwsh", agent: false } }]]) {
    const { ids } = await open({ terminals });
    assert.deepEqual(ids(), ["section-answer", ...needs.map((d) => `row-needs-${d.path}`)]);
  }
});
test("a board of an HQ on another machine asks nothing here", async () => {
  const { ids } = await open({ terminals: [{ ...hq, address: "vps/t1" }], shared: {} });
  assert.deepEqual(ids(), EMPTY);
});
// The Inbox's heading in words, and whether it has the check that says nothing needs you.
const inboxSays = (el) => `${text(el)}${find(el, "inbox-clear") ? ", clear" : ""}`;
test("questions that can't be read are never called clear", async () => {
  const none = { terminals: [hq], shared: {} },
    empty = { [BOARD]: "## Needs you\n\n- A note with no number." };
  const says = async (state) => inboxSays((await open({ ...none, ...state })).row("section-answer"));
  assert.equal(await says({ files: empty }), "Inbox, clear");
  assert.equal(await says({ files: empty, shared: { "tc.marks": { t1: "wrong" } } }), "Inbox1 agent went wrong");
  const unread = "InboxCouldn't read HQ's questions";
  for (const [why, state, line] of [
    ["HQ runs and has no board", { files: {} }, unread],
    ["HQ is on another machine", { files: empty, terminals: [{ ...hq, address: "vps/t1" }] }, unread],
    ["a second HQ is on another machine", { files: empty, terminals: [hq, { ...hq, address: "vps/t1" }] }, unread],
    [
      "a numbered line isn't in the board's shape",
      { files: { [BOARD]: "## Needs you\n\n- 9. Save the rule or not?" } },
      unread,
    ],
    [
      "the board asks, and its HQ is being replaced",
      { terminals: [{ ...hq, labels: { "tc.agent": "hq-retired" } }] },
      "InboxHQ closed with 2 questions open",
    ],
    [
      "the same with one",
      { files: { [BOARD]: "## Needs you\n\n- 9. ui: Save the rule (a, pick: yes / b: no)" }, terminals: [] },
      "InboxHQ closed with 1 question open",
    ],
    // Known in a moment, so nothing flashes by first.
    [
      "Herdr lost this computer's terminals",
      { files: empty, machines: [{ name: null, layout: "unavailable" }] },
      "Inbox",
    ],
    [
      "another machine is still connecting",
      {
        files: empty,
        machines: [
          { name: null, layout: "ready" },
          { name: "vps", layout: "loading" },
        ],
      },
      "Inbox",
    ],
  ])
    assert.equal(await says(state), line, why);
  assert.equal(
    await says({
      files: empty,
      machines: [
        { name: null, layout: "ready" },
        { name: "vps", layout: "unavailable" },
      ],
    }),
    "Inbox, clear",
    "an offline machine asks nothing now",
  );
});
test("what HQ holds is known only together with its questions, never while their docs are looked up", async () => {
  const { sections, cx } = await answerHQ({
      files: {
        [BOARD]: "## Needs you\n- 10. fonts: the serif font? In ~/.claude/plans/picks.md.\n",
        [PICKS]: "# Picks",
      },
    }),
    { inbox } = sections,
    during = [];
  inbox.held = undefined;
  inbox.onDocsPage = async () => {
    during.push(inbox.held);
    return true;
  };
  await inbox.load(cx);
  assert.deepEqual(during, [undefined]);
  assert.ok(inbox.held);
});
test("docs that never open hold up neither HQ's questions nor what was decided, and only those are let be", async (t) => {
  const stuck = ["/fake/home/docs/stuck/plan.md", "/fake/home/docs/other/plan.md"],
    reads = [],
    { sections, cx } = await open({ files: { [BOARD]: "## Needs you\n" } }),
    { readTextFile } = host.state;
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  host.state.readTextFile = async (path) => {
    if (path === BOARD)
      return `## Needs you\n- 9. fonts: which font? In ~/docs/stuck/plan.md.\n- 10. menu: which look? In ~/docs/other/plan.md.\n- 11. tabs: which side? In ~/.claude/plans/picks.md.\n- 12. tabs: what color? In ~/docs/stuck/plan.md.\n`;
    if (path === PICKS) return (reads.push(path), "# Picks");
    if (!stuck.includes(path)) return readTextFile(path);
    reads.push(path);
    return new Promise(() => {});
  };
  let waited = 0;
  const its = {
    ...cx,
    sleep: async (ms) => {
      await new Promise(setImmediate);
      waited += ms;
      t.mock.timers.tick(ms);
    },
  };
  await sections.inbox.load(its);
  assert.deepEqual(
    sections.inbox.questions.map(({ number, doc }) => [number, doc]),
    [
      ["9", stuck[0]],
      ["10", stuck[1]],
      ["11", PICKS],
      ["12", stuck[0]],
    ],
  );
  assert.ok(waited < 2500, `both were waited for at once, not ${waited}ms`);
  const asked = (path) => reads.filter((one) => one === path).length;
  await sections.inbox.load(its);
  assert.deepEqual([...stuck, PICKS].map(asked), [1, 1, 2], "one that opens is still asked after");
  t.mock.timers.tick(10 * 60_000);
  await sections.inbox.load(its);
  assert.deepEqual(stuck.map(asked), [2, 2], "and they are again after ten minutes");
});
test("a board that can't be read for a moment keeps its questions, and is read again soon", async () => {
  const { sections, cx, row } = await open({ shared: {} }),
    read = host.state.readTextFile;
  const before = text(row("section-answer"));
  assert.match(before, /^Inbox/);
  host.state.readTextFile = async () => {
    throw new Error("busy");
  };
  await sections.load(cx);
  assert.equal(text(row("section-answer")), before);
  host.state.readTextFile = async (path) => (path === BOARD ? "## Needs you\n" : read(path));
  await cx.after.pop()(cx);
  await new Promise((done) => setTimeout(done));
  assert.equal(inboxSays(row("section-answer")), "Inbox, clear");
  host.state.readTextFile = async () => {
    throw new Error("busy");
  };
  await sections.load(cx);
  assert.equal(
    text(row("section-answer")),
    "InboxCouldn't read HQ's questions",
    "clear a moment ago, and not known now",
  );

  const failed = await open({
    terminals: [],
    shared: {},
    readTextFile: async () => {
      throw new Error("busy");
    },
  });
  assert.equal(text(failed.row("section-answer")), "InboxCouldn't read HQ's questions", "not known yet");
});
test("a question that comes in while HQ is on autopilot is in the Inbox without a sound, and doesn't ring later", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const on = `${HOME}/.local/state/hq/autopilot`,
    one = (n) => `- ${n}. nav-menu: question ${n} (a, pick: yes / b: no).\n`,
    files = { [BOARD]: "## Needs you\n" + one(1) };
  const { sections, cx, tick, row } = await open({ files, shared: {}, window: { platform: "windows", active: false } });
  sections.inbox.rings.from = 0; // It has been open a while.
  let told = 0;
  host.state.exec = async () => (told++, { code: 0, stdout: "", stderr: "" });
  tick();
  const rang = async (change) => {
    const before = [(host.sounds ??= 0), told];
    change();
    await sections.load(cx);
    tick();
    return [host.sounds - before[0], told - before[1]];
  };
  const ask = (n) => () => (files[BOARD] += one(n));
  assert.deepEqual(await rang(ask(2)), [1, 1]);
  assert.deepEqual(await rang(() => (ask(3)(), (files[on] = "1798130114\n"))), [0, 0], "one that came with the file");
  assert.deepEqual(await rang(ask(4)), [0, 0]);
  assert.ok(row("question-row-4"), "it's there all the same");
  assert.deepEqual(await rang(() => (ask(5)(), delete files[on])), [0, 0], "one saved as the file went");
  t.mock.timers.tick(60_000);
  assert.deepEqual(await rang(ask(6)), [1, 1]);
  // Whether it's on couldn't be read, so that's asked again, once.
  const read = host.state.readTextFile,
    waits = cx.after.length;
  host.state.readTextFile = async (path) => {
    if (path === on) throw new Error("busy");
    return read(path);
  };
  await sections.load(cx);
  assert.equal(cx.after.length, waits + 1);
});
test("while an autopilot that came on by itself is on, a question rings only when you're at the computer again", async () => {
  const on = `${HOME}/.local/state/hq/autopilot`,
    one = (n) => `- ${n}. nav-menu: question ${n} (a, pick: yes / b: no).\n`;
  for (const platform of ["windows", "macos"])
    for (const [idle, byItself, rings] of [
      ["4", true, 1],
      ["3000", true, 0],
      ["", true, 0],
      ["4", false, 0],
    ]) {
      const files = { [BOARD]: "## Needs you\n" + one(1), [on]: `1798130114\n${byItself ? "by itself\n" : ""}` },
        { sections, cx, tick } = await open({ files, shared: {}, window: { platform, active: false } });
      let told = 0;
      host.state.exec = async (_program, args) => {
        const asks = /LastInput|HIDIdle/.test(args.at(-1));
        if (!asks) told++;
        return { code: 0, stdout: asks ? `${idle}\n` : "", stderr: "" };
      };
      tick(); // What's there from the start is known, and doesn't ring.
      sections.inbox.rings.from = 0;
      host.sounds = 0;
      files[BOARD] += one(2);
      await sections.load(cx);
      tick();
      await settle();
      await settle();
      assert.deepEqual([host.sounds, told], [rings, rings], `${platform} ${idle} ${byItself}`);
    }
});
test("a second answer sent while the first is on its way goes right after it, once, and waits where the first didn't go", async () => {
  for (const code of [0, 1]) {
    const went = [],
      waits = [],
      { row, cx } = await open({
        hc: (args) => {
          went.push(args[2]);
          return new Promise((resolve) => waits.push(() => resolve({ code, stdout: "", stderr: "" })));
        },
      });
    for (const id of ["question-row-10", "choice-10-b", "send-10", "question-row-9", "choice-9-a", "send-9"])
      click(row(id), cx);
    await settle();
    assert.deepEqual(
      [went.length, row("question-9"), row("question-10")],
      [1, null, null],
      "both look sent, though the second one's turn hasn't come",
    );
    waits.shift()();
    await settle();
    row("question-9");
    assert.equal(went.length, code ? 1 : 2);
    if (code) {
      assert.ok(row("send-9").handlers.on_click);
      assert.ok(row("send-failed-10"));
      continue;
    }
    assert.match(went[1], /^9a\n/);
    waits.shift()();
    await settle();
    assert.equal(went.length, 2);
  }
});
