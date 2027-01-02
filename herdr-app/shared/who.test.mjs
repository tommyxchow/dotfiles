// Tests for who.js, and for a session's name in plain words (titles.js and session-name.js). Run: node --test herdr-app/shared/who.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { host, loadMod } from "../test/fake-host.mjs";

const { WHICH_ANIMAL, breedOf } = await loadMod("../shared/agent-animals.js"),
  { plainly } = await loadMod("../shared/titles.js"),
  { called, toldAs } = await loadMod("../shared/session-name.js"),
  { besides, breedAt, withAnimal, namesOf, putFirst, animalAt, whoIs, withPastAnimal } =
    await loadMod("../shared/who.js"),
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
    ["san-francisco-on-the-bay", "San Francisco on the bay"],
    ["draw-san-francisco", "Draw San Francisco"],
    ["faster-home-presses", "Faster Home presses"],
    ["reopen-docs-tab", "Reopen Docs tab"],
    ["fix-herdr-on-windows", "Fix Herdr on Windows"],
    ["github-pr-on-linux", "GitHub PR on Linux"],
    ["find-home-folder", "Find home folder"],
    ["save-older-docs", "Save older docs"],
    ["close-idle-windows", "Close idle windows"],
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
  host.state.shared = { [WHICH_ANIMAL]: { t1: "wolf" } };
  assert.equal(whoIs("t1"), "Wolf");
  assert.deepEqual(namesOf("calm-antivirus", "t1"), { lead: "Calm antivirus", quiet: "Wolf", isTurned: false });
  assert.deepEqual(namesOf("nav", "t2"), { lead: "Nav", quiet: null, isTurned: false });
  assert.deepEqual([besides("Wolf", null), besides(null, null)], ["Wolf", ""]);
  putFirst(true);
  assert.deepEqual(namesOf("calm-antivirus", "t1"), { lead: "Wolf", quiet: "Calm antivirus", isTurned: true });
  assert.equal(namesOf("nav", "t2").lead, "Nav", "one that's nobody has its task there");
  putFirst(false);
  assert.equal(namesOf("calm-antivirus", "t1").lead, "Calm antivirus");
});

test("one the sidebar wrote down before the animals has its animal at once", () => {
  here({ address: "t1", name: "calm-antivirus" });
  host.state.shared = { [WHICH_ANIMAL]: { t1: "scarf" } };
  assert.equal(whoIs("t1"), "Wolf");
  assert.equal(withAnimal(agent, "t1").animal, "wolf");
});

test("a dog is Dog in every list and says its breed on its card, and one written down as a dog long ago has a coat too", () => {
  here({ address: "t1", name: "calm-antivirus" });
  host.state.shared = { [WHICH_ANIMAL]: { t1: "headphones" } };
  assert.equal(whoIs("t1"), "Dog");
  assert.match(breedAt("t1"), /^(Golden retriever|American Eskimo|Border collie)$/);
  assert.equal(breedAt("t1"), breedOf(animalAt("t1")));
  assert.equal(breedAt("gone"), null);
});

test("HQ is a dragon and has no character's name, also when it was somebody before it said it's HQ", () => {
  here({ address: "t1", name: "hq", labels: { "tc.agent": "hq" } });
  host.state.shared = { [WHICH_ANIMAL]: { t1: "lion" } };
  assert.equal(whoIs("t1"), null);
  assert.equal(animalAt("t1"), "dragon");
  assert.deepEqual(withAnimal(agent, "t1"), { ...agent, animal: "dragon" });
  assert.deepEqual(namesOf("hq", "t1"), { lead: "HQ", quiet: null, isTurned: false });
});

test("only HQ is the dragon: not a session that's called that, nor one that was HQ, nor one nobody is", () => {
  here({ address: "t1", name: "hq" }, { address: "t2", name: "hq", labels: { "tc.agent": "hq-retired" } });
  host.state.shared = {};
  for (const address of ["t1", "t2", "gone", null]) {
    assert.equal(animalAt(address), null, address);
    assert.equal(withAnimal(agent, address), agent);
  }
});

test("what's past has the plain icon, as anyone's task there is over, and HQ's is its dragon", () => {
  assert.equal(withPastAnimal(agent, "calm-antivirus"), agent);
  assert.deepEqual(withPastAnimal(agent, "hq"), { ...agent, animal: "dragon" });
  assert.equal(withPastAnimal(null, "hq"), null, "none for one whose program isn't known");
  assert.equal(withPastAnimal(agent, null), agent);
});

test("a name you gave a tab leads it either way round, with who's in it beside that", () => {
  here({ address: "t1", name: "calm-antivirus" });
  host.state.shared = { [WHICH_ANIMAL]: { t1: "wolf" } };
  putFirst(true);
  assert.deepEqual(namesOf("release", "t1", true), { lead: "release", quiet: "Wolf", isTurned: false });
  putFirst(false);
});

test("a program we have no icon for has its animal wherever a session is named, and the room it takes is counted", async () => {
  const { pieces } = await loadMod("../shared/session-line.js"),
    { worthOf } = await loadMod("../shared/folded-says.js"),
    { SessionPicker } = await loadMod("../shared/session-picker.js"),
    { AgentList } = await loadMod("tc-side/agents.js"),
    program = { name: "Newcomer", key: "newcomer", agent: true };
  here({ address: "t1", name: "tax-rules", program }, { address: "t2", name: "nobody", program });
  host.state.shared = { [WHICH_ANIMAL]: { t1: "lion" } };
  const app = withAnimal(program, "t1");
  assert.deepEqual(
    pieces("Tax rules is done", [{ name: "Tax rules", app }]).map((one) => one.text),
    ["Tax rules", " is done"],
  );
  assert.ok(worthOf([{ says: "Tax rules", needs: true, who: { program, address: "t1" } }]).who);
  assert.equal(worthOf([{ says: "Tax rules", needs: true, who: { program, address: "t2" } }]).who, null);
  const px = (app) =>
    SessionPicker.prototype.px.call({ shown: () => ({ session: { app }, name: "Tax rules" }) }, [], null, {});
  assert.equal(px(app), px({ ...program, icon: "x.svg" }));
  const indent = (address) => AgentList.prototype.roomIn.call({ width: 300 }, { address, program }).indent;
  assert.ok(indent("t1") > 0);
  assert.equal(indent("t2"), 0);
});
