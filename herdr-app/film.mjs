#!/usr/bin/env node
// Films everything of ours that opens, closes, folds, slides, swaps or grows, and says what isn't smooth, so nobody has to look for it.
//
//   node herdr-app/film.mjs [name... | all]         with no name only what this branch's changes move
//   node herdr-app/film.mjs clip <name> <file.mp4>  main beside this checkout, twice at real speed and once 4x slower, and file-presses.png
//
// What moves is in parts/moves.js, a line for each. Every one opens, closes, opens again and is pressed again halfway, in a private window on
// made-up data, and jumps.mjs looks at each picture of it. It prints a line for each fault and one for all the rest. A computer that's busy
// drops a picture now and then, so what looks wrong is filmed twice more, and only what's wrong in most of the three counts.
//
//   node herdr-app/film.mjs stays [name... | all]   whether all that stays on screen stood still at rest, before and after each (stays.mjs)
//
//   --code <folder>   films another checkout's herdr-app     --before <commit>   what `clip` puts on the left in place of main
//   --keep <folder>   keeps the films and what was seen there
//
// On Windows, since it takes the window by its handle there. It takes ffmpeg.
import { execFile, spawn } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { changedFiles, drawnWith, panels } from "./changed-panels.mjs";
import { faultSays, record } from "./jumps.mjs";
import { BOARDS, MOVES, SCENES } from "./parts/moves.js";
import { boxesIn, colorOf } from "./parts/same.mjs";
import { pointerFor } from "./pointer.mjs";
import { decodePng, encodePng } from "./settle.mjs";
import { coreOf } from "./stand-ins.mjs";
import { sessionsIn } from "./try-safe/idle.mjs";
import { grayOf, straySays, strays } from "./stays.mjs";
import { cut } from "./win.mjs";
import { folder, lending, take, tellCrash } from "./windows.mjs";

const slash = (path) => path.replaceAll("\\", "/"),
  sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
  here = slash(dirname(fileURLToPath(import.meta.url))),
  bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash",
  own = process.env.HERDR_APP || "herdr-app";
const SIZE = "1600x1000",
  FULL = 700, // Until what a press moves has come to rest, with room for a late draw.
  HALF = 150, // Into a move, for the press that turns it around.
  LEAD = 150,
  THRICE = 3,
  AGAIN = 3;

// A private window on made-up data with every panel of `code`, each with the probe that presses by name (parts/probe.js).
export async function open(code) {
  const { dir } = await take((turn) => slash(join(folder(), `film-${turn}`)), { holder: process.pid }),
    made = `${dir}/demo`,
    home = `${dir}/home`,
    state = slash(process.env.XDG_STATE_HOME ?? join(homedir(), ".local/state")),
    env = {
      ...process.env,
      TRY_SHOW: "away",
      TRY_FRESH: "1",
      TRY_SIZE: SIZE,
      TRY_HOLDER: String(process.pid),
      HERDR_APP_NO_SOUND: "1",
      HERDR_APP_HOME: home,
      TRY_SOURCE_HOME: process.env.TRY_SOURCE_HOME ?? slash(join(homedir(), ".config/herdr-app")),
      XDG_STATE_HOME: state,
      TRY_FOLDER: `${made}/Developer/shop`,
      GH_CONFIG_DIR: `${made}/.config/gh`,
      TRY_SESSIONS: sessionsIn(process.env),
      HOME: made,
      USERPROFILE: made,
    };
  for (const name of ["GH_TOKEN", "GITHUB_TOKEN", "GH_HOST", "TRY_REAL_SPACES"]) delete env[name];
  const run = (program, args) =>
      new Promise((done, fail) =>
        execFile(program, args, { env, encoding: "utf8", windowsHide: true, maxBuffer: 1 << 26 }, (error, out, err) => {
          tellCrash(err);
          if (error) fail(new Error(`${args[0]} ${args[1] ?? ""}: ${err || out || error.message}`));
          else done(out);
        }),
      ),
    tryIt = (...args) => run(bash, [`${here}/try.sh`, ...args]),
    app = async (...args) => JSON.parse((await run(own, args)) || "null");
  let mover = null;
  const close = async () => {
    mover?.kill();
    await tryIt("down", dir).catch(() => tryIt("down", dir));
    lending().give(dir, true);
  };
  try {
    if (existsSync(`${dir}/app.pid`)) await tryIt("down", dir).catch(() => {});
    for (const old of [made, `${dir}/space`, home])
      rmSync(old, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    await run(process.execPath, [join(code, "photos-demo.mjs"), made]);
    const mods = readdirSync(join(code, "mods")).filter((mod) => existsSync(join(code, "mods", mod, "mod.json")));
    await tryIt("up", dir, ...mods.map((mod) => `${slash(resolve(code))}/mods/${mod}`));
    await tryIt("wait", dir, "90");
    // A notice comes at its own time, over whatever is filmed.
    for (const mod of ["toast", "tc-notice"]) {
      mkdirSync(`${home}/mods/${mod}`, { recursive: true });
      writeFileSync(`${home}/mods/${mod}/main.js`, NOTHING);
    }
    for (const mod of mods.filter((mod) => mod !== "tc-notice")) {
      const at = `${home}/mods/${mod}`;
      cpSync(join(here, "parts/probe.js"), `${at}/shared/probe.js`);
      renameSync(`${at}/main.js`, `${at}/own.js`);
      writeFileSync(`${at}/main.js`, PROBED(mod));
    }
    await run(process.execPath, [join(here, "stand-ins.mjs"), "start", dir, made, "after"]);
    await sleep(2500);
    mover = spawn(...pointerFor(readFileSync(`${dir}/app.pid`, "utf8").match(/\d+/)[0]), {
      stdio: ["pipe", "pipe", "inherit"],
      windowsHide: true,
    });
    const heard = () => new Promise((done) => mover.stdout.once("data", (words) => done(String(words).trim()))),
      tell = (line) => {
        const said = heard();
        mover.stdin.write(`${line}\n`);
        return said;
      };
    await heard();
    const handle = await tell("handle");
    await tell("active");
    await tell("1590 990"); // Out of the way.
    const terminals = (await app("ls")).spaces.flatMap(({ tabs }) => tabs.flatMap((tab) => tab.terminals)),
      // `{nav-flicker}` is that session's terminal.
      named = (words) =>
        words.replace(/\{([a-z-]+)\}/g, (all, name) => terminals.find((one) => one.name === name)?.terminal ?? all);
    await app("do", "tab.new", "--mod", "tc-docs", "--name", "Docs");
    let n = 0;
    const ask = (what) => writeFileSync(`${home}/probe.json`, JSON.stringify({ n: ++n, ...what }));
    const board = (says) => writeFileSync(`${made}/.local/state/hq/board.md`, BOARDS[says]);
    // Where only the pointer can press, like in a long list, which hears it as a whole.
    const pointed = async (film) => {
      const from = Date.now(),
        said = [];
      for (const [id, , , after] of film) {
        await sleep(Math.max(0, from + after - 30 - Date.now()));
        if (/^(key|board):/.test(id)) {
          said.push(Date.now());
          if (id.startsWith("key:")) await tell(`key ${id.slice(4)}`);
          else board(id.slice(6));
          continue;
        }
        const spot = id.slice(3).replace(",", " ");
        await tell(spot);
        if (id.startsWith("at:")) await tell(`down ${spot}`);
        said.push(Date.now());
        if (id.startsWith("at:")) await tell(`up ${spot}`);
      }
      return said;
    };
    // And by name. Null once it's clear nobody will.
    const asked = async (film) => {
      ask({ film });
      const until = Date.now() + Math.max(...film.map(([, , , after]) => after)) + 4000;
      while (Date.now() < until) {
        await sleep(20);
        try {
          return JSON.parse(readFileSync(`${home}/probe-said-${n}.json`, "utf8")).said;
        } catch {
          /* Not yet, or half written. */
        }
      }
      return null;
    };
    return {
      dir,
      home,
      made,
      handle,
      tell,
      close,
      app,
      board,
      named,
      // Presses each at its moment and says when that was, or why it couldn't.
      async presses(all) {
        const film = all.map(([id, handler, event, after = 0], i) => ({
            i,
            of: [named(id), handler, event && JSON.parse(named(JSON.stringify(event))), after],
          })),
          byHand = ({ of: [id] }) => /^(at|to|key|board):/.test(id),
          probed = film.filter((one) => !byHand(one)),
          said = [];
        const put = (those, when) => those.forEach(({ i }, at) => (said[i] = when?.[at] ?? null));
        await Promise.all([
          pointed(film.filter(byHand).map(({ of }) => of)).then((when) => put(film.filter(byHand), when)),
          probed.length && asked(probed.map(({ of }) => of)).then((when) => put(probed, when)),
        ]);
        return said;
      },
      // Where each of these is on screen, or undefined: each is filled with a color no theme has for one picture.
      // Another panel can draw one of the same name, so it's looked for `across` alone, from and to.
      async find(ids, across) {
        const spots = new Map();
        if (!ids.length) return spots;
        ask({ mark: Object.fromEntries(ids.map((id, i) => [named(id), colorOf(i)])) });
        const file = `${dir}/marks.png`;
        // A part with a view of its own can take a while to draw again.
        for (let looks = 0; looks < 7 && spots.size < ids.length; looks++) {
          await sleep(450);
          await run(own, ["shot", file]);
          const whole = decodePng(readFileSync(file)),
            [from, to] = across ?? [0, whole.width],
            boxes = boxesIn(
              cut(whole, [from, 0, to - from, whole.height]),
              ids.map((_, i) => colorOf(i)),
            );
          boxes.forEach((box, i) => {
            if (box) spots.set(ids[i], `${Math.round(from + box[0] + box[2] / 2)},${Math.round(box[1] + box[3] / 2)}`);
          });
        }
        ask({ mark: null });
        await sleep(250);
        return spots;
      },
      async ids() {
        ask({ ids: true });
        await sleep(1500);
        return JSON.parse(readFileSync(`${home}/probe-ids-${n}.json`, "utf8"));
      },
      async shot() {
        await run(own, ["shot", `${dir}/rest.png`]);
        return decodePng(readFileSync(`${dir}/rest.png`));
      },
      looked: () => readFileSync(`${dir}/marks.png`), // The window as it was last looked through.
    };
  } catch (error) {
    await close().catch(() => {});
    throw error;
  }
}
const NOTHING = `import { View, div } from "gpui-kit";
import { props, closeOverlay } from "herdr";
export default class None extends View {
  init() { const { overlay } = props() ?? {}; if (overlay) closeOverlay(overlay); }
  render() { return div(); }
}
`,
  PROBED = (mod) => `import { drawnBy, probe } from "./shared/probe.js";
import Own from "./own.js";
export default class Probed extends Own {
  init(props, cx) { super.init?.(props, cx); probe(this, cx, "${mod}"); }
  render(cx) { return drawnBy("${mod}", () => super.render(cx)); }
}
`;

// ---- filming

// One thing: opened, closed, opened again and pressed again halfway. `line` says how it's done (parts/moves.js), and `shut` and `up` where what's
// pressed is before and after it has opened, since a heading can move with what it opens.
const byName = ([id, how = "click"]) => how !== "run" && !/^(at|to|key|board):/.test(id);
const pressesOf = ({ open, close = open, half = close, full = FULL, isOpen = false }, shut, up) => {
  const at = (acts, ms, spots) =>
    acts.map((act) => {
      const [id, how = "click", event = {}, after = 0] = act,
        spot = spots.get(id) ?? "nowhere";
      return [byName(act) ? `${how === "hover" ? "to" : "at"}:${spot}` : id, how, event, ms + after];
    });
  const [opens, closes] = isOpen ? ["closes", "opens"] : ["opens", "closes"];
  return [
    { does: opens, acts: at(open, LEAD, shut) },
    { does: closes, acts: at(close, LEAD + full, up) },
    ...(half
      ? [
          { does: opens, acts: at(open, LEAD + 2 * full, shut) },
          { does: "turns", acts: at(half, LEAD + 2 * full + HALF, up) },
        ]
      : []),
  ];
};
// Opens and closes it once, to see where its presses go. It also has it drawn once, so what a first time costs isn't taken for its motion.
async function rehearse(room, line) {
  if (SCENES[line.scene].each) {
    await SCENES[line.scene].each(handsOf(room, line.scene));
    await sleep(400);
  }
  const names = [
      ...new Set([...line.open, ...(line.close ?? []), ...(line.half ?? [])].filter(byName).map(([id]) => id)),
    ],
    across = acrossOf(line),
    rest = () => sleep(line.full ?? FULL),
    lost = (spots, acts) => acts.filter((act) => byName(act) && !spots.has(act[0])).map(([id]) => id),
    once = { ...line, half: null };
  let shut = await room.find(names, across);
  // Again when the first press scrolled to what it opened, since everything stands somewhere else then.
  for (let goes = 0; ; goes++) {
    if (lost(shut, line.open).length) return { missed: lost(shut, line.open), seen: room.looked() };
    await room.presses(pressesOf(once, shut, shut)[0].acts);
    await rest();
    const up = await room.find(names, across),
      missed = lost(up, line.close ?? line.open);
    if (missed.length) return { missed, seen: room.looked() };
    await room.presses(pressesOf(once, shut, up)[1].acts.map(([id, how, event]) => [id, how, event, 0]));
    await rest();
    const now = await room.find(names, across);
    if (goes || line.open.every(([id]) => now.get(id) === shut.get(id)))
      return { shut: now, up, missed: lost(now, line.open), seen: room.looked() };
    shut = now;
  }
}
// Which part of the window is one panel's, across. The arrangement below keeps them there.
export const PANELS = { side: [0, 444], page: [444, 1600], right: [990, 1600], all: null };
const acrossOf = ({ panel, scene }) => PANELS[panel ?? SCENES[scene].panel];

// Films one line into `file`, and gives what faultsIn wants to know of it.
async function shoot(room, line, file, { shut, up, gray = true }) {
  const parts = pressesOf(line, shut, up),
    all = parts.flatMap(({ acts }) => acts),
    [first] = all[0];
  // Over it already, so its light under the pointer is there in the first picture too.
  if (first.startsWith("at:")) {
    await room.tell(first.slice(3).replace(",", " "));
    await sleep(300);
  }
  const film = await record({ handle: room.handle, file, gray, clock: true });
  let said;
  try {
    said = await room.presses(all);
    await sleep(line.full ?? FULL);
  } finally {
    await film.stop();
  }
  let nth = 0;
  const times = parts.map(({ does, acts }) => {
    const at = said?.[nth];
    const missed = acts.map(([id], i) =>
      typeof said?.[nth + i] === "number" ? null : `${id}: ${said?.[nth + i] ?? "isn't there"}`,
    );
    nth += acts.length;
    return { does, at: at - film.began, missed: missed.filter(Boolean) };
  });
  const missed = times.flatMap(({ missed }) => missed);
  // Where the pointer was, which lights up what's under it.
  const points = all.map(([id]) => pointOf(id)).filter(Boolean);
  const actions = all.map(([id], i) => ({ id, at: said[i] - film.began }));
  return { presses: times.map(({ does, at }) => ({ does, at })), missed, points, actions };
}
const pointOf = (id) => (/^(at|to):/.test(id) ? id.slice(3).split(",").map(Number) : null);
// Looked at beside the filming, since that waits for the clock and this for the processor.
const look = (file, how) =>
  new Promise((done, fail) => {
    const worker = new Worker(new URL("film-worker.mjs", import.meta.url), { workerData: { file, how } });
    worker.once("message", done);
    worker.once("error", fail);
  });

// What a scene can do to get ready.
const handsOf = (room, name) => ({
  sleep,
  press: async (id) => {
    const spot = (await room.find([id], PANELS[SCENES[name].panel])).get(id);
    if (!spot) throw new Error(`film.mjs: ${id} isn't there for ${name}`);
    await room.presses([[`at:${spot}`, null, null, 100]]);
  },
  wheel: (spot, notches) => room.tell(`wheel ${spot} ${notches}`),
  board: (says) => room.board(says),
  type: (words) => room.tell(`type ${words}`),
  app: (...args) => room.app(...args.map((arg) => room.named(arg))),
  shared: (key) => JSON.parse(readFileSync(`${room.home}/shared.json`, "utf8"))[key],
});
// Brings the window to a scene, whatever the last one left.
async function arrange(room, name, was) {
  if (was && SCENES[was].after) for (const args of SCENES[was].after) await room.app("do", ...args).catch(() => {});
  for (const args of SCENES[name].before) await room.app("do", ...args);
  await sleep(SCENES[name].settles ?? 1200);
  if (SCENES[name].ready) {
    await sleep(600);
    await SCENES[name].ready(handsOf(room, name));
    await sleep(1000);
  }
}

const inScenes = (lines) => {
  const all = Object.keys(SCENES);
  return lines.sort((a, b) => all.indexOf(a.scene) - all.indexOf(b.scene));
};
export async function filmAll(names, { code = here, keep = null, tell = console.log, room = null } = {}) {
  const work = keep ?? mkdtempSync(join(tmpdir(), "herdr-film-")),
    lines = inScenes(MOVES.filter(({ name, scene }) => scene && names.includes(name))),
    found = [],
    busy = []; // What nothing could be said of.
  mkdirSync(work, { recursive: true });
  const own = !room;
  room ??= await open(code);
  const looked = new Map();
  try {
    // Films it, and gives a promise of what's seen in it, in a list of one, since a promise can't give another.
    const take = async (line, nth) => {
        const file = join(work, `${line.name}-${nth}.mp4`),
          spots = where.get(line) ?? (await rehearse(room, line));
        where.set(line, spots);
        const { presses, missed, points } = spots.missed.length ? spots : await shoot(room, line, file, spots);
        if (keep && spots.missed.length) writeFileSync(join(work, `${line.name}-missed.png`), spots.seen);
        if (missed.length)
          return [Promise.resolve({ faults: [{ kind: "missed", does: "opens", missed }], slow: false })];
        const { waits, atOnce, stays } = line,
          got = look(file, {
            presses,
            line: { waits, atOnce, stays, pets: Boolean(SCENES[line.scene].pets), points },
            panel: acrossOf(line),
          });
        return [keep ? got : got.finally(() => rmSync(file, { force: true, maxRetries: 5, retryDelay: 100 }))];
      },
      fair = (films) => films.filter(({ slow }) => !slow),
      // A first one that finds nothing is enough. A busy computer's films say nothing either way, so those are taken again, a few times.
      isClean = ([first]) => first && !first.faults.length,
      isDone = (films) =>
        isClean(films) ||
        films.at(-1).faults[0]?.kind === "missed" ||
        fair(films).length >= THRICE ||
        films.length >= THRICE + AGAIN;
    const where = new Map();
    let scene = null;
    for (const [name, its] of Map.groupBy(lines, (line) => line.scene)) {
      const failed = await arrange(room, name, scene).catch((error) => error);
      scene = name;
      if (failed) {
        for (const line of its) {
          found.push({ name: line.name, kind: "missed" });
          tell(`${line.name}: not filmed, since ${name} couldn't be got ready (${failed.message})`);
        }
        continue;
      }
      const films = new Map(its.map((line) => [line, []]));
      // Each once, looked at while the next is filmed, and then again what looks wrong.
      for (let left = its, nth = 1; left.length; left = left.filter((line) => !isDone(films.get(line))), nth++) {
        const looks = [];
        for (const line of left) {
          const [film] = await take(line, nth);
          looks.push(film.then((film) => films.get(line).push(film)));
        }
        await Promise.all(looks);
      }
      for (const [line, all] of films) {
        looked.set(line.name, all);
        const smooth = isClean(all),
          enough = fair(all).length >= THRICE || all[0].faults[0]?.kind === "missed",
          // On a busy computer only what's in every one of them.
          faults = smooth
            ? []
            : enough
              ? agreed((fair(all).length ? fair(all) : all).map(({ faults }) => faults))
              : agreed(
                  all.map(({ faults }) => faults),
                  all.length,
                );
        if (!smooth && !enough && !faults.length) busy.push(line.name);
        else
          for (const fault of faults) {
            found.push({ name: line.name, ...fault });
            tell(
              `${line.name}: ${fault.kind === "missed" ? `couldn't be pressed (${fault.missed.join(", ")})` : faultSays(fault)}`,
            );
          }
      }
    }
  } finally {
    if (own) await room.close();
    if (!keep) rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  if (keep) writeFileSync(join(work, "films.json"), JSON.stringify(Object.fromEntries(looked), null, 1));
  return { found, busy, filmed: filmedCount(looked), requested: lines.length };
}
// A missed press has a result but no animation. Several takes of the same animation count once.
export function filmedCount(looked) {
  return [...looked.values()].filter((takes) => takes.some(({ faults }) => faults[0]?.kind !== "missed")).length;
}
// Presses each and looks at rest whether what stays stood still (stays.mjs). `keep` has the pictures of what didn't.
export async function stayAll(names, { code = here, keep = null, tell = console.log } = {}) {
  const lines = inScenes(MOVES.filter(({ name, scene, wide }) => scene && !wide && names.includes(name))),
    found = [],
    room = await open(code);
  if (keep) mkdirSync(keep, { recursive: true });
  try {
    let scene = null;
    for (const [name, its] of Map.groupBy(lines, (line) => line.scene)) {
      const failed = await arrange(room, name, scene).catch((error) => error);
      scene = name;
      for (const line of its) {
        const said = failed ? [{ missed: failed.message }] : await staysPut(room, line, keep);
        for (const one of said) {
          found.push({ name: line.name, ...one });
          tell(`${line.name}: ${one.missed ? `couldn't be pressed (${one.missed})` : straySays(one)}`);
        }
      }
    }
  } finally {
    await room.close();
  }
  return { found, looked: lines.length };
}
// Pressed again it closes. One of two that's picked has all under it change, unless its line says where.
const isFold = ({ open, close = open }) =>
    close[0][0] === open[0][0] || close[0][0].startsWith("key:") || open[0][1] === "hover",
  underOf = (line, spot) => {
    const [from, to] = acrossOf(line) ?? [0, 1600],
      down = spot ? spot[1] + 14 : 90; // Under the row over a page, for a command, which has no place.
    return [from, down, to - from, 1000 - down];
  };
async function staysPut(room, line, keep) {
  const spots = await rehearse(room, line);
  if (spots.missed.length) {
    if (keep) writeFileSync(join(keep, `${line.name}-missed.png`), spots.seen);
    return [{ missed: spots.missed.join(", ") }];
  }
  const [opens, closes] = pressesOf({ ...line, half: null }, spots.shut, spots.up),
    rest = () => sleep((line.full ?? FULL) + 150),
    spotOf = ({ acts }) => pointOf(acts[0][0]),
    now = (acts) => acts.map(([id, how, event]) => [id, how, event, 0]);
  // The pointer is there already, so its light is in every picture.
  const rests = async (part) => {
    const spot = spotOf(part);
    if (spot && line.open[0][1] !== "hover") await room.tell(spot.join(" "));
    await sleep(400);
    return room.shot();
  };
  const was = await rests(opens);
  await room.presses(now(opens.acts));
  await rest();
  const is = await rests(closes);
  await room.presses(now(closes.acts));
  await rest();
  const back = await rests(opens);
  // A press in the sidebar changes nothing beside it, where its hover cards come over the page.
  const whole = (line.scene && acrossOf(line)?.[0] === 0 && acrossOf(line)) || [0, was.width],
    [a, b, c] = [was, is, back].map((one) => grayOf(one, whole)),
    how = line.still
      ? { opens: false }
      : {
          follows: line.follows,
          opens: isFold(line),
          swaps: isFold(line) ? null : (line.swaps ?? underOf(line, spotOf(opens))),
        };
  const all = [
    ...strays(a, b, { ...how, spot: spotOf(opens) }).map((one) => ({ does: "press", ...one })),
    ...strays(b, c, { ...how, spot: spotOf(closes) }).map((one) => ({ does: "back", ...one })),
  ];
  if (keep && all.length)
    for (const [i, one] of [was, is, back].entries())
      writeFileSync(join(keep, `${line.name}-${i}.png`), encodePng(one));
  return all;
}
// What's wrong in most of the films of one thing, or in at least `most`.
export function agreed(films, most = Math.floor(films.length / 2) + 1) {
  const key = ({ kind, does }) => `${does} ${kind}`;
  return [
    ...Map.groupBy(
      films.flatMap((film) => [...new Map(film.map((one) => [key(one), one])).values()]),
      key,
    ).values(),
  ]
    .filter((all) => all.length >= most)
    .map(([one]) => one);
}

// The lines this branch's changes move: those of a file that changed, and of any that draws with it.
export function touched(files = changedFiles() ?? []) {
  const changed = files.filter((file) => /^(shared|mods)\/.*\.js$/.test(file)),
    by = new Map(panels().map((mod) => [mod, drawnWith(mod)]));
  if (changed.includes("shared/motion.js")) return MOVES.map(({ name }) => name);
  return MOVES.filter(({ moves }) =>
    changed.some(
      (file) => moves.some((move) => move.startsWith(`${file} `)) && [...by.values()].some((drawn) => drawn.has(file)),
    ),
  ).map(({ name }) => name);
}

// ---- a clip for a person to look at

// The two takes start at different times. Pick frames on each original clock, but label them from the start of the clip.
export function pressSheet(takes, [left, top, width, height]) {
  const starts = takes.map(([first]) => Math.max(0, first.at - LEAD));
  // A close button may have moved outside the usual crop. Keep the same view for every still.
  let x = left,
    y = top,
    right = left + width,
    bottom = top + height;
  for (const { id } of takes.flat()) {
    const spot = pointOf(id);
    if (!spot) continue;
    x = Math.max(0, Math.min(x, spot[0] - 40));
    y = Math.max(0, Math.min(y, spot[1] - 40));
    right = Math.min(1600, Math.max(right, spot[0] + 40));
    bottom = Math.min(1000, Math.max(bottom, spot[1] + 40));
  }
  const rows = takes[0].map((_, index) =>
    takes.map((take, i) => {
      const { id, at } = take[index],
        spot = pointOf(id),
        action = spot ? (id.startsWith("at:") ? "press" : "hover") : id.startsWith("key:") ? id.slice(4) : "command";
      return {
        frame: Math.round((at * 60) / 1000),
        ms: at - starts[i],
        action,
        point: spot && [spot[0] - x, spot[1] - y],
      };
    }),
  );
  return { starts, view: [x, y, right - x, bottom - y], rows };
}

const font = "fontfile='C\\:/Windows/Fonts/segoeui.ttf':fontcolor=white:fontsize=20",
  word = (text, x = 12) => `drawtext=${font}:text='${text}':x=${x}:y=8`;

function sheetFilters({ rows, view: [x, y, w, h] }) {
  const width = Math.min(w, 940),
    height = Math.round((h * width) / w),
    filters = [];
  for (const [n, row] of rows.entries()) {
    for (const [i, { frame, ms, action, point }] of row.entries()) {
      const label = `${i ? "after" : "before"}    ${(ms / 1000).toFixed(3)} s    ${action}`,
        ring = point
          ? `drawtext=fontfile='C\\:/Windows/Fonts/seguisym.ttf':fontsize=80:fontcolor=0xffcc33:borderw=1:text='○':x=${(point[0] * width) / w}-tw/2:y=${(point[1] * height) / h}-th/2,`
          : "";
      filters.push(
        `[${i}:v]trim=start_frame=${frame}:end_frame=${frame + 1},setpts=PTS-STARTPTS,crop=${w}:${h}:${x}:${y},scale=${width}:${height},format=rgb24,${ring}pad=iw+8:ih+40:4:40:0x202020,${word(label)}[still${n}_${i}]`,
      );
    }
    filters.push(`[still${n}_0][still${n}_1]hstack[row${n}]`);
  }
  filters.push(`${rows.map((_, n) => `[row${n}]`).join("")}vstack=${rows.length}[sheet]`);
  return filters;
}

// `name` opening and closing, as `before` has it and as `after` does, side by side: twice as it is, then once four times slower.
export async function clip(name, to, before, after = here) {
  const line = { ...MOVES.find((one) => one.name === name), half: null },
    work = mkdtempSync(join(tmpdir(), "herdr-clip-")),
    [from, until] = acrossOf(line) ?? [0, 1600],
    [x, y, w, h] = line.view ?? [from, 0, until - from, 1000],
    lasts = (2 * (line.full ?? FULL) + LEAD) / 1000,
    sheet = join(dirname(to), `${basename(to, extname(to))}-presses.png`),
    takes = [];
  try {
    for (const [i, code] of [before, after].entries()) {
      const room = await open(code);
      try {
        await arrange(room, line.scene, null);
        const spots = await rehearse(room, line),
          { actions, missed } = spots.missed.length
            ? spots
            : await shoot(room, line, join(work, `${i}.mp4`), { ...spots, gray: false });
        if (missed.length) throw new Error(`${name} couldn't be pressed in ${code}: ${missed.join(", ")}`);
        takes.push(actions);
      } finally {
        await room.close();
      }
    }
    // Two across, or one above the other when they're wide.
    const stills = pressSheet(takes, [x, y, w, h]),
      half = (i, says) =>
        `[${i}:v]trim=start=${stills.starts[i] / 1000}:duration=${lasts},setpts=PTS-STARTPTS,crop=${w}:${h}:${x}:${y},pad=iw+8:ih+40:4:40:0x202020,${word(says)}[p${i}]`,
      graph = [
        half(0, "before"),
        half(1, "after"),
        `[p0][p1]${w > 700 ? "vstack" : "hstack"},split=3[a][b][c]`,
        `[c]setpts=4*PTS,fps=60,${word("slowed down 4x", 100)}[slow]`,
        "[a][b][slow]concat=n=3:v=1,scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p[v]",
        ...sheetFilters(stills),
      ].join(";");
    mkdirSync(dirname(resolve(to)), { recursive: true });
    await new Promise((done, fail) =>
      execFile(
        "ffmpeg",
        [
          "-hide_banner",
          "-loglevel",
          "error",
          "-abort_on",
          "empty_output_stream",
          "-y",
          "-i",
          join(work, "0.mp4"),
          "-i",
          join(work, "1.mp4"),
          "-filter_complex",
          graph,
          "-map",
          "[v]",
          "-c:v",
          "libx264",
          "-crf",
          "16",
          "-movflags",
          "+faststart",
          to,
          "-map",
          "[sheet]",
          "-frames:v",
          "1",
          "-update",
          "1",
          sheet,
        ],
        { windowsHide: true },
        (error, _out, err) => (error ? fail(new Error(err || error.message)) : done()),
      ),
    );
    return sheet;
  } finally {
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
// The herdr-app of a commit, in a folder of its own.
export async function codeAt(commit) {
  const at = mkdtempSync(join(tmpdir(), "herdr-code-"));
  const said = await new Promise((done, fail) =>
    execFile(
      bash,
      ["-c", 'git -C "$1" archive "$2" herdr-app bin | tar -x -C "$3"', "_", dirname(here), commit, slash(at)],
      { windowsHide: true },
      (error, _out, err) => (error ? fail(new Error(err || error.message)) : done(at)),
    ),
  );
  return `${slash(said)}/herdr-app`;
}

async function main(args) {
  const option = (name) => {
      const at = args.indexOf(`--${name}`);
      return at < 0 ? null : args.splice(at, 2)[1];
    },
    code = resolve(option("code") ?? here),
    keep = option("keep"),
    before = option("before") ?? "origin/main",
    stays = args[0] === "stays" && Boolean(args.shift()),
    named = args[0] === "all" ? MOVES.map(({ name }) => name) : args.length ? args : touched(),
    unknown = args[0] === "clip" ? [] : named.filter((name) => !MOVES.some((line) => line.name === name));
  if (process.platform !== "win32")
    return (console.log("film.mjs: this films on Windows only, so nothing was filmed"), 0);
  if (unknown.length) return (console.error(`film.mjs: no line called ${unknown.join(", ")} in parts/moves.js`), 2);
  if (!named.length) return (console.log("Nothing here moves, so nothing was filmed."), 0);
  if (args[0] === "clip") {
    const [, name, to] = args;
    if (!to || !MOVES.some((line) => line.name === name && line.scene))
      return (console.error("usage: film.mjs clip <name> <file.mp4>"), 2);
    const old = await codeAt(before);
    try {
      const sheet = await clip(name, to, old, code);
      console.log(`${name}: ${to}\nPresses: ${sheet}`);
    } finally {
      rmSync(dirname(old), { recursive: true, force: true });
    }
    return 0;
  }
  if (stays) {
    const { found, looked } = await stayAll(named, { code, keep });
    console.log(
      `${looked} looked at, ${found.length ? `${found.length} with something that moved` : "and all that stays stood still"}.`,
    );
    return found.length ? 1 : 0;
  }
  const began = Date.now(),
    result = await filmAll(named, { code, keep });
  return report(result, Math.round((Date.now() - began) / 1000));
}
export function report({ found, busy, filmed, requested }, seconds, tell = console.log) {
  const bad = new Set(found.filter(({ kind }) => kind !== "missed").map(({ name }) => name)).size,
    count = filmed === requested ? filmed : `${filmed} of ${requested}`;
  if (busy.length) tell(`The computer was too busy to say of ${busy.join(", ")}.`);
  let summary = `${count} filmed in ${seconds} seconds`;
  if (bad) summary += `, ${bad} with a fault`;
  else if (filmed === requested) summary += busy.length ? `, ${filmed - busy.length} smooth` : ", all smooth";
  tell(`${summary}.`);
  return found.length ? 1 : busy.length ? 3 : 0;
}
if (process.argv[1] && basename(process.argv[1]) === "film.mjs") process.exitCode = await main(process.argv.slice(2));
