// The board on Home in a window where each column keeps what it drew until it's told, as in Herdr: what has to draw it again does, and nothing
// you typed on a card is out of reach.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Window, random, wordsIn } from "./any-order.mjs";
import { host } from "./fake-host.mjs";
import { ASKS, begins } from "./your-words.mjs";

const MORE = [3, 4, 5, 6, 7, 8, 9].map((n) => ({
    id: `ask-${n}`,
    title: `Request ${n} with a title that takes two or three lines on a card`,
  })),
  COLUMN = "board-requests-needs-you";
async function up(extra = []) {
  const it = new Window(random(1)),
    { by, kept } = await begins(it, { calm: true, asBoard: true, extra }),
    { docs } = by,
    at = (id) => it.at(id, docs),
    press = async (id, ms = 800) => {
      assert.ok(await it.press(at(id)), `${id} is there to press`);
      await it.pass(ms);
    };
  return {
    it,
    by,
    kept,
    docs,
    at,
    press,
    says: (n) => wordsIn(at(`asked-${n}`)),
    cards: () => [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((n) => at(`asked-${n}`)),
  };
}

test("Show all and Show less are done as you press them, and neither breaks the column", async () => {
  const { it, at, press, cards } = await up(MORE),
    few = cards().length;
  assert.ok(few < 9);
  await press(`${COLUMN}-all`, 300);
  assert.ok(at(`${COLUMN}-less`), "all of them scroll in its room");
  await press(`${COLUMN}-less`, 300);
  assert.deepEqual(it.errors, []);
  assert.ok(at(`${COLUMN}-all`));
  assert.equal(cards().length, few);
  it.close();
});

for (const [isKnown, says] of [
  [true, "with its column as it was"],
  [false, "before the page knows what was open"],
])
  test(`a sentence on a card far down a long column goes on through an update, ${says}`, async (t) => {
    globalThis.TC_CARRIES_ON = isKnown; // Whether the page hears at once what the last copy had open, as in a panel that's one file.
    t.after(() => delete globalThis.TC_CARRIES_ON);
    const { it, at, press, cards, docs, kept } = await up(MORE);
    await press(`${COLUMN}-all`);
    docs.view.home.board.whole.get("requests-needs-you").offset = () => ({ x: 0, y: 900 });
    docs.cx.notify();
    await it.pass(800);
    const last = cards().at(-1);
    assert.equal(last, 9);
    await press(`asked-${last}`);
    await press(`own-asked-${last}`, 100);
    assert.ok(await it.type("one"));
    await it.pass(100);
    await it.starts();
    docs.view.docs = []; // It has read them.
    docs.cx.notify();
    await it.pass(1500);
    if (isKnown) assert.ok(at(`${COLUMN}-less`), "the column still shows all it has");
    assert.ok(at(`own-asked-${last}`));
    assert.ok(await it.type("two"), "and has the keyboard");
    await it.pass(1500);
    assert.equal(kept().shared["tc.asks.words"].drafts[last].words, "one two");
    it.close();
  });

test("the card you're writing on stays while others come over it, and as its column scrolls on", async () => {
  const { it, by, at, press, cards, docs, kept } = await up(MORE),
    third = cards().at(-1);
  await press(`asked-${third}`);
  await press(`own-asked-${third}`, 100);
  assert.ok(await it.type("one"));
  // Newer ones, which stand over it.
  for (const n of [7, 8, 9]) by.activity(["ask", String(n), "needs-you", "Another step", "--step", "Paste it"]);
  await it.pass(3000);
  assert.ok(at(`own-asked-${third}`));
  assert.ok(await it.type("two"));
  await press(`${COLUMN}-all`);
  const own = by.about(`request ${third}`, docs).find(({ id, on }) => on.on_click && id.startsWith("own-"));
  await it.press(own);
  await it.pass(100);
  docs.view.home.board.whole.get("requests-needs-you").offset = () => ({ x: 0, y: third === 9 ? 0 : 5000 });
  docs.cx.notify();
  await it.pass(800);
  assert.ok(await it.type("three"));
  await it.pass(1500);
  assert.equal(kept().shared["tc.asks.words"].drafts[third].words, "one two three");
  it.close();
});

test("Show less leaves the card you're writing on, and its keyboard", async () => {
  const { it, by, at, press, cards, docs, kept } = await up(MORE);
  await press(`${COLUMN}-all`);
  docs.view.home.board.whole.get("requests-needs-you").offset = () => ({ x: 0, y: 900 });
  docs.cx.notify();
  await it.pass(800);
  await press("asked-9");
  await press("own-asked-9", 100);
  assert.ok(await it.type("one"));
  await press(`${COLUMN}-less`, 300);
  assert.ok(cards().length < 9);
  assert.ok(await it.type("two"));
  await it.pass(1500);
  assert.equal(kept().shared["tc.asks.words"].drafts[9].words, "one two");
  // One you open beside it leaves neither out, whichever has the box.
  for (const n of [7, 8, 9]) by.activity(["ask", String(n), "needs-you", "Another step", "--step", "Paste it"]);
  await it.pass(3000);
  const other = cards().find((n) => n !== 9);
  await press(`asked-${other}`);
  await press(`own-asked-${other}`, 200);
  assert.ok(at("asked-9"));
  assert.ok(await it.type("three"));
  assert.deepEqual(it.errors, []);
  it.close();
});

test("a note goes with the button beside it however soon after a draw that's pressed", async () => {
  for (const ms of [0, 16, 24, 40]) {
    const { it, press, docs, kept } = await up();
    for (const n of [1, 2]) {
      await press(`asked-${n}`);
      await press(`own-asked-${n}`, 100);
      await it.type(`w${n}`);
      await it.pass(1500);
    }
    await it.pass(3000);
    docs.view.home.onPage(() => {}); // The page draws, and each column a moment after it.
    await it.pass(ms);
    await press("asked-1-drop", 60);
    assert.equal(kept().shared["tc.asks.words"].pressed[0].words, "w1", `${ms} ms after`);
    it.close();
  }
});

test("a shut card is drawn again when what it says or where its button goes changes", async (t) => {
  const { to } = ASKS["request 2"];
  ASKS["request 2"].to = "nav"; // Then no card here is of HQ's session.
  t.after(() => (ASKS["request 2"].to = to));
  const LINK = "/code/.claude/plans/2026-12-20-menu.md",
    { it, by, press, docs, says } = await up([
      { id: "ask-3", title: "Read the plan", by: "gone", links: [LINK, "/code/.claude/plans/2026-12-21-tabs.md"] },
      { id: "ask-4", title: "Ask them", by: "gone" },
      { id: "ask-5", title: "Look at the old site", by: "nav", links: ["http://example.com/old"] },
    ]);
  await it.pass(3000);
  // The docs are read after the board is up.
  assert.doesNotMatch(says(3), /How the menu should work/);
  docs.view.docs = [
    {
      key: LINK,
      path: LINK,
      title: "How the menu should work",
      name: "2026-12-20-menu.md",
      at: 1,
      modified: 1,
      words: 1,
      blocks: [],
    },
  ];
  docs.cx.notify();
  await it.pass(3000);
  assert.match(says(3), /How the menu should work/);
  // A press on its button.
  assert.match(says(5), /Copy its address/);
  await press("asked-5-link-0", 100);
  assert.match(says(5), /Copied/);
  await it.pass(5000);
  assert.match(says(5), /Copy its address/);
  // A note written in the Inbox.
  await it.press(it.at("request-1-row", by.side));
  await it.pass(600);
  const own = () => by.about("request 1", by.side).find(({ id, on }) => on.on_click && id.startsWith("own-"));
  await it.press(own());
  await it.pass(100);
  await it.type("Ask");
  await it.pass(3000);
  docs.cx.notify(); // As Herdr has every panel draw after a write.
  await it.pass(50);
  assert.match(says(1), /Unsent note: Ask/);
  // HQ on another terminal, with nothing else of it on this column.
  const { hq, nav } = by.sessions;
  host.state.terminals = [{ ...hq, address: "hq2" }, nav];
  docs.cx.notify();
  await it.pass(5000);
  host.ran = [];
  await press("asked-4-session", 50);
  assert.match(JSON.stringify(host.ran), /hq2/);
  it.close();
});
