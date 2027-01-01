// A pull request's address and the repo it is in, told from words alone, so Node can test it (open-pull.js does the opening).

// Its own page or its list of files, which GitHub has at two addresses. One comment's address, or its checks, are something else to look at, which is only on GitHub.
const PULL =
  /^(https?):\/\/([a-z0-9][a-z0-9.-]*(?::\d+)?)\/([\w-]+)\/([\w.-]+)\/pull\/([1-9]\d{0,9})(?:\/(?:files|changes))?\/?(?:\?[^#]*)?$/i;
// { host, repo, number, url }, or null for any other address. Every part of it is safe in a path, a ref and a command.
export function pullOf(link) {
  const [, scheme, host, owner, name, number] = PULL.exec(link ?? "") ?? [];
  if (!host || /^\.+$/.test(name)) return null;
  const repo = `${owner}/${name}`,
    at = host.toLowerCase();
  return { host: at, repo, number: Number(number), url: `${scheme.toLowerCase()}://${at}/${repo}/pull/${number}` };
}
// The second link in a chat (plugins/doc-links). A terminal doesn't know which repos are here.
const CHANGES_LINK = "#herdr=changes";
export const changesPull = (link) =>
  link?.endsWith(CHANGES_LINK) ? pullOf(link.slice(0, -CHANGES_LINK.length)) : null;
// One address for every way of writing the same pull request, since GitHub takes a repo's name in any capitals.
export const samePull = (link) => {
  const { host, repo, number } = pullOf(link) ?? {};
  return host ? `https://${host}/${repo.toLowerCase()}/pull/${number}` : link;
};

// "github.com/owner/name" for any way of writing a repo's address. Only one with a scheme can
// have a port: in git@host:1234/app, 1234 is the owner.
export const placeOf = (url) =>
  (/^\w+:\/\//.test(url)
    ? url
        .replace(/^\w+:\/\//, "")
        .replace(/^[^@/]+@/, "")
        .replace(/^([^/:]+):\d+\//, "$1/")
    : url.replace(/^[^@/]+@/, "").replace(/^([^/:]{2,}):/, "$1/")
  )
    .replace(/(?:\.git)?\/?$/, "")
    .toLowerCase();
// The places a checkout is fetched from, out of `git remote -v`, which adds what a partial clone leaves out in brackets, with the one it was cloned from first.
export const placesOf = (said) =>
  [...said.matchAll(/^(\S+)\t(.+?) \(fetch\)(?: \[[^\]\n]*\])?\r?$/gm)]
    .sort(([, a], [, b]) => Number(b === "origin") - Number(a === "origin"))
    .map(([, , url]) => placeOf(url))
    .filter((place) => /^[^/]+\/[^/]+\/[^/]+$/.test(place));
// { [place]: { folder, on } } for a press on a pull request, from { repo, top, places } of each folder that's known, where `repo` is
// JSON of the computer and the repo's git folder. A worktree's repo is the checkout it's from, since that one stays. A bare one has no files, so there it's
// the worktree itself. One here goes before
// one on another computer, and one that was cloned from the place before one that only fetches from it too.
export function checkoutsIn(infos) {
  const found = [];
  for (const { repo, top, places } of infos) {
    const [on, dir] = JSON.parse(repo);
    places?.forEach((place, i) =>
      found.push({
        place,
        rank: (on ? 2 : 0) + (i ? 1 : 0),
        folder: /\/\.git\/?$/.test(dir) ? dir.replace(/\/\.git\/?$/, "") : (top ?? dir),
        on: on ?? null,
      }),
    );
  }
  found.sort((a, b) => a.rank - b.rank || (a.folder < b.folder ? -1 : a.folder > b.folder ? 1 : 0));
  const out = {};
  for (const { place, folder, on } of found) out[place] ??= { folder, on };
  return out;
}
// Whether a repo at `place` is the one a pull request is in. An SSH alias hides the server's name, and has no dot in it.
export function isIn(place, { host, repo }) {
  const [, at, name] = /^([^/]+)\/(.+)$/.exec(place) ?? [];
  return name === repo.toLowerCase() && (at === host.replace(/:\d+$/, "") || !at.includes("."));
}

// Where a session's review of it keeps which files to read first, in the shape the pr skill gives a description's own list. It's beside the
// review, in ~/docs, and never posted.
export const splitPath = ({ host, repo, number }, home) =>
  `${home.replace(/[\\/]+$/, "").replaceAll("\\", "/")}/docs/${[
    ...(host === "github.com" ? [] : [host]),
    ...repo.split("/"),
    number,
  ]
    .join("-")
    .replace(/[^\w.-]/g, "-")
    .toLowerCase()}/read-first.md`;
// It's for Changes to read, so Docs leaves it out.
export const isSplit = (path) => /-\d+\/read-first\.md$/.test(path);
// The commit it was reviewed at, which it says on a line of its own.
export const reviewedAt = (text) => /^\W*reviewed at commit\W+([0-9a-f]{7,40})\b/im.exec(text ?? "")?.[1] ?? null;
