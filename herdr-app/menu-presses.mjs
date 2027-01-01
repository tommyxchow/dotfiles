#!/usr/bin/env node
// Counts the presses on the menu of pages that go nowhere, in a private window, from each page to each other one, as a hand does them: the
// arrow, a moment, the words of a row, held a little, with a small slip before it's let go. It fails (exit 1) when one is lost.
//
//   node herdr-app/menu-presses.mjs            50 of them, about a minute once the window is open
//   node herdr-app/menu-presses.mjs 20 busy    that many, with every core at work around each press, and a session that keeps changing the lists
//
// It's for a change to shared/menu.js, or to what the menu of pages hangs from in shared/page-bar.js. The tests have no layout, so they can't say
// where Herdr takes a press to be: on 2026-12-31 it took most of a row for outside the menu, and 12 of 20 went nowhere. Windows only.
import { execFileSync, spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pointerFor } from "./pointer.mjs";
import { decodePng } from "./settle.mjs";
import { coreOf, start } from "./stand-ins.mjs";
import { lending, me } from "./windows.mjs";

const here = dirname(fileURLToPath(import.meta.url)),
  sleep = (ms) => new Promise((done) => setTimeout(done, ms));
// In the menu's order. `arrow` is where each page's is in the made-up window, right of its name, and `button` the middle of its button at the
// sidebar's top.
const PAGES = [
  { id: "home", name: "Home", arrow: 592, button: 52 },
  { id: "agents", name: "Agents", arrow: 629, button: 133 },
  { id: "docs", name: "Docs", arrow: 617, button: 200 },
  { id: "activity", name: "Activity", arrow: 632, button: 272 },
  { id: "analytics", name: "Analytics", arrow: 643, button: 360 },
];
const BAR = 62, // How far down the row over a page is,
  FIRST = 99, // the first row of its menu,
  ROW = 28, // and how tall each is.
  PLAIN = 670, // Past their words, in the menu of every page,
  UNDER = 38, // Inside the page buttons, under their words.
  WORDS = 600; // Where the words of each row are, also on Home, whose menu starts further left.
const COMES = 5000; // A page is there in a tenth of a second, and on a full PC in one.
// Keeps one core full from a true to a false, and ends with this program, however that does.
const FULL = `let full = false;
const on = () => { for (const end = Date.now() + 50; Date.now() < end; ); if (full) setImmediate(on); };
process.on("message", (now) => { if (now && !full) setImmediate(on); full = now; });
process.on("disconnect", () => process.exit());`;

const win = (...steps) =>
  execFileSync(process.execPath, [join(here, "win.mjs"), "--demo", ...steps], {
    env: { ...process.env, TRY_LINUX: "0", TRY_SIZE: "1600x1000" },
    stdio: ["ignore", "ignore", "inherit"],
    windowsHide: true,
  });

async function main([many = "50", how]) {
  if (process.platform !== "win32" || !(many > 0) || (how && how !== "busy")) {
    console.error("usage: node herdr-app/menu-presses.mjs [how many] [busy], on Windows");
    return 2;
  }
  const lent = lending(),
    mine = () => lent.turns().find((one) => one.bed && one.owner === me().owner);
  if (mine()) win("close"); // One that's open can have another size, and the spots are for this one.
  try {
    win("do tc-docs.page=activity", "do tc-docs.move=tab");
    return await count(lent.mine(me().owner, process.pid), Number(many), how);
  } finally {
    const { dir } = mine() ?? {};
    if (dir) lent.letGo(dir);
    if (dir) win("close");
  }
}

async function count(bed, many, how) {
  if (!bed?.dir) throw new Error("the private window is gone");
  const env = { ...process.env, HERDR_APP_HOME: join(bed.dir, "home") },
    // On a full PC the window can take too long to answer, and then it's asked again.
    herdr = (...args) => {
      for (let left = 5; ; left--)
        try {
          return execFileSync("herdr-app", args, { env, stdio: "pipe", windowsHide: true });
        } catch (error) {
          if (!left) throw error;
        }
    },
    photo = join(bed.dir, "menu-presses.png"),
    // The page that's up has its button lit at the sidebar's top. The tab is named after it too, but four seconds later.
    look = () => {
      herdr("shot", photo);
      const { width, data } = decodePng(readFileSync(photo));
      return (x, y) => data[(y * width + x) * 4];
    },
    until = async (is) => {
      for (const end = Date.now() + COMES; Date.now() < end; await sleep(30)) if (is(look())) return true;
      return false;
    },
    comes = (page) =>
      until((light) => PAGES.toSorted((a, b) => light(b.button, UNDER) - light(a.button, UNDER))[0] === page),
    // Between its rows there's only its fill, which is lighter than any page.
    opens = () =>
      until((light) => {
        const fill = [1, 2, 3, 4].map((i) => light(PLAIN, FIRST + ROW * i - ROW / 2));
        return fill[0] > 24 && fill.every((one) => one === fill[0]);
      });
  const pid = readFileSync(join(bed.dir, "app.pid"), "utf8").match(/\d+/)[0],
    mover = spawn(...pointerFor(pid), { stdio: ["pipe", "pipe", "inherit"], windowsHide: true }),
    ended = new Promise((_, fail) => mover.once("exit", () => fail(new Error("the pointer's script ended"))));
  ended.catch(() => {});
  const heard = () => Promise.race([ended, new Promise((done) => mover.stdout.once("data", done))]),
    say = (line) => {
      const its = heard();
      mover.stdin.write(`${line}\n`);
      return its;
    };
  const cores = [];
  const lost = [],
    late = [];
  let pressed = 0;
  try {
    await heard();
    await say("active");
    if (how === "busy") {
      const core = () =>
        spawn(process.execPath, ["-e", FULL], { stdio: ["ignore", "ignore", "ignore", "ipc"], windowsHide: true });
      cores.push(...cpus().map(core));
      const says = Array.from({ length: many * 10 }, (_, i) => (i % 2 ? "blocked" : "working")); // One every 1.2 seconds.
      const kind = { name: `menu-${Date.now()}`, says, line: "Looking at the order page", where: "shop" };
      start(coreOf(bed.dir), join(bed.dir, "demo"), [kind]).catch((error) =>
        console.error(`no session changes the lists: ${error.message}`),
      ); // It goes on changing for as long as this runs.
    }
    const ways = PAGES.flatMap((from) => PAGES.filter((to) => to !== from).map((to) => [from, to]));
    for (; pressed < many; pressed++) {
      const [from, to] = ways[(pressed * 7) % ways.length],
        row = FIRST + ROW * PAGES.indexOf(to);
      const sets = async () => {
        herdr("do", `tc-docs.page=${from.id}`);
        return comes(from);
      };
      if (!(await sets()) && !(await sets()) && !(await sets()))
        throw new Error(
          `${from.name} didn't come by its command, after ${lost.length} of ${pressed} presses were lost`,
        );
      await sleep(300); // It slides in.
      for (const core of cores) core.send(true);
      if (cores.length) await sleep(200);
      const hand = async (...steps) => {
        for (const [line, ms] of steps) {
          await say(line);
          await sleep(ms);
        }
      };
      await hand([`${from.arrow} ${BAR}`, 40], [`down ${from.arrow} ${BAR}`, 60], [`up ${from.arrow} ${BAR}`, 100]);
      const opened = await opens(); // Nobody presses a row before it's there.
      if (opened)
        await hand(
          [`${WORDS} ${row - 20}`, 20],
          [`${WORDS} ${row}`, 40],
          [`down ${WORDS} ${row}`, 80],
          [`${WORDS + 3} ${row + 2}`, 70],
          [`up ${WORDS + 3} ${row + 2}`, 0],
        );
      if (cores.length) await sleep(300); // What the press does is under it too.
      for (const core of cores) core.send(false);
      if (!opened) late.push(from.name);
      else if (!(await comes(to))) lost.push(`${from.name} to ${to.name}`);
      writeFileSync(join(bed.dir, "used"), "");
    }
  } finally {
    for (const core of cores) core.kill();
    mover.stdin.end();
    mover.kill();
  }
  console.log(
    `${lost.length} of ${pressed - late.length} presses went nowhere${lost.length ? `: ${lost.join(", ")}` : ""}`,
  );
  // On a full PC Herdr can hear the press on the arrow and take seconds to draw what it opens, which isn't the menu's doing.
  if (late.length)
    console.log(
      `${late.length} times the menu wasn't there after ${COMES / 1000} seconds: on ${late.join(", ")}. When the row over a page has changed, measure the spots at the top again.`,
    );
  return lost.length || late.length > (how === "busy" ? many / 10 : 0) ? 1 : 0;
}

process.exitCode = await main(process.argv.slice(2));
