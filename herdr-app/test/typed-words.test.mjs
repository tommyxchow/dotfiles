// What you type is never lost, doubled or changed, whichever box it's in: the real modules, each in the moment that used to go wrong, with the order of
// things, the delays and the place where Herdr stops drawn by a seed. Every case also has two pages, a reload or a save that's refused in it.
//
//   node --test test/typed-words.test.mjs           48 seeds of each
//   RUNS=2000 node --test test/typed-words.test.mjs more
//   SEED=17 node --test test/typed-words.test.mjs   one again
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { random } from "../random.mjs";
import { host, loadMod } from "./fake-host.mjs";
import { InputState } from "./fake-modules/gpui-base.mjs";

const load = async (...paths) => Object.assign({}, ...(await Promise.all(paths.map((path) => loadMod(path)))));
const { keepWords, keepTyped } = await loadMod("tc-docs/comment-store.js");
const { Answering, OwnWords, HomeWords, Answers, Comments, Checks, deliver, parseDoc, questionsIn, Editing, draftOf } =
  await load(
    "tc-side/answering.js",
    "tc-side/own-words.js",
    "tc-docs/home-words.js",
    "tc-docs/answers.js",
    "tc-docs/comments.js",
    "tc-side/did.js",
    "../shared/deliver.js",
    "tc-docs/docs.js",
    "tc-docs/questions.js",
    "tc-files/editing.js",
    "tc-files/drafts.js",
  );
const {
  commentsOn,
  fromWay,
  wayOf,
  keepAnswers,
  saveComments,
  say,
  answersTo,
  keepWait,
  waitsOf,
  goesUnder,
  KeepTyping,
  joinBoxes,
  keepBoxes,
  closeBoxes,
  nameOfAsked,
  namesOfAsked,
  knownBy,
  keeps,

  followMoves,
} = await load(
  "../shared/doc-comments.js",
  "../shared/doc-answers.js",
  "../shared/own-words.js",
  "../shared/keep-typing.js",
  "../shared/one-box.js",
  "../shared/sent-back.js",
  "tc-docs/keeps.js",
  "tc-docs/store.js",
);
const requests = await loadMod("../shared/request-notes.js");
const noteStore = await loadMod("tc-docs/note-store.js");
const { default: Docs } = await loadMod("tc-docs/main.js");
const { default: Changes } = await loadMod("tc-changes/main.js");

const cx = { notify() {}, timer: { after() {} }, spawn() {} }; // Nothing goes on by itself until a step says so.
const SEEDS = process.env.SEED
  ? [Number(process.env.SEED)]
  : Array.from({ length: Number(process.env.RUNS ?? 48) }, (_, i) => i + 1);
const real = Date.now;
let clock = real();

// Runs `does` for each seed, and says which one failed and what it did up to there.
function always(name, does) {
  test(name, async () => {
    Date.now = () => clock;
    try {
      for (const seed of SEEDS) {
        clock += 180_000;
        host.reset();
        const roll = random(seed),
          trace = [];
        const it = {
          seed,
          word: `word${seed}é`,
          pick: (all) => all[Math.floor(roll() * all.length)],
          says: (...what) => trace.push(what.join(" ")),
          // Stops `act` right before or after one of its saves, as Herdr does on a busy computer. What counts is what was kept by then.
          cut(act) {
            const hook = it.pick(["refuseShared", "afterShared"]),
              at = it.pick([1, 2, 3]),
              stop = new Error("stopped");
            let saves = 0;
            host[hook] = (key) => {
              if (++saves !== at) return;
              it.says(hook, at, key);
              throw stop;
            };
            try {
              act();
            } catch (e) {
              if (e !== stop) throw e;
            } finally {
              delete host[hook];
            }
          },
        };
        try {
          await does(it);
        } catch (e) {
          throw new Error(`seed ${seed}, ${trace.join(", ") || "at once"}: ${e.message}`, { cause: e });
        }
      }
    } finally {
      Date.now = real;
    }
  });
}
const once = (kept, word) =>
  assert.equal(kept.split(word).length - 1, 1, `${word} is there once in ${JSON.stringify(kept)}`);
const types = (input, text) => {
  input.set_value(text);
  input.listeners.change({}, cx);
};
const stored = (key) => host.state.shared[key];

// ---- answers

const LINE = { key: "q1", boardKey: "q1", title: "Which?", board: [], options: [] };
const DOC = {
    ...parseDoc("t.md", "# Picks\n\nVerdict: needs you: pick.\n\n## 20. Which?\n\n- **a. Yes.**\n- **b. No.**\n", 2026),
    path: "/fake/t.md",
    key: "t.md",
  },
  [Q] = questionsIn(DOC);
const answers = () => new Answers(null, {});

always("Put my note back in the Inbox never has the note in neither place", ({ word, cut, says }) => {
  const side = new Answering();
  side.shelve(LINE, word);
  says("put back");
  cut(() => side.unshelve(LINE));
  const { said, shelved } = stored("tc.side.answers");
  const held = [said.q1?.note, ...Object.values(shelved)].filter(Boolean);
  assert.ok(held.length > 0 && held.every((note) => note === word), JSON.stringify(held));
  side.unshelve(LINE); // Pressed again, where it hadn't got through.
  const now = stored("tc.side.answers");
  once([now.said.q1?.note, ...Object.values(now.shelved)].join("|"), word);
});
always(
  "what you put aside is there once, also where Herdr stopped that and you pressed again",
  ({ word, cut, pick, says }) => {
    const side = new Answering(),
      first = pick(["earlier", word, ""]);
    says("had put aside", first || "nothing");
    if (first) side.shelve(LINE, first);
    cut(() => side.shelve(LINE, word));
    side.shelve(LINE, word);
    const [all] = Object.values(stored("tc.side.answers").shelved);
    assert.equal(all, first && first !== word ? `${first}\n${word}` : word);
  },
);
always(
  "an answer pasted in one go is kept also where Herdr stops what another box saves for it",
  ({ word, pick, says }) => {
    const group = { id: "hq", asks: [LINE] },
      side = new Answering(() => [group]);
    side.opened = "hq|q1";
    const box = new OwnWords(side, { groups: () => [group], where: () => ({}), namesOf: namesOfAsked });
    box.follow(box.groups());
    const isStopped = pick([true, false]),
      stands = {
        standsAside() {
          if (isStopped) throw new Error("stopped");
        },
      };
    joinBoxes(stands);
    says(isStopped ? "stopped" : "goes through");
    try {
      types(box.input, word);
    } catch (e) {
      if (e.message !== "stopped") throw e;
    }
    box.keep();
    assert.equal(stored("tc.side.answers").said.q1.note, word);
  },
);
always("a request's note and its press are one copy, whenever Herdr stops", ({ word, cut, pick, says }) => {
  const request = { number: 1, by: "HQ", title: "Which?" };
  requests.keepDraft(1, word);
  cut(() => {
    for (let i = 0; i < 2; i++) {
      const as = pick(["later", "did", "dropped"]);
      says(as);
      requests.press(request, as, requests.draftOf(1));
    }
    if (pick([true, false])) requests.takeBack(requests.openOn(1).id);
  });
  const { drafts, pressed } = stored("tc.asks.words");
  once([drafts[1]?.words, ...pressed.map(({ words }) => words)].join("|"), word);
});
always("Use and Dismiss do nothing once another page has used the note or changed it", ({ word, pick, says }) => {
  const left = { key: "old", answer: { note: word } };
  say(DOC, left, left.answer);
  const second = pick(["nothing", "use", "drop", "change"]);
  says("use,", second);
  if (second === "change") {
    say(DOC, left, { note: `${word} and more` });
    answers().drop(DOC, left);
    assert.equal(answersTo(DOC).said.old?.note, `${word} and more`);
    return;
  }
  answers().use(DOC, Q, left);
  if (second === "use") answers().use(DOC, Q, left);
  if (second === "drop") answers().drop(DOC, left);
  once(answersTo(DOC).said[Q.key].note, word);
});
always("a doc's note is kept as Docs closes, also when the doc can't be read just then", ({ word, pick, says }) => {
  const page = answers();
  page.ready(DOC);
  types(page.notes.get(page.noteKey(DOC, Q)).input, word);
  const isThere = pick([true, false]),
    own = { keep() {} };
  says(isThere ? "the doc is there" : "no doc");
  Docs.prototype.keepTyped.call({
    doc: () => (isThere ? DOC : null),
    answers: page,
    comments: { keep() {} },
    home: { typing: { own }, notes: { own } },
    writing: { own },
  });
  assert.equal(answersTo(DOC).said[Q.key]?.note, word);
});
always("a Send that waits is in one page's line or the other's as it's taken over", async ({ word, cut, pick }) => {
  const page = answers();
  page.pane = () => "new";
  keepWait(DOC, "old", { at: clock, goes: { [Q.key]: clock }, went: { [Q.key]: { note: word } }, chat: "same" });
  // The page looks who was waiting before it takes anything over.
  cut(() => page.takes(DOC, ["old"]));
  await pick([Promise.resolve(), null]);
  assert.deepEqual(
    waitsOf(answersTo(DOC)).map(([, { went, chat }]) => [went[Q.key]?.note, chat]),
    [[word, "same"]],
  );
});
for (const place of ["Home", "the Inbox"])
  always(`the last letters in ${place} are kept as Herdr closes, without a pause or a blur`, ({ word, pick, says }) => {
    const group = { id: "hq", asks: [LINE] },
      side = new Answering(() => [group]),
      home = new HomeWords({ pressed: { isSending: () => false }, redraw() {}, page: () => "home" });
    home.asks = [{ id: "h", name: "h", ask: LINE, draft: "", read: null }];
    home.opened = "h";
    side.opened = "hq|q1";
    const box =
      place === "Home"
        ? home.own
        : new OwnWords(side, { groups: () => [group], where: () => ({}), namesOf: namesOfAsked });
    box.follow(box.groups());
    types(box.input, word);
    const ms = pick([0, 1, 499, 500, 2000]);
    says(ms, "ms, closes");
    clock += ms;
    if (pick([true, false])) box.rest(box.groups());
    keepBoxes(); // What each panel does in its `close`.
    const kept = place === "Home" ? stored("tc.words.typed")?.at(-1)?.words : stored("tc.side.answers")?.said.q1?.note;
    assert.equal(kept, word);
  });
const NOTED = { ...DOC, key: "~/t.md", path: noteStore.pathOf("~/t.md") },
  asked = knownBy({ id: Q.id, title: "Which?", options: [] });
// What takes the letters for a note while Docs loads, which has no box of its own yet (`Standing` in own-words.js).
function standIn(words) {
  const input = new InputState({ value: words }),
    was = { page: NOTED.key, box: "note", key: Q.key, words, read: null, asked },
    left = { input, was, wrote: words, had: { words, caret: { start: words.length, end: words.length } } };
  return (letter) => {
    input.set_value(input.value() + letter);
    left.had = { ...left.had, words: input.value() };
    if (left.its) left.its.words = input.value(); // As `hears` has it.
    (left.its ??= keeps.saver(left)).keep();
  };
}
const notes = () =>
  Object.values(answersTo(NOTED).said)
    .map(({ note }) => note ?? "")
    .join("|");
always("a note whose question is put another way and sent as Docs loads goes once", ({ word, pick, says }) => {
  const letter = standIn(word);
  say(NOTED, Q, { note: word, asked });
  const typed = pick(["", "!"]);
  letter(typed);
  const { [Q.key]: its } = answersTo(NOTED).said;
  keepAnswers(NOTED, { said: { again: its } }); // As `reword` in answers.js has it.
  closeBoxes([nameOfAsked({ path: NOTED.path, key: "again" })]);
  say(NOTED, { key: "again" }, { sent: clock });
  says("sent", its.note);
  letter("d");
  once(notes(), word);
  assert.ok(notes().includes("d"));
});
always("a note you cleared in the Inbox as Docs loads stays cleared", ({ word, pick }) => {
  const letter = standIn(word);
  say(NOTED, Q, { note: word });
  letter(pick(["", "!", "\n"]));
  const ask = {
      ...LINE,
      boardKey: null,
      doc: NOTED,
      path: NOTED.path,
      key: Q.key,
      options: [{ letter: "a", label: "Yes" }],
    },
    group = { id: "hq", asks: [ask] },
    side = new Answering(() => [group]);
  side.opened = `hq|${ask.key}`;
  const box = new OwnWords(side, { groups: () => [group], where: () => ({}), namesOf: namesOfAsked });
  box.follow(box.groups());
  types(box.input, "");
  box.keep();
  assert.equal(notes(), "");
  letter("d");
  assert.equal(notes(), "d");
});
always("what two boxes made of the same words during a reload is there whole, both ways", ({ word, pick, says }) => {
  const stand = new InputState({ value: `${word} left` }),
    fresh = new InputState({ value: word + pick([" right", " left"]) });
  says(stand.value(), "/", fresh.value());
  const all = [stand.value(), fresh.value()];
  goesUnder(stand, fresh, [word, word]);
  for (const one of all) assert.ok(stand.value().split("\n").includes(one), stand.value());
  assert.equal(new Set(stand.value().split("\n")).size, stand.value().split("\n").length);
});

// ---- comments on a doc

const PAGE = {
    ...parseDoc("p.md", "# Page\n\nWords.\n\n![Two looks](two.png)\n"),
    key: "~/p.md",
    path: "/fake/p.md",
    hash: "p",
  },
  PICTURE = PAGE.blocks.findIndex(({ kind }) => kind === "image"),
  PART = PAGE.blocks.findIndex(({ kind }) => kind !== "image");
const drafts = (doc = PAGE) => commentsOn(doc).drafts.map(({ text }) => text);

always("a comment is open in one page at a time, and a press moves it over with its words", ({ word, pick, says }) => {
  const [one, two] = [new Comments(), new Comments()],
    at = pick([PART, PICTURE]);
  one.ready(PAGE);
  one.open(PAGE, at);
  one.input.listeners.focus({}, cx);
  types(one.input, "Here");
  const { id } = one.box;
  two.ready(PAGE);
  assert.equal(two.box, null, "the other page only shows it");
  let [by, other] = [one, two],
    text = "Here";
  for (let i = 0; i < 6; i++) {
    if (pick([true, false])) {
      [by, other] = [other, by];
      by.edit(PAGE, id);
      says("moves");
    }
    assert.equal(other.box, null);
    assert.equal(by.input.value(), text);
    if (at === PICTURE && !by.box.on.spot && pick([true, false, false])) {
      says("pins");
      assert.ok(by.goesTo(PAGE, at, { x: 1, y: 1, of: [100, 100], src: "two.png" }));
    }
    text += ` ${word}${i}`;
    says("types");
    types(by.input, text);
    for (const page of pick([[], [one], [two, one]])) page.tick(PAGE);
  }
  assert.deepEqual(drafts(), [text]);
});
always("keys still on their way to a comment that moved to another page are never mixed in", ({ word, pick, says }) => {
  const [one, two] = [new Comments(), new Comments()],
    before = `send ${word} today`;
  one.ready(PAGE);
  one.open(PAGE, PART);
  one.input.listeners.focus({}, cx);
  types(one.input, before);
  two.ready(PAGE);
  two.edit(PAGE, one.box.id);
  two.input.listeners.focus({}, cx);
  const edits = [
    [one, `${pick(["review", "save"])} ${word} today`],
    [two, `send ${word} ${pick(["tomorrow", "later", ""])}`.trim()],
  ];
  if (pick([true, false])) edits.reverse();
  for (const [page, text] of edits) {
    says(text);
    types(page.input, text);
  }
  for (const page of [one, two]) page.tick(PAGE);
  for (const page of [one, two]) page.keep();
  assert.deepEqual(new Set(drafts()), new Set(edits.map(([, text]) => text)));
});
always("a doc that moves to where another one was takes its comments and answers along, and the others' stay", (it) => {
  const { word, pick, says, seed } = it,
    first = { ...PAGE, key: `~/a${seed}.md`, hash: `a${seed}` },
    second = { ...PAGE, key: `~/b${seed}.md`, hash: `b${seed}` },
    say = (doc, text) => {
      const page = new Comments();
      page.ready(doc);
      page.open(doc, PART);
      types(page.input, text);
      page.leave();
    };
  followMoves([first, second]);
  const isLeft = pick([true, false]);
  if (isLeft) say(first, "about the first");
  say(second, word);
  if (pick([true, false])) {
    says("the first goes earlier");
    followMoves([second]);
  }
  const now = { ...second, key: first.key };
  says("the second moves there");
  followMoves([now]);
  followMoves([now]);
  assert.deepEqual(new Set(drafts(now)), new Set([word, ...(isLeft ? ["about the first"] : [])]));
});
always(
  "a note stays when another doc moves over its own, with something said on the same question",
  ({ word, pick, says }) => {
    const [first, second] = ["a", "b"].map((name) => ({ ...DOC, key: `~/${name}.md`, hash: name })),
      came = pick([{ note: "theirs" }, { pick: "a", note: "" }, { pick: "a", note: "", sent: clock }, { note: word }]);
    followMoves([first, second]);
    say(first, Q, { note: word, asked });
    say(second, Q, { ...came, asked });
    says(JSON.stringify(came));
    const now = { ...second, key: first.key };
    followMoves([now]);
    followMoves([now]);
    const { said } = answersTo(now);
    once(
      Object.values(said)
        .map(({ note }) => note ?? "")
        .join("|"),
      word,
    );
    assert.equal(said[Q.key].note, came.note);
  },
);
always("both versions of a comment can be sent", ({ word }) => {
  const box = { key: PAGE.key, id: `c${clock}`, on: { kind: "doc" }, quote: "" };
  for (const text of ["", word, `${word} later`, "another", "a third"]) keepWords({ ...box }, "", text);
  const all = commentsOn(PAGE).drafts;
  assert.deepEqual(new Set(all.map(({ text }) => text)), new Set([`${word} later`, "another", "a third"]));
  assert.equal(new Set(all.map(({ id }) => id)).size, 3);
  for (const one of all) assert.equal(fromWay(wayOf(one)).id, one.id);
});
always("a key that comes late is kept also where Herdr stops the other page's box from closing", ({ word, cut }) => {
  const [one, two] = [new Comments(), new Comments()];
  one.ready(PAGE);
  one.open(PAGE, PART);
  one.input.listeners.focus({}, cx);
  types(one.input, "send it");
  two.ready(PAGE);
  two.edit(PAGE, one.box.id);
  two.input.listeners.focus({}, cx);
  types(two.input, "send it today");
  const late = `send it ${word}`;
  one.input.set_value(late);
  cut(() => one.input.listeners.change({}, cx));
  for (const page of [one, two]) page.tick(PAGE);
  for (const page of [one, two]) page.keep();
  assert.ok(drafts().includes(late) && drafts().includes("send it today"), JSON.stringify(drafts()));
});
always("a comment you cancel in another page as Docs loads stays cancelled", ({ word, pick, says }) => {
  const one = new Comments(),
    two = new Comments();
  one.ready(PAGE);
  one.open(PAGE, PART);
  one.input.listeners.focus({}, cx);
  types(one.input, word);
  const { id, key, on, quote } = one.box,
    comment = { id, key, on, quote };
  one.keep();
  one.end();
  if (pick([true, false])) {
    says("one more letter as it loads");
    keepTyped(comment, `${word}d`, word);
  }
  const [{ text }] = commentsOn(PAGE).drafts;
  two.ready(PAGE);
  two.edit(PAGE, id);
  two.cancel(PAGE);
  keepTyped(comment, `${text}!`, text);
  assert.deepEqual(drafts(), []);
  const typed = {
    input: new InputState({ value: text }),
    left: { wrote: text },
    was: { comment: { ...comment, isDropped: false } },
  };
  const page = new Comments();
  page.typeOn(PAGE, typed);
  assert.equal(page.box, null);
  assert.deepEqual(drafts(), []);
});
always("what you type on in a comment as Docs loads is kept, wherever Herdr stops in between", (it) => {
  const comment = { id: "c1", key: PAGE.key, on: { kind: "doc" }, quote: "" },
    typed = it.pick([
      ["h", "he"],
      ["abc", ""],
      ["abc", "", "n"],
    ]),
    stop = new Error("stopped"),
    nth = Math.ceil(it.pick([0.05, 0.1, 0.2, 0.4, 0.6, 0.8, 1]) * 60);
  it.says(JSON.stringify(typed), "with a stop at step", nth);
  // Each look at the comment is a step too, and not only a save.
  let step = 0,
    wrote = "";
  const steps = () => {
    if (++step === nth) throw stop;
  };
  const watched = new Proxy(comment, {
    get(of, name) {
      steps();
      return of[name];
    },
  });
  Object.assign(host, { refuseShared: steps, afterShared: steps });
  for (const words of typed)
    try {
      keepTyped(watched, words, wrote);
      wrote = words;
    } catch (e) {
      if (e !== stop) throw e;
    }
  delete host.refuseShared;
  delete host.afterShared;
  keepTyped(comment, it.word, wrote);
  assert.ok(drafts().includes(it.word), JSON.stringify(drafts()));
});
// What one page does to a comment while another loads again with its box open. After each step only what was touched may have changed: what you took away
// stays away, and the rest is all kept. `id` is the one the box that loads again is for, which is another one once it's a second version.
always("whatever other pages do to a comment as Docs loads, each step changes only what it touches", (it) => {
  const { pick, says } = it,
    now = () => [
      ...commentsOn(PAGE).drafts.map((c) => ["draft", c.id, c.text]),
      ...commentsOn(PAGE).list.map((c) => ["added", c.id, c.text]),
    ],
    others = (all, ...ids) => JSON.stringify(all.filter(([, id]) => !ids.includes(id))),
    words = (all) => JSON.stringify([...new Set(all.map(([, , text]) => text).filter(Boolean))].sort()),
    isKept = (part) => now().some(([, , text]) => text.includes(part)),
    pages = [new Comments(), new Comments()];
  let one = new Comments();
  one.ready(PAGE);
  one.open(PAGE, PART);
  one.input.listeners.focus({}, cx);
  types(one.input, "word");
  const isAdded = pick([true, false]);
  if (isAdded) {
    says("added first");
    one.add(PAGE);
    one.edit(PAGE, commentsOn(PAGE).list[0].id);
    one.input.listeners.focus({}, cx);
    types(one.input, "word more");
  }
  one.keep();
  const typing = () => globalThis[Symbol.for("tc.typing")]["tc-docs"];
  let was = typing().box.what(),
    stood = one.input.value(),
    isErased = false; // You took its words out yourself, in the box that loads again, so that's still yours to type in.
  one.end();
  for (const page of pages) page.ready(PAGE);
  const comesBack = () => {
    const before = now(),
      { id } = was.comment,
      isThere = before.some((c) => c[1] === id);
    one = new Comments();
    one.typeOn(PAGE, { input: new InputState({ value: stood }), left: { wrote: stood, was }, was });
    one.keep();
    says(`reload ${JSON.stringify(now())}`);
    // A draft that says what its comment already does can go.
    const telling = (all) =>
      all.filter(
        ([kind, id, text]) => kind === "added" || !all.some((c) => c[0] === "added" && c[1] === id && c[2] === text),
      );
    assert.deepEqual(telling(now()), telling(before), "a reload changes nothing that's kept");
    if (!isThere && isErased) assert.ok(one.box, "a box you emptied yourself is there again");
    if (!isThere && !isErased) assert.notEqual(one.box?.id, id, "what was taken away is back in the box");
    if (isThere && one.box)
      assert.ok(
        now().some(([, , text]) => text === one.input.value()),
        "the box shows what isn't kept",
      );
  };
  for (let i = 0; i < 8; i++) {
    clock += 3000;
    const act = pick([
        "edit",
        "clear",
        "cancel",
        "remove",
        "undo",
        "type",
        "late",
        "late",
        "erase",
        "close",
        "wait",
        "reload",
      ]),
      page = pick(pages),
      before = now(),
      { id } = was.comment,
      isThere = before.some((c) => c[1] === id),
      box = page.box?.id,
      some = pick(before)?.[1];
    const did = (...touched) => {
      says(`${act} ${JSON.stringify(now())}`);
      assert.equal(others(now(), ...touched), others(before, ...touched), `${act} touched another`);
    };
    if (act === "edit" && some) {
      page.edit(PAGE, some);
      says(`edit ${JSON.stringify(now())}`);
      assert.equal(words(now()), words(before));
    } else if ((act === "clear" && box) || (act === "cancel" && box && !isAdded) || (act === "remove" && some)) {
      const its = act === "remove" ? some : box;
      if (act === "clear") types(page.input, "");
      else if (act === "cancel") page.cancel(PAGE);
      else page.remove(PAGE, some);
      did(its);
      if (act === "remove") assert.ok(!now().some((c) => c[1] === some));
      if (its === id && isThere) isErased = false;
    } else if (act === "undo" && page.removed.length) {
      const its = pick(page.removed).comment.id;
      page.undo(PAGE, its);
      did(its);
      for (const one of before)
        assert.ok(
          now().some((c) => JSON.stringify(c) === JSON.stringify(one)),
          "Undo lost one",
        );
    } else if (act === "type" && box) {
      types(page.input, page.input.value() + i);
      did(box, page.box?.id);
      assert.ok(isKept(String(i)), "what you typed in the other page is kept");
    } else if (act === "close" && box) {
      page.shut();
      says(`close ${JSON.stringify(now())}`);
      assert.equal(words(now()), words(before));
    } else if (act === "wait") {
      page.tick(PAGE);
      did();
    } else if (act === "late") {
      const letter = "abcdefgh"[i];
      keepTyped(was.comment, stood + letter, stood);
      stood += letter;
      did(id, was.comment.id);
      if (isThere || isErased) assert.ok(isKept(letter), `${letter} is lost`);
      else assert.deepEqual(now(), before, "a late letter brought it back");
      isErased = false;
    } else if (act === "erase" && stood) {
      keepTyped(was.comment, "", stood);
      stood = "";
      did(id, was.comment.id);
      isErased ||= isThere && !now().some((c) => c[1] === was.comment.id);
    } else if (act === "reload") {
      comesBack();
      if (!one.box) return;
      one.input.listeners.focus({}, cx);
      const next = pick(["types on", "empties it", "leaves it"]);
      says(next);
      if (next === "types on") {
        types(one.input, one.input.value() + "ABCDEFGH"[i]);
        assert.ok(isKept("ABCDEFGH"[i]), "what's typed on is kept");
        isErased = false;
      } else if (next === "empties it") {
        types(one.input, "");
        isErased = !now().some((c) => c[1] === one.box?.id);
      }
      one.keep();
      was = typing().box.what();
      if (!was) return;
      stood = one.input.value();
      one.end();
    }
  }
  comesBack();
});
test("a comment emptied between two reloads close together keeps what's typed in it next", () => {
  host.reset();
  clock += 180_000;
  Date.now = () => clock;
  try {
    const one = new Comments();
    one.ready(PAGE);
    one.open(PAGE, PART);
    one.input.listeners.focus({}, cx);
    types(one.input, "h");
    one.keep();
    const { box } = globalThis[Symbol.for("tc.typing")]["tc-docs"],
      reloads = (what) => {
        globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = {}; // It's of the build before.
        return new KeepTyping("tc-docs", { keeps: (was, words, had) => keepTyped(was.comment, words, had) }).back(what);
      };
    assert.ok(box);
    const back = reloads();
    one.input.value = () => {
      throw new Error("gone with its copy");
    };
    const page = new Comments();
    page.typeOn(PAGE, back); // It opens that draft by itself, and its box gets the words.
    types(back.left.input, "");
    const next = reloads();
    for (const words of ["n", "new words"]) types(next.left.input, words);
    assert.deepEqual(drafts(), ["new words"]);
    const last = new Comments();
    last.typeOn(PAGE, next);
    assert.equal(last.input.value(), "new words");
  } finally {
    Date.now = real;
  }
});
always("a comment pasted right before Docs loads is there again, though none of it was kept yet", ({ word, cut }) => {
  const one = new Comments();
  one.ready(PAGE);
  one.open(PAGE, PART);
  one.input.listeners.focus({}, cx);
  one.input.set_value(word);
  // What Docs leaves behind, as its keep-typing.js asks it right before it goes.
  let was = null;
  const typing = globalThis[Symbol.for("tc.typing")]["tc-docs"];
  cut(() => {
    was = typing.box.what();
  });
  if (!was) return;
  const next = new Comments();
  next.typeOn(PAGE, { input: new InputState({ value: word }), left: { wrote: word }, was });
  assert.ok(drafts().includes(word) || next.input.value() === word, JSON.stringify(drafts()));
});
always("a comment stays whole through reloads, moves, new versions of its doc and cut-off saves", (it) => {
  const { pick, says, cut } = it;
  let here = PAGE,
    expected = "",
    page = new Comments();
  followMoves([here]);
  page.ready(here);
  page.open(here, PICTURE);
  for (let i = 0; i < 12; i++) {
    const act = i === 0 ? "key" : pick(["key", "key", "save", "change", "move", "reload", "stop", "restart"]);
    says(act);
    if (act === "key") types(page.input, (expected += pick(["a", "é", "🙂"])));
    else if (act === "save") page.keep();
    else if (act === "stop") cut(() => saveComments(true));
    else if (act === "change" || act === "move") {
      here = act === "move" ? { ...here, key: `~/m${it.seed}-${i}.md` } : { ...here, hash: `rev${i}` };
      followMoves([here]);
      page.tick(here);
    } else {
      keepBoxes();
      if (act === "restart") {
        globalThis.tcComments = undefined;
        host.reset({ shared: structuredClone(host.state.shared) });
        followMoves([here]); // The first list.
      }
      page.end();
      page = new Comments();
      page.ready(here);
    }
    assert.deepEqual(drafts(here), [expected]);
    assert.equal(page.input.value(), expected);
  }
});

// ---- code comments

const changes = () =>
  Object.assign(new Changes(), {
    root: "/fake",
    open: "file",
    unkept: [],
    draft: "",
    comment: new InputState({ value: "" }),
    sel: null,
  });
const allIn = (panel) =>
  [...panel.pending().map(({ text }) => text), ...panel.drafts().flatMap(({ words, edit }) => [words, edit?.text])]
    .filter(Boolean)
    .join("|");
always("an edited code comment that's gone by the time it's saved is a draft, and the one put aside stays", (it) => {
  const panel = changes();
  panel.setPending([{ id: "c", text: "before" }]);
  panel.editing = "c";
  panel.editedWas = "before";
  panel.stash = { sel: null, draft: "aside" };
  panel.setDraft(it.word);
  panel.settleDraft();
  const isGone = it.pick([true, false]);
  if (isGone) panel.setPending([]);
  it.says(isGone ? "removed elsewhere" : "still there", "save");
  panel.saveEdit(cx);
  once(allIn(panel), it.word);
  once(allIn(panel), "aside");
});
always("a code comment that two pages rewrote keeps both", (it) => {
  const panel = changes();
  panel.setPending([{ id: "c", text: "before" }]);
  panel.editing = "c";
  panel.editedWas = "before";
  panel.setDraft(it.word);
  const theirs = it.pick(["theirs", "before"]);
  it.says("the other page has", theirs);
  panel.setPending([{ id: "c", text: theirs }]);
  panel.saveEdit(cx);
  once(allIn(panel), it.word);
  if (theirs === "theirs") once(allIn(panel), "theirs");
});
always("an edit saved beside another tab's version goes on as its own, also after a restart halfway", (it) => {
  let panel = changes();
  panel.setPending([{ id: "c", text: "before" }]);
  panel.editing = "c";
  panel.editedWas = "before";
  panel.setDraft(it.word);
  panel.settleDraft();
  panel.setPending([{ id: "c", text: "theirs" }]);
  if (it.pick([true, false])) {
    it.says("starts again");
    panel = changes();
    panel.takeDraft(panel.drafts()[0]);
  }
  for (let i = 0; i < 2; i++) assert.ok(panel.keepEdit());
  panel.setDraft(`${it.word}!`);
  panel.keepEdit();
  assert.deepEqual(new Set(panel.pending().map(({ text }) => text)), new Set(["theirs", `${it.word}!`]));
});
always("one draft of a code comment typed in on two pages ends as both", (it) => {
  const [a, b] = [changes(), changes()];
  a.setDraft("so");
  a.settleDraft();
  b.takeDraft(b.drafts()[0]);
  const ends = [`so ${it.word}`, "so other"];
  const order = it.pick([
    [a, b],
    [b, a],
  ]);
  order.forEach((panel, i) => {
    panel.setDraft(ends[i]);
    it.says(panel === a ? "a" : "b", "types", ends[i]);
  });
  for (const panel of it.pick([order, order.toReversed()])) panel.settleDraft();
  once(allIn(a), it.word);
  once(allIn(a), "other");
});

// ---- files

function editor(abs, disk = "base") {
  const code = new InputState({ value: disk });
  code.set_tab_size = () => {};
  const panel = { file: { abs, takes: true }, onOf: () => null, context: {}, code, typeIn: () => code, letOldGo() {} };
  return new Editing(panel, { off() {} });
}
const typesIn = (edit, text) => {
  edit.panel.code.set_value(text);
  edit.typed(edit.panel.code, cx);
};
always("a file left while it's still being saved keeps what was typed last", async (it) => {
  let disk = "base",
    release;
  const gate = new Promise((done) => (release = done));
  host.reset({
    writeTextFile: async (_, text) => {
      await gate;
      disk = text;
    },
  });
  const abs = `/fake/slow-${it.seed}`,
    edit = editor(abs),
    last = it.pick(["base", `${it.word}!`, it.word]);
  edit.begin({ disk }, cx);
  typesIn(edit, it.word);
  const saving = edit.save(cx);
  typesIn(edit, last);
  it.says("saves", it.word, "then", last);
  edit.leave(cx);
  release();
  await saving;
  assert.equal(draftOf(abs)?.text ?? disk, last);
});
always("another tab takes over the newest words, not the ones it read a moment ago", (it) => {
  const abs = `/fake/take-${it.seed}`,
    [old, next] = [editor(abs), editor(abs)],
    last = `${it.word} final`;
  old.begin({ disk: "base" }, cx);
  typesIn(old, it.word);
  const draft = next.draftFor(next.panel.file);
  next.panel.code.set_value(draft.text);
  if (it.pick([true, false])) {
    it.says("typed on meanwhile");
    typesIn(old, last);
  }
  const newest = draftOf(abs).text;
  next.begin({ disk: "base", draft }, cx);
  assert.equal(draftOf(abs)?.text, newest);
  assert.equal(next.panel.code.value(), newest);
});

always("a tab that had no draft yet finds what another one began as this one opened", (it) => {
  const abs = `/fake/began-${it.seed}`,
    [old, next] = [editor(abs), editor(abs)];
  old.begin({ disk: "base" }, cx);
  assert.equal(next.draftFor(next.panel.file), null);
  typesIn(old, it.word);
  next.begin({ disk: "base", draft: null }, cx);
  assert.equal(next.panel.code.value(), it.word);
});

// ---- what's sent

always("what only waited to be sent goes by itself, and what couldn't be looked up is looked up again", async (it) => {
  const left = it.pick([false, true]),
    tasks = [],
    runs = { spawn: (task) => tasks.push(task), sleep: () => Promise.resolve() };
  // Left and nobody can look for now, or never left and nobody could tell.
  host.reset({ arrived: () => (left ? "" : "unknown") });
  it.says(left ? "it left" : "it still waited");
  const at = Date.now() - 120_000,
    key = `note 1 ${at}`;
  requests.keepDraft(1, it.word);
  const sent = requests.press({ number: 1, by: "HQ", title: "Which?" }, "later", it.word, at);
  requests.isSaved(sent.id);
  requests.begins(sent.id, true);
  const pending = { did: at, to: "hq", who: "HQ", words: it.word, began: at, last: at, until: 0, left, sent: false };
  host.state.shared["tc.asks.did"] = { [key]: pending };
  const checks = new Checks();
  checks.takeUp({ key, did: at, note: sent }, pending, runs);
  await tasks.pop()(runs);
  const now = host.state.shared["tc.asks.did"][key];
  assert.ok(!now?.unsure);
  assert.equal(Boolean(now), left);
});

always(
  "a message whose session can't be looked up any more is asked about in the end, and holds up no others",
  async (it) => {
    const tasks = [],
      runs = { spawn: (task) => tasks.push(task), sleep: () => Promise.resolve() },
      at = Date.now() - 120_000,
      pending = {
        did: at,
        to: "t9",
        who: "Invoice export",
        words: it.word,
        began: at,
        last: at,
        until: 0,
        left: true,
        sent: false,
      },
      told = () => host.state.shared["tc.asks.did"][1],
      checks = new Checks();
    host.reset({ arrived: () => "" }); // As `hc` answers for one that's gone.
    host.state.shared["tc.asks.did"] = { 1: pending };
    const began = clock,
      looks = it.pick([70_000, 200_000, 500_000]);
    it.says("looked up every", looks, "ms");
    for (let i = 0; i < 12 && !told().unsure; i++) {
      clock += looks;
      checks.takeUp({ key: "1", did: at }, told(), runs);
      await tasks.pop()(runs);
      tasks.length = 0;
    }
    assert.ok(told()?.unsure, "you're asked");
    assert.ok(clock - began < 1_200_000, `after ${(clock - began) / 60_000} minutes`);
    assert.ok(checks.isFree("2", "t9", clock + 70_000), "and the next one can go");
  },
);

always("what may have reached a session goes again only when you say so", async (it) => {
  const receipt = it.pick(["yes", "unknown"]),
    tasks = [],
    runs = { spawn: (task) => tasks.push(task), sleep: () => Promise.resolve() };
  host.reset({ arrived: () => receipt });
  it.says("its receipt", receipt);
  const at = Date.now() - 120_000,
    key = `note 1 ${at}`;
  requests.keepDraft(1, it.word);
  const sent = requests.press({ number: 1, by: "HQ", title: "Which?" }, "later", it.word, at);
  requests.isSaved(sent.id);
  requests.begins(sent.id, true);
  const pending = { did: at, to: "hq", who: "HQ", words: it.word, began: at, last: at, until: 0, sent: false };
  host.state.shared["tc.asks.did"] = { [key]: pending };
  const checks = new Checks();
  checks.takeUp({ key, did: at, note: sent }, pending, runs);
  await tasks.pop()(runs);
  const again = [];
  checks.run = (job) => again.push(job.note.words);
  checks.look([], "hq", runs, Date.now() + 31_000);
  assert.deepEqual(again, []);
  if (receipt === "yes") return;
  once(
    requests
      .pressed()
      .map(({ words }) => words)
      .join("|"),
    it.word,
  ); // Yours still.
  assert.equal(checks.list[0].unsure, key);
  if (it.pick([true, false])) {
    it.says("it's there");
    checks.isThere(key);
    checks.look([], "hq", runs, Date.now() + 32_000);
    assert.deepEqual([again, checks.list, requests.pressed()], [[], [], []]);
    return;
  }
  const other = new Checks(); // In another window.
  checks.sendAgain(key);
  checks.look([], "hq", runs, Date.now() + 32_000);
  other.sendAgain(key);
  assert.deepEqual(again, [it.word]);
  assert.equal(Object.keys(host.state.shared["tc.asks.did"]).length, 1);
});
always("a draft that Ctrl+S put away never goes out with a send of ours", async (it) => {
  const address = `t${it.seed}`,
    timers = [],
    went = [],
    began = clock,
    apart = it.pick([0, 500, 600, 1200]);
  let box = it.pick(["stashed", "low"]),
    left = 2;
  it.says(box, `${apart} ms apart`);
  const runs = {
    spawn: (task) => void task(runs),
    sleep: (ms) => new Promise((done) => timers.push({ at: clock + ms, done })),
  };
  const later = (ms, does) => void runs.sleep(ms).then(does);
  host.reset({
    terminals: [{ address, status: "idle", turn: 3 }],
    boxes: () => box,
    arrived: () => "no",
    hc: async (args) => {
      if (args[0] === "send") {
        await runs.sleep(700);
        went.push([args[2], box]);
        if (args[2] === "first") {
          later(400, () => (box = "draft"));
          later(20_000, () => (box = "empty"));
        }
      }
      return { code: 0, stdout: "", stderr: "" };
    },
  });
  const sends = ["first", "second"].map((text, i) =>
    runs
      .sleep(i * apart)
      .then(() => deliver({ address, chat: "90001 a" }, text, runs))
      .finally(() => left--),
  );
  for (let turn = 0; left && turn < 3000; turn++) {
    await new Promise((done) => setImmediate(done));
    const next = timers.sort((a, b) => a.at - b.at).shift();
    if (next) {
      clock = Math.max(clock, next.at);
      next.done();
    }
  }
  await Promise.all(sends);
  assert.deepEqual(
    went.map(([text]) => text),
    ["first", "second"],
    `after ${clock - began} ms`,
  );
  assert.equal(went[1][1], "empty");
});

// ---- a reload, and the phone

always("a selection typed over while the real box comes back keeps both", (it) => {
  const keeper = new KeepTyping("test"),
    base = `send ${it.word}`,
    temporary = new InputState({ value: base }),
    input = new InputState({ value: "" });
  temporary.set_selected_range({ start: 0, end: 4 });
  const back = { input: temporary, left: { input: temporary, wrote: base }, turn: 1 };
  keeper.give(back, input);
  const suffix = it.pick([" later", ""]),
    instead = it.pick(["check", "review", ""]);
  it.says(`over "send": "${instead}", at the end: "${suffix}"`);
  input.set_value(base + suffix);
  temporary.set_value(instead + base.slice(4));
  temporary.set_selected_range({ start: instead.length, end: instead.length });
  keeper.passes(back, cx);
  assert.equal(input.value(), instead + base.slice(4) + suffix);
});
const html = readFileSync(new URL("../../bin/phone-picks.html", import.meta.url), "utf8");
const between = (from, to) => html.slice(html.indexOf(from), html.indexOf(to));
const phone = `const hot = window.claude.hot;
${between("let S = { i:", "// ---- copying ----")}
${between("// What was saved goes along", "if (hot?.ready)")}`;
function device() {
  let snap;
  const area = { value: "" },
    document = { activeElement: area, addEventListener: () => {} },
    nothing = () => {};
  const page = runInNewContext(`${phone}\n;({ edit, take, body, see, start })`, {
    Q: [{ key: "q", id: 1 }],
    round: "one",
    N: 1,
    area,
    document,
    window: { addEventListener: nothing, claude: { hot: { snapshot: (gives) => (snap = gives) } } },
    main: {},
    draw: nothing,
    $: () => ({}),
    setTimeout: nothing,
    clearTimeout: nothing,
    foot: nothing,
    grow: nothing,
    mark: nothing,
    top: nothing,
    Date: { now: () => clock },
  });
  return {
    ...page,
    area,
    leaves: () => (document.activeElement = null),
    handed: () => JSON.parse(JSON.stringify(snap())),
    note: () => page.body().w.q ?? "",
    types: (words) => page.edit({ key: "q" }, "w", words),
  };
}
always("the phone page keeps your note beside one from another device", (it) => {
  const page = device();
  page.edit({ key: "q" }, "p", "own");
  page.types(it.word);
  const apart = it.pick([-10, 10]);
  it.says("theirs is", apart, "ms later");
  page.take({ round: "one", w: { q: "remote" }, e: { wq: [clock + apart, "B"] } }, true);
  once(page.note(), it.word);
  assert.equal(page.area.value, page.note());
  once(page.area.value, "remote");
});
always("notes typed on two devices are both there, in whatever order their saves land and are heard", (it) => {
  const devices = [device(), device()],
    names = ["phone", "laptop"],
    typed = [];
  let record = null; // What it holds, as JSON, and what each has yet to hear of it.
  const tells = [[], []],
    hears = (at) => {
      const next = tells[at].shift();
      if (next) devices[at].see(JSON.parse(next));
    },
    saves = (at) => {
      record = JSON.stringify(devices[at].body());
      for (const one of tells) one.push(record);
    };
  for (let i = 0; i < 10; i++) {
    const at = it.pick([0, 1]),
      act = it.pick(["types", "types", "saves", "hears", "hears"]);
    clock += it.pick([0, 1, 300]);
    it.says(names[at], act);
    if (act === "saves") saves(at);
    if (act === "hears") hears(at);
    if (act !== "types") continue;
    const word = `${names[at]}${i}`;
    typed.push(word);
    devices[at].types([devices[at].note(), word].filter(Boolean).join(" "));
  }
  // Each saves while it knows more than the record does.
  for (let i = 0; i < 12; i++) {
    for (const at of [0, 1]) {
      while (tells[at].length) hears(at);
      if (devices[at].note() !== (JSON.parse(record)?.w?.q ?? "")) saves(at);
    }
  }
  assert.equal(devices[0].note(), devices[1].note());
  for (const word of typed) assert.ok(devices[0].note().includes(word), `${word} is in ${devices[0].note()}`);
});
always("a note that was saved and added to elsewhere isn't there twice", ({ word, pick }) => {
  const page = device();
  page.see(null);
  page.types(word);
  const { w, e } = JSON.parse(JSON.stringify(page.body()));
  clock += 5;
  const added = pick([`${word}\nfrom there`, `from there\n${word}`]);
  page.see({ round: "one", w: { q: added }, e: { ...e, wq: [clock, "B", { [e.wq[1]]: e.wq[0] }] } });
  assert.equal(page.note(), added);
  assert.equal(w.q, word);
});
// A phone and a laptop that save by themselves and hear the record, with the phone's page opened again or updated in place.
const heard = (page) => JSON.parse(JSON.stringify(page.body()));
always("an update of the phone page brings back nothing that another device changed since", ({ word, pick, says }) => {
  const phone = device(),
    laptop = device(),
    q = { key: "q" };
  for (const page of [phone, laptop]) page.see(null);
  phone.edit(q, "p", "a");
  phone.types(word);
  const first = heard(phone);
  for (const page of [phone, laptop]) page.see(first);
  clock += pick([1, 60_000]);
  laptop.edit(q, "p", "b");
  laptop.types(pick(["", "instead"]));
  const now = heard(laptop),
    kept = { ...phone.handed(), unsaved: false },
    woke = device();
  woke.leaves(); // Its note's box isn't the one in front.
  clock += 60_000;
  const isFirst = pick([true, false]);
  says(isFirst ? "what it had comes first" : "the record comes first");
  if (isFirst) woke.start(kept);
  woke.see(now);
  if (!isFirst) woke.start(kept);
  assert.deepEqual([heard(woke).p, heard(woke).w], [now.p, now.w]);
});
always(
  "a note typed on the phone is there beside the laptop's after its page was updated or opened again",
  ({ word, pick, says }) => {
    const phone = device(),
      laptop = device();
    for (const page of [phone, laptop]) page.see(null);
    const [first, second] = pick([true, false]) ? [phone, laptop] : [laptop, phone];
    first.types(first === phone ? word : "theirs");
    clock += 9;
    second.types(second === phone ? word : "theirs");
    const next = device();
    if (pick([true, false])) {
      says("updated before its note was saved, and the record came first");
      next.see(heard(laptop));
      next.start({ ...phone.handed(), unsaved: true });
    } else {
      says("opened again, and then the laptop saved, which never heard of it");
      next.see(heard(phone));
      next.see(heard(laptop));
    }
    once(next.note(), word);
    once(next.note(), "theirs");
  },
);
always("an old note doesn't come back from a laptop that slept while the page was opened again and again", (it) => {
  const first = device(),
    laptop = device(),
    times = it.pick([1, 8, 9, 30]);
  for (const page of [first, laptop]) page.see(null);
  first.types(it.word);
  let now = heard(first);
  laptop.see(now);
  it.says("rewritten in", times, "openings");
  for (let i = 0; i < times; i++) {
    clock += 1000;
    const page = device();
    page.see(now);
    page.types(`new ${i}`);
    now = heard(page);
  }
  laptop.see(now);
  assert.equal(laptop.note(), `new ${times - 1}`);
});
