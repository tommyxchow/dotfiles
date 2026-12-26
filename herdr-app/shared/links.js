// What's known here about a link to GitHub, for the few words on resting on one (link-says.js). It's all out of what the sidebar
// already has, the activity log and its own look at GitHub, so nothing is asked for one that's here. link-looks.js asks for the rest.

import { beganIn, partsOf, pushOf, toEnd, weighed } from "./activity.js";
import { byDay, same } from "./by-day.js";

// The sidebar tells it (tell.js) under this name, as a Map by `linkKey`, each { what, title, icon, color, says, at }: `what` is "Commit on GitHub", "CI run on
// GitHub" or "Pull request #12 on GitHub", `says` where it stands, and `at` when it came to that.
export const LINKS = "tc.links";

// Names a commit, a run or a pull request the same however its address is written, or null for any other link. Docs shorten a commit to
// seven letters and up. The site is part of the name, since any site can have an address that ends like one of ours.
const siteOf = (url) => /^https?:\/\/([^/]+)\//i.exec(url ?? "")?.[1].toLowerCase() ?? "github.com";
const commitKey = (site, sha) => `${site} commit ${sha.slice(0, 7).toLowerCase()}`;
export function linkKey(url) {
  const [, repo, kind, id] =
      /^https?:\/\/[^/]+\/([^/]+\/[^/]+)\/(commit|actions\/runs|pull)\/([0-9a-f]+)/i.exec(url ?? "") ?? [],
    site = siteOf(url);
  if (!repo) return null;
  if (kind === "commit") return id.length >= 7 ? commitKey(site, id) : null;
  return kind === "pull" ? `${site}/${repo.toLowerCase()}#${id}` : `${site} run ${id}`;
}

const PASSED = { icon: "mods/tc-side/check-bold.svg", color: "finished", says: "CI passed" },
  FAILED = { icon: "mods/tc-side/circle-x.svg", color: "wrong", says: "CI failed" };

const COMMIT = "Commit on GitHub"; // It says where a press goes, since a link in a sentence has no arrow.
// Out of the log's lines, the oldest first: each push names its commits and its runs, and a merge its pull request. In steps, since a week of
// them takes 45ms.
export function* linksInSteps(given) {
  return (yield* linksByDay([partsOf(given)])).links;
}
// From the parts of each day (activity.js), and what this gave last time (by-day.js). A later line can say another began sooner, or that
// it settled nothing, so a day is gone through again where that changed for one of its own.
export function* linksByDay(parts, was = null) {
  const days = parts.map(({ linked }) => linked);
  if (was && days.length === was.linked.length && days.every((day, i) => same(day, was.linked[i]))) return was;
  const lines = weighed(days.flat());
  yield;
  const began = beganIn(lines);
  let at = 0;
  const fold = yield* byDay(
    days.map((day) => day.map((line) => [line, lines[at++].push, began.get(pushOf(line))])),
    was?.fold,
    {
      none: () => ({ known: new Map(), passes: new Map(), failed: [] }),
      copy: ({ known, passes, failed }) => ({ known: new Map(known), passes: new Map(passes), failed: [...failed] }),
      step: linksOf,
      isSame: same,
    },
  );
  const { known, passes, failed } = fold.now,
    links = new Map(known);
  // Main was put right by a push made after it, or the same one tried again, so nothing is left to do about it, and a cross would say there
  // is. CI can end in another order than the pushes were made in.
  for (const { key, fact, where, since } of failed) {
    const pass = passes.get(where);
    if (known.get(key) === fact && (pass?.since > since || (pass?.since === since && pass.at > fact.at)))
      links.set(key, { ...fact, ...PASSED, says: "CI failed then passed", at: null, color: "muted" });
  }
  return { linked: days, fold, links };
}
function linksOf({ known, passes, failed }, [line, push, since]) {
  const { merged, title, at, links, commits, sha, repo, branch } = line;
  if (merged && linkKey(merged))
    known.set(linkKey(merged), {
      what: `Pull request #${/\d+$/.exec(linkKey(merged))[0]} on GitHub`,
      title,
      icon: "mods/tc-side/git-pull-request.svg",
      color: "finished",
      says: "merged",
      at,
    });
  if (!push || push === "unknown") return; // One that doesn't settle it leaves what was known.
  const where = `${repo} ${branch}`,
    site = siteOf(links?.find((link) => linkKey(link))),
    stands = { ...(push === "passed" ? PASSED : FAILED), at };
  if (push === "passed") if (!(passes.get(where)?.since > since)) passes.set(where, { since, at });
  for (const [key, what, its] of [
    // A push names its runs, on the site its commits are on too, and maybe a deploy that's somewhere else. A check with no
    // page of its own has the commit's.
    ...(commits?.length ? commits : [{ sha, title }]).map((one) => [
      one.sha && commitKey(site, one.sha),
      COMMIT,
      one.title,
    ]),
    ...(links ?? [])
      .filter((link) => link.includes("/actions/runs/"))
      .map((link) => [linkKey(link), "CI run on GitHub", title]),
  ]) {
    if (!key || !its) continue;
    const fact = { what, title: its, ...stands };
    known.set(key, fact);
    if (push === "failed") failed.push({ key, fact, where, since });
  }
}
export const linksIn = (given) => toEnd(linksInSteps(given));
