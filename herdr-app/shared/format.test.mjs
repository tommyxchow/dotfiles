// Run: node --test herdr-app/shared/format.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { day, daysAgo, momentTip } from "./format.js";

const at = (...when) => new Date(...when).getTime();

test("a tooltip counts hours on the same day even when the clocks go back", (t) => {
  const was = process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  t.after(() => {
    process.env.TZ = was;
  });
  process.env.TZ = "America/Los_Angeles";
  const start = at(2026, 10, 1, 0, 5);
  assert.equal(momentTip(start, { now: at(2026, 10, 1, 23, 35) }).title, "24 hours ago");
  assert.equal(momentTip(start, { now: at(2026, 10, 2, 0, 5) }).title, "Yesterday");
});

test("when something happened steps down with age", () => {
  const now = at(2026, 11, 19, 0, 30),
    says = (when, more) => day(when, { now, ...more });
  const today = at(2026, 11, 19, 0, 5),
    yesterday = at(2026, 11, 18, 23, 59),
    six = at(2026, 11, 13, 9, 0),
    seven = at(2026, 11, 12, 9, 0),
    old = at(2025, 11, 5, 15, 40);
  const all = [today, yesterday, six, seven, old];
  assert.deepEqual(
    all.map((when) => says(when)),
    ["12:05am", "Yesterday", "Sun", "Dec 12", "Dec 5, 2025"],
  );
  assert.deepEqual(
    all.map((when) => says(when, { time: true })),
    ["12:05am", "Yesterday 11:59pm", "Sun 9:00am", "Dec 12", "Dec 5, 2025"],
  );
  assert.deepEqual(
    all.map((when) => says(when, { time: true, within: true })),
    ["12:05am", "yesterday 11:59pm", "Sun 9:00am", "Dec 12", "Dec 5, 2025"],
  );
  assert.deepEqual(
    all.map((when) => says(when, { spelled: true })),
    ["12:05am", "yesterday", "Sunday", "December 12", "December 5, 2025"],
  );
  assert.equal(says(at(2026, 11, 20, 1, 0)), "1:00am", "a clock running ahead reads as today");
  assert.equal(daysAgo(at(2026, 10, 1, 0, 30), at(2026, 10, 2, 0, 0)), 1, "one day, though the clocks went back in it");
});

test("a moment in full says how long ago first, then the day and the time", () => {
  const now = at(2026, 11, 19, 0, 30),
    says = (when, more) => Object.values(momentTip(when, { now, ...more }));
  assert.deepEqual(says(now), ["Just now", "Saturday, December 19 at 12:30am"]);
  assert.deepEqual(says(at(2026, 11, 18, 23, 59)), ["31 minutes ago", "Friday, December 18 at 11:59pm"]);
  assert.deepEqual(says(at(2026, 11, 17, 0, 5)), ["2 days ago", "Thursday, December 17 at 12:05am"]);
  assert.deepEqual(says(at(2025, 11, 5, 15, 40))[1], "Friday, December 5, 2025 at 3:40pm");
  assert.equal(says(now, { did: "Updated" })[0], "Updated just now");
});
