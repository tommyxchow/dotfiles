// What's known here about a link to GitHub, for the few words on resting on one (link-says.js). It's all out of what the sidebar
// already has, the activity log and its own look at GitHub, so nothing is asked for a link, and one that's in neither is only an address.

// The sidebar tells it (tell.js) under this name, as a Map by `linkKey`, each { what, title, icon, color, says, at }: `what` is "Commit on GitHub", "CI run on
// GitHub" or "Pull request #12 on GitHub", `says` where it stands, and `at` when it came to that.
export const LINKS = "tc.links";

// Names a commit, a run or a pull request the same however its address is written, or null for any other link. Docs shorten a commit to
// seven letters and up.
export function linkKey(url) {
  const [, repo, kind, id] =
    /^https?:\/\/[^/]+\/([^/]+\/[^/]+)\/(commit|actions\/runs|pull)\/([0-9a-f]+)/i.exec(url ?? "") ?? [];
  if (!repo) return null;
  return kind === "commit"
    ? id.length >= 7
      ? `commit ${id.slice(0, 7).toLowerCase()}`
      : null
    : kind === "pull"
      ? `${repo.toLowerCase()}#${id}`
      : `run ${id}`;
}

const PASSED = { icon: "mods/tc-side/check-bold.svg", color: "finished", says: "CI passed" },
  FAILED = { icon: "mods/tc-side/circle-x.svg", color: "wrong", says: "CI failed" };

const COMMIT = "Commit on GitHub"; // It says where a press goes, since a link in a sentence has no arrow.
// Out of the log's lines, the oldest first: each push names its commits and its runs, and a merge its pull request.
export function linksIn(lines) {
  const known = new Map(),
    passes = new Map(),
    failed = [];
  for (const { push, merged, title, at, links, commits, sha, repo, branch } of lines) {
    if (merged && linkKey(merged))
      known.set(linkKey(merged), {
        what: `Pull request #${/\d+$/.exec(linkKey(merged))[0]} on GitHub`,
        title,
        icon: "mods/tc-side/git-pull-request.svg",
        color: "finished",
        says: "merged",
        at,
      });
    if (!push) continue;
    const where = `${repo} ${branch}`,
      stands = { ...(push === "passed" ? PASSED : FAILED), at };
    if (push === "passed") passes.set(where, at);
    for (const [key, what, its] of [
      ...(commits?.length ? commits : [{ sha, title }]).map((one) => [one.sha?.slice(0, 7), COMMIT, one.title]),
      ...(links ?? []).map((link) => [linkKey(link), "CI run on GitHub", title]),
    ]) {
      if (!key || !its) continue;
      const fact = { what, title: its, ...stands };
      known.set(what === COMMIT ? `commit ${key}` : key, fact);
      if (push === "failed") failed.push([fact, where]);
    }
  }
  // Main was put right since, so nothing is left to do about it, and a cross would say there is.
  for (const [fact, where] of failed)
    if (passes.get(where) > fact.at)
      Object.assign(fact, { ...PASSED, says: "CI failed then passed", at: null, color: "muted" });
  return known;
}
