import { test } from "node:test";
import assert from "node:assert/strict";
import { pullsOf, stageSays, stagesOf } from "./stages.js";

const URL = "https://github.com/me/app/pull/41",
  PATH = "/docs/abc-12/plan.md",
  OTHER = "/docs/abc-13/plan.md";
const pull = (url = URL, more = {}) => ({ number: 41, url, state: "open", also: [], ...more }),
  lines = { state: "lines", also: [] };

// Everything one sidebar knows, as { on, says }: the rows of the sessions on each doc, and how each pull request is known to stand.
function docs() {
  let pulls = new Map();
  return (on, says = {}) => {
    const works = on.map(([path, row]) => ({ path, row })),
      was = pulls;
    pulls = pullsOf(pulls, works, (url) => says[url] ?? null);
    assert.equal(
      pullsOf(pulls, works, (url) => says[url] ?? null),
      pulls,
      "looked at again with nothing new, nothing changes",
    );
    return { stages: stagesOf(pulls, works), changed: pulls !== was };
  };
}

test("a doc's stage goes with its work, from the first lines to the merge, and stays once its session has closed", () => {
  const look = docs(),
    stage = (row, says) => stageSays(look(row ? [[PATH, row]] : [], says && { [URL]: says }).stages[PATH]);
  assert.equal(stage(null), null);
  assert.equal(stage(lines), "Building");
  assert.equal(stage(pull(), "testing"), "In testing");
  assert.equal(stage(pull(URL, { also: [lines] }), "testing"), "In testing", "with a fix under way");
  assert.equal(stage(pull(), "review"), "In review");
  assert.equal(stage(null, "review"), "In review", "its session has closed");
  assert.equal(stage(null), "In review", "GitHub hasn't been read yet, or shows it no more");
  assert.equal(stage(null, "closed"), null);
  assert.equal(stage(null, "review"), "In review", "opened again");
  assert.equal(stage(null, "merged"), "Merged");
  assert.equal(stage(null), "Merged", "also once nobody tells of it any more");
  assert.equal(stage(pull()), "Merged", "with its session still there");
  assert.equal(stage(lines), "Building", "the next piece of work on the same doc");
  assert.equal(look([[PATH, pull(`${URL}2`)]], { [`${URL}2`]: "testing" }).stages[PATH], "testing", "and its own");
});

test("a doc never gets another's pull request, also when its session goes on to it from that branch", () => {
  const look = docs();
  look([[PATH, pull()]], { [URL]: "review" });
  assert.deepEqual(look([[OTHER, pull()]], { [URL]: "review" }).stages, { [PATH]: "review" });
  assert.deepEqual(look([], { [URL]: "merged" }).stages, { [PATH]: "merged" });
});

test("two sessions on one doc don't change it back and forth, and the second's shows once the first is over", () => {
  const look = docs(),
    two = `${URL}2`,
    says = { [URL]: "review", [two]: "testing" },
    both = [
      [PATH, pull()],
      [PATH, pull(two)],
    ];
  assert.deepEqual(look(both, says).stages, { [PATH]: "review" });
  assert.equal(look(both.toReversed(), says).changed, false);
  assert.deepEqual(look(both, { ...says, [URL]: "merged" }).stages, { [PATH]: "testing" });
  assert.equal(look(both, { ...says, [URL]: "merged" }).changed, false);
  assert.deepEqual(look(both, { [URL]: "merged", [two]: "merged" }).stages, { [PATH]: "merged" });
});

test("lines in another folder don't take a doc's work back to being built while its pull request is open", () => {
  const look = docs();
  const on = [
    [PATH, pull()],
    [PATH, lines],
  ];
  assert.deepEqual(look(on, { [URL]: "review" }).stages, { [PATH]: "review" });
  assert.deepEqual(look(on.slice(1), { [URL]: "merged" }).stages, { [PATH]: "building" });
});

test("what's kept has an end", () => {
  const works = Array.from({ length: 500 }, (_, i) => ({ path: `/${i}.md`, row: pull(`${URL}${i}`) })),
    pulls = pullsOf(new Map(), works, () => "review");
  assert.equal(pulls.size, 400);
  assert.ok(pulls.has("/499.md") && !pulls.has("/0.md"));
});
