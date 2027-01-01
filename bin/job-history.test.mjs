import assert from "node:assert/strict";
import { test } from "node:test";
import { compare, history, sessionTimes } from "./job-history.mjs";
import { join } from "node:path";
import { record } from "../plugins/tc/skills/hq/job-times.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

test("the report includes newly measured jobs even with no Claude or Activity log", async () => {
  const home = tempFolder("job-history-"),
    file = join(home, ".local/state/hq/job-times.jsonl");
  const now = 1.8e12;
  await record(file, ["start", "shop", "t1", "shop", "other", "high", "0", "small", "1-5"], now, "Fix checkout");
  await record(file, ["end", "shop", "t1", String(now + 120000)], now + 120000);
  const [row] = history(home, []);
  assert.equal(row.min, 2);
  assert.equal(row.work, "fix");
  assert.equal(row.size, "small");
  assert.equal(row.split.unknown, 120000);
  assert.equal(row.name, undefined);
});

test("a job still running at launch and later results cannot change any guess", () => {
  const job = (start, min) => ({
    start,
    end: start + min * 60000,
    min,
    work: "build",
    built: "opus",
    effort: "high",
    project: "shop",
  });
  const past = Array.from({ length: 8 }, (_, i) => job(i * 3600000, 20));
  const start = 10 * 3600000;
  const jobs = [...past, job(start - 60000, 100), job(start - 60000, 90), job(start, 21)];
  const guesses = compare(jobs).at(-1);
  assert.equal(Object.keys(guesses).length, 4);
  for (const guess of Object.values(guesses)) assert.deepEqual(guess, { low: 20, mid: 20, high: 20 });
  assert.deepEqual(compare(jobs.map((row) => ({ ...row, files: 99, reviews: 10 }))), compare(jobs));
});

test("the December comparison keeps the old chart's middle half even after Today moved to sizes", () => {
  const jobs = Array.from({ length: 9 }, (_, i) => ({
    start: i * 100,
    end: i * 100 + 90,
    min: (i + 1) * 10,
    work: "build",
    built: "opus",
    effort: "high",
  }));
  assert.deepEqual(compare(jobs).at(-1).today, { low: 27.5, mid: 45, high: 62.5 });
});

test("times use the launch model and effort, and stop at the last model answer", () => {
  const when = (minute) => new Date(1.8e12 + minute * 60000).toISOString();
  const lines = [
    { type: "user", origin: { kind: "human" }, timestamp: when(0) },
    { type: "assistant", message: { model: "claude-a" }, timestamp: when(1), effort: "high" },
    { type: "assistant", message: { model: "claude-b" }, timestamp: when(10), effort: "low" },
    { type: "user", timestamp: when(11) },
  ].map((line) => JSON.stringify(line));
  assert.deepEqual(sessionTimes(lines), { start: 1.8e12, end: 1.8e12 + 600000, built: "claude-a", effort: "high" });
  assert.equal(sessionTimes(lines.slice(0, 1)), null);
});
