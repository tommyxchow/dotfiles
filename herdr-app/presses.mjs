// Presses, scrolls and types at random all over a private Herdr window full of made-up sessions, with an install in the middle that has
// every panel load again, and fails (exit 1) on any error Herdr or our panels wrote down.
//
//   node herdr-app/presses.mjs                 a minute of it, by hand or for the retro
//   node herdr-app/presses.mjs --push          the short one, which linux-tests.sh runs beside the tests before a push that changes a panel
//   node herdr-app/presses.mjs --seed 1234     the same presses as a run that printed that seed
//   node herdr-app/presses.mjs --on heavy      the mixed day from win.mjs --heavy
//   node herdr-app/presses.mjs --on docs       the longest docs in place of a small one, `agents` three times as many of everything, or
//                                              `empty` a computer with no doc, no request and nothing logged yet
//   node herdr-app/presses.mjs --code <herdr-app folder>
//
// It prints the seed and the last presses before the first error. How long a draw takes is not its business, since a busy computer makes any
// draw long: stress.mjs has that, and its --installs what an install leaves in memory, which can't be told while things are pressed. The data is stress.mjs's, at the size of the person's own.
// With little memory free, no window free, or no answer in time it says SKIPPED with why, and passes (exit 0), so a push never waits for it.
// Not on a Mac, which asks the person before a program may move the pointer. On a Windows PC with a Linux for private windows
// (in-linux.mjs) it runs in there, where no other check waits for it.
import { execFile, execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { freemem } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { changedFiles, changedPanels } from "./changed-panels.mjs";
import { NotThere, closeThere, isReady, runThere } from "./in-linux.mjs";
import { statementSessions } from "./parts/tc-parts/worst-day.js";
import { pointerFor } from "./pointer.mjs";
import { random } from "./random.mjs";
import { ACTIVITY_DIR } from "./shared/activity.js";
import { NoAnswer, build, measure } from "./stress.mjs";
import { folder, lending, take } from "./windows.mjs";

const here = dirname(fileURLToPath(import.meta.url)),
  sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const LEAST_FREE = 4e9; // A window with its sessions takes about 1.5 GB, and the person's own work comes first.
// `line` is how long it waits for a window, `after` how long it has once a push's tests are done, five seconds of closing aside, and `all` how long it has in all.
export const LIMITS = {
  push: { presses: 96, installs: 1, line: 10_000, after: 40_000, all: 100_000 },
  long: { presses: 600, installs: 2, line: 120_000, all: 240_000 },
};

// What programs can still reserve, which can be used up with plenty of memory free: Windows refuses more then, and others' programs stop.
function canReserve() {
  if (process.platform !== "win32") return Infinity;
  try {
    const said = execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        "(Get-CimInstance Win32_OperatingSystem -Property FreeVirtualMemory).FreeVirtualMemory",
      ],
      { encoding: "utf8", timeout: 10_000, windowsHide: true },
    );
    return Number(said) * 1024 || Infinity;
  } catch {
    return Infinity;
  }
}

// The pages a run goes over, so each of them gets presses however few there are. In the private window alone.
const PAGES = [
  ["tc-docs.page=home"],
  ["tc-docs.page=agents"],
  ["tc-docs.page=activity"],
  ["tc-docs.page=analytics"],
  ["tc-docs.press=home"],
  ["tc-docs.press=open=~/docs/small-1/plan.md"],
  ["layout.show", "--id", "panel"],
];
// What else it can be on: other pages, more of everything, or what goes from the made-up home before the window opens.
export const ON = {
  usual: {},
  heavy: { pages: [["tc-docs.press=open=~/docs/statements/plan.md"], ...PAGES], extra: statementSessions },
  docs: {
    pages: ["huge-a", "heavy-a", "pair", "links"].flatMap((name) => [
      [`tc-docs.press=open=~/docs/${name}/plan.md`],
      ["tc-docs.press=home"],
    ]),
  },
  agents: { times: 3 },
  empty: { without: ["docs", ".local/state/hq", ACTIVITY_DIR] },
};
const TURN = 12, // Presses on a page before the next one.
  DOWN = 7;
const SIZE = { width: 1920, height: 1080 };
// What's pressed, all of it from the seed alone: { do }, { press }, { wheel, by }, { type } or { key }.
export function pressesFrom(seed, many, { width, height } = SIZE, pages = PAGES) {
  const next = random(seed),
    under = (most) => Math.floor(next() * most),
    out = [],
    // Not on the window's own buttons at the top right, which close it, or its edges, which size it.
    spot = () => {
      const x = 8 + under(width - 16);
      return [x, (x > width - 160 ? 48 : 8) + under(height - (x > width - 160 ? 56 : 16))];
    };
  let last = [0, 0];
  const press = (at) => out.push({ press: (last = at) });
  for (let i = 0; i < many; i++) {
    if (i % TURN === 0) out.push({ do: pages[(i / TURN) % pages.length] });
    // The first ones on a page go down its middle, where its cards and rows are: one opens as another closes. Anywhere at all, they mostly
    // land beside them, and missed the card of 2026-12-24 in each run.
    if (i % TURN < DOWN) {
      press([
        Math.round(width * (0.3 + next() * 0.15)),
        Math.round(height * (0.25 + (i % TURN) * 0.07 + next() * 0.03)),
      ]);
      continue;
    }
    const what = next();
    if (what < 0.72) {
      let at = spot();
      // Twice on one spot is a double press, which would pick a word in a terminal, and Herdr copies that for real.
      while (Math.hypot(at[0] - last[0], at[1] - last[1]) < 12) at = spot();
      press(at);
    } else if (what < 0.86) out.push({ wheel: spot(), by: under(2) ? 3 : -3 });
    else if (what < 0.94) out.push({ type: ["a", "nav", "invoice 7"][under(3)] });
    else out.push({ key: ["escape", "down", "up", "backspace", "enter"][under(5)] });
  }
  return out;
}
export const saysOf = (one) =>
  one.do
    ? `do ${one.do.join(" ")}`
    : one.press
      ? `click ${one.press}`
      : one.wheel
        ? `wheel ${one.wheel} ${one.by}`
        : one.type
          ? `type ${one.type}`
          : `key ${one.key}`;

// ---- what went wrong

// A draw cut off for taking long, or a window that stood still (shared/stalls.js), says how busy the computer is.
const SLOW = /50 ?ms|took too long|interrupted|execution time/i;
// The panels' own list of what failed as they drew (shared/error-log.js).
export const failedIn = (text) =>
  text
    .split("\n")
    .flatMap((line) => {
      try {
        return [JSON.parse(line)];
      } catch {
        return []; // Half written, and there whole at the next look.
      }
    })
    .filter(({ panel, says }) => says && panel !== "window" && !SLOW.test(says))
    .map(({ panel, says, trace = [] }) => `${panel}: ${says}${trace[0] ? ` at ${trace[0]}` : ""}`);
// What Herdr prints of a press, a timer or a task that failed, which no list has.
const THROWN =
  /\b(?:TypeError|ReferenceError|RangeError|SyntaxError|InternalError)\b|cannot read propert|is not a function|out of memory|too many (?:pending|tasks)|\bpanicked at\b|no longer valid|unhandled rejection/i;
export const thrownIn = (text) =>
  text
    .replace(/\x1b\[\d*m/g, "")
    .split("\n")
    .flatMap((line, i, all) =>
      THROWN.test(line) && !SLOW.test(line)
        ? [
            [line, /^\s+at (.*)/.exec(all[i + 1])?.[1].replace(/[^\s(]*[\\/](mods[\\/])/, "$1")]
              .filter(Boolean)
              .join(" at "),
          ]
        : [],
    );

const read = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return "";
  }
};
const statusOf = (app) =>
  new Promise((done) =>
    execFile(
      "herdr-app",
      ["status"],
      { env: { ...process.env, HERDR_APP_HOME: app }, encoding: "utf8", timeout: 10_000, windowsHide: true },
      (_error, out) => {
        try {
          done((JSON.parse(out).errors ?? []).map((one) => (typeof one === "string" ? one : JSON.stringify(one))));
        } catch {
          done([]);
        }
      },
    ),
  );
const writtenIn = (app) => [
  ...failedIn(read(join(app, "herdr-errors.jsonl"))),
  ...thrownIn(read(join(app, "../app.log"))),
];
async function wrongIn(app) {
  const shown = await statusOf(app);
  return [...new Set([...writtenIn(app), ...shown.filter((says) => !SLOW.test(says))])];
}

// ---- a run

// As an install does, so every panel loads again with the old one's last moments behind it.
function install(app, nth) {
  for (const name of readdirSync(join(app, "mods"))) {
    const file = join(app, "mods", name, "main.js");
    if (name.startsWith("tc-") && existsSync(file)) writeFileSync(file, `${readFileSync(file, "utf8")}// ${nth}\n`);
  }
}

async function pointerOf(app) {
  const pid = read(join(app, "../app.pid")).match(/\d+/)[0],
    { zoom = 1 } = JSON.parse(read(join(app, "settings.json")) || "{}"),
    mover = spawn(...pointerFor(pid), { stdio: ["pipe", "pipe", "inherit"], windowsHide: true });
  const ended = new Promise((_, fail) => {
    for (const from of [mover, mover.stdin]) from.once("error", fail);
    mover.once("exit", () => fail(new NoAnswer("the pointer's script ended")));
  });
  ended.catch(() => {});
  const heard = () => Promise.race([ended, new Promise((yes) => mover.stdout.once("data", yes))]),
    say = (line) => {
      const its = heard();
      mover.stdin.write(`${line}\n`);
      return its;
    };
  await heard();
  return {
    say,
    at: (spot) => spot.map((px) => Math.round(px * zoom)).join(" "),
    end: () => {
      mover.stdin.end();
      mover.kill();
    },
  };
}
// A press before it can have closed the panel it's for, and then there's nothing to show. Right after an install a panel can still be loading, and has five
// seconds for that. What else Herdr turns down is said in its own words.
async function asks(command, steps) {
  for (const until = Date.now() + 5000; ;)
    try {
      return void command(...steps);
    } catch (error) {
      const said = String(error.stdout ?? "");
      if (said.includes("in the shown layout")) return;
      if (!said.includes("need the mod loaded") || Date.now() > until) {
        if (said) error.message = `${error.message.trim()}: ${said.trim()}`;
        throw error;
      }
      await sleep(250);
    }
}
async function pressAll({ app, command }, { say, at }, presses, done) {
  await say("active");
  for (const [i, one] of presses.entries()) {
    done.push(saysOf(one));
    if (one.do) await asks(command, one.do);
    else if (one.press) {
      await say(at(one.press));
      await sleep(20);
      await say(`down ${at(one.press)}`);
      await say(`up ${at(one.press)}`);
    } else if (one.wheel) await say(`wheel ${at(one.wheel)} ${one.by}`);
    else await say(one.type ? `type ${one.type}` : `key ${one.key}`);
    await sleep(40);
    if (i % 15 === 14 && failedIn(read(join(app, "herdr-errors.jsonl"))).length) break; // The presses before it are the ones to look at.
  }
  await sleep(1500); // What the panels noted is saved a moment later.
}
// The programs a press may start. Anything else, like an editor, would come up on the person's own screen.
const PROGRAMS = ["node", "git", "hc", "gh", "bash", "powershell", "pwsh"];
// `going` is { done, app } as it goes, and `tells(wrong)` hears how it went before the window closes, which takes a while.
export async function run({ seed, on = "usual", limits: { presses, installs, line }, code, going, tells }) {
  const { pages, times = 1, without = [] } = ON[on],
    all = pressesFrom(seed, presses, SIZE, pages),
    each = Math.ceil(all.length / (installs + 1)),
    { done } = going;
  return measure({
    times,
    name: "-presses",
    extra: ON[on].extra,
    code,
    build: (home, times) => {
      const had = build(home, times, { heavy: on === "heavy" });
      for (const name of without) rmSync(join(home, name), { recursive: true, force: true });
      return had;
    },
    line: { why: null, most: line },
    first: { "tc-side": `globalThis.startsOnly = ${JSON.stringify(PROGRAMS)}; ` },
    scenes: async (its) => {
      const { app, command } = its,
        pointer = await pointerOf(app);
      going.app = app;
      try {
        command("space.select", "--index", "1");
        command("tab.new", "--mod", "tc-docs", "--name", "Docs");
        for (let i = 0; i <= installs; i++) {
          if (i) install(app, i);
          await pressAll(its, pointer, all.slice(i * each, (i + 1) * each), done);
          const wrong = await wrongIn(app);
          if (wrong.length) return tells(wrong);
        }
        tells([]);
      } catch (error) {
        const wrong = await wrongIn(app);
        if (wrong.length || !(error instanceof NoAnswer)) return tells([...wrong, error.message]);
        throw error;
      } finally {
        pointer.end();
      }
    },
  });
}

// What a run there said, for the one here to say again. One that broke before it pressed anything is an error, as it is here.
export function howItWent(said, code) {
  const from = said.findIndex((line) => line.startsWith("presses: "));
  if (from < 0) throw new Error(`the run in the Linux broke (exit ${code}):\n${said.slice(-20).join("\n")}`);
  return {
    code,
    words: said
      .slice(from)
      .filter((line) => !line.startsWith("This held the timing window"))
      .join("\n"),
  };
}
// The same run in a window on the PC's Linux, which says in its own words how it went: `says` gets those, with 1 for a failure.
async function runInLinux({ args, line, going, says }) {
  const { turn, dir } = await take((turn) => join(folder(), `presses-${turn}`), {
    linux: "only",
    why: null,
    holder: process.pid,
    most: line,
  });
  going.stop = () => closeThere(turn);
  const said = [];
  let code;
  try {
    code = await runThere({
      turn,
      fresh: true,
      command: ["node", "herdr-app/presses.mjs", ...args],
      tell: (line) => said.push(line),
    });
  } finally {
    lending().give(dir, true);
  }
  const went = howItWent(said, code);
  says(went.code, went.words);
  return true;
}

if (process.argv[1] && basename(process.argv[1]) === "presses.mjs") {
  const args = process.argv.slice(2),
    taken = (flag) => (args.includes(flag) ? args.splice(args.indexOf(flag), 2)[1] : undefined),
    seed = Number(taken("--seed") ?? Math.floor(Math.random() * 1e6)),
    code = taken("--code"),
    on = taken("--on") ?? "usual",
    short = args[0] === "--push",
    began = Date.now();
  if (args.length > (short ? 1 : 0) || !Number.isInteger(seed) || !Object.hasOwn(ON, on)) {
    console.error(
      "usage: node herdr-app/presses.mjs [--push] [--seed <number>] [--on heavy|docs|agents|empty] [--code <herdr-app folder>]",
    );
    process.exit(2);
  }
  const limits = short ? LIMITS.push : LIMITS.long,
    skip = (why) => {
      console.log(`presses: SKIPPED, ${why}. Nothing pressed this change's panels, so say so in the commit.`);
      process.exit(0);
    };
  // Before a push it's only for a change to a panel, and only once that's committed: with edits still open, it's a test run while working.
  if (short && !code) {
    const edits = execFileSync("git", ["status", "--porcelain", "-uno"], {
      cwd: here,
      encoding: "utf8",
      windowsHide: true,
    });
    if (edits.trim() || !changedPanels(changedFiles() ?? []).length) process.exit(0);
  }
  if (process.platform !== "win32" && !process.env.HERDR_CLOUD_SCREEN)
    skip("it would move the person's own pointer here");
  if (freemem() < LEAST_FREE) skip(`only ${(freemem() / 1e9).toFixed(1)} GB of memory is free`);
  const inLinux = !code && isReady(),
    reservable = inLinux ? Infinity : canReserve();
  if (reservable < LEAST_FREE) skip(`programs can only reserve ${(reservable / 1e9).toFixed(1)} GB more memory`);
  // How it went is said once, as soon as it's known: a limit that's reached while the window closes changes nothing about it.
  const beside = process.env.PRESSES_BESIDE, // linux-tests.sh's file, with names of its own for what the two tell each other.
    going = { done: [], app: null };
  let ends = null;
  const say = (code, words) => {
    if (ends !== null) return;
    ends = code;
    console.log(words);
    if (beside) writeFileSync(`${beside}.code`, String(code));
  };
  const tells = (wrong) => {
    const many = going.done.length,
      took = `${Math.round((Date.now() - began) / 1000)} seconds, seed ${seed}`;
    if (!wrong.length)
      return say(
        0,
        `presses: ok, ${many} presses at random and ${limits.installs} install${limits.installs > 1 ? "s" : ""} with no error in ${took}.`,
      );
    say(
      1,
      [
        `presses: FAILED after ${many} presses, ${took}:`,
        ...wrong.map((says) => `  ${says}`),
        `The last of them: ${going.done.slice(-8).join("; ")}`,
        `Again: node herdr-app/presses.mjs ${short ? "--push " : ""}${on === "usual" ? "" : `--on ${on} `}--seed ${seed}`,
      ].join("\n"),
    );
  };
  // Closes the window as a stop from outside does (stress.mjs). What was written down until then still counts.
  const stop = (why) => {
    const wrong = going.app ? writtenIn(going.app) : [];
    if (wrong.length) tells(wrong);
    say(
      0,
      `presses: SKIPPED, ${why} after ${Math.round((Date.now() - began) / 1000)} seconds, so say so in the commit.`,
    );
    if (going.stop) {
      going.stop();
      process.exit();
    }
    process.emit("SIGTERM");
  };
  const LATE = "it wasn't done in time";
  setTimeout(stop, limits.all, LATE).unref();
  if (short && beside) {
    let tested = false;
    setInterval(() => {
      if (existsSync(`${beside}.stop`)) stop("it was stopped");
      if (tested || !existsSync(`${beside}.tested`)) return;
      tested = true; // From here the push waits for this alone.
      setTimeout(stop, limits.after, LATE).unref();
    }, 500).unref();
  }
  process.on("exit", () => {
    if (ends !== null) process.exitCode = ends;
  });
  try {
    const args = [...(short ? ["--push"] : []), "--seed", String(seed), "--on", on],
      isDone =
        inLinux &&
        (await runInLinux({ args, line: limits.line, going, says: say }).catch((error) => {
          if (!(error instanceof NotThere)) throw error;
          console.error(`presses: ${error.fallback}`);
          going.stop = null;
        }));
    if (!isDone) await run({ seed, on, limits, code, going, tells });
  } catch (error) {
    if (ends === null && !(error instanceof NoAnswer) && !/no private window came free/.test(error.message)) {
      console.error(error);
      ends = 1;
    }
    say(0, `presses: SKIPPED, ${error.message.split("\n")[0]}. Say so in the commit.`);
  }
  process.exit();
}
