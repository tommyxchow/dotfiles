// Herdr stops what runs too long on a busy computer, with nothing after it run. Here that's at every save there is on the way, right before it's made
// and right after, once and several times in a row: what you typed has to be there once, also on Home and after a restart, and what you replaced or
// took back has to be gone.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { test } from "node:test";
import { promisify } from "node:util";
import { HEAP, STOPPED, Window, random, wordsIn } from "./any-order.mjs";
import { host } from "./fake-host.mjs";
import { leaveRoom } from "./room.mjs";
import { begins } from "./your-words.mjs";

const TEN = "question 10",
  ELEVEN = "question 11";
const opens = async (it, { by }, panel, place = TEN) => {
  if (!by.boxOf(place, by[panel])) {
    await it.press(by.about(place, by[panel]).find(({ id, on }) => on.on_click && by.ROWS.test(id)));
    await it.pass(500);
  }
  await it.press(by.boxOf(place, by[panel]));
  await it.pass(100);
};
const becomes = async (it, words, rests = 3000) => {
  const { box, panel } = it.keyboard;
  box.set_value(words);
  box.set_selected_range({ start: words.length, end: words.length });
  it.tells(box, "change", panel);
  await it.pass(rests);
};
const kept = () => host.state.shared["tc.side.answers"];
// What's kept as its answer, what's up as unsent whatever becomes of the question, and what still waits to be kept.
const WENT = "this goes first"; // The answer some of them send before.
const held = () => [
  Object.values(kept().said).flatMap(({ note }) => (note && note !== WENT ? [note] : [])),
  (kept().wrote ?? []).map(({ note }) => note).filter((note) => note !== WENT),
  (host.state.shared["tc.words.typed"] ?? []).map(({ words }) => words),
];

const wentFirst = () => Object.values(kept().said).some(({ note }) => note === WENT);

// What's done, and what there is of it in the end.
const DOES = {
  "typed on Home with short rests": [
    "Ship today",
    async (it, page) => {
      await opens(it, page, "docs");
      await becomes(it, "Shi", 620);
      await becomes(it, "Ship to", 530);
      await becomes(it, "Ship today");
    },
  ],
  "typed in the Inbox and replaced there": [
    "other",
    async (it, page) => {
      await opens(it, page, "side");
      await becomes(it, "Ship", 1500);
      await becomes(it, "other");
    },
  ],
  "typed on Home and replaced in the Inbox": [
    "other",
    async (it, page) => {
      await opens(it, page, "docs");
      await becomes(it, "Ship", 2500);
      await opens(it, page, "side");
      await becomes(it, "other");
    },
  ],
  "typed on Home, replaced in the Inbox, and gone on with on Home": [
    "other thing",
    async (it, page) => {
      await opens(it, page, "docs");
      await becomes(it, "Ship", 2500);
      await opens(it, page, "side");
      await becomes(it, "other");
      await opens(it, page, "docs");
      await becomes(it, `${it.keyboard.box.value()} thing`);
    },
  ],
  "typed on Home and taken back there": [
    "",
    async (it, page) => {
      await opens(it, page, "docs");
      await becomes(it, "Ship", 1500);
      await becomes(it, "Sh", 700);
      await becomes(it, "");
    },
  ],
  "typed in the Inbox while an answer is on its way, and replaced after it": [
    "other",
    async (it, page) => {
      await opens(it, page, "side");
      await becomes(it, WENT, 1500);
      await it.enter();
      await it.pass(300);
      await opens(it, page, "side", ELEVEN);
      await becomes(it, "Ship", 4000);
      await becomes(it, "other");
    },
  ],
  "replaced in the Inbox right before an answer goes, and again while it's on its way": [
    "other",
    async (it, page) => {
      await opens(it, page, "docs");
      await becomes(it, WENT, 1500);
      await opens(it, page, "side", ELEVEN);
      await becomes(it, "Ship", 1500);
      await becomes(it, "old words", 700);
      await it.press(
        it.all(({ id, on }) => on.on_click && /^needs-question .*10-send$/.test(id ?? ""), page.by.docs)[0],
      );
      await it.pass(300);
      await opens(it, page, "side", ELEVEN);
      await becomes(it, "other", 5000);
    },
  ],
};
const ON_ITS_WAY = 3000; // How long an answer takes to get there.
// One round, stopped at the save after `nth` others and at the `row - 1` that come next, or false where there's no such save any more.
const stopped = async ([words, run], when, row, nth) => {
  const it = new Window(random(1));
  let left = nth,
    stops = 0;
  try {
    const page = await begins(it, { calm: true, message: () => ON_ITS_WAY });
    await it.pass(2500);
    host[when] = (key) => {
      if (stops === row || !it.isTimer || !/^tc\.(side\.answers|words\.typed)$/.test(key) || left-- > 0) return;
      stops++;
      throw new Error(STOPPED);
    };
    await run(it, page);
    // During the long recovery wait keep running every timer, as in your-sends.mjs.
    it.isBrisk = true;
    // Each is tried again every half second or so, and a Send that was stopped is given up on after two minutes (DEAD_MS in answering.js).
    await it.pass(wentFirst() ? 200_000 : 5000);
    // The last probe only tells us there was no such save. It has no result to check after a restart.
    if (!stops) return false;
    const all = words ? [words] : [],
      home = !wentFirst() && page.by.boxOf(TEN, page.by.docs),
      now = held(),
      says = home && wordsIn(home);
    delete host[when];
    await it.starts({ restart: true });
    await it.pass(4000);
    return {
      got: [now, says ? says.startsWith(words) : true, held()],
      wants: [[all, all, []], true, [all, all, []]],
      home: says,
    };
  } finally {
    delete host.refuseShared;
    delete host.afterShared;
    it.close();
  }
};
// A program of their own for every few, as in any-order.mjs, since the code each round loads is never let go: all in one ran out of memory on GitHub.
const AT_ONCE = 8,
  { STOPPED_PART, NODE_TEST_CONTEXT: _, ...env } = process.env;
const inProgram = async (part) => {
  const { stdout, stderr } = await promisify(execFile)(process.execPath, [HEAP, process.argv[1]], {
      env: { ...env, STOPPED_PART: JSON.stringify(part) },
      maxBuffer: 1e8,
    }),
    said = /^PART (.*)$/m.exec(stdout)?.[1];
  if (!said) throw new Error(`${stdout}\n${stderr}`);
  return JSON.parse(said);
};
// The two in-flight cases took 85s together on GitHub, and typing and erasing took 74s together.
const group = (does) => {
  if (/an answer/.test(does)) return does.startsWith("replaced") ? "before" : "answer";
  if (does.includes("taken back")) return "erase";
  return does.includes("short rests") ? "typing" : "replace";
};
export async function stopsSaves(which) {
  const names = Object.keys(DOES).filter((does) => group(does) === which);
  if (STOPPED_PART) {
    const [does, when, row, from] = JSON.parse(STOPPED_PART),
      wrong = [];
    let nth = from,
      its = true;
    for (; its && nth < from + AT_ONCE; nth++) {
      its = await stopped(DOES[does], when, row, nth);
      if (its && JSON.stringify(its.got) !== JSON.stringify(its.wants))
        wrong.push(`save ${nth + 1}, ${when}, ${row} in a row: ${JSON.stringify(its.got)} ${its.home}`);
    }
    console.log(`\nPART ${JSON.stringify({ wrong, tried: nth - from - (its ? 0 : 1), isOver: !its })}`);
    return;
  }
  leaveRoom();
  for (const does of names)
    test(`words ${does} are right wherever Herdr stops a save`, async (t) => {
      const wrong = [],
        tries = async (when, row) => {
          let tried = 0;
          for (let isOver = false; !isOver;) {
            const its = await inProgram([does, when, row, tried]);
            wrong.push(...its.wrong);
            tried += its.tried;
            isOver = its.isOver;
          }
          t.diagnostic(`${when}, ${row} in a row: tried ${tried} save positions`);
          assert.ok(tried > 1, `only ${tried} saves were stopped`);
        };
      // Two programs at a time.
      await Promise.all(
        ["refuseShared", "afterShared"].map(async (when) => {
          for (const row of [1, 4]) await tries(when, row);
        }),
      );
      assert.deepEqual(wrong, []);
    });
}
