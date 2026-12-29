import { test } from "node:test";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { div } from "../test/fake-modules/gpui-kit.mjs";
import { find, host, loadMod } from "../test/fake-host.mjs";
import { linesOf, nameSeen } from "../test/name-seen.mjs";

const { textPx } = await loadMod("../shared/lines.js"),
  { cutAt, namePx, tabName } = await loadMod("../shared/tab-name.js");

const whole = ({ head, fades }) => head + fades.join("");

test("a measured tab keeps its width when the app font's letter widths arrive a draw later", async (t) => {
  host.reset({ settings: { zoom: 1 } });
  const table =
    "data:text/javascript," +
    encodeURIComponent(`
    let em = 0.6;
    export const change = width => em = width;
    export const textEm = word => word.length * em;
  `);
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "./lines.js" && context.parentURL?.endsWith("tab-name.js?late"))
        return { url: table, shortCircuit: true };
      return next(specifier, context);
    },
  });
  t.after(() => hook.deregister());
  const { change } = await import(table),
    { TabNames, namePx } = await import("./tab-name.js?late"),
    labels = new TabNames(),
    name = "Checkout",
    probe = labels.measure(div(), "tab", name, (el) => el);
  find(probe, "measure-tab").handlers.on_size_change({ width: 74 }, { notify() {} });
  for (const em of [0.6, 0.48, 0.72]) {
    change(em);
    assert.equal(namePx(name, labels.size("tab", name)), 75);
  }
});

test("a long name ends in dots at rest and fades only beside the ×", () => {
  const short = "Getting around Herdr";
  assert.deepEqual(cutAt(short, 220, 13), { all: short, head: short, fades: [] });
  const title = "Changes panel: the four diff bugs a user would hit",
    parts = cutAt(title, 120, 13);
  assert.ok(title.startsWith(whole(parts)));
  assert.equal(parts.fades.length, 3);
  const rest = tabName(div(), title, 138, 13, { least: 120 });
  assert.match(nameSeen(rest), /^Changes.*…$/);
  assert.deepEqual(linesOf(rest), [{ line: nameSeen(rest), opacity: 1 }]);
  const el = tabName(div(), title, 120, 13, { most: 138 }),
    strong = linesOf(el).map(({ opacity }) => opacity);
  assert.equal(strong[0], 1);
  assert.ok(
    strong.length === 4 && strong.every((now, i) => i === 0 || now < strong[i - 1]),
    "each fainter than the last",
  );
  assert.ok(!/…|\.\.\./.test(nameSeen(el)));
});

test("beside one that starts the same, a name says where they part, and beside others it doesn't", () => {
  const said = (name, names) => nameSeen(tabName(div(), name, 110, 13, { names })),
    [one, two] = ["checkout-redirect-loop-review", "checkout-redirect-loop-deploy"];
  assert.match(said(one, [one, two]), /^chec.*….*review$/);
  assert.match(said(two, [one, two]), /^chec.*….*deploy$/);
  for (const names of [[one], [one, "nav-flicker"], undefined]) assert.match(said(one, names), /^checkout-[^…]*…$/);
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
  const said = (name, other) => nameSeen(tabName(div(), name, 90, 13, { names: [name, other] }));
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

// How a name is drawn at rest, in 87px, and under the pointer, where its × takes 18 of them.
const both = (name, names, most = 87) =>
  [most, most - 18].map((room) => tabName(div(), name, room, 13, { names, least: most - 18, most }));

test("no letter moves as the × comes: each is drawn in the same line, at rest and under the pointer", () => {
  for (const [name, ...others] of [
    ["Getting the listing filters still while typing"],
    ["checkout-redirect-loop-review", "checkout-redirect-loop-deploy"],
    ["Changes panel: the four diff bugs a user would hit", "Changes panel: the diff logic's unstated rules"],
    ["test_checkout_redirect_a", "test_checkout_redirect_b"],
    ["検索ページの表示速度を直す", "検索ページの表示速度を測る"],
    ["tab-shape-critic", "tab-shape-review"],
  ])
    for (let most = 40; most < 240; most += 3) {
      const [rest, over] = both(name, [name, ...others], most),
        lines = [rest, over].flatMap((el) => linesOf(el).map(({ line }) => line.replace(/…$/, "")));
      const whole = lines.reduce((one, line) => (line.length > one.length ? line : one));
      assert.ok(
        lines.every((line) => whole.startsWith(line)),
        `${name} in ${most}: ${lines.join(" | ")}`,
      );
      assert.ok(
        nameSeen(rest).startsWith(nameSeen(over)),
        `${name} at ${most}: ${nameSeen(rest)} to ${nameSeen(over)}`,
      );
    }
});

test("one that skips its middle does so at rest as under the pointer, and one that's whole at rest only fades there", () => {
  const names = ["tab-shape-critic", "tab-shape-review"],
    [rest, over] = both(names[0], names).map(nameSeen);
  assert.match(rest, /^t.*….*critic$|^t.*…crit/);
  assert.ok(rest.startsWith(over));
  const [whole, faded] = both(names[0], names, 110).map(nameSeen);
  assert.equal(whole, names[0]);
  assert.ok(faded !== whole && whole.startsWith(faded), faded);
});

test("a name whose room is short by what adding up is off by is still whole", () => {
  for (const name of ["Home", "Agents", "Analytics", "Sort orders by date"]) {
    const room = namePx(name, 13);
    assert.equal(cutAt(name, room - 0.01, 13).head, name);
    assert.notEqual(cutAt(name, room - 1, 13).head, name);
  }
});
