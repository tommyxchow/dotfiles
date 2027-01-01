// That the phone's status leads with what needs Tommy, keeps its lines short, and never claims a step nobody knows.
// Run: node --test plugins/tc/skills/hq/phone-status.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { doing, fit, told } from "./phone-status.mjs";

const NOW = new Date(2027, 0, 5, 21, 0).getTime(),
  MIN = 60_000,
  agent = (goal, more) => ({ goal, status: "working", began: NOW - 65 * MIN, ...more });
const all = (more) => told({ needs: [], agents: [], cloud: [], own: [], schedule: { lines: [] }, now: NOW, ...more });

test("what needs you leads, from questions, prompts and the cloud alike, and is under nothing else", () => {
  const said = all({
    needs: ["7. Keep the nav?"],
    agents: [agent("Search finds accents"), agent("The nav is calm", { status: "blocked" })],
    cloud: [{ goal: "Totals add up", state: "needs", url: "https://claude.ai/code/x", began: NOW }],
  });
  assert.match(
    said,
    /^\*\*Needs you, 3\*\*\n- 7\. Keep the nav\?\n- The nav is calm: at a prompt on the computer\n- Totals add up: asks you something https:\/\/claude\.ai\/code\/x\n\n\*\*Agents, 1\*\*\n- Search finds accents: step not known, 1h 5m\n/,
  );
  assert.match(all({}), /^\*\*Nothing needs you\.\*\*\n\nAs of 9:00pm\.$/);
});

test("a session of his own that waits or failed needs him, one that finished is listed, and only the name is cut", () => {
  const his = { who: `"${"A long name that goes on ".repeat(3)}"`, place: "in ~/.herdr/worktrees/shop/nav-flicker" },
    own = [
      { ...his, state: "needs", says: "needs Tommy" },
      { who: '"no name" (t3)', place: "outside the code folders", state: "failed", says: "stopped on an error" },
      { ...his, state: "rests", says: "finished" },
      { who: "The computer work", state: "away", says: "can't be reached" },
    ];
  assert.match(
    all({ own }),
    /^\*\*Needs you, 2\*\*\n- "A long name.*…" in nav-flicker: at a prompt on the computer\n- "no name" \(t3\) outside the code folders: stopped on an error\n\n\*\*Started by you\*\*\n- "A long name.*…" in nav-flicker: finished\n- The computer work: can't be reached\n\nAs of/,
  );
});

test("a step is told only when something says so", () => {
  assert.equal(doing({ status: "working" }), "step not known");
  assert.equal(doing({ status: "working", step: "plan" }), "step not known");
  assert.equal(doing({ status: "working", step: "plan", edited: true }), "building");
  assert.equal(doing({ status: "working", step: "plan,build,review", edited: true }), "in review");
  assert.equal(doing({ status: "idle", step: "plan,build" }), "resting");
  assert.equal(doing({ status: null }), "starting");
});

test("long goals are cut where they still say something", () => {
  assert.equal(fit("Short.", 42), "Short.");
  assert.equal(fit("What you type is never lost, doubled or changed, in any box", 42), "What you type is never lost");
  assert.equal(
    fit("Steps that keep repeating become one easy step for the crew", 42),
    "Steps that keep repeating become one easy…",
  );
  const said = all({
    agents: [agent("word ".repeat(40))],
    schedule: { lines: [{ name: "a", says: "word ".repeat(40), part: "today" }] },
  });
  for (const line of said.split("\n")) assert.ok(line.length <= 75, line);
});

test("what's next is the order's first few and today's times, without what only HQ has to know", () => {
  const work = (name, more) => ({ name, says: `Work ${name}`, part: "tonight", ...more }),
    lines = [
      work("a", { started: NOW }),
      work("b", { part: "today", waits: { on: "you", says: "say go" } }),
      ...["c", "d", "e", "f"].map((name) => work(name)),
      work("g", { part: "later" }),
      { name: "mac", says: "The Mac checks run", at: NOW + 6 * 60 * MIN },
      { name: "pace", says: "Note the pace", at: NOW + 60 * MIN, own: true },
      { name: "far", says: "A plan ends", at: NOW + 72 * 60 * MIN },
    ];
  const said = all({ schedule: { lines } });
  assert.match(
    said,
    /\*\*Next\*\*\n- Work b: waits on you: say go\n- Work c: tonight\n- Work d: tonight\n- Work e: tonight\n- and 1 more\n- The Mac checks run: Wednesday 3:00am\n\n/,
  );
  assert.doesNotMatch(said, /Work a|Work g|pace|plan ends/);
});

test("what couldn't be read is said, never shown as none", () => {
  assert.match(all({ missing: ["the cloud"] }), /I couldn't read the cloud, so that may be missing\./);
});
