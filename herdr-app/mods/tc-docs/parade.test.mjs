// Tests for parade.js. Run: node --test herdr-app/mods/tc-docs/parade.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { findAll, host, loadMod, theme } from "../../test/fake-host.mjs";

const { Parade, bigDay, parade } = await loadMod("tc-docs/parade.js"),
  { shippedOn } = await loadMod("../shared/shipped.js");
const NOON = new Date(2026, 11, 22, 12).getTime(),
  DAY = 86_400_000,
  cx = { timer: { after() {} }, notify() {} };
const day = (back, n) =>
  Array.from({ length: n }, (_, i) => ({
    kind: "shipped",
    at: NOON - back * DAY - i * 1000,
    by: `job-${i % 4}`,
    title: `Change ${i}`,
  }));
const log = (entries, ready = true) => ({ entries, ready, apps: { names: new Map() } });

test("a day's count and whether it's a big one are worked out once, till the log has another list or it's another day", () => {
  let looks = 0;
  const looked = (list) =>
      list.map((entry) => new Proxy(entry, { get: (one, key) => (key === "at" && looks++, one[key]) })),
    entries = looked([...day(0, 24), ...day(1, 16)]);
  const asks = (list, now, n, big) => {
    looks = 0;
    assert.equal(shippedOn(list, now).length, n);
    assert.equal(Boolean(bigDay(list, now)), big);
    return looks;
  };
  assert.ok(asks(entries, NOON, 24, true) > 0);
  assert.equal(asks(entries, NOON + 1000, 24, true), 0, "a draw a moment later goes through nothing");
  assert.ok(asks(entries, NOON + 86_400_000, 0, false) > 0, "tomorrow it's asked again");
  assert.ok(asks(looked([...day(0, 25), ...day(1, 40)]), NOON, 25, false) > 0, "and so it is of a newer log");
});

test("a day is big from twenty on, and only by half again as many as the best of the days before it", () => {
  assert.equal(bigDay([...day(0, 24), ...day(1, 16), ...day(2, 9)], NOON)?.n, 24);
  assert.equal(bigDay([...day(0, 23), ...day(1, 16)], NOON), null);
  assert.equal(bigDay([...day(0, 19), ...day(1, 2)], NOON), null);
  assert.equal(bigDay(day(0, 40), NOON), null, "with no day before it there's nothing to beat");
  assert.equal(
    bigDay([...day(0, 24), ...day(0, 3), ...day(1, 1)], NOON).n,
    24,
    "sessions that closed on one change count once, as in HQ's row",
  );
  assert.deepEqual(
    bigDay([...day(0, 24), ...day(1, 1)], NOON).crew,
    ["job-3", "job-2", "job-1", "job-0"],
    "each session once, the first to ship first",
  );
});

test("it comes once that day, also for a page that's started over, and not while something has gone wrong", () => {
  host.reset({});
  localStorage.removeItem("parade");
  const big = [...day(0, 24), ...day(1, 3)];
  assert.equal(new Parade().look(log(big, false), cx, true, NOON), null, "the log isn't read yet");
  host.state.shared = { "tc.marks": { k1: "wrong" } };
  assert.equal(new Parade().look(log(big), cx, true, NOON), null);
  host.state.shared = {};
  const one = new Parade(),
    other = new Parade();
  assert.equal(one.look(log(big), cx, false, NOON), null, "nobody's looking");
  assert.equal(one.waits, true);
  assert.equal(one.look(log(big), cx, true, NOON).says, "24 shipped, the most in a week");
  assert.equal(one.waits, false);
  assert.equal(other.look(log(big), cx, true, NOON + 1000), null, "another Home that was open all along");
  assert.equal(new Parade().look(log(big), cx, true, NOON + 1000), null);
});

test("each walks as its own harness's character, one that isn't known as Claude's, and one without a character as its icon", () => {
  const icon = (name) => ({ icon: `icons/${name}.svg` }),
    crew = [icon("claude"), icon("opencode"), null, icon("opencode"), icon("codex")];
  const drawn = findAll(
    { children: [parade(theme(), { says: "24 shipped", crew, walks: true }, { width: 900, left: 0 })] },
    (n) => n.kind === "image" || n.kind === "svg",
  ).map((n) => /([\w-]+)\.svg$/.exec(n.arg)[1]);
  const legs = (who) => [`${who}-legs-1`, `${who}-legs-2`];
  assert.deepEqual(
    drawn.sort(),
    [
      ...legs("claude"),
      "claude-body",
      ...legs("opencode"),
      "opencode-carries",
      ...legs("claude"),
      "claude-carries",
      ...legs("opencode"),
      "opencode-body",
      "codex",
    ].sort(),
  );
});

test("HQ flies along, and nobody else is dressed", () => {
  const app = { icon: "icons/claude.svg" },
    its = { ...log([...day(0, 24).map((one, i) => ({ ...one, by: i % 2 ? "hq" : "nav" })), ...day(1, 2)]) };
  its.apps.names = new Map([
    ["hq", app],
    ["nav", app],
  ]);
  localStorage.removeItem("parade");
  const { crew } = new Parade().look(its, cx, true, NOON);
  const worn = findAll(
    { children: [parade(theme(), { says: "24 shipped", crew, walks: true }, { width: 900, left: 0 })] },
    (n) => /wears|animal/.test(n.arg ?? ""),
  );
  assert.deepEqual(
    worn.map(({ arg }) => arg),
    ["mods/tc-docs/animal-dragon-right.svg"],
  );
});
