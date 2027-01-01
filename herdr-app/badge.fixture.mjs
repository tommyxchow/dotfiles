import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { folderState } from "./badge.mjs";
import { nodeAs } from "./test/node-as.mjs";
import { tempFolder } from "./test/temp-folder.mjs";
import { PATIENCE } from "./test/patience.mjs";

const root = tempFolder("badge-test-");
const who = ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false"];
const git = (cwd, ...args) =>
  execFileSync("git", ["-C", cwd, ...who, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const commit = (cwd, file) => {
  writeFileSync(join(cwd, file), "one\n");
  git(cwd, "add", file);
  git(cwd, "commit", "-m", `feat: ${file}`);
  return git(cwd, "rev-parse", "HEAD");
};

// A bare remote and two clones of it, `mine` and `theirs`. They're made once and
// copied for each test, since Git takes a dozen programs for it.
function repos(name) {
  const at = (part, whose = name) => join(root, `${whose}-${part}`);
  if (!existsSync(at("theirs", "made-once"))) {
    const [remote, mine, theirs] = ["remote", "mine", "theirs"].map((part) => at(part, "made-once"));
    git(root, "init", "--bare", "-b", "main", remote);
    git(root, "clone", remote, mine);
    git(mine, "checkout", "-B", "main");
    commit(mine, "first");
    git(mine, "push", "-u", "origin", "main");
    git(root, "clone", remote, theirs);
  }
  for (const part of ["remote", "mine", "theirs"]) cpSync(at(part, "made-once"), at(part), { recursive: true });
  for (const part of ["mine", "theirs"]) git(at(part), "remote", "set-url", "origin", at("remote"));
  return { mine: at("mine"), theirs: at("theirs") };
}
const madeIn = (folder) => folderState(folder).made.map(([sha]) => sha);

const run = (headSha, status, conclusion, minute = 0, more = {}) => ({
  headSha,
  headBranch: "main",
  status,
  conclusion,
  displayTitle: `feat: ${headSha}`,
  createdAt: `2026-12-19T10:0${minute}:00Z`,
  updatedAt: `2026-12-19T10:1${minute}:00Z`,
  url: `https://example.com/${headSha}/${conclusion || status}`,
  ...more,
});

// What badge.mjs prints. Four of them run at once, and a fifth waits for one to end, since with too many at a time a gh could be too
// late with its answer.
const running = [];
async function printed(args, env) {
  while (running.length === 4) await Promise.race(running);
  const one = promisify(execFile)(process.execPath, [fileURLToPath(new URL("./badge.mjs", import.meta.url)), ...args], {
    encoding: "utf8",
    env,
    timeout: 2 * PATIENCE,
  }).finally(() => running.splice(running.indexOf(ended), 1));
  const ended = one.catch(() => {});
  running.push(ended);
  return JSON.parse((await one).stdout);
}
// The same check for an answer that's on its way.
const sayThat = async (told, is, why) => assert.deepEqual(await told, is, why);

// A `gh` that is node under another name, so it starts on Windows too, where only a real program
// does. It notes what it was asked and gives the answer kept for it, and one that `waits` only once `letGo` was called.
function withGh(name, answers, waits = false) {
  const bin = join(root, `${name}-bin`),
    log = join(bin, "log"),
    go = join(bin, "go"),
    told = join(bin, "told"),
    fake = join(bin, "fake.cjs");
  mkdirSync(bin);
  nodeAs(join(bin, "gh"));
  writeFileSync(log, "");
  writeFileSync(told, "");
  writeFileSync(
    fake,
    `if (process.env.TEST_NOW) Date.now = () => Number(process.env.TEST_NOW);
    // Only the deliberately stalled gh tests the badge's own ten-second limit.
    if (!${waits}) {
      const { setTimeout } = globalThis;
      globalThis.setTimeout = (does, ms, ...more) => setTimeout(does, ms === 10_000 ? ${PATIENCE} : ms, ...more);
    }
    // The two windows race once when the lock goes away and once when the answer is replaced.
    if (${Boolean(answers.heldOnce)} && process.argv[1]?.endsWith("badge.mjs")) {
      const fs = require("node:fs"), mkdir = fs.mkdirSync, rename = fs.renameSync;
      fs.mkdirSync = (dir, ...args) => {
        if (dir.endsWith(".lock") && mkdir(dir + ".racing", { recursive: true })) {
          // This window missed the answer. Let the other publish before Windows refuses the disappearing lock.
          const file = dir.slice(0, -5), until = performance.now() + ${PATIENCE};
          while (!fs.existsSync(file) && performance.now() < until)
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
          if (!fs.existsSync(file)) throw Error("the other window never published its answer");
          throw Object.assign(Error("lock closing"), { code: "EPERM" });
        }
        return mkdir(dir, ...args);
      };
      fs.renameSync = (from, to) => {
        if (to.endsWith(".json") && fs.existsSync(to) && !fs.existsSync(to + ".held")) {
          fs.writeFileSync(to + ".held", "");
          throw Object.assign(Error("reader still open"), { code: "EPERM" });
        }
        return rename(from, to);
      };
      require("node:module").syncBuiltinESMExports();
    }
    if (/(^|[\\\\/])gh(\\.exe)?$/.test(process.argv0)) {
    const args = process.execArgv.concat(process.argv.slice(1)).map((a, i) => (i ? a : require("path").basename(a)));
    require("fs").appendFileSync(${JSON.stringify(log)}, args.join(" ") + "\\n");
    require("fs").appendFileSync(${JSON.stringify(told)}, (process.env.GH_REPO ?? "") + "\\n");
    if (${waits}) {
      // Its log goes with the whole folder, and then nobody is left to let it go. A test that was stopped leaves both.
      while (!require("fs").existsSync(${JSON.stringify(go)}) && require("fs").existsSync(${JSON.stringify(log)}) && performance.now() < 300_000)
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
      require("fs").appendFileSync(${JSON.stringify(log)}, "finished\\n");
    }
    const answers = ${JSON.stringify(answers)};
    if (process.env.TEST_NOW >= answers.starts) answers["run list"] = JSON.stringify(answers.later);
    if (answers.takeOver && args.includes("--event") && args.includes("push")) {
      const fs = require("fs"), path = require("path");
      const dir = path.join(require("os").homedir(), ".cache", "tc", "pipeline");
      const lock = path.join(dir, fs.readdirSync(dir).find(file => file.endsWith(".lock")));
      fs.renameSync(lock, lock + ".old");
      fs.mkdirSync(lock);
      fs.mkdirSync(path.join(lock, "new-owner"));
    }
    if (args.includes("schedule")) process.stdout.write(JSON.stringify(JSON.parse(answers.nights ?? "[]").slice(0, Number(args[args.indexOf("--limit") + 1]))));
    else if(args.includes("workflow_dispatch")) process.stdout.write(answers.manual ?? "[]");
    else process.stdout.write(answers[args.slice(0, 2).join(" ")] ?? "");
    process.exit(0);
  }`,
  );
  const env = {
    ...process.env,
    HOME: bin,
    USERPROFILE: bin,
    PATH: `${bin}${delimiter}${process.env.PATH}`,
    NODE_OPTIONS: `--require=${JSON.stringify(fake.replaceAll("\\", "/"))}`,
  };
  delete env.Path;
  delete env.GH_REPO;
  delete env.GH_HOST;
  return {
    look: (...folders) => printed(["--pipeline", ...folders], env),
    cache: join(bin, ".cache", "tc", "pipeline"),
    at: (now, ...args) => printed(["--pipeline", ...args], { ...env, TEST_NOW: String(now) }),
    says: (folder) => printed([folder], env),
    badge: async (folder) => (await printed([folder], env)).pr,
    letGo: () => writeFileSync(go, ""),
    asked: () => readFileSync(log, "utf8").trim().split("\n"),
    // The repo each was told to go by, or "" where it finds that out by itself.
    toldRepos: () => [...new Set(readFileSync(told, "utf8").split("\n").slice(0, -1))],
  };
}

export { root, git, commit, repos, madeIn, run, withGh, sayThat };
