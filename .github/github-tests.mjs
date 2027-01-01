#!/usr/bin/env node
// Runs the tests for the commit checked out here on GitHub's own computers, which leaves this one free.
// linux-tests.sh starts it, with what run-tests.sh takes: changed, or node or shell.
//
// It sends that one commit to a branch of its own under before-push/, starts before-push.yml on it, waits, prints what the
// parts with a failing test said, and deletes the branch. When `changed` is more than fits in its time, it runs node and
// then shell. The repo is public, so nothing is sent before the leak check has read every commit in it, and never an edit that
// isn't committed.
//
// Exit 0: every test passed. 1: one failed, or the leak check found something. 75: GitHub has no answer, and it says
// why and how to run them on this computer by choice.
//
//   node .github/github-tests.mjs seconds   fills test-seconds from GitHub's latest runs, for when the parts of a run come out uneven
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { redactLog } from "../bin/leak-check.mjs";
import { commandSuites } from "./command-suites.mjs";

const REPO = "tommyxchow/dotfiles",
  // Only the public repo, as the pre-push hook knows it, except for SSH aliases.
  PUBLIC = /github\.com(:\d+)?[:/]+tommyxchow\/dotfiles(\.git)?\/?$/i,
  UNDER = "before-push/",
  HOUR = 3600;
const SECOND = 1000;
export const LIMITS = {
  poll: 3 * SECOND,
  computer: 45 * SECOND, // For each part to have a computer. On 2026-12-24 nearly all came within 20 seconds, or not for minutes.
  answer: 30 * SECOND, // With no word from GitHub.
  all: 240 * SECOND,
};
const HERE = 75,
  HERE_FILE = fileURLToPath(import.meta.url);

// `next` is what to do instead. Running them all on this computer takes about 40% of it for four minutes, so that's only for where
// GitHub stays out of reach.
const SOON = () => "Run the test files you touched with node --test, and try this again in a few minutes",
  HERE_ONLY = (what) => `To run them on this computer: .github/linux-tests.sh here ${what}`;
class NotOnGitHub extends Error {
  constructor(message, next = SOON) {
    super(message);
    this.next = next;
  }
}

// A change to what nearly every test uses covers more files than `changed` has time for. Those cut off say nothing about the code, so
// then every test runs, in the two runs that have the time.
export async function githubTests(what, options = {}) {
  const code = await oneRun(what, options);
  if (code !== TOO_MANY) return code;
  return (await oneRun("node", options)) || oneRun("shell", options);
}
const TOO_MANY = "too many";

async function oneRun(
  what,
  { cwd = process.cwd(), api = "https://api.github.com", token = ghToken, say = console.log, limits = LIMITS } = {},
) {
  const began = Date.now(),
    git = (...args) => run("git", args, { cwd, env: QUIET, timeout: limits.all });
  let branch, owned, runId, over, key;
  let windows = []; // The parts that run on Windows, beside the Linux ones.
  // An account gets 5,000 answers an hour, which every session shares. One that's still the same doesn't count.
  const known = new Map();

  const ask = async (at, { method = "GET", body, as = "json" } = {}) => {
    const before = method === "GET" && known.get(at);
    const answer = await fetch(`${api}/repos/${REPO}/${at}`, {
      method,
      body: body && JSON.stringify(body),
      headers: {
        authorization: `Bearer ${key}`,
        accept: "application/vnd.github+json",
        ...(before && { "if-none-match": before.tag }),
      },
      signal: AbortSignal.timeout(limits.answer / 2),
    });
    if (before && answer.status === 304) return before.said;
    if (!answer.ok && answer.headers.get("x-ratelimit-remaining") === "0")
      throw new NotOnGitHub(
        `GitHub takes no more requests from this account until ${clock(answer.headers.get("x-ratelimit-reset"))}`,
      );
    if (!answer.ok) throw Object.assign(new Error(`GitHub said ${answer.status}`), { status: answer.status });
    if (answer.status === 204) return null;
    const said = await answer[as](),
      tag = answer.headers.get("etag");
    if (method === "GET" && as === "json" && tag) known.set(at, { tag, said });
    return said;
  };
  const remove = async (ref, sha) => {
    try {
      await git("push", "-q", "--no-follow-tags", `--force-with-lease=${ref}:${sha}`, "origin", `:${ref}`);
    } catch {
      say(`github-tests: couldn't remove ${ref} at ${sha}, so check what changed.`);
    }
  };
  const leave = () =>
    Promise.allSettled([
      runId && !over && ask(`actions/runs/${runId}/cancel`, { method: "POST" }),
      branch && owned && remove(`refs/heads/${branch}`, owned),
    ]);
  const stopped = () => leave().then(() => process.exit(130));
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.once(signal, stopped);

  try {
    if (!PUBLIC.test((await git("remote", "get-url", "--push", "origin").catch(() => "")).trim()))
      throw new NotOnGitHub("origin doesn't point to the public repo at a known address", HERE_ONLY);
    const [sha, top] = (await git("rev-parse", "HEAD", "--show-toplevel")).trim().split(/\r?\n/),
      short = sha.slice(0, 7);
    // At the same time, since starting a program takes half a second on a full PC. Nothing is sent before all of them are through.
    const [edits, base, signedIn, leaks] = await Promise.all([
      twice(() => git("status", "--porcelain")),
      twice(() => git("merge-base", "origin/main", sha)),
      token().then(
        async (its) => {
          key = its;
          // Told of after what the leak check found, which counts for more.
          return { refused: await inLine(ask, limits).catch((error) => (error instanceof NotOnGitHub ? error : null)) };
        },
        () => null,
      ),
      // The pre-push hook does this again where it's installed. A clone without it isn't a way round.
      twice(() =>
        run(process.execPath, [path.join(top, "bin", "leak-check.mjs"), "outgoing", sha], {
          cwd,
        }).then(
          (stdout) => {
            for (const line of stdout.split(/\r?\n/)) if (/^leak-check: (media|check) /.test(line)) say(line);
            return null;
          },
          (error) => {
            if (error.code === 1 && error.stdout) return error;
            throw new NotOnGitHub(
              `the leak check couldn't run (${lastLine(error.stderr) || error.message}), so nothing was sent`,
            );
          },
        ),
      ),
    ]);
    if (edits.trim())
      throw new NotOnGitHub(
        "there are edits that aren't committed, and those never leave this computer",
        () => "Commit them, then run this again",
      );
    if (leaks) {
      say(leaks.stdout.trimEnd());
      say(`github-tests: nothing was sent and no test ran. Reword or drop what the leak check found in ${short}.`);
      return 1;
    }
    if (!signedIn) throw new NotOnGitHub("gh isn't signed in", HERE_ONLY);
    if (signedIn.refused) throw signedIn.refused;
    await untracked(git); // On its own, since it can write the settings that every check above reads.

    branch = `${UNDER}${Math.floor(began / SECOND)}-${randomBytes(4).toString("hex")}-${short}`;
    const names = (...of) =>
      git("diff", "--name-only", "--no-renames", "--diff-filter=d", base.trim(), sha, "--", ...of);
    const [pushed, hooks, tests] = await Promise.all([
      git(
        "push",
        "--porcelain",
        "--no-follow-tags",
        `--force-with-lease=refs/heads/${branch}:`,
        "origin",
        `${sha}:refs/heads/${branch}`,
      ).catch((error) => error),
      what === "changed" && git("diff", "--name-only", "--no-renames", base.trim(), sha, "--", ".claude/hooks/"),
      // Which run on Windows too, or have a few that use them run there. Not the hooks', which all do when one changes.
      what === "changed" &&
        names("*.test.sh", "*.test.mjs", "*/test/*.mjs", "*.fixture.mjs", "*.fixture.sh", ":!.claude/hooks").then(
          async (files) => files || commandSuites(await names("bin/*"), cwd),
        ),
    ]);
    if (pushed instanceof Error)
      throw new NotOnGitHub(`GitHub didn't get the commit (${lastLine(pushed.stderr) || pushed.message})`);
    // An existing branch at the same SHA returns success with "up to date".
    if (!pushed.split("\n").some((line) => line.startsWith("*\t") && line.includes(`:refs/heads/${branch}\t`)))
      throw new NotOnGitHub(`couldn't confirm creation of ${branch}, so it stays`);
    owned = sha;
    await git("update-ref", "--no-deref", "-d", `refs/remotes/origin/${branch}`, sha).catch(() => {});
    windows = [hooks && "hooks", tests && "touched"].filter(Boolean);
    const inputs = { what, base: base.trim(), hooks: hooks ? true : undefined, touched: tests ? true : undefined };
    const started = await start(ask, branch, inputs, limits);
    runId = started.workflow_run_id;
    say(`github-tests: ${short} is being tested at ${started.html_url}`);
    await sweep(ask, remove).catch(() => say("github-tests: couldn't check earlier runs, so their branches stay."));

    const jobs = await finished(ask, runId, limits, began, windows);
    over = true;
    const passed = (job) =>
        job.steps.some((step) => step.name === "every test passed" && step.conclusion === "success"),
      failed = jobs.filter((job) => job.conclusion === "success" && !passed(job)),
      broken = jobs.filter((job) => job.conclusion !== "success");
    if (!failed.length && broken.length)
      throw new NotOnGitHub(`GitHub didn't finish ${broken.map((job) => job.name).join(" and ")}`);

    const [said] = await Promise.all([
      Promise.all(jobs.map((job) => logOf(ask, job, limits).catch((error) => error))),
      leave(),
    ]);
    branch = null;
    // Refused, a pass still stands, but nobody would see what failed.
    const refused = failed.length && said.find((one) => one instanceof NotOnGitHub);
    if (refused) throw refused;
    if (what === "changed" && failed.length && jobs.every((job, i) => !failed.includes(job) || cutOff(job, said[i]))) {
      if (broken.length) throw new NotOnGitHub(`GitHub didn't finish ${broken.map((job) => job.name).join(" and ")}`);
      say(
        `github-tests: ${short} touches more than fits in a run of what changed, so every Node test runs now, and then every shell suite.`,
      );
      return TOO_MANY;
    }
    for (const [i, job] of jobs.entries())
      if (failed.includes(job)) say(said[i] ?? `github-tests: what ${job.name} said couldn't be read: ${job.html_url}`);
    const took = `in ${Math.round((Date.now() - began) / SECOND)}s`,
      // The changed tests on Windows are some of what the others already count.
      others = said.filter((_, i) => jobs[i].name !== "part touched"),
      counted =
        others.every((one) => COVER.test(one ?? "")) && others.map((one) => COVER.exec(one).slice(1).map(Number)),
      covered = counted
        ? `${counted.reduce((n, [suites]) => n + suites, 0)} shell suites and ${counted.reduce((n, [, files]) => n + files, 0)} Node test files cover what changed, and `
        : "";
    // The verdict is always the last line, since that's the one that gets read. With a remark after it, a failed run was taken for a
    // pass (2027-01-01).
    if ((await git("rev-parse", "HEAD")).trim() !== sha || (await git("status", "--porcelain")).trim())
      say(`github-tests: this checkout has changed since, and only ${short} was tested.`);
    if (failed.length) say(`github-tests: ${covered}some failed on ${short}, see above, ${took}. ${started.html_url}`);
    else say(`github-tests: ${covered}all passed on ${short}, ${took}.`);
    return failed.length ? 1 : 0;
  } catch (error) {
    const why = error instanceof NotOnGitHub ? error.message : `it broke (${error.message})`,
      next = (error.next ?? SOON)(what);
    const extra =
      what === "changed"
        ? " If hooks changed, also run .github/run-tests.sh hooks on Windows, and if tests did, .github/run-tests.sh touched."
        : "";
    say(`github-tests: ${why.replace(/[\r\n]+/g, " ")}. ${next}.${extra}`);
    return HERE;
  } finally {
    if (branch) await leave();
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.removeListener(signal, stopped);
  }
}

// Keep temporary branches out of every fetch so the sidebar doesn't count a test as a push.
// Leave existing tracking refs alone: someone may own them.
async function untracked(git) {
  const skip = `^refs/heads/${UNDER}*`,
    lines = (text) => text.split(/\r?\n/).filter(Boolean);
  for (let tries = 1; !lines(await git("config", "--get-all", "remote.origin.fetch")).includes(skip); tries++)
    // Which adds it once, also when two do. Only one at a time can write there.
    await git("config", "--replace-all", "remote.origin.fetch", skip, `^\\^refs/heads/${UNDER}`).catch((error) => {
      if (tries === 20) throw error;
      return sleep(100);
    });
}

// A workflow can spend minutes behind its concurrency group before it even has jobs.
// Only a job still waiting for the same kind of Linux runner tells us about that queue.
async function inLine(ask, limits) {
  const { workflow_runs: runs } = await ask("actions/runs?status=queued&per_page=30");
  const waiting = (item) => Date.now() - Date.parse(item.created_at) > limits.computer;
  for (const run of runs.filter(waiting)) {
    const { jobs } = await ask(`actions/runs/${run.id}/jobs?per_page=100`);
    if (
      jobs.some(
        (job) => job.status === "queued" && !job.runner_name && job.labels.includes("ubuntu-latest") && waiting(job),
      )
    )
      throw new NotOnGitHub("other runs are waiting for GitHub's computers already");
  }
}

// The branch can take GitHub a moment to know everywhere.
async function start(ask, ref, inputs, limits) {
  for (let tries = 1; ; tries++)
    try {
      return await ask("actions/workflows/before-push.yml/dispatches", {
        method: "POST",
        body: { ref, inputs, return_run_details: true },
      });
    } catch (error) {
      if (error instanceof NotOnGitHub) throw error;
      // With no word back it may have started, so it isn't asked again.
      if (tries === 4 || !(error.status === 422 || error.status >= 500))
        throw new NotOnGitHub(`GitHub didn't start the tests (${error.message})`);
      await sleep(limits.poll);
    }
}

// The run's jobs, once all of them are over.
async function finished(ask, id, limits, began, windows) {
  const sent = Date.now();
  let heard = sent;
  for (;;) {
    await sleep(limits.poll);
    const now = Date.now();
    let jobs;
    try {
      ({ jobs } = await ask(`actions/runs/${id}/jobs?per_page=100`));
      heard = now;
    } catch (error) {
      if (error instanceof NotOnGitHub) throw error;
      if (now - heard > limits.answer) throw new NotOnGitHub("GitHub stopped answering");
      continue;
    }
    // GitHub can list a Windows job first, or only after Linux has finished.
    const linux = jobs.filter((job) => job.name.includes("/"));
    const all =
      linux.length > 0 &&
      linux.length === Number(linux[0].name.split("/")[1]) &&
      jobs.length === linux.length + windows.length;
    if (all && jobs.every((job) => job.status === "completed")) return jobs;
    const started = jobs.filter((job) => /^(in_progress|completed)$/.test(job.status)).length,
      wait = limits.computer * (started ? 2 : 1); // With one part started, the others are next in line.
    if (now - sent > wait && !(all && started === jobs.length))
      throw new NotOnGitHub(`GitHub had no computer free in ${wait / SECOND}s`);
    if (now - began > limits.all) throw new NotOnGitHub(`GitHub wasn't done in ${limits.all / 60 / SECOND} minutes`);
  }
}

// Whether the time is all that failed a Linux part. A Node test that failed beside it fails again in the run of them all.
function cutOff(job, said) {
  const errors = typeof said === "string" ? said.split("\n").filter((line) => line.startsWith("::error::")) : [];
  return (
    job.name.includes("/") && errors.length > 0 && errors.every((line) => line.includes("the run was out of time"))
  );
}

const COVER = /^(\d+) shell suites and (\d+) Node test files cover what changed/m;
// What run-tests.sh printed in a job, or null.
async function logOf(ask, job, limits) {
  for (let tries = 1; tries <= 3; tries++)
    try {
      const lines = (await ask(`actions/jobs/${job.id}/logs`, { as: "text" }))
        .split(/\r?\n/)
        .map((line) => line.replace(/^\uFEFF?\S+Z /, "").replace(/^##\[(group|endgroup|error)\]/, "::$1::"));
      const step = lines.findIndex((line) => line.startsWith("::group::Run .github/run-tests.sh")),
        from = lines.indexOf("::endgroup::", step) + 1,
        to = lines.findIndex((line, i) => i > from && /^(Post job cleanup\.|::group::Run :)$/.test(line));
      if (step >= 0 && to > 0) return redactLog(lines.slice(from, to).join("\n"));
    } catch (error) {
      if (error instanceof NotOnGitHub) throw error;
      await sleep(limits.poll); // It can come a moment after the job is over.
    }
  return null;
}

// The branches of runs that were killed.
async function sweep(ask, remove) {
  const now = Date.now() / SECOND;
  for (const { ref, object } of await ask(`git/matching-refs/heads/${UNDER}`)) {
    const match =
      /^refs\/heads\/before-push\/(\d{10})-(?:[0-9a-f]{8}-([0-9a-f]{7})|mac[1-9]\d*-([0-9a-f]{7,40}))$/.exec(ref);
    if (!match || !/^[0-9a-f]{40}$/.test(object?.sha) || !object.sha.startsWith(match[2] ?? match[3])) continue;
    const age = now - Number(match[1]);
    if (age <= HOUR) continue;
    const branch = ref.slice("refs/heads/".length),
      workflow = match[3] ? "mac-window" : "before-push";
    const { workflow_runs: runs, total_count } = await ask(
      `actions/workflows/${workflow}.yml/runs?branch=${encodeURIComponent(branch)}&per_page=100`,
    );
    if (
      (!runs.length && age < 24 * HOUR) ||
      total_count !== runs.length ||
      !runs.every((run) => run.head_branch === branch && run.head_sha === object.sha && run.status === "completed")
    )
      continue;
    await remove(ref, object.sha);
  }
}

// test-seconds with what these logs say each file took, on Windows, Linux and a Mac, each the middle one of its times. What no log has
// keeps its own.
export function secondsOf(old, ...logs) {
  const files = new Map(
    old
      .split("\n")
      .filter(Boolean)
      .map((line) => line.split(" "))
      .map(([windows, linux, mac, file]) => [file, [Number(windows), Number(linux), Number(mac)]]),
  );
  for (const [at, texts] of logs.entries()) {
    const found = texts.flatMap((text) =>
      [
        ...text.matchAll(/\[group\](?<file>\S+\.test\.sh) passed in (?<took>\d+)s/g),
        ...text.matchAll(/\btook (?<took>[\d.]+)s (?<file>\S+\.test\.mjs)/g),
      ].map(({ groups }) => ({ file: groups.file, took: Number(groups.took) })),
    );
    for (const [file, all] of Map.groupBy(found, ({ file }) => file)) {
      const sorted = all.map(({ took }) => took).sort((a, b) => a - b),
        its = files.get(file) ?? [0, 0, 0];
      its[at] = Math.max(1, Math.round(sorted[Math.floor(sorted.length / 2)]));
      files.set(file, its);
    }
  }
  return [...files]
    .sort(([a, one], [b, two]) => two[0] - one[0] || two[1] - one[1] || (a < b ? -1 : 1))
    .map(([file, its]) => `${its.join(" ")} ${file}\n`)
    .join("");
}
// From the five latest green runs of each on main, on Windows and a Mac, and the eight latest before a push. A file that's gone, or that takes a second or two, isn't listed.
async function fillSeconds() {
  const gh = async (...args) => run("gh", args, { cwd: path.dirname(HERE_FILE) }),
    logs = async (workflow, count, wanted) => {
      const runs = JSON.parse(
        await gh("run", "list", "-w", workflow, "-s", "success", "-L", `${count}`, "--json", "databaseId"),
      );
      const jobs = await Promise.all(
        runs.map(async (one) => JSON.parse(await gh("run", "view", `${one.databaseId}`, "--json", "jobs")).jobs),
      );
      const all = jobs.flat().filter(({ name }) => wanted.test(name));
      // One that can't be had is left out, since the others say enough.
      return (
        await Promise.all(all.map((job) => gh("run", "view", "--job", `${job.databaseId}`, "--log").catch(() => "")))
      ).filter(Boolean);
    };
  const file = path.join(path.dirname(HERE_FILE), "test-seconds"),
    [windows, linux, mac] = await Promise.all([
      logs("check.yml", 5, /windows/),
      logs("before-push.yml", 8, /\d\/\d/),
      logs("mac.yml", 5, /macos/),
    ]),
    there = new Set(
      (await run("git", ["ls-files", "--full-name", ":/"], { cwd: path.dirname(HERE_FILE) })).split("\n"),
    ),
    said = secondsOf(readFileSync(file, "utf8"), windows, linux, mac);
  writeFileSync(
    file,
    said.replace(/^.*\n/gm, (line) => {
      const [onWindows, onLinux, onMac, name] = line.trim().split(" ");
      return there.has(name) && Math.max(onWindows, onLinux, onMac) > 2 ? line : "";
    }),
  );
  console.log(
    `test-seconds is from ${windows.length} logs of Windows, ${linux.length} of Linux and ${mac.length} of a Mac. Look at the diff before you commit it.`,
  );
}

// With nobody at the keyboard, fail rather than wait on a sign-in, and give up on a connection that has gone quiet.
// And never hold the index's lock for a look at it, which would fail a commit another session makes here meanwhile.
const QUIET = {
  ...process.env,
  GIT_OPTIONAL_LOCKS: "0",
  GIT_TERMINAL_PROMPT: "0",
  GCM_INTERACTIVE: "never",
  GIT_HTTP_LOW_SPEED_LIMIT: "1",
  GIT_HTTP_LOW_SPEED_TIME: "20",
};
const run = (command, args, options) =>
  new Promise((done, fail) =>
    execFile(command, args, { windowsHide: true, maxBuffer: 1 << 26, ...options }, (error, stdout, stderr) =>
      error ? fail(Object.assign(error, { stdout, stderr })) : done(stdout),
    ),
  );
const clock = (seconds) =>
  new Date(seconds * SECOND)
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    .replace(/\s/, "")
    .toLowerCase();
// On Windows Git can't read a clone's settings in the moment another session writes them.
const twice = (check) => check().catch(check);
const lastLine = (text = "") => text.trim().split("\n").at(-1);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
// Never stopped halfway: gh can be renewing the sign-in, and that would sign Tommy out.
const ghToken = async () => (await run("gh", ["auth", "token", "--hostname", "github.com"])).trim();

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(HERE_FILE)) {
  if (process.argv[2] === "seconds") await fillSeconds();
  else process.exitCode = await githubTests(process.argv[2]);
}
