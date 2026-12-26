import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { endOf, whyFailed, whyPushFailed } from "./failure.mjs";

const RUN = "https://github.com/me/app/actions/runs/7";
// What GitHub answers, by the start of what's asked.
const github = (jobs, { notes = {}, log = "" } = {}) => {
  const asked = [];
  const ask = async (args) => {
    const what = args.at(-1);
    asked.push(args);
    if (args[0] === "run") return log;
    if (/\/jobs\?/.test(what)) return JSON.stringify({ jobs });
    const [, id] = /check-runs\/(\d+)/.exec(what);
    return JSON.stringify(notes[id] ?? []);
  };
  return { ask, asked };
};
const job = (id, name, conclusion, steps = []) => ({ id, name, conclusion, steps });
const note = (message, start_line = 1) => ({ annotation_level: "failure", message, start_line });
const BAD = { name: "Run pnpm test", conclusion: "failure" };

test("it gives the failing job, its step and what GitHub marked as the error, without the line every failure has", async () => {
  const { ask } = github(
    [
      job(1, "lint", "success"),
      job(2, "test", "failure", [{ name: "Set up", conclusion: "success" }, BAD]),
      job(3, "e2e", "failure", [BAD]),
    ],
    {
      notes: {
        2: [
          note("Process completed with exit code 1."),
          note("Expected: 1\nReceived: 2", 9),
          { ...note("old Node"), annotation_level: "warning" },
        ],
      },
    },
  );
  assert.deepEqual(await whyFailed(RUN, ask), {
    run: RUN,
    job: "test",
    step: "Run pnpm test",
    others: 1,
    lines: ["Expected: 1", "Received: 2"],
    more: 0,
  });
});

test("of a push with several runs it's the one that failed", async () => {
  const passed = github([job(1, "lint", "success")]),
    failed = github([job(2, "test", "failure", [BAD])]),
    other = RUN.replace("/7", "/8"),
    said = await whyPushFailed([other, RUN], (args) => (args.at(-1).includes("runs/8/") ? passed : failed).ask(args));
  assert.deepEqual([said.run, said.job], [RUN, "test"]);
});

test("a run that was called off is the reason only when no other failed", async () => {
  const off = RUN.replace("/7", "/8"),
    of = (failed) => (args) =>
      github([args.at(-1).includes("runs/8/") ? job(1, "mac", "cancelled") : job(2, "test", failed, [BAD])]).ask(args),
    why = async (failed) => {
      const { run, job: name } = await whyPushFailed([off, RUN], of(failed));
      return [run, name];
    };
  assert.deepEqual(await why("failure"), [RUN, "test"]);
  assert.deepEqual(await why("success"), [off, "mac"]);
});

test("with nothing marked it's the end of the failing step's log", async () => {
  const line = (step, words) => `test\t${step}\t2026-12-24T08:00:00.0000000Z ${words}`,
    log = [
      line("Set up", "ready"),
      line("Run pnpm test", "##[group]Run pnpm test"),
      ...Array.from({ length: 8 }, (_, i) => line("Run pnpm test", `line ${i}`)),
      line("Run pnpm test", "##[error]Process completed with exit code 1."),
      line("Run pnpm test", "cleaning up"),
    ].join("\n");
  const said = await whyFailed(RUN, github([job(2, "test", "failure", [BAD])], { log }).ask);
  assert.deepEqual([said.lines.at(-1), said.lines.length], ["line 7", 5]);
  assert.ok(said.more > 0);
  assert.deepEqual(endOf("", "x"), []);
});

test("lines that could hold a password aren't given", async () => {
  const token = `ghp_${"a1B2".repeat(9)}`,
    said = await whyFailed(
      RUN,
      github([job(2, "test", "failure", [BAD])], { notes: { 2: [note(`token=${token}`)] } }).ask,
    );
  assert.deepEqual([said.hidden, said.lines], [true, []]);
  assert.ok(!JSON.stringify(said).includes(token));
});

test("a run with no job says only that, and only a run's address is asked about", async () => {
  assert.deepEqual(await whyFailed(RUN, github([]).ask), {
    run: RUN,
    job: null,
    step: null,
    others: 0,
    lines: [],
    more: 0,
  });
  await assert.rejects(whyFailed("https://ci.example.com/7", github([]).ask), /not the address/);
  await assert.rejects(whyFailed("--help", github([]).ask), /not the address/);
});

test("a run on a server you aren't signed in to is never asked about", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "gh-hosts-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(join(folder, "hosts.yml"), "github.com:\n    user: me\n");
  // With no gh to be found, one that's asked fails on that instead.
  const env = {
      ...process.env,
      GH_CONFIG_DIR: folder,
      GH_HOST: "",
      GH_TOKEN: "",
      GITHUB_TOKEN: "",
      PATH: folder,
      Path: folder,
    },
    why = (url) =>
      spawnSync(process.execPath, [fileURLToPath(new URL("./failure.mjs", import.meta.url)), url], {
        env,
        encoding: "utf8",
      }).stderr.trim();
  for (const url of [
    "https://evil.example/me/app/actions/runs/1",
    "https://github.com@evil.example/me/app/actions/runs/1",
  ])
    assert.equal(why(url), "no run to ask about", url);
  assert.match(why(RUN), /\bgh\b/);
});
