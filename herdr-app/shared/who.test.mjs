// Tests for who.js, and for a session's name in plain words (titles.js and hq.js). Run: node --test herdr-app/shared/who.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { host, loadMod } from "../test/fake-host.mjs";

const { WORN } = await loadMod("../shared/worn.js"),
  { plainly } = await loadMod("../shared/titles.js"),
  { called, toldAs } = await loadMod("../shared/hq.js"),
  { besides, dressedAs, namesOf, putFirst, wearsAt, whoIs, wornIn } = await loadMod("../shared/who.js"),
  agent = { name: "Claude Code", key: "claude", agent: true },
  here = (...terminals) => {
    host.state.terminals = terminals.map((k) => ({ state: "live", program: agent, labels: {}, ...k }));
  };

test("a name for commands reads as words, and one somebody wrote stays as it is", () => {
  for (const [name, says] of [
    ["calm-antivirus", "Calm antivirus"],
    ["loading", "Loading"],
    ["fix-ci-on-github", "Fix CI on GitHub"],
    ["ui-polish", "UI polish"],
    ["pc-card", "PC card"],
    ["ios-from-pc", "iOS from PC"],
    ["window-on-mac", "Window on Mac"],
    ["ios-share-sheet", "iOS share sheet"],
    ["invoice-export-2", "Invoice export 2"],
    ["Fix the year in the footer", "Fix the year in the footer"],
    ["abc-123", "abc-123"],
    ["abc-123-nav", "abc-123-nav"],
    ["ABC-123", "ABC-123"],
    ["t16", "t16"],
    ["my_app", "my_app"],
    ["feat/nav", "feat/nav"],
    ["", ""],
    [null, null],
  ])
    assert.equal(plainly(name), says);
  assert.equal(plainly(plainly("calm-antivirus")), "Calm antivirus");
});

test("HQ stays HQ, a folder keeps its own spelling, and what goes to an agent has the name it knows", () => {
  here({ address: "t1", name: "calm-antivirus" }, { address: "t2", title: "", cwd: "/x/my-app" });
  assert.equal(called("calm-antivirus", "t1"), "Calm antivirus");
  assert.equal(called("my-app", "t2"), "my-app", "one with no name goes by its folder's");
  assert.equal(called("hq"), "HQ");
  assert.equal(toldAs("calm-antivirus", "t1"), "calm-antivirus");
  assert.equal(toldAs("hq"), "HQ");
});

test("the task comes first with who it is quiet beside it, and the switch turns that round", () => {
  here({ address: "t1", name: "calm-antivirus" }, { address: "t2", name: "nav" });
  host.state.shared = { [WORN]: { t1: "scarf" } };
  assert.equal(whoIs("t1"), "Heron");
  assert.deepEqual(namesOf("calm-antivirus", "t1"), { lead: "Calm antivirus", quiet: "Heron", isTurned: false });
  assert.deepEqual(namesOf("nav", "t2"), { lead: "Nav", quiet: null, isTurned: false });
  assert.deepEqual([besides("Heron", null), besides(null, null)], ["Heron", ""]);
  putFirst(true);
  assert.deepEqual(namesOf("calm-antivirus", "t1"), { lead: "Heron", quiet: "Calm antivirus", isTurned: true });
  assert.equal(namesOf("nav", "t2").lead, "Nav", "one that's nobody has its task there");
  putFirst(false);
  assert.equal(namesOf("calm-antivirus", "t1").lead, "Calm antivirus");
});

test("HQ has its cap and no character's name, also when it was somebody before it said it's HQ", () => {
  here({ address: "t1", name: "hq", labels: { "tc.agent": "hq" } });
  host.state.shared = { [WORN]: { t1: "flower" } };
  assert.equal(whoIs("t1"), null);
  assert.equal(wearsAt("t1"), "cap");
  assert.deepEqual(dressedAs(agent, "t1"), { ...agent, wears: "cap" });
  assert.deepEqual(namesOf("hq", "t1"), { lead: "HQ", quiet: null, isTurned: false });
});

test("only HQ has the cap: not a session that's called that, nor one that was HQ, nor one nobody is", () => {
  here({ address: "t1", name: "hq" }, { address: "t2", name: "hq", labels: { "tc.agent": "hq-retired" } });
  host.state.shared = {};
  for (const address of ["t1", "t2", "gone", null]) {
    assert.equal(wearsAt(address), null, address);
    assert.equal(dressedAs(agent, address), agent);
  }
});

test("what's past has the plain icon, as anyone's task there is over, and HQ's has its cap", () => {
  assert.equal(wornIn(agent, "calm-antivirus"), agent);
  assert.deepEqual(wornIn(agent, "hq"), { ...agent, wears: "cap" });
  assert.equal(wornIn(null, "hq"), null, "none for one whose program isn't known");
  assert.equal(wornIn(agent, null), agent);
});

test("a name you gave a tab leads it either way round, with who's in it beside that", () => {
  here({ address: "t1", name: "calm-antivirus" });
  host.state.shared = { [WORN]: { t1: "scarf" } };
  putFirst(true);
  assert.deepEqual(namesOf("release", "t1", true), { lead: "release", quiet: "Heron", isTurned: false });
  putFirst(false);
});
