import assert from "node:assert/strict";
import { test } from "node:test";
import { readsLater, standsAlone } from "./stands-alone.js";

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

// All of these are made up. Each was fine, or never looked at, beside the day it's from.
test("weeks later, words that lean on a commit, a session or something said before them are no words", () => {
  for (const words of [
    "It opens twice as fast",
    "It's quicker now",
    "Also works on a phone",
    "Now it prints the receipt",
    "Press it to see the date",
    "Then the cart opens",
    "Same for the footer of the website",
    "The fix keeps both coupons",
    "The fixes work in the till",
    "Another fix keeps the totals",
    "The change works on a phone too",
    "The commit has the new totals",
    "The rest is on the website",
    "As you asked, the footer is smaller",
    "Makes the cart open at once",
    "Opens twice as fast now",
    "Has a page of its own now",
    "Now works on a phone",
    "Each has a color of its own, like moss",
    "Each is a press away now",
    "Open one in the cart and it shows its price",
    "A list of tonight's orders",
    "The orders of this morning went out",
    "The footer fix is in",
    "Done",
    "1a2b3c4d",
    "Fixed in 1a2b3c4d",
    "Commit 1a2b3c4d is in the shop",
    "Merge 1a2b3c4d into main",
    "",
  ])
    assert.equal(readsLater(words), null, words);
});

test("weeks later, whole sentences and the names people gave things still read, without the hash at their end", () => {
  for (const words of [
    "Two coupons can be used on one order",
    "Links open in a tab of their own",
    "Notices no longer hide the cart",
    "There is a page on care",
    "Each order has a page of its own",
    "Each can of paint has a label",
    "Pick one of three colors for your pot",
    "There's a page on care",
    "The patch notes have a page",
    "The PR page opens at once",
    "Same-day delivery can be picked",
    "Now orders say when they left",
    "This year's plants come first",
    "Both shops show their opening hours",
    "The changes page opens at once",
    "The rest of the year has its own calendar",
    "Read the price list once a day",
    "Fixed header on a phone",
    "Help by phone",
  ])
    assert.equal(readsLater(words), words);
  assert.equal(readsLater("Two coupons go on one order (1a2b3c4d)"), "Two coupons go on one order");
  assert.equal(readsLater("Two coupons go on one order, in commit 1a2b3c4d."), "Two coupons go on one order");
});
