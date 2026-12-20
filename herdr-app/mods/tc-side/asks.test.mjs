import { test } from "node:test";
import assert from "node:assert/strict";
import { questionsOn, unreadable, archived, outcome, endedSessions, finishedList, shortDay } from "./asks.js";

const HOME = "C:/Users/someone";
const MINUTE = 60000, DAY = 86400000;

// The shapes HQ's board had on 2026-12-19, with made-up work.
const BOARD = `# Board

## Needs you
- 10. nav-menu: menu look (a, pick: B three sections / b: A roomier rows / c: C one list). In the picks doc ~/.claude/plans/Picks 2026-12-19 evening.md; set its verdict to good once answered.
- 9. hq: make \`try.sh\` open its window on a private space (pick a: yes, small worker after the current ones; cause not confirmed).
- 4. docs-looks: serif reading font, on hold. The picture is being redrawn.
- The garden project is parked: 3. is not a question.

## Workers
- 11. nobody: not a question (pick a: no)
`;

test("the board's numbered questions come oldest first, each with who asked, the pick, and the doc it names", () => {
  assert.deepEqual(questionsOn(BOARD, HOME), [
    { number: "4", who: "docs-looks", text: "Serif reading font, on hold", pick: null, options: [], doc: null },
    { number: "9", who: "hq", text: "Make try.sh open its window on a private space", pick: "9a, yes, small worker after the current ones", options: [{ letter: "a", label: "yes, small worker after the current ones", why: "", recommended: true }], doc: null },
    { number: "10", who: "nav-menu", text: "Menu look", pick: "10a, B three sections", options: [["a", "B three sections"], ["b", "A roomier rows"], ["c", "C one list"]].map(([letter, label]) => ({ letter, label, why: "", recommended: letter === "a" })), doc: `${HOME}/.claude/plans/Picks 2026-12-19 evening.md` },
  ]);
});

test("a board with no Needs you section, or no board, has no questions", () => {
  assert.deepEqual(questionsOn("# Board\n\n## Workers\n- 1. a: b\n", HOME), []);
  assert.deepEqual(questionsOn(null, HOME), []);
});

test("a saved report's file name gives the session and when it ended; names without a time are left out", () => {
  const files = ["nav-menu-2026-12-19-140501.md", "nav-menu-2026-12-19-final.md", "notes.md", "fix-2026-12-18-090000.md"];
  assert.deepEqual(archived(files), [
    { name: "nav-menu", at: new Date(2026, 11, 19, 14, 5, 1).getTime(), file: files[0] },
    { name: "fix", at: new Date(2026, 11, 18, 9, 0, 0).getTime(), file: files[3] },
  ]);
});

test("a report's outcome is its first sentence, with the Markdown off", () => {
  assert.equal(outcome("\n**The menu is fixed.** It closed early on version 2.1 of [the app](https://x.test).\n\nMore."), "The menu is fixed.");
  assert.equal(outcome("Version 2.1 is live: [1a2b](https://x.test) is on `main`. Next."), "Version 2.1 is live: 1a2b is on main.");
  assert.equal(outcome(""), null);
});

const session = (address, extra = {}) => ({ address, state: "live", program: { agent: true, name: "Claude Code" }, status: "working", name: address, report: { msg: "Running the tests" }, ...extra });
const read = (k) => ({ name: k.name, say: k.report?.msg, status: k.status });
const none = { live: {}, ended: [] };
const shell = { address: "t9", state: "live", program: { agent: false } };

test("a session that goes away is listed as ended with its last words, once it has been gone a moment", () => {
  const missing = new Map();
  let s = endedSessions(none, [session("t1", { name: "nav-menu" }), shell], 1000, missing, read);
  s = endedSessions(s, [shell], 5000, missing, read);
  assert.deepEqual(s.ended, [], "it may only be a flicker");
  s = endedSessions(s, [shell], 16000, missing, read);
  assert.deepEqual(s.ended, [{ address: "t1", name: "nav-menu", say: "Running the tests", at: 5000, cut: "working" }]);
  assert.deepEqual(s.live, {});
});

test("a session that comes back in time isn't listed, and neither is a program that isn't an agent or a session on another machine", () => {
  const missing = new Map();
  let s = endedSessions(none, [session("t1"), session("vps/t2"), shell], 1000, missing, read);
  s = endedSessions(s, [shell], 5000, missing, read);
  s = endedSessions(s, [session("t1"), shell], 9000, missing, read);
  s = endedSessions(s, [shell], 16000, missing, read);
  assert.deepEqual(s.ended, []);
  assert.deepEqual(Object.keys(s.live), ["t1"]);
});

test("a session that never did anything isn't listed when it closes", () => {
  const missing = new Map();
  let s = endedSessions(none, [session("t1", { status: "idle", report: null }), shell], 1000, missing, read);
  s = endedSessions(s, [shell], 5000, missing, read);
  s = endedSessions(s, [shell], 16000, missing, read);
  assert.deepEqual(s, none);
});

test("a session that ended while Herdr was closed is listed at the time it was last seen", () => {
  const missing = new Map();
  let s = endedSessions({ live: { t1: { name: "nav-menu", say: "Done", worked: true, seen: 1000 } }, ended: [] }, [shell], DAY, missing, read);
  s = endedSessions(s, [shell], DAY + 20000, missing, read);
  assert.deepEqual(s.ended, [{ address: "t1", name: "nav-menu", say: "Done", at: 1000, by: DAY }]);
});

test("before Herdr has any terminals to show, nothing counts as gone", () => {
  const before = { live: { t1: { name: "nav-menu", say: "Done", worked: true, seen: 1000 } }, ended: [] }, missing = new Map();
  endedSessions(before, [], DAY, missing, read);
  assert.equal(endedSessions(before, [], DAY + 60000, missing, read), before);
});

test("the finished list is the newest few of the last week, and a session with a saved report shows once, with the report", () => {
  const now = 30 * DAY;
  const reports = [{ name: "nav-menu", at: now - MINUTE, say: "The menu is fixed." }, { name: "old", at: now - 8 * DAY, say: "Old." }];
  const ended = [
    { address: "t1", name: "nav-menu", say: "Pushing", at: now - 2 * MINUTE },
    ...[3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => ({ address: `t${n}`, name: `s${n}`, say: "x", at: now - n * MINUTE })),
  ];
  const list = finishedList(reports, ended, now);
  assert.deepEqual(list.map((f) => f.name), ["nav-menu", "s3", "s4", "s5", "s6", "s7", "s8", "s9"]);
  assert.equal(list[0].say, "The menu is fixed.");
});

test("a session run again with the same last words is listed once, at its newest", () => {
  const ended = [3, 2, 9].map((n) => ({ address: `t${n}`, name: "demo", say: null, at: 1000 * n }));
  assert.deepEqual(finishedList([], ended, 10000).map((f) => f.at), [9000]);
});

test("a day reads as the time today, the weekday this week, and the date before that", () => {
  const now = new Date(2026, 11, 19, 15, 0).getTime();
  assert.equal(shortDay(new Date(2026, 11, 19, 0, 5).getTime(), now), "12:05am");
  assert.equal(shortDay(new Date(2026, 11, 18, 23, 0).getTime(), now), "Fri");
  assert.equal(shortDay(new Date(2026, 11, 12, 9, 0).getTime(), now), "Dec 12");
});

test("the pick is found wherever the options put it, with its words, and a file it names reads by its name", () => {
  const choices = (says) => questionsOn(`## Needs you\n- 13. fonts: ${says}\n`, HOME)[0].options.map((o) => `${o.letter}${o.recommended ? "*" : ""} ${o.label}`.trim());
  assert.deepEqual(choices("menu (a, pick: three sections / b: one list). See x"), ["a* three sections", "b one list"]);
  assert.deepEqual(choices("save the rule (a: yes / b: no; pick a)"), ["a* yes", "b no"]);
  assert.deepEqual(choices("save the rule (a / b, pick b)"), ["a", "b*"]);
  assert.deepEqual(choices("the rule (pick a: yes, small worker after; cause not confirmed)"), ["a* yes, small worker after"]);
  assert.deepEqual(choices("where (a, pick: in Files / Changes / b: in `Docs` (top))"), ["a* in Files / Changes", "b in Docs (top)"]);
  assert.deepEqual(choices("a font, on hold"), []);
  const ask = (says) => { const [q] = questionsOn(`## Needs you\n- 13. fonts: ${says}\n`, HOME); return [q.text, q.pick]; };
  assert.deepEqual(ask("reading font, on the doc ~/.claude/plans/fonts.md (open in a waiting tab; pick a: Libron alone). Two more are drawn."), ["Reading font, on the doc fonts.md", "13a, Libron alone"]);
  assert.deepEqual(ask("save the rule (a: yes / b: no; pick a)"), ["Save the rule", "13a, yes"]);
  assert.deepEqual(ask("save the rule (a / b, pick b)"), ["Save the rule", "13b"]);
  assert.deepEqual(ask("merge the rule into `~/.claude/CLAUDE.md` (pick a: yes)"), ["Merge the rule into CLAUDE.md", "13a, yes"]);
  assert.deepEqual(ask("delete ~/.claude/plans/old.md and ~/.claude/plans/older.md (pick a: yes)"), ["Delete old.md and older.md", "13a, yes"]);
  assert.deepEqual(ask("the fix (now) (a, pick: use `foo()` here / b: wait)"), ["The fix (now)", "13a, use foo() here"]);
});

// Every look at `terminals`, each at its time, from nothing known.
function looks(...seen) {
  const missing = new Map();
  return seen.reduce((s, [at, terminals]) => endedSessions(s, terminals, at, missing, read), none);
}

test("a session that finished its turn before it closed isn't marked as cut short, and one that closed unseen mid-turn says only that", () => {
  assert.equal(looks([0, [session("t1", { status: "idle" }), shell]], [5000, [shell]], [16000, [shell]]).ended[0].cut, undefined);
  const at = [session("t1"), shell], idle = [session("t1", { status: "idle" }), shell];
  assert.equal(looks([0, at], [5000, idle], [10000, [shell]], [21000, [shell]]).ended[0].cut, undefined, "done seconds before it closed");
  assert.equal(looks([0, [session("t1"), shell]], [DAY, [shell]], [DAY + 16000, [shell]]).ended[0].cut, "unseen");
});

test("a session that runs on unchanged still ends at the time it went, not when it last said something", () => {
  const on = [session("t1"), shell], s = looks([0, on], [3 * MINUTE, on], [3 * MINUTE + 5000, [shell]], [3 * MINUTE + 20000, [shell]]);
  assert.equal(s.ended[0].at, 3 * MINUTE + 5000);
});

test("a session whose report was cleared keeps its last words", () => {
  const s = looks([0, [session("t1"), shell]], [1000, [session("t1", { report: null }), shell]], [5000, [shell]], [16000, [shell]]);
  assert.equal(s.ended[0].say, "Running the tests");
});

test("ended sessions are kept for a week, and only the newest 24", () => {
  const ended = [...Array(30)].map((_, i) => ({ address: `e${i}`, name: `e${i}`, say: "x", at: 8 * DAY - i * MINUTE }));
  const missing = new Map([["t1", 8 * DAY]]), live = { t1: { name: "new", say: "x", worked: true, seen: 8 * DAY } };
  const after = endedSessions({ live, ended }, [shell], 8 * DAY + 20000, missing, read).ended;
  assert.equal(after.length, 24);
  assert.equal(after[0].name, "new");
  assert.deepEqual(endedSessions({ live, ended }, [shell], 20 * DAY, new Map([["t1", 20 * DAY - 20000]]), read).ended.map((e) => e.name), []);
});

test("a saved report joins only the session of that run, and one that ended unseen by the time it was missed", () => {
  const now = 30 * DAY, report = { name: "nav-menu", at: now - DAY, say: "Fixed." };
  const names = (e) => finishedList([report], [{ address: "t1", name: "nav-menu", say: "Pushing", ...e }], now).map((f) => f.say);
  assert.deepEqual(names({ at: now - MINUTE }), ["Pushing", "Fixed."], "another run, a day later");
  assert.deepEqual(names({ at: now - DAY - 2 * 60 * MINUTE, by: now }), ["Fixed."]);
});

test("a question's number can be bold, and a numbered line in no shape it knows is noticed", () => {
  const board = (line) => `## Needs you\n\n${line}\n\n## Workers\n\n- 3. not a question\n`;
  const [bold] = questionsOn(board("- **7.** nav-flicker: approve the plan (pick a: yes)"), "C:/Users/me");
  assert.deepEqual([bold.number, bold.who, bold.text, bold.pick], ["7", "nav-flicker", "Approve the plan", "7a, yes"]);
  for (const line of ["- **7.** nav-flicker: approve it", "- 7. nav-flicker: approve it", "- Offered once 12/16: nothing to do", ""]) assert.equal(unreadable(board(line)), false, line);
  for (const line of ["- 7. approve the plan?", "- **7**. nav-flicker: approve it", "* 7) nav-flicker: approve it"]) assert.equal(unreadable(board(line)), true, line);
  assert.equal(unreadable(null), false);
});
