// Prints when each of your commits since Monday was made, in every repo it can find, as JSON: { repos, times }.
// The Home page runs it as `node week.mjs <monday, in ms> <folder>...` with the folders open in Herdr, and it adds the ones
// Claude Code has been used in. Yours are the ones by the email Git has for that repo.

import { execFile } from "node:child_process";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";

const GIT_MS = 20_000;
const git = (folder, args) => new Promise((done) => execFile("git", ["-C", folder, ...args], { encoding: "utf8", timeout: GIT_MS, maxBuffer: 32e6, windowsHide: true }, (error, out) => done(error ? "" : out.trim())));

// The Git folder around a path as the disk spells it, since Windows takes any case, and shared by all of a repo's worktrees, read off the disk since asking Git for each takes seconds on Windows.
export function repoAt(folder) {
  for (let at = resolve(folder); ; at = dirname(at)) {
    const dot = join(at, ".git");
    if (existsSync(dot)) {
      if (statSync(dot).isDirectory()) return { folder: at, repo: realpathSync.native(dot) };
      const own = /^gitdir: (.+)$/m.exec(readFileSync(dot, "utf8"))?.[1].trim();
      if (!own) return null;
      const dir = isAbsolute(own) ? own : join(at, own), common = join(dir, "commondir");
      if (!existsSync(dir)) return null; // A worktree whose repo has gone.
      return { folder: at, repo: realpathSync.native(existsSync(common) ? join(dir, readFileSync(common, "utf8").trim()) : dir) };
    }
    if (dirname(at) === at) return null;
  }
}

// One pushed after a rebase, or in two clones, is there twice with one author date, so it counts once.
export function timesIn(logs, since) {
  return [...new Set(logs.join("\n").split("\n").filter(Boolean))].map((line) => Number(line.slice(0, line.indexOf(" "))) * 1000).filter((at) => at >= since);
}

async function commitsOf({ folder }, since) {
  const email = await git(folder, ["config", "user.email"]);
  if (!email) return "";
  // Git's own --since goes by when a commit was last rewritten, which is never before it was made.
  return git(folder, ["log", "--branches", "--remotes", "--no-merges", "--fixed-strings", `--author=<${email}>`, `--since=${Math.floor(since / 1000)}`, "--format=%at %s"]);
}

function known() {
  try { return Object.keys(JSON.parse(readFileSync(join(homedir(), ".claude.json"), "utf8")).projects ?? {}); } catch { return []; }
}

export async function week(since, folders) {
  const repos = new Map();
  for (const folder of folders) {
    let found = null;
    try { found = repoAt(folder); } catch { /* One it can't read is left out. */ }
    if (found && !repos.has(found.repo)) repos.set(found.repo, found);
  }
  return { repos: repos.size, times: timesIn(await Promise.all([...repos.values()].map((repo) => commitsOf(repo, since))), since).sort((a, b) => a - b) };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(new URL(import.meta.url))) {
  const [since, ...folders] = process.argv.slice(2);
  console.log(JSON.stringify(await week(Number(since), [...folders, ...known()])));
}
