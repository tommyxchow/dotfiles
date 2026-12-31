import assert from "node:assert/strict";
import { test } from "node:test";
import { standsAlone } from "./stands-alone.js";

// From six real days of Today, December 26 to 31.
test("a scrap of a message, a label, a question and a half sentence don't make sense alone", () => {
  for (const words of [
    "In your rules since 9:25am",
    "In since 9:05am",
    "I've finished reading, so this is the report",
    "Two sheets, with every icon and word on its line",
    "Done in the screen pass: cursors, readable quiet words, no dots, solid land",
    "Every page was gone through for it",
    "The repo's rules say so, and name no kinds of topics",
    "There since 12/25, nothing new built",
    "18 small flaws put right",
    "Five checks are on",
    "The long-doc fixes are live and fine",
    "The test pressed the gap below Working",
    "A painted meadow under Claude, CPU and RAM; 514 lets you switch",
    "Did you make the doc headers mono?",
    "Times share one place, months can be picked, and the side column stays as…",
    "Pass unmatched file patterns through on Mac zsh",
    "Committed as 1a2b3c4 on main",
    "Old work",
    "",
  ])
    assert.equal(standsAlone(words), false, words);
});

test("a whole sentence does, whether it says what something does or what you can do", () => {
  for (const words of [
    "Totals add up",
    "Every pile of three or more in the Inbox brings confetti",
    "Selecting text in a terminal draws a tenth as much",
    "Tab names stay put when the × appears",
    "Every doc opens with one short summary: the result first, then its points",
    "On Home and in the sidebar, Your PRs shows time since the last update",
    "Press a change dot to read the latest changes and see the picture",
    "All 27 animals can be told apart at a glance, at every size, and each has its own move at work",
    "Old session files are gone, which freed 129 GB on the PC.",
    "Repeated drags stop at 480px and all five page buttons, search and fold stay visible",
  ])
    assert.equal(standsAlone(words), true, words);
});
