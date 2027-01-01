import assert from "node:assert/strict";
import { test } from "node:test";
import { atFirst, shortTitleOf } from "./gist.js";
import { textPx, useWidths } from "./lines.js";
import { TEXT } from "./look.js";

// The room a title has in the sidebar at 455px, with a time beside it, and in a narrow one.
const ROOM = 350,
  NARROW = 240;
const shipped = (title, room = ROOM) => {
  const entry = { id: title, kind: "shipped", title, more: "", at: 0 };
  atFirst(entry);
  return shortTitleOf(entry, room);
};
const decided = (answers, room = ROOM) => {
  const entry = {
    id: JSON.stringify(answers),
    kind: "decided",
    title: `1a: ${answers[0].says}. ${answers[0].title}`,
    answers,
    at: 0,
  };
  atFirst(entry);
  return shortTitleOf(entry, room);
};

test("a headline kept across a font change fits the new font", (t) => {
  t.after(() => useWidths());
  const title = "The road has a new name";
  assert.equal(shipped(title), title);
  useWidths(new Map([...title].map((letter) => [letter, 3])));
  assert.notEqual(shipped(title), title);
});

test("how many more changes came along is the card's to say", () => {
  assert.equal(shipped("Each worker starts with its doc, and 4 more changes"), "Each worker starts with its doc");
  assert.equal(
    shipped("The row of open docs looks after itself, and 1 more change"),
    "The row of open docs looks after itself",
  );
});

test("a long one stops at a clause, or before where and when", () => {
  assert.equal(
    shipped("A new computer starts in Nordwand Mono, and your pick stays, and 1 more change", 300),
    "A new computer starts in Nordwand Mono",
  );
  assert.equal(
    shipped("The kitchen sink page draws itself again when it's opened, and 5 more changes", 300),
    "The kitchen sink page draws itself again…",
  );
  assert.equal(
    shipped("The rings at the foot have their numbers where there's room", 300),
    "The rings at the foot have their numbers…",
  );
});

test("it never stops at a list's comma, or where the rest turned the meaning", () => {
  assert.match(
    shipped("Light on Home, Docs and the Inbox means you just finished", NARROW),
    /^Light on Home, Docs.*…$/,
  );
  assert.match(shipped("Links to a file on your computer open only when you ask for it twice", 270), /…$/);
  assert.equal(
    shipped("The question comes before its answer, names at the left, and 1 more change", 260),
    "The question comes before its answer…",
  );
});

// All but the last three are out of the log.
test("one that says more than its title did always has its dots, at any width", () => {
  for (const title of [
    "The shadcn skill no longer runs anything when it loads in Claude Code on this machine",
    "Don't stop the look at pushes when a run's address has no server",
    "Pages no longer have Herdr's drag handle when they sit beside a terminal",
    "Usage rule goes in the global instructions: keep working until the 5-hour window is nearly spent",
    "HQ no longer closes a finished worker without asking you first",
    "Every worker can push to main, but not while its last run is red",
    "The sidebar, the Inbox, and Home have the new look",
    "The red card Tommy picked (165f) is live on Home and in the Inbox",
    "The new sidebar heading – with its arrow – is gone from every page",
  ])
    for (let room = 120; room < 700; room += 10) {
      const said = shipped(title, room);
      assert.ok(said === title || said.endsWith("…"), `${said} in ${room}`);
    }
});

test("answers sent back are counted as that, a no keeps its question, and a choice with no words keeps the entry's headline", () => {
  assert.equal(
    decided([
      { id: "1", title: "Which room?", pick: "a", says: "One big room upstairs" },
      { id: "2", title: "And the stairs?", back: true, note: "Show me two" },
      { id: "3", title: "And the roof?", back: true, note: "And this" },
    ]),
    "1 answer, 2 sent back: One big room upstairs",
  );
  assert.equal(
    decided([{ id: "1", title: "Should we delete the old logs?", pick: "b", says: "No" }]),
    "No: should we delete the old logs?",
  );
  const entry = {
    id: "w",
    kind: "decided",
    title: "12b: Delete the old recordings",
    answers: [{ id: "12", title: "Delete the old recordings?", pick: "b", says: "", note: "" }],
    at: 0,
  };
  const { title } = atFirst(entry);
  assert.equal(shortTitleOf(entry, 900), title);
});

test("an answer comes first, with its question only where it says little alone", () => {
  assert.equal(
    decided([{ id: "1", title: "Which top strip?", pick: "a", says: "Folder and branch at the right" }]),
    "Folder and branch at the right",
  );
  assert.equal(
    decided([{ id: "1", title: "Obsidian: uninstall it from this PC?", pick: "a", says: "Yes" }]),
    "Yes: uninstall it from this PC",
  );
  assert.equal(
    decided([{ id: "1", title: "Test windows: should the private ones close by themselves?", pick: "a", says: "Yes" }]),
    "Yes: the private ones close by themselves",
  );
  assert.equal(
    decided([
      { id: "1", title: "Push it?", pick: "a", says: "Yes" },
      { id: "2", title: "And the rest?", pick: "b", says: "Leave them" },
    ]),
    "2 answers: Yes; Leave them",
  );
});

test("whatever the room, it fits, and only a cut one ends in dots", () => {
  const titles = [
    "The apartment is a clean, super modern penthouse with a great view, nature to city, and nothing like a game",
    "Supercalifragilisticexpialidociousandthensomemoreofit",
    "短い見出しがとても長くなってしまった場合でも、行の中に収まる必要があります",
    "x",
  ];
  for (const title of titles)
    for (const room of [120, NARROW, ROOM, 2000]) {
      const said = shipped(title, room);
      assert.ok(said.length > 0);
      if (title.includes(" ")) assert.ok(textPx(said, TEXT) <= room, `${said} in ${room}`);
      if (room === 2000) assert.equal(said, title);
    }
});
