import "../test/midday.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, kids, loadMod, style, text, theme } from "../test/fake-host.mjs";

const { askedLine, cameLine, lineSays, speaker } = await loadMod("../shared/two-parts.js"),
  { dress } = await import("./look.js");

const HOUR = 3_600_000,
  now = new Date(2026, 11, 24, 15, 0).getTime(),
  went = now - 2 * HOUR,
  NAV = { whom: "Nav flicker", app: "claude-code", went },
  says = (more) => lineSays(cameLine({ went, ...more }, now));

test("the line over your words says when you asked, with the day only where it isn't today", () => {
  assert.equal(lineSays(askedLine(went, now)), "You asked at 1:00pm");
  assert.equal(lineSays(askedLine(went - 24 * HOUR, now)), "You asked yesterday at 1:00pm");
  assert.equal(lineSays(askedLine(went - 20 * 24 * HOUR, now)), "You asked Friday, December 4 at 1:00pm");
});

test("the line over what came back says who and when, and what happens now where nothing has", () => {
  for (const [more, line] of [
    [{ ...NAV, stands: "live" }, "Nav flicker shipped it at 1:00pm"],
    [{ ...NAV, stands: "live", within: "in billing" }, "Nav flicker in billing shipped it at 1:00pm"],
    [{ stands: "live" }, "Live since 1:00pm"],
    [{ ...NAV, stands: "answered" }, "Nav flicker answered at 1:00pm"],
    [{ stands: "done" }, "Done at 1:00pm"],
    [{ ...NAV, stands: "done", isOwn: true }, "You marked it as done at 1:00pm"],
    [{ ...NAV, stands: "not-doing" }, "Not doing since 1:00pm"],
    [{ ...NAV, stands: "working" }, "Nav flicker has been on it since 1:00pm"],
    [{ ...NAV, stands: "working", at: now - HOUR }, "Nav flicker is on it, last news at 2:00pm"],
    [{ ...NAV, stands: "working", stuck: "turn" }, "Nav flicker has it, waiting its turn"],
    [{ ...NAV, stands: "working", stuck: "blocked" }, "Nav flicker stopped and needs you before it goes on"],
    [{ ...NAV, stands: "working", stuck: "waiting" }, "Nav flicker is on it and waits for something to finish"],
    [{ stands: "working" }, "Being worked on since 1:00pm"],
    [{ ...NAV, stands: "needs-you" }, "Nav flicker has needed you since 1:00pm"],
    [{ stands: "needs-you" }, "Needs you since 1:00pm"],
    [{ stands: "next" }, "Not started"],
    [{ stands: "next", first: "it comes after question 41" }, "Not started, it comes after question 41"],
    [{ ...NAV, stands: "needs-you", check: "Being checked" }, "Being checked after you did your part at 1:00pm"],
  ])
    assert.equal(says(more), line);
});

test("a line with no room for all of it puts how it came under who it's from, and loses no words", () => {
  const t = dress(theme()),
    line = cameLine({ ...NAV, stands: "working", at: now - HOUR, within: "in billing" }, now),
    drawn = (room, out) => speaker(t, "one", line, { room, out }),
    words = (el) => text(el).replaceAll("\u00a0", " "),
    bare = (el) => words(el).replaceAll(" ", "");
  assert.equal(words(drawn(600)), "Nav flicker in billing is on it, last news at 2:00pm");
  assert.equal(kids(drawn(600)).length, 1);
  for (const room of [90, 240]) {
    assert.equal(bare(drawn(room)), bare(drawn(600)), `at ${room}`);
    assert.equal(kids(drawn(room)).length, 2, `at ${room}`);
  }
  assert.match(words(kids(drawn(240))[0]), / is on it, last$/, "the first line has all that fits on it");
});

test("in a list the icon stands in the column of its marks, so the words of both parts start at one edge", () => {
  const t = dress(theme()),
    icon = (line, out) =>
      findAll(speaker(t, "one", line, { room: 400, out }), (one) => style(one, "absolute")).map((one) =>
        style(one, "left"),
      );
  for (const line of [askedLine(went, now), cameLine({ stands: "live", went }, now)]) {
    assert.deepEqual(icon(line, 26), [-26]);
    assert.deepEqual(icon(line, 0), []);
  }
  // The ring of its row turns over it, and a second one that holds still looks stuck.
  assert.deepEqual(icon({ state: "working", name: "Being worked on", rest: "" }, 26), []);
});
