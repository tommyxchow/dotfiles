// Where the two computers find each other: a git ref of its own in a private repo both can push to. No branch of that repo
// changes, and a note replaces the one before it. There's no secret in it: an address nobody gets in at without the PC's key,
// when it closes, and each side's public key from setup.
import fs from "node:fs";
import { at, find, makeHome, need, readJson, run, Told } from "./shared.mjs";

const ref = (name) => `refs/mac-mode/${name}`;
const hook = process.platform === "win32" ? "NUL" : "/dev/null";
// Nothing asks for a password in a window nobody sees, and this computer's own hooks are for the repos someone works in.
const quiet = { GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", GIT_SSH_COMMAND: "ssh -o BatchMode=yes" };
const author = { GIT_AUTHOR_NAME: "mac-mode", GIT_AUTHOR_EMAIL: "mac-mode@localhost" };
const committer = { GIT_COMMITTER_NAME: "mac-mode", GIT_COMMITTER_EMAIL: "mac-mode@localhost" };

function git(args, input, seconds = 30) {
  const file = need("git", "Install it first.");
  const env = { ...process.env, ...quiet, ...author, ...committer };
  // A checkout this was started from has no say here.
  for (const name of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"]) delete env[name];
  return run(file, ["-c", `core.hooksPath=${hook}`, "--git-dir", at("note.git"), ...args], {
    env,
    input: input ?? "",
    timeout: seconds * 1000,
  }).trim();
}

/** `me/things` is a repo on GitHub, and anything else is what git itself takes. */
export const address = (repo) =>
  /^[\w.-]+\/[\w.-]+$/.test(repo) && !fs.existsSync(repo) ? `https://github.com/${repo}.git` : repo;

function remote() {
  const repo = readJson("config.json")?.repo;
  if (!repo) throw new Told("Mac mode isn't set up on this computer yet. Run: mac-mode setup");
  if (!fs.existsSync(at("note.git"))) {
    makeHome();
    run(find("git"), ["init", "-q", "--bare", at("note.git")]);
  }
  return address(repo);
}
/** What git said, in one line and without a password someone put in the repo's address, for a person. */
const said = (error) => {
  const lines = String(error.stderr || error.message)
    .replaceAll(/\/\/[^/@\s]*@/g, "//")
    .trim()
    .split("\n");
  return lines.find((line) => /^(fatal|error|remote):/.test(line)) || lines.at(-1);
};

/** Puts a note in place of the last one, so it has no history. */
export function put(name, value, seconds) {
  const url = remote();
  try {
    const blob = git(["hash-object", "-w", "--stdin"], `${JSON.stringify(value, null, 2)}\n`);
    const tree = git(["mktree"], `100644 blob ${blob}\tnote.json\n`);
    const commit = git(["commit-tree", tree, "-m", "mac-mode"]);
    git(["push", "-q", "--force", "--no-follow-tags", url, `${commit}:${ref(name)}`], "", seconds);
  } catch (error) {
    throw new Told(`Couldn't write to the repo you gave at setup: ${said(error)}`);
  }
}
/** The note, or undefined when there's none. */
export function get(name) {
  const url = remote();
  try {
    if (!git(["ls-remote", url, ref(name)])) return undefined;
    git(["fetch", "-q", "--no-tags", "--no-write-fetch-head", "--depth=1", url, `+${ref(name)}:${ref(name)}`]);
    return JSON.parse(git(["cat-file", "blob", `${ref(name)}:note.json`]));
  } catch (error) {
    throw new Told(`Couldn't read the repo you gave at setup: ${said(error)}`);
  }
}
/** Takes the notes away. One that isn't there is fine. */
export function drop(names) {
  const url = remote();
  const there = git(["ls-remote", url, "refs/mac-mode/*"]);
  const gone = names.filter((name) => there.includes(ref(name)));
  if (gone.length) git(["push", "-q", url, ...gone.map((name) => `:${ref(name)}`)]);
}

/** "me/things" from any way to write a repo on GitHub, like git@github.com:me/things.git. */
export const onGithub = (repo) => /github\.com(?::\d+)?[:/]([\w.-]+\/[\w.-]+?)(\.git)?\/?$/i.exec(address(repo))?.[1];

/** Whether anyone at all can read a repo on GitHub, or undefined when GitHub doesn't say. */
export async function isPublic(repo) {
  // One that's elsewhere can't be asked.
  const name = onGithub(repo);
  if (!name) return false;
  try {
    // Asked as nobody, so a private one answers 404.
    const answer = await fetch(`https://api.github.com/repos/${name}`, { signal: AbortSignal.timeout(15_000) });
    return answer.status === 200 ? true : answer.status === 404 ? false : undefined;
  } catch {
    return undefined;
  }
}
