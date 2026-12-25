import { test } from "node:test";
import assert from "node:assert/strict";
import { div } from "../test/fake-modules/gpui-kit.mjs";
import { findAll, loadMod, style, text } from "../test/fake-host.mjs";

const { textPx } = await loadMod("../shared/lines.js"),
  { cutAt, tabName } = await loadMod("../shared/tab-name.js");

const whole = ({ head, fades }) => head + fades.join("");

test("a name that fits is drawn as it is, and a longer one goes out over its last letters with no dots", () => {
  assert.deepEqual(cutAt("Getting around Herdr", 220, 13), { head: "Getting around Herdr", fades: [] });
  const title = "Changes panel: the four diff bugs a user would hit",
    parts = cutAt(title, 120, 13);
  assert.ok(title.startsWith(whole(parts)));
  assert.equal(parts.fades.length, 3);
  const el = tabName(div(), title, 120, 13),
    faint = findAll(el, (n) => style(n, "opacity") !== undefined).map((n) => style(n, "opacity"));
  assert.ok(faint.length === 3 && faint.every((now, i) => i === 0 || now < faint[i - 1]), "each fainter than the last");
  assert.ok(!/…|\.\.\./.test(text(el)));
});

test("beside one that starts the same, a name says where they part, and beside others it doesn't", () => {
  const said = (name, names) => text(tabName(div(), name, 110, 13, { names })).replaceAll("\u00a0", " "),
    [one, two] = ["checkout-redirect-loop-review", "checkout-redirect-loop-deploy"];
  assert.match(said(one, [one, two]), /^chec.*….*review$/);
  assert.match(said(two, [one, two]), /^chec.*….*deploy$/);
  for (const names of [[one], [one, "nav-flicker"], undefined]) assert.ok(!said(one, names).includes("…"));
  const [four, logic] = [
    "Changes panel: the four diff bugs a user would hit",
    "Changes panel: the diff logic's unstated rules",
  ];
  assert.match(said(four, [four, logic]), /^Cha.*…four/);
  assert.match(said(logic, [four, logic]), /^Cha.*…diff/);
  assert.match(
    said("checkout-redirect-loop", ["checkout-redirect-loop", one]),
    /^chec.*….*loop$/,
    "one that's the other's start",
  );
  assert.equal(said("hq-2", ["hq-2", "hq-22"]), "hq-2");
});

test("names that part inside a word show the letters where they do", () => {
  const said = (name, other) => text(tabName(div(), name, 90, 13, { names: [name, other] })).replaceAll("\u00a0", " ");
  for (const [one, two, end] of [
    ["test_checkout_redirect_a", "test_checkout_redirect_b", /^test.*….*_a$/],
    ["testcheckoutredirecta", "testcheckoutredirectb", /^test.*….*ta$/],
    ["Reviewing the implementation", "Reviewing the implementing", /^Rev.*…/],
    ["検索ページの表示速度を直す", "検索ページの表示速度を測る", /^検.*….*直す$/],
  ]) {
    assert.match(said(one, two), end);
    assert.notEqual(said(one, two), said(two, one));
  }
});

test("what's drawn fits its room, down to none, and an emoji or an accent is never cut in half", () => {
  const names = [
    "A calmer row over an open doc",
    "one-long-name-for-a-session",
    "🧑‍💻👍🏽 work",
    "e\u0301a\u0301o\u0301u\u0301i\u0301 e\u0301a\u0301o\u0301",
    "",
  ];
  for (const name of names)
    for (let room = 0; room < 90; room += 3)
      for (const parts of [null, 0, 4])
        assert.ok(
          textPx(whole(cutAt(name, room, 13, parts)), 13) * (/\s/.test(name) ? 0.957 : 0.985) <= room + 1 || !name,
        );
  for (const room of [24, 30, 50]) assert.ok(["", "🧑‍💻", "🧑‍💻👍🏽", "🧑‍💻👍🏽 "].includes(whole(cutAt("🧑‍💻👍🏽 work", room, 13))));
  assert.ok(whole(cutAt("🧑‍💻👍🏽 work", 50, 13)), "one fits there");
  assert.ok(["", "🇺🇸"].includes(whole(cutAt("🇺🇸🇨🇦🇫🇷 launch", 24, 13))));
  for (const letter of cutAt("e\u0301a\u0301o\u0301u\u0301i\u0301 e\u0301a\u0301o\u0301", 40, 13).fades)
    assert.ok(letter === " " || letter.length === 2);
});

test("a name takes the same shape at rest and under the pointer, where it has less room", () => {
  const said = (room) =>
    text(tabName(div(), "tab-shape-critic", room, 13, { names: ["tab-shape-critic", "tab-shape-review"], least: 69 }));
  assert.match(said(87), /^tab.*….*critic$/);
  assert.match(said(69), /^t.*….*critic$|^t.*…crit/);
  assert.equal(said(200), "tab-shape-critic");
});
