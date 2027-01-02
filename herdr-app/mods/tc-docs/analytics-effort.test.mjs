// Where the usage went by lane, on Analytics (analytics-effort.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";

const { effortIn, effortSays, namesOver, widthsOf } = await loadMod("tc-docs/analytics-effort.js");

const one = (name, dollars, before = null, shipped = 0) => ({ name, dollars, before, shipped });
const USED = {
  projects: [
    one("dotfiles", 50, 20, 9),
    one("shop", 20, 30, 3),
    one("billing", 10, 30),
    one("", 5, 10),
    one("old", 0, 5),
  ],
  hq: { dollars: 15, before: 5 },
};
const week = (usage = {}) => ({ days: Array.from({ length: 7 }), usage });
const reset = (own = {}) =>
  host.reset({ shared: { "tc.projects": { active: [], of: {}, names: {}, spaces: {}, own } } });

test("every project counts in its lane, what has none in Everyday, and HQ by itself", () => {
  reset();
  const its = effortIn({ effort: USED });
  assert.equal(its.all, 100);
  assert.deepEqual(
    its.lanes.map(({ name, share, was, shipped, inside }) => [name, share, was, shipped, inside.map((it) => it.name)]),
    [
      ["Setup", 0.5, 0.2, 9, []],
      ["Projects", 0.3, 0.65, 3, ["shop", "billing"]],
      ["Everyday", 0.05, 0.1, 0, []],
      ["HQ", 0.15, 0.05, 0, []],
    ],
  );
  reset({ Work: ["billing"] });
  assert.deepEqual(
    effortIn({ effort: USED }).lanes.map(({ name, dollars }) => [name, dollars]),
    [
      ["Setup", 50],
      ["Projects", 20],
      ["Work", 10],
      ["Everyday", 5],
      ["HQ", 15],
    ],
    "by this computer's own lists too",
  );
});

test("with all of it in one lane, or from before these were kept, the days stay", () => {
  reset();
  assert.equal(effortIn({ effort: { projects: [one("shop", 5, 1), one("billing", 5, 1)], hq: null } }), null);
  assert.equal(effortIn({ parts: [] }), null);
  assert.equal(effortIn({ effort: { projects: [one("shop", 0, 1), one("", 0, 1)], hq: null } }), null);
});

test("the answer names the biggest lane, held against the days before where that's known", () => {
  reset();
  const says = (projects, usage) => effortSays(effortIn({ effort: { projects, hq: null } }), week(usage));
  const line = (words) => `$100 at API prices, 60% of it on Setup${words}.`;
  assert.equal(says([one("dotfiles", 60, 20), one("shop", 40, 80)]), line(", up from 20% in the 7 days before"));
  assert.equal(says([one("dotfiles", 60, 80), one("shop", 40, 20)]), line(", down from 80% in the 7 days before"));
  assert.equal(says([one("dotfiles", 60, 58), one("shop", 40, 42)]), line(", about as in the 7 days before"));
  assert.equal(says([one("dotfiles", 60), one("shop", 40)]), line(""));
  assert.match(says([one("dotfiles", 60), one("shop", 40)], { unpriced: true }), /no known price/);
});

test("the parts fill the bar, and a name stands over one only where it has room", () => {
  const widths = widthsOf([0.6, 0.395, 0.0005, 0, 0.0045], 500);
  assert.equal(widths.reduce((all, n) => all + n, 0) + 3 * 2, 500);
  assert.deepEqual([widths[2], widths[3]], [2, 0]);
  assert.deepEqual(namesOver([300, 100, 60, 34], [60, 90, 70, 80], 500), [0, 302, null, 420]);
  assert.deepEqual(namesOver([400, 98], [60, 90], 500), [0, 402]);
  assert.deepEqual(namesOver([494, 2, 2], [60, 90, 70], 502), [0, null, 432]);
  assert.deepEqual(namesOver([90, 6], [60, 70], 98), [0, null], "none runs into another");
});
