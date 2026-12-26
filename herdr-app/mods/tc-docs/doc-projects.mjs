// Prints the project of every doc that one is certain for, as JSON: { "c:/users/me/docs/nav/plan.md": "shop" }, by path in small
// letters. The Docs page runs it as `node doc-projects.mjs <docs folder>...` and keeps what it finds, since the page itself reads
// only the log's last days. A project is a repo, by the folder of its main checkout, as in shared/projects.js.
//
// The first of these to name exactly one repo settles it, and one that names two is no answer, so a doc can end up with none:
//   the repo the doc is a file of; an entry of the log that links it, over all the days kept; the worker its folder is named
//   for, by what that one shipped; a commit whose message has its path; the one repo its words link to or have a path in.
// Its title and its subject are never gone by.

import { readFileSync, readdirSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { git, known, repoAt } from "./commits.mjs";

const slashed = (path) => path.replaceAll("\\", "/").replace(/\/+$/, "");
const keyOf = (path, home) =>
  slashed(path.replace(/^~(?=[\\/])/, home))
    .replace(/#.*$/, "")
    .toLowerCase();
const read = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return "";
  }
};
const listed = (folder) => {
  try {
    return readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
  } catch {
    return [];
  }
};

// Each repo once, as { name, roots, folder, web }: the start of a path in it, its own and its worktrees', and "owner/repo" on GitHub.
function reposIn(folders) {
  const repos = new Map();
  for (const folder of folders) {
    let found = null;
    try {
      found = repoAt(folder);
    } catch {
      /* One it can't read is left out. */
    }
    if (!found) continue;
    if (!repos.has(found.repo)) {
      const main = basename(found.repo) === ".git" ? dirname(found.repo) : found.repo.replace(/\.git$/, ""),
        web = /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\s*$/im.exec(read(join(found.repo, "config")))?.[1];
      repos.set(found.repo, { name: basename(main), folder: found.folder, web, roots: new Set([slashed(main)]) });
    }
    repos.get(found.repo).roots.add(slashed(found.folder));
  }
  return [...repos.values()];
}

// What each word was found with, in small letters, and the one repo it was, or null for none or several.
class Said {
  of = new Map();
  add(word, repo) {
    if (!word || !repo) return;
    const key = word.toLowerCase();
    if (!this.of.has(key)) this.of.set(key, new Map());
    this.of.get(key).set(repo.toLowerCase(), repo);
  }
  one(word) {
    const repos = this.of.get(word.toLowerCase());
    return repos?.size === 1 ? [...repos.values()][0] : null;
  }
}

// The log's links and its workers' names. An entry is several lines, and any of them can have its repo.
function fromLog(dir, home) {
  const entries = new Map(),
    links = new Said(),
    names = new Said();
  for (const { name } of listed(dir))
    if (name.endsWith(".jsonl"))
      for (const line of read(join(dir, name)).split("\n")) {
        let said = null;
        try {
          said = JSON.parse(line);
        } catch {
          /* An empty line, or one a full disk cut off. */
        }
        if (typeof said?.id === "string") entries.set(said.id, { ...entries.get(said.id), ...said });
      }
  for (const { repo, by, links: to, commits } of entries.values()) {
    if (typeof repo !== "string") continue;
    if (typeof by === "string") names.add(by, repo);
    for (const link of Array.isArray(to) ? to : [])
      if (typeof link === "string" && !/^https?:/.test(link)) links.add(keyOf(link, home), repo);
    for (const one of Array.isArray(commits) ? commits : [])
      if (typeof one?.session === "string") names.add(one.session, repo);
  }
  return { links, names };
}

const TREES = /[\\/]worktrees[\\/]+([\w.-]+)[\\/]/gi,
  WEB = /github\.com\/([\w-]+\/[\w.-]+)/gi;
function inWords(text, repos, home) {
  const words = text
      .replaceAll("\\", "/")
      .replace(/\/{2,}/g, "/")
      .toLowerCase(),
    webs = new Set([...text.matchAll(WEB)].map(([, web]) => web.toLowerCase().replace(/\.git$|\.$/, ""))),
    trees = new Set([...text.matchAll(TREES)].map(([, name]) => name.toLowerCase()));
  // A path ends where its folder's name does, or "shop" would be in "shop-old" too.
  const has = (path) => words.split(path).some((after, i) => i && !/^[\w-]|^\.\w/.test(after));
  return repos.filter(
    ({ name, web, roots }) =>
      (web && webs.has(web.toLowerCase())) ||
      trees.has(name.toLowerCase()) ||
      [...roots].some((root) => {
        const path = root.toLowerCase(),
          short = path.startsWith(`${home.toLowerCase()}/`) ? `~${path.slice(home.length)}` : null;
        return has(path) || (short && has(short));
      }),
  );
}

export async function projectsOf(docFolders, { home = homedir(), folders = known() } = {}) {
  home = slashed(home);
  const docs = docFolders.flatMap((folder) =>
    listed(folder).flatMap((one) =>
      one.isDirectory() && !one.name.startsWith(".")
        ? listed(join(folder, one.name)).map(({ name }) => ({ path: join(folder, one.name, name), task: one.name }))
        : [{ path: join(folder, one.name), task: null }],
    ),
  );
  const repos = reposIn([...folders, ...docFolders]),
    { links, names } = fromLog(join(home, ".local/state/activity"), home),
    commits = new Said();
  // The docs folder can be a repo of its own, for keeping, and is nobody's project.
  const root = slashed(docFolders[0] ?? "").toLowerCase(),
    ours = repos.filter(({ roots }) => ![...roots].some((one) => one.toLowerCase() === root));
  await Promise.all(
    ours.map(async ({ name, folder }) => {
      const log = await git(folder, [
        "log",
        "--branches",
        "--remotes",
        "--no-show-signature",
        "--grep=docs/",
        "--format=%B",
      ]);
      for (const [path] of log.matchAll(/(?:~|[a-z]:|\/)[^\s`"'()<>]*\/docs\/[^\s`"'()<>]+\.md/gi))
        commits.add(keyOf(path, home), name);
    }),
  );
  const found = {};
  for (const { path, task } of docs) {
    if (!/\.md$/i.test(path)) continue;
    const key = keyOf(path, home),
      inside = ours.find(({ roots }) => [...roots].some((one) => key.startsWith(`${one.toLowerCase()}/`)));
    const sure = inside?.name ?? links.one(key) ?? (task && names.one(task)) ?? commits.one(key);
    const named = sure ? [] : inWords(read(path), ours, home),
      repo = sure ?? (named.length === 1 ? named[0].name : null);
    if (repo) found[key] = repo;
  }
  return found;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(new URL(import.meta.url)))
  console.log(JSON.stringify(await projectsOf(process.argv.slice(2))));
