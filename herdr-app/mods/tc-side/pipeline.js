// Work on its way out, a row each, worst first, which work.js gives to its agent. It looks in the
// folder of every agent on this computer, and asks GitHub for your recent pushes and open pull
// requests in those repos (`node badge.mjs --pipeline`). sections.js draws the rows. What went live or
// failed there is handed to the activity log, which is how a pull request merged on GitHub gets in it.
//
// To tune it, as a work fork would, change what is above the line below: the states, their
// order and words, and how long a push stays.

import { exec, readTextFile, window } from "herdr";
import { terminals } from "./shared/one-read.js";
import { soon } from "./shared/lists.js";
import { DOCS_ICONS, loading, userHome } from "./parts.js";
import { BADGE } from "./badge-words.js";
import { warn } from "./warn.js";
import { count, thousands } from "./shared/format.js";
import { bare } from "./shared/titles.js";
import { labelled, laterOf, stepsOf } from "./shared/steps.js";
import { waitingOnly } from "./shared/waiting.js";
import { dismissals, isDismissed } from "./shared/failures.js";
import { isIn, pullOf, samePull } from "./shared/pull-address.js";
import { isHidden, isUnsaved, readHidden, saveHidden } from "./shared/hidden-repos.js";
import { everyApart, helper } from "./shared/where.js";
import { asksFor } from "./shared/stalls.js";
import { projectNamed } from "./projects.js";

const OWN = "mods/tc-side";
// Worst first. `color` is a theme color's name, for the icon, and `loud` gives it to the words too.
// `step` is the one of the five (shared/steps.js) that the state is at.
export const STATES = [
  {
    id: "failed",
    says: "CI failed",
    step: "shipped",
    icon: `${OWN}/circle-x.svg`,
    color: "error_words",
    loud: true,
  },
  {
    id: "stopped",
    says: "CI cancelled",
    step: "shipped",
    icon: `${OWN}/circle-x.svg`,
    color: "error_words",
    loud: true,
  },
  {
    id: "changes",
    says: "changes requested",
    step: "review",
    icon: `${OWN}/git-pull-request.svg`,
    color: "error_words",
    loud: true,
  },
  {
    id: "approved",
    says: "approved",
    step: "review",
    icon: `${DOCS_ICONS}/circle-check.svg`,
    color: "finished",
  },
  {
    id: "running",
    says: "CI running",
    step: "shipped",
    icon: `${OWN}/circle-dots.svg`,
    color: "working",
  },
  // The changes someone asked for are in, and they've been asked to look again.
  { id: "rereview", says: "waiting on re-review", step: "review", icon: `${OWN}/git-pull-request.svg`, color: "muted" },
  { id: "open", says: "in review", step: "review", icon: `${OWN}/git-pull-request.svg`, color: "muted" },
  { id: "draft", says: "draft", step: "review", icon: `${OWN}/git-pull-request-draft.svg`, color: "muted" },
  { id: "push", says: "to push", step: "build", icon: `${OWN}/arrow-up.svg`, color: "muted" },
  // Taken by the session that lands several branches together, which has it from here.
  { id: "joined", says: "in another branch", step: "shipped", icon: `${DOCS_ICONS}/circle-check.svg`, color: "muted" },
  { id: "lines", says: "not committed", step: "build", icon: `${DOCS_ICONS}/square-pen.svg`, color: "muted" },
  // Live on the main branch already, so CI there is news and nothing waits on it. New work in its folder says more.
  { id: "checking", says: "CI running", step: "shipped", icon: `${OWN}/circle-dots.svg`, color: "muted" },
  // GitHub had no machine for it, like none of its Macs, and nothing failed.
  {
    id: "unrun",
    says: "GitHub had no machine for CI",
    step: "shipped",
    icon: "mods/tc-docs/minus.svg",
    color: "muted",
  },
  // Someone's next push took its place, and CI there says how both are.
  { id: "replaced", says: "CI went to a newer push", step: "shipped", icon: "mods/tc-docs/minus.svg", color: "muted" },
  { id: "passed", says: "CI passed", step: "shipped", icon: `${DOCS_ICONS}/circle-check.svg`, color: "finished" },
  { id: "parked", says: "parked", step: "review", icon: `${OWN}/git-pull-request.svg`, color: "muted" },
];
// A state none of these is, like one GitHub added since. Its row stays quiet and goes last, where one error took the whole list with it.
const UNKNOWN = { id: null, says: "status unknown", step: "build", icon: "mods/tc-docs/minus.svg", color: "muted" };
// Long enough to be seen between two looks at the sidebar; after that Activity tells it.
const PASSED_MS = 60 * 60_000;
// A week, so Monday still shows Friday's. One nobody fixed by then was left.
const FAILED_MS = 7 * 86400_000;
// A quarter leaves room for a long break. Only drafts found outside the checkout lists age out.
const DRAFT_MS = 90 * 86400_000;
// Local counts and push detection still run each minute. badge.mjs shares five minutes of GitHub answers.
const EVERY_MS = 60_000;
// The last answer said nothing of when what's new in it happened, once the one before it is this old.
const LAPSED_MS = 3 * 5 * 60_000;
// ---------------------------------------------------------------------------------------------

// Past the script's own limits on each call to GitHub, five in a row at most.
const LOOK_MS = 60_000;
// How long a new count of lines waits for a draw it can go along with. They're counted once a minute, so they're never to the second anyway.
const RIDES_MS = 15_000;
// What was found, without how much was changed: only whether anything was.
const HOW_MUCH = new Set(["added", "removed", "lines", "files", "changed"]);
const butLines = (found) =>
  JSON.stringify(found, (key, value) =>
    HOW_MUCH.has(key) ? Boolean(Array.isArray(value) ? value.some(Boolean) : value) : value,
  );
// What the activity log was told, so it's told once. Far more than a week has in every repo.
const TOLD = "pipeline.told",
  TOLD_MOST = 1000,
  TELL_MS = 20_000;

// A fork has its source's commits, so a commit is only told apart within its repo, by the owner and name alone,
// since an SSH alias hides the server's name.
const commitIn = (repo, sha) => `${repo.replace(/^[^/]+\//, "")} ${sha}`;

const rankOf = new Map(STATES.map((state, i) => [state.id, i]));
const placeOf = (id) => rankOf.get(id) ?? STATES.length;
export const stateOf = (id) => STATES[placeOf(id)] ?? UNKNOWN;

// The ones that are a failure (shared/failures.js), with someone to have it.
const FAILURES = new Set(["failed", "stopped"]);
// What a pull request's failure is known by. A run has a page of its own, and any other check can have one page for all it ever says of this
// one, so there its last commit tells one failure from the next.
const runOf = ({ run, url, sha }) =>
  /\/actions\/runs\/\d+/.test(run ?? "") || !sha ? (run ?? url) : `${run ?? url} ${sha}`;
// A pull request's state: its CI counts over a review only when that is worse, and you haven't dismissed it.
function prStateOf(pr, now) {
  if (FAILURES.has(pr.ci) && !isDismissed(runOf(pr), now)) return pr.ci;
  if (pr.review === "changes" || pr.review === "approved" || pr.ci !== "running") return pr.review;
  return "running";
}

// Work that waits for CI, a review or its merge, whether or not a session has it.
const WAITS = new Set(["running", "open", "rereview", "approved"]);
export const isPending = (state) => WAITS.has(state);

const workflowKey = (scope, run) => `${scope}\n${run.name}`;
// Pushes come newest first. Older cached pushes have only the branch result or one link for all their runs.
function followRuns() {
  const passed = new Set(),
    running = new Set();
  return ({ branch, workflows, state, nightly, url, where }) => {
    const runs = workflows ?? [{ name: "", state }];
    const key = (run) => workflowKey(branch, run);
    const failures = runs
      .filter((run) => run.state === state && FAILURES.has(state))
      .map((run) => (run.url ? run : { ...run, url, where, nightly }));
    const open = failures
      .filter((run) => run.nightly || !passed.has(key(run)))
      .map((run) => ({ ...run, testing: running.has(key(run)) }));
    for (const run of runs) {
      if (run.state === "passed") passed.add(key(run));
      if (run.state === "running") running.add(key(run));
    }
    return { runs, open, cleared: failures.length > 0 && !open.length };
  };
}

// The failed runs with the same workflow running again, by address.
export const testedAgain = ({ repos = {} } = {}) =>
  Object.values(repos).flatMap(({ pushes = [] }) => {
    const follow = followRuns();
    return pushes.flatMap((push) =>
      follow(push)
        .open.filter((run) => run.testing)
        .map((run) => run.url),
    );
  });

// A worktree's name, without whose branches they are: the one for "sam/nav" is "sam-nav", and "nav" says as much.
const inWorktree = ({ main, checkout }) => Boolean(main) && main !== checkout;
export const folderName = ({ checkout, branch, main }) => {
  const name = checkout.split("/").at(-1),
    whose = /^([^/]+)\//.exec(branch ?? "")?.[1];
  return whose && inWorktree({ main, checkout }) && name.startsWith(`${whose}-`) ? name.slice(whose.length + 1) : name;
};

// What the script answered, as rows: { id, state, name, title, number, count, added, removed, url,
// address, whose, also, failure }, where `name` is what the work is, its title or the folder it's in, and `whose` are the addresses it could belong to, the newest first. `sessions` are the agents as { address, name, folder, since }. The work in one
// checkout is one row, its worst state, with the rest of it in `also`. `failure` is what shared/failures.js takes, on a row CI failed.
// `quiet` are the repos worked on lately that none of them is in, whose pull requests and pushes show all the same.
export function pipelineRows({ folders = {}, repos = {}, parked = [] }, sessions, now, quiet = [], ownPrs = []) {
  const byFolder = new Map();
  for (const s of [...sessions].sort((a, b) => b.since - a.since)) {
    const at = folders[s.folder];
    if (at?.repo) byFolder.set(at.checkout, { at, sessions: [...(byFolder.get(at.checkout)?.sessions ?? []), s] });
  }
  // Git can't say which session in a checkout did the work, so each one there that could have is
  // in `whose`, the newest first.
  const checkouts = [...byFolder.values()];
  const made = new Map();
  for (const checkout of checkouts)
    for (const [sha, at] of checkout.at.made ?? []) {
      const could = checkout.sessions.filter((s) => s.since <= at * 1000 + 999);
      const commit = commitIn(checkout.at.repo, sha);
      if (could.length && !made.has(commit)) made.set(commit, { checkout, whose: could.map((s) => s.address) });
    }

  const rows = [],
    live = new Set(checkouts.map(({ at }) => at.repo)),
    lately = new Map();
  // Park the pull alone. Any local changes in the same checkout still belong on its agent.
  const putAside = (pr, repo) => {
    const match = parked.find((one) => one.sha === pr.sha && samePull(one.pr) === samePull(pr.url));
    if (!match) return false;
    const { number, title, url, at, opened } = pr;
    rows.push({ id: `pr-${repo}-${number}`, number, repo, title, url, at, opened, state: "parked", parked: match.why });
    return true;
  };
  for (const { repo } of quiet) {
    const at = stateIn(folders, repo);
    if (at) lately.set(repo, at);
  }
  // `where` it is here: the folder its own branch is in, else the repo's main one.
  const failureOf = (
    repo,
    { branch, title, state, where, run, url, main = false, number = null, testing, failedAt },
    own,
  ) => {
    const at = (own ?? checkouts.find((one) => one.at.repo === repo))?.at ?? lately.get(repo);
    return {
      runs: [run ?? url],
      url: run ?? url,
      state,
      title: bare(title),
      branch,
      main,
      repo: projectNamed(at.main) ?? projectNamed(repo.replace(/[\\/]\.git$/, "")),
      folder: (at.branch === branch ? at.checkout : at.main) ?? at.checkout,
      number,
      where,
      testing: Boolean(testing),
      failedAt,
    };
  };
  for (const [repo, { pushes = [], prs = [], merged = [] }] of Object.entries(repos)) {
    if (!live.has(repo) && !lately.has(repo)) continue;
    for (const pr of prs) {
      if (putAside(pr, repo)) continue;
      const checkout = checkouts.find(({ at }) => at.repo === repo && at.branch === pr.branch);
      const state = prStateOf(pr, now);
      rows.push({
        id: `pr-${repo}-${pr.number}`,
        state,
        ...(FAILURES.has(state) && { failure: { ...failureOf(repo, { ...pr, state }, checkout), runs: [runOf(pr)] } }),
        checkout,
        whose: checkout?.sessions.map((s) => s.address),
        title: pr.title,
        number: pr.number,
        repo,
        review: pr.review,
        ci: FAILURES.has(pr.ci) && !FAILURES.has(state) ? null : pr.ci, // One you dismissed is off its steps too.
        where: pr.where,
        url: pr.url,
        at: pr.at,
        opened: pr.opened,
      });
    }
    // On main already: pushed there, merged since, or a tag on a commit that's there.
    const onMain = (push) =>
      Boolean(push.main) ||
      merged.some((pr) => pr.branch === push.branch && pr.at >= (push.pushed ?? push.at)) ||
      pushes.some((one) => one.main && one.sha === push.sha);
    // A pull request says what its branch's pushes would.
    const inReview = new Set(prs.map((pr) => pr.branch)),
      follow = followRuns(),
      settledBy = new Set(),
      passed = new Set(),
      later = new Set(),
      told = new Set();
    for (const push of pushes) {
      if (inReview.has(push.branch)) continue;
      const own = made.get(commitIn(repo, push.sha)),
        mine = own && `${own.checkout.at.checkout} ${push.branch}`;
      const { runs, open, cleared } = follow(push),
        old = now - push.at >= (push.state === "passed" ? PASSED_MS : FAILED_MS),
        settled = FAILURES.has(push.state) ? cleared : passed.has(push.branch) && !push.nightly;
      // What a session put on the main branch is still what it shipped after others pushed: with nothing wrong left of it once one of
      // those passed, and with no word of CI where GitHub had no machine or a newer push took its place, which nothing else would say.
      const replaced = push.state === "stopped" && later.has(push.branch),
        stands =
          mine &&
          onMain(push) &&
          (settled
            ? now - push.at < PASSED_MS && push.state !== "running"
            : (push.state === "unrun" || replaced) && !old);
      const over =
        !stands &&
        push.state !== "running" &&
        (settled || old || (["stopped", "unrun"].includes(push.state) && later.has(push.branch)));
      if (push.state === "passed") passed.add(push.branch);
      later.add(push.branch);
      // On a branch with no folder here, only a session that pushed it needs to know.
      const isFailure = FAILURES.has(push.state) && !settled && !replaced;
      if (isFailure && !own && !push.nightly && push.away) continue;
      // A newer failure, even dismissed, takes the place of an older one of the same workflow.
      // In the checkout that made it, a fix under test takes its place too.
      const failure = open.find(
        (run) => (run.nightly || !settledBy.has(workflowKey(mine ?? push.branch, run))) && !isDismissed(run.url, now),
      );
      if (isFailure) {
        for (const run of open) if (!run.nightly) settledBy.add(workflowKey(push.branch, run));
      }
      if (mine && !(stands && replaced))
        for (const run of runs) if (run.state !== "unrun") settledBy.add(workflowKey(mine, run));
      // Of the rest, only the checkout's newest push and one whose CI never ran.
      const tells = mine && (push.state === "unrun" || (stands && replaced) ? `${mine} unrun` : mine),
        said = told.has(mine) || told.has(tells);
      if (tells) told.add(tells);
      if (over || (isFailure ? !failure : said && !push.nightly)) continue;
      const shown = failure ?? push;
      rows.push({
        id: `push-${repo}-${push.branch}-${push.sha}`,
        state:
          stands && settled
            ? "passed"
            : stands && replaced
              ? "replaced"
              : push.state === "running" && onMain(push)
                ? "checking"
                : push.state,
        where: shown.where,
        checkout: own?.checkout,
        whose: own?.whose,
        title: push.title,
        url: shown.url,
        at: push.at,
        pushed: push.pushed,
        main: onMain(push),
        older: Boolean(own?.checkout.at.newest) && own.checkout.at.newest !== push.sha,
      });
      const row = rows.at(-1);
      if (FAILURES.has(row.state))
        row.failure = failureOf(
          repo,
          { ...row, branch: push.branch, testing: failure.testing, failedAt: failure.at ?? push.at },
          own?.checkout,
        );
    }
  }
  // The checkout knows the session, the individual checks and where to fix a failure. Keep its copy,
  // even when an SSH alias gives the repo a different name. Elsewhere there's only a link to GitHub.
  if (ownPrs.length) {
    const seen = new Set(rows.filter((row) => row.number).map((row) => samePull(row.url)));
    for (const pr of ownPrs) {
      if (pr.review === "draft" && now - pr.at > DRAFT_MS) continue;
      const key = samePull(pr.url);
      if (seen.has(key)) continue;
      seen.add(key);
      if (putAside(pr, pr.repo)) continue;
      rows.push({ ...pr, id: `pr-${pr.repo}-${pr.number}`, state: prStateOf(pr, now) });
    }
  }
  for (const checkout of checkouts) {
    const { ahead, sending, added, removed, lines, files, changed, loose = Boolean(added || removed) } = checkout.at,
      row = {
        checkout,
        folder: checkout.at.checkout,
        name: folderName(checkout.at),
        address: checkout.sessions[0].address,
        whose: checkout.sessions.map((s) => s.address),
        at: 0,
      };
    if (ahead)
      rows.push({ ...row, id: `to-push-${checkout.at.checkout}`, state: "push", count: ahead, lines: sending, loose });
    if (loose)
      rows.push({ ...row, id: `lines-${checkout.at.checkout}`, state: "lines", added, removed, lines, files, changed });
  }

  // Another session is landing these, so for the one that made them they're as good as on main.
  for (const row of rows)
    if (row.state === "push" && row.checkout.at.joined)
      Object.assign(row, { state: "joined", into: row.checkout.at.joined, main: true });

  rows.sort((a, b) => placeOf(a.state) - placeOf(b.state) || b.at - a.at);
  const shown = [],
    known = new Map();
  for (const { checkout, ...row } of rows) {
    const one = {
        ...row,
        name: row.name ?? bare(row.title),
        isWorktree: Boolean(checkout && inWorktree(checkout.at)),
        also: [],
      },
      first = checkout && known.get(checkout);
    if (first) {
      first.also.push(one);
      continue;
    }
    if (checkout) known.set(checkout, one);
    shown.push(one);
  }
  return shown;
}

// A row's state in words, like "#37 changes requested", "CI failed" or "2 to push".
export function wordsOf(row) {
  if (row.parked) return `#${row.number} parked: ${row.parked}`;
  if (row.state === "lines") return [row.added, row.removed].filter(Boolean).join(" ") || stateOf("lines").says; // A changed picture has no lines.
  if (row.state === "push") return `${thousands(row.count)} ${stateOf("push").says}`;
  return row.number ? `#${row.number} ${named(row.state, row.where)}` : named(row.state, row.where);
}
// A state's words with the systems it was on, where that's known, like "CI failed on Windows".
function named(state, where) {
  const { says } = stateOf(state),
    on = where?.join(" and ");
  return !on
    ? says
    : state === "failed"
      ? `${says} on ${on}`
      : state === "unrun"
        ? says.replace("machine", on === "Mac" ? on : `${on} machine`)
        : says;
}
// How many lines a checkout changed, whole, { added: "+12,345", removed: "−40" }, from what the badge script said of it, for
// shared/figures.js to draw. The short counts have to do for one kept since before it gave the exact ones.
export function countsOf({ added, removed, lines }) {
  const [more, less] = lines ?? [];
  return lines
    ? { added: more ? `+${thousands(more)}` : null, removed: less ? `−${thousands(less)}` : null }
    : { added, removed };
}
// Whether its commits only wait to go to GitHub: some aren't there, no file is changed, and nothing sooner is in the way, like
// a failed run or a review under way.
export const readyToPush = (row) =>
  ["push", "draft"].includes(row?.state) && [row, ...row.also].some((one) => one.state === "push" && !one.loose);
// The same for the row's hover card, which has room to say what the numbers are, and has changed lines as counts before it.
export function spelled(row) {
  if (row.state === "lines") return stateOf("lines").says;
  if (row.state === "push") return `${count(row.count, "commit")} to push`;
  if (row.state === "joined") return `${count(row.count, "commit")} in ${row.into}`;
  return wordsOf(row);
}

// What a session has in hand, in a few words each, for the card that says it stopped on you: "+20 −11 in 2 commits to push". Only
// what Git and GitHub said, and what CI came to only while nothing newer was made here, pushed or not, that it never ran on.
export function holdsOf(row) {
  const all = row ? [row, ...row.also] : [],
    here = all.filter(({ state }) => ["push", "lines"].includes(state)),
    first = all.find((one) => !one.older);
  if (here.length)
    return here.map((one) => {
      const { added, removed } = countsOf(one);
      return [[added, removed].filter(Boolean).join(" "), spelled(one)]
        .filter(Boolean)
        .join(one.state === "push" ? " in " : " ");
    });
  return first
    ? [
        spelled(first),
        first.number && RUNS[first.ci] && first.ci !== first.state && named(first.ci, first.where),
      ].filter(Boolean)
    : [];
}

// What CI came to for a row, or null for one with no run of its own, as { state, says, url } for the last step. `holds` is
// whether the work can't go in until it passes.
const RUNS = {
  running: "running",
  checking: "running",
  failed: "failed",
  stopped: "stopped",
  unrun: "unrun",
  replaced: "unrun",
  passed: "passed",
};
function ciOf(row, holds = false, seenTo = false) {
  const its = row?.number ? row.ci : row?.state,
    state = RUNS[its];
  if (!state) return null;
  return {
    state,
    says: holds && state === "running" ? "Waiting on GitHub for CI" : named(its, row.where),
    ...(seenTo && { quiet: true }),
    url: row.url,
  };
}

// The five steps for a row, or for a session with no row of its own (null), and null for one with nothing to say it's on a piece of
// work: no row, no step it named, nothing shipped. A session's write-up is saved as plan.md too, so a plan file says that only until
// it's `settled`, with nothing left in it for you. `plan` is whether it has one, `label` what its session said of itself, and `shipped` what it did last, when that's live, as its log entry.
// Any row is proof of a change, and one on the main branch has shipped, whatever CI says of it: that goes on the last step. A step
// its session named is behind it once the work has got past it.
// `ready` is work at rest that's only left to push, which is at the last step, as an approved pull request is, and not still at Build.
// `anew` is a session that went back to the start since it pushed the row, so that's behind it, and only a failure there still counts.
export function stepsFor(
  given,
  { plan = false, settled = false, label = null, shipped = null, ready = false, anew = false, seenTo = false } = {},
) {
  if (given?.parked) return null;
  const row = anew && given?.main ? (given.also?.find((one) => !one.url) ?? null) : given,
    kept = anew && given?.main && !stateOf(given.state).loud ? null : given;
  const said = labelled(label),
    done = [plan && "plan", ...(said?.done ?? [])].filter(Boolean);
  // `live` is there for one pushed or merged, and says whether CI passed.
  if (!row)
    return shipped
      ? stepsOf({
          now: null,
          done: [...done, said?.now, shipped.live && "build"],
          ci: shipped.live === "passed" ? { state: "passed", says: stateOf("passed").says } : null,
        })
      : said || (plan && !settled)
        ? stepsOf({ now: said?.now ?? "plan", done, ci: ciOf(kept, false, seenTo) })
        : null;
  const { state, number, main } = row,
    its = stateOf(state),
    approved = state === "approved" || row.review === "approved"; // One whose CI failed is still approved.
  done.push("build");
  if (approved) done.push("review");
  // On the main branch it's live. On another it still has to get there: a pull request through its review, and any other push as
  // soon as CI passes, unless its session is still on something else.
  const now =
    main && state !== "joined"
      ? null
      : approved || state === "passed" || ready
        ? "shipped"
        : number
          ? "review"
          : RUNS[state]
            ? (said?.now ?? "shipped")
            : its.step;
  // Changes someone asked for are where the work stands, whatever its session said before.
  const at = now && said && state !== "changes" ? laterOf(now, said.now) : now;
  if (said && (!at || laterOf(at, said.now) !== said.now)) done.push(said.now);
  return stepsOf({
    now: at,
    done,
    expected: number ? ["review"] : [],
    ci: ciOf(kept, Boolean(number) || at === "shipped", seenTo),
  });
}

// What the activity log should hear of, from what the script answered: each push CI is done with, and
// each merged pull request, as { key, was, push, run, by, folder, args } for the `activity` command, where `was` is the key a push
// had before it named the repo and the branch, so what was told by it isn't told again. Words that could start
// with a dash go after an =, or it would take them for an option. It leaves out what
// isn't on a main branch, and knows a push that push-watch told it of already.
export function newsOf({ folders = {}, repos = {} }, sessions, now) {
  const news = new Map(),
    names = (all) => all.map((s) => s.name).join(", "),
    recent = (one) => now - one.at < FAILED_MS;
  for (const [repo, { pushes = [], merged = [] }] of Object.entries(repos)) {
    const here = sessions.filter((s) => folders[s.folder]?.repo === repo),
      folder = here.length && folders[here[0].folder].checkout;
    if (!folder) continue;
    for (const push of pushes.filter((one) => recent(one) && ["passed", "failed"].includes(one.state))) {
      const by = names(
        here.filter((s) =>
          (folders[s.folder].made ?? []).some(([sha, at]) => sha === push.sha && s.since <= at * 1000 + 999),
        ),
      );
      // By the repo its runs are in, since a fork's checkout can list its source's pushes too. Of two checkouts that
      // list it, the one with the session that made it tells it.
      const key = `${push.from} ${push.sha} ${push.branch} ${push.state}`;
      if (!news.has(key) || (by && !news.get(key).by))
        news.set(key, {
          key,
          by,
          push: `${push.from} ${push.sha} ${push.branch} `,
          ...(push.state === "failed" && { run: push.url }),
          was: `${push.sha} ${push.state}`,
          folder,
          at: push.at,
          args: [
            "pushed",
            push.state,
            "--branch",
            push.branch,
            "--commit",
            push.sha,
            "--since",
            String(Math.floor(push.pushed / 1000)),
            "--at",
            String(push.at),
            "--link",
            push.url,
            `--title=${push.title}`,
            `--by=${by}`,
          ],
        });
    }
    for (const pr of merged.filter(recent))
      news.set(pr.url, {
        key: pr.url,
        folder,
        at: pr.at,
        args: [
          "merged",
          pr.url,
          "--branch",
          pr.branch,
          "--at",
          String(pr.at),
          `--title=${pr.title}`,
          `--more=${pr.about ?? ""}`,
          `--by=${names(here.filter((s) => folders[s.folder].branch === pr.branch))}`,
        ],
      });
  }
  return [...news.values()].sort((a, b) => a.at - b.at);
}

const asked = (nameOf) =>
  terminals()
    .filter((k) => k.state === "live" && k.program?.agent && k.cwd && !k.address.includes("/"))
    .map((k) => ({ address: k.address, name: nameOf(k), folder: k.cwd, since: k.created_ms ?? 0 }));

// What was last said of any folder of `repo`.
const stateIn = (folders, repo) => Object.values(folders).find((at) => at?.repo === repo);

// How long a repo stays on the list after someone was last at work on it, and how often GitHub is asked about one that no session here is in:
// each look is some five calls for each repo, and GitHub gives so many an hour.
const WORKED_MS = 7 * 24 * 60 * 60_000,
  QUIET_MS = 5 * 60_000;
// How long the rows are kept with nothing new. What goes by age here counts in hours.
const KEPT_MS = 10_000;
// { [repo]: { folder, at } }, the folder to ask from and when it was last worked on, to the hour, so it isn't written at every look.
const WORKED = "pipeline.worked",
  WORKED_MOST = 50,
  HOUR_MS = 60 * 60_000;
// The last sign that a session in the cloud was at work, as far as anyone here knows (cloud.js).
const signOf = ({ state, seen, push, started }) => Math.max((state && seen) || 0, push?.at || 0, started || 0);
const isRepo = (repo, { host, owner, repo: name }) =>
  isIn(repo.toLowerCase(), { host: (host ?? "github.com").toLowerCase(), repo: `${owner}/${name}` });

// The repos still looked in that the script had no answer about.
const kept = (folders, repos = {}) =>
  Object.fromEntries(
    Object.values(folders)
      .filter((at) => at?.repo in repos)
      .map((at) => [at.repo, repos[at.repo]]),
  );

// What of `news` the log hasn't heard, going by `told`, the marks of what it was told, oldest first. Of a push it's the last
// one that counts, so a run that fails after the push passed is news, and so is a pass later than that failure. An
// earlier pass only means the failed run is gone from GitHub's answer, as when the next nightly one found no Mac, so
// a nightly failure stands until a later push passes. A failure told before its mark had the run and the time stands for any run.
export function untold(news, told) {
  const known = new Set(told);
  return news.flatMap((one) => {
    const { key, run, at } = one,
      last = one.push && told.findLast((mark) => mark.startsWith(one.push)),
      failed = Number(last?.split(" ").at(-1));
    const heard = !last
      ? known.has(key) || known.has(one.was)
      : last === key || (run ? last.startsWith(`${key} ${run} `) : failed ? at <= failed : known.has(key));
    return heard ? [] : [{ ...one, mark: run ? `${key} ${run} ${at}` : key }];
  });
}

async function parkedPulls(last) {
  try {
    const text = await readTextFile(`${userHome()}/.config/tc/parked.json`);
    if (text == null) return [];
    const list = JSON.parse(text.replace(/^\uFEFF/, ""));
    if (
      Array.isArray(list) &&
      list.every(
        (one) =>
          pullOf(one?.pr) &&
          typeof one.sha === "string" &&
          /^[a-f0-9]{40}$/i.test(one.sha) &&
          typeof one.why === "string" &&
          one.why.trim(),
      )
    )
      return list.map(({ pr, sha, why }) => ({ pr, sha: sha.toLowerCase(), why }));
  } catch {}
  warn("pipeline", "Couldn't read parked.json");
  return last ?? [];
}

export class Pipeline {
  // `inCloud` gives the sessions in the cloud (cloud.js).
  constructor(cx, persist, nameOf, inCloud = () => [], ownPrs = () => []) {
    this.persist = persist;
    this.nameOf = nameOf;
    this.inCloud = inCloud;
    this.ownPrs = ownPrs;
    this.askedAt = new Map(); // When GitHub was last asked about each repo.
    this.after = new Map(); // Turn ends that a look already in progress could miss.
    this.heard = undefined; // When each repo last answered, from the first look on (`lapsedIn`).
    this.tried = new Set(); // The folders last asked about, so one that gives no answer isn't asked on every draw.
    // What was last answered, so a new copy of the sidebar draws it on its first frame.
    try {
      this.found = JSON.parse(localStorage.getItem("pipeline")) ?? {};
    } catch {
      this.found = {};
    }
    try {
      this.worked = JSON.parse(localStorage.getItem(WORKED)) ?? {};
    } catch {
      this.worked = {};
    }
    if (!persist) return;
    everyApart(cx, EVERY_MS, 1, (cx) => {
      if (window()?.visible) this.refresh(cx);
    });
    soon(cx, (cx) => this.refresh(cx));
  }

  get folders() {
    return this.found.folders ?? {};
  }
  // Every draw of the sidebar asks, so they're worked out again only once something they're made from has changed, or `KEPT_MS` on, since a row also
  // goes by how old it is. They're everyone's, so nobody may change one.
  rows(now = Date.now()) {
    const sessions = asked(this.nameOf),
      quiet = this.quiet(sessions, now),
      own = this.ownPrs(),
      from = [this.found, dismissals(), Math.floor(now / KEPT_MS), JSON.stringify([sessions, quiet]), ...own];
    if (from.length !== this.madeFrom?.length || from.some((one, i) => one !== this.madeFrom[i])) {
      this.made = pipelineRows(this.found, sessions, now, quiet, own);
      this.madeFrom = from;
    }
    return this.made;
  }

  // Each repo worked on lately that none of `sessions` is in, as { repo, folder }, without those you hid.
  quiet(sessions, now = Date.now()) {
    const here = new Set(sessions.map(({ folder }) => this.folders[folder]?.repo));
    return Object.entries(this.worked).flatMap(([repo, { folder, at }]) =>
      now - at < WORKED_MS && !here.has(repo) && !isHidden(repo) ? [{ repo, folder }] : [],
    );
  }
  // Notes the repos `folders`, those of the sessions here, are of, and the ones a session in the cloud was at work on since.
  // `looked` is what was said of each folder in this look, by which a repo whose folder is gone or is another's now is left out.
  notes(folders, states, looked, now = Date.now()) {
    const worked = Object.fromEntries(
        Object.entries(this.worked).filter(([repo, { folder }]) => {
          const said = looked[folder];
          return said === undefined || said?.error || said?.repo === repo;
        }),
      ),
      hour = (at) => at - (at % HOUR_MS);
    for (const folder of folders) {
      const at = states[folder];
      if (!at?.repo) continue;
      const stays = at.root ?? at.checkout;
      for (const [repo, one] of Object.entries(worked)) if (one.folder === stays) delete worked[repo];
      worked[at.repo] = { folder: stays, at: hour(now) };
    }
    // It has no folder here, so it only keeps one that a session here was in once.
    for (const one of this.inCloud().filter(({ repo }) => repo))
      for (const [repo, was] of Object.entries(worked))
        if (isRepo(repo, one.repo)) worked[repo] = { ...was, at: Math.max(was.at, hour(Math.min(signOf(one), now))) };
    const next = Object.fromEntries(
      Object.entries(worked)
        .sort(([, a], [, b]) => b.at - a.at)
        .slice(0, WORKED_MOST),
    );
    if (JSON.stringify(next) === JSON.stringify(this.worked)) return;
    this.worked = next;
    localStorage.setItem(WORKED, JSON.stringify(next));
  }

  // Asks again at once when an agent starts in a folder not looked at yet, or ends its turn or the wait
  // after it, since that is when there is a commit or a push to show. Called on each draw.
  due(cx) {
    this.unshown = null; // This draw has it.
    if (!this.persist) return;
    if (isUnsaved()) cx.spawn(saveHidden);
    const busy = (k) => (waitingOnly(k) ? "waiting" : k.status === "working" ? "working" : "");
    const was = this.was ?? new Map(),
      agents = terminals().filter((k) => k.state === "live" && k.program?.agent && !k.address.includes("/"));
    this.was = new Map(agents.map((k) => [k.address, busy(k)]));
    const settled = agents.filter((k) => was.get(k.address) && was.get(k.address) !== busy(k) && busy(k) !== "working");
    for (const k of settled) {
      if (!k.cwd) continue;
      this.after.set(k.cwd, Math.max(this.after.get(k.cwd) ?? 0, k.status_ms || Date.now()));
    }
    const isNew = (folder) => !(folder in this.folders) && !this.tried.has(folder);
    if (
      !this.looked ||
      settled.length ||
      agents.some((k) => k.cwd && isNew(k.cwd)) ||
      this.quiet(asked(this.nameOf)).some(({ folder }) => isNew(folder)) // One you brought back.
    )
      this.refresh(cx);
  }

  // Whether what this look says may have been so for a while: nobody asked meanwhile, or a repo that couldn't be asked now can.
  lapsedIn(repos, now = Date.now()) {
    const heard = (this.heard ??= new Map()),
      isOld = (repo) => !(now - heard.get(repo) < LAPSED_MS),
      ids = ["", ...Object.keys(repos).filter((repo) => !repos[repo].error)], // "" is any look at all.
      is = ids.some(isOld);
    for (const id of ids) heard.set(id, now);
    return is;
  }

  refresh(cx) {
    // Asked again during a look: one more after it, rather than none.
    if (this.asking) {
      this.again = true;
      return;
    }
    if (loading()) return;
    this.looked = true;
    const at = Date.now(),
      sessions = asked(this.nameOf),
      folders = [...new Set(sessions.map((s) => s.folder))],
      due = this.quiet(sessions, at).filter(
        ({ repo, folder }) => !(folder in this.folders) || !(at - this.askedAt.get(repo) < QUIET_MS),
      ),
      // Those of the sessions last, since the last folder of a repo is the one its pushes are read in.
      all = [...new Set([...due.map(({ folder }) => folder), ...folders])];
    this.asking = true;
    this.tried = new Set(all);
    this.again = false;
    // By itself, since GitHub can take its time and this is only a file.
    cx.spawn(async (cx) => {
      if (await readHidden()) cx.notify();
    });
    cx.spawn(async (cx) => {
      try {
        // Awaited with no folders too: a draw can start this, and Herdr refuses a redraw asked for during one.
        const [found, parked] = await Promise.all([
          all.length ? this.look(all) : { folders: {}, repos: {} },
          parkedPulls(this.found.parked),
        ]);
        if (!found) return;
        for (const repo of [...Object.keys(found.repos), ...due.map(({ repo }) => repo)]) this.askedAt.set(repo, at);
        // Only what the sessions here are in says anything of their work.
        const ours = new Set(folders.map((folder) => found.folders[folder]?.repo)),
          theirs = Object.fromEntries(Object.entries(found.repos).filter(([repo]) => ours.has(repo)));
        // One that couldn't be asked, though it could before, leaves what it said then, which is no news.
        if (
          !folders.some((folder) => found.folders[folder]?.error) &&
          !Object.entries(theirs).some(([repo, x]) => x.error && this.found.repos?.[repo]?.prs)
        )
          this.answered = Date.now();
        this.lapsed = this.lapsedIn(theirs);
        for (const { error } of [...Object.values(found.folders), ...Object.values(found.repos)].filter(
          (x) => x?.error,
        ))
          warn("pipeline", error);
        // Signed out or offline: what GitHub said last still stands, beside the new counts.
        const repos = Object.fromEntries(
          Object.entries(found.repos).map(([repo, said]) => [
            repo,
            said.error ? (this.found.repos?.[repo] ?? {}) : said,
          ]),
        );
        // And so does what a folder last was, when git couldn't say this time.
        const now = Object.fromEntries(
          Object.entries(found.folders).map(([folder, said]) => [
            folder,
            said?.error ? (this.folders[folder] ?? null) : said,
          ]),
        );
        this.notes(folders, now, found.folders);
        // One nobody is in stays as it was while it isn't asked about, and when it can't be read. One whose folder is gone goes.
        for (const { repo, folder } of this.quiet(sessions))
          if (!now[folder] && (!(folder in found.folders) || found.folders[folder]?.error)) {
            const was = stateIn(this.folders, repo);
            if (was) now[folder] = was;
          }
        const next = {
          folders: now,
          repos: { ...kept(now, this.found.repos), ...repos },
          ...(parked.length && { parked }),
        };
        cx.spawn(() => this.tell(found));
        if (JSON.stringify(next) === JSON.stringify(this.found)) return;
        const isLines = butLines(next) === butLines(this.found);
        this.found = next;
        localStorage.setItem("pipeline", JSON.stringify(next));
        if (isLines) this.rides(cx);
        else asksFor("the work on GitHub", cx);
      } finally {
        this.asking = false;
        if (this.again) this.refresh(cx);
      }
    });
  }

  // Goes along with the sidebar's next draw, and has one of its own only where none comes by. Agents write all day, so this was one in seven of
  // the draws of a list that takes the window 50ms each time (2027-01-02).
  rides(cx) {
    if (this.unshown) return; // That one shows this too.
    const mine = (this.unshown = {});
    cx.timer.after(RIDES_MS, (cx) => {
      if (this.unshown === mine) asksFor("the lines agents changed", cx);
    });
  }

  // One at a time, oldest first, as they happened. Without the log on this computer there is nobody to tell.
  async tell(found) {
    if (this.telling) return;
    this.telling = true;
    try {
      const told = () => {
        try {
          return JSON.parse(localStorage.getItem(TOLD)) ?? [];
        } catch {
          return [];
        }
      };
      const news = untold(newsOf(found, asked(this.nameOf), Date.now()), told()),
        activity = `${userHome()}/.local/bin/activity`;
      if (!news.length || (await readTextFile(activity).catch(() => null)) == null) return;
      for (const { mark, folder, args } of news) {
        const r = await exec("node", [activity, ...args], { cwd: folder, timeout: TELL_MS }).catch((err) =>
          warn("node activity", err),
        );
        // What it calls misuse (64) never gets better. Anything else is told again with the next look.
        if (r?.code === 0 || r?.code === 64)
          localStorage.setItem(TOLD, JSON.stringify([...told(), mark].slice(-TOLD_MOST)));
        if (r?.code) warn("activity", r.stderr.trim().split("\n")[0]);
      }
    } finally {
      this.telling = false;
    }
  }

  async look(folders) {
    const turns = new Map(this.after);
    const after = turns.size ? [`--after=${JSON.stringify(Object.fromEntries(turns))}`] : [];
    const r = await helper(BADGE, ["--pipeline", ...after, ...folders], { timeout: LOOK_MS }).catch((err) =>
      warn("node badge.mjs --pipeline", err),
    );
    if (!r) return null;
    if (r.code !== 0) return warn("badge.mjs --pipeline", r.stderr.trim());
    try {
      const found = JSON.parse(r.stdout);
      // A failed read still owes this turn a fresh answer. A newer turn can arrive while this one waits.
      for (const [folder, at] of turns) {
        const repo = found.folders[folder]?.repo;
        if (found.repos[repo]?.prs && this.after.get(folder) === at) this.after.delete(folder);
      }
      return found;
    } catch (err) {
      return warn("badge.mjs --pipeline output", err);
    }
  }
}
