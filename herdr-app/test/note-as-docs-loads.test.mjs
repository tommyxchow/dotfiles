// A note on a doc's question, typed while Docs loads again and a stand-in has the letters. Meanwhile the doc moves, another is written where it was, and
// the Inbox changes, clears or sends the note, by the path it last drew. Every letter is a word of its own,
// so each has to be in one place: with the note that waits or in what was sent, and never on the other doc.
//
//   RUNS=5000 node --test herdr-app/test/note-as-docs-loads.test.mjs     more of them
//   SEED=17 node --test herdr-app/test/note-as-docs-loads.test.mjs       the one that failed
import assert from "node:assert/strict";
import { test } from "node:test";
import { random } from "../random.mjs";
import { host, loadMod } from "./fake-host.mjs";

host.reset({ shared: {} });
const { parseDoc } = await loadMod("tc-docs/docs.js");
const { followMoves } = await loadMod("tc-docs/store.js");
const { ANSWERS, answersTo, keepAnswers, say } = await loadMod("../shared/doc-answers.js");
const { keeps, goAlong } = await loadMod("tc-docs/keeps.js");
const { closeBoxes, nameOfAsked } = await loadMod("../shared/one-box.js");

const { SEED, RUNS = SEED ? 1 : 2000 } = process.env,
  cx = { notify() {}, timer: { after() {} } },
  asked = { id: "20", title: "Which way?" },
  docAt = (key, hash) => ({ ...parseDoc("x.md", `# Doc ${hash}\n\nWords.\n`), key, hash }),
  nameAt = ({ key, question }) => nameOfAsked({ path: key.replace("~", "/fake/home"), key: question });

function round(seed) {
  host.reset({ shared: {} });
  const roll = random(seed),
    pick = (some) => some[Math.floor(roll() * some.length)],
    did = [],
    typed = new Set(["w0"]),
    erased = new Set(),
    sent = [],
    others = [];
  const question = "20 which";
  let doc = docAt("~/0/a.md", "mine"),
    before = null, // Where the Inbox can still have it.
    left = null,
    n = 0;
  const was = { page: doc.key, box: "note", key: question, words: "w0", asked },
    kept = () => answersTo(doc).said[question],
    lists = () => followMoves([doc, ...others]),
    starts = (words) => {
      if (left?.its) left.its.isOver = true;
      left = { was, copy: "", kind: "lines", at: Date.now(), wrote: left?.wrote ?? words };
      keeps.now.left = left;
      keeps.standIn(left, { words, caret: { start: words.length, end: words.length } }, false);
      goAlong(); // As the page does when it starts.
    },
    types = () => {
      const word = `w${++n}`,
        { input } = left,
        words = `${input.value()} ${word}`.trim();
      typed.add(word);
      input.set_value(words);
      input.set_selected_range({ start: words.length, end: words.length });
      input.listeners.change({}, cx);
    },
    adds = () => {
      const word = `w${++n}`;
      typed.add(word);
      return word;
    },
    sendsAs = (changed) => {
      const { note, sent: isSent } = kept() ?? {};
      if (!note || isSent) return;
      const words = changed(note);
      say(doc, { key: question }, { note: words });
      closeBoxes([nameAt({ key: doc.key, question })]);
      sent.push(words);
      say(doc, { key: question }, { sent: 5 });
    },
    steps = {
      types,
      "loads again": () => starts(left.input.value()),
      moves: () => {
        before = { key: doc.key, question };
        doc = { ...doc, key: `~/${++n}/a.md` };
        lists();
        if (roll() < 0.7) goAlong();
        else types();
      },
      "another doc where it was": () => {
        if (!before || others.some(({ key }) => key === before.key)) return;
        others.push(docAt(before.key, `other ${n}`));
        before = null;
        lists();
        goAlong();
        say(others.at(-1), { key: question }, { note: "theirs", sent: null, asked });
      },
      // Where the Inbox changes a note and sends nothing, the stand-in puts both together by whole lines, so a word can be there twice (`goesUnder` in own-words.js).
      "changed and sent in the Inbox": () => sendsAs((note) => `${note} ${adds()}`),
      "cleared and sent in the Inbox": () =>
        sendsAs((note) => {
          for (const word of note.split(/\s+/)) erased.add(word);
          return "";
        }),
      sent: () => {
        closeBoxes([nameAt((roll() < 0.4 && before) || { key: doc.key, question })]);
        const { note, sent: isSent } = kept() ?? {};
        if (isSent || !note) return;
        sent.push(note);
        say(doc, { key: question }, { sent: 5 });
      },
      "the other doc's sent": () => {
        if (!others.length) return;
        const words = left.input.value();
        closeBoxes([nameAt({ key: pick(others).key, question })]);
        assert.equal(left.input.value(), words, "another doc's Send closed it");
      },
    };
  followMoves([doc]);
  say(doc, { key: question }, { note: "w0", sent: null, asked });
  starts("w0");
  try {
    for (let i = 0; i < 12; i++) {
      const [name, does] = pick(Object.entries(steps));
      did.push(name);
      does();
    }
    types();
    const all = host.state.shared[ANSWERS],
      waits = ({ key }) =>
        Object.values(all[key]?.said ?? {})
          .filter((one) => !one.sent)
          .map(({ note }) => note ?? ""),
      there = [...sent, ...waits(doc)].join(" ").split(/\s+/);
    for (const other of others) assert.deepEqual(waits(other), ["theirs"]);
    for (const word of typed) {
      const times = there.filter((one) => one === word).length;
      assert.equal(times, erased.has(word) ? 0 : 1, `"${word}" is there ${times} times`);
    }
  } catch (error) {
    throw new Error(`SEED=${seed}: ${error.message}\n${did.join(", ")}`, { cause: error });
  } finally {
    keeps.now.left = null;
  }
}
test("a note typed as Docs loads is in one place, whatever becomes of its doc and in the Inbox", () => {
  for (let seed = Number(SEED ?? 1), i = 0; i < Number(RUNS); i++) round(seed + i);
});
