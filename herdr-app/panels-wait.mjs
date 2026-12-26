// Lets updates to Herdr's panels go in together. Each one loads the panels on screen again, which froze the window about six times for over
// 100 ms, and on 2026-12-25 there were 27 in two hours, with Tommy at the window. So while someone is at the computer, the first one waits up
// to 27 minutes and whatever is pulled meanwhile goes in with it. Once nobody has touched the computer for three minutes it goes in then.
//
//   node herdr-app/panels-wait.mjs live [commit]           waits until that commit (HEAD unless you say) is in Herdr's panels, and says so
//
// The rest is for install.sh and the sidebar:
//
//   node herdr-app/panels-wait.mjs ask <app> <files...>    prints when a change to these files goes in, or nothing when it can right away
//   node herdr-app/panels-wait.mjs done <app> <files...>   after an install: nothing waits anymore, or what was pulled during it does
//   node herdr-app/panels-wait.mjs go <app>                the sidebar, which asks each minute: starts the install once it's time
//
// What waits is a file in Herdr's folder, panels-wait.json, and no program: the sidebar looks at it (mods/tc-side/waiting-update.js). So it
// outlives the session that pushed, and a restart. One where Herdr isn't open, or whose sidebar doesn't know of this yet, goes right in.

import { execFile, spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { isOpen, untouched } from "./fresh-engine.mjs";

const run = promisify(execFile),
  REPO = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  MINUTE = 60_000;
export const TOGETHER_MS = 27 * MINUTE,
  AWAY_MS = 3 * MINUTE,
  LATE_MS = 10 * MINUTE, // The sidebar should have started it by then, so the next install doesn't leave it to that.
  RUNS_MS = 30 * MINUTE, // The longest an install goes on for, with all it waits for itself. An older start was cut off.
  TRIES = 2;

const read = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
};
const write = (file, value) => {
  writeFileSync(`${file}.${process.pid}`, `${JSON.stringify(value)}\n`);
  renameSync(`${file}.${process.pid}`, file);
};
const git = async (...args) => (await run("git", args, { cwd: REPO, windowsHide: true })).stdout.trim();
export const timeOf = (at) =>
  new Date(at)
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    .replace(/\s*([AP]M)$/, (_, half) => half.toLowerCase());

export function panelsWait(app, its = {}) {
  const { clock, idle, open, differs, start, tell } = {
      clock: Date.now,
      idle: untouched,
      open: () => isOpen(app),
      // Whether these files say something else now than in the commit the panels are from.
      differs: async (was, files) => {
        try {
          await git("diff", "--quiet", was, "HEAD", "--", ...files);
          return false;
        } catch {
          return true;
        }
      },
      start: (started) => spawnAlone(app, started),
      tell: (failed) => tellHq(app, failed),
      ...its,
    },
    file = join(app, "panels-wait.json"),
    // The commit, and the version of a Herdr that was too old for some of its panels (install-mods.sh).
    panels = () => {
      try {
        return readFileSync(join(app, "panels.commit"), "utf8").trim().split(/\s+/);
      } catch {
        return [""];
      }
    },
    installed = () => panels()[0],
    waiting = () => read(file),
    // One that's ahead of the clock, which was put back since, isn't one. If it does run, the next waits its turn (install-turn.pl).
    isRunning = ({ started }) => Boolean(started) && clock() >= started && clock() - started < RUNS_MS,
    since = (files, now = clock()) => ({
      app: resolve(app),
      repo: REPO,
      files,
      since: now,
      due: now + TOGETHER_MS,
      tries: 0,
    }),
    fail = (it, says, commit = "") => {
      const failed = { at: clock(), commit, says },
        gaveUp = it.tries >= TRIES;
      write(file, { ...it, started: null, failed, gaveUp });
      if (gaveUp) tell(failed); // Before that it's about to be tried again.
      return says;
    };

  return {
    file,
    installed,
    waiting,
    heldBy: () => panels()[1] ?? null,
    // When what's pulled now goes in, or null for right away.
    async ask(files) {
      const was = installed();
      if (!was || !read(join(app, "panel-engine.json"))?.waits || !(await differs(was, files))) return null;
      const now = clock(),
        still = await idle();
      if (still === null || still >= AWAY_MS || !(await open())) return null;
      const it = waiting();
      if (!it || it.repo !== REPO) {
        write(file, since(files, now));
        return now + TOGETHER_MS;
      }
      if (isRunning(it)) return now; // It takes along what's here as it starts, and `done` has the rest wait.
      if (it.failed || now > it.due + LATE_MS) return null; // So whoever asks sees what's wrong with it.
      if (now < it.since) {
        const again = { ...it, since: now, due: now + TOGETHER_MS }; // The clock was put back.
        write(file, again);
        return again.due;
      }
      return it.due;
    },
    async done(files) {
      const it = waiting(),
        was = installed();
      if (was && (await differs(was, files))) write(file, since(files));
      else if (it) rmSync(file, { force: true });
    },
    // Gives whether it started one.
    async go() {
      const it = waiting(),
        now = clock();
      if (!it || it.gaveUp || isRunning(it)) return false;
      if (!(await differs(installed(), it.files))) {
        rmSync(file, { force: true }); // Another install took it along, or it was taken back.
        return false;
      }
      if (it.tries >= TRIES) {
        fail(it, "it was cut off, each time it was started"); // One that ended by itself says so in `ended`.
        return false;
      }
      if (now >= it.since && now < it.due && ((await idle()) ?? 0) < AWAY_MS) return false;
      write(file, { ...it, started: now, tries: it.tries + 1, failed: null });
      start(now);
      return true;
    },
    // How the install that was started then came out, with all it printed. Gives what's wrong, if anything is.
    ended(started, code, said, commit = "") {
      const it = waiting();
      if (!started || it?.started !== started) return null; // It's in, and `done` saw to the file, or what's in there is another's.
      if (code !== 75) return fail(it, why(said) || `the installer ended with ${code}`, commit);
      write(file, { ...it, started: null, tries: it.tries - 1 }); // Another install was still running, so nothing was tried.
      return null;
    },
  };
}
// The installer's last words that say something is wrong, or its very last ones.
export function why(said) {
  const lines = said
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return (lines.findLast((line) => /^WARN\b/.test(line)) ?? lines.at(-1) ?? "").replace(/^WARN\s+/, "").slice(0, 300);
}

const LOG = join(process.env.XDG_STATE_HOME || join(homedir(), ".local/state"), "dotfiles/panels-install.txt"),
  WARNS = /^ {2}WARN .*/gm;

// Started so that it outlives the sidebar, which loads again halfway. It has a hidden console of its own, or on Windows each program the
// installer starts would open a window over your work.
function spawnAlone(app, started) {
  spawn(process.execPath, [fileURLToPath(import.meta.url), "run", app, String(started)], {
    cwd: REPO,
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  }).unref();
}
const isOwn = (app) => resolve(app) === resolve(homedir(), ".config/herdr-app");
async function install(app, started) {
  mkdirSync(dirname(LOG), { recursive: true });
  const log = openSync(LOG, "w"),
    commit = await git("rev-parse", "HEAD").catch(() => ""),
    bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash";
  const code = await new Promise((done) =>
    spawn(bash, [`${REPO.replaceAll("\\", "/")}/install.sh`, "--waited"], {
      cwd: REPO,
      env: { ...process.env, ...(!isOwn(app) && { HERDR_APP_HOME: app.replaceAll("\\", "/") }) },
      stdio: ["ignore", log, log],
      windowsHide: true,
    })
      .on("error", (error) => {
        writeFileSync(log, `  WARN  ${error.message}\n`);
        done(1);
      })
      .on("close", done),
  );
  closeSync(log);
  panelsWait(app).ended(started, code, readFileSync(LOG, "utf8"), commit);
}
// In the file HQ's wait reads what goes wrong with the panels from (shared/error-log.js), as one of its lines.
function tellHq(app, { at, commit, says }) {
  const file = isOwn(app) ? join(homedir(), ".local/state/herdr-errors.jsonl") : join(app, "herdr-errors.jsonl"),
    when = new Date(at).toISOString(),
    panel = "an update to the panels",
    line = {
      key: `${panel} | ${commit.slice(0, 9)} | ${says}`,
      first: when,
      last: when,
      count: 1,
      panel,
      drawing: "",
      says: `didn't go in: ${says}`,
      trace: [LOG],
    };
  let had = "";
  try {
    had = readFileSync(file, "utf8");
  } catch {} // There's none yet.
  writeFileSync(`${file}.${process.pid}`, `${JSON.stringify(line)}\n${had}`);
  renameSync(`${file}.${process.pid}`, file);
}

// Waits until `commit` is in, and gives { ok, says }. `has(was)` is whether the commit the panels are from has it.
export async function untilLive(wait, { has, name, rest = sleep, clock = Date.now, most = 60 * MINUTE }) {
  for (const until = clock() + most; clock() < until; await rest(5000)) {
    if (await has(wait.installed())) {
      const held = wait.heldBy();
      if (!held) return { ok: true, says: `LIVE  ${name} is in Herdr's panels` };
      return {
        ok: false,
        says: `NOT ALL LIVE  ${name} went in, but for some panels that wait for a newer Herdr than ${held}. ./install.sh names them`,
      };
    }
    const it = wait.waiting();
    if (it?.gaveUp)
      return {
        ok: false,
        says: `FAILED  ${name} isn't in Herdr's panels, after ${it.tries} tries: ${it.failed.says}. Run ./install.sh to see it`,
      };
    // `done` takes the file away right after the panels are in, so it's looked at once more.
    if (!it && !(await has(wait.installed())))
      return {
        ok: false,
        says: `NOTHING WAITS  ${name} isn't in Herdr's panels, and no update is on its way. Run ./install.sh`,
      };
  }
  return {
    ok: false,
    says: `STILL WAITING  ${name} isn't in Herdr's panels after ${most / MINUTE} minutes. Is Herdr open?`,
  };
}

async function main([what, app, ...files]) {
  if (what === "live") {
    const home = process.env.HERDR_APP_HOME || join(homedir(), ".config/herdr-app"),
      commit = await git("rev-parse", "--verify", `${app ?? "HEAD"}^{commit}`),
      has = (was) =>
        was
          ? git("merge-base", "--is-ancestor", commit, was).then(
              () => true,
              () => false,
            )
          : false,
      from = Date.now(),
      { ok, says } = await untilLive(panelsWait(home), { has, name: commit.slice(0, 9) });
    console.log(says);
    // Nobody else reads what an install that ran by itself had to say.
    const log = ok && Date.now() - from > 5000 && existsSync(LOG) ? readFileSync(LOG, "utf8") : "";
    for (const line of new Set(log.match(WARNS))) console.log(line);
    return ok ? 0 : 1;
  }
  if (!app || !["ask", "done", "go", "run"].includes(what)) {
    console.error("usage: node herdr-app/panels-wait.mjs live [commit]");
    return 2;
  }
  const wait = panelsWait(app);
  if (what === "ask") {
    const due = await wait.ask(files);
    if (due) console.log(timeOf(due));
  } else if (what === "done") await wait.done(files);
  else if (what === "go") await wait.go();
  else await install(app, Number(files[0]));
  return 0;
}
if (process.argv[1] && basename(process.argv[1]) === "panels-wait.mjs")
  process.exitCode = await main(process.argv.slice(2));
