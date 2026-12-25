import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, kids, loadMod, style, text, theme } from "../test/fake-host.mjs";

const { crewIn, foldedSays, worthOf } = await loadMod("../shared/folded-says.js"),
  { Motion } = await import("./motion.js"),
  { dress } = await import("./look.js");

const cx = { notify() {}, spawn() {}, timer: { after() {} } };
const drawn = (rows, more = {}) => {
  const motion = new Motion(),
    t = dress(motion.on(theme(), cx));
  return { t, el: foldedSays(t, "a", () => rows, { open: false, room: 400, ...more }) };
};
const who = (n) => ({ program: { name: "Claude Code", icon: "claude.svg" }, address: `t${n}` });

test("it says what needs you first, then what went wrong, then what's moving, then the newest", () => {
  const rows = [
    { says: "old", at: 1 },
    { says: "newest", at: 9 },
    { says: "moving", moves: true, at: 2 },
    { says: "failed", wrong: true },
    { says: "asks", needs: true },
  ];
  const said = () => worthOf(rows)?.says;
  for (const says of ["asks", "failed", "moving", "newest", "old"]) {
    assert.equal(said(), says);
    rows.splice(
      rows.findIndex((row) => row.says === says),
      1,
    );
  }
  assert.equal(worthOf(rows), null);
});

test("it stays empty with nothing worth saying, and the first counts where none says when it came", () => {
  assert.equal(worthOf([{}, { needs: true }]), null, "a row with no words has nothing to say");
  assert.equal(worthOf([{ says: "one" }, { says: "two" }]).says, "one");
  assert.equal(drawn([]).el, null);
});

test("those at work are their small figures, as many as fit, then how many more", () => {
  const crew = Array.from({ length: 6 }, (_, n) => ({ says: `s${n}`, moves: true, who: who(n) })),
    all = drawn(crew).el;
  assert.equal(kids(all).length, 6);
  assert.doesNotMatch(text(all), /\+/);
  const few = drawn(crew, { room: 16 + 80 }).el;
  assert.match(text(few), /\+[2-5]/);
  assert.equal(crewIn(6, 1000), 6);
  assert.equal(crewIn(6, 10), 0);
  assert.equal(drawn(crew, { room: 20 }).el, null, "the name comes first");
});

test("only what needs you has the red dot, and not where the heading has it", () => {
  const dots = ({ el, t }) => findAll(el, (n) => style(n, "bg") === t.needs).length;
  assert.equal(dots(drawn([{ says: "asks", needs: true }])), 1);
  assert.equal(dots(drawn([{ says: "asks", needs: true }], { dot: false })), 0);
  assert.equal(dots(drawn([{ says: "failed", wrong: true }])), 0);
});

test("words are cut to the room that's left, and where that's too little there are none", () => {
  const rows = [{ says: "The banner asks customers to check their email" }],
    wide = (room) => style(find(drawn(rows, { room }).el, "says-a-words"), "max_w");
  assert.equal(wide(150), 150 - 16);
  assert.ok(wide(900) < 400, "no wider than they are, or they'd not end at the row's end");
  assert.equal(drawn(rows, { room: 110 }).el, null, "a scrap of a title tells nothing");
  assert.equal(text(drawn([{ says: "Tax rules" }], { room: 80 }).el), "Tax rules", "a short one that's whole does");
  const ways = [{ says: ["5 files changed in shop", "shop"] }];
  assert.deepEqual(
    [400, 90].map((room) => text(drawn(ways, { room }).el)),
    ["5 files changed in shop", "shop"],
  );
});

test("a session's name has its figure before it, but where a sign says how it stands", () => {
  const pictures = (row) => kids(drawn([row]).el).length - 1; // All but its words.
  assert.equal(pictures({ says: "Tax rules", who: who(1) }), 1);
  assert.equal(pictures({ says: "Tax rules" }), 0);
  assert.equal(pictures({ says: "Tax rules", wrong: true, who: who(1), icon: { path: "x.svg", color: "#fff" } }), 1);
});

test("it's there only while the section is folded, and nothing is worked out for an open one", () => {
  const motion = new Motion(),
    t = dress(motion.on(theme(), cx)),
    asked = [],
    draw = (open) => foldedSays(t, "a", () => asked.push(open) && [{ says: "The banner" }], { open, room: 400 });
  assert.equal(draw(true), null);
  assert.deepEqual(asked, []);
  assert.equal(text(draw(false)), "The banner");
  motion.fold("rows-a", true, cx);
  assert.equal(style(draw(true), "opacity"), 1, "it fades from there as the rows come");
});

test("as it opens it fades just as it stood, whatever the open heading has, and gives way to a button that comes there", () => {
  const motion = new Motion(),
    t = dress(motion.on(theme(), cx)),
    asks = [{ says: "The banner asks customers", needs: true }],
    draw = (more, rows = asks) =>
      foldedSays(t, "a", () => rows, { open: false, room: 120, right: 28, dot: false, ...more }),
    looks = (el) => [
      text(el),
      style(el, "right"),
      style(find(el, "says-a-words"), "max_w"),
      findAll(el, (n) => style(n, "bg") === t.needs).length,
    ],
    was = looks(draw());
  motion.fold("rows-a", true, cx);
  assert.deepEqual(looks(draw({ open: true, room: 400, right: 8, dot: true }, [{ says: "Another" }])), was);
  assert.equal(draw({ open: true, gives: true }), null);
  const none = new Motion(),
    bare = dress(none.on(theme(), cx));
  foldedSays(bare, "a", () => asks, { open: false, room: 40 });
  none.fold("rows-a", true, cx);
  assert.equal(
    foldedSays(bare, "a", () => asks, { open: true, room: 400 }),
    null,
    "what had no room says nothing on its way out",
  );
});
