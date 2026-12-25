// Where lines counted in a commit are in the file as it is now. Changes can show a file as a commit has it (Unpushed, one commit, a
// pull request), and whoever its line numbers go to opens the file itself, which has moved on by whatever came after.

import { hunkRange } from "./diff.js";

const SPAN = /^(\d+)(?:-(\d+))?$/; // Not the old numbering, which says so itself.

// "46-47" as it is after `diff`, which shows no lines around its changes (-U0), or null where one of them was changed or removed.
export function linesAfter(lines, diff) {
  const [, from, to = from] = SPAN.exec(lines).map((n) => (n === undefined ? undefined : +n)),
    hunks = diff
      .split("\n")
      .filter((line) => line.startsWith("@@ "))
      .map(hunkRange);
  if (hunks.some(({ old }) => old.first <= old.last && old.first <= to && old.last >= from)) return null;
  const now = (n) =>
    hunks
      .filter(({ old }) => old.first <= n)
      .reduce((at, { old, new: put }) => at + (put.last - put.first) - (old.last - old.first), n);
  return from === to ? `${now(from)}` : `${now(from)}-${now(to)}`;
}

// The comments with the numbers their lines have now. One whose lines aren't in the file any more, or that's on work this folder
// isn't on, says which commit its numbers are from. `git` runs in their folder.
export async function linesNow(comments, git) {
  const held = new Map(), // Whether what's checked out has a commit in it.
    has = (sha) => {
      if (!held.has(sha))
        held.set(
          sha,
          git(["merge-base", "--is-ancestor", sha, "HEAD"]).then((r) => r.code === 0),
        );
      return held.get(sha);
    };
  return Promise.all(
    comments.map(async (c) => {
      if (!c.at || !SPAN.test(c.lines)) return c;
      const said = (await has(c.at))
          ? await git([
              "--literal-pathspecs",
              "diff",
              "-U0",
              "--no-color",
              "--no-ext-diff",
              "--no-textconv",
              c.at,
              "--",
              c.path,
            ])
          : null,
        lines = said?.code === 0 ? linesAfter(c.lines, said.stdout) : null;
      return { ...c, lines: lines ?? `${c.lines} in commit ${c.at.slice(0, 7)}` };
    }),
  );
}
