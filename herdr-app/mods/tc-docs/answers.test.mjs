import { InputState, ScrollHandle } from "../../test/fake-modules/gpui-base.mjs";
import { paste } from "../../test/paste.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import {
  host,
  loadMod,
  nested,
  find,
  findAll,
  kids,
  saidOf,
  icons,
  text,
  style,
  saidNow,
} from "../../test/fake-host.mjs";
import { RAW } from "../../test/fake-modules/gpui-kit.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const settle = () => new Promise((resolve) => setImmediate(resolve));
const PLANS = "/fake/home/.claude/plans",
  KEY = "~/.claude/plans/picks.md";
const PICKS =
  "# Picks\n\nVerdict: needs you: two questions.\n\n## 20. Which direction?\n\n- **a. The list.** Recommended: it's quicker.\n- **b. The reader.** Nicest.\n\n## 21. Answer here?\n\n- **a. Yes.** Recommended: it's closer.\n- **b. No.** Stay in chat.\n";
const HQ = {
  address: "t14",
  name: "hq",
  state: "live",
  labels: { "tc.agent": "hq" },
  report: { app: "claude-code" },
  cwd: "/work",
  created_ms: 1,
};

// The page open on the doc, with HQ as the session that asked.
async function open({
  body = PICKS,
  terminals = [HQ],
  from = { address: "t14", name: "hq" },
  hc,
  dir = PLANS,
  ...state
} = {}) {
  const files = { "picks.md": body },
    sent = [],
    copied = [],
    KEY = `${dir.replace("/fake/home", "~")}/picks.md`;
  host.reset({
    appHome: tempFolder("docs-answers-"),
    window: { platform: "macos", visible: true },
    exec: async () => ({
      code: 0,
      stdout: Object.entries(files)
        .map(([name, b]) => `${Date.now()} ${b.length} ${dir}/${name}`)
        .join("\n"),
      stderr: "",
    }),
    readTextFile: async (path) => files[path.slice(path.lastIndexOf("/") + 1)] ?? null,
    hc:
      hc ??
      (async (args) => {
        sent.push(args);
        return { code: 0, stdout: "", stderr: "" };
      }),
    terminals,
    shared: from ? { "tc.docs.answers": { [KEY]: { from, said: {} } } } : {},
    ...state,
  });
  const cx = {
    new: (View, props) => nested(View, props, cx),
    bind_keys() {},
    notify() {},
    theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }),
    stop_propagation() {},
    // Herdr throws on one below 0.
    sleep: async (ms) => assert.ok(ms >= 0, `a wait of ${ms}`),
    write_to_clipboard: (words) => copied.push(words),
    focus_handle: () => ({ focus() {} }),
    ticks: [],
    timer: { every: (_ms, fn) => cx.ticks.push(fn), after() {} },
  };
  cx.spawn = (fn) => {
    fn(cx);
  };
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    docs = new Docs();
  docs.init(null, cx);
  docs.born = Infinity; // As if made for whatever a test asks it.
  docs.pieces.ahead = Infinity; // The whole doc, so a test finds any piece of it.
  await settle();
  docs.width = 1400;
  docs.show(KEY, cx);
  const q =
    docs.doc().blocks.length &&
    (await loadMod("tc-docs/questions.js")).questionsIn(docs.doc()).map((found) => found.key);
  const draw = () => docs.render(cx),
    at = (id) => find(draw(), id),
    // As far apart as two presses that are both meant.
    click = async (id) => {
      docs.answers.turnedAt = 0;
      at(id).handlers.on_click({}, cx);
      await settle();
    };
  const type = (nth, words) => {
    const { input } = docs.answers.notes.get(`${KEY}|${q[nth]}`);
    input.set_value(words);
    input.listeners.change({}, cx);
    return input;
  };
  return {
    docs,
    cx,
    files,
    q,
    sent,
    copied,
    draw,
    at,
    click,
    type,
    choice: (nth, letter) => `choice-${q[nth]}-${letter}`,
  };
}
// All the bar over the page says, line by line.
const lines = (page) => page.at(`float-${page.docs.doc().key}-in`)[RAW].children.map((n) => text(n)),
  bar = (page) => lines(page).join("");

// Which piece the page has gone to, with each 100 tall: where the last step put what it scrolls to.
function landing({ docs, cx }) {
  const gone = [],
    scroll = docs.scrolls.get(KEY);
  cx.notify = () => {
    const to = docs.glide.at.get(scroll);
    if (to) gone.push(Math.round(to.top / 100));
  };
  return gone;
}

test("the sidebar's button opens the doc at its question, once the doc is drawn", async () => {
  const page = await open(),
    { docs, cx, q } = page,
    scrolled = landing(page),
    { blocks } = docs.doc();
  docs.scrolls.get(KEY).content = 1e4;
  docs.me = "p";
  const ask = (question, at) => {
    saidNow["tc.docs.open"] = { path: `${PLANS}/picks.md`, question, pane: docs.me, at };
    docs.takeHandoff(cx);
    docs.arrive(cx);
  };
  const title = (words) => blocks.findIndex((block) => block.text?.includes(words)) + 1;
  ask("21", Date.now());
  assert.deepEqual(scrolled, [], "where it is isn't known yet");
  [null, ...blocks].forEach((_block, i) => docs.heights.set(`${KEY}|${i}`, 100));
  docs.arrive(cx);
  await settle();
  assert.equal(scrolled.at(-1), title("Answer here?"));
  docs.arrive(cx);
  ask(q[0], Date.now() + 1);
  await settle();
  assert.equal(scrolled.at(-1), title("Which direction?"), "by its key where it has no number");
  const before = docs.scrolls.get(KEY).scrolledTo.length;
  ask("99", Date.now() + 2);
  await settle();
  assert.equal(docs.scrolls.get(KEY).scrolledTo.length, before, "one that has gone leaves the doc where it was");
});

test("Send looks the same with nothing picked, and then sends nothing, goes to the first open question and says so in its field", async () => {
  const page = await open(),
    { docs, q } = page,
    hint = (nth) => text(page.at(`hint-${q[nth]}`)),
    shiny = () => Boolean(find(page.at("answers-send"), "answers-send-words")),
    before = hint(0),
    gone = [];
  docs.goToChange = (_doc, stop) => gone.push(stop.head);
  assert.ok(shiny(), "from the start");
  await page.click("answers-send");
  assert.match(hint(0), /^Pick one of these, or write your own/);
  docs.answers.lacks = null;
  docs.answers.turnedAt = 0;
  docs.sendOn(docs.doc(), page.cx); // Its keys do the same.
  assert.deepEqual([page.sent, page.copied], [[], []]);
  assert.match(hint(0), /^Pick one of these, or write your own/);
  assert.equal(hint(1), before, "only the one it went to");
  assert.equal(gone.length, 2);
  await page.click(page.choice(0, "b"));
  assert.doesNotMatch(hint(0), /^Pick one/, "a pick is the answer");
  assert.ok(shiny());
  await page.click("answers-send");
  assert.ok(page.sent.length + page.copied.length > 0);
});

test("what Send waits for is said once: a pick taken back, or coming back to the doc, doesn't bring it up again", async () => {
  const page = await open(),
    { docs, q, cx } = page,
    said = () => /^Pick one of these/.test(text(page.at(`hint-${q[0]}`)));
  docs.goToChange = () => {};
  await page.click("answers-send");
  assert.ok(said());
  await page.click(page.choice(0, "b"));
  await page.click(page.choice(0, "b"));
  assert.ok(!said());
  await page.click("answers-send");
  assert.ok(said());
  docs.show(null, cx);
  docs.show(KEY, cx);
  assert.ok(!said());
});

test("more typed under a question that went, and sent at once, goes though another is still open", async () => {
  const page = await open(),
    { docs, cx } = page;
  await page.click(page.choice(0, "b"));
  await page.click("answers-send");
  await settle();
  const count = () => page.sent.length + page.copied.length,
    before = count();
  assert.ok(before > 0);
  page.type(0, "but smaller");
  docs.answers.turnedAt = 0;
  docs.sendOn(docs.doc(), cx);
  await settle();
  assert.equal(docs.answers.lacks, null);
  assert.equal(count(), before + 1);
});

test("with one answer sent and another open, Send is no dim Sent: it goes to the open one", async () => {
  const page = await open();
  page.docs.goToChange = () => {};
  await page.click(page.choice(0, "b"));
  await page.click("answers-send");
  await settle();
  assert.match(text(page.at("answers-send")), /^Send to/);
  await page.click("answers-send");
  assert.match(text(page.at(`hint-${page.q[1]}`)), /^(Pick one|Write your answer)/);
});

test("a question taller than the page lands with its field over the bar, and any other where a step puts it", async () => {
  const { landing: step, landingEnd } = await loadMod("tc-docs/changes.js");
  assert.equal(landingEnd({ from: 100, bottom: 800 }, 500) + 700, 500 - 24);
  assert.equal(landingEnd({ from: 100, bottom: 300 }, 600), step({ from: 100, bottom: 300 }, 600));
});

function captureDecisions(answers, logged = []) {
  const list = host.state.exec;
  host.state.exec = async (command, args, ...more) => {
    if (args?.[2] === "decided") {
      answers.push(...JSON.parse(args.find((arg) => arg.startsWith("--answers=")).slice(10)));
      logged.push(args.slice(3).filter((arg) => !arg.startsWith("--answers=")));
      return { code: 0, stdout: "", stderr: "" };
    }
    return list(command, args, ...more);
  };
}

test("answers sent from the doc go in the activity log as one decision", async () => {
  const page = await open({ terminals: [{ ...HQ, labels: { ...HQ.labels, "tc.session": "original" } }] }),
    answers = [],
    logged = [];
  captureDecisions(answers, logged);
  await page.click(page.choice(0, "b"));
  await page.click(page.choice(1, "a"));
  await page.click("answers-send");
  await settle();
  assert.deepEqual(
    answers.map((a) => a.asker),
    ["original", "original"],
  );
  assert.deepEqual(logged, [
    [
      "--more=20. Which direction? Picked b, The reader. Over a, The list.\n21. Answer here? Picked a, Yes. Over b, No.",
      "--by=hq",
      `--link=${PLANS}/picks.md`,
      "--",
      "20b and 21a: The reader; Yes",
    ],
  ]);
});

test("a second click on a choice takes it back, and Send does nothing with no answer", async () => {
  const page = await open();
  await page.click(page.choice(0, "a"));
  await page.click(page.choice(0, "a"));
  assert.match(bar(page), /^0 of 2 answered/);
  await page.click("answers-send");
  assert.deepEqual(page.sent, []);
});

test("the arrow in a doc's field sends the written answer, and leaves a batch to the bar", async () => {
  const page = await open(),
    arrow = `note-send-${page.q[0]}`;
  page.type(0, "  ");
  assert.equal(page.at(arrow), null);
  page.type(0, "Both views");
  assert.ok(find(page.at(`note-${page.q[0]}`), arrow), "the written answer has a Send in its field");
  await page.click(page.choice(1, "a"));
  assert.equal(page.at(arrow), null);
  await page.click(page.choice(1, "a"));
  await page.click(arrow);
  assert.deepEqual(page.sent, [["send", "t14", '20: Both views\n\nAnswered in Docs, on "Picks".']]);
});

test("a doc's arrow leaves a follow-up on another answer for the bar", async () => {
  const page = await open();
  await page.click(page.choice(1, "a"));
  await page.click("answers-send");
  page.type(0, "Only this answer");
  const send = page.at(`note-send-${page.q[0]}`).handlers.on_click;
  page.type(1, "A follow-up still being edited");
  page.docs.answers.turnedAt = 0;
  send({}, page.cx);
  await settle();
  assert.equal(page.sent.length, 1, "only the original pick went");
  assert.equal(page.docs.answers.waiting(page.docs.doc()).length, 2);
});

test("a doc's arrow never takes another window's edit of a comment that's open here", async () => {
  const page = await open(),
    doc = page.docs.doc(),
    comment = { id: "c1", on: { kind: "p", key: "k", text: "x" }, text: "Already sent", sent: 5 },
    { keepComments, commentsOn } = await loadMod("../shared/doc-comments.js");
  keepComments(doc, { list: [comment] });
  page.docs.comments.edit(doc, comment.id);
  page.type(0, "Only this answer");
  const send = page.at(`note-send-${page.q[0]}`).handlers.on_click;
  keepComments(doc, { drafts: [{ id: comment.id, on: comment.on, text: "Still editing" }] });
  send({}, page.cx);
  await settle();
  assert.deepEqual(page.sent, [["send", "t14", '20: Only this answer\n\nAnswered in Docs, on "Picks".']]);
  assert.equal(commentsOn(doc).drafts[0].text, "Still editing");
});

for (const when of ["before", "after"]) {
  test(`a doc's arrow can't send a comment added just ${when} the press`, async () => {
    const page = await open(),
      id = `note-send-${page.q[0]}`,
      queued = [];
    page.type(0, "Only this answer");
    const send = page.at(id).handlers.on_click,
      press = () => send({}, { ...page.cx, spawn: (work) => queued.push(work) });
    if (when === "after") press();
    host.state.shared["tc.docs.comments"] = {
      [KEY]: {
        list: [{ id: "c1", on: { kind: "p", key: "k", text: "x" }, text: "Still editing" }],
        drafts: [],
        gone: [],
      },
    };
    if (when === "before") press();
    for (const work of queued) await work(page.cx);
    assert.deepEqual(page.sent, []);
    assert.equal(page.at(id), null);
  });
}

test("nothing is sent before Send, and then every answer goes as one message and the doc stops asking", async () => {
  const page = await open();
  await page.click(page.choice(0, "b"));
  page.type(1, "both, for now");
  assert.deepEqual(page.sent, []);
  await page.click("answers-send");
  assert.deepEqual(page.sent, [["send", "t14", '20b\n21: both, for now\n\nAnswered in Docs, on "Picks".']]);
  assert.match(text(page.draw()), /You picked 20B21 is with HQ.*BThe readerSent \S+.*With HQsince \S+both, for now/s);
  assert.match(bar(page), /^All sent to HQ at \d+:\d\d[ap]m(?:Close doc)?$/);
  const hq = host.state.terminals.find((k) => k.address === "t14");
  hq.turn = 1;
  assert.doesNotMatch(bar(page), /is on it/, "not known when it went, so nothing is claimed");
});

test("it says HQ is on what was sent only once HQ has begun a turn since", async () => {
  const page = await open({ body: PICKS }),
    hq = host.state.terminals.find((k) => k.address === "t14");
  hq.turn = 4;
  await page.click("recommend");
  await page.click("answers-send");
  assert.doesNotMatch(bar(page), /on it/);
  const least = () => style(page.at("answer-told"), "min_w");
  assert.ok(!least(), "no room kept at rest for a longer receipt");
  hq.turn = 5;
  assert.match(
    bar(page),
    /^HQ is on it, sent at \d+:\d\d[ap]mClose doc$/,
    "in place of the other, so it names HQ once",
  );
  assert.ok(!least(), "no space left behind by the receipt");
});

test("sending some leaves the rest open, and what was sent can't change or go twice", async () => {
  const page = await open();
  await page.click(page.choice(0, "b"));
  await page.click("answers-send");
  assert.equal(find(page.draw(), "undo-done"), null, "one question is still open");
  assert.equal(page.at(page.choice(0, "a")), null, "the answered one is folded to what was picked");
  await page.click(page.choice(1, "a"));
  await page.click("answers-send");
  assert.deepEqual(
    page.sent.map(([, , words]) => words.split("\n")[0]),
    ["20b", "21a"],
  );
});

test("a question says where it stands at its heading and in On this page", async () => {
  const page = await open({ body: `${PICKS}\n## Notes\n\nMore.\n` }),
    { docs } = page,
    { theme } = await loadMod("../test/fake-modules/herdr.mjs"),
    marks = () => {
      page.draw();
      return docs.asks.map(({ at }) => {
        const row = page.at(`stands-${at}`),
          head = docs.standsAt(theme(), docs.doc(), at)?.el;
        return [row, head].map((el) => el && [...icons(el).map(() => "check"), text(el)].filter(Boolean).join(" "));
      });
    };
  assert.deepEqual(marks(), [
    ["", ""],
    ["", ""],
  ]);
  await page.click(page.choice(1, "b"));
  assert.deepEqual(marks()[1], ["check You picked B", "check You picked B"]);
  page.type(0, "Something else");
  assert.deepEqual(marks()[0], ["check You added a note", "check You added a note"]);
  await page.click(page.choice(0, "a"));
  await page.click("answers-send");
  assert.deepEqual(marks(), [
    ["check", undefined],
    ["check", undefined],
  ]);
});

test("a heading over two questions says the one furthest from done, as On this page does", async () => {
  const two = PICKS.replace("## 20. Which direction?\n\n- **a.", "## Picks\n\n- **1a.")
      .replace("- **b. The reader", "- **1b. The reader")
      .replace("## 21. Answer here?\n\n- **a.", "- **2a.")
      .replace("- **b. No", "- **2b. No"),
    page = await open({ body: `${two}\n## Notes\n\nMore.\n\n## Later\n\nMore.\n` }),
    { docs } = page,
    { theme } = await loadMod("../test/fake-modules/herdr.mjs"),
    says = () => {
      page.draw();
      const { at } = docs.asks[0];
      return [page.at(`stands-${at}`), docs.standsAt(theme(), docs.doc(), at)?.el].map(
        (el) => el && icons(el).length > 0,
      );
    };
  page.draw();
  assert.deepEqual(
    docs.asks.map(({ at }) => at),
    [docs.asks[0].at, docs.asks[0].at],
    "both are under one heading",
  );
  await page.click(page.choice(0, "a"));
  assert.deepEqual(says(), [false, false], "the second is still open");
  await page.click(page.choice(1, "b"));
  assert.deepEqual(says(), [true, true]);
  assert.equal(text(page.at(`stands-${docs.asks[0].at}`)), "You picked A and B");
});

// Counted, not timed, so a busy computer can't fail it: 3,325 when each mark went through every question again, and 2,600 since.
test("a long doc's marks don't look up every answer again for each question", async () => {
  const asks = Array.from(
      { length: 25 },
      (_, i) => `## ${i + 20}. Which one?\n\n- **a. This.** Recommended: why.\n- **b. That.** No.\n`,
    ),
    page = await open({ body: `# Picks\n\nVerdict: needs you: pick.\n\n${asks.join("\n")}` }),
    { answers } = page.docs,
    { since } = answers;
  page.docs.pieces.ahead = 0; // With no time left either, it draws the same pieces on any computer.
  page.docs.pieces.enough = 0;
  for (let i = 0; i < 30; i++) page.draw();
  let looks = 0;
  answers.since = function (...asked) {
    looks++;
    return since.apply(this, asked);
  };
  page.draw();
  answers.since = since; // Finding a mark below draws again.
  assert.ok(looks > 0 && looks < 2900, `${looks} look-ups in one draw`);
  assert.ok(page.at(`stands-${page.docs.asks[24].at}`), "the last of the 25 has its mark in the list");
});

test("Use all recommended fills only what was left alone", async () => {
  const page = await open();
  await page.click(page.choice(0, "b"));
  await page.click("recommend");
  assert.equal(page.at("recommend"), null, "nothing is left for it");
  await page.click("answers-send");
  assert.equal(page.sent[0][2].split("\n")[0], "20b 21a");
});

test("Use all recommended leaves out one that can't be undone, and takes one that only removes something", async () => {
  const ask = (n, about) =>
    `## ${n}. Question ${n}?\n\n${about}\n\n- **a. Yes.** Recommended: it fits.\n- **b. No.** It stays.\n\n`;
  const page = await open({
    body: `# Picks\n\nVerdict: needs you: two questions.\n\n${ask(20, "**Takes away:** the old fonts.")}${ask(21, "**Takes away:** the old repo. It can't be undone.")}`,
  });
  assert.equal(text(page.at("recommend")), "Use 1 recommended", "never all, with one it leaves");
  assert.match(page.at("recommend").tip, /^21 can't be undone, so it needs its own answer/);
  assert.equal(
    text(page.draw()).split("needs its own answer").length,
    2,
    "said under the one it leaves, and only there",
  );
  await page.click("recommend");
  assert.equal(page.at("recommend"), null, "nothing is left for it");
  await page.click("answers-send");
  assert.equal(page.sent[0][2].split("\n")[0], "20a");
  const { parseDoc } = await loadMod("tc-docs/docs.js"),
    { questionsIn } = await loadMod("tc-docs/questions.js"),
    under = parseDoc(
      "t.md",
      `# T\n\n${ask(1, "Old.")}**Takes away:** the repo. It can't be undone.\n\n${ask(2, "New.")}## Notes\n\nThis can't be undone.\n`,
      2026,
    );
  assert.deepEqual(
    questionsIn(under).map((q) => Boolean(q.alone)),
    [true, false],
    "said under its choices it counts, and past the question it doesn't",
  );
});

// A doc of three questions with words between them, each piece 100 tall in a view of `tall`, as a page that has been drawn.
async function measured({ tall = 500, body, ...more } = {}) {
  const ask = (n) => `## ${n}. Question ${n}?\n\n- **a. Yes.** Recommended: it fits.\n- **b. No.** It stays.\n\n`,
    words = "Words.\n\nMore words.\n\n".repeat(3);
  const page = await open({
      body:
        body ?? `# Picks\n\nVerdict: needs you: three questions.\n\n${words}${[1, 2, 3].map(ask).join(words)}${words}`,
      ...more,
    }),
    { docs, cx } = page,
    scroll = docs.scrolls.get(KEY),
    { blocks } = docs.doc();
  let y = 0;
  Object.assign(scroll, {
    content: 1e4,
    offset: () => ({ x: 0, y }),
    viewport_size: () => ({ width: 1400, height: tall }),
  });
  [null, ...blocks].forEach((_block, i) => docs.heights.set(`${KEY}|${i}`, 100));
  page.draw();
  // Where a question's heading is, from the top of the view, and a click that goes where the page then scrolls to.
  const down = (words) => docs.tops(docs.doc())[blocks.findIndex((block) => block.text?.includes(words)) + 1] - y;
  const step = async (id) => {
    await page.click(id);
    y = docs.heldAt(docs.doc(), docs.held).top;
    docs.held = null;
  };
  const on = (id) => style(page.at(id), "cursor_pointer") !== undefined; // Dimmed, it has no hand.
  return { ...page, scroll, down, step, on };
}

test("the bar has as many rows once all is answered as before, at any width, and a narrow one has shorter words for its picks", async () => {
  const page = await open(),
    { docs, cx } = page,
    rows = () => kids(page.at(`float-${KEY}-in`)).length,
    widths = [1400, 760, 640, 560, 480, 420, 360, 290, 265],
    at = (width) => {
      docs.width = width;
      return rows();
    };
  // A row keeps room for the recommendation only while a press could land there.
  const sends = (width) => {
    docs.width = width;
    const row = page.at("answer-bar"),
      has = findAll(row, (el) => style(el, "min_w") && find(el, "answers-send") && el.elementId !== "answers-send");
    return Math.max(0, ...has.map((el) => style(el, "min_w")));
  };
  const room = widths.map(sends);
  assert.ok(room.every((px) => px > 100));
  const before = widths.map(at),
    says = (width) => {
      docs.width = width;
      return text(page.at("recommend"));
    };
  assert.deepEqual([1400, 290, 265].map(says), ["Use all recommended", "Use recommended", "Use all"]);
  assert.match(page.at("recommend").tip, /^Use all recommended/, "its tooltip has them all");
  await page.click("recommend");
  assert.equal(page.at("recommend"), null);
  assert.deepEqual(widths.map(at), before);
  assert.ok(
    widths.map(sends).every((px) => px === 0),
    "nothing left over from Use recommended",
  );
  const bar = () => page.at(`float-${KEY}-in`);
  for (const width of [576, 1344]) {
    docs.width = width;
    bar().handlers.on_size_change({ width: 380, height: 42 }, cx);
    bar().handlers.on_hover(true, cx);
    assert.ok(style(bar(), "min_w") >= 380);
    bar().handlers.on_hover(false, cx);
    assert.equal(style(bar(), "min_w"), undefined);
  }
  docs.width = 420;
  const counts = page.at("answer-says"),
    send = page.at("answer-bar");
  assert.ok(style(counts, "w_full") && style(page.at("answer-counts"), "justify_end"), "count ends above Send");
  assert.ok(style(send, "w_full") && style(send, "justify_end"), "Send ends the second row");
});

test("the bar's ends stay where they are while the pointer is on it, and then it's as wide as what's in it", async () => {
  const page = await open(),
    { docs, cx } = page,
    later = [],
    box = () => page.at(`float-${KEY}-in`),
    grown = (width) => box().handlers.on_size_change({ width, height: 80 }, cx),
    over = (on) => box().handlers.on_hover(on, cx),
    // How wide it's kept, how wide what eases it is, and how far from the middle it is.
    kept = () => [
      style(box(), "min_w"),
      style(page.at(`float-${KEY}-width`) ?? {}, "w"),
      style(box(), "left"),
      Boolean(style(page.at(`float-${KEY}`), "justify_center")),
    ],
    free = kept();
  assert.deepEqual(free, [undefined, undefined, undefined, true]);
  cx.timer.after = (_ms, fn) => later.push(fn);
  await page.click(page.choice(0, "a"));
  page.type(1, "both");
  grown(380);
  over(true);
  await page.click("answers-send");
  assert.match(bar(page), /^All sent/);
  assert.deepEqual(kept(), [380, undefined, undefined, false], "as wide as it was with Send in it");
  over(false);
  assert.deepEqual(kept(), [undefined, 370, 0, true], "drawn once as it was, or it wouldn't ease");
  later.splice(0).forEach((fn) => fn(cx));
  assert.deepEqual(kept(), [undefined, 0, 0, true]);

  // One that grew under the pointer kept its left end, so it has further to go.
  const { column } = docs.floated;
  grown(200);
  over(true);
  grown(400);
  over(false);
  assert.equal(style(box(), "left"), (column - 200) / 2 - (column - 400) / 2);
  over(true);
  docs.width = 500;
  assert.deepEqual(kept(), free, "a pane of another width starts it over");
  docs.show(null, cx);
  docs.show(KEY, cx);
  assert.deepEqual(kept(), free, "and so does coming back to the doc");
});

test("the bar is on one spot at the foot of a short doc, one as tall as the window and a long one, with the same buttons", async () => {
  const page = await measured({ tall: 9000 }),
    { docs, cx } = page,
    at = () => {
      const bar = page.at(`float-${KEY}`);
      return ["top", "bottom", "left", "opacity"].map((name) => style(bar, name));
    },
    // How far the page is from its first line to the end of the space under its last one.
    ends = () => docs.tops(docs.doc()).at(-1),
    room = docs.after(docs.doc()),
    foot = at();
  assert.ok(ends() + room < 9000, "a short one doesn't scroll");
  assert.equal(foot[0], undefined);
  assert.ok(foot[1] >= 0);
  const piece = (height) => page.at(`piece-${KEY}|3`).handlers.on_size_change({ height }, cx),
    rest = ends() - docs.heights.get(`${KEY}|3`);
  for (const [name, height] of [
    ["as tall as the window", 9000 - rest],
    ["ending under the bar", 9000 - rest - 30],
    ["long", 20000],
  ]) {
    piece(height);
    assert.deepEqual(at(), foot, name);
    assert.equal(docs.after(docs.doc()), room, "its last lines can scroll clear of the bar");
    assert.ok(ends() + room > 9000, "so it scrolls");
    assert.ok(page.at("comment-whole") && page.at("to-top"), name);
  }
  piece(100);
  assert.ok(page.at("comment-whole") && page.at("to-top"), "short");
  assert.equal(page.on("to-top"), false, "there's no top to go to");
  docs.floated.tall = 250; // The box to write in, grown.
  assert.ok(docs.after(docs.doc()) >= 250, "the last lines scroll clear of a tall box");
  docs.floated.tall = 40;
  assert.equal(docs.after(docs.doc()), room, "and its room goes with it");
});

test("the bar of a doc that has just opened is seen at once, before the doc is measured", async () => {
  const page = await open();
  page.docs.floated = {};
  const bar = page.at(`float-${KEY}`);
  assert.notEqual(style(bar, "opacity"), 0);
  assert.ok(style(bar, "bottom") >= 0);
});

test("the bar's arrows step through every question, the answered ones too, and stop at both ends", async () => {
  const page = await measured(),
    shown = (n) => {
      const at = page.down(`Question ${n}`);
      return at >= 0 && at < 250;
    };
  assert.deepEqual([page.on("answers-back"), page.on("answers-next")], [false, true]);
  await page.click(page.choice(1, "a"));
  for (const n of [1, 2, 3]) {
    await page.step("answers-next");
    assert.ok(shown(n), `question ${n}`);
  }
  assert.deepEqual([page.on("answers-back"), page.on("answers-next")], [true, false]);
  assert.match(bar(page), /^1 of 3 answered/, "it says what's left, wherever they are");
  await page.step("answers-back");
  assert.ok(shown(2));
});

test("a send that fails keeps every answer and says why", async () => {
  const page = await open({ hc: async () => ({ code: 9, stdout: "", stderr: '{"error":{"kind":"blocked"}}' }) });
  await page.click(page.choice(0, "b"));
  await page.click("answers-send");
  assert.match(bar(page), /Couldn't send to HQ: it's waiting on a prompt.*1 of 2 answered/);
  assert.equal(find(page.draw(), "undo-done"), null);
  assert.ok(page.at(page.choice(0, "a")).handlers.on_click, "it can still change");
});

test("with the session gone the bar copies the answers", async () => {
  const page = await open({ terminals: [{ ...HQ, state: "finished" }] });
  await page.click(page.choice(0, "b"));
  assert.match(bar(page), /Copy answers$/);
  await page.click("answers-send");
  assert.deepEqual([page.sent, page.copied], [[], ['20b\n\nAnswered in Docs, on "Picks".']]);
});

test("a plan's answers go to the newest session that calls it its plan when none is named", async () => {
  const label = { "tc.plan": "/fake/home/.claude/plans/picks.md" },
    page = await open({
      from: null,
      terminals: [
        { ...HQ, labels: label },
        { ...HQ, address: "t20", name: "panels", labels: label, created_ms: 5 },
        { ...HQ, address: "t30", name: "other", created_ms: 9 },
      ],
    });
  await page.click(page.choice(0, "b"));
  await page.click("answers-send");
  assert.equal(page.sent[0][1], "t20");
});

test("Undo opens the questions again with what was picked, to change and send again", async () => {
  const page = await open();
  await page.click("recommend");
  await page.click("answers-send");
  await page.click("undo-done");
  await page.click(page.choice(0, "b"));
  await page.click("answers-send");
  assert.deepEqual(
    page.sent.map(([, , words]) => words.split("\n")[0]),
    ["20a 21a", "20b 21a"],
  );
});

// Two questions a long way apart, with a picture between them. Every piece is 100 tall and the view 400.
const LONG = PICKS.replace(
  "## 21.",
  `${"Some words.\n\n".repeat(30)}![A picture](shot.png)\n\n${"More words.\n\n".repeat(30)}## 21.`,
);
async function long() {
  const page = await open({ body: LONG }),
    { docs, cx, draw } = page,
    scroll = docs.scrolls.get(KEY),
    pieces = () => [null, ...docs.doc().blocks];
  docs.loading = () => false; // The picture's file isn't there to read.
  docs.pieces.ahead = 0.5;
  docs.pieces.enough = Infinity; // On a busy machine a draw runs out of time for what's off screen.
  const tall = (i) => docs.heights.set(`${KEY}|${i}`, 100);
  pieces().forEach((_b, i) => tall(i));
  docs.held = null;
  while (docs.sized.pieces.size < pieces().length) {
    docs.pieces.movedAt = 0;
    draw();
    docs.measurer.view.render(cx); // What's off screen is measured there.
  }
  scroll.content = pieces().length * 100;
  const there = () => {
    const tree = draw();
    return pieces()
      .map((_b, i) => i)
      .filter((i) => find(tree, `piece-${KEY}|${i}`));
  };
  const boxOf = (words) => docs.doc().blocks.findIndex((b) => words.test(b.text)) + 1;
  return { ...page, scroll, there, boxOf, last: pieces().length - 1 };
}

test("a long doc draws what's near the view, and an empty space as tall as the rest", async () => {
  const page = await long(),
    { scroll, there, last } = page,
    gap = (i) => style(find(page.draw(), `gap-${KEY}|${i}`), "h");
  assert.deepEqual(there(), [0, 1, 2, 3, 4, 5]);
  assert.equal(gap(6), (last - 5) * 100);
  scroll.y = 3000;
  assert.deepEqual(there(), [28, 29, 30, 31, 32, 33, 34, 35]);
  assert.deepEqual([gap(0), gap(36)], [2800, (last - 35) * 100]);
});

test("the box being typed in stays drawn wherever it is, or it would lose the keyboard", async () => {
  const page = await long(),
    { docs, cx, scroll, there, boxOf } = page,
    input = page.type(0, "h");
  input.listeners.focus?.({}, cx);
  scroll.y = 3000;
  assert.ok(there().includes(boxOf(/The reader/)));
  input.listeners.blur({}, cx);
  assert.ok(!there().includes(boxOf(/The reader/)));
  assert.equal(docs.answers.notes.get(`${KEY}|${page.q[0]}`).input.value(), "h");
});

test("a note being typed isn't lost when another doc is opened, and comes back with this one", async () => {
  const page = await open();
  page.type(0, "half a thou");
  page.docs.show(null, page.cx);
  assert.equal(host.state.shared["tc.docs.answers"][KEY].said[page.q[0]].note, "half a thou");
});

test("the wait command remembers the session that asks", async () => {
  await open({ from: null });
  host.state.props = { part: "sidebar" };
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    row = new Docs(),
    cx = { notify() {}, sleep: () => Promise.resolve(), timer: { every() {}, after() {} } };
  cx.spawn = (fn) => {
    fn(cx);
  };
  row.init(null, cx);
  await settle();
  host.command(`wait=${PLANS}/picks.md from t14`);
  host.command(`wait=${PLANS}/picks.md from t14`);
  await settle();
  await settle();
  assert.deepEqual(host.state.shared["tc.docs.answers"][KEY].from, { address: "t14", name: "hq" });
});

// A send that waits until `arrive` is called.
function slow() {
  const sent = [],
    waits = [];
  return {
    sent,
    arrive: async () => {
      waits.shift()();
      await settle();
      await settle();
    },
    hc: (args) => {
      sent.push(args[2].split("\n\n")[0]);
      return new Promise((resolve) => waits.push(() => resolve({ code: 0, stdout: "", stderr: "" })));
    },
  };
}

test("a note changed during a send stays open, since the message didn't have it", async () => {
  const send = slow(),
    page = await open({ hc: send.hc });
  await page.click(page.choice(0, "b"));
  await page.click("answers-send");
  page.type(0, "but only for docs");
  await send.arrive();
  assert.equal(page.at(`answered-${page.q[0]}`), null);
  await page.click("answers-send");
  await send.arrive();
  assert.deepEqual(send.sent, ["20b", "20b\n20: but only for docs"]);
  assert.ok(page.at(`answered-${page.q[0]}`));
});

test("a second page can't change or send what's already on its way", async () => {
  const send = slow(),
    page = await open({ hc: send.hc });
  await page.click(page.choice(0, "b"));
  await page.click("answers-send");
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    other = new Docs();
  other.init(null, page.cx);
  await settle();
  other.width = 1400;
  other.show(KEY, page.cx);
  assert.ok(find(other.render(page.cx), `answered-${page.q[0]}`), "it shows there as sent");
  assert.equal(find(other.render(page.cx), `change-${page.q[0]}`), null);
  other.answers.pick(other.doc(), other.answers.shown(other.doc())[0], "a");
  assert.equal(host.state.shared["tc.docs.answers"][KEY].said[page.q[0]].pick, "b");
  find(other.render(page.cx), "answers-send").handlers.on_click({}, page.cx);
  await settle();
  other.answers.send(other.doc(), page.cx);
  await settle(); // As the send command does.
  assert.deepEqual(send.sent, ["20b"]);
});

test("a question the session adds during the last send keeps the doc asking", async () => {
  const send = slow(),
    page = await open({ hc: send.hc });
  await page.click("recommend");
  await page.click("answers-send");
  page.files["picks.md"] = `${PICKS}\n## 22. One more?\n\n- **a. Yes.**\n- **b. No.**\n`;
  await send.arrive();
  assert.equal(page.at("undo-done"), null);
  assert.match(bar(page), /^2 of 3 sent/);
});

test("a doc with choices that couldn't be read keeps asking and says where to answer them", async () => {
  const page = await open({ body: `${PICKS}\n## 22. One more?\n\n- **b. Yes.**\n- **c. No.**\n` });
  await page.click("recommend");
  await page.click("answers-send");
  assert.equal(page.at("undo-done"), null);
  assert.match(bar(page), /Answer the rest in chat\./);
});

test("Change opens one sent answer again while the others stay sent", async () => {
  const page = await open({ body: `${PICKS}\n## 22. One more?\n\n- **a. Yes.**\n- **b. No.**\n` });
  await page.click("recommend");
  await page.click("answers-send");
  await page.click(`change-${page.q[0]}`);
  await page.click(page.choice(0, "b"));
  await page.click("answers-send");
  assert.deepEqual(
    page.sent.map(([, , words]) => words.split("\n")[0]),
    ["20a 21a", "20b"],
  );
});

test("a doc that named its session never sends to another one that has it as its plan", async () => {
  const page = await open({
    terminals: [{ ...HQ, address: "t20", name: "panels", labels: { "tc.plan": "/fake/home/.claude/plans/picks.md" } }],
  });
  await page.click(page.choice(0, "b"));
  await page.click("answers-send");
  assert.deepEqual([page.sent, page.copied.length], [[], 1]);
});

test("a send that takes minutes stays locked, here and on a second page", async (t) => {
  const send = slow(),
    page = await open({ hc: send.hc });
  await page.click(page.choice(0, "b"));
  await page.click("answers-send");
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  for (let i = 0; i < 6; i++) {
    t.mock.timers.tick(30000);
    page.docs.answers.renew();
  }
  assert.ok(Date.now() - host.state.shared["tc.docs.answers"][KEY].sending < 60000, "a second page still sees it");
  t.mock.timers.tick(90000); // Even with the renewing held up.
  await page.click("answers-send");
  assert.deepEqual([page.at(page.choice(0, "a")), page.at(`change-${page.q[0]}`)], [null, null]);
  assert.deepEqual(send.sent, ["20b"]);
});

test("a glow behind the check says a batch has arrived, once, and one answer alone has only its check", async () => {
  const send = slow(),
    page = await open({ hc: send.hc }),
    shines = () => page.docs.answers.shine.at();
  await page.click(page.choice(0, "b"));
  await page.click(page.choice(1, "a"));
  await page.click("answers-send");
  assert.match(bar(page), /^All sent to HQ/);
  assert.equal(shines(), null, "not before it has really gone");
  await send.arrive();
  assert.ok(shines());
  assert.ok(find(page.draw(), "told-shine"));

  const other = slow(),
    single = await open({ hc: other.hc });
  await single.click(single.choice(0, "b"));
  await single.click("answers-send");
  await other.arrive();
  assert.equal(single.docs.answers.shine.at(), null);

  const late = slow(),
    left = await open({ hc: late.hc });
  await left.click(left.choice(0, "b"));
  await left.click(left.choice(1, "a"));
  await left.click("answers-send");
  left.docs.answers.told = { key: "another doc's", going: true };
  await late.arrive();
  assert.equal(left.docs.answers.shine.at(), null, "the bar is about another send by now");
});

const needing = () => (host.state.shared["tc.docs.needs"] ?? []).map(({ title }) => title); // What the sidebar and the tabs have as asking.
test("a Send looks sent at once, and the next question can be answered and sent behind it", async () => {
  const send = slow(),
    page = await open({ hc: send.hc }),
    kept = () => page.q.map((key) => Boolean(host.state.shared["tc.docs.answers"][KEY].said[key]?.sent));
  await page.click(page.choice(0, "b"));
  await page.click("answers-send");
  assert.match(bar(page), /^1 of 2 sent.*Send to HQ$/);
  assert.ok(page.at(`answered-${page.q[0]}`));
  assert.deepEqual(kept(), [false, false], "it's kept as sent only once it has arrived");
  await page.click(page.choice(1, "a"));
  await page.click("answers-send");
  assert.match(bar(page), /^All sent to HQ/);
  assert.deepEqual(send.sent, ["20b"], "one at a time, in order");
  assert.equal(page.docs.answers.asking(page.docs.doc()), false, "and nothing in Docs says it still asks");
  assert.deepEqual(needing(), [], "nor does the sidebar, or the doc's tab");
  await send.arrive();
  assert.deepEqual(
    [send.sent, kept()],
    [
      ["20b", "21a"],
      [true, false],
    ],
  );
  await send.arrive();
  assert.deepEqual(
    [send.sent, kept()],
    [
      ["20b", "21a"],
      [true, true],
    ],
  );
  assert.match(bar(page), /^All sent to HQ/);
  assert.ok(host.state.shared["tc.docs"].done[KEY]);
});

test("a doc whose questions are all live already, or set aside, isn't one that needs you, and can still be answered", async () => {
  const page = await open({ body: PICKS.replace(/^(## \d+\. .*)$/gm, "$1 (live now)") });
  assert.deepEqual(needing(), []);
  await page.click(page.choice(0, "b"));
  await page.click("answers-send");
  assert.equal(page.sent.length, 1, "it's still a question to answer");

  const other = await open(),
    { followSends } = await import("./store.js"),
    path = other.docs.doc().path;
  assert.deepEqual(needing(), ["Picks"]);
  const rest = (...keys) => {
    host.state.shared["tc.side.at-rest"] = keys.map((key) => ({ path, key, id: null }));
    followSends(); // As the part in the sidebar does each second.
  };
  rest(other.q[0]);
  assert.deepEqual(needing(), ["Picks"], "one of them still waits");
  rest(...other.q);
  assert.deepEqual(needing(), []);
  rest();
  assert.deepEqual(needing(), ["Picks"], "and it's back once it isn't set aside any more");
});

test("a send that comes back once you're on another doc says so, and its doc asks again", async () => {
  let fail;
  const page = await open({
      hc: () =>
        new Promise((resolve) => {
          fail = () => resolve({ code: 9, stdout: "", stderr: '{"error":{"kind":"blocked"}}' });
        }),
    }),
    said = [];
  host.state.notify = (note) => said.push([note.title, note.body]);
  assert.deepEqual(needing(), ["Picks"]);
  await page.click("recommend");
  await page.click("answers-send");
  assert.equal(page.docs.answers.asking(page.docs.doc()), false);
  assert.deepEqual(needing(), []);
  page.docs.show(null, page.cx);
  fail();
  await settle();
  assert.deepEqual(needing(), ["Picks"], "and the sidebar has it back");
  assert.deepEqual(said, [
    [
      "Couldn't send to HQ",
      "It's waiting on a prompt. Answer it there, then send again. What you wrote is still on “Picks”.",
    ],
  ]);
  page.docs.show(KEY, page.cx);
  assert.equal(page.docs.answers.asking(page.docs.doc()), true);
  assert.match(bar(page), /Couldn't send to HQ: it's waiting on a prompt.*2 of 2 answered/);
});

test("what hasn't arrived after four seconds says so in place of sent, until it does", async (t) => {
  const send = slow(),
    page = await open({ hc: send.hc });
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  await page.click(page.choice(0, "b"));
  await page.click("answers-send");
  t.mock.timers.tick(3900);
  assert.doesNotMatch(bar(page), /draft/);
  t.mock.timers.tick(100);
  assert.match(bar(page), /^Still on its way to HQ1 of 2 sent/, "being slow says nothing of a draft");
  host.state.shared["tc.send.drafts"] = { t14: Date.now() };
  assert.match(bar(page), /^Waiting for what you typed in HQSend both now1 of 2 sent/);
  assert.match(text(page.at(`answered-${page.q[0]}`)), /On its way$/, "nor does the answer itself say it went");
  await page.click(page.choice(1, "a"));
  await page.click("answers-send");
  assert.match(bar(page), /^All sent to HQ/);
  t.mock.timers.tick(4000);
  assert.equal(bar(page), "Waiting for what you typed in HQSend both now");
  host.state.shared["tc.send.drafts"] = {};
  assert.equal(bar(page), "Still on its way to HQ");
  await send.arrive();
  await send.arrive();
  assert.match(bar(page), /^All sent to HQ at/);
});

test("Send both now ends the draft in the session the answer waits for, once, and sends nothing itself", async (t) => {
  const send = slow(),
    page = await open({ hc: send.hc }),
    from = host.ran.length,
    keys = () => host.ran.slice(from).filter(([command]) => command === "terminal.send_key");
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  await page.click(page.choice(0, "b"));
  await page.click(page.choice(1, "a"));
  await page.click("answers-send");
  t.mock.timers.tick(4000);
  host.state.shared["tc.send.drafts"] = { t14: Date.now() };
  host.state.boxes = () => "draft";
  await page.click("answer-both");
  const once = keys();
  assert.deepEqual([...new Set(once.map(([, { terminal }]) => terminal))], ["t14"]);
  await page.click("answer-both");
  assert.deepEqual([keys().length, send.sent.length], [once.length, 1]);
  assert.equal(text(page.at("answer-both")), "Sending both…");
  await send.arrive();
  assert.match(bar(page), /^All sent to HQ at/);
});

test("sending from a second doc keeps the first one's send locked", async (t) => {
  const send = slow(),
    page = await open({ hc: send.hc, terminals: [{ ...HQ, labels: {} }] });
  page.files["other.md"] = PICKS.replace("# Picks", "# Other");
  await page.docs.load(page.cx);
  await page.click(page.choice(0, "b"));
  await page.click("answers-send");
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  page.docs.show("~/.claude/plans/other.md", page.cx);
  await page.click(page.choice(0, "a"));
  await page.click("answers-send"); // Nobody named and no HQ, so it's copied at once.
  for (let i = 0; i < 4; i++) {
    t.mock.timers.tick(30000);
    page.docs.answers.renew();
  }
  page.docs.show(KEY, page.cx);
  await page.click("answers-send");
  assert.deepEqual([send.sent, page.copied.length], [["20b"], 1]);
});

test("a question previewed inside a Markdown draft never reaches the Inbox", async () => {
  const draft = "````md\n```js\nlet n = 1;\n```\n## 72. Draft only?\n\n- **a. Yes.** Soon.\n- **b. No.** Later.\n````";
  const page = await open({ body: PICKS.replace("## 20.", `${draft}\n\n## 20.`) }),
    { publishQuestions } = await loadMod("tc-docs/answers.js"),
    { Answering } = await loadMod("tc-side/answering.js");
  assert.ok(page.at(`draft-${KEY}|1-code`), "the draft is open as a page");
  await page.click(`draft-more-${KEY}|1`);
  assert.match(text(page.draw()), /Draft only/);
  publishQuestions([page.docs.doc()]);
  assert.deepEqual(
    new Answering().groups([], null)[0].asks.map(({ id }) => String(id)),
    ["20", "21"],
  );
  assert.deepEqual(
    page.docs
      .doc()
      .blocks.filter((b) => b.kind === "h2")
      .map((b) => b.text),
    ["20. Which direction?", "21. Answer here?"],
  );
});

test("which choice is live already goes along to the Inbox, where most answers are given", async () => {
  const page = await open({ body: PICKS.replace(/^(## \d+\. .*)$/m, "$1\n\nBoth show it, and b is live now.") }),
    { publishQuestions } = await loadMod("tc-docs/answers.js"),
    { Answering } = await loadMod("tc-side/answering.js");
  publishQuestions([page.docs.doc()]);
  assert.deepEqual(
    new Answering().groups([], null)[0].asks.map(({ kept }) => kept),
    ["b", undefined],
  );
});

test("a pick or a send in the sidebar shows on the page, and one made on the page shows in the sidebar", async () => {
  const page = await open(),
    { publishQuestions, settle: finish } = await loadMod("tc-docs/answers.js"),
    { Answering } = await loadMod("tc-side/answering.js");
  publishQuestions([page.docs.doc()]);
  const side = new Answering(),
    group = () => side.groups([], null)[0],
    answers = () => group().asks.map((ask) => side.answer(ask).pick ?? null);
  assert.deepEqual(group().to, { address: "t14", name: "hq" });

  side.pick(group(), group().asks[0], "b");
  assert.match(bar(page), /1 of 2/);
  await page.click(page.choice(1, "a"));
  assert.deepEqual(answers(), ["b", "a"]);

  await side.send(group(), page.cx);
  assert.deepEqual(page.sent, [["send", "t14", '20b 21a\n\nAnswered in the sidebar, on "Picks".']]);
  finish(page.docs.doc());
  assert.equal(host.state.shared["tc.docs"].done[KEY], page.docs.doc().verdict.text, "the doc stops asking");
  assert.ok(page.at(`answered-${page.q[0]}`), "the page says it was answered");
  publishQuestions([page.docs.doc()]);
  assert.ok(
    group().asks.every((ask) => side.answer(ask).sent),
    "and the sidebar says so for a moment",
  );
});

test("a note and a comment still being typed are kept as their pane closes, which names no doc", async () => {
  const page = await open(),
    { docs } = page;
  let kept = 0;
  docs.comments.keep = () => kept++; // By `keepBoxes` too.
  page.type(0, "The last words");
  docs.close(undefined, page.cx);
  assert.equal(host.state.shared["tc.docs.answers"][KEY].said[page.q[0]].note, "The last words");
  assert.ok(kept);
});

test("a note still being typed as the sidebar's send lands is kept, and waits to be sent", async () => {
  const page = await open(),
    { settle: finish } = await loadMod("tc-docs/answers.js"),
    { keepAnswers } = await loadMod("../shared/doc-answers.js"),
    doc = page.docs.doc();
  page.type(0, "but not today");
  keepAnswers(doc, {
    said: { [page.q[0]]: { pick: "a", sent: Date.now() }, [page.q[1]]: { pick: "a", sent: Date.now() } },
  });
  finish(doc);
  page.docs.answers.keepNotes(doc);

  const { said } = host.state.shared["tc.docs.answers"][KEY];
  assert.deepEqual([said[page.q[0]].note, said[page.q[0]].sent], ["but not today", null]);
  assert.ok(said[page.q[1]].sent, "the other stays sent");
  assert.equal(host.state.shared["tc.docs"].done[KEY], undefined, "the doc asks again");
  assert.match(bar(page), /1 of 2|Send/);
});

test("a doc told it needs nothing while its answers were going still counts as read and done", async () => {
  let finish;
  const page = await open({
    hc: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  await page.click(page.choice(0, "a"));
  await page.click(page.choice(1, "a"));
  const going = page.docs.answers.send(page.docs.doc(), page.cx);
  page.files["picks.md"] = PICKS.replace("needs you: two questions", "good, all answered");
  await page.docs.load(page.cx);
  await settle();
  finish({ code: 0, stdout: "", stderr: "" });
  await going;
  assert.ok(host.state.shared["tc.docs"].done[KEY]);
});

// The Docs part in the sidebar, which takes the commands, beside a page already open.
async function rowOf() {
  host.state.props = { part: "sidebar" };
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    row = new Docs(),
    cx = { notify() {}, sleep: () => Promise.resolve(), timer: { every() {}, after() {} } };
  cx.spawn = (fn) => {
    fn(cx);
  };
  row.init(null, cx);
  await settle();
  // The open page hears commands too, and the two take turns, so the page is given an empty one first.
  return {
    row,
    command: async (words) => {
      for (const one of ["", words]) {
        host.command(one);
        for (let i = 0; i < 4; i++) await settle();
      }
    },
  };
}
const done = () => host.state.shared["tc.docs"]?.done?.[KEY];

test("a wait from a session that has already closed keeps its address, so the answers don't go to another that calls the doc its plan", async () => {
  const planned = {
    address: "t1",
    name: "other",
    state: "live",
    report: {},
    labels: { "tc.plan": KEY },
    created_ms: 1,
  };
  const page = await open({ from: null, terminals: [planned] }),
    { command } = await rowOf();
  await command(`wait=${PLANS}/picks.md from t2`);
  assert.deepEqual(host.state.shared["tc.docs.answers"][KEY].from, { address: "t2", name: null });
  const { asker } = await loadMod("tc-docs/answers.js");
  assert.equal(asker(page.docs.doc()).address, null);
  assert.match(bar(page), /Copy answers/);
});

test("a session named like its doc's folder gets the answers, but no one-click one where it started after the doc was saved", async () => {
  const later = Date.now() + 60_000;
  const body = PICKS.replace(/\n## 21[\s\S]*$/, "\n");
  const page = await open({
    body,
    from: null,
    dir: "/fake/home/docs/nav",
    terminals: [{ ...HQ, address: "t3", name: "nav", created_ms: later }],
  });
  const { asker } = await loadMod("tc-docs/answers.js");
  assert.deepEqual(asker(page.docs.doc()), { name: "nav", address: "t3", guessed: true });
  assert.match(bar(page), /answered.*Send to Nav$/, "the button says who gets it, and nothing asks you to check");
  assert.equal(page.docs.nextOf(page.docs.doc()), null);
  const kept = await open({
    body,
    from: null,
    dir: "/fake/home/docs/nav",
    terminals: [
      { ...HQ, address: "t3", name: "nav", labels: {}, created_ms: later },
      { ...HQ, address: "t1", name: "hq", labels: { "tc.agent": "hq" } },
    ],
  });
  assert.match(bar(kept), /answered.*Send to Nav$/, "with HQ here too");
  const since = await open({
    body,
    from: null,
    dir: "/fake/home/docs/nav",
    terminals: [{ ...HQ, address: "t3", name: "nav" }],
  });
  assert.deepEqual(asker(since.docs.doc()), { name: "nav", address: "t3" }, "one that was there as it was saved is it");
});

test("with its session gone, or never known, a doc's answers go to HQ while that's here", async () => {
  const keeper = { ...HQ, address: "t1", name: "keeper", labels: { "tc.agent": "hq" } },
    words = '20b\n\nAnswered in Docs, on "Picks".';
  const gone = await open({ from: { address: "t14", name: "nav" }, terminals: [keeper] });
  assert.match(bar(gone), /Send to Keeper/);
  await gone.click(gone.choice(0, "b"));
  await gone.click("answers-send");
  assert.deepEqual([gone.sent, gone.copied], [[["send", "t1", words]], []]);
  const never = await open({ from: null, terminals: [keeper] });
  assert.match(bar(never), /^0 of 2.*Send to Keeper$/, "with nothing said about a session nobody knows");
  const asked = await open({
    from: { address: "t2", name: "nav" },
    terminals: [keeper, { ...HQ, address: "t2", name: "nav" }],
  });
  assert.match(bar(asked), /Send to Nav/, "one that's still here gets its own");
  for (const no of [{ address: "far-away/t1" }, { state: "finished" }])
    assert.match(
      bar(await open({ from: null, terminals: [{ ...keeper, ...no }] })),
      /Copy answers/,
      JSON.stringify(no),
    );
});

test("HQ taking a doc answer for a closed or unknown worker never becomes its asker", async () => {
  const answers = [],
    keeper = { ...HQ, labels: { ...HQ.labels, "tc.session": "boss" } };
  for (const from of [{ address: "t2", name: "nav" }, null]) {
    const page = await open({ from, terminals: [keeper] });
    captureDecisions(answers);
    await page.click(page.choice(0, "b"));
    await page.click("answers-send");
    await settle();
  }
  assert.deepEqual(
    answers.map(({ to, asker }) => [to, asker]),
    [
      ["t14", undefined],
      ["t14", undefined],
    ],
  );
});

test("a send whose doc gets a new question while the list can't be read leaves the doc asking, and settles once it can be read", async () => {
  const send = slow(),
    page = await open({ hc: send.hc }),
    list = host.state.exec;
  await page.click(page.choice(0, "a"));
  await page.click(page.choice(1, "a"));
  await page.click("answers-send");
  page.files["picks.md"] = `${PICKS}\n## 22. One more?\n\n- **a. Yes.**\n- **b. No.**\n`;
  host.state.exec = async () => ({ code: 1, stdout: "", stderr: "listing failed" });
  await send.arrive();
  assert.equal(done(), undefined, "the old copy isn't settled");
  host.state.exec = list;
  await page.docs.load(page.cx);
  assert.equal(done(), undefined, "and the new one still asks");
  assert.match(bar(page), /2 of 3 sent/);
});

test("the sidebar's answered command settles the doc only from a fresh read", async () => {
  const page = await open(),
    doc = page.docs.doc(),
    { command } = await rowOf(),
    { keepAnswers } = await loadMod("../shared/doc-answers.js");
  keepAnswers(doc, {
    said: { [page.q[0]]: { pick: "a", sent: Date.now() }, [page.q[1]]: { pick: "a", sent: Date.now() } },
  });
  const list = host.state.exec;
  host.state.exec = async () => ({ code: 1, stdout: "", stderr: "listing failed" });
  await command(`answered=${PLANS}/picks.md`);
  assert.equal(done(), undefined);
  host.state.exec = list;
  await command(`answered=${PLANS}/picks.md`);
  assert.equal(done(), doc.verdict.text);
});

test("a doc moved during its send is marked sent where it went, and can't be sent again", async () => {
  const send = slow(),
    page = await open({ hc: send.hc }),
    moved = "~/.claude/plans/moved.md";
  await page.click(page.choice(0, "b"));
  await page.click("answers-send");
  page.files["moved.md"] = page.files["picks.md"];
  delete page.files["picks.md"];
  await page.docs.load(page.cx);
  await send.arrive();
  const kept = host.state.shared["tc.docs.answers"][moved];
  assert.ok(kept.said[page.q[0]].sent, "its answer is sent at its new path");
  assert.equal(kept.sending, null);
  const { anySending } = await loadMod("../shared/doc-answers.js");
  assert.equal(anySending(), false, "nor is it still going at the old one, which an update would wait a minute for");
});

for (const how of ["opening another doc", "closing the page", "Send"])
  test(`words typed in a doc that moved are kept with it by ${how}, also before the next draw`, async () => {
    const page = await open(),
      { docs, cx, files, sent } = page,
      was = "~/.claude/plans/picks.md",
      now = "~/.claude/plans/moved.md";
    files["other.md"] = "# Other\n\nWords.\n";
    await docs.load(cx);
    await page.click(page.choice(0, "a"));
    page.type(0, "Half a thought");
    files["moved.md"] = files["picks.md"];
    delete files["picks.md"];
    await docs.load(cx);
    if (how === "Send") await docs.answers.send(docs.doc(), cx);
    else if (how === "closing the page") docs.close();
    else docs.show("~/.claude/plans/other.md", cx);
    await settle();
    const kept = host.state.shared["tc.docs.answers"],
      said = kept[now].said[page.q[0]];
    assert.equal(said.note, "Half a thought");
    assert.notEqual(kept[was]?.said[page.q[0]]?.note, "Half a thought");
    assert.equal(Boolean(said.sent), how === "Send");
    assert.equal(sent.filter((args) => args.join(" ").includes("Half a thought")).length, how === "Send" ? 1 : 0);
  });

test("a Send has the choice and the words from before and after a move the page hasn't read yet", async () => {
  const page = await open(),
    { docs, cx, sent } = page,
    { write } = await import("./shared/one-read.js"),
    was = "~/.claude/plans/picks.md",
    now = "~/.claude/plans/moved.md";
  page.type(0, "Half a thought");
  const all = host.state.shared["tc.docs.answers"];
  write("tc.docs.answers", { ...all, [now]: all[was] });
  write("tc.docs.moved", { [was]: now }); // As another page saw it.
  await page.click(page.choice(0, "b"));
  await docs.answers.send(docs.doc(), cx);
  await settle();
  const words = sent.map((args) => args.join(" ")).join("\n");
  assert.match(words, /20b/);
  assert.match(words, /Half a thought/);
});

// Another window's page reads the folder first, so this one has only heard that its doc moved.
async function movedElsewhere(page, name = "moved.md") {
  const was = page.docs.doc().path.split("/").at(-1);
  page.files[name] = page.files[was];
  delete page.files[was];
  const second = new page.docs.constructor();
  second.init(null, { ...page.cx, ticks: [], timer: { every() {}, after() {} } });
  await settle();
  await second.load(page.cx);
  return `${KEY.slice(0, KEY.lastIndexOf("/"))}/${name}`;
}

for (const how of ["opening another doc", "closing the page"])
  for (const late of [false, true])
    test(`words typed in a doc another page saw move are kept with it by ${how}${late ? ", some looks later" : ""}`, async () => {
      const page = await open(),
        { docs, cx, files } = page;
      files["other.md"] = "# Other\n\nWords.\n";
      await docs.load(cx);
      page.type(0, "Half a thought");
      const now = await movedElsewhere(page);
      if (late) {
        docs.answers.rest(docs.doc());
        docs.answers.tick(docs.doc());
      }
      if (how === "closing the page") docs.close();
      else docs.show("~/.claude/plans/other.md", cx);
      assert.equal(host.state.shared["tc.docs.answers"][now].said[page.q[0]]?.note, "Half a thought");
    });

test("an answer sent as another page has just seen its doc move goes once", async () => {
  const page = await open(),
    { docs, cx, sent } = page;
  await page.click(page.choice(0, "b"));
  const now = await movedElsewhere(page),
    list = host.state.exec;
  host.state.exec = async () => ({ code: 1, stdout: "", stderr: "listing failed" }); // So this page stays behind for a while.
  await docs.answers.send(docs.doc(), cx);
  assert.ok(docs.answers.seen(docs.doc())[page.q[0]].sent, "it shows as sent");
  await docs.answers.send(docs.doc(), cx);
  host.state.exec = list;
  await docs.load(cx);
  await docs.answers.send(docs.doc(), cx);
  assert.deepEqual(
    sent.map((args) => args[2].split("\n")[0]),
    ["20b"],
  );
  assert.ok(host.state.shared["tc.docs.answers"][now].said[page.q[0]].sent);
});

test("a choice pressed as another page has just seen its doc move is kept, and goes", async () => {
  const page = await open(),
    { docs, cx, sent } = page,
    now = await movedElsewhere(page);
  await page.click(page.choice(0, "b"));
  assert.equal(host.state.shared["tc.docs.answers"][now].said[page.q[0]]?.pick, "b");
  await docs.load(cx);
  assert.equal(docs.doc().key, now);
  await docs.answers.send(docs.doc(), cx);
  assert.equal(sent[0][2].split("\n")[0], "20b");
});

test("a note typed as another page has just seen its doc move has a doc that was done ask again", async () => {
  const page = await open(),
    { docs, cx } = page,
    { say, answersTo } = await loadMod("../shared/doc-answers.js"),
    { follow } = await loadMod("tc-docs/answers.js"),
    { needsYou } = await loadMod("tc-docs/docs.js"),
    { state } = await loadMod("tc-docs/store.js");
  page.type(0, "Only after tests");
  for (const key of page.q) say(docs.doc(), { key }, { pick: "a", sent: Date.now() }); // From the Inbox, which marks it done.
  follow(docs.docs);
  assert.equal(needsYou(docs.doc(), state()), false);
  await movedElsewhere(page);
  docs.answers.keepNotes(docs.doc());
  await docs.load(cx);
  assert.equal(answersTo(docs.doc()).said[page.q[0]].note, "Only after tests");
  assert.equal(needsYou(docs.doc(), state()), true, "or nothing says that the words still have to go");
});

test("a choice pressed in the Inbox as Docs has just seen its doc move is kept, and goes once", async () => {
  const { docs, cx, side, group, sent, lands, kept, q, files } = await together(),
    was = group();
  files["moved.md"] = files["picks.md"];
  delete files["picks.md"];
  side.now = () => [was]; // The Inbox still has the list from before.
  await docs.load(cx);
  side.pick(was, was.asks[0], "b");
  side.send(was, cx);
  await settle();
  await lands(0);
  side.send(was, cx);
  await settle();
  await lands(1);
  const moved = kept()["~/.claude/plans/moved.md"];
  assert.deepEqual([sent, Boolean(moved.said[q[0]]?.sent)], [["20b"], true]);
});

test("a Send in the Inbox takes along what's typed in a doc it still has where that was", async () => {
  const messages = [],
    page = await together(),
    { docs, cx, side, group, files } = page,
    was = group(),
    { hc } = host.state;
  host.state.hc = (args) => (messages.push(args[2]), hc(args));
  page.type(0, "one");
  page.type(1, "two");
  files["moved.md"] = files["picks.md"];
  delete files["picks.md"];
  await docs.load(cx);
  side.now = () => [was];
  side.pick(was, was.asks[0], "b");
  side.pick(was, was.asks[1], "a");
  side.hold([[was, was.asks]]);
  side.send(was, cx);
  await settle();
  assert.match(messages[0], /^20b 21a\n20: one\n21: two\n/);
});

test("a tab closed in another page stays closed as this one gets a new copy of the same moves", async () => {
  const page = await open(),
    { docs, cx } = page;
  await movedElsewhere(page);
  await docs.load(cx);
  localStorage.setItem("open", "[]");
  const { shared } = host.state;
  shared["tc.docs.moved"] = { ...shared["tc.docs.moved"] };
  docs.followMoved();
  assert.equal(localStorage.getItem("open"), "[]");
});

test("a Send that fails as its doc moves still says so on the doc", async () => {
  let ends = null;
  const page = await open({
      hc: () => new Promise((done) => (ends = () => done({ code: 1, stdout: "", stderr: "it is busy" }))),
    }),
    { docs, cx } = page;
  await page.click(page.choice(0, "b"));
  const sending = docs.answers.send(docs.doc(), cx);
  while (!ends) await settle();
  await movedElsewhere(page);
  docs.doc();
  ends();
  await sending;
  assert.match(docs.answers.failedOn(docs.doc()), /busy/);
});

test("a path a doc was at on its way never leads to another doc that's there now", async () => {
  const page = await open(),
    { docs, cx, files } = page,
    { keyNow } = await loadMod("../shared/doc-answers.js");
  const goes = async (from, to) => {
    files[to] = files[from];
    delete files[from];
    await docs.load(cx);
  };
  await goes("picks.md", "one.md");
  await goes("one.md", "two.md");
  files["one.md"] = "# Another doc\n\nWords.\n";
  await docs.load(cx);
  assert.equal(keyNow("~/.claude/plans/picks.md"), "~/.claude/plans/two.md");
});

test("two moves Herdr cut off before the list of docs was kept leave a path in between with nothing of yours", async () => {
  const page = await open(),
    { docs, cx, files } = page,
    all = () => host.state.shared["tc.docs.answers"];
  const goes = async (from, to) => {
    const listed = structuredClone(saidNow["tc.docs.listed"]);
    files[to] = files[from];
    delete files[from];
    await docs.load(cx);
    saidNow["tc.docs.listed"] = host.state.shared["tc.docs.listed"] = listed;
  };
  await page.click(page.choice(0, "b"));
  await goes("picks.md", "one.md");
  await page.click(page.choice(1, "a"));
  await goes("one.md", "two.md");
  files["one.md"] = PICKS.replace("# Picks", "# Another doc");
  await docs.load(cx);
  const picks = (key) => Object.values(all()[key]?.said ?? {}).map(({ pick }) => pick);
  assert.deepEqual([picks("~/.claude/plans/two.md"), picks("~/.claude/plans/one.md")], [["b", "a"], []]);
});

test("at random: words typed in a doc that moves are kept with it or sent, whatever you press between", async () => {
  for (let seed = Number(process.env.SEED ?? 1), last = seed + Number(process.env.ROUNDS ?? 40); seed < last; seed++) {
    const { random } = await import("../../random.mjs"),
      next = random(seed),
      under = (n) => Math.floor(next() * n),
      page = await open(),
      { docs, cx, files, sent } = page,
      OTHER = "~/.claude/plans/other.md",
      typed = new Map(),
      picked = new Map(),
      left = new Set(),
      strangers = new Set(),
      did = [];
    let at = "~/.claude/plans/picks.md",
      moves = 0;
    const name = (key) => key.slice(key.lastIndexOf("/") + 1),
      all = () => host.state.shared["tc.docs.answers"],
      isHere = () => docs.doc()?.title === "Picks", // It's the list where the page hasn't heard of the new place yet.
      load = () => docs.load(cx);
    files["other.md"] = "# Other\n\nWords.\n";
    await load();
    const second = new docs.constructor();
    second.init(null, cx);
    await settle();
    // Herdr draws a page again as what's shared changes. It can cut that off anywhere, and then draws again. A draw can't make a text box
    // or a scroll place, nor keep anything: it can run in the turn of another panel, with that one's storage.
    const draws = () => {
      const { setItem } = localStorage,
        make = ScrollHandle.new,
        { notes } = docs.answers,
        [thing, name] = [
          [notes, "set"],
          [notes, "delete"],
          [docs.scrolls, "set"],
          [docs.scrolls, "delete"],
          [docs.comments, "goesAlong"],
        ][under(5)],
        inDraw = () => assert.fail(`seed ${seed}: kept or made in a draw after ${did.join(", ")}`);
      localStorage.setItem = ScrollHandle.new = inDraw;
      try {
        if (!under(3))
          thing[name] = () => {
            throw new Error("cut off");
          };
        docs.doc();
      } catch (e) {
        if (e.message !== "cut off") throw e;
      } finally {
        delete thing[name];
      }
      try {
        docs.doc();
      } finally {
        localStorage.setItem = setItem;
        ScrollHandle.new = make;
      }
    };
    const acts = {
      type() {
        if (!isHere()) return;
        page.draw();
        const q = page.q[under(2)],
          note = [...docs.answers.notes.values()].find((one) => one.q.key === q && one.doc.key === docs.doc().key),
          words = `words ${did.length} of ${seed}`;
        if (!note) return;
        note.input.set_value(words);
        note.input.listeners.change({}, cx);
        typed.set(q, words);
      },
      async pick() {
        const nth = under(2),
          letter = "ab"[under(2)],
          id = page.choice(nth, letter);
        if (!isHere() || !find(page.draw(), id)) return;
        const was = docs.answers.said(docs.doc())[page.q[nth]];
        if (was?.sent) return;
        await page.click(id);
        picked.set(page.q[nth], was?.pick === letter ? null : letter); // The same one again lets go of it.
      },
      // To another path, or back to one it was at.
      async move() {
        const to = left.size && !under(3) ? [...left][under(left.size)] : `~/.claude/plans/moved-${++moves}.md`,
          listed = structuredClone(saidNow["tc.docs.listed"]),
          isCutOff = !under(4);
        files[name(to)] = files[name(at)];
        delete files[name(at)];
        left.add(at);
        left.delete(to);
        at = to;
        // The page reads it itself, or another page does first.
        if (under(2)) await load();
        else await second.load(cx);
        // Herdr stopped it once it was known where the doc went, before the list of docs was kept.
        if (isCutOff) saidNow["tc.docs.listed"] = host.state.shared["tc.docs.listed"] = listed;
      },
      // Another doc that asks the same is written where it was.
      async taken() {
        if (!left.size) return;
        const path = [...left][under(left.size)];
        left.delete(path);
        strangers.add(path);
        files[name(path)] = PICKS.replace("# Picks", `# Another doc ${strangers.size}`);
        await second.load(cx);
      },
      load,
      go: () => docs.show(isHere() ? OTHER : at, cx),
      // To another page and back, which opens the doc that was up.
      pages() {
        const was = docs.doc()?.title;
        docs.show("activity", cx);
        docs.showPage("docs", cx);
        if (was) assert.equal(docs.doc()?.title, was, `seed ${seed}: the doc isn't up after ${did.join(", ")}`);
      },
      rest() {
        for (const note of docs.answers.notes.values()) if (note.typed) note.typed -= 60_000;
        docs.answers.rest(docs.doc());
        if (docs.doc()) docs.answers.tick(docs.doc());
      },
      send: () => isHere() && docs.answers.send(docs.doc(), cx),
    };
    for (let i = 0; i < 25; i++) {
      const what = Object.keys(acts)[under(9)];
      did.push(what);
      await acts[what]();
      await settle();
      draws();
    }
    await load();
    docs.close();
    const went = sent.map((args) => args.join(" ")).join("\n");
    for (const [q, words] of typed)
      assert.ok(
        all()[at]?.said[q]?.note === words || went.includes(words),
        `seed ${seed}: "${words}" is gone after ${did.join(", ")}`,
      );
    assert.equal(new Set(docs.open).size, docs.open.length, `seed ${seed}: two tabs for a doc after ${did.join(", ")}`);
    for (const path of strangers)
      assert.deepEqual(
        all()[path]?.said ?? {},
        {},
        `seed ${seed}: another doc has your answers after ${did.join(", ")}`,
      );
    for (const [q, letter] of picked)
      assert.equal(all()[at]?.said[q]?.pick ?? null, letter, `seed ${seed}: a choice is gone after ${did.join(", ")}`);
    const each = went.match(new RegExp(`words \\d+ of ${seed}\\b`, "g")) ?? [];
    assert.equal(new Set(each).size, each.length, `seed ${seed}: words went twice after ${did.join(", ")}`);
  }
});

test("the × of a page on half the window doesn't close it while its answers are going", async () => {
  const send = slow(),
    page = await open({
      hc: send.hc,
      panes: [
        { pane: "p1", mod: "tc-docs", tab: "tab1" },
        { pane: "p2", terminal: "t14", tab: "tab1" },
      ],
      focused: { tab: "tab1", pane: "p1" },
    });
  await page.click(page.choice(0, "b"));
  await page.click("answers-send");
  const { closeHalf } = await loadMod("../shared/open-page.js");
  host.ran.length = 0;
  closeHalf();
  assert.ok(!host.ran.some(([name]) => name === "pane.close"));
  await send.arrive();
  closeHalf();
  assert.ok(
    host.ran.some(([name]) => name === "pane.close"),
    "and does once they've gone",
  );
});

test("a pick changed in the sidebar after it went opens the doc again, and taking it back marks it done again", async () => {
  const page = await open(),
    doc = page.docs.doc(),
    { command } = await rowOf(),
    { keepAnswers } = await loadMod("../shared/doc-answers.js");
  const went = { [page.q[0]]: { pick: "a", sent: 1 }, [page.q[1]]: { pick: "a", sent: 1 } };
  keepAnswers(doc, { said: went });
  await command(`answered=${PLANS}/picks.md`);
  assert.ok(done());
  keepAnswers(doc, { said: { ...went, [page.q[0]]: { pick: "b", sent: null, was: { pick: "a", sent: 1 } } } });
  await command(`changed=${PLANS}/picks.md`);
  assert.equal(done(), undefined);
  assert.ok(page.at(page.choice(0, "b")), "its choices are open to change on the page");
  keepAnswers(doc, { said: went });
  await command(`changed=${PLANS}/picks.md`);
  assert.equal(done(), doc.verdict.text);
});

test("a doc saved twice in one second at the same size shows the second save, where the listing has only whole seconds", async () => {
  const page = await open(),
    second = Math.floor(Date.now() / 1000) * 1000;
  host.state.exec = async () => ({
    code: 0,
    stdout: Object.entries(page.files)
      .map(([name, b]) => `${second} ${b.length} ${PLANS}/${name}`)
      .join("\n"),
    stderr: "",
  });
  await page.docs.load(page.cx);
  page.files["picks.md"] = PICKS.replace("Which direction?", "Which placement?");
  await page.docs.load(page.cx);
  assert.match(text(page.draw()), /Which placement\?/);
});

test("a file a link in a terminal passed on opens at its line, by the row that's always there", async () => {
  await open();
  const { command } = await rowOf(),
    file = `${tempFolder("passed-on-").replace(/\\/g, "/")}/plan.md`;
  writeFileSync(file, "# Plan");
  host.state.exec = async () => ({ code: 0, stdout: "", stderr: "" });
  await command(`file=${JSON.stringify({ path: file, line: 7, section: null })}`);
  for (let i = 0; i < 50 && !saidNow["tc.docs.open"]; i++) await new Promise((done) => setTimeout(done, 10));
  const { path, line } = saidNow["tc.docs.open"];
  assert.deepEqual([path, line], [file, 7]);
});

test("Enter pressed on a doc's step doesn't mark done a newer request saved since", async () => {
  const body = "# Step\n\nVerdict: needs you: type `yes` in the `hq` session.\n",
    page = await open({ body }),
    { command } = await rowOf();
  const typed = { path: `${PLANS}/picks.md`, hash: page.docs.doc().hash };
  for (const newer of [body.replace("yes", "no, wait"), `${body}\nType \`publish it\` there too.\n`]) {
    page.files["picks.md"] = newer;
    await command(`step-sent=${JSON.stringify(typed)}`);
    assert.equal(done(), undefined);
  }
  page.files["picks.md"] = body;
  await command(`step-sent=${JSON.stringify(typed)}`);
  assert.ok(done(), "and does when it still asks the same");
});

test("the row hears that answers went as soon as they do, so closing Docs right after still marks the doc done", async () => {
  const page = await open();
  await page.click(page.choice(0, "a"));
  await page.click(page.choice(1, "a"));
  host.state.exec = () => new Promise(() => {}); // The page is closed before its list comes back.
  await page.click("answers-send");
  assert.ok(host.ran.some(([name]) => name === `tc-docs.answered=${KEY}`));
});

test("a step for the session that asked, which has closed, is copied and never typed into another with the same plan", async () => {
  const body = "# Step\n\nVerdict: needs you: approve it.\n\nType `yes` in this session.\n",
    planned = { address: "t1", name: "other", state: "live", report: {}, labels: { "tc.plan": KEY }, created_ms: 1 };
  const page = await open({ body, from: { address: "t2", name: "gone" }, terminals: [planned] });
  page.draw();
  assert.equal(page.docs.nextOf(page.docs.doc()).kind, "copy");
});

// ---- a session that goes on editing its doc after the answers went

const { follow, askNow } = await loadMod("tc-docs/answers.js");
const MIN = 60_000,
  working = { ...HQ, status: "working" },
  resting = { ...HQ, status: "idle" },
  other = { ...resting, address: "t99", name: "someone-else" };
const kept = () => host.state.shared["tc.docs.answers"][KEY].said;
// Answers both questions, the first with what `first` gives, and has the doc settle.
async function answered(first) {
  const page = await open({ terminals: [working] });
  await first(page);
  await page.click(page.choice(1, "a"));
  await page.click("answers-send");
  assert.ok(done(), "nothing in it is left to answer");
  const edit = async (from, to) => {
    page.files["picks.md"] = page.files["picks.md"].replace(from, to);
    await page.docs.load(page.cx);
  };
  const { setDone } = await loadMod("tc-docs/store.js"),
    { adds } = await loadMod("tc-docs/note-store.js");
  return {
    ...page,
    edit,
    adds,
    undoes: (doc) => setDone(doc, false),
    look: (minutes = 0) => follow([page.docs.doc()], Date.now() + minutes * MIN),
    asks: () => done() !== page.docs.doc().verdict.text,
  };
}
const back = (page) => {
  page.type(0, "Show me two more.");
};
const picked = (page) => page.click(page.choice(0, "b"));

test("a doc whose session is still working on the answers doesn't ask again, and does once that session stops", async () => {
  const page = await answered(picked);
  await page.edit("needs you: two questions", "needs you: try it on your Mac");
  assert.ok(page.asks());
  page.look();
  assert.ok(!page.asks(), "its session is still on it");
  host.state.terminals = [resting];
  page.look(2);
  assert.ok(!page.asks(), "one look at rest can fall between two turns");
  page.look(3);
  assert.ok(page.asks());
  page.look(4);
  assert.ok(page.asks(), "and it stays");
});

test("a question worded another way keeps its answer, and one with another choice asks again", async () => {
  const page = await answered(picked);
  await page.edit("Which direction?", "Which direction should it go?");
  page.look();
  const [first] = (await loadMod("tc-docs/questions.js")).questionsIn(page.docs.doc());
  assert.notEqual(first.key, page.q[0]);
  assert.equal(kept()[first.key].pick, "b");
  await page.edit("- **b. The reader.** Nicest.", "- **b. The page.** Nicest.");
  page.look();
  const [changed] = (await loadMod("tc-docs/questions.js")).questionsIn(page.docs.doc());
  assert.equal(kept()[changed.key], undefined);
});

const keysNow = async (page) => (await loadMod("tc-docs/questions.js")).questionsIn(page.docs.doc()).map((q) => q.key);
const saved = async (page, from, to) => {
  page.files["picks.md"] = page.files["picks.md"].replace(from, to);
  await page.docs.load(page.cx);
  page.docs.answers.tick(page.docs.doc());
};

test("a pick not sent yet stays when its question is worded another way, and only the note when a choice changes", async () => {
  const page = await open();
  await page.click(page.choice(0, "b"));
  page.type(0, "But smaller.");
  page.docs.answers.keepNotes(page.docs.doc());
  await saved(page, "Which direction?", "Which direction should it go?");
  let [first] = await keysNow(page);
  assert.notEqual(first, page.q[0]);
  assert.deepEqual([kept()[first].pick, kept()[first].note], ["b", "But smaller."]);
  assert.match(bar(page), /^1 of 2 answered/);
  await saved(page, "- **b. The reader.** Nicest.", "- **b. The page.** Nicest.");
  [first] = await keysNow(page);
  assert.deepEqual([kept()[first].pick ?? null, kept()[first].note], [null, "But smaller."], "b is another choice now");
  assert.equal(page.docs.answers.notes.get(`${KEY}|${first}`).input.value(), "But smaller.");
  await page.click("answers-send");
  assert.match(page.sent[0][2], /^20\b.*But smaller\./);
});

test("a correction not sent yet stays ahead of the answer it corrects, however its question is worded next", async () => {
  const BODY = PICKS.replace("Which direction?", "Keep the tabs?");
  for (const back of ["Keep tabs?", "Keep the tabs?"])
    for (const letter of ["b", null]) {
      const page = await open({ body: BODY }),
        name = `${back} ${letter}`;
      await page.click(page.choice(0, "a"));
      await page.click("answers-send");
      await saved(page, "Keep the tabs?", "Should we keep the tabs?");
      let [first] = await keysNow(page);
      assert.equal(kept()[first].pick, "a", "the answer comes along");
      await page.click(`change-${first}`);
      await page.click(`choice-${first}-${letter ?? "a"}`);
      await saved(page, "Should we keep the tabs?", back);
      [first] = await keysNow(page);
      assert.deepEqual([kept()[first].pick ?? null, Boolean(kept()[first].sent)], [letter, false], name);
      assert.match(bar(page), letter ? /^1 of 2 answered/ : /^0 of 2 answered/, name);
      if (letter) {
        await page.click("answers-send");
        assert.match(page.sent.at(-1)[2], /^20b\n/, name);
      }
    }
});

test("an answer sent for a question stays, though a draft from before it is still kept under its old words", async () => {
  const page = await open({ body: PICKS.replace("Which direction?", "Keep the tabs?") });
  await page.click(page.choice(0, "b"));
  page.files["picks.md"] = page.files["picks.md"].replace("Keep the tabs?", "Should we keep the tabs?");
  await page.docs.load(page.cx);
  const [first] = await keysNow(page),
    { said } = host.state.shared["tc.docs.answers"][KEY];
  host.state.shared["tc.docs.answers"] = {
    [KEY]: {
      ...host.state.shared["tc.docs.answers"][KEY],
      said: {
        ...said,
        [first]: {
          pick: "a",
          note: "",
          sent: Date.now(),
          asked: { ...said[page.q[0]].asked, title: "Should we keep the tabs?" },
        },
      },
    },
  };
  page.docs.answers.tick(page.docs.doc());
  assert.deepEqual([kept()[first].pick, Boolean(kept()[first].sent)], ["a", true]);
});

test("a note never becomes the answer to another question that takes its number", async () => {
  const page = await open();
  page.type(0, "Yes, delete the old one");
  page.docs.answers.keepNotes(page.docs.doc());
  await saved(page, /## 20[\s\S]*?(?=## 21)/, "");
  await saved(page, "## 21. Answer here?", "## 20. Answer here?");
  assert.match(bar(page), /^0 of 1 answered/);
  await page.click("answers-send");
  assert.deepEqual(page.sent, []);

  const same = await open({
    body: PICKS.replace(
      /(## 20\. Which direction\?\n)[\s\S]*?(?=## 21)/,
      (_all, head) => `${head}\n${PICKS.slice(PICKS.indexOf("- **", PICKS.indexOf("## 21")))}\n`,
    ),
  });
  same.type(0, "Yes, delete it");
  same.docs.answers.keepNotes(same.docs.doc());
  await saved(same, /## 20[\s\S]*?(?=## 21)/, "");
  await saved(same, "## 21. Answer here?", "## 20. Answer here?");
  assert.match(bar(same), /^0 of 1 answered/, "though both are a yes or a no");
});

test("what you wrote stays with the words it was for when its question asks for more, in sight and never sent, until you take it over", async () => {
  const BODY = PICKS.replace("Which direction?", "Deploy to staging?")
    .replace("**a. The list.**", "**a. Today.**")
    .replace("**b. The reader.**", "**b. Tomorrow.**");
  for (const typing of [false, true]) {
    const page = await open({ body: BODY });
    if (!typing) await page.click(page.choice(0, "a"));
    page.type(0, "Approved for tonight");
    if (!typing) page.docs.answers.keepNotes(page.docs.doc());
    await saved(page, "Deploy to staging?", "Deploy to staging and production?");
    const [first] = await keysNow(page);
    assert.match(bar(page), /^0 of 2 answered/);
    await page.click("answers-send");
    assert.deepEqual(page.sent, []);
    assert.equal(
      text(page.at(`left-${first}`)),
      `Not sent, from when it asked “Deploy to staging?”${typing ? "" : "A: Today"}Approved for tonightUseDismiss`,
    );
    await page.click(`use-${page.q[0]}`);
    assert.equal(page.docs.answers.notes.get(`${KEY}|${first}`).input.value(), "Approved for tonight");
    assert.equal(
      page.at(`left-${first}`) && text(page.at(`left-${first}`)),
      typing ? null : "Not sent, from when it asked “Deploy to staging?”A: TodayDismiss",
      "only the note moves",
    );
    await page.click("answers-send");
    assert.deepEqual(
      page.sent.map(([, , words]) => words.split("\n")[0]),
      ["20: Approved for tonight"],
    );
  }
});

test("what you wrote for a question that's gone shows under the last one, and what a pick was for when only its choices changed", async () => {
  const page = await open();
  page.type(0, "Neither.");
  page.docs.answers.keepNotes(page.docs.doc());
  await page.click(page.choice(1, "b"));
  await saved(page, /## 20[\s\S]*?(?=## 21)/, "");
  await saved(page, "**b. No.**", "**b. Later.**");
  const [last] = await keysNow(page);
  assert.equal(
    text(page.at(`left-${last}`)),
    "Not sent, from question 20, “Which direction?”Neither.DismissNot sent, from before its choices changedB: NoDismiss",
  );
  assert.equal(page.at(`use-${page.q[0]}`), null, "it was for another question");
  await page.click(`choice-${last}-a`);
  await page.click("answers-send");
  assert.equal(page.sent[0][2].split("\n")[0], "21a");
  assert.equal(page.at(`left-${last}`), null, "until that's answered");
});

test("each answer keeps what its doc said as you gave it, also as its note goes on to other choices, and through a reload", async () => {
  const page = await open();
  page.type(0, "Neither.");
  page.docs.answers.keepNotes(page.docs.doc());
  await page.click(page.choice(1, "b"));
  const [, choice] = PICKS.match(/## 20[\s\S]*?\*\*b\. (.+?)\*\*/),
    { read } = kept()[page.q[0]],
    says = choice.toLowerCase().replace(/\W+$/, "");
  for (const key of page.q.slice(0, 2)) {
    assert.equal(kept()[key].read.hq, null);
    assert.equal(kept()[key].read.doc.title, kept()[key].asked.title);
  }
  assert.ok(read.shown.includes(says), read.shown);
  await saved(page, `**b. ${choice}**`, "**b. Something else.**");
  const [first] = await keysNow(page);
  assert.deepEqual([kept()[first].note, kept()[first].read], ["Neither.", read]);
  (await loadMod("tc-docs/store.js")).setDone(page.docs.doc(), true);
  const { say } = await loadMod("../shared/doc-answers.js");
  say({ key: KEY }, { key: page.q[1] }, { sent: Date.now() });
  (await loadMod("tc-docs/store.js")).setDone(page.docs.doc(), false);
  assert.deepEqual(kept()[first].read, read, "nor after Undo");
  // One that went, and is asked again.
  const went = await open();
  went.type(0, "Neither.");
  await went.click(went.choice(1, "b"));
  await went.click("answers-send");
  (await loadMod("tc-docs/store.js")).setDone(went.docs.doc(), false);
  await saved(went, `**b. ${choice}**`, "**b. Something else.**");
  const [undone] = await keysNow(went);
  assert.deepEqual([kept()[undone].note, kept()[undone].read], ["Neither.", read], "sent, and then Undo");
  // The same while it's still being typed.
  const typing = await open();
  typing.type(0, "Neither.");
  await saved(typing, `**b. ${choice}**`, "**b. Something else.**");
  typing.docs.answers.catchUp(typing.docs.doc());
  typing.docs.answers.keepNotes(typing.docs.doc());
  const [now] = await keysNow(typing);
  assert.deepEqual([kept()[now].note, kept()[now].read], ["Neither.", read]);
});

test("a pick asked again with Undo goes along when its question is worded another way", async () => {
  const page = await open();
  for (const nth of [0, 1]) await page.click(page.choice(nth, "b"));
  await page.click("answers-send");
  (await loadMod("tc-docs/store.js")).setDone(page.docs.doc(), false);
  await saved(page, "Which direction?", "Which direction should it go?");
  assert.equal(kept()[(await keysNow(page))[0]].pick, "b");
});

test("an older answer to other words of a question never comes back over a newer one", async () => {
  const [ONE, TWO, THREE] = ["Keep the tabs?", "Should we keep the tabs?", "Should we keep tabs?"],
    { say } = await loadMod("../shared/doc-answers.js"),
    start = async (both) => {
      const page = await open({ body: PICKS.replace("Which direction?", ONE) });
      await page.click(page.choice(0, "a"));
      if (both) await page.click(page.choice(1, "a"));
      await page.click("answers-send");
      say({ key: KEY }, { key: page.q[0] }, { words: "Said on the board" });
      await saved(page, ONE, TWO);
      return [page, (await keysNow(page))[0]];
    };
  let [page, first] = await start(true);
  (await loadMod("tc-docs/store.js")).setDone(page.docs.doc(), false);
  await page.click(`choice-${first}-b`);
  await saved(page, TWO, ONE);
  assert.equal(kept()[(await keysNow(page))[0]].pick, "b", "asked again with Undo, the old pick isn't a new one");
  await page.click("answers-send");
  assert.equal(page.sent.at(-1)[2].split("\n")[0], "20b 21a");

  for (const next of [THREE, ONE]) {
    [page, first] = await start();
    await page.click(`change-${first}`);
    await page.click(`choice-${first}-b`);
    await page.click("answers-send");
    await saved(page, TWO, next);
    const now = kept()[(await keysNow(page))[0]];
    assert.deepEqual([now.pick, Boolean(now.sent), now.words ?? null], ["b", true, null], next);
  }
});

test("a note that stayed behind is still in sight after Undo, only under its own question, and Dismiss lets it go", async () => {
  const page = await open({ body: PICKS.replace("Which direction?", "Deploy to staging?") });
  page.type(0, "Approved for tonight");
  page.docs.answers.keepNotes(page.docs.doc());
  await saved(page, "Deploy to staging?", "Deploy to staging and production?");
  const [one, two] = await keysNow(page);
  for (const key of [one, two]) await page.click(`choice-${key}-b`);
  await page.click("answers-send");
  (await loadMod("tc-docs/store.js")).setDone(page.docs.doc(), false);
  assert.match(text(page.at(`left-${one}`)), /Approved for tonight/);
  await page.click(`drop-${page.q[0]}`);
  assert.equal(page.at(`left-${one}`), null);
  assert.equal(kept()[page.q[0]], undefined);
  await page.click(`restore-${page.q[0]}`);
  assert.match(text(page.at(`left-${one}`)), /Approved for tonight/, "Undo brings it back");
  assert.equal(page.at(`dropped-${page.q[0]}`), null);
  await page.click(`drop-${page.q[0]}`);
  assert.ok(page.at(`restore-${page.q[0]}`));
  await saved(page, "Deploy to staging and production?", "Deploy to staging and production tonight?");
  const [now] = await keysNow(page);
  assert.notEqual(now, one);
  assert.ok(page.at(`restore-${page.q[0]}`), "it follows the question as it's worded again");
  const { key } = page.docs.doc();
  page.docs.show(null, page.cx);
  page.docs.show(key, page.cx);
  assert.ok(page.at(`choice-${now}-b`) && !page.at(`restore-${page.q[0]}`), "until the doc is left");

  const choices = "\n\n- **a. Yes.** Ok.\n- **b. No.** Ok.\n\n",
    many = await open({
      body: `# P\n\nVerdict: needs you: three.\n\n## Rename the file?${choices}## Delete the old repo?${choices}## Ship it?${choices}`,
    });
  many.type(0, "Yes, go ahead");
  many.docs.answers.keepNotes(many.docs.doc());
  await saved(many, "Rename the file?", "Rename the file and the folder?");
  const keys = await keysNow(many);
  assert.deepEqual(
    keys.map((key) => many.at(`left-${key}`) && text(many.at(`left-${key}`))),
    [null, null, "Not sent, from “Rename the file?”Yes, go aheadDismiss"],
    "with no number, it's no other question's to use",
  );
});

test("a note that went before Undo isn't asked for again by an answer typed in chat", async () => {
  const page = await open();
  await page.click(page.choice(0, "a"));
  page.type(0, "Until March");
  await page.click(page.choice(1, "a"));
  await page.click("answers-send");
  (await loadMod("tc-docs/store.js")).setDone(page.docs.doc(), false);
  const { merged } = await loadMod("../shared/doc-answers.js"),
    heard = { pick: "b", note: "", sent: Date.now() + 1000 };
  assert.deepEqual([merged(kept()[page.q[0]], heard).sent, merged(kept()[page.q[0]], heard).note], [heard.sent, ""]);
  assert.equal(merged({ ...kept()[page.q[0]], note: "Until April" }, heard).note, "Until April");
});

test("a note that went while its question was answered in chat isn't asked for again", async () => {
  const send = slow(),
    page = await open({ hc: send.hc });
  await page.click(page.choice(0, "a"));
  page.type(0, "Until March");
  page.docs.answers.keepNotes(page.docs.doc());
  await page.click("answers-send");
  const { say, answersTo } = await loadMod("../shared/doc-answers.js"),
    doc = { key: KEY },
    at = Date.now() + 5;
  say(doc, { key: page.q[0] }, { pick: "b", note: "Until March", sent: null, was: { pick: "b", note: "", sent: at } });
  await send.arrive();
  const { pick, note, sent, was } = answersTo(doc).said[page.q[0]];
  assert.deepEqual([pick, note, sent, was ?? null], ["b", "Until March", at, null]);
});

test("what a send delivered stands over an answer typed in chat before it, that was heard meanwhile", async () => {
  const { merged } = await loadMod("../shared/doc-answers.js");
  for (const more of [null, "And tell Sam"]) {
    const send = slow(),
      page = await open({ hc: send.hc }),
      [key] = page.q,
      set = (answer) => {
        const all = host.state.shared["tc.docs.answers"];
        host.state.shared["tc.docs.answers"] = {
          ...all,
          [KEY]: { ...all[KEY], said: { ...all[KEY].said, [key]: answer } },
        };
      };
    await page.click(page.choice(0, "a"));
    page.type(0, "Until March");
    page.docs.answers.keepNotes(page.docs.doc());
    await page.click("answers-send");
    set(merged({ ...kept()[key], ...(more && { note: more }) }, { pick: "b", note: "", sent: Date.now() - 60_000 }));
    await send.arrive();
    const now = kept()[key];
    assert.deepEqual(
      [now.pick, now.note, Boolean(now.sent), now.was?.pick ?? null],
      more ? ["a", more, false, "a"] : ["a", "Until March", true, null],
    );
  }
});

test("a note that was only copied still has to go after Undo or Change, whatever is typed in chat", async () => {
  const { merged } = await loadMod("../shared/doc-answers.js");
  for (const how of ["Undo", "Change"]) {
    const page = await open({ terminals: [] });
    await page.click(page.choice(0, "a"));
    page.type(0, "Until March");
    if (how === "Undo") await page.click(page.choice(1, "a"));
    await page.click("answers-send");
    assert.equal(kept()[page.q[0]].copied, true);
    if (how === "Undo") (await loadMod("tc-docs/store.js")).setDone(page.docs.doc(), false);
    else await page.click(`change-${page.q[0]}`);
    const { pick, note, sent } = merged(kept()[page.q[0]], { pick: "b", note: "", sent: Date.now() + 1000 });
    assert.deepEqual([pick, note, sent], ["b", "Until March", null], how);
  }
});

test("words from the Inbox and what's typed in the doc's box since are both kept, whichever comes last", async () => {
  const page = await open(),
    { answers } = page.docs,
    note = (words) => {
      const all = host.state.shared["tc.docs.answers"],
        said = all[KEY]?.said ?? {};
      host.state.shared["tc.docs.answers"] = {
        ...all,
        [KEY]: { ...all[KEY], said: { ...said, [page.q[1]]: { ...said[page.q[1]], note: words } } },
      };
    },
    kept = () => host.state.shared["tc.docs.answers"][KEY].said[page.q[1]].note,
    box = answers.notes.get(`${KEY}|${page.q[1]}`).input;
  box.listeners.focus({}, page.cx);
  note("Both, please");
  answers.tick(page.docs.doc());
  assert.equal(box.value(), "Both, please", "the box you're in shows them");
  note("Both, please, by noon");
  page.type(1, "And the footer");
  answers.keepNotes(page.docs.doc());
  assert.equal(kept(), "Both, please, by noon\nAnd the footer");
  answers.tick(page.docs.doc());
  page.type(1, "Both, please\nAnd the footer too");
  answers.keepNotes(page.docs.doc());
  assert.equal(kept(), "Both, please\nAnd the footer too", "a change you make to them stands");
});

test("typing over a note that another box changed since loses none of it and says none of it twice", async () => {
  const { typedOver } = await loadMod("../shared/doc-answers.js");
  for (const [now, had, words, keeps] of [
    ["A", "A", "", ""],
    ["", "A", "A and B", "A and B"],
    ["A\nB", "A", "A, really", "B\nA, really"],
    ["A\nB", "A", "", "B"],
    ["A", "", "A\nB", "A\nB"],
    ["A", "", "A, and B", "A, and B"],
    ["A", "", "", "A"],
    ["A, B\nx", "A\nx", "A\nxy", "A, B\nxy"], // Each changed a line of its own.
    ["A\nx, B", "A\nx", "A\nxy", "A\nx, B\nA\nxy"], // Both the same one, so nothing is dropped.
    ["Both, please, by noon", "Both, please", "Both, please and the footer", "Both, please, by noon\nand the footer"],
  ])
    assert.equal(typedOver(now, had, words), keeps, JSON.stringify([now, had, words]));
});

test("a note still being typed as its doc is closed is kept, and says so", async () => {
  const page = await open(),
    said = [];
  host.state.notify = ({ title }) => said.push(title);
  page.type(1, "both, for n");
  page.docs.closeByHand(KEY, page.cx);
  assert.deepEqual(said, ["Your note is kept"]);
  assert.equal(host.state.shared["tc.docs.answers"][KEY].said[page.q[1]].note, "both, for n");
});

test("a note being typed as its doc moves keeps its box, with no moment without one", async () => {
  const page = await open(),
    input = page.type(0, "Make it sm");
  input.listeners.focus({}, page.cx);
  page.files["moved.md"] = page.files["picks.md"];
  delete page.files["picks.md"];
  await page.docs.load(page.cx);
  const moved = KEY.replace("picks.md", "moved.md");
  assert.equal(page.docs.active, moved);
  assert.equal(page.docs.answers.notes.get(`${moved}|${page.q[0]}`)?.input.value(), "Make it sm");
});

test("every doc of a big folder that moves is followed", async () => {
  const page = await open(),
    { keyNow } = await loadMod("../shared/doc-answers.js"),
    body = page.files["picks.md"];
  for (let i = 0; i < 60; i++) page.files[`d${i}.md`] = `# Doc ${i}\n`;
  await page.docs.load(page.cx);
  for (const name of Object.keys(page.files)) {
    page.files[`new-${name}`] = page.files[name];
    delete page.files[name];
  }
  await page.docs.load(page.cx);
  assert.equal(page.files["new-picks.md"], body);
  assert.equal(keyNow(KEY), KEY.replace("picks.md", "new-picks.md"));
  assert.equal(Object.keys(host.state.shared["tc.docs.moved"]).length, 61);
});

test("a note that went stays gone from its box when the question gets other choices", async () => {
  const page = await open(),
    input = page.type(0, "Show me both.");
  input.listeners.focus({}, page.cx);
  await page.click("answers-send");
  await saved(page, "- **b. The reader.** Nicest.", "- **b. The page.** Nicest.");
  const [first] = await keysNow(page);
  assert.equal(page.docs.answers.notes.get(`${KEY}|${first}`).input.value(), "");
});

test("a pick goes back with its question to a wording where one was taken back", async () => {
  const page = await open();
  await page.click(page.choice(0, "b"));
  await page.click(page.choice(0, "b"));
  await saved(page, "Which direction?", "Which direction should it go?");
  await page.click(`choice-${(await keysNow(page))[0]}-a`);
  await saved(page, "Which direction should it go?", "Which direction?");
  assert.equal(kept()[page.q[0]].pick, "a");
  assert.match(bar(page), /^1 of 2 answered/);
});

test("a note being typed as its question is worded another way goes on in the same box", async () => {
  const page = await open(),
    input = page.type(0, "Make it sm");
  await saved(page, "Which direction?", "Which direction should it go?");
  const [first] = await keysNow(page),
    box = page.docs.answers.notes.get(`${KEY}|${first}`);
  assert.equal(box.input, input);
  input.set_value("Make it small.");
  input.listeners.change({}, page.cx);
  input.listeners.blur({}, page.cx);
  assert.equal(kept()[first].note, "Make it small.");
});

test("a note being typed as its number comes to ask something else is kept, and what's typed next goes in the new box", async () => {
  const page = await open(),
    input = page.type(0, "Make it sm");
  input.listeners.focus({}, page.cx);
  page.files["picks.md"] = page.files["picks.md"]
    .replace("Which direction?", "Delete the old rows?")
    .replace("- **b. The reader.** Nicest.", "- **b. Never.** Safest.");
  await page.docs.load(page.cx); // By the draw that follows it, since that one leaves the old box out.
  const [first] = await keysNow(page),
    box = page.docs.answers.notes.get(`${KEY}|${first}`).input;
  assert.notEqual(box, input);
  assert.deepEqual([box.value(), InputState.focused], ["", box]);
  assert.equal(kept()[page.q[0]].note, "Make it sm");
});

test("a tab closed while what you wrote is on its way says nothing of it, and one changed since is kept", async () => {
  const page = await open({ hc: () => new Promise(() => {}) }),
    now = () => host.state.shared["tc.docs.answers"][KEY],
    set = (change) => {
      host.state.shared["tc.docs.answers"] = {
        ...host.state.shared["tc.docs.answers"],
        [KEY]: { ...now(), ...change },
      };
    },
    says = () => page.docs.keptIn(page.docs.doc()),
    wait = async () => {
      for (let i = 0; i < 6; i++) await new Promise((resolve) => setImmediate(resolve));
    };
  page.type(0, "Neither.");
  await page.click("answers-send");
  await wait();
  assert.ok(now().goes, "it's on its way");
  assert.equal(says(), null, "a note with no pick");
  await page.click(page.choice(1, "b"));
  page.cx.sleep = () => new Promise(() => {});
  await page.click("answers-send");
  await wait();
  assert.ok(now().next, "it waits its turn");
  assert.equal(says(), null);
  set({ went: null, next: null, said: { [page.q[0]]: now().said[page.q[0]] } });
  assert.equal(says(), null, "from the Inbox, which doesn't say here what went");
  set({
    went: { [page.q[0]]: { pick: null, note: "Neither." } },
    said: { [page.q[0]]: { ...now().said[page.q[0]], note: "Smaller" } },
  });
  assert.equal(says(), "Your note is kept");
});

test("a comment from a closed box that a reload cut off is said to have maybe arrived", async () => {
  await open();
  const { bringBack } = await loadMod("tc-docs/answers.js"),
    on = { kind: "p", key: "k", text: "x" };
  host.state.shared["tc.docs.comments"] = {
    [KEY]: { list: [], drafts: [{ id: "c1", on, text: "Half", shut: true }], gone: [] },
  };
  host.state.shared["tc.docs.answers"] = {
    [KEY]: { said: {}, sending: 1, sendId: "side-1", goes: { "c1 Half": 1 }, goesTo: { address: "t14", name: "hq" } },
  };
  bringBack([]);
  host.state.shared["tc.docs.answers"][KEY].sendId = "page-1-1@p1";
  bringBack([]);
  bringBack([]);
  assert.deepEqual(host.state.shared["tc.docs.answers"][KEY].lost?.["c1 Half"]?.maybe, true);
});

test("a note being typed as its doc moves is kept where the doc went, in the same box", async () => {
  // With "gap" the page hasn't read its folder since, and with "window" another window's page read it first.
  for (const how of ["blur", "rest", "page", "gap", "window"]) {
    const page = await open(),
      moved = "~/.claude/plans/moved.md",
      { answers } = page.docs,
      input = page.type(0, "Only after tests");
    input.listeners.focus({}, page.cx);
    page.files["moved.md"] = page.files["picks.md"];
    delete page.files["picks.md"];
    if (how === "window" || how === "gap") {
      for (const one of Object.values(globalThis[Symbol.for("tc.typing")] ?? {})) one.box = one.left = null;
      const row = new (await loadMod("tc-docs/main.js")).default();
      row.init(null, { ...page.cx, ticks: [], timer: { every() {}, after() {} } });
      await settle();
    }
    if (how === "gap") {
      const was = page.docs.doc();
      answers.tick(was);
      assert.equal(answers.notes.get(`${KEY}|${page.q[0]}`)?.input ?? input, input, "no blank box in its place");
    }
    await page.docs.load(page.cx);
    if (how === "blur") input.listeners.blur({}, page.cx);
    if (how === "page") {
      answers.notes.forEach((note) => {
        if (note.typed) note.typed = 1;
      });
      page.docs.arrivesUntil = 0; // The page is in.
      for (const tick of page.cx.ticks) tick(page.cx);
      assert.equal(
        host.state.shared["tc.docs.answers"][moved].said[page.q[0]]?.note,
        "Only after tests",
        "before the doc is opened again",
      );
    }
    const doc = page.docs.docs.find((one) => one.key === moved);
    answers.notes.forEach((note) => {
      if (note.typed) note.typed = 1;
    });
    answers.tick(doc);
    const all = host.state.shared["tc.docs.answers"];
    assert.equal(all[moved].said[page.q[0]]?.note, "Only after tests", how);
    assert.equal(all[KEY]?.said[page.q[0]]?.note, undefined, "and not where it was");
    assert.equal(answers.notes.get(`${moved}|${page.q[0]}`).input, input);
    input.set_value("Only after tests pass");
    input.listeners.change({}, page.cx);
    input.listeners.blur({}, page.cx);
    assert.equal(host.state.shared["tc.docs.answers"][moved].said[page.q[0]].note, "Only after tests pass");
  }
});

test("an answer that was on its way when its session took the verdict out is still logged", async () => {
  const page = await open(),
    list = host.state.exec,
    logged = [];
  host.state.exec = async (command, args, ...more) => {
    if (args?.[2] === "decided") {
      logged.push(args.at(-1));
      return { code: 0, stdout: "", stderr: "" };
    }
    return list(command, args, ...more);
  };
  host.state.hc = async () => {
    page.files["picks.md"] = page.files["picks.md"].replace(/^Verdict:.*$/m, "");
    return { code: 0, stdout: "", stderr: "" };
  };
  await page.click(page.choice(0, "b"));
  await page.click(page.choice(1, "a"));
  await page.click("answers-send");
  await settle();
  assert.deepEqual(logged, ["20b and 21a: The reader; Yes"]);
});

test("a note HQ passes on isn't asked again while a new session of that name works on it", async () => {
  const keeper = { ...working, address: "t1", name: "keeper", labels: { "tc.agent": "hq" } },
    nav = { ...working, address: "t30", name: "nav" };
  const page = await open({ from: { address: "t14", name: "nav" }, terminals: [keeper] });
  page.type(0, "Show me two more.");
  await page.click(page.choice(1, "a"));
  await page.click("answers-send");
  const at = (m) => follow([page.docs.doc()], Date.now() + m * 60_000),
    returned = () => kept()[page.q[0]].returned;
  const { reworking } = await loadMod("../shared/sent-back.js");
  assert.deepEqual([kept()[page.q[0]].asked.who, kept()[page.q[0]].asked.via], ["nav", true]);
  assert.deepEqual([...reworking()], [["t1", ["20"]]], "HQ's row says what it's on until then");
  at(1);
  assert.deepEqual([...reworking()], [["t1", ["20"]]], "and once HQ has started on it, which isn't nav having had it");
  host.state.terminals = [{ ...keeper, status: "idle" }, nav];
  at(2);
  at(3);
  assert.deepEqual([...reworking()], [["t30", ["20"]]]);
  assert.equal(returned(), false);
  host.state.terminals = [keeper];
  assert.deepEqual(
    [...reworking()],
    [],
    "nav had it and closed, so HQ, busy with something else, isn't said to be on it",
  );
  host.state.terminals = [{ ...keeper, status: "idle" }, nav];
  host.state.terminals = [
    { ...keeper, status: "idle" },
    { ...nav, status: "idle" },
  ];
  at(4);
  at(5);
  assert.equal(returned(), false, "it rests with the note in it");
  reworking({}, Date.now() + 4 * 60_000);
  assert.deepEqual([...reworking({}, Date.now() + 5 * 60_000)], [], "and its row doesn't say it's on it");
  host.state.terminals = [];
  at(6);
  assert.equal(returned(), false, "Herdr is only starting");
  host.state.terminals = [{ ...nav, address: "t40", name: "other" }];
  at(20);
  at(21);
  assert.equal(returned(), true);
});

for (const [ends, gone] of [
  ["closes", []],
  ["quits to its shell", [{ ...resting, agent: "pwsh.exe", program: { name: "pwsh", shell: true, agent: false } }]],
])
  test(`a question sent back stays with its session once that rests, and asks again when that ${ends} with the same choices`, async () => {
    const page = await answered(back);
    assert.equal(kept()[page.q[0]].back, true);
    assert.ok(!kept()[page.q[1]].back, "one with a pick is answered");
    page.look(5);
    host.state.terminals = [resting];
    for (const minutes of [5, 6, 90]) page.look(minutes);
    assert.ok(!page.asks(), "it has the note, so it's with it");
    host.state.terminals = [...gone, other];
    page.look(95);
    page.look(96);
    assert.ok(page.asks());
    assert.equal(kept()[page.q[0]].returned, true);
    assert.ok(kept()[page.q[1]].sent, "the other stays answered");
    // What was said went, so the box is empty and nothing would send it again.
    page.docs.answers.ready(page.docs.doc());
    assert.equal(
      page.docs.answers.notes.get(page.docs.answers.noteKey(page.docs.doc(), { key: page.q[0] })).input.value(),
      "",
    );
    assert.deepEqual(page.docs.answers.waiting(page.docs.doc()), []);
    assert.match(text(page.at("answer-bar")), /1 of 2 sent/);
    assert.match(text(page.at(`told-${page.q[0]}`)), /^Your last note.*Sent.*Show me two more\.$/);
    host.state.terminals = [resting, other];
    page.look(97);
    page.look(97);
    assert.ok(!page.asks(), "its session was only away");
  });

test("a note with no pick shows as with its session, over choices that can still be pressed", async () => {
  const page = await answered(back),
    [q] = page.q,
    told = () => text(page.at(`told-${q}`)),
    top = () => text(page.draw());
  assert.match(told(), /^With HQsince \S+.*Show me two more\.$/);
  assert.match(top(), /You picked 21A20 is with HQUndo/);
  assert.doesNotMatch(top(), /Your last note/);
  await page.click(page.choice(0, "b"));
  assert.ok(page.asks(), "a pick still has to go");
  assert.equal(kept()[q].pick, "b");
  page.look();
  await page.click(page.choice(0, "b"));
  page.look();
  assert.ok(!page.asks(), "taken back, it's with its session as before");
  assert.deepEqual([kept()[q].note, kept()[q].back], ["Show me two more.", true]);
  assert.match(told(), /^With HQ/);
  page.type(0, "And one in red.");
  assert.match(told(), /^With HQsince \S+.*Show me two more\.$/, "what's typed under it isn't what went");
  page.docs.answers.keepNotes(page.docs.doc());
  assert.ok(page.asks(), "so does another note");
  assert.match(told(), /Your last note.*Show me two more/);
  page.type(0, "");
  page.docs.answers.keepNotes(page.docs.doc());
  page.look();
  assert.ok(!page.asks());
  await page.click(page.choice(0, "a"));
  await page.click("answers-send");
  assert.ok(!page.asks());
  assert.equal(kept()[q].pick, "a");
  assert.match(top(), /You picked 20A and 21A/);
});

test("a note that's with its session takes nothing more while its doc asks for nothing, and words typed as it stopped stay in view", async () => {
  const page = await answered(back),
    [q] = page.q;
  page.docs.answers.ready(page.docs.doc());
  page.type(0, "And one in red.");
  await page.edit("needs you: two questions", "paused: reworking 20");
  page.look();
  page.docs.answers.keepNotes(page.docs.doc());
  assert.equal(kept()[q].note, "And one in red.");
  assert.ok(page.at(`told-${q}`), "it's still drawn as a question");
  page.docs.answers.notes.clear();
  page.docs.answers.ready(page.docs.doc());
  assert.equal(
    page.docs.answers.notes.get(page.docs.answers.noteKey(page.docs.doc(), { key: q }))?.input.value(),
    "And one in red.",
    "on a page made since too",
  );
  const other = await answered(back);
  await other.edit("needs you: two questions", "good, nothing for you");
  other.look();
  assert.match(text(other.draw()), /Show me two more\./);
  other.docs.answers.pick(other.docs.doc(), { key: other.q[0], options: [] }, "b");
  assert.ok(kept()[other.q[0]].sent, "a pick has nowhere to go from there");
  assert.equal(other.at(`note-${other.q[0]}`), null);
});

test("a doc paused meanwhile goes quiet again once a pick is taken back, or a closed session is here again", async () => {
  for (const leaves of [false, true]) {
    const page = await answered(back);
    await page.edit("needs you: two questions", "paused: reworking 20");
    page.look();
    await page.edit("paused: reworking 20", "needs you: two questions");
    page.look();
    assert.ok(!page.asks(), "the same request again asks nothing new");
    if (leaves) {
      host.state.terminals = [other];
      page.look(2);
      page.look(97);
      assert.ok(page.asks());
      page.look(98);
      host.state.terminals = [resting, other];
    } else {
      await page.click(page.choice(0, "b"));
      page.look();
      assert.ok(page.asks());
      await page.click(page.choice(0, "b"));
    }
    page.look(99);
    page.look(99);
    assert.ok(!page.asks(), leaves ? "its session is back" : "the pick was taken back");
  }
});

test("a doc you mark done with a question still with its session stays done, whatever that session does", async () => {
  const { setDone } = await loadMod("tc-docs/store.js"),
    closed = await answered(back),
    leaves = (minutes) => {
      host.state.terminals = [other];
      closed.look(minutes);
      closed.look(minutes + 95);
    };
  leaves(2);
  assert.ok(closed.asks());
  setDone(closed.docs.doc(), true);
  host.state.terminals = [resting, other];
  closed.look(98);
  leaves(99);
  assert.ok(!closed.asks(), "it closed again");
  const picks = await answered(back);
  await picks.click(picks.choice(0, "b"));
  setDone(picks.docs.doc(), true);
  await picks.edit("- **b. The reader.** Nicest.", "- **b. The page.** Nicest.");
  picks.look();
  assert.ok(!picks.asks(), "it changed a choice");
});

test("a question its session hands back stays yours, with a pick taken back or its session gone and here again", async () => {
  const { askNow } = await loadMod("tc-docs/answers.js"),
    picks = await answered(back);
  await picks.click(picks.choice(0, "b"));
  askNow(picks.docs.doc());
  await picks.click(picks.choice(0, "b"));
  picks.look();
  assert.ok(picks.asks());
  const closed = await answered(back);
  host.state.terminals = [other];
  closed.look(2);
  closed.look(97);
  askNow(closed.docs.doc());
  host.state.terminals = [resting, other];
  closed.look(98);
  assert.ok(closed.asks());
});

test("a note on its way is over an empty box that takes nothing until it has gone", async () => {
  const send = slow(),
    page = await open({ hc: send.hc, body: PICKS.replace(/\n## 21[\s\S]*$/, "\n") }),
    [q] = page.q;
  page.type(0, "Show me two more.");
  await page.click("answers-send");
  assert.match(text(page.at(`told-${q}`)), /^With HQsince \S+.*Show me two more\.$/);
  assert.match(text(page.at(`note-${q}`)), /Write your own answer/);
  assert.equal(page.at(page.choice(0, "a")).calls?.on_click, undefined);
  await send.arrive();
  assert.ok(done());
  assert.equal(kept()[q].note, "Show me two more.");
});

test("as you press Send, a note with no pick is drawn beside a pick that closes up, each with its own words", async () => {
  const page = await open({ hc: slow().hc }),
    [noted, picked] = page.q;
  page.type(0, "Show me two more.");
  await page.click(page.choice(1, "b"));
  page.type(1, "And in blue.");
  page.draw();
  page.cx.sleep = () => new Promise(() => {}); // Held at the draw the press brings.
  await page.click("answers-send");
  page.draw();
  assert.match(text(page.at(`told-${noted}`)), /^With HQsince \S+.*Show me two more\.$/);
  assert.equal(page.at(`answered-${noted}`), null, "nothing was picked, so it doesn't close up");
  assert.match(text(page.at(page.choice(1, "b"))), /No.*And in blue\./);
});

test("a choice's name over a picture has no colon at its end", async () => {
  const page = await open({
    body: "# Picks\n\nVerdict: needs you: one.\n\n## 20. Which look?\n\n- **a. The Sails:**\n\n![Sails](a.png)\n\n- **b. No sails.**\n\n![None](b.png)\n",
  });
  assert.match(text(page.at(page.choice(0, "a"))), /The Sails(?!:)/);
  assert.match(text(page.at(page.choice(0, "b"))), /No sails\./);
});

test("a pick that's only a picture is named by what it shows or by its letter, with your note after it", async () => {
  const ask = (number, a, b) =>
      `## ${number}. Which look?\n\n- **a.**\n\n![${a}](a${number}.png)\n\n- **b.**\n\n![${b}](b${number}.png)\n`,
    page = await open({
      body: `# Picks\n\nVerdict: needs you: two.\n\n${ask(20, "A light page", "A dark page")}\n${ask(21, "Screenshot", "Screenshot")}`,
    });
  for (const nth of [0, 1]) await page.click(page.choice(nth, "b"));
  page.type(1, "But bluer.");
  await page.click("answers-send");
  assert.match(text(page.at(`answered-${page.q[0]}`)), /A dark page/);
  assert.match(text(page.at(`answered-${page.q[1]}`)), /Choice B.*But bluer\./);
});

test("the top says nothing's picked until each of two questions with no number has its answer", async () => {
  const send = slow(),
    page = await open({ hc: send.hc, body: PICKS.replace("## 20. ", "## ").replace("## 21. ", "## ") });
  await page.click(page.choice(0, "b"));
  await page.click("answers-send");
  await send.arrive();
  await page.click(page.choice(1, "a"));
  await page.click("answers-send");
  assert.match(text(page.draw()), /You picked B and A/);
});

test("a doc whose one question has only your note says at the top who has it, and one beside it that's untouched still asks", async () => {
  const page = await open({ body: PICKS.replace(/\n## 21[\s\S]*$/, "\n"), terminals: [working] });
  page.type(0, "Show me two more.");
  await page.click("answers-send");
  assert.ok(done());
  assert.match(text(page.draw()), /With HQ since \S+Show me two more\.Undo/);
  const other = await open({ terminals: [working] });
  const { stillAsked } = await loadMod("../shared/doc-answers.js"),
    { questionsIn } = await loadMod("tc-docs/questions.js"),
    doc = other.docs.doc();
  other.type(0, "Show me two more.");
  await other.click("answers-send");
  assert.ok(!done(), "the untouched one still asks");
  assert.deepEqual(
    stillAsked({ key: doc.key, questions: questionsIn(doc) }).map(({ id }) => id),
    ["21"],
  );
});

test("the note being typed in stays on the page when it's scrolled away with no time to draw it", async () => {
  const page = await open({ terminals: [working] }),
    { docs } = page,
    doc = docs.doc(),
    q = page.q[1];
  [null, ...doc.blocks].forEach((_b, i) => docs.heights.set(`${doc.key}|${i}`, 900));
  docs.scrolls.get(doc.key).viewport_size = () => ({ width: 1000, height: 400 });
  docs.held = null;
  page.at("answer-bar");
  docs.pieces.ahead = 0.5;
  docs.pieces.enough = 0;
  page.at("answer-bar");
  assert.ok(!page.at(`note-${q}`));
  docs.answers.notes.get(docs.answers.noteKey(doc, { key: q })).focused = true;
  assert.ok(page.at(`note-${q}`));
});

test("a question sent back is asked afresh when its session says the new choices are ready", async () => {
  const page = await answered(back);
  askNow(page.docs.doc());
  assert.ok(page.asks());
  const { note, sent, returned, told } = kept()[page.q[0]];
  assert.deepEqual(
    [note, sent, returned, told.text],
    ["", null, undefined, "Show me two more."],
    "the last round's note is only what was said",
  );
  // With other choices it's another question, which has the note too, until it's answered.
  await page.edit("- **b. The reader.** Nicest.", "- **b. The page.** Nicest.");
  page.look();
  const [changed] = (await loadMod("tc-docs/questions.js")).questionsIn(page.docs.doc());
  assert.match(text(page.at(`told-${changed.key}`)), /Show me two more\.$/);
  await page.click(`choice-${changed.key}-a`);
  await page.click("answers-send");
  assert.ok(!page.at(`told-${changed.key}`));
});

test("an answer from before these were kept is left as it was", async () => {
  const page = await answered(picked),
    old = Object.fromEntries(Object.entries(kept()).map(([key, { pick, note, sent }]) => [key, { pick, note, sent }]));
  host.state.shared["tc.docs.answers"][KEY].said = old;
  host.state.terminals = [resting];
  page.look();
  page.look(5);
  assert.deepEqual(kept(), old);
  assert.ok(!page.asks());
});

// What tonight's doc looked like: two picked earlier have lost their numbers, and it asks for another one.
const WAYS =
    "- **a. Next in the bar.** Recommended: nothing new on screen.\n- **b. One page of questions.** One list.\n- **c. A pick goes on by itself.** One press.\n",
  LOOKS =
    "- **a. The marks Herdr already has.** Recommended: nothing to learn.\n- **b. A red card around it.** Loud.\n",
  LATER =
    "## 295. One button?\n\n- **a. One.** Recommended: one press.\n- **b. Two.** As now.\n\n## Which way through the docs\n\nYou picked a, Next in the bar.\n\n" +
    `${WAYS}\n## How a question looks like one\n\nYou picked b.\n\n${LOOKS}`,
  EARLIER = `# Picks\n\nVerdict: needs you: 245 and 246\n\n## 245. Which way through the docs?\n\n${WAYS}\n## 246. How does a question look like one?\n\n${LOOKS}`;
async function pickedThen(body, { first = EARLIER, change = (said) => said, picks = ["a", "b"] } = {}) {
  const { parseDoc } = await loadMod("tc-docs/docs.js"),
    { questionsIn } = await loadMod("tc-docs/questions.js"),
    page = await open({ body: first }),
    { follow } = await loadMod("tc-docs/answers.js"),
    { say, answersTo } = await loadMod("../shared/doc-answers.js"),
    { went } = await loadMod("../shared/sent-back.js"),
    was = page.docs.doc();
  questionsIn(was).forEach((q, i) => {
    const asked = {
      id: q.id,
      title: q.title,
      options: q.options.map((o) => ({ letter: o.letter, label: o.label.text })),
    };
    say(was, q, went(asked, { pick: picks[i], note: "" }, { at: 1000 + i, to: "t14" }));
  });
  const { keepAnswers } = await loadMod("../shared/doc-answers.js");
  keepAnswers(was, { said: change(answersTo(was).said, questionsIn(was)) });
  const doc = { ...parseDoc("picks.md", body, 2026), key: was.key, path: was.path, at: Date.now() };
  follow([doc]);
  const { said } = answersTo(doc),
    of = (title) => said[questionsIn(doc).find((q) => q.title.startsWith(title))?.key];
  return { ...page, doc, said, of, questionsIn };
}
const asksNow = (verdict, rest) => `# Picks\n\nVerdict: ${verdict}\n\n${rest}`;

test("a choice you've picked keeps its pick once its number is gone, so only the new one is counted, taken and sent", async () => {
  const { doc, of, docs, questionsIn } = await pickedThen(asksNow("needs you: one button or two, 295", LATER)),
    { answers } = docs;
  assert.equal(questionsIn(doc).length, 3); // Each still stands there.
  assert.deepEqual([of("Which way")?.pick, of("How a")?.pick, of("One button")], ["a", "b", undefined]);
  assert.deepEqual([of("Which way").sent, of("How a").sent], [1000, 1001]);
  assert.deepEqual(
    answers.leftToRecommend(doc).map((q) => q.id),
    ["295"],
  );
  assert.deepEqual(answers.waiting(doc), []);
  // One click opens it to change, and what's picked then is still to send.
  const q = questionsIn(doc)[1];
  answers.change(doc, q);
  answers.pick(doc, q, "b");
  assert.deepEqual(
    answers.waiting(doc).map(({ title }) => title),
    ["Which way through the docs"],
  );
});

test("a choice that lost its number is asked wherever the answer kept for it doesn't clearly match", async () => {
  const asks = (rest) => asksNow("needs you: 295", rest),
    open = async (body, options, title = "Which way") => {
      const { of, doc, questionsIn } = await pickedThen(body, options);
      assert.ok(
        questionsIn(doc).some((q) => q.title.startsWith(title)),
        title,
      );
      assert.equal(of(title), undefined, body.slice(0, 500));
    };
  // Other choices, another order or other words, one more, one less.
  await open(asks(LATER.replace("One page of questions", "One page with a Send")));
  await open(asks(LATER.replace("- **c. A pick goes on by itself.** One press.\n", "")));
  await open(asks(LATER.replace("One press.\n", "One press.\n- **d. A long page.** New.\n")));
  await open(
    asks(LATER.replace("a. Next in the bar", "a. One page of questions").replace("b. One page of", "b. Next in the")),
  );
  // Another question over the same choices.
  await open(asks(LATER.replace("## Which way through the docs", "## Which way through the files")), {}, "Which way");
  await open(
    asks(LATER.replace("## How a question looks like one", "## How a question never looks like one")),
    {},
    "How a",
  );
  // Asked again under another number.
  const again = await pickedThen(asks(LATER.replace("## Which way", "## 313. Which way")));
  assert.equal(again.of("Which way"), undefined);
  // Sent back with a note, answered in words, taken back, or changed and not sent yet.
  const first = (how) => ({
    change: (said, [q]) => ({ ...said, [q.key]: { ...said[q.key], ...how } }),
  });
  await open(asks(LATER), first({ pick: null, note: "Show me more", back: true }));
  await open(asks(LATER), first({ note: "Show me more", back: true }));
  await open(asks(LATER), first({ pick: null, words: "Both" }));
  await open(asks(LATER), first({ returned: true }));
  await open(asks(LATER), first({ pick: null, sent: null, told: { text: "More", at: 1000 } }));
  // A later round under another number was sent back, or is still open.
  for (const later of [
    { pick: null, note: "Not yet", back: true, sent: 5000 },
    { pick: null, sent: null, told: { text: "No", at: 5000 } },
  ])
    await open(asks(LATER), {
      change: (said, [q]) => ({
        ...said,
        later: {
          ...said[q.key],
          ...later,
          asked: { ...said[q.key].asked, id: "250", of: said[q.key].asked.of.replace(/^245/, "250") },
        },
      }),
    });
  // The last round had another choice, or none anyone kept, so the pick before it doesn't settle this one.
  for (const [pick, of] of [
    [null, "250|a next in the bar|b one page of questions"],
    ["b", "250"],
  ])
    await open(asks(LATER), {
      change: (said, [q]) => ({
        ...said,
        later: {
          ...said[q.key],
          pick,
          note: "Later",
          back: !pick,
          sent: 5000,
          asked: { ...said[q.key].asked, id: "250", of },
        },
      }),
    });
  // Taken back with Change, where an older copy still has the pick.
  await open(asks(LATER), {
    change: (said, [q]) => ({
      ...said,
      copy: { ...said[q.key] },
      [q.key]: { pick: null, note: "", asked: said[q.key].asked, corrects: { sent: 1000 } },
    }),
  });
  // One pick can't settle two that ask the same.
  await open(asks(`${LATER}\n## Which way through the docs?\n\n${WAYS}`));
  // The same question stands there under a number too, so it's asked again.
  await open(asks(`${LATER}\n## 313. Which way through the docs?\n\n${WAYS}`));
});

test("a pick from before isn't in the bar's count, nor in what the top says you picked", async () => {
  const page = await pickedThen(asksNow("needs you: 295", LATER), {}),
    { docs, cx, doc, questionsIn } = page;
  page.files["picks.md"] = asksNow("needs you: 295", LATER);
  await docs.load(cx);
  docs.answers.tick(docs.doc());
  assert.equal(questionsIn(docs.doc()).length, 3);
  const [one] = questionsIn(docs.doc());
  await page.click(`choice-${one.key}-a`);
  assert.match(bar(page), /^1 of 1 answered/);
  const { said } = (await loadMod("../shared/doc-answers.js")).answersTo(doc);
  assert.equal(said[one.key].pick, "a");
  await page.click("answers-send");
  assert.equal(docs.answers.pickedIn(docs.doc()).label, "You picked 295A");
});

test("Undo opens only what was just answered, and the picks from before stay as they were", async () => {
  const body = asksNow("needs you: 295", LATER),
    page = await pickedThen(body, {
      // Sent together, as two answers of one message are.
      change: (said) => Object.fromEntries(Object.entries(said).map(([key, one]) => [key, { ...one, sent: 1000 }])),
    }),
    { answersTo } = await loadMod("../shared/doc-answers.js"),
    { follow } = await loadMod("tc-docs/answers.js");
  page.files["picks.md"] = body;
  await page.docs.load(page.cx);
  const doc = page.docs.doc(),
    [one, way, look] = page.questionsIn(doc);
  page.docs.answers.tick(doc);
  await page.click(`choice-${one.key}-a`);
  await page.click("answers-send");
  await page.click("undo-done");
  follow([doc]);
  assert.match(bar(page), /^1 of 1 answered/);
  await page.click(`choice-${one.key}-b`);
  assert.deepEqual(
    page.docs.answers.waiting(doc).map(({ id }) => id),
    ["295"],
  );
  assert.deepEqual(
    [way, look].map(({ key }) => [answersTo(doc).said[key]?.pick, answersTo(doc).said[key]?.sent]),
    [
      ["a", 1000],
      ["b", 1000],
    ],
  );
});

test("words you never sent still show once every question left in the doc has its pick", async () => {
  const rest = asksNow("needs you: 295", LATER.slice(LATER.indexOf("## Which way"))),
    page = await pickedThen(rest, {
      change: (said, [q]) => ({
        ...said,
        gone: {
          pick: null,
          note: "Words I typed",
          sent: null,
          asked: { id: "295", of: "295|a one|b two", title: "One button?" },
        },
      }),
    });
  page.files["picks.md"] = rest;
  await page.docs.load(page.cx);
  page.docs.answers.tick(page.docs.doc());
  const all = text(page.draw());
  assert.match(all, /Not sent, from question 295, “One button\?”/);
  assert.equal(all.split("Words I typed").length, 2);
  await page.click("drop-gone");
  assert.doesNotMatch(text(page.draw()), /Words I typed/);
});

test("a pick from before gives way to what you said to a later round of the same question", async () => {
  const body = asksNow("needs you: 295", LATER),
    { doc, questionsIn, of } = await pickedThen(body),
    { follow } = await loadMod("tc-docs/answers.js"),
    { keepAnswers, answersTo } = await loadMod("../shared/doc-answers.js"),
    { key } = questionsIn(doc)[1],
    { said } = answersTo(doc),
    round = (more) => ({
      ...said[key],
      before: undefined,
      sent: 5000,
      asked: { ...said[key].asked, id: "313", of: said[key].asked.of.replace(/^245/, "313") },
      ...more,
    }),
    then = (later) => {
      keepAnswers(doc, { said: { ...said, later } });
      follow([doc]);
      return answersTo(doc).said[key]?.pick;
    };
  assert.equal(of("Which way").pick, "a");
  assert.equal(then(round({ pick: "b" })), "b");
  assert.equal(then(round({ pick: null, note: "Not yet", back: true })), undefined);
  assert.equal(then(round({ pick: null, note: "Hm", sent: null })), undefined);
  // The round it was picked in was itself changed since, sent or not.
  const first = Object.keys(said).find((one) => one !== key && said[one].asked.id === "245"),
    changed = (how) => {
      keepAnswers(doc, { said: { ...said, [first]: { ...said[first], ...how } } });
      follow([doc]);
      return answersTo(doc).said[key]?.pick;
    };
  assert.equal(changed({ pick: null, note: "Not this", back: true, sent: 7000 }), undefined);
  assert.equal(changed({ sent: null, corrects: { sent: 1000 } }), undefined);
  // The sidebar writes a newer answer over what's kept, field by field.
  keepAnswers(doc, { said: { ...said, [key]: { ...said[key], pick: "b", sent: 8000 } } });
  follow([doc]);
  assert.deepEqual([answersTo(doc).said[key].pick, answersTo(doc).said[key].sent], ["b", 8000]);
  // An answer from the Inbox to a question with no number of its own in the doc isn't one from before.
  const inbox = {
    ...said[key],
    before: undefined,
    sent: 6000,
    asked: { ...said[key].asked, of: "245|a next|b a page" },
  };
  keepAnswers(doc, { said: { [key]: inbox } });
  follow([doc]);
  assert.equal(answersTo(doc).said[key].sent, 6000);
});

test("under an answered question only what was for one that's gone shows, whatever else is left of its own", async () => {
  const rest = asksNow("needs you: run the installer", LATER.slice(LATER.indexOf("## Which way"))),
    page = await pickedThen(rest, {
      change: (said) => ({
        ...said,
        gone: {
          pick: null,
          note: "Words I typed",
          sent: null,
          asked: { id: "290", of: "290|a one|b two", title: "Gone?" },
        },
      }),
    });
  page.files["picks.md"] = rest;
  await page.docs.load(page.cx);
  const doc = page.docs.doc(),
    { answersTo, keepAnswers } = await loadMod("../shared/doc-answers.js"),
    [, last] = page.questionsIn(doc);
  page.docs.answers.tick(doc);
  // One of its own from before its choices changed.
  keepAnswers(doc, {
    said: {
      ...answersTo(doc).said,
      own: { pick: "a", note: "Mine", sent: null, asked: { id: null, of: null, title: last.title } },
    },
  });
  const all = text(page.draw());
  assert.match(all, /Words I typed/);
  assert.doesNotMatch(all, /Mine/);
  // Marked done by hand, it was no pick of yours that finished it.
  keepAnswers(doc, {
    said: Object.fromEntries(Object.entries(answersTo(doc).said).filter(([, one]) => one.sent)),
    settled: null,
  });
  assert.equal(page.docs.answers.pickedIn(doc), null);
});

test("another question with an answered one's number and choices is asked", async () => {
  const page = await answered(picked);
  await page.edit("Which direction?", "Delete the old docs for good?");
  page.look();
  assert.ok(page.asks());
  const [q] = (await loadMod("tc-docs/questions.js")).questionsIn(page.docs.doc());
  assert.equal(kept()[q.key], undefined);
});

// Herdr can stop a look right before any of its saves or right after. The next looks have to end where they would have without that.
for (const [when, begins, cut, then, sayAll, isOld] of [
  [
    "goes quiet while its session is on it",
    async () => {
      const page = await answered(picked);
      await page.edit("needs you: two questions", "needs you: try it on your Mac");
      return page;
    },
    0,
    [0, "rests", 2, 3, 4],
    [false, false, true, true],
  ],
  [
    "asks as its session stops",
    async () => {
      const page = await answered(picked);
      await page.edit("needs you: two questions", "needs you: try it on your Mac");
      page.look();
      host.state.terminals = [resting];
      page.look(2);
      return page;
    },
    3,
    [4, 5],
    [true, true],
  ],
  [
    "has new choices",
    async () => {
      const page = await answered(back);
      await page.edit("- **b. The reader.** Nicest.", "- **b. The page.** Nicest.");
      return page;
    },
    0,
    [0, 1],
    [true, true],
  ],
  [
    "has a question back from a session that closed",
    async () => {
      const page = await answered(back);
      page.look();
      host.state.terminals = [{ ...resting, address: "t99", name: "someone-else" }];
      page.look(5);
      return page;
    },
    6,
    [7, 8],
    [true, true],
    true, // It asks since when it did before.
  ],
  [
    "asks only for what's answered on HQ's board",
    async () => {
      const page = await open({ body: "# Picks\n\nVerdict: needs you: answer question 164 in the HQ chat\n\nText.\n" }),
        doc = page.docs.docs.find((one) => one.key === KEY),
        { settleNamed } = await loadMod("tc-docs/answers.js"),
        { needsYou } = await loadMod("tc-docs/docs.js"),
        { state } = await loadMod("tc-docs/store.js"),
        { Answering } = await loadMod("tc-side/answering.js"),
        side = new Answering(),
        options = ["yes", "wait"].map((label, i) => ({ letter: "ab"[i], label, why: "" })),
        [group] = side.groups([{ number: "164", who: "nav", text: "Go live?", doc: null, options }], {
          address: "t4",
          name: "hq",
        }),
        look = () => {
          follow([doc]);
          settleNamed([doc]);
        };
      look();
      side.pick(group, group.asks[0], "a");
      await side.send(group, page.cx);
      return { look, asks: () => needsYou(doc, state()) };
    },
    0,
    [0, 1, 2],
    [false, false, false],
  ],
  [
    "is ready again, as its session says,",
    async () => {
      const page = await answered(back);
      page.look();
      return { ...page, does: () => askNow(page.docs.doc()) };
    },
    0,
    [0, 1],
    [true, true],
  ],
])
  test(`a doc that ${when} does so too where Herdr stops that partway`, async () => {
    const stopped = new Error("stopped");
    let saves = Infinity;
    for (const hook of [null, "refuseShared", "afterShared"])
      for (let at = 1; at <= (hook ? saves : 1); at++) {
        const page = await begins();
        const record = () => host.state.shared["tc.docs.answers"][KEY],
          since = record()?.asks?.at;
        let n = 0;
        host[hook ?? "afterShared"] = () => {
          if (++n === at && hook) throw stopped;
        };
        try {
          if (page.does) page.does();
          else page.look(cut);
        } catch (e) {
          if (e !== stopped) throw e;
          if (page.does && at === 1 && hook === "refuseShared") page.does(); // Nothing says yet that it was asked, so its session has to say it again.
        } finally {
          delete host[hook ?? "afterShared"];
        }
        if (!hook) {
          saves = n;
          assert.equal(record().owes ?? null, null, "all of it is saved");
        }
        const seen = [];
        for (const step of then) {
          if (step === "rests") host.state.terminals = [resting];
          else {
            page.look(step);
            seen.push(page.asks());
          }
        }
        assert.deepEqual(seen, sayAll, `${hook ?? "no stop"} ${at} of ${saves}`);
        assert.equal(record().owes ?? null, null);
        if (isOld) assert.equal(record().asks?.at, since);
      }
    assert.ok(saves > 1);
  });

test("a doc you take back with Undo and answer again from another page doesn't ask a second time", async () => {
  const page = await answered(picked);
  await page.edit("needs you: two questions", "needs you: try it on your Mac");
  page.look();
  const doc = page.docs.doc(),
    { setDone } = await loadMod("tc-docs/store.js"),
    { answersTo, keepAnswers } = await loadMod("../shared/doc-answers.js"),
    { said } = answersTo(doc);
  setDone(doc, false);
  assert.ok(page.asks());
  const at = Date.now();
  keepAnswers(doc, { said: Object.fromEntries(Object.entries(said).map(([key, one]) => [key, { ...one, sent: at }])) });
  host.state.terminals = [resting];
  for (const minutes of [0, 1, 2, 3, 4]) {
    page.look(minutes);
    assert.ok(!page.asks(), `${minutes} minutes on`);
  }
});

test("Done by hand and Undo both end what a stopped save still owed", async () => {
  const page = await answered(picked),
    { setDone } = await loadMod("tc-docs/store.js"),
    { keepAnswers } = await loadMod("../shared/doc-answers.js");
  await page.edit(stay, stay + THIRD);
  const doc = page.docs.doc();
  keepAnswers(doc, { settled: null, owes: { asks: true, afresh: true } });
  setDone(doc, true);
  page.look();
  assert.ok(!page.asks(), "you marked it done");
  keepAnswers(doc, { owes: { noted: { settled: null } } });
  setDone(doc, false);
  assert.equal(host.state.shared["tc.docs.answers"][doc.key].owes, null);
});

// Runs `act` with Herdr stopping it right after its save number `at`, and says whether it had that many.
const stopsAfter = (at, act) => {
  const stopped = new Error("stopped");
  let n = 0;
  // Nothing it does after that is saved either, also where one doc's fault is kept from the rest (`follow`).
  host.refuseShared = () => {
    if (n >= at) throw stopped;
  };
  host.afterShared = () => {
    if (++n >= at) throw stopped;
  };
  try {
    act();
  } catch (e) {
    if (e !== stopped) throw e;
  } finally {
    delete host.refuseShared;
    delete host.afterShared;
  }
  return n >= at;
};
// Every place `act` can be stopped at, each on a page of its own.
const atEachSave = async (begins, act, then) => {
  let at = 1;
  for (; ; at++) {
    const page = await begins();
    if (!stopsAfter(at, () => act(page))) break;
    await then(page, at);
  }
  assert.ok(at > 2, `${at - 1} saves`);
};
const THIRD = "\n## 22. A third one?\n\n- **a. Sure.** Recommended: ok.\n- **b. Never.** No.\n",
  stay = "- **b. No.** Stay in chat.\n";
// All its questions answered now, as another page does it.
const answersAll = async (doc) => {
  const { questionsIn } = await loadMod("tc-docs/questions.js"),
    { answersTo, say } = await loadMod("../shared/doc-answers.js"),
    sent = Date.now();
  for (const q of questionsIn(doc))
    if (!answersTo(doc).said[q.key]?.sent) say(doc, q, { pick: "a", note: "", sent, asked: { to: "t14" } });
};

test("a doc that moved stays done by hand, also for a page that still has it where it was as a save was cut off", () =>
  atEachSave(
    async () => {
      const page = await answered(back);
      await page.edit(stay, stay + THIRD);
      return page;
    },
    (page) => page.look(),
    async (page, at) => {
      const old = page.docs.doc(),
        key = await movedElsewhere(page),
        { setDone, state } = await loadMod("tc-docs/store.js"),
        { needsYou } = await loadMod("tc-docs/docs.js"),
        now = { ...old, key };
      follow([old]);
      setDone(now, true);
      follow([old]);
      assert.ok(!needsYou(now, state()), `save ${at}`);
    },
  ));

test("a page with an older copy of a doc keeps what another noted as it went quiet", async () => {
  const { settle: settles } = await loadMod("tc-docs/answers.js");
  let old;
  await atEachSave(
    async () => {
      const page = await open({ terminals: [resting] });
      old = page.docs.doc();
      page.files["picks.md"] = PICKS.replace("needs you: two questions", "needs you: answer both");
      await page.docs.load(page.cx);
      await answersAll(page.docs.doc());
      return page;
    },
    (page) => settles(page.docs.doc()),
    (page, at) => {
      const doc = page.docs.doc(),
        asks = () => done() !== doc.verdict.text;
      if (asks()) return; // Not marked done yet, so there's nothing to keep.
      follow([old]);
      for (const minutes of [0, 2, 3]) follow([doc], Date.now() + minutes * MIN);
      assert.ok(!asks(), `save ${at}`);
    },
  );
});

test("Undo that's cut off never leaves a doc that no question brings back", () =>
  atEachSave(
    async () => {
      const page = await answered(picked),
        { keepAnswers } = await loadMod("../shared/doc-answers.js"),
        { settled } = host.state.shared["tc.docs.answers"][KEY];
      keepAnswers(page.docs.doc(), { settled: null, owes: { noted: { held: null, settled } } });
      return page;
    },
    (page) => page.undoes(page.docs.doc()),
    async (page, at) => {
      page.look();
      await page.edit(stay, stay + THIRD);
      page.look();
      assert.ok(page.asks(), `save ${at}`);
    },
  ));

test("a doc its session says is ready asks at once, also right after a look that was cut off", () =>
  atEachSave(
    async () => {
      const page = await answered(picked);
      await page.edit("needs you: two questions", "needs you: try it on your Mac");
      return page;
    },
    (page) => page.look(),
    (page, at) => {
      askNow(page.docs.doc());
      page.look();
      assert.ok(page.asks(), `save ${at}`);
    },
  ));

test("a doc answered before a look finishes what a cut-off one owed doesn't ask again for it", () =>
  atEachSave(
    async () => {
      const page = await answered(back);
      await page.edit(stay, stay + THIRD);
      host.state.terminals = [resting];
      return page;
    },
    (page) => page.look(),
    async (page, at) => {
      if (!page.asks()) return; // You only answer what asks.
      const { now } = Date;
      try {
        Date.now = () => now() + 1000;
        await answersAll(page.docs.doc());
        Date.now = () => now() + 2000;
        page.look();
        page.look(4);
      } finally {
        Date.now = now;
      }
      assert.ok(!page.asks(), `save ${at}`);
    },
  ));

test("a pick for a question that's with its session asks to be sent, also where the press was cut off", () =>
  atEachSave(
    () => answered(back),
    (page) => page.adds(page.docs.doc(), page.q[0], { pick: "b" }, {}),
    (page, at) => {
      page.look();
      assert.equal(kept()[page.q[0]].pick, "b");
      assert.ok(page.asks(), `save ${at}`);
    },
  ));

test("new choices ask at once under the same verdict, but not once you mark the doc done", async () => {
  const page = await answered(back);
  await page.edit("- **b. The reader.** Nicest.", "- **b. The page.** Nicest.");
  page.look();
  assert.ok(page.asks());
  page.look();
  const { setDone } = await loadMod("tc-docs/store.js");
  setDone(page.docs.doc(), true);
  page.look();
  page.look(10);
  assert.ok(!page.asks(), "done by hand stays done");
});

test("a doc with a new verdict and new choices that you mark done by hand stays done", async () => {
  const page = await answered(back);
  await page.edit("- **b. The reader.** Nicest.", "- **b. The page.** Nicest.");
  await page.edit("needs you: two questions", "needs you: one more look");
  page.look();
  (await loadMod("tc-docs/store.js")).setDone(page.docs.doc(), true);
  page.look();
  assert.ok(!page.asks());
});

test("a question sent back survives a pause: it asks again with the same choices once its session has closed", async () => {
  for (const pause of ["paused: reworking 20", "good, one moment"]) {
    const page = await answered(back);
    await page.edit("needs you: two questions", pause);
    page.look();
    await page.edit(pause, "needs you: two questions");
    page.look();
    assert.ok(!page.asks(), pause);
    host.state.terminals = [resting];
    page.look(3);
    assert.ok(!page.asks(), pause);
    host.state.terminals = [{ ...resting, address: "t99", name: "someone-else" }];
    page.look(5);
    page.look(6);
    assert.ok(page.asks(), pause);
  }
});

test("a session with only its own background command left has stopped, after a few minutes", async () => {
  const page = await answered(picked);
  await page.edit("needs you: two questions", "needs you: try it on your Mac");
  page.look();
  host.state.terminals = [
    {
      ...HQ,
      status: "working",
      report: { app: "claude-code", state: "done", msg: "" },
      records: { b1: { app: "claude-code", state: "working" } },
    },
  ];
  page.look(2);
  page.look(4);
  assert.ok(!page.asks(), "it may be a test run");
  page.look(8);
  assert.ok(page.asks());
});

test("a question sent to a session that has closed comes back, and keeps no other doc from asking", async () => {
  const page = await answered(back);
  host.state.terminals = [{ ...HQ, address: "t99", name: "someone-else" }];
  page.look(5);
  page.look(6);
  assert.ok(page.asks());
});

test("a doc you marked done with a question still open stays done when its session stops", async () => {
  const page = await open({ terminals: [working] }),
    { say } = await loadMod("../shared/doc-answers.js");
  say(
    page.docs.doc(),
    { key: page.q[0] },
    { pick: null, note: "Show more", sent: Date.now(), back: true, asked: { id: "20", to: "t14" } },
  );
  (await loadMod("tc-docs/store.js")).setDone(page.docs.doc(), true);
  host.state.terminals = [resting];
  for (const minutes of [5, 6, 7]) follow([page.docs.doc()], Date.now() + minutes * MIN);
  assert.ok(done());
});

test("a title that only contains the old one is another question", async () => {
  const { isReworded, sameAs } = await loadMod("../shared/sent-back.js"),
    of = (title) => ({
      id: "21",
      title,
      options: [
        { letter: "a", label: "Yes" },
        { letter: "b", label: "No" },
      ],
    });
  const same = (one, other) => isReworded({ of: sameAs(of(one)), title: one }, of(other));
  for (const [one, other] of [
    ["Keep the tabs?", "Don't keep the tabs?"],
    ["The menu?", "Delete the menu?"],
    ["Archive the docs?", "Archive the docs, then delete the docs for good?"],
  ])
    assert.equal(same(one, other), false, other);
  assert.equal(same("Keep the tabs?", "Should we keep the tabs?"), true);
});

test("a yes never carries over to a question that says something else, however few words changed", async () => {
  const { isReworded, sameAs } = await loadMod("../shared/sent-back.js"),
    of = (title) => ({
      id: "21",
      title,
      options: [
        { letter: "a", label: "Yes" },
        { letter: "b", label: "No" },
      ],
    });
  const same = (one, other) => isReworded({ of: sameAs(of(one)), title: one }, of(other));
  for (const [one, other] of [
    ["Should we enable public file sharing?", "Should we disable public file sharing?"],
    ["Replace the old list with the new list?", "Replace the new list with the old list?"],
    ["Delete the old branch in each repo?", "Delete the old branches in each repo?"],
    ["Keep the tabs and the menu?", "Keep the tabs or the menu?"],
    ["Write the helper in C++?", "Write the helper in C#?"],
    ["Keep docs for 5 days?", "Keep docs for 50 days?"],
    ["Move the docs, notes and plans to Home?", "Move the docs, notes and plans from Home?"],
    ["Remove the Go service?", "Remove the service?"],
    ["Should we go live?", "Should we live?"],
    ["Delete the IT folder?", "Delete the folder?"],
    ["IT folder: delete it?", "Folder: delete it?"],
    ["Deploy to staging?", "Deploy to staging and production?"],
  ])
    assert.equal(same(one, other), false, other);
  assert.equal(same("Which direction?", "Which direction should it go?"), true);
  assert.equal(same("Should We Keep It?", "Should we keep it?"), true);
  for (const other of [
    "Enable **public** file sharing",
    "Should we enable \u201cpublic\u201d file sharing?",
    "Should we enable public file sharing \u2014 ?",
  ])
    assert.equal(same("Should we enable public file sharing?", other), true, other);
  assert.equal(same("Go?", "Should it?"), false, "with nothing left to compare it's asked again");
});

test("a doc whose question turns into its opposite asks again", async () => {
  const page = await open({
    terminals: [working],
    body: PICKS.replace("Which direction?", "Should we enable public file sharing?"),
  });
  for (const nth of [0, 1]) await page.click(page.choice(nth, "a"));
  await page.click("answers-send");
  page.files["picks.md"] = page.files["picks.md"].replace("enable public", "disable public");
  await page.docs.load(page.cx);
  follow([page.docs.doc()], Date.now());
  const [q] = (await loadMod("tc-docs/questions.js")).questionsIn(page.docs.doc());
  assert.equal(kept()[q.key], undefined);
  assert.notEqual(done(), page.docs.doc().verdict.text);
});

test("a doc that asks for a question on HQ's board stops asking once that's answered there", async () => {
  const LATER = Date.now() + 1e9,
    board = (id, more = {}) => ({ [`board-${id}`]: { pick: "a", sent: LATER, back: false, asked: { id }, ...more } });
  const { settleNamed } = await loadMod("tc-docs/answers.js"),
    { needsYou } = await loadMod("tc-docs/docs.js"),
    { state, setDone } = await loadMod("tc-docs/store.js");
  const page = async (verdict, rest = "Text.\n") => {
    const { docs } = await open({ body: `# Picks\n\nVerdict: needs you: ${verdict}\n\n${rest}` }),
      doc = docs.docs.find((one) => one.key === KEY);
    return {
      doc,
      after: (said) => {
        host.state.shared["tc.side.answers"] = { said };
        settleNamed(docs.docs);
        settleNamed(docs.docs);
        return needsYou(doc, state());
      },
    };
  };
  const needs = async (verdict, said, rest) => (await page(verdict, rest)).after(said);
  assert.equal(await needs("answer question 164 in the HQ chat, whether this goes live", board("164")), false);
  assert.equal(await needs("answer question 164 in the HQ chat", board("165")), true, "another one");
  assert.equal(
    await needs("three picks left, questions 172, 174 and 177", { ...board("172"), ...board("174") }),
    true,
    "one still open",
  );
  assert.equal(
    await needs("three picks left, questions 172, 174 and 177", { ...board("172"), ...board("174"), ...board("177") }),
    false,
  );
  assert.equal(await needs("pick a width (196)", board("196", { back: true })), true, "sent back for another round");
  assert.equal(await needs("pick a width (196)", board("196", { sent: null })), true, "picked and not sent");
  assert.equal(await needs("pick a width (196)", board("196", { sent: 1 })), true, "answered before the doc asked");
  assert.equal(await needs("look at 164 pictures", board("164")), true, "a number that isn't a question");
  const own = "## 20. Which way?\n\n- **a. This.** It fits.\n- **b. That.** It stays.\n";
  assert.equal(await needs("answer question 164", board("164"), own), true, "the doc has a question of its own open");
  assert.equal(
    await needs(
      "answer question 164",
      board("164"),
      own.replace("- **b. That.** It stays.", "- **c. That.** It stays."),
    ),
    true,
    "and one it couldn't read",
  );

  const { doc, after } = await page("answer question 164 in the HQ chat");
  assert.equal(after(board("164")), false);
  setDone(doc, false);
  assert.equal(after(board("164")), true, "asked again with Undo, it stays");
  assert.equal(after(board("164", { sent: LATER + 5 })), false, "until there's a new answer");
  assert.equal(
    after(board("164", { sent: null, was: { pick: "a", sent: LATER + 5 } })),
    true,
    "one changed since asks again",
  );
  assert.equal(after(board("164", { sent: LATER + 5 })), false, "and not once the change is taken back");
  assert.equal(after(board("164", { sent: LATER + 9, back: true })), true, "nor one sent back");
  assert.equal(after(board("164", { sent: LATER + 12 })), false);
  assert.equal(after({}), false, "HQ clearing the line says nothing");

  const byHand = await page("answer question 165 in the HQ chat");
  assert.equal(byHand.after({}), true);
  setDone(byHand.doc, true);
  assert.equal(byHand.after(board("165")), false);
  setDone(byHand.doc, false);
  assert.equal(byHand.after(board("165")), true, "answered while it was marked done by hand, Undo stays too");

  const three = await page("three picks left, questions 172, 174 and 177");
  assert.equal(three.after(board("172")), true);
  assert.equal(
    three.after({ ...board("172", { sent: null, was: { pick: "a", sent: LATER } }), ...board("174") }),
    true,
  );
  assert.equal(three.after(board("177")), true, "172 was changed and never sent again");
  assert.equal(
    three.after(board("172", { sent: LATER + 3 })),
    false,
    "HQ took each line off its board once it was answered",
  );
});

// A doc that asks for questions 20 and 21, with 20 in it and 21 on HQ's board.
const MIXED =
  "# Picks\n\nVerdict: needs you: answer questions 20 and 21\n\n## 20. Which way?\n\n- **a. This.** It fits.\n- **b. That.** It stays.\n";
async function mixed(body = MIXED) {
  const { settleNamed } = await loadMod("tc-docs/answers.js"),
    { needsYou } = await loadMod("tc-docs/docs.js"),
    { state, setDone } = await loadMod("tc-docs/store.js");
  const page = await open({ terminals: [working], body }),
    all = () => page.docs.docs,
    look = () => {
      follow(all());
      settleNamed(all());
      return needsYou(page.docs.doc(), state());
    };
  const onBoard = (id, more = {}) => {
    host.state.shared["tc.side.answers"] = {
      open: ["21"],
      said: { [id]: { pick: "a", sent: Date.now() + 1e9, back: false, asked: { id }, ...more } },
    };
  };
  const here = async () => {
    await page.click(page.choice(0, "a"));
    await page.click("answers-send");
  };
  host.state.shared["tc.side.answers"] = { open: ["21"], said: {} };
  look();
  return { page, look, onBoard, here, setDone };
}

test("a doc that asks for a question of its own and one on HQ's board stays until both are answered, whichever is first", async () => {
  const own = await mixed();
  await own.here();
  assert.equal(done(), undefined, "21 is still open on the board");
  assert.equal(own.look(), true);
  assert.match(bar(own.page), /Answer the rest in chat\./);
  own.onBoard("21");
  assert.equal(own.look(), false);
  host.state.terminals = [resting];
  for (const minutes of [2, 3, 4]) follow([own.page.docs.doc()], Date.now() + minutes * MIN);
  assert.equal(own.look(), false, "nor once its session stops, since all of it is answered");

  const board = await mixed();
  board.onBoard("21");
  assert.equal(board.look(), true);
  await board.here();
  assert.equal(board.look(), false);
  board.onBoard("21", { sent: null, was: { pick: "a", sent: 1 } });
  assert.equal(board.look(), true, "changed on the board since");
});

test("a doc waits only for a number that's on HQ's board, and not once HQ takes it off", async () => {
  for (const [verdict, title] of [
    ["answer question 1", "Question 1: Which way?"],
    ["answer question 1", "Q1. Which way?"],
    ["pick a layout (2)", "Which layout?"],
    ["pick the roadmap (2026)", "3. Which roadmap?"],
  ]) {
    const { look, here } = await mixed(
      MIXED.replace("answer questions 20 and 21", verdict).replace("20. Which way?", title),
    );
    await here();
    assert.equal(look(), false, `${verdict}, ${title}`);
  }
  for (const terminal of [working, resting]) {
    const { look, here } = await mixed();
    host.state.terminals = [terminal];
    await here();
    assert.equal(look(), true);
    host.state.shared["tc.side.answers"] = { open: [], said: {} };
    assert.equal(look(), false);
  }
});

test("a new request for numbers HQ's board doesn't have yet is still asked", async () => {
  const { page, look, here } = await mixed(MIXED.replace("questions 20 and 21", "question 20"));
  await here();
  host.state.terminals = [resting];
  page.files["picks.md"] = MIXED.replace("questions 20 and 21", "questions 30 and 31");
  await page.docs.load(page.cx);
  look();
  assert.equal(look(), true);
});

test("a doc that finished before its number was on HQ's board asks again once it is, unless it was marked done by hand", async () => {
  const at = (open) => {
    host.state.shared["tc.side.answers"] = { open, said: {} };
  };
  const early = await mixed();
  at([]);
  early.look();
  await early.here();
  assert.equal(early.look(), false);
  at(["21"]);
  assert.equal(early.look(), true);
  early.setDone(early.page.docs.doc(), true);
  assert.equal(early.look(), false);
  assert.equal(early.look(), false);
});

test("a mixed doc asked again with Undo stays open until there's a new answer", async () => {
  const { page, look, onBoard, here, setDone } = await mixed();
  onBoard("21");
  look();
  await here();
  assert.equal(look(), false);
  setDone(page.docs.doc(), false);
  assert.equal(look(), true);
  assert.equal(look(), true);
});

test("an answer from before the doc asked for that number again doesn't count", async () => {
  const { page, look, here } = await mixed(MIXED.replace("questions 20 and 21", "question 20")),
    { say } = await loadMod("../shared/doc-answers.js");
  say(page.docs.doc(), { key: "old" }, { pick: "a", sent: 1, asked: { id: "21" } });
  page.files["picks.md"] = MIXED;
  await page.docs.load(page.cx);
  look();
  await here();
  assert.equal(look(), true);
});

test("changing a board answer in the sidebar makes its doc ask again, until the change is taken back", async () => {
  const page = await open({ body: "# Picks\n\nVerdict: needs you: answer question 164 in the HQ chat\n\nText.\n" }),
    doc = page.docs.docs.find((one) => one.key === KEY);
  const { settleNamed } = await loadMod("tc-docs/answers.js"),
    { needsYou } = await loadMod("tc-docs/docs.js"),
    { state } = await loadMod("tc-docs/store.js"),
    { Answering } = await loadMod("tc-side/answering.js");
  const side = new Answering(),
    board = [
      {
        number: "164",
        who: "nav",
        text: "Go live?",
        doc: null,
        options: [
          { letter: "a", label: "yes", why: "" },
          { letter: "b", label: "wait", why: "" },
        ],
      },
    ],
    group = () => side.groups(board, { address: "t4", name: "hq" })[0];
  const pick = (letter) => side.pick(group(), group().asks[0], letter),
    asks = () => {
      settleNamed(page.docs.docs);
      return needsYou(doc, state());
    };
  assert.equal(asks(), true);
  pick("a");
  assert.equal(asks(), true, "picked and not sent");
  await side.send(group(), page.cx);
  assert.equal(asks(), false);
  pick("b");
  assert.equal(asks(), true);
  pick("a");
  assert.equal(asks(), false);
  pick("b");
  assert.equal(asks(), true);
  await side.send(group(), page.cx);
  assert.equal(asks(), false);
  board[0] = {
    ...board[0],
    options: [
      { letter: "a", label: "tonight", why: "" },
      { letter: "b", label: "tomorrow", why: "" },
    ],
  };
  side.forget(board);
  assert.equal(asks(), true, "asked again with other choices");
  assert.equal(side.waiting(group()).length, 0);
  board.length = 0;
  side.forget(board);
  assert.equal(asks(), true, "taken off the board with no answer");
});

test("a verdict names its questions only when they're clearly all it asks", async () => {
  const { numbersIn } = await loadMod("tc-docs/answers.js");
  for (const [verdict, numbers] of [
    ["Pick on four ideas for your setup (118 to 121)", "118,119,120,121"],
    ["Answer questions 118-120", "118,119,120"],
    ["Answer questions 20 TO 22", "20,21,22"],
    ["Answer questions 118 & 119", "118,119"],
    ["Pick the page's layout, question 168", "168"],
    ["Answer question 164 in the HQ chat, whether this goes live without a fourth review", "164"],
    ["Three picks left, questions 172, 174 and 177", "172,174,177"],
    ["Pick which of the six merged lines go in (91), and how long a spinner waits (92)", "91,92"],
    ["242, whether the skeletons go live", "242"],
    ["239, whether this goes live, and 240, where you act on a failed push", "239,240"],
    ["239, 240 and 241", "239,240,241"],
  ])
    assert.equal(numbersIn(verdict)?.join(), numbers, verdict);
  for (const verdict of [
    "Answer question 118, then 119",
    "Pick a width (118), then say go on the build",
    "Sign in to GitHub, then answer question 118 in the HQ chat",
    "Sign in to GitHub and answer question 118",
    "Built as you picked (164), say if it ships",
    "Pick which of the lines go in (88), then two smaller questions (89, 90)",
    "The go to push steps 3 to 6, which are built and tested (12/20)",
    "Answer question 118. Sign in after",
    "Pick a name",
    "Answer question 164 and the go to push",
    "Answer question 164, your go on the push",
    "Answer question 164 with your go on the push",
    "Answer question 164, a sign-in to GitHub",
    "Answer question 164 (and sign in to GitHub)",
    "Answer question 164 - approve the push",
    "Answer question 164 — approve the push",
    "Answer question 164 & approve the push",
    "Answer question 164 plus sign in to GitHub",
    "Sign in to GitHub, question 164",
    "Approve the push (164)",
    "Pick a width (118), and whether to push",
    "Pick which lines go in (91), and how long a spinner waits",
    "Answer question 164 and whether this goes live",
    "Answer question 164 as well as the push",
    "Answer question 164 after you sign in to GitHub",
    "Answer questions 118-20",
    "242, whether the skeletons go live, then sign in to GitHub",
    "242, whether the skeletons go live, and sign in to GitHub",
    "242 files to look over",
    "Approve the push, and 240, where it shows",
    "Pick a layout, and 240, where it shows",
  ])
    assert.equal(numbersIn(verdict), null, verdict);
});

test("the Inbox gets the picture right above a question's choices, else the first among them, and none from anywhere else in its doc", async () => {
  const ask = (n, over = "", among = "") =>
    `## ${n}. Which ${n}?\n\n${over}- **a. One.** Recommended: it fits.\n\n${among}- **b. Two.**\n`;
  const page = await open({
    body: `# Picks\n\nVerdict: needs you: six.\n\n![Not one](not.png)\n\nWords.\n\n${ask(20, "![Over](over.png)\n\n")}\n${ask(21, "", "![Among](among.png)\n\n")}\n${ask(22)}\n${ask(23, "Today:\n\n![Today](today.png)\n\nThe looks:\n\n![Looks](looks.png)\n\n")}\n![Shared](shared.png)\n\n${ask(24)}\n${ask(25, "![Own](own.png)\n\n")}`,
  });
  const { publishQuestions } = await loadMod("tc-docs/answers.js"),
    { Answering } = await loadMod("tc-side/answering.js"),
    doc = page.docs.doc();
  publishQuestions([doc]);
  const board = ["20", "21", "22", "23", "24", "25"].map((number) => ({
    number,
    who: "picks",
    text: `Which ${number}`,
    pick: `${number}a`,
    options: [],
    doc: doc.path,
  }));
  const pictures = new Answering()
    .groups(board, { address: "t14", name: "hq" })[0]
    .asks.map(
      ({ picture }) =>
        picture && [picture.file.split("/").at(-1), doc.blocks[picture.index].alt, picture.at === doc.at],
    );
  assert.deepEqual(pictures, [
    ["over.png", "Over", true],
    ["among.png", "Among", true],
    undefined,
    ["looks.png", "Looks", true],
    ["shared.png", "Shared", true],
    ["own.png", "Own", true],
  ]);
});

// ---- Docs and the sidebar sending from one doc

async function together(opened = {}) {
  const sent = [],
    ends = [],
    page = await open({
      hc: (args) => {
        sent.push(args[2].split("\n")[0]);
        return new Promise((done) => ends.push(() => done({ code: 0, stdout: "", stderr: "" })));
      },
      ...opened,
    });
  const { publishQuestions } = await loadMod("tc-docs/answers.js"),
    { Answering } = await loadMod("tc-side/answering.js"),
    side = new Answering(() => side.groups([], null));
  publishQuestions(page.docs.docs);
  page.cx.sleep = settle; // One that waits for the other looks again and again.
  const lands = async (nth) => {
      ends[nth]?.();
      for (let i = 0; i < 6; i++) await settle();
    },
    kept = () => host.state.shared["tc.docs.answers"];
  return {
    ...page,
    asks: (await loadMod("tc-docs/questions.js")).questionsIn(page.docs.doc()),
    sent,
    side,
    lands,
    kept,
    group: () => side.groups([], null)[0],
  };
}

test("a Send that waited its turn doesn't go to another agent that started in that terminal meanwhile", async () => {
  const { docs, cx, side, group, sent, lands, asks, kept } = await together(),
    { answers } = docs;
  side.pick(group(), group().asks[0], "b");
  side.send(group(), cx);
  await settle();
  answers.pick(docs.doc(), asks[1], "a");
  answers.send(docs.doc(), cx);
  await settle();
  assert.equal(Object.values(Object.values(kept())[0].next)[0].chat, "90001 a", "a reload knows it too");
  host.state.chats = () => ({ pid: 11, id: "billing" });
  await lands(0);
  for (let i = 0; i < 6; i++) await settle();
  assert.deepEqual(sent, ["20b"]);
  assert.match(
    answers.failedOn(docs.doc()),
    /^Couldn't send to HQ: the chat it was for isn't in that terminal any more\. Your answers? (is|are) still here\.$/,
  );
  assert.equal(answers.said(docs.doc())[asks[1].key].pick, "a");
});
test("a Send in Docs behind the sidebar's goes once, and the sidebar knows it's on its way", async () => {
  const { docs, cx, side, group, sent, lands, asks } = await together(),
    { answers } = docs;
  side.pick(group(), group().asks[0], "b");
  side.send(group(), cx);
  await settle();
  answers.pick(docs.doc(), asks[1], "a");
  answers.send(docs.doc(), cx);
  await settle();
  assert.deepEqual(
    [sent, side.holds(group(), group().asks[1]), Boolean(side.shown(group(), group().asks[1]).going)],
    [["20b"], true, true],
  );
  side.send(group(), cx);
  await settle();
  await lands(0);
  await lands(1);
  await lands(2);
  assert.deepEqual(sent, ["20b", "21a"]);
});

test("between one Docs send and the next, the next one still counts as on its way", async () => {
  const { docs, cx, side, sent, lands, asks } = await together(),
    { answers } = docs,
    { latest } = answers;
  let read;
  answers.latest = async (...args) => {
    await new Promise((done) => {
      read = done;
    });
    return latest(...args);
  };
  answers.pick(docs.doc(), asks[0], "b");
  answers.send(docs.doc(), cx);
  await settle();
  answers.pick(docs.doc(), asks[1], "a");
  answers.send(docs.doc(), cx);
  await settle();
  await lands(0);
  assert.deepEqual([sent, side.onWay()], [["20b"], true]);
  read();
  await settle();
});

// SEED=7 ROUNDS=1 plays the one that failed.
test("at random: a doc that moves with its answers under way has each one kept, and sent once", async () => {
  const from = Number(process.env.SEED ?? 1),
    { random } = await import("../../random.mjs");
  for (let seed = from; seed < from + Number(process.env.ROUNDS ?? 40); seed++) {
    const next = random(seed),
      under = (n) => Math.floor(next() * n),
      messages = [],
      ends = [],
      one = await together({
        hc: (args) => {
          messages.push(args[2]);
          return new Promise((done) => ends.push(() => done({ code: 0, stdout: "", stderr: "" })));
        },
      }),
      { docs, cx, files, side, q } = one,
      { publishQuestions } = await loadMod("tc-docs/answers.js"),
      OTHER = "~/.claude/plans/other.md",
      did = [],
      typed = new Map(),
      picked = new Map(),
      isHere = () => Boolean(docs.doc()) && docs.doc().key !== OTHER,
      name = (key) => key.slice(key.lastIndexOf("/") + 1),
      moreTurns = async () => {
        for (let i = 0; i < 8; i++) await settle();
      };
    let at = KEY,
      moves = 0;
    files["other.md"] = "# Other\n\nWords.\n";
    await docs.load(cx);
    const second = new docs.constructor();
    second.init(null, { ...cx, ticks: [], timer: { every() {}, after() {} } });
    await settle();
    const acts = {
      type() {
        if (!isHere()) return;
        docs.answers.tick(docs.doc());
        const nth = under(2),
          note = docs.answers.notes.get(docs.answers.noteKey(docs.doc(), { key: q[nth] })),
          words = `words ${did.length} of ${seed}`;
        if (!note || docs.answers.seen(docs.doc())[q[nth]]?.sent) return;
        note.input.set_value(words);
        note.input.listeners.change({}, cx);
        typed.set(q[nth], words);
      },
      pick() {
        const nth = under(2),
          letter = "ab"[under(2)],
          was = isHere() && docs.answers.seen(docs.doc())[q[nth]];
        if (!isHere() || was?.sent || docs.answers.pressing.has(docs.doc().key)) return;
        docs.answers.pick(docs.doc(), one.asks[nth], letter);
        picked.set(q[nth], docs.answers.said(docs.doc())[q[nth]]?.pick ?? null); // The same one again lets go of it.
      },
      inboxPicks() {
        const letter = "ab"[under(2)],
          [group] = side.groups([], null),
          ask = group?.asks[under(2)];
        if (!ask || side.shown(group, ask).sent) return;
        side.pick(group, ask, letter);
        picked.set(ask.key, side.answer(ask).pick ?? null);
      },
      async move() {
        const to = `~/.claude/plans/moved-${++moves}.md`;
        files[name(to)] = files[name(at)];
        delete files[name(at)];
        at = to;
        await (under(3) ? second : docs).load(cx); // Mostly another page sees it first.
      },
      load: () => docs.load(cx),
      row: () => publishQuestions(second.docs), // The Inbox hears of the docs only now and then.
      go: () => docs.show(isHere() ? OTHER : at, cx),
      tick() {
        for (const note of docs.answers.notes.values()) if (note.typed) note.typed -= 60_000;
        docs.answers.rest(docs.doc());
        if (docs.doc()) docs.answers.tick(docs.doc());
      },
      send: () => void (isHere() && docs.answers.send(docs.doc(), cx)),
      inboxSends() {
        const [group] = side.groups([], null);
        if (group) side.send(group, cx);
      },
      land: () => ends.shift()?.(),
    };
    for (let i = 0; i < 30; i++) {
      const what = Object.keys(acts)[under(Object.keys(acts).length)];
      did.push(what);
      await acts[what]();
      await moreTurns();
    }
    // Whatever was under way gets there, and what's left goes with one last Send.
    const landsAll = async () => {
      for (let i = 0; i < 10; i++) {
        ends.shift()?.();
        await moreTurns();
      }
    };
    await docs.load(cx);
    docs.show(at, cx);
    await landsAll();
    docs.answers.tick(docs.doc());
    docs.answers.send(docs.doc(), cx);
    await landsAll();
    const says = `seed ${seed}, after ${did.join(", ")}:\n${messages.join("\n---\n")}\n`;
    for (const [nth, id] of ["20", "21"].entries()) {
      const went = messages.flatMap((one) => {
          const letter = new RegExp(`\\b${id}([ab])\\b`).exec(one)?.[1] ?? null,
            words = new RegExp(`^${id}: (.*)$`, "m").exec(one)?.[1] ?? null;
          return letter || words ? [JSON.stringify([letter, words])] : [];
        }),
        words = typed.get(q[nth]) ?? null,
        letter = picked.get(q[nth]) ?? null;
      if (!letter && !words) continue;
      // Words typed as the choice alone was going go after it, with that choice again.
      assert.equal(went.at(-1), JSON.stringify([letter, words]), `question ${id}, ${says}`);
      assert.equal(new Set(went).size, went.length, `question ${id} goes once, ${says}`);
    }
  }
});

test("one that waits its turn is kept as sent where its doc was moved to meanwhile", async () => {
  const { docs, cx, files, sent, lands, kept, q, asks } = await together(),
    { answers } = docs;
  answers.pick(docs.doc(), asks[0], "b");
  answers.send(docs.doc(), cx);
  await settle();
  answers.pick(docs.doc(), asks[1], "a");
  answers.send(docs.doc(), cx);
  await settle();
  files["moved.md"] = files["picks.md"];
  delete files["picks.md"];
  await docs.load(cx);
  await settle();
  await lands(0);
  await lands(1);
  const moved = Object.entries(kept()).find(([key]) => key.endsWith("moved.md"))[1];
  assert.deepEqual(
    [sent, q.slice(0, 2).map((key) => Boolean(moved.said[key].sent)), moved.next],
    [["20b", "21a"], [true, true], null],
  );
  const { pageSending } = await loadMod("../shared/doc-answers.js");
  assert.equal(pageSending(), false, "nothing waits at the old place either, for another page to send again");
});

test("a doc the sidebar sends from by its path alone can't be answered in Docs meanwhile", async () => {
  const { docs, cx, side, sent, lands, asks } = await together(),
    { answers } = docs;
  host.state.shared["tc.docs.questions"] = [];
  const board = [
    {
      number: "20",
      who: "api",
      text: "Which direction?",
      doc: `${PLANS}/picks.md`,
      options: [
        { letter: "a", label: "The list" },
        { letter: "b", label: "The reader" },
      ],
    },
  ];
  side.now = () => side.groups(board, { address: "t14", name: "hq" });
  const [group] = side.now();
  side.pick(group, group.asks[0], "b");
  side.send(group, cx);
  await settle();
  assert.equal(answers.blocked(docs.doc()), true);
  answers.pick(docs.doc(), asks[0], "a");
  answers.send(docs.doc(), cx);
  await settle();
  await lands(0);
  await lands(1);
  assert.deepEqual(sent, ["20b"]);
});

test("what was on its way when Docs closed comes back saying it may have arrived where nothing can tell, once it's surely over", async (t) => {
  const { docs, cx, q, kept, asks, sent, lands } = await together(),
    { answers } = docs,
    [key] = Object.keys(kept()),
    at = Date.now(),
    said = [];
  host.state.notify = (note) => said.push(note.title);
  const gone = (change) => {
    host.state.shared["tc.docs.answers"] = {
      [key]: { ...kept()[key], said: { [q[0]]: { pick: "b" } }, lost: null, ...change },
    };
  };
  gone({
    sending: at,
    sendId: "page-old",
    goes: { [q[0]]: at },
    goesTo: { address: "t14", name: "hq" },
    words: "20b",
    went: { [q[0]]: { pick: "b" } },
  });
  host.state.props = { part: "sidebar" };
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    row = new Docs(),
    ticks = [],
    live = { ...cx, timer: { every: (ms, fn) => ms === 1000 && ticks.push(fn), after() {} } };
  live.spawn = (fn) => {
    fn(live);
  };
  row.init(null, live);
  await settle();
  await settle();
  host.state.props = null;
  const second = () => {
      for (const fn of ticks) fn(live);
    },
    says = "HQ may have this already: Docs closed while it was sending. Look there before you send again.";
  second();
  second();
  assert.equal(answers.failedOn(docs.doc()), null);
  t.mock.timers.enable({ apis: ["Date"], now: at + 61_000 });
  second();
  assert.equal(answers.failedOn(docs.doc()), null, "it has to be quiet twice");
  second();
  await settle();
  assert.deepEqual(
    [answers.failedOn(docs.doc()), kept()[key].sending, said],
    [says, null, ["Docs closed while it was sending"]],
  );
  answers.pick(docs.doc(), asks[0], "b");
  assert.equal(answers.failedOn(docs.doc()), null, "nothing is left to send again");
  gone({
    next: { "page-1-0@": { at, goes: { [q[0]]: at }, went: { [q[0]]: { pick: "b" } }, chat: "90001 a" } },
    sending: null,
  });
  const list = sent.length;
  second();
  second();
  for (let i = 0; i < 6; i++) await settle();
  assert.deepEqual([answers.failedOn(docs.doc()), sent.length], [null, list + 1], "one that only waited its turn goes");
  await lands(0);
  assert.ok(kept()[key].said[q[0]].sent);
});

// A page that reloads halfway through a send of "20b", `ahead` ms ago. `change` is what became of what's kept, `then` of the doc. `again` is
// a page that starts after it, and `ends` one that looks until it has finished.
async function cutOff(t, { ahead = 2000, arrived, change, then = (body) => body, both = false, note = null, from }) {
  const send = slow(),
    page = await open({ hc: send.hc, from }),
    went = [],
    looks = [];
  page.docs.me = "p9";
  if (note) (await loadMod("../shared/doc-answers.js")).say(page.docs.doc(), { key: page.q[0] }, { note });
  else await page.click(page.choice(0, "b"));
  if (both) await page.click(page.choice(1, "a"));
  await page.click("answers-send");
  assert.equal(send.sent.length, 1);
  const kept = () => host.state.shared["tc.docs.answers"][KEY];
  await change?.(kept(), page);
  page.files["picks.md"] = then(PICKS);
  host.state.arrived = (address, since, words) => {
    looks.push([address, words, Number(since)]);
    return typeof arrived === "function" ? arrived(Number(since)) : arrived;
  };
  host.state.hc = async (args) => {
    went.push(args[2].split("\n\n")[0]);
    return { code: 0, stdout: "", stderr: "" };
  };
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + ahead });
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    told = [];
  const again = async () => {
    const next = new Docs(),
      cx = { ...page.cx, ticks: [], timer: { every: (_ms, fn) => cx.ticks.push(fn), after() {} } };
    cx.spawn = (fn) => {
      fn(cx);
    };
    next.init(null, cx);
    await settle();
    Object.assign(next, { me: "p9", width: 1400, born: Infinity });
    next.answers.tellLost = (_doc, says) => told.push(says);
    next.show(KEY, cx);
    return { next, cx };
  };
  const looksOn = async ({ next, cx }) => {
    for (let i = 0; i < 3; i++) {
      next.answers.resume(next.docs, cx);
      for (let i = 0; i < 8; i++) await settle();
    }
    return next;
  };
  return { page, kept, went, looks, told, again, looksOn, ends: async () => looksOn(await again()) };
}
const PAST = 11 * 60_000; // By then nothing can still arrive.

test("a reload while HQ takes another worker's doc answer still leaves the asker unknown", async (t) => {
  const one = await cutOff(t, { arrived: "yes", from: { name: "nav", address: "t7" } }),
    answers = [];
  host.state.terminals = [{ ...HQ, labels: { ...HQ.labels, "tc.session": "boss" } }];
  captureDecisions(answers);
  await one.ends();
  assert.deepEqual(
    answers.map(({ to, asker }) => [to, asker]),
    [["t14", undefined]],
  );
});

for (const [has, then] of [
  ["yes", ["21a"]],
  ["no", ["20b", "21a"]],
  ["unknown", ["21a"]],
])
  test(`a page that reloads while it sends finishes that by itself, where the session says ${has} to having it`, async (t) => {
    const one = await cutOff(t, {
        arrived: has,
        ahead: has === "no" ? PAST : 2000,
        change: async (_kept, page) => {
          await page.click(page.choice(1, "a"));
          await page.click("answers-send");
        },
      }),
      again = await one.ends(),
      { q } = one.page;
    assert.deepEqual(
      one.looks.map((look) => look.slice(0, 2)),
      [["t14", '20b\n\nAnswered in Docs, on "Picks".']],
      "asked once",
    );
    assert.deepEqual(one.went, then);
    const { sending, next, words, said } = one.kept();
    assert.deepEqual([sending, next, words], [null, null, null]);
    assert.ok(said[q[1]].sent, "what waited behind it goes, whatever became of the first");
    if (has === "unknown")
      assert.match(again.answers.failedOn(again.doc()), /^HQ may have this already: Docs closed while it was sending/);
    else {
      assert.ok(said[q[0]].sent);
      assert.ok(done());
      assert.equal(again.answers.failedOn(again.doc()), null);
    }
  });

test("a second reload, right as the first one's send turns out to have arrived, doesn't send it again", async (t) => {
  let began = 0;
  const one = await cutOff(t, { arrived: (since) => (since <= began ? "yes" : "no") });
  began = Date.now() - 1000;
  const page = await one.again();
  page.cx.sleep = () => new Promise(() => {}); // It's gone before the next frame.
  await one.looksOn(page);
  t.mock.timers.tick(PAST);
  await one.ends();
  assert.deepEqual([one.went, one.kept().sending], [[], null]);
  assert.ok(one.kept().said[one.page.q[0]].sent);
});

test("a send whose time runs out during the look is looked for once more, and then goes again", async (t) => {
  let looks = 0;
  const one = await cutOff(t, { arrived: () => (looks++ || t.mock.timers.tick(PAST), "no") });
  await one.ends();
  assert.deepEqual([looks, one.went, one.told], [2, ["20b"], []]);
});

for (const [arrived, went] of [
  ["yes", []],
  ["no", ["20: make it blue"]],
])
  test(`a note on its own that a reload cut off is over by itself too, where the session says ${arrived}`, async (t) => {
    const one = await cutOff(t, { arrived, ahead: arrived === "no" ? PAST : 2000, note: "make it blue" });
    await one.ends();
    assert.deepEqual([one.went, one.told], [went, []]);
    assert.ok(one.kept().said[one.page.q[0]].sent);
  });

test("a send cut off is finished too where the page had looked before it knew its pane, or before that was written down", async (t) => {
  for (const early of ["pane", "answers"]) {
    const one = await cutOff(t, { arrived: "no", ahead: PAST }),
      page = await one.again(),
      { shared } = host.state,
      kept = shared["tc.docs.answers"];
    if (early === "pane") page.next.me = "p8";
    else shared["tc.docs.answers"] = { [KEY]: { said: {} } };
    await one.looksOn(page);
    assert.deepEqual(one.went, [], early);
    page.next.me = "p9";
    shared["tc.docs.answers"] = kept;
    await one.looksOn(page);
    assert.deepEqual([one.went, one.told], [["20b"], []], early);
    t.mock.timers.reset();
  }
});

test("a send that never arrived waits for a press of just then, and goes", async (t) => {
  const one = await cutOff(t, { arrived: "no", ahead: PAST }),
    page = await one.again(),
    { answers } = page.next;
  let frames = 0;
  answers.pressing.set(KEY, []);
  page.cx.sleep = async () => {
    if (++frames === 2) answers.pressing.delete(KEY);
  };
  await one.looksOn(page);
  assert.deepEqual([one.went, one.told], [["20b"], []]);
});

test("a send kept by the version before, with no words to look for, asks", async (t) => {
  const one = await cutOff(t, {
      arrived: "yes",
      ahead: PAST,
      change: (kept) => {
        delete kept.words;
        delete kept.went;
      },
    }),
    again = await one.ends();
  assert.deepEqual([one.looks, one.went], [[], []]);
  assert.match(again.answers.failedOn(again.doc()), /^HQ may have this already/);
});

test("an answer that arrived counts as sent with its question gone, or written another way", async (t) => {
  const GONE =
    "# Picks\n\nVerdict: needs you: one question.\n\n## 21. Answer here?\n\n- **a. Yes.** Closer.\n- **b. No.** Not.\n";
  const one = await cutOff(t, { arrived: "yes", then: () => GONE }),
    list = host.state.exec,
    logged = [];
  host.state.exec = async (command, args, ...more) => {
    if (args?.[2] === "decided") logged.push(args.at(-1));
    return list(command, args, ...more);
  };
  const again = await one.ends();
  assert.deepEqual(logged, ["20b: The reader. Which direction?"]);
  assert.ok(one.kept().said[one.page.q[0]].sent);
  assert.deepEqual([one.went, one.told, again.answers.failedOn(again.doc())], [[], [], null]);
});

test("what never arrived and can't go as it was comes back with why, and the rest goes", async (t) => {
  const other = (body) =>
    body.replace("Which direction?", "Who should own the release notes?").replace("b. The reader", "b. Someone else");
  const one = await cutOff(t, { arrived: "no", ahead: PAST, both: true, then: other });
  await one.ends();
  assert.deepEqual(one.went, ["21a"]);
  assert.deepEqual(one.told, ["Couldn't send to HQ: Docs closed before its turn came. What you sent is still here."]);
  assert.equal(one.kept().said[one.page.q[0]].sent ?? null, null);
});

test("an answer changed since a send that never arrived waits for its own Send", async (t) => {
  const one = await cutOff(t, {
      arrived: "no",
      ahead: PAST,
      change: (kept, { q }) => {
        kept.said[q[0]] = { ...kept.said[q[0]], pick: "a", note: "half a thou" };
      },
    }),
    again = await one.ends();
  assert.deepEqual([one.went, one.told.length], [[], 1]);
  assert.match(again.answers.failedOn(again.doc()), /^Couldn't send to HQ/);
});

test("a doc that asks nothing any more still sends an answer you had sent, with its question there as it was", async (t) => {
  const one = await cutOff(t, {
    arrived: "no",
    ahead: PAST,
    then: (body) => body.replace("needs you: two questions", "good, nothing for you"),
  });
  await one.ends();
  assert.deepEqual(one.went, ["20b"]);
  assert.ok(one.kept().said[one.page.q[0]].sent);
});

test("another Send right after such a reload waits it out, and the one before it still says it may have arrived", async (t) => {
  const { docs, cx, q, kept, asks, sent } = await together(),
    { answers } = docs,
    [key] = Object.keys(kept()),
    at = Date.now();
  host.state.shared["tc.docs.answers"] = {
    [key]: {
      ...kept()[key],
      said: { [q[0]]: { pick: "b" } },
      sending: at,
      sendId: "page-old",
      goes: { [q[0]]: at },
      goesTo: { address: "t14", name: "hq" },
    },
  };
  t.mock.timers.enable({ apis: ["Date"], now: at + 5000 });
  answers.pick(docs.doc(), asks[1], "a");
  answers.send(docs.doc(), cx);
  await settle();
  assert.deepEqual(sent, []);
  for (let i = 0; i < 60; i++) {
    t.mock.timers.tick(1000);
    answers.renew();
    await settle();
  }
  await settle();
  assert.deepEqual(
    [sent, answers.failedOn(docs.doc())],
    [["21a"], "HQ may have this already: Docs closed while it was sending. Look there before you send again."],
  );
});

for (const [arrived, went] of [
  ["yes", ["21a"]],
  ["no", ["21a", "20b"]],
])
  test(`a Send of a page that didn't know its pane yet, cut off by a reload, is looked up before the next one goes, where the session says ${arrived}`, async (t) => {
    const one = await cutOff(t, {
        arrived,
        change: (kept) => {
          kept.sendId = kept.sendId.replace(/@.*/, "@"); // As one pressed right after a reload has it.
        },
      }),
      { next, cx } = await one.again(),
      { answers } = next;
    await one.looksOn({ next, cx });
    assert.deepEqual([one.looks.length, one.kept().sending > 0], [0, true], "no page can say it's its own");
    cx.sleep = () => new Promise((done) => setImmediate(done)); // The clock here moves only between those.
    answers.pick(next.doc(), next.answers.shown(next.doc())[1], "a");
    answers.send(next.doc(), cx);
    await settle();
    assert.deepEqual(one.went, []);
    for (let i = 0; i < 60; i++) {
      t.mock.timers.tick(arrived === "no" ? PAST / 50 : 1000);
      answers.renew();
      await settle();
    }
    for (let i = 0; i < 8; i++) await settle();
    assert.deepEqual([one.went, one.told], [went, []]);
    assert.ok(one.page.q.every((key) => one.kept().said[key].sent));
  });

for (const arrived of ["unknown", "no"])
  test(`a send cut off as its doc moved is over in the old place too, where the session says ${arrived}`, async (t) => {
    const OLD = "~/.claude/plans/old.md",
      { goingAnywhere } = await loadMod("../shared/doc-answers.js"),
      ahead = arrived === "no" ? PAST : 2000;
    const one = await cutOff(t, {
        arrived,
        ahead,
        change: (kept) => {
          const old = { ...structuredClone(kept), said: {}, sending: Date.now() + ahead };
          host.state.shared["tc.docs.answers"][OLD] = old;
          host.state.shared["tc.docs.moved"] = { [OLD]: KEY };
        },
      }),
      [way] = Object.keys(one.kept().goes);
    assert.ok(goingAnywhere(way));
    await one.ends();
    assert.equal(one.went.length, arrived === "no" ? 1 : 0);
    assert.equal(goingAnywhere(way), 0, "or nobody could send it again for a minute");
  });

test("the sidebar never takes over a doc Docs is sending from, though it has another answer out", async () => {
  const { docs, cx, side, sent, lands, asks } = await together(),
    { answers } = docs,
    picks = `${PLANS}/picks.md`;
  const board = [
    { number: "9", who: "x", text: "Which font?", options: [{ letter: "a", label: "Inter" }] },
    {
      number: "20",
      who: "api",
      text: "Which direction?",
      doc: picks,
      options: [
        { letter: "a", label: "The list" },
        { letter: "b", label: "The reader" },
      ],
    },
    {
      number: "21",
      who: "api",
      text: "Answer here?",
      doc: picks,
      options: [
        { letter: "a", label: "Yes" },
        { letter: "b", label: "No" },
      ],
    },
  ];
  side.now = () => side.groups(board, { address: "t14", name: "hq" });
  const group = () => side.now()[0],
    ask = (id) => group().asks.find((one) => one.id === id),
    press = async (id, letter) => {
      side.pick(group(), ask(id), letter);
      side.send(group(), cx, [`hq|${ask(id).boardKey}`]);
      await settle();
    };
  await press("9", "a");
  answers.pick(docs.doc(), asks[0], "b");
  answers.send(docs.doc(), cx);
  await settle();
  await press("21", "a");
  assert.deepEqual(
    [sent, Boolean(side.shown(group(), ask("20")).going), side.holds(group(), ask("21"))],
    [["9a", "20b"], true, true],
  );
  await lands(0);
  assert.equal(side.holds(group(), ask("20")), true, "nor lets it go when its own lands");
  await press("20", "b");
  await lands(1);
  assert.deepEqual(sent, ["9a", "20b"]);
});

test("a doc that also asks for a number on HQ's board stays in the sidebar while its own answers go", async () => {
  const { docs, q, kept } = await together({
      body: PICKS.replace(/^Verdict: .*$/m, "Verdict: needs you: answer questions 20, 21 and 30."),
    }),
    { isAllOnWay } = await loadMod("tc-docs/answers.js"),
    [key] = Object.keys(kept()),
    at = Date.now();
  host.state.shared["tc.docs.answers"] = {
    [key]: {
      ...kept()[key],
      said: {},
      sending: at,
      sendId: "page-1",
      goes: Object.fromEntries(q.map((one) => [one, at])),
    },
  };
  host.state.shared["tc.side.answers"] = { said: {}, open: ["30"] };
  assert.equal(isAllOnWay(docs.doc()), false);
  host.state.shared["tc.side.answers"] = { said: { x: { pick: "a", sent: at + 1e6, asked: { id: "30" } } }, open: [] };
  assert.equal(isAllOnWay(docs.doc()), true);
});

test("a doc's answer that waited behind another when the sidebar reloaded is free again with its reason", async (t) => {
  const { side, cx } = await together(),
    board = [
      { number: "9", who: "x", text: "Which font?", options: [{ letter: "a", label: "Inter" }] },
      {
        number: "20",
        who: "api",
        text: "Which direction?",
        doc: `${PLANS}/picks.md`,
        options: [
          { letter: "a", label: "The list" },
          { letter: "b", label: "The reader" },
        ],
      },
    ];
  side.now = () => side.groups(board, { address: "t14", name: "hq" });
  const now = () => side.now()[0],
    ask = (id) => now().asks.find((one) => one.id === id);
  for (const [id, letter] of [
    ["9", "a"],
    ["20", "b"],
  ]) {
    side.pick(now(), ask(id), letter);
    side.send(now(), cx, [`hq|${ask(id).boardKey}`]);
    await settle();
  }
  const { Answering } = await loadMod("tc-side/answering.js"),
    again = new Answering(side.now);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 13_000 });
  again.resume(cx);
  again.resume(cx);
  await settle();
  assert.deepEqual([again.holds(now(), ask("20")), Boolean(again.shown(now(), ask("20")).going)], [false, false]);
  assert.match(again.failure(now(), ask("20")), /before its turn came/);
});

test("each answer cut short keeps its own reason, whichever comes later, until it has gone from anywhere", async (t) => {
  const { docs, cx, q, kept, asks } = await together(),
    { answers } = docs,
    [key] = Object.keys(kept()),
    at = Date.now(),
    { bringBack } = await loadMod("tc-docs/answers.js"),
    { say } = await loadMod("../shared/doc-answers.js");
  host.state.shared["tc.docs.answers"] = {
    [key]: {
      ...kept()[key],
      said: { [q[0]]: { pick: "b" }, [q[1]]: { pick: "a" } },
      sending: at,
      sendId: "page-old",
      goes: { [q[0]]: at },
      goesTo: { address: "t14", name: "hq" },
      words: "20b",
      next: { "page-1-0@": { at: at + 30_000, goes: { [q[1]]: at }, went: { [q[1]]: { pick: "b" } } } }, // It was changed since.
    },
  };
  const maybe = "HQ may have this already: Docs closed while it was sending. Look there before you send again.";
  t.mock.timers.enable({ apis: ["Date"], now: at + 61_000 });
  for (const wait of [0, 60_000]) {
    t.mock.timers.tick(wait);
    for (const { doc, kept, behind } of [...bringBack(docs.docs), ...bringBack(docs.docs)])
      await answers.takeUp(doc, kept, behind, cx);
    assert.equal(answers.failedOn(docs.doc()), maybe);
  }
  say(docs.doc(), asks[0], { sent: Date.now() });
  assert.equal(
    answers.failedOn(docs.doc()),
    "Couldn't send to HQ: Docs closed before its turn came. What you sent is still here.",
  );
  say(docs.doc(), asks[0], { sent: null });
  say(docs.doc(), asks[1], { sent: Date.now() });
  assert.equal(answers.failedOn(docs.doc()), null, "nor once one that went is changed");
});

test("a session's plan stands as finished only once none of its plans needs you, for the steps on its row", async () => {
  const { publishPlans } = await loadMod("tc-docs/answers.js"),
    { parseDoc } = await loadMod("tc-docs/docs.js");
  const doc = (name, verdict, at) => ({
    ...parseDoc(`${PLANS}/${name}.md`, `# ${name}\n\nVerdict: ${verdict}\n`, at),
    path: `${PLANS}/${name}.md`,
    key: `~/.claude/plans/${name}.md`,
    at,
  });
  const from = { address: "t14", name: "hq" },
    open = doc("open", "needs you: one question.", 1),
    done = doc("done", "applied. It builds.", 2);
  const settled = (...docs) => {
    host.reset({
      terminals: [HQ],
      shared: { "tc.docs.answers": Object.fromEntries(docs.map(({ key }) => [key, { from, said: {} }])) },
    });
    publishPlans(docs);
    return host.state.shared["tc.docs.plans"].map((plan) => [plan.title, Boolean(plan.settled)]);
  };
  assert.deepEqual(settled(done), [["done", true]]);
  assert.deepEqual(settled(open), [["open", false]]);
  assert.deepEqual(settled(open, done), [["done", false]], "a write-up finished since doesn't end the plan it's on");
});

test("a doc whose answers all went stops asking by itself, also when Docs never heard that they did", async () => {
  const { needsYou } = await loadMod("tc-docs/docs.js"),
    { state } = await loadMod("tc-docs/store.js"),
    { keepAnswers } = await loadMod("../shared/doc-answers.js"),
    page = await open(),
    asks = () => needsYou(page.docs.doc(), state()),
    went = (letter) => ({ pick: letter, sent: Date.now(), asked: { to: "t9" } });
  keepAnswers(page.docs.doc(), { said: { [page.q[0]]: went("b") } });
  follow([page.docs.doc()]);
  assert.ok(asks(), "one of two");
  keepAnswers(page.docs.doc(), { said: { [page.q[0]]: went("b"), [page.q[1]]: went("a") } });
  follow([page.docs.doc()]); // No session is on it.
  assert.ok(!asks());
});

test("a doc that heard late that its answers went, or was saved again since, doesn't ask again once HQ rests", async () => {
  const { needsYou } = await loadMod("tc-docs/docs.js"),
    { state } = await loadMod("tc-docs/store.js"),
    { keepAnswers } = await loadMod("../shared/doc-answers.js"),
    page = await open({
      body: PICKS.replace("needs you: two questions", "needs you: 20, which way it goes, and 21, whether it is here"),
      terminals: [working],
    }),
    doc = page.docs.doc(),
    went = (letter) => ({ pick: letter, sent: doc.at - 60_000, asked: { to: working.address, begun: true } });
  keepAnswers(doc, { said: { [page.q[0]]: went("b"), [page.q[1]]: went("a") }, ready: doc.verdict.text });
  for (const terminal of [working, resting, resting]) {
    host.state.terminals = [terminal];
    for (const minutes of [0, 3, 6]) follow([doc], Date.now() + minutes * MIN);
    assert.ok(!needsYou(doc, state()));
  }
});

test("its session wording the ask another way doesn't make an answered doc ask again, and a new number does", async () => {
  const page = await answered(picked);
  host.state.terminals = [resting];
  await page.edit("needs you: two questions", "needs you: questions 20 and 21");
  for (const minutes of [0, 2, 3, 5]) page.look(minutes);
  assert.ok(!page.asks());
  await page.edit("needs you: questions 20 and 21", "needs you: question 30");
  for (const minutes of [6, 8, 9, 11]) page.look(minutes);
  assert.ok(page.asks());
});

test("the top of an answered doc says what you picked, in those words for one and by number for more", async () => {
  const one = PICKS.replace(/\n## 21[\s\S]*$/, "\n"),
    top = (page) => text(page.draw());
  const page = await open({ body: one });
  await page.click(page.choice(0, "b"));
  await page.click("answers-send");
  assert.match(top(page), /You picked 20BThe readerUndo/);
  assert.equal(page.at("clear-it"), null);
  await page.click("undo-done");
  assert.match(top(page), /Needs you/);
  const both = await open();
  await both.click(both.choice(0, "a"));
  await both.click(both.choice(1, "a"));
  await both.click("answers-send");
  assert.match(top(both), /You picked 20A and 21AUndo/);
  const by = await open();
  (await loadMod("tc-docs/store.js")).setDone(by.docs.doc(), true);
  assert.match(top(by), /Done.*Undo/s, "one you cleared yourself");
});

test("a session's one doc is the one it named, whatever the file, else its newest plan, with where it stands", async () => {
  const { publishPlans } = await loadMod("tc-docs/answers.js"),
    { parseDoc } = await loadMod("tc-docs/docs.js");
  const doc = (path, at, stands = "") => ({
    ...parseDoc(path, `# ${path}\n\nWords.\n\n${stands && `## Where it stands\n\n${stands}\n`}`, at),
    path: `/fake/home/docs/${path}`,
    key: `~/docs/${path}`,
    task: path.split("/")[0],
    at,
  });
  const nav = { ...HQ, address: "t5", name: "nav" },
    docs = [doc("nav/plan.md", 9, "Drawing it."), doc("fonts/survey.md", 3, "Reading.")];
  const its = (labels) => {
    host.reset({ terminals: [{ ...nav, labels }] });
    publishPlans(docs);
    return host.state.shared["tc.docs.plans"].map(({ path, at, says }) => [path, at, says]);
  };
  assert.deepEqual(its({}), [["/fake/home/docs/nav/plan.md", 9, "Drawing it."]]);
  assert.deepEqual(its({ "tc.plan": "~/docs/fonts/survey.md" }), [["/fake/home/docs/fonts/survey.md", 3, "Reading."]]);
  // Two that save theirs in turn lead the list in turn, which is no reason to write.
  host.reset({ terminals: [nav, { ...nav, address: "t7", name: "fonts" }] });
  const both = (first, second) => publishPlans([doc("nav/plan.md", first), doc("fonts/plan.md", second)]);
  both(1, 2);
  const kept = host.state.shared["tc.docs.plans"];
  both(3, 2);
  both(3, 4);
  assert.equal(host.state.shared["tc.docs.plans"], kept);
  assert.deepEqual(
    saidOf("tc.docs.plans")
      .map(({ address, at }) => [address, at])
      .sort(),
    [
      ["t5", 3],
      ["t7", 4],
    ],
  );
  // Where one stands is only in its card, so a new line there is told to whoever asks, and draws nothing.
  publishPlans([doc("nav/plan.md", 5, "Testing it."), doc("fonts/plan.md", 4)]);
  assert.equal(host.state.shared["tc.docs.plans"], kept);
  assert.equal(saidOf("tc.docs.plans").find(({ address }) => address === "t5").says, "Testing it.");
  const on = { "tc.plan": "~/docs/fonts/survey.md" };
  host.reset({
    terminals: [
      { ...nav, labels: on },
      { ...nav, address: "t6", name: "fonts", labels: on, created_ms: 9 },
    ],
  });
  publishPlans(docs);
  const plans = host.state.shared["tc.docs.plans"].map(({ address, path }) => [address, path.split("/").at(-1)]);
  assert.deepEqual(
    plans.sort(),
    [
      ["t5", "survey.md"],
      ["t6", "survey.md"],
    ],
    "two on one subject both have its doc",
  );
  const hq = { ...HQ, program: { agent: true } },
    from = { address: hq.address, name: "hq" };
  host.reset({ terminals: [hq], shared: { "tc.docs.answers": { [docs[0].key]: { from, said: {} } } } });
  publishPlans(docs);
  assert.deepEqual(host.state.shared["tc.docs.plans"] ?? [], [], "a doc HQ sent for one that has closed isn't HQ's");
  host.state.terminals = [{ ...hq, name: "hq-old", labels: { "tc.agent": "hq-retired" } }];
  publishPlans(docs);
  assert.deepEqual(host.state.shared["tc.docs.plans"] ?? [], [], "nor one it was before it was replaced");
  const over = { ...docs[1], verdict: { kind: "good", text: "applied.", label: "Applied" } };
  host.reset({ terminals: [{ ...nav, labels: on }] });
  publishPlans([docs[0], over]);
  const [{ path, settled }] = host.state.shared["tc.docs.plans"];
  assert.deepEqual([path, settled], [over.path, true], "an open doc that only has its name doesn't keep its own open");
});

test("a doc's answers are compared with its questions again only once either changed", async () => {
  const { doc, questionsIn, of } = await pickedThen(asksNow("needs you: one button or two, 295", LATER)),
    { follow } = await loadMod("tc-docs/answers.js"),
    { answersTo, keepAnswers } = await loadMod("../shared/doc-answers.js");
  let times = 0;
  for (const q of questionsIn(doc)) {
    const { options } = q;
    Object.defineProperty(q, "options", { get: () => (times++, options) });
  }
  const goes = () => {
    times = 0;
    follow([doc]);
    return times;
  };
  goes();
  const calm = goes();
  // An answer that was here goes, and the choice finds it again.
  const { said } = answersTo(doc),
    q = questionsIn(doc).find(({ title }) => title.startsWith("Which way")),
    { [q.key]: gone, ...rest } = said;
  assert.equal(gone.pick, "a");
  keepAnswers(doc, { said: rest });
  const busy = goes();
  assert.equal(answersTo(doc).said[q.key]?.pick, "a");
  // A page that still has the doc as it was moves an answer back, and the row moves it again.
  const kept = answersTo(doc).said;
  keepAnswers(doc, { said: rest });
  goes();
  keepAnswers(doc, { said: rest });
  goes();
  assert.deepEqual(answersTo(doc).said, kept);
  assert.ok(calm < busy / 2, `${calm} looks at the choices with nothing new, ${busy} with something`);
  assert.equal(of("Which way")?.pick, "a");
});

test("what the docs ask is gone through again once something changed, and not every second", async (t) => {
  const page = await open();
  host.state.props = { part: "sidebar" };
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    row = new Docs(),
    ticks = [],
    cx = { notify() {}, sleep: () => Promise.resolve() };
  cx.timer = { every: (ms, fn) => ms <= 1000 && ticks.push(fn), after() {} };
  cx.spawn = (fn) => {
    fn(cx);
  };
  row.init(null, cx);
  await settle();
  await settle();
  host.state.props = null;
  let now = Date.now(),
    times = 0;
  t.mock.timers.enable({ apis: ["Date"], now });
  // Each going through compares what it found with what's there.
  host.state.shared = new Proxy(host.state.shared, {
    get: (all, key) => {
      if (key === "tc.docs.plans") times++;
      return all[key];
    },
  });
  const seconds = (n) => {
    times = 0;
    for (let i = 0; i < n; i++) {
      t.mock.timers.setTime((now += 1000));
      for (const fn of ticks) fn(cx);
    }
    return times;
  };
  seconds(12);
  assert.ok(seconds(10) <= 2, `${times} times in ten seconds with nothing new`);
  assert.ok(times > 0, "what only time changes is looked at too");
  // One that Herdr cuts off, or that fails, is done again the next second.
  const { shared } = host.state;
  host.state.shared = new Proxy(shared, {
    get: (all, key) => {
      if (key === "tc.docs.plans") throw new Error("cut off");
      return all[key];
    },
  });
  assert.throws(() => seconds(6), /cut off/);
  host.state.shared = shared;
  assert.ok(seconds(1) > 0, "one that was cut off");
  const asked = () => host.state.shared["tc.docs.questions"].find((doc) => doc.key === KEY);
  const news = {
    "an answer": () => page.click(page.choice(0, "b")),
    "a session has another name": () => {
      host.state.terminals = host.state.terminals.map((one) => ({ ...one, name: "hq-two" }));
    },
    "a session stopped": () => {
      host.state.terminals = host.state.terminals.map((one) => ({ ...one, status: "blocked" }));
    },
    "a doc is saved again": () =>
      (row.docs = row.docs.map((doc) => (doc.key === KEY ? { ...doc, title: "Picks two" } : doc))),
  };
  for (const [what, change] of Object.entries(news)) {
    seconds(6);
    seconds(1); // Right after a look with nothing new.
    await change();
    assert.ok(seconds(1) > 0, what);
  }
  assert.equal(asked().title, "Picks two", "and it's told the next second");
});

test("a long dictation into a question's note ends with its last words in sight", async () => {
  const page = await open(),
    { input } = page.docs.answers.notes.get(`${KEY}|${page.q[0]}`);
  assert.ok(paste(input, "word ".repeat(700), page.cx) > 0);
});

test("a doc's question that's settled while you're on another page or in another tab isn't there in the first draw back", async () => {
  const its = { pane: "p1", tab: "tab1" },
    page = await open({ focused: its, panes: [{ ...its, mod: "tc-docs" }] }),
    { docs, cx, files } = page,
    first = page.choice(0, "a");
  docs.isIn("p1");
  const tick = () => cx.ticks.forEach((fn) => fn(cx)),
    settle = async () => {
      files["picks.md"] = "# Picks\n\nVerdict: good, nothing for you.\n\nAll built.\n";
      await docs.load(cx);
    };
  assert.ok(page.at(first));
  docs.showPage("home", cx);
  page.draw();
  await settle();
  docs.show(KEY, cx);
  const tree = page.draw();
  assert.equal(find(tree, first), null);
  assert.equal(text(find(tree, `float-${docs.doc().key}-in`)), "CommentClose doc", "nor does its bar offer an answer");

  const again = await open({ focused: its, panes: [{ ...its, mod: "tc-docs" }] });
  again.docs.isIn("p1");
  assert.ok(again.at(again.choice(0, "a")));
  host.state.focused = { pane: "p9", tab: "tab9" };
  again.cx.ticks.forEach((fn) => fn(again.cx));
  again.files["picks.md"] = "# Picks\n\nVerdict: good, nothing for you.\n\nAll built.\n";
  await again.docs.load(again.cx);
  host.state.focused = its;
  assert.equal(again.at(again.choice(0, "a")), null);
  tick();
});

// Once a second each answered doc is looked through with one copy of what's kept, which has to be read again after each change to it.
test("two of a doc's questions that change in one look are both kept", async () => {
  const page = await answered(back),
    { answersTo, keepAnswers } = await loadMod("../shared/doc-answers.js"),
    doc = page.docs.doc(),
    [one, two] = page.q,
    { said } = answersTo(doc),
    told = { text: "Show me two more.", at: 1000 };
  keepAnswers(doc, {
    said: {
      [one]: { ...said[one], sent: null, back: false, note: "", returned: true, told },
      [two]: { ...said[two], pick: null, note: "And this", back: true, off: true },
    },
  });
  page.look();
  assert.deepEqual([kept()[one].back, kept()[one].note, kept()[two].off], [true, "Show me two more.", false]);
});
test("an answer moved to its question's new words stays, with another marked in the same look", async () => {
  const page = await answered(back),
    { answersTo, keepAnswers } = await loadMod("../shared/doc-answers.js"),
    doc = page.docs.doc(),
    [one, two] = page.q,
    { said } = answersTo(doc);
  keepAnswers(doc, { said: { [one]: { ...said[one], off: true }, before: said[two] } });
  page.look();
  assert.deepEqual([kept()[two]?.pick, kept()[one].off], ["a", false]);
});

test("Docs' Send only sends what the page shows, and says so when an answer changed elsewhere", async () => {
  const page = await open();
  await page.click(page.choice(0, "b"));
  const { answers } = page.docs,
    elsewhere = (change) => {
      const all = host.state.shared["tc.docs.answers"],
        [key] = Object.keys(all),
        said = all[key].said;
      host.state.shared["tc.docs.answers"] = {
        ...all,
        [key]: { ...all[key], said: { ...said, [page.q[0]]: { ...said[page.q[0]], ...change } } },
      };
    };
  for (const change of [{ note: "but not on Fridays" }, { pick: "a" }]) {
    const button = find(page.draw(), "answers-send");
    elsewhere(change);
    answers.turnedAt = 0;
    button.handlers.on_click({}, page.cx);
    await settle();
    assert.deepEqual(page.sent, []);
    assert.equal(text(find(page.draw(), "answers-send")), "Press again");
  }
  // One picked on this page is what you just did, so it goes also before the page has drawn it.
  const button = find(page.draw(), "answers-send");
  answers.pick(page.docs.doc(), answers.shown(page.docs.doc())[0], "b");
  answers.turnedAt = 0;
  button.handlers.on_click({}, page.cx);
  for (let i = 0; i < 6; i++) await settle();
  assert.match(page.sent.join(), /b\n.*but not on Fridays/s);
});
test("Docs' Send goes at the first press with a note you just typed, unless its words changed elsewhere meanwhile", async () => {
  for (const how of ["still typed", "left", "rested", "changed elsewhere", "changed elsewhere, then drawn"]) {
    const page = await open();
    await page.click(page.choice(0, "b"));
    const { answers } = page.docs,
      input = page.type(0, "b");
    input.listeners.focus({}, page.cx);
    const button = find(page.draw(), "answers-send");
    page.type(0, "but only for docs"); // The bar isn't drawn again for each key.
    if (how === "left") input.listeners.blur({}, page.cx);
    if (how === "rested") {
      answers.notes.forEach((note) => note.typed && (note.typed = 1));
      answers.tick(page.docs.doc());
    }
    if (how.startsWith("changed elsewhere")) {
      const all = host.state.shared["tc.docs.answers"],
        [key] = Object.keys(all),
        { said } = all[key];
      host.state.shared["tc.docs.answers"] = {
        ...all,
        [key]: { ...all[key], said: { ...said, [page.q[0]]: { ...said[page.q[0]], note: "not on Fridays" } } },
      };
    }
    answers.turnedAt = 0;
    (how.endsWith("drawn") ? find(page.draw(), "answers-send") : button).handlers.on_click({}, page.cx);
    for (let i = 0; i < 6; i++) await settle();
    assert.equal(page.sent.length, how.startsWith("changed elsewhere") ? 0 : 1, how);
    if (page.sent.length) continue;
    const again = find(page.draw(), "answers-send");
    assert.match(input.value(), /not on Fridays[^]*but only for docs/, "now you can see both");
    answers.turnedAt = 0;
    again.handlers.on_click({}, page.cx);
    for (let i = 0; i < 6; i++) await settle();
    assert.match(page.sent.join(), /not on Fridays[^]*but only for docs/);
  }
});
test("a press on Docs' Send that sends nothing loses no word, also as the doc has just moved", async () => {
  const page = await open(),
    { answers } = page.docs;
  await page.click(page.choice(0, "b"));
  const input = page.type(0, "Only after tests");
  input.listeners.focus({}, page.cx);
  const button = find(page.draw(), "answers-send"),
    all = host.state.shared["tc.docs.answers"],
    { said } = all[KEY];
  host.state.shared["tc.docs.answers"] = {
    ...all,
    [KEY]: { ...all[KEY], said: { ...said, [page.q[0]]: { ...said[page.q[0]], note: "not on Fridays" } } },
  };
  page.files["moved.md"] = page.files["picks.md"];
  delete page.files["picks.md"];
  for (const one of Object.values(globalThis[Symbol.for("tc.typing")] ?? {})) one.box = one.left = null;
  const other = new (await loadMod("tc-docs/main.js")).default(); // Another window's page, which reads the folder first.
  other.init(null, { ...page.cx, ticks: [], timer: { every() {}, after() {} } });
  await settle();
  answers.turnedAt = 0;
  button.handlers.on_click({}, page.cx);
  for (let i = 0; i < 6; i++) await settle();
  assert.deepEqual(page.sent, []);
  await page.docs.load(page.cx);
  const doc = page.docs.doc();
  for (let i = 0; i < 3; i++) {
    answers.notes.forEach((note) => note.typed && (note.typed = 1));
    answers.tick(doc);
    page.draw();
  }
  assert.match(answers.notes.get(`${doc.key}|${page.q[0]}`).input.value(), /not on Fridays[^]*Only after tests/);
});
