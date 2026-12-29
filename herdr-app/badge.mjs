// Prints the sidebar values for the git checkout around a folder, as JSON:
// `branch`, `pr`, the state of the branch's pull request and its CI (or just the
// CI on the default branch, which has no pull request), and `added` and
// `removed`, the uncommitted lines, with their exact counts in `lines`, and `loose`,
// whether any file is changed or new. The
// sidebar's Spaces list runs it as `node badge.mjs <folder>`.
//
// `node badge.mjs --pipeline <folder>...` prints what the sidebar's Pipeline section shows:
// `folders`, each one's branch, uncommitted lines, commits to push and their lines, the branch that took them, if one did, and the commits made in it,
// and `repos`, my recent pushes with their CI and my open pull requests, asked once per repo.
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { setTimeout as wait } from "node:timers/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Run through the installer's link, this file is in the checkout, and in a private window (try.sh) it's a copy in tc-side's own folder.
const { joinedInto } = await import("./mods/tc-side/joined.mjs").catch(() => import("./joined.mjs"));
const { summaryIn } = await import("./mods/tc-side/summary.mjs").catch(() => import("./summary.mjs"));
const { letFinish } = await import("./mods/tc-side/let-finish.mjs").catch(() => import("./let-finish.mjs"));
const { replaceFile } = await import("./mods/tc-side/replace-file.mjs").catch(() => import("./replace-file.mjs"));

const FAILED_CHECKS = new Set(["FAILURE", "ERROR", "TIMED_OUT", "STARTUP_FAILURE", "ACTION_REQUIRED"]);
// Commit statuses have only a state; check runs have a status and a conclusion.
const PENDING_STATES = new Set(["PENDING", "EXPECTED"]);
const MAX_UNTRACKED_BYTES = 1_000_000;
// How much a command may say. Node's own 1 MB is 25,000 commits, one a line.
const MOST_SAID = 32e6;

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8", maxBuffer: MOST_SAID });
  if (result.error) throw new Error(`${command}: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed: ${result.stderr.trim() || result.stdout.trim()}`);
  }
  return result.stdout.trim();
}

function prState(pr) {
  if (pr.state === "MERGED") return "merged";
  if (pr.state === "CLOSED") return "closed";
  if (pr.isDraft) return "draft";
  if (pr.reviewDecision === "APPROVED") return "approved";
  if (pr.reviewDecision === "CHANGES_REQUESTED") return askedAgain(pr) ? "rereview" : "changes";
  return "open";
}

// GitHub goes on saying changes are requested until that reviewer looks again, so what tells is whether each one who
// wants changes has been asked to. A comment since doesn't take their review back, so only the ones that decide count.
const DECIDES = new Set(["CHANGES_REQUESTED", "APPROVED", "DISMISSED"]);
function askedAgain({ reviews = [], reviewRequests = [], commits = [], headRefOid, statusCheckRollup = [] }) {
  const last = new Map(
    reviews
      .filter((one) => DECIDES.has(one.state))
      .sort((a, b) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt))
      .map((one) => [one.author?.login, one]),
  );
  const want = [...last].filter(([, review]) => review.state === "CHANGES_REQUESTED"),
    asked = new Set(reviewRequests.map((one) => one.login));
  if (!want.length) return false;
  if (want.every(([login]) => login && asked.has(login))) return true;
  // A comment can move updatedAt. Only the actual head, committed after every outstanding
  // review, proves the push was later. gh can stop at 100 commits, before the head.
  const head = commits.at(-1);
  return Boolean(
    headRefOid &&
    head?.oid === headRefOid &&
    want.every(
      ([, one]) => one.commit?.oid !== headRefOid && Date.parse(head.committedDate) > Date.parse(one.submittedAt),
    ) &&
    !["failed", "stopped"].includes(checksState(standingChecks(statusCheckRollup))),
  );
}

// The worst state across a set of checks: ✗ when any failed, ◌ while any is
// still running, ⊘ when one was cancelled, – when GitHub only had no machine
// for one (`lost`), ✓ when all passed, and null when there are none.
function ciMark(checks) {
  if (checks.length === 0) return null;
  if (checks.some((check) => FAILED_CHECKS.has(check.conclusion ?? check.state))) return "✗";
  const running = checks.some((check) =>
    check.status ? check.status !== "COMPLETED" : PENDING_STATES.has(check.state),
  );
  const cancelled = checks.filter((check) => check.conclusion === "CANCELLED");
  return running ? "◌" : !cancelled.length ? "✓" : cancelled.every((check) => check.lost) ? "–" : "⊘";
}

// Short on purpose: the sidebar clips long values. A PR number under 10000 keeps
// the longest badge, "#1234 approved ✗", at 16 characters.
export function formatBadge(pr) {
  const state = prState(pr);
  // CI on a merged or closed PR is history, not something to act on.
  const mark = state === "merged" || state === "closed" ? null : ciMark(standingChecks(pr.statusCheckRollup ?? []));
  return mark ? `#${pr.number} ${state} ${mark}` : `#${pr.number} ${state}`;
}

// gh run list reports lowercase values and an empty conclusion while a run is
// going, so this maps them onto the check-run shape ciMark reads. Dependabot's
// update jobs run on the default branch's commit and fail on their own, so they
// don't count toward its CI, and neither does what .github/github-tests.mjs ran before the push.
export function runsBadge(runs) {
  const checks = runs
    .filter((run) => !run.workflowName.startsWith("Dependabot") && !run.headBranch?.startsWith("before-push/"))
    .map((run) => ({
      ...run,
      status: run.status.toUpperCase(),
      conclusion: (run.conclusion ?? "").toUpperCase() || null,
    }));
  const mark = ciMark(standingChecks(checks));
  return mark ? `CI ${mark}` : null;
}

function defaultBranch(checkout) {
  // Fails when the clone never recorded origin's HEAD; main and master cover that.
  const result = spawnSync("git", ["-C", checkout, "rev-parse", "--abbrev-ref", "origin/HEAD"], { encoding: "utf8" });
  if (result.status !== 0) return null;
  return result.stdout.trim().replace(/^origin\//, "");
}

// Where a folder's checkout is and what it has checked out, asked in one git, since the sidebar runs
// this for every folder. `branch` is null on a detached HEAD. Null for a folder outside git, or in a
// repo with no commits yet.
function placeAt(folder) {
  const found = spawnSync(
    "git",
    [
      "-C",
      folder,
      "rev-parse",
      "--path-format=absolute",
      "--show-toplevel",
      "--git-common-dir",
      "HEAD",
      "--symbolic-full-name",
      "HEAD",
    ],
    { encoding: "utf8" },
  );
  if (found.status !== 0) return null;
  const [checkout, gitFolder, sha, ref] = found.stdout.trim().split(/\r?\n/);
  return { checkout, gitFolder, sha, branch: ref.startsWith("refs/heads/") ? ref.slice("refs/heads/".length) : null };
}

// The default branch has no pull request, so its badge is the CI of the checked-out
// commit. Nothing shows before that commit is pushed or in a repo without CI.
async function defaultBranchBadge(checkout, sha) {
  // 100 so Dependabot and scheduled runs on the same commit can't push the real
  // CI out of the list.
  const found = await ask(
    [
      "run",
      "list",
      "--commit",
      sha,
      "--limit",
      "100",
      "--json",
      "status,conclusion,workflowName,headBranch,startedAt,url",
    ],
    checkout,
  );
  return runsBadge(await excused(checkout, JSON.parse(found)));
}

// Returns the badge text, or null for a detached HEAD or a branch with no pull request.
async function prBadge({ checkout, branch, sha }) {
  if (!branch || !sha) return null; // A detached HEAD, or no commits yet.
  if (branch === "main" || branch === "master" || branch === defaultBranch(checkout))
    return defaultBranchBadge(checkout, sha);
  const fields = "number,state,isDraft,reviewDecision,reviews,reviewRequests,statusCheckRollup,url,headRefOid,commits";
  // gh reads the repository from its working directory, so run it in the checkout.
  const found = await ask(
    ["pr", "list", "--head", branch, "--state", "all", "--limit", "1", "--json", fields],
    checkout,
  );
  const [pr] = await lostChecks(checkout, JSON.parse(found));
  return pr ? formatBadge(pr) : null;
}

// Git treats a file with a NUL byte in its first 8000 bytes as binary and gives
// it no line count, so this does too.
function lineCount(content) {
  if (content.length === 0 || content.subarray(0, 8000).includes(0)) return 0;
  let lines = 0;
  for (const byte of content) if (byte === 0x0a) lines++;
  return content.at(-1) === 0x0a ? lines : lines + 1;
}

// The spaces row shares about 16 columns with the branch and the PR badge, so
// 12345 shows as "12K". The mods' own is in shared/format.js, and a test holds
// the two to the same strings.
export function compact(count) {
  if (count < 1000) return String(count);
  const [of, unit] = count < 999_500 ? [count / 1000, "K"] : [count / 1_000_000, "M"];
  return `${of < 9.95 ? Math.round(of * 10) / 10 : Math.round(of)}${unit}`;
}

// Lines added and removed in what `git diff` shows for `what`.
function linesIn(checkout, ...what) {
  let added = 0;
  let removed = 0;
  for (const line of run("git", ["-C", checkout, "diff", "--numstat", ...what])
    .split("\n")
    .filter(Boolean)) {
    // A binary file reports "-" for both counts, which Number turns into NaN.
    const [plus, minus] = line.split("\t").map(Number);
    added += plus || 0;
    removed += minus || 0;
  }
  return [added, removed];
}

const NAMED = 3;
// Lines added and removed across all uncommitted work: staged and unstaged
// edits against the last commit, plus new files git doesn't track yet, which
// count as added the way a pull request shows them.
function diffCounts({ checkout, sha }) {
  // Called directly because run() trims, which would cut a leading space off the
  // first line. The larger buffer fits a folder not ignored yet, like a fresh
  // node_modules, whose file list passes the 1 MB default.
  const status = spawnSync(
    "git",
    ["-C", checkout, "status", "--porcelain", "-z", "--no-renames", "--untracked-files=all"],
    {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  if (status.status !== 0) {
    throw new Error(`git status failed: ${status.error?.message ?? status.stderr.trim()}`);
  }
  // The one macOS leaves in any folder someone looked at isn't a change.
  const changed = status.stdout.split("\0").filter((line) => line && !/^\?\? (.*\/)?\.DS_Store$/.test(line));
  const fresh = changed.filter((line) => line.startsWith("?? ")).map((line) => line.slice(3));
  // A repo with no commits yet has no HEAD, so there only staged files count.
  let [added, removed] = changed.length > fresh.length ? linesIn(checkout, sha ? "HEAD" : "--cached") : [0, 0];
  for (const file of fresh) {
    const path = join(checkout, file);
    // Undefined when a watcher or test run deleted the file after git listed it.
    const stat = lstatSync(path, { throwIfNoEntry: false });
    // A nested repo shows up as a folder and a symlink has no lines of its own.
    // Anything big, like a dump or a video, is left out rather than read whole
    // on every refresh.
    // One another program holds locked, like an open database on Windows, can't be read.
    try {
      if (stat?.isFile() && stat.size <= MAX_UNTRACKED_BYTES) added += lineCount(readFileSync(path));
    } catch {}
  }
  return {
    added: added ? `+${compact(added)}` : null,
    // A minus sign, not a hyphen, as the Changes panel writes it beside the sidebar.
    removed: removed ? `−${compact(removed)}` : null,
    // The same two exactly, for the tooltip.
    lines: [added, removed],
    // Any at all, since an image, an empty file, or an edit staged and then undone in the folder has no lines to count.
    loose: changed.length > 0,
    // Which files, the first few by their paths in the repo, and how many.
    files: changed.slice(0, NAMED).map((line) => line.slice(3)),
    changed: changed.length,
  };
}

// A repo with no commits yet, which has a branch but nothing on it.
function emptyRepo(folder) {
  const top = spawnSync("git", ["-C", folder, "rev-parse", "--show-toplevel"], { encoding: "utf8" });
  if (top.status !== 0) return null;
  const checkout = top.stdout.trim();
  return { checkout, sha: null, branch: run("git", ["-C", checkout, "branch", "--show-current"]) || null };
}

// A folder outside git prints all nulls. A failed PR lookup (gh missing, signed
// out, offline, or not a GitHub repo) still prints the counts, with the reason
// in `error` so the caller can log it.
async function printJson(folder) {
  // The app's spaces mod watches .git and reruns this on a change, so its git
  // calls must not write there (an index refresh would wake the watch again).
  process.env.GIT_OPTIONAL_LOCKS = "0";
  const at = placeAt(folder) ?? emptyRepo(folder);
  if (!at) {
    console.log(JSON.stringify({ branch: null, pr: null, added: null, removed: null }));
    return;
  }
  const values = { branch: at.branch, ...diffCounts(at), pr: null };
  try {
    values.pr = await prBadge(at);
  } catch (error) {
    values.error = error.message;
  }
  console.log(JSON.stringify(values));
}

// How far back to look for a checkout's own commits and for pushes. A push can start several
// workflows, so 40 runs is about the last ten pushes in a repo with four of them.
const MADE_HERE = 200;
const RUNS = 40;
const PRS = 30;

const lines = (text) => text.split("\n").filter(Boolean);

// The commits made in this checkout, newest first, as [sha, when in seconds]. Git's own log of
// what this checkout's HEAD did tells them from commits it only moved to, like a rebase onto
// someone else's push.
function madeHere(checkout) {
  const made = new Map();
  for (const line of lines(
    run("git", ["-C", checkout, "log", "-g", `-${MADE_HERE}`, "--format=%H%x09%ct%x09%gs", "HEAD"]),
  )) {
    const [sha, at, did] = line.split("\t");
    if (
      /^(commit|cherry-pick|revert|am)\b|^(rebase|pull)\b.*\((pick|continue|reword|edit|squash|fixup)\)|Merge made by/.test(
        did,
      )
    )
      made.set(sha, Number(at));
  }
  return [...made];
}

// Commits no remote has. None in a repo with no remote, where every commit would count, or on a
// branch whose own remote branch is gone, as it is once a squash merge has cleaned up. Git only
// remembers that branch for one pushed with -u, and not for a detached HEAD, so those still count.
// `sending` is the lines they add and remove together, from the commit they start at. It's null where they start at several,
// as after a merge, or at none: a diff from any one of those would count work that's on the remote already.
function toPush(checkout, branch, hasRemote) {
  const none = { ahead: 0, sending: null };
  if (!hasRemote) return none;
  const found = lines(run("git", ["-C", checkout, "rev-list", "--boundary", "HEAD", "--not", "--remotes"])),
    starts = found.filter((sha) => sha.startsWith("-")),
    ahead = found.length - starts.length;
  if (
    !ahead ||
    (branch &&
      run("git", ["-C", checkout, "for-each-ref", "--format=%(upstream:track)", `refs/heads/${branch}`]) === "[gone]")
  )
    return none;
  return { ahead, sending: starts.length === 1 ? linesIn(checkout, starts[0].slice(1), "HEAD") : null };
}

// A checkout's remotes with an address, by name, asked once a run, since the sidebar runs this every minute and starting git is
// most of what a question to it costs. `picked` is whether gh was told which of them to go by. With
// an `insteadOf` in the settings an address isn't the one written there, and an empty one clears those before it, so then git gives each.
const remotesKnown = new Map();
function remotesOf(checkout) {
  if (!remotesKnown.has(checkout)) {
    const wanted = "^(remote\\..*\\.(url|gh-resolved)|url\\..*\\.insteadof)$",
      said =
        spawnSync("git", ["-C", checkout, "config", "-z", "--get-regexp", wanted], { encoding: "utf8" }).stdout ?? "",
      urls = new Map();
    let picked = false,
      rewritten = false;
    for (const one of said.split("\0").filter(Boolean)) {
      const [key, ...value] = one.split("\n"),
        name = /^remote\.(.*)\.url$/s.exec(key)?.[1];
      if (name === undefined) key.startsWith("url.") ? (rewritten = true) : (picked = true);
      else {
        rewritten ||= !value.join("");
        // One can have several, and git goes by the first.
        if (!urls.has(name)) urls.set(name, value.join("\n"));
      }
    }
    if (rewritten)
      for (const name of [...urls.keys()]) {
        const url = spawnSync("git", ["-C", checkout, "remote", "get-url", name], { encoding: "utf8" }).stdout?.trim();
        // For one with no address left, git fails or gives its name back.
        url && url !== name ? urls.set(name, url) : urls.delete(name);
      }
    remotesKnown.set(checkout, { urls, picked });
  }
  return remotesKnown.get(checkout);
}

// The folder to ask about a repo from once nobody is in it: its main checkout, or its first one where the repo itself is a bare one. A
// worktree goes with its work.
function rootOf(checkout, gitFolder) {
  const its = join(checkout, ".git");
  // Only a worktree's says it's one of the repo's, and only a repo with some lists more than itself.
  if (!lstatSync(its, { throwIfNoEntry: false })?.isFile() || !/[\\/]worktrees[\\/]/.test(readFileSync(its, "utf8")))
    return checkout;
  // Git names a repo that's bare, or whose git folder is elsewhere, by that folder, which is no place to ask from.
  const all = run("git", ["-C", checkout, "worktree", "list", "--porcelain"])
    .split(/\r?\n\r?\n/)
    .filter((one) => one.startsWith("worktree ") && !/^bare$/m.test(one))
    .map((one) => one.split(/\r?\n/)[0].slice("worktree ".length));
  return all.find((one) => existsSync(join(one, ".git"))) ?? checkout;
}

// Where a repo is on its server, so two clones of one are one repo, however each was cloned, and
// its own folder with no origin.
function repoOf(checkout, gitFolder) {
  const url = remotesOf(checkout).urls.get("origin");
  return url ? placeOf(url) : gitFolder;
}

// "github.com/owner/name" for any way of writing a repo's address. Only one with a scheme can
// have a port: in git@host:1234/app, 1234 is the owner.
const placeOf = (url) =>
  (/^\w+:\/\//.test(url)
    ? url
        .replace(/^\w+:\/\//, "")
        .replace(/^[^@/]+@/, "")
        .replace(/^([^/:]+):\d+\//, "$1/")
    : url.replace(/^[^@/]+@/, "").replace(/^([^/:]{2,}):/, "$1/")
  )
    .replace(/(?:\.git)?\/?$/, "")
    .toLowerCase();

// The repo a push's runs are in.
const runsIn = (push) => placeOf(push.url.replace(/\/actions\/runs\/.*/, ""));
// Its owner and name alone, since an SSH alias hides the server's name.
const ownerAndName = (place) => place.replace(/^[^/]+\//, "");

// Null for a folder outside git, or in a repo with no commits yet. `repos` holds what one look has
// found out about each repo, so its worktrees don't each ask again.
export function folderState(folder, repos = new Map()) {
  const at = placeAt(folder);
  if (!at) return null;
  const { checkout, gitFolder, branch, sha } = at;
  if (!repos.has(gitFolder)) {
    remotesKnown.delete(checkout); // Fresh `repos` are a look of their own, which reads the addresses again.
    repos.set(gitFolder, {
      repo: repoOf(checkout, gitFolder),
      hasRemote: remotesOf(checkout).urls.size > 0,
      root: rootOf(checkout, gitFolder),
    });
  }
  const { repo, hasRemote } = repos.get(gitFolder);
  const { ahead, sending } = toPush(checkout, branch, hasRemote),
    joined = ahead ? joinedInto(checkout, sha, branch) : null;
  const made = madeHere(checkout);
  // `newest` is the last of them, which `made` loses when no run is known for it.
  return {
    checkout,
    main: gitFolder.replace(/[\\/]\.git$/, ""),
    root: repos.get(gitFolder).root,
    repo,
    branch,
    ...diffCounts(at),
    ahead,
    sending,
    joined,
    made,
    newest: made[0]?.[0] ?? null,
  };
}

// Told which repo it's in, gh doesn't start four gits to find out. Only where there's one answer: a single remote, on github.com.
function ghEnv(checkout) {
  const { urls, picked } = remotesOf(checkout),
    [url] = urls.values();
  const named = /^(?:https:\/\/(?:[^@/]+@)?|(?:ssh:\/\/)?git@)github\.com[:/]([^/:]+\/[^/]+?)(?:\.git)?\/?$/i.exec(
    url ?? "",
  )?.[1];
  if (!named || urls.size > 1 || picked || process.env.GH_REPO || process.env.GH_HOST) return process.env;
  return { ...process.env, GH_REPO: `github.com/${named}` };
}

// A network that drops packets can hold a call for minutes, and the line counts wait with it, as do
// the spaces waiting their turn for a badge. So past ten seconds this answers without it.
const ask = (args, cwd) =>
  letFinish("gh", args, { cwd, env: ghEnv(cwd) }).then(
    (said) => said.trim(),
    (error) => {
      throw new Error(`gh ${args.slice(0, 2).join(" ")} failed: ${error.message}`);
    },
  );

// gh keeps the name it signed in with, so this rarely asks GitHub; a token in the environment
// has none kept.
async function me(checkout) {
  const url = remotesOf(checkout).urls.get("origin") ?? "";
  const server = /^(?:\w+:\/\/)?(?:[^@/]+@)?([^:/\s]+)/.exec(url)?.[1] ?? "github.com";
  return (
    (await ask(["config", "get", "user", "-h", server], checkout).catch(() => "")) ||
    ask(["api", "user", "-q", ".login"], checkout)
  );
}

// A scheduled failure belongs to the push it tested until the same workflow passes.
// A run that never got a machine leaves the preceding result in place.
async function pushes(checkout, who) {
  const fields =
    "headSha,headBranch,status,conclusion,displayTitle,createdAt,updatedAt,url,workflowName,workflowDatabaseId,databaseId";
  const list = async (event, limit) =>
    JSON.parse(
      await ask(
        [
          "run",
          "list",
          ...(event === "workflow_dispatch" ? ["--branch", "main"] : ["--user", who]),
          "--event",
          event,
          "--limit",
          String(limit),
          "--json",
          fields,
        ],
        checkout,
      ),
    );
  const [runs, nights] = await Promise.all([list("push", RUNS), list("schedule", 8).catch(() => [])]),
    titled = (night) => runs.find((one) => one.headSha === night.headSha)?.displayTitle ?? night.displayTitle;
  const manual = nights.length ? await list("workflow_dispatch", RUNS).catch(() => []) : [];
  const scheduled = [
    ...nights,
    ...manual.filter((one) => one.headBranch === "main" && nights.some((n) => n.workflowName === one.workflowName)),
  ]
    .filter((one) => one.status === "completed")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((one) => ({ ...one, displayTitle: titled(one), nightly: true }));
  const judged = await excused(checkout, [...runs, ...scheduled]);
  const since = (night) =>
    judged.some(
      (one) =>
        one.workflowName === night.workflowName &&
        one.headBranch === night.headBranch &&
        one.conclusion === "success" &&
        one.createdAt > night.createdAt,
    );
  const seen = new Set();
  return stillThere(
    checkout,
    pushesFrom(
      judged.filter((one) => {
        if (!one.nightly) return true;
        const key = `${one.headBranch}:${one.workflowName}`;
        if (one.lost || seen.has(key) || one.conclusion === "cancelled" || one.conclusion === "skipped") return false;
        seen.add(key);
        return FAILED_CHECKS.has(one.conclusion.toUpperCase()) && !since(one);
      }),
    ),
  );
}

// GitHub calls a run failed when it found no machine for one of its jobs, though nothing in it
// failed, and the Mac run here calls itself off just before that. Such a run is given back as cancelled, and as
// `lost`: one of its jobs was cancelled before its first step, and none failed, or was stopped once it ran, by its time limit
// too, unless the whole run was called off. bin/push-watch goes by the same rule.
// `where` is the systems its bad jobs were on, without the ones cancelled when another failed.
// Asked only when a run failed or was cancelled, all of them at once, and with no answer they stay as they were.
// GitHub charges by how many jobs a query could return. A run
// with more bad ones than this stays failed.
const JOBS = 20;
async function excused(checkout, runs) {
  const failed = runs.filter((one) => one.conclusion === "failure" || one.conclusion === "cancelled");
  if (!failed.length) return runs;
  const bad = "conclusions: [ACTION_REQUIRED, CANCELLED, FAILURE, STALE, STARTUP_FAILURE, TIMED_OUT]",
    jobsOf = `all: checkRuns(first: 1) { totalCount } checkRuns(first: ${JOBS}, filterBy: {${bad}}) { totalCount nodes { name conclusion steps(first: 1) { totalCount } } }`;
  const query = `query(${failed.map((_, i) => `$u${i}: URI!`)}) { ${failed.map((_, i) => `r${i}: resource(url: $u${i}) { ... on WorkflowRun { checkSuite { conclusion ${jobsOf} } } }`).join(" ")} }`;
  const answer = await ask(
    [
      "api",
      "graphql",
      "--hostname",
      placeOf(failed[0].url).split("/")[0],
      "-f",
      `query=${query}`,
      ...failed.flatMap((one, i) => ["-f", `u${i}=${one.url}`]),
    ],
    checkout,
  )
    .then(JSON.parse)
    .catch(() => null);
  const known = new Map(
    failed.map((one, i) => {
      const suite = answer?.data?.[`r${i}`]?.checkSuite,
        { totalCount, nodes: jobs = [] } = suite?.checkRuns ?? {},
        off = (suite?.conclusion ?? one.conclusion).toLowerCase() === "cancelled",
        unmet = (job) => job.steps.totalCount === 0;
      const replaced =
        off &&
        suite?.all?.totalCount === 0 &&
        runs.some(
          (next) =>
            !next.nightly &&
            next.headBranch === one.headBranch &&
            one.workflowDatabaseId &&
            next.workflowDatabaseId === one.workflowDatabaseId &&
            next.createdAt <= one.updatedAt &&
            (next.createdAt > one.createdAt || (next.createdAt === one.createdAt && next.databaseId > one.databaseId)),
        );
      const lost =
        replaced ||
        (off && one.workflowName === "mac" && suite?.all?.totalCount === 0) ||
        (totalCount === jobs.length &&
          jobs.some(unmet) &&
          jobs.every((job) => job.conclusion === "CANCELLED" && (unmet(job) || off)));
      return [
        one,
        {
          ...one,
          ...(jobs.some(
            (job) =>
              FAILED_CHECKS.has(job.conclusion) || (one.nightly && job.conclusion === "CANCELLED" && !unmet(job)),
          ) && { conclusion: "failure" }),
          where: systemsOf(jobs.filter((job) => (lost ? unmet(job) : job.conclusion !== "CANCELLED"))),
          ...(lost && { conclusion: "cancelled", lost }),
        },
      ];
    }),
  );
  return runs.map((one) => known.get(one) ?? one);
}

// Pull requests with each check GitHub had no machine for marked `lost`, by the run it's in. Asked only for one whose checks were
// cancelled and nothing worse, since a failed one says more.
async function lostChecks(checkout, prs) {
  // Whoever makes a check picks where it links, so only the pull request's own server is asked about one.
  const siteOf = (url) => /^https?:\/\/([^/]+)\//.exec(url ?? "")?.[1],
    site = siteOf(prs[0]?.url),
    runOf = (check) => {
      const run = /^https?:.*\/actions\/runs\/\d+/.exec(check.detailsUrl ?? "")?.[0];
      return run && siteOf(run) === site ? run : undefined;
    },
    cancelled = (check) => check.conclusion === "CANCELLED" && runOf(check);
  const urls = new Set(
    prs
      .filter((pr) => pr.state === "OPEN")
      .map((pr) => standingChecks(pr.statusCheckRollup ?? []))
      .filter((checks) => ciMark(checks) === "⊘")
      .flatMap((checks) => checks.filter(cancelled).map(runOf)),
  );
  if (!urls.size) return prs;
  const lost = new Set(
    (
      await excused(
        checkout,
        [...urls].map((url) => ({ url, conclusion: "failure" })),
      )
    )
      .filter((one) => one.lost)
      .map((one) => one.url),
  );
  return prs.map((pr) => ({
    ...pr,
    statusCheckRollup: pr.statusCheckRollup?.map((check) =>
      cancelled(check) && lost.has(runOf(check)) ? { ...check, lost: true } : check,
    ),
  }));
}

// The systems some jobs ran on, by what their names say, like "test (macos-latest)".
const SYSTEMS = [
  ["Mac", /\bmac(os)?\b/i],
  ["Windows", /windows/i],
  ["Linux", /ubuntu|linux/i],
];
const systemsOf = (jobs) =>
  SYSTEMS.filter(([, named]) => jobs.some((job) => named.test(job.name ?? ""))).map(([system]) => system);

// Without the failed pushes of branches since deleted, like one merged anyway: no later push there
// can pass. A tag's push has the tag's name as its branch. Asked only when there is one, and with
// no answer they stay.
async function stillThere(checkout, all) {
  const bad = (push) => ["failed", "stopped", "unrun"].includes(push.state),
    refs = (push) => [`refs/heads/${push.branch}`, `refs/tags/${push.branch}`],
    asked = all.filter(bad);
  // In a fork's checkout GitHub can answer for the repo it was forked from, so the runs' own repo is the one to ask.
  const remote = asked.length && remoteAt(checkout, asked[0].from);
  if (!remote) return all;
  const found = await letFinish("git", ["-C", checkout, "ls-remote", remote, ...new Set(asked.flatMap(refs))], {
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" },
  }).catch(() => null);
  if (found === null) return all;
  const there = new Set(lines(found).map((line) => line.split("\t")[1].trim()));
  return all.filter((push) => !bad(push) || refs(push).some((ref) => there.has(ref)));
}

// The remote for a repo, or the only one there is, since an SSH alias hides the server's name.
function remoteAt(checkout, place) {
  const remotes = [...remotesOf(checkout).urls];
  return (remotes.find(([, url]) => placeOf(url) === place) ?? (remotes.length === 1 ? remotes[0] : [null]))[0];
}

// What a set of checks comes to: "failed", "running", "stopped" when one was cancelled, "passed",
// "unrun" when GitHub had no machine for one and nothing failed, or null with none.
const STATES = { "✗": "failed", "◌": "running", "⊘": "stopped", "–": "unrun", "✓": "passed" };
const checksState = (checks) => STATES[ciMark(checks)] ?? null;

// The pushes behind a list of runs, newest first: each commit on a branch once, with the worst
// of its runs.
export function pushesFrom(runs) {
  const found = new Map();
  for (const one of runs) {
    const key = `${one.headBranch} ${one.headSha}`;
    found.set(key, [...(found.get(key) ?? []), one]);
  }
  return [...found.values()]
    .map((all) => {
      const checks = all.map((one) => ({
        ...one,
        status: one.status.toUpperCase(),
        conclusion: (one.conclusion ?? "").toUpperCase() || null,
      }));
      const state = checksState(checks),
        stopped = checks.find((check) => check.conclusion === "CANCELLED" && !check.lost),
        lost = checks.find((check) => check.lost);
      // The run to open is the one that says why.
      const shown =
        {
          failed: checks.find((check) => FAILED_CHECKS.has(check.conclusion)),
          running: checks.find((check) => check.status !== "COMPLETED"),
          stopped,
          unrun: lost,
        }[state] ?? checks[0];
      return {
        sha: shown.headSha,
        from: runsIn(shown),
        branch: shown.headBranch,
        title: shown.displayTitle,
        state,
        // A push can still be running after the workflow that failed last time has passed.
        workflows: checks.map((check) => ({
          name: check.workflowName,
          at: Date.parse(check.updatedAt),
          state: checksState([check]),
          url: check.url,
          ...(check.where?.length && { where: check.where }),
          ...(check.nightly && { nightly: true }),
        })),
        ...(shown.where?.length && { where: shown.where }),
        ...(checks.some((check) => check.nightly && check.conclusion === "FAILURE") && { nightly: true }),
        url: shown.url,
        pushed: Math.min(...all.map((one) => Date.parse(one.createdAt))),
        at: Math.max(...all.map((one) => Date.parse(one.updatedAt))),
      };
    })
    .sort((a, b) => b.pushed - a.pushed);
}

// gh's commits field asks for 100 authors on each of 100 commits per PR. Only a
// request for changes needs a date, and those heads fit in one small query.
async function readHeads(checkout, prs) {
  const need = prs.filter((pr) => prState(pr) === "changes" && pr.headRefOid && pr.url);
  if (!need.length) return;
  const vars = need.map((_, i) => `$u${i}: URI!`).join(", "),
    heads = need.map(
      (_, i) =>
        `p${i}: resource(url: $u${i}) { ... on PullRequest { commits(last: 1) { nodes { commit { oid committedDate } } } } }`,
    );
  const { data } = JSON.parse(
    await ask(
      [
        "api",
        "graphql",
        "--hostname",
        placeOf(need[0].url).split("/")[0],
        "-f",
        `query=query(${vars}) { ${heads.join(" ")} }`,
        ...need.flatMap((pr, i) => ["-f", `u${i}=${pr.url}`]),
      ],
      checkout,
    ),
  );
  for (const [i, pr] of need.entries()) {
    const head = data[`p${i}`]?.commits?.nodes?.[0]?.commit;
    if (head) pr.commits = [head];
  }
}

async function openPrs(checkout) {
  const fields =
    "number,title,state,isDraft,reviewDecision,reviews,reviewRequests,statusCheckRollup,headRefName,headRefOid,url,updatedAt,createdAt";
  const found = await lostChecks(
    checkout,
    JSON.parse(
      await ask(
        ["pr", "list", "--author", "@me", "--state", "open", "--limit", String(PRS), "--json", fields],
        checkout,
      ),
    ),
  );
  await readHeads(checkout, found);
  return found.map((pr) => {
    const checks = standingChecks(pr.statusCheckRollup ?? []),
      ci = checksState(checks),
      where = systemsOf(
        checks.filter((check) => (ci === "unrun" ? check.lost : FAILED_CHECKS.has(check.conclusion ?? check.state))),
      );
    return {
      number: pr.number,
      title: pr.title,
      branch: pr.headRefName,
      sha: pr.headRefOid,
      review: prState(pr),
      ci,
      ...(where.length && { where }),
      ...failedRun(checks, ci),
      url: pr.url,
      ...(pr.createdAt && { opened: Date.parse(pr.createdAt) }),
      at: Date.parse(pr.updatedAt),
    };
  });
}

// The page of the check that failed or was cancelled, as `run`: the run it's in, which tells why, or another service's own page.
function failedRun(checks, ci) {
  if (!["failed", "stopped"].includes(ci)) return {};
  const bad = checks.filter((check) =>
      ci === "failed" ? FAILED_CHECKS.has(check.conclusion ?? check.state) : check.conclusion === "CANCELLED",
    ),
    pages = bad.map((check) => check.detailsUrl ?? check.targetUrl).filter(Boolean),
    run = pages.find((page) => /\/actions\/runs\/\d+/.test(page)) ?? pages[0];
  const check = bad.find((one) => (one.detailsUrl ?? one.targetUrl) === run);
  return {
    ...(run && { run: run.replace(/(\/actions\/runs\/\d+).*/, "$1") }),
    ...(check?.completedAt && { failedAt: Date.parse(check.completedAt) }),
  };
}

// The branches that have a folder here, a worktree each. One without was only pushed to, as for trying something in CI, or its
// work is over.
const branchesHere = (checkout) =>
  new Set(
    lines(run("git", ["-C", checkout, "worktree", "list", "--porcelain"]))
      .filter((line) => line.startsWith("branch refs/heads/"))
      .map((line) => line.slice("branch refs/heads/".length)),
  );

// The ones that went in, for the activity log. The newest by number, so one opened long before
// thirty others and merged today is missed. A description can be pages, so only what the log shows of it goes on.
async function mergedPrs(checkout) {
  const found = JSON.parse(
    await ask(
      [
        "pr",
        "list",
        "--author",
        "@me",
        "--state",
        "merged",
        "--limit",
        String(PRS),
        "--json",
        "title,body,headRefName,mergedAt,url",
      ],
      checkout,
    ),
  );
  return found.map((pr) => ({
    title: pr.title,
    about: summaryIn(pr.body),
    branch: pr.headRefName,
    url: pr.url,
    at: Date.parse(pr.mergedAt),
  }));
}

// GitHub lists every run of a check on the commit, so one cancelled for a newer run of itself is
// still there beside it, and doesn't count. A failed one does: the newer check of its name can be
// the same workflow run for another event, which GitHub's answer doesn't tell apart.
export function standingChecks(checks) {
  const key = (check) => `${check.workflowName ?? ""}|${check.name ?? check.context}`,
    began = (check) => Date.parse(check.startedAt ?? "") || 0;
  return checks.filter(
    (check) =>
      check.conclusion !== "CANCELLED" ||
      !checks.some(
        (other) =>
          other !== check &&
          other.conclusion !== "CANCELLED" &&
          key(other) === key(check) &&
          began(other) >= began(check),
      ),
  );
}

// Keep only GitHub's answer. Each window still needs its own branches, counts and fork filtering.
// A turn ending or a changed remote ref (including a push between turns) beats the five-minute wait.
async function sharedAnswer(repo, checkout, since) {
  const who = await me(checkout),
    askAll = () => Promise.all([pushes(checkout, who), openPrs(checkout), mergedPrs(checkout)]),
    dir = join(homedir(), ".cache", "tc", "pipeline"),
    key = createHash("sha256")
      .update(JSON.stringify([repo, who, process.env.GH_HOST, process.env.GH_REPO, [...remotesOf(checkout).urls]]))
      .digest("hex"),
    file = join(dir, `${key}.json`),
    lock = `${file}.lock`,
    owner = join(lock, randomUUID()),
    refs = createHash("sha256")
      .update(run("git", ["-C", checkout, "for-each-ref", "refs/remotes", "--format=%(refname) %(objectname)"]))
      .digest("hex");
  let changed = false;
  const fresh = () => {
    try {
      const { at, remote, answer, soon } = JSON.parse(readFileSync(file, "utf8"));
      changed = remote !== refs;
      if (
        at >= since &&
        at <= Date.now() &&
        Date.now() - at < (soon ? 1 : 5) * 60_000 &&
        !changed &&
        Array.isArray(answer) &&
        answer.length === 3 &&
        answer.every(Array.isArray)
      )
        return answer;
    } catch {} // Missing or interrupted: ask again.
  };
  const cached = fresh();
  if (cached) return cached;
  // The sidebar gives the whole look a minute. A helper killed then can leave its lock behind.
  const deadline = performance.now() + 55_000;
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    for (;;) {
      try {
        mkdirSync(lock);
        writeFileSync(owner, "", { flag: "wx", mode: 0o600 });
        break;
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
        try {
          const [previous] = readdirSync(lock);
          if (performance.timeOrigin + performance.now() - lstatSync(lock).mtimeMs > 60_000) {
            if (previous) unlinkSync(join(lock, previous));
            rmdirSync(lock);
          }
        } catch (e) {
          if (!["ENOENT", "ENOTEMPTY"].includes(e.code)) throw e;
        }
        if (performance.now() > deadline) throw error;
        await wait(100);
      }
    }
  } catch (error) {
    if (error.code === "EEXIST") throw new Error("Another window is still asking GitHub");
    return askAll(); // A read-only cache shouldn't stop a look.
  }
  let published = false;
  try {
    const shared = fresh();
    if (shared) return shared;
    const at = Date.now(),
      answer = await askAll();
    try {
      // GitHub may list no run yet on the first look after a push.
      const [pushes, prs] = answer,
        soon =
          changed ||
          pushes.some((push) => push.workflows.some((run) => run.state === "running")) ||
          prs.some((pr) => pr.ci === "running");
      // The owner file doubles as the temporary answer. Never recreate it after another helper took over.
      writeFileSync(owner, JSON.stringify({ at, remote: refs, answer, soon }), { flag: "r+" });
      replaceFile(owner, file);
      published = true;
    } catch {} // Still give this window the answer.
    return answer;
  } finally {
    try {
      if (!published) unlinkSync(owner);
      rmdirSync(lock);
    } catch {} // A helper waking from sleep can have lost the lock.
  }
}

// A repo GitHub can't be asked about, like one kept elsewhere or while offline, has its reason
// in `error`, so the caller keeps what it knew.
async function printPipeline(folders) {
  const after = folders[0]?.startsWith("--after=") ? JSON.parse(folders.shift().slice(8)) : {};
  process.env.GIT_OPTIONAL_LOCKS = "0";
  const out = { folders: {}, repos: {} },
    byCheckout = new Map(),
    known = new Map();
  for (const folder of folders) {
    try {
      out.folders[folder] = folderState(folder, known);
    } catch (error) {
      out.folders[folder] = { error: error.message };
    }
    const at = out.folders[folder];
    if (at?.repo) byCheckout.set(at.repo, at.checkout);
  }
  await Promise.all(
    [...byCheckout].map(async ([repo, checkout]) => {
      if (!remotesOf(checkout).urls.size) {
        out.repos[repo] = { pushes: [], prs: [], merged: [] };
        return;
      }
      try {
        const since = Math.max(
          0,
          ...Object.keys(after)
            .filter((folder) => out.folders[folder]?.repo === repo)
            .map((folder) => after[folder]),
        );
        const [listed, prs, merged] = await sharedAnswer(repo, checkout, since);
        // In a fork's checkout GitHub can list the pushes of the repo it was forked from. With that one asked about
        // too, they are its own.
        const asked = new Set([...byCheckout.keys()].map(ownerAndName));
        const pushed = listed.filter((push) => {
          const from = ownerAndName(push.from);
          return from === ownerAndName(repo) || !asked.has(from);
        });
        // A push that passed on the main branch is live; on any other it still has to get there.
        const main = new Set(["main", "master", defaultBranch(checkout)]),
          here = branchesHere(checkout);
        out.repos[repo] = {
          pushes: pushed.map((push) => ({
            ...push,
            main: main.has(push.branch),
            ...(!main.has(push.branch) && !here.has(push.branch) && { away: true }),
          })),
          prs,
          merged,
        };
        // Only the pushed ones matter, and the sidebar goes through the list on every draw.
        const sent = new Set(pushed.map((push) => push.sha));
        for (const at of Object.values(out.folders))
          if (at?.repo === repo) at.made = at.made.filter(([sha]) => sent.has(sha));
      } catch (error) {
        out.repos[repo] = { error: error.message };
      }
    }),
  );
  console.log(JSON.stringify(out));
}

// Run as a program, which may be through the installer's link, and not imported by its test.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)))
  try {
    if (process.argv[2] === "--pipeline") await printPipeline(process.argv.slice(3));
    else await printJson(process.argv[2] ?? process.cwd());
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
