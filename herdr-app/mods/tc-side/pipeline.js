// Work on its way out, a row each, worst first, which work.js gives to its agent. It looks in the
// folder of every agent on this computer, and asks GitHub for your recent pushes and open pull
// requests in those repos (`node badge.mjs --pipeline`). sections.js draws the rows. What went live or
// failed there is handed to the activity log, which is how a pull request merged on GitHub gets in it.
//
// To tune it, as a work fork would, change what is above the line below: the states, their
// order and words, which of them the folded sidebar counts, and how long a push stays.

import { exec, readTextFile, window } from "herdr";
import { terminals } from "./shared/one-read.js";
import { soon } from "./shared/lists.js";
import { DOCS_ICONS, loading, userHome } from "./parts.js";
import { BADGE, warn } from "./tc.js";
import { count, thousands } from "./shared/format.js";
import { bare } from "./shared/titles.js";
import { labelled, laterOf, stepsOf } from "./shared/steps.js";
import { waitingOnly } from "./shared/waiting.js";
import { isDismissed } from "./shared/failures.js";
import { helper } from "./shared/where.js";
import { projectNamed } from "./projects.js";

const OWN = "mods/tc-side";
// Worst first. `color` is a theme color's name, for the icon; `loud` gives it to the words too, and
// `folded` counts it on the folded sidebar, where only what you'd act on or wait for is.
// `step` is the one of the five (shared/steps.js) that the state is at.
export const STATES = [
  {
    id: "failed",
    says: "CI failed",
    step: "shipped",
    icon: `${OWN}/circle-x.svg`,
    color: "error_words",
    loud: true,
    folded: true,
  },
  {
    id: "stopped",
    says: "CI cancelled",
    step: "shipped",
    icon: `${OWN}/circle-x.svg`,
    color: "error_words",
    loud: true,
    folded: true,
  },
  {
    id: "changes",
    says: "changes requested",
    step: "review",
    icon: `${OWN}/git-pull-request.svg`,
    color: "error_words",
    loud: true,
    folded: true,
  },
  {
    id: "approved",
    says: "approved",
    step: "review",
    icon: `${DOCS_ICONS}/circle-check.svg`,
    color: "finished",
    folded: true,
  },
  {
    id: "running",
    says: "CI running",
    step: "shipped",
    icon: `${OWN}/circle-dashed.svg`,
    color: "working",
    folded: true,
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
  { id: "checking", says: "CI running", step: "shipped", icon: `${OWN}/circle-dashed.svg`, color: "muted" },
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
];
// Long enough to be seen between two looks at the sidebar; after that Activity tells it.
const PASSED_MS = 60 * 60_000;
// A week, so Monday still shows Friday's. One nobody fixed by then was left.
const FAILED_MS = 7 * 86400_000;
// A run here takes three minutes or more, so a minute late still catches it running.
const EVERY_MS = 60_000;
// The last answer said nothing of when what's new in it happened, once the one before it is this old.
const LAPSED_MS = 3 * EVERY_MS;
// ---------------------------------------------------------------------------------------------

// Past the script's own limits on each call to GitHub, five in a row at most.
const LOOK_MS = 60_000;
// What the activity log was told, so it's told once. Far more than a week has in every repo.
const TOLD = "pipeline.told",
  TOLD_MOST = 1000,
  TELL_MS = 20_000;

// A fork has its source's commits, so a commit is only told apart within its repo, by the owner and name alone,
// since an SSH alias hides the server's name.
const commitIn = (repo, sha) => `${repo.replace(/^[^/]+\//, "")} ${sha}`;

const rankOf = new Map(STATES.map((state, i) => [state.id, i]));
export const stateOf = (id) => STATES[rankOf.get(id)];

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

// The failed runs with a newer push of their branch in CI, by address. Each repo's pushes are the newest first.
export const testedAgain = ({ repos = {} } = {}) =>
  Object.values(repos).flatMap(({ pushes = [] }) => {
    const testing = new Set();
    return pushes.flatMap(({ state, branch, url }) => {
      if (state === "running") testing.add(branch);
      return FAILURES.has(state) && testing.has(branch) ? [url] : [];
    });
  });

// What the script answered, as rows: { id, state, name, title, number, count, added, removed, url,
// address, whose, also, failure }, where `name` is what the work is, its title or the folder it's in, and `whose` are the addresses it could belong to, the newest first. `sessions` are the agents as { address, name, folder, since }. The work in one
// checkout is one row, its worst state, with the rest of it in `also`. `failure` is what shared/failures.js takes, on a row CI failed.
export function pipelineRows({ folders = {}, repos = {} }, sessions, now) {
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
    live = new Set(checkouts.map(({ at }) => at.repo));
  // `where` it is here: the folder its own branch is in, else the repo's main one.
  const failureOf = (repo, { branch, title, state, where, run, url, main = false, number = null, testing }, own) => {
    const at = (own ?? checkouts.find((one) => one.at.repo === repo)).at;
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
    };
  };
  for (const [repo, { pushes = [], prs = [], merged = [] }] of Object.entries(repos)) {
    if (!live.has(repo)) continue;
    for (const pr of prs) {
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
        review: pr.review,
        ci: FAILURES.has(pr.ci) && !FAILURES.has(state) ? null : pr.ci, // One you dismissed is off its steps too.
        where: pr.where,
        url: pr.url,
        at: pr.at,
      });
    }
    // On main already: pushed there, merged since, or a tag on a commit that's there.
    const onMain = (push) =>
      Boolean(push.main) ||
      merged.some((pr) => pr.branch === push.branch && pr.at >= (push.pushed ?? push.at)) ||
      pushes.some((one) => one.main && one.sha === push.sha);
    // A pull request says what its branch's pushes would.
    const inReview = new Set(prs.map((pr) => pr.branch)),
      testing = new Set(),
      settledBy = new Set(),
      passed = new Set(),
      later = new Set(),
      told = new Set();
    for (const push of pushes) {
      if (inReview.has(push.branch)) continue;
      const own = made.get(commitIn(repo, push.sha)),
        mine = own && `${own.checkout.at.checkout} ${push.branch}`;
      // Once a later push passed, everything in the ones before it did too, but for what only the nightly run tests.
      const old = now - push.at >= (push.state === "passed" ? PASSED_MS : FAILED_MS),
        settled = passed.has(push.branch) && !push.nightly;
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
      if (push.state === "running") testing.add(push.branch);
      // The last failure on a branch says how it stands, so one before it that's no session's here goes with it, dismissed or not. And one on
      // a branch with no folder here was only to try something, unless a session here pushed it.
      const isFailure = FAILURES.has(push.state) && !settled;
      if (isFailure && !own && !push.nightly && (push.away || settledBy.has(push.branch))) continue;
      if (isFailure && !push.nightly && !replaced) settledBy.add(push.branch); // One a newer push replaced says nothing.
      // A checkout's newest push is the one that tells where its work stands. One whose CI never ran proves nothing of those before it,
      // so a failure there still shows.
      const tells = mine && (push.state === "unrun" || (stands && replaced) ? `${mine} unrun` : mine),
        said = told.has(mine) || told.has(tells);
      if (tells) told.add(tells);
      if (over || (said && !push.nightly)) continue;
      // Only now, so what it told of its folder isn't told by an older one.
      if (isFailure && !(stands && replaced) && isDismissed(push.url, now)) continue;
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
        where: push.where,
        checkout: own?.checkout,
        whose: own?.whose,
        title: push.title,
        url: push.url,
        at: push.at,
        pushed: push.pushed,
        main: onMain(push),
        older: Boolean(own?.checkout.at.newest) && own.checkout.at.newest !== push.sha,
      });
      const row = rows.at(-1);
      if (FAILURES.has(row.state))
        row.failure = failureOf(
          repo,
          { ...push, main: onMain(push), testing: testing.has(push.branch) },
          own?.checkout,
        );
    }
  }
  for (const checkout of checkouts) {
    const { ahead, sending, added, removed, lines, files, changed, loose = Boolean(added || removed) } = checkout.at,
      row = {
        checkout,
        folder: checkout.at.checkout,
        name: checkout.at.checkout.split("/").at(-1),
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

  rows.sort((a, b) => rankOf.get(a.state) - rankOf.get(b.state) || b.at - a.at);
  const shown = [],
    known = new Map();
  for (const { checkout, ...row } of rows) {
    const one = { ...row, name: row.name ?? bare(row.title), also: [] },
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
function ciOf(row, holds = false) {
  const its = row?.number ? row.ci : row?.state,
    state = RUNS[its];
  if (!state) return null;
  return {
    state,
    says: holds && state === "running" ? "Waiting on GitHub for CI" : named(its, row.where),
    url: row.url,
  };
}

// The five steps for a row, or for a session with no row of its own (null), and null for one with nothing to say it's on a piece of
// work: no row, no step it named, nothing shipped. A session's write-up is saved as plan.md too, so a plan file says that only until
// it's `settled`, with nothing left in it for you. `plan` is whether it has one, `label` what its session said of itself, and `shipped` what it did last, when that's live, as its log entry.
// Any row is proof of a change, and one on the main branch has shipped, whatever CI says of it: that goes on the last step. A step
// its session named is behind it once the work has got past it.
// `ready` is work at rest that's only left to push, which is at the last step, as an approved pull request is, and not still at Build.
// `oneOff` is a session with no plan that HQ didn't start, which shows only the steps it does (stepsOf in steps.js).
// `anew` is a session that went back to the start since it pushed the row, so that's behind it, and only a failure there still counts.
export function stepsFor(
  given,
  { plan = false, settled = false, label = null, shipped = null, ready = false, anew = false, oneOff = false } = {},
) {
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
          oneOff,
          ci: shipped.live === "passed" ? { state: "passed", says: stateOf("passed").says } : null,
        })
      : said || (plan && !settled)
        ? stepsOf({ now: said?.now ?? "plan", done, oneOff, ci: ciOf(kept) })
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
    oneOff,
    ci: ciOf(kept, Boolean(number) || at === "shipped"),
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

export class Pipeline {
  constructor(cx, persist, nameOf) {
    this.persist = persist;
    this.nameOf = nameOf;
    this.heard = undefined; // When each repo last answered, from the first look on (`lapsedIn`).
    this.tried = new Set(); // The folders last asked about, so one that gives no answer isn't asked on every draw.
    // What was last answered, so a new copy of the sidebar draws it on its first frame.
    try {
      this.found = JSON.parse(localStorage.getItem("pipeline")) ?? {};
    } catch {
      this.found = {};
    }
    if (!persist) return;
    cx.timer.every(EVERY_MS, (cx) => {
      if (window()?.visible) this.refresh(cx);
    });
    soon(cx, (cx) => this.refresh(cx));
  }

  get folders() {
    return this.found.folders ?? {};
  }
  rows(now = Date.now()) {
    return pipelineRows(this.found, asked(this.nameOf), now);
  }

  // Asks again at once when an agent starts in a folder not looked at yet, or ends its turn or the wait
  // after it, since that is when there is a commit or a push to show. Called on each draw.
  due(cx) {
    if (!this.persist) return;
    const busy = (k) => (waitingOnly(k) ? "waiting" : k.status === "working" ? "working" : "");
    const was = this.was ?? new Map(),
      agents = terminals().filter((k) => k.state === "live" && k.program?.agent && !k.address.includes("/"));
    this.was = new Map(agents.map((k) => [k.address, busy(k)]));
    const settled = agents.some((k) => was.get(k.address) && was.get(k.address) !== busy(k) && busy(k) !== "working");
    if (!this.looked || settled || agents.some((k) => k.cwd && !(k.cwd in this.folders) && !this.tried.has(k.cwd)))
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
    const folders = [...new Set(asked(this.nameOf).map((s) => s.folder))];
    this.asking = true;
    this.tried = new Set(folders);
    this.again = false;
    cx.spawn(async (cx) => {
      try {
        // Awaited with no folders too: a draw can start this, and Herdr refuses a redraw asked for during one.
        const found = await (folders.length ? this.look(folders) : { folders: {}, repos: {} });
        if (!found) return;
        // One that couldn't be asked, though it could before, leaves what it said then, which is no news.
        if (
          !Object.values(found.folders).some((x) => x?.error) &&
          !Object.entries(found.repos).some(([repo, x]) => x.error && this.found.repos?.[repo]?.prs)
        )
          this.answered = Date.now();
        this.lapsed = this.lapsedIn(found.repos);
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
        const next = { folders: now, repos: { ...kept(now, this.found.repos), ...repos } };
        cx.spawn(() => this.tell(found));
        if (JSON.stringify(next) === JSON.stringify(this.found)) return;
        this.found = next;
        localStorage.setItem("pipeline", JSON.stringify(next));
        cx.notify();
      } finally {
        this.asking = false;
        if (this.again) this.refresh(cx);
      }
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
    const r = await helper(BADGE, ["--pipeline", ...folders], { timeout: LOOK_MS }).catch((err) =>
      warn("node badge.mjs --pipeline", err),
    );
    if (!r) return null;
    if (r.code !== 0) return warn("badge.mjs --pipeline", r.stderr.trim());
    try {
      return JSON.parse(r.stdout);
    } catch (err) {
      return warn("badge.mjs --pipeline output", err);
    }
  }
}
