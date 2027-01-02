// Prints how many commits you made on each day since a time, in every repo it can find, as JSON:
// { repos: 2, days: { "2026-12-21": { dotfiles: 17 } } }, where `repos` is how many it looked in.
// The Home page runs it as `node commits.mjs <since, in ms> <folder>...` with the folders open in Herdr, and it adds the ones
// Claude Code has been used in. Yours are the ones by the email Git has for that repo.

import { execFile } from "node:child_process";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";

const GIT_MS = 20_000;
export const git = (folder, args) =>
  new Promise((done) =>
    execFile(
      "git",
      ["-C", folder, ...args],
      {
        encoding: "utf8",
        timeout: GIT_MS,
        maxBuffer: 32e6,
        windowsHide: true,
        env: { ...process.env, GIT_NO_LAZY_FETCH: "1" },
      },
      (error, out) => done(error ? "" : out.trim()),
    ),
  );

// The Git folder around a path as the disk spells it, since Windows takes any case, and shared by all of a repo's worktrees, read off the disk since asking Git for each takes seconds on Windows.
export function repoAt(folder) {
  for (let at = resolve(folder); ; at = dirname(at)) {
    const dot = join(at, ".git");
    if (existsSync(dot)) {
      if (statSync(dot).isDirectory()) return { folder: at, repo: realpathSync.native(dot) };
      const own = /^gitdir: (.+)$/m.exec(readFileSync(dot, "utf8"))?.[1].trim();
      if (!own) return null;
      const dir = isAbsolute(own) ? own : join(at, own),
        common = join(dir, "commondir");
      if (!existsSync(dir)) return null; // A worktree whose repo has gone.
      return {
        folder: at,
        repo: realpathSync.native(existsSync(common) ? join(dir, readFileSync(common, "utf8").trim()) : dir),
      };
    }
    if (dirname(at) === at) return null;
  }
}

// Docs needs every worktree path, while Home counts each repo only once.
export function* checkouts(folders) {
  for (const folder of folders) {
    try {
      const found = repoAt(folder);
      if (found) yield found;
    } catch {
      // An unreadable checkout doesn't rule out the others.
    }
  }
}

// What each repo is called: its folder, with as many of those around it as tell it from another. A bare one's folder is itself.
function namesOf(repos) {
  const paths = repos.map((repo) =>
      (basename(repo) === ".git" ? dirname(repo) : repo.replace(/\.git$/, "")).split(/[\\/]/).filter(Boolean),
    ),
    end = (path, n) => path.slice(-n).join("/");
  return paths.map((path) => {
    let n = 1;
    while (n < path.length && paths.some((other) => other !== path && end(other, n) === end(path, n))) n++;
    return end(path, n);
  });
}

// The local day, spelled as the page's own dayOf does (shared/activity.js).
const two = (n) => String(n).padStart(2, "0");
const dayOf = (at) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};

// Each log's commits by day, under its repo's name. One in two clones counts once, for the first repo that has it, and so
// does one rebased or amended, which gets a new ID and keeps its author date and its words. Two repos can hold commits
// alike in both that aren't the same one, so those are matched only within a repo and its clones, which `related` tells.
async function daysIn(logs, names, since, related) {
  const ids = new Set(),
    alike = new Map(),
    days = {};
  for (const [i, log] of logs.entries()) {
    for (const line of log.split("\n").filter(Boolean)) {
      const [, id, made, at] = /^([\da-f]+) ((\d+) .*)$/s.exec(line) ?? [];
      if (!id || at * 1000 < since || ids.has(id)) continue;
      ids.add(id);
      const others = alike.get(made) ?? [];
      if (others.includes(i) || (await Promise.all(others.map((other) => related(other, i)))).some(Boolean)) continue;
      alike.set(made, [...others, i]);
      const day = (days[dayOf(at * 1000)] ??= {});
      day[names[i]] = (day[names[i]] ?? 0) + 1;
    }
  }
  return days;
}

async function commitsOf({ folder }, since) {
  const email = await git(folder, ["config", "user.email"]);
  if (!email) return "";
  // Git's own --since goes by when a commit was last rewritten, which is never before it was made.
  return git(folder, [
    "log",
    "--branches",
    "--remotes",
    "--no-merges",
    "--no-show-signature",
    "--fixed-strings",
    `--author=<${email}>`,
    `--since=${Math.floor(since / 1000)}`,
    "--format=%H %at %s",
  ]);
}

// Whether one of two repos holds the commit the other began with, which for a shallow clone is where it was cut. Finding that
// takes reading a repo's whole history, so it's asked only of repos with commits alike, and once each.
function relatives(repos) {
  const asked = new Map(),
    once = (key, ask) => {
      if (!asked.has(key)) asked.set(key, ask());
      return asked.get(key);
    };
  const firsts = (i) =>
    once(i, async () =>
      (await git(repos[i].folder, ["rev-list", "--max-parents=0", "--branches", "--remotes"]))
        .split("\n")
        .filter(Boolean),
    );
  const holds = async (i, other) => {
    for (const id of await firsts(other)) if (await git(repos[i].folder, ["cat-file", "-t", id])) return true;
    return false;
  };
  return (a, b) => once(`${a} ${b}`, async () => (await holds(a, b)) || holds(b, a));
}

// The folders Claude Code has been used in.
export function known() {
  const folders = new Set();
  for (const dir of [homedir(), join(homedir(), ".claude2")]) {
    try {
      const { projects } = JSON.parse(readFileSync(join(dir, ".claude.json"), "utf8"));
      for (const path of Object.keys(projects ?? {})) folders.add(path);
    } catch {
      // Either account can be absent or still writing.
    }
  }
  return [...folders];
}

export async function commits(since, folders) {
  const repos = new Map();
  for (const found of checkouts(folders)) if (!repos.has(found.repo)) repos.set(found.repo, found);
  const all = [...repos.values()],
    logs = await Promise.all(all.map((repo) => commitsOf(repo, since)));
  return { repos: all.length, days: await daysIn(logs, namesOf([...repos.keys()]), since, relatives(all)) };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(new URL(import.meta.url))) {
  const [since, ...folders] = process.argv.slice(2);
  console.log(JSON.stringify(await commits(Number(since), [...folders, ...known()])));
}
