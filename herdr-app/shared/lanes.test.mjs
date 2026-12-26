// Which lane a thing is in, and how a wrong guess is put right.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LANES, laneIn, lanesFrom, linkedIn, movedTo } from "./lanes.js";

test("a thing's lane comes from its project, and what has none is Everyday", () => {
  const lanes = ["dotfiles", "Dotfiles", "shop", null, "", "Setup"].map((project) => laneIn(project));
  assert.deepEqual(lanes, ["Setup", "Setup", "Projects", "Everyday", "Everyday", "Setup"]);
});

test("no project of Work's is named here, and a computer's own list of them wins over ours", () => {
  assert.deepEqual(LANES.find(({ name }) => name === "Work").projects, []);
  const own = lanesFrom('{ "work": ["Billing", 3], "everyday": ["notes"], "odd": ["shop"] }');
  assert.deepEqual(own, { Work: ["Billing"], Everyday: ["notes"] });
  assert.deepEqual(
    ["billing", "notes", "shop", "dotfiles"].map((project) => laneIn(project, own)),
    ["Work", "Everyday", "Projects", "Setup"],
  );
  assert.equal(laneIn("dotfiles", { Work: ["dotfiles"] }), "Work");
  for (const text of ["", "{", "[]", "null"]) assert.equal(lanesFrom(text), null);
});

test("a project moved to a lane leaves the one it was in, and nothing is kept of one that's where it would be anyway", () => {
  const work = movedTo({}, "billing", "Work");
  assert.deepEqual(work, { Work: ["billing"] });
  assert.deepEqual(movedTo(work, "Billing", "Setup"), { Setup: ["Billing"] });
  assert.deepEqual(movedTo(work, "billing", "Projects"), {});
  assert.deepEqual(movedTo({}, "dotfiles", "Projects"), { Projects: ["dotfiles"] });
});

test("what else is in the file stays as it was written, and a lane that's there twice is one", () => {
  const said = { Work: ["billing", 3], Client: ["acme"], _why: "mine", work: ["r1"], Setup: ["old"] };
  assert.deepEqual(lanesFrom(JSON.stringify(said)), { Work: ["billing", "r1"], Setup: ["old"] });
  assert.deepEqual(movedTo(said, "shop", "Work"), { ...said, Work: ["billing", 3, "shop"] });
  assert.deepEqual(movedTo(said, "R1", "Setup"), {
    Work: ["billing", 3],
    Client: ["acme"],
    _why: "mine",
    Setup: ["old", "R1"],
  });
  assert.equal(
    lanesFrom('{ "Everyday": "notes" }'),
    null,
    "a lane with no list is a slip, and nothing is written over it",
  );
});

test("a request is known by the one repo its links go to, or by the part of Herdr it changes", () => {
  const to = (...repos) => repos.map((repo) => `https://github.com/me/${repo}/commit/1a2b3c`);
  assert.equal(linkedIn({ links: ["C:/docs/a.md", ...to("shop", "Shop")] }), "shop");
  assert.equal(linkedIn({ links: to("shop", "blog"), on: "inbox" }), null);
  assert.equal(linkedIn({ on: "inbox" }), "dotfiles");
  assert.equal(linkedIn({ on: "none" }), null);
  assert.equal(linkedIn({}), null);
});
