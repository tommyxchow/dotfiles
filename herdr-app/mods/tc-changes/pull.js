// A pull request read into this checkout, so it can be compared like any commit: what GitHub says of it, and its commits in a ref of its
// own under refs/herdr/pull. No branch is made, moved or switched, since other sessions work in the same checkout. Without gh, or for one
// it can't ask about, git alone does: GitHub keeps every pull request's commits under refs/pull.
//
// What GitHub answers is written by strangers, so a name or a commit out of it is checked before it goes into a command.
// Nothing here is of Herdr's, so Node tests it directly: `git` and `gh` take their arguments and give { code, stdout, stderr }.

import { isIn, placeOf } from "./shared/pull-address.js";

const SHA = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;
const STACK_MOST = 3;
// A ref git takes and that can't be read as an option or as two of them.
export const isRef = (name) =>
  typeof name === "string" &&
  name.length <= 250 &&
  /^[\p{L}\p{N}_][^\p{Cc}\s~^:?*[\\]*$/u.test(name) &&
  !/\.\.|@\{|\/\/|\/\.|\.lock(?:\/|$)|[./]$/.test(name);

const parsed = (said) => {
  try {
    return said?.code === 0 ? JSON.parse(said.stdout) : null;
  } catch {
    return null; // A sign-in page, say.
  }
};
const named = (pr) =>
  Number.isInteger(pr?.number) && pr.number > 0 ? { number: pr.number, title: String(pr.title ?? "") } : null;

// { title, body, base, head, baseName, headName, editedAt, below, above }, or null when GitHub can't be asked. `below` is the one this is
// stacked on, and `above` those stacked on it. `editedAt` is null where GitHub doesn't say when the text last changed, and then `openedAt` is what there is.
export async function askPull(gh, pull) {
  const api = (path, ...fields) =>
    gh(["api", "--hostname", pull.host, "--method", "GET", path, ...fields.flatMap((field) => ["-f", field])]);
  const pr = parsed(await api(`repos/${pull.repo}/pulls/${pull.number}`));
  if (!SHA.test(pr?.head?.sha) || !SHA.test(pr?.base?.sha) || !isRef(pr.base.ref)) return null;
  const [owner, name] = pull.repo.split("/"),
    list = `repos/${pull.repo}/pulls`,
    isOwn = pr.head.repo?.full_name && pr.head.repo.full_name === pr.base.repo?.full_name;
  const [said, under, over] = await Promise.all([
    gh([
      ...["api", "graphql", "--hostname", pull.host],
      ...["-f", `owner=${owner}`, "-f", `name=${name}`, "-F", `number=${pull.number}`],
      ...[
        "-f",
        "query=query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){pullRequest(number:$number){createdAt lastEditedAt}}}",
      ],
    ]),
    pr.base.ref === pr.base.repo?.default_branch
      ? null
      : api(list, "state=open", `head=${owner}:${pr.base.ref}`, "per_page=5"),
    isOwn && isRef(pr.head.ref) ? api(list, "state=open", `base=${pr.head.ref}`, `per_page=${STACK_MOST}`) : null,
  ]);
  const times = parsed(said)?.data?.repository?.pullRequest,
    edited = Date.parse(times?.lastEditedAt ?? times?.createdAt ?? ""),
    opened = Date.parse(pr.created_at ?? "");
  const listed = (answer) => {
    const all = parsed(answer);
    return Array.isArray(all) ? all : [];
  };
  return {
    title: String(pr.title ?? ""),
    body: String(pr.body ?? ""),
    base: pr.base.sha,
    head: pr.head.sha,
    baseName: pr.base.ref,
    editedAt: Number.isNaN(edited) ? null : edited,
    openedAt: Number.isNaN(opened) ? null : opened,
    below: listed(under).map(named).find(Boolean) ?? null,
    above: listed(over).map(named).filter(Boolean).slice(0, STACK_MOST),
  };
}

// The remote of this checkout that the pull request is in, or null.
export async function remoteOf(git, pull) {
  const said = await git(["remote", "-v"]);
  for (const line of said.code === 0 ? said.stdout.split(/\r?\n/) : []) {
    const [, name, url] = /^(\S+)\t(.+?) \(fetch\)(?: \[[^\]]*\])?$/.exec(line) ?? [];
    if (name && isRef(name) && isIn(placeOf(url), pull)) return name;
  }
  return null;
}

// Where its commits are kept. Two repos of one checkout, like a fork and its source, can each have a number 12.
export const refsOf = ({ repo, number }) => `refs/herdr/pull/${repo.replace(/[^\w/-]/g, "-").toLowerCase()}/${number}`;

const sayFor = {
  remote: ({ repo }) => `This checkout has no remote for ${repo}`,
  fetch: ({ number }, said) => `Couldn't get pull request #${number}${said ? `: ${said}` : ""}`,
  base: ({ number }) => `Couldn't tell where pull request #${number} starts`,
};
const lastLine = (text) =>
  (text ?? "")
    .trim()
    .split(/\r?\n/)
    .filter((line) => /^(?:fatal|error):/.test(line))
    .at(-1)
    ?.replace(/^\w+:\s*/, "") ?? "";

// What Changes compares, as { sha, to, pull }: from where the pull request left its base to its last commit. `was` is the last answer, and
// what it fetched isn't fetched again. Throws what to say when it can't be had.
export async function pullBase(git, gh, pull, was = null) {
  const at = refsOf(pull),
    [head, base, merge] = [`${at}/head`, `${at}/base`, `${at}/merge`];
  const has = async (sha) => (await git(["cat-file", "-e", `${sha}^{commit}`])).code === 0,
    commitOf = async (name) => {
      const said = await git(["rev-parse", "--verify", "--quiet", `${name}^{commit}`]);
      return said.code === 0 ? said.stdout.trim() : null;
    };
  // Its own refs and nothing else: with no refmap, the remote's branches aren't moved here on the side.
  let remote;
  const fetch = async (...refs) =>
    git([
      ...["-c", "credential.interactive=false", "fetch", "--quiet", "--no-tags", "--no-prune", "--no-write-fetch-head"],
      ...["--no-recurse-submodules", "--no-auto-maintenance", "--refmap=", remote, ...refs],
    ]);
  const facts = (await askPull(gh, pull)) ?? was?.facts ?? null;
  let to = facts?.head ?? null,
    from = facts?.base ?? null;
  if (!to || !(await has(to)) || !(await has(from))) {
    remote = await remoteOf(git, pull);
    if (!remote) throw new Error(sayFor.remote(pull));
    const wants = [`+refs/pull/${pull.number}/head:${head}`];
    const both = facts
      ? [...wants, `+refs/heads/${facts.baseName}:${base}`]
      : [...wants, `+refs/pull/${pull.number}/merge:${merge}`];
    // The base branch may be gone once it's merged, and there's no trial merge of one with conflicts.
    let said = await fetch(...both);
    if (said.code !== 0) said = await fetch(...wants);
    if (said.code !== 0 && !(to && (await has(to)))) throw new Error(sayFor.fetch(pull, lastLine(said.stderr)));
    const got = await commitOf(head);
    // Pushed to between the two answers, or no answer of GitHub's: what git has is what there is.
    if (!to || !(await has(to))) to = got;
    if (!to) throw new Error(sayFor.fetch(pull));
    if (facts && !(await has(from))) {
      await fetch(from);
      if (!(await has(from))) from = await commitOf(base);
    }
    if (!facts) {
      // GitHub's own trial merge has the base as its first parent. There's none of one with conflicts.
      const defaults = ["HEAD", "main", "master"].map((name) => `refs/remotes/${remote}/${name}`);
      for (const name of [`${merge}^1`, ...defaults]) from ??= await commitOf(name);
    }
  }
  const met = from ? await git(["merge-base", from, to]) : null,
    sha = met?.code === 0 ? met.stdout.trim() : null;
  if (!sha) throw new Error(sayFor.base(pull));
  return { sha, to, facts };
}

// How many of its commits came after the last one a review read, or null where that one is no longer among them, as after a rebase.
export async function commitsSince(git, { sha, to }, last) {
  const said = await git(["merge-base", "--is-ancestor", last, to]);
  if (said.code !== 0) return null;
  const after = await git(["rev-list", "--count", `${last}..${to}`, `^${sha}`]);
  return after.code === 0 ? Number(after.stdout.trim()) || 0 : null;
}
// How many of its commits were made after its list was written, by when each was last committed, which a rebase makes anew.
export async function commitsAfter(git, { sha, to }, at) {
  const said = await git(["log", "--format=%ct", `${sha}..${to}`]);
  return said.code === 0 ? said.stdout.split(/\s+/).filter((time) => time && Number(time) * 1000 > at).length : 0;
}
