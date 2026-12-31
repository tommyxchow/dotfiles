// Times Docs on a long doc full of pictures, in a private window: how long it freezes while it opens and scrolls from top to bottom, how far
// what you're reading moves by itself, how many pictures never show and how late the others are, and the memory Herdr takes.
//
//   node herdr-app/stress-pictures.mjs [--doc <folder with a plan.md>] [--code <herdr-app folder>] [--busy] [--shots <folder>] [--json <file>]
//
// With no folder it makes one up, as large as the largest real one was on 2026-12-30: 72 pictures, 48 of them 3840 x 2160. `--busy` keeps every
// processor at work meanwhile, as a day with many agents does.
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ACTS, build, measure, picture, sweeping } from "./stress.mjs";

const here = fileURLToPath(new URL(".", import.meta.url)),
  sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
  KEY = "~/docs/many-pictures/plan.md";

// Looks at the page every 8 ms, by what's drawn: where the part a third of the way down is, and which pictures on screen aren't there.
const WATCH = `
  watch: (view, _args, cx) => {
    const its = (globalThis.tcWatch = { rows: [], pictures: {}, was: null, ready: globalThis.tcDocPictures?.known.size ?? null });
    view.watching?.cancel?.();
    view.watching = cx.timer.every(8, () => {
     its.beats = (its.beats ?? 0) + 1;
     try {
      const doc = view.doc(), scroll = doc && view.scrolls.get(doc.key), laid = doc && view.stood.get(doc.key);
      const no = !scroll ? "no scroll" : !laid ? "not laid" : laid.hash !== doc.hash ? "another version" : !/many-pictures/.test(doc.key) ? doc.key : null;
      if (no) { (its.no ??= {})[no] = (its.no[no] ?? 0) + 1; return; }
      const { y } = scroll.offset(), tall = scroll.viewport_size().height, tops = laid.tops, now = Date.now(), { was } = its;
      let piece = tops.findIndex((top) => top > y + tall / 3) - 1;
      if (piece < 0) piece = 0;
      if (was) {
        const slid = tops[was.piece] - was.top, went = y - was.y;
        // Or parts on screen moved away from each other, as when a picture between them got another height.
        let up = 0, down = 0;
        for (let i = 0; i < was.tops.length && was.tops[i] < was.y + tall; i++) {
          if (was.tops[i] < was.y || tops[i] === undefined) continue;
          if (!was.knew[i]) break; // Below a height that was only guessed, a place is a guess too.
          const by = tops[i] - tops[was.piece] - (was.tops[i] - was.top);
          up = Math.min(up, by);
          down = Math.max(down, by);
        }
        const apart = Math.round(down - up);
        if (slid || went || apart) its.rows.push([now, Math.round(slid), Math.round(went), was.piece, apart]);
      }
      its.was = { piece, top: tops[piece], y, tops, knew: tops.map((top, i) => Math.abs(tops[i + 1] - top - view.heights.get(doc.key + "|" + i)) < 1) };
      its.height = tops.at(-1);
      doc.blocks.forEach((block, i) => {
        if (block.kind !== "image" || tops[i + 1] >= y + tall || tops[i + 2] <= y || tops[i + 2] === tops[i + 1]) return;
        const image = view.images.get(doc.key + "|" + block.src), one = (its.pictures[block.src] ??= { from: now, came: null, failed: false });
        if (image?.path && one.came === null) one.came = now - one.from;
        one.failed = Boolean(image && !image.path && !image.loading);
      });
     } catch (e) { its.error = String(e?.stack ?? e); }
    });
    cx.notify();
  },
  told: (view, [name], cx) => {
    const doc = view.doc(), its = globalThis.tcWatch, all = doc.blocks.filter((b) => b.kind === "image").map((b) => view.images.get(doc.key + "|" + b.src)),
      scroll = view.scrolls.get(doc.key);
    const said = JSON.stringify({ ...its, was: null, why: globalThis.tcReads, ran: globalThis.tcStood?.shorts, tally: [...(globalThis.tcStood?.tally ?? [])], y: scroll.offset().y, all: all.length, read: all.filter((one) => one?.path).length, failed: all.filter((one) => one && !one.path && !one.loading).length });
    void import("fs/promises").then((fs) => fs.writeFile(globalThis.tcWatchTo + "/watch-" + name + ".json", said));
    Object.assign(its, { rows: [], pictures: {}, beats: 0, no: {} });
    cx.notify();
  },
};`;
const acts = ACTS.replace(
  "export const ACTS = {",
  `import { appHome as homeOf } from "herdr";\nglobalThis.tcWatchTo = homeOf();\nexport const ACTS = {`,
).replace("\n};", WATCH);

// Made up: a picture alone, then a group of four, and so on, with words between them.
function madeUp(folder) {
  mkdirSync(folder, { recursive: true });
  const big = Array.from({ length: 8 }, (_, i) => picture(3840, 2160, i)),
    small = Array.from({ length: 8 }, (_, i) => picture(1024, 1024 + 64 * i, i));
  const lines = ["# A doc of many pictures", "", "Verdict: good, nothing for you", ""];
  for (let i = 0; i < 72; i++) {
    const isBig = i % 3 !== 2;
    writeFileSync(join(folder, `p-${i}.png`), (isBig ? big : small)[i % 8]);
    if (i % 5 === 0)
      lines.push(
        "",
        `## Part ${i / 5 + 1}`,
        "",
        "Some words about what is in it, and what to look at first. ".repeat(4),
        "",
      );
    lines.push(`![Picture ${i}](p-${i}.png)`);
    if (i % 5 === 0) lines.push("", "More words between the one alone and the group after it. ".repeat(6), "");
  }
  writeFileSync(join(folder, "plan.md"), lines.join("\n"));
}
const memoryOf = (pid) => {
  if (process.platform !== "win32") return null;
  const said = execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-Command",
      `$p=Get-Process -Id ${pid}; $g=0; try { $g=((Get-Counter '\\GPU Process Memory(pid_${pid}_*)\\Dedicated Usage' -ErrorAction Stop).CounterSamples | Measure-Object CookedValue -Sum).Sum } catch {}; "$($p.WorkingSet64) $($p.PrivateMemorySize64) $g $($p.PeakWorkingSet64)"`,
    ],
    { encoding: "utf8", windowsHide: true },
  );
  const [working, own, gpu, peak] = said
    .trim()
    .split(" ")
    .map((n) => Math.round(Number(n) / 2 ** 20));
  return { working, own, gpu, peak };
};
// What `watch` saw: how often and how far the words moved without a scroll.
export function movesIn(rows) {
  let moved = 0,
    times = 0,
    most = 0;
  for (const [, slid, went, , apart] of rows) {
    const by = Math.max(slid === 0 ? 0 : Math.abs(slid - went), apart);
    if (by < 2) continue;
    moved += by;
    times++;
    most = Math.max(most, by);
  }
  return { moved, times, most };
}

export async function pictures({ doc = null, code = here, busy = false, shots = null, openOnly = false } = {}) {
  process.env.TRY_SIZE ??= "1920x2160";
  const burners = [];
  try {
    return await measure({
      times: 1,
      name: "-pictures",
      code,
      acts,
      build: (home, times) => {
        const had = build(home, times),
          to = join(home, "docs/many-pictures");
        if (doc) cpSync(doc, to, { recursive: true });
        else madeUp(to);
        utimesSync(join(to, "plan.md"), new Date(), new Date(Date.now() - 3_600_000));
        return had;
      },
      scenes: (its) =>
        sweeping(its, async (_sweeps, { say, zoom }) => {
          const { steps, app, again, shot } = its,
            out = {};
          const pid = readFileSync(join(app, "../app.pid"), "utf8").match(/\d+/)[0],
            saw = async (name) => {
              await steps([{ name, what: "told", args: [name] }]);
              await sleep(400);
              const { rows, pictures, ...rest } = JSON.parse(readFileSync(join(app, `watch-${name}.json`), "utf8"));
              const seen = Object.values(pictures),
                came = seen
                  .filter((one) => one.came !== null)
                  .map((one) => one.came)
                  .sort((a, b) => a - b);
              return {
                ...movesIn(rows),
                rows,
                height: rest.height,
                y: rest.y,
                onScreen: seen.length,
                failedSeen: seen.filter((one) => one.failed).length,
                never: seen.filter((one) => one.came === null).length,
                late: { half: came[came.length >> 1], most: came.at(-1) },
                all: rest.all,
                read: rest.read,
                failed: rest.failed,
                beats: rest.beats,
                error: rest.error,
                no: rest.no,
                ready: rest.ready,
                ran: rest.ran,
                tally: rest.tally,
                ...(rest.why && { why: rest.why }),
              };
            };
          const part = async (name, list) => {
            const did = await steps(list),
              stood = did.flatMap((one) => one.stood ?? []);
            return {
              shown: did[0].shown,
              longest: Math.max(0, ...stood),
              over50: stood.filter((ms) => ms > 50).length,
              over100: stood.filter((ms) => ms > 100).length,
              cut: did.reduce((n, one) => n + (one.cut ?? 0), 0),
              draws: did.reduce((n, one) => n + (one.draws ?? 0), 0),
              clears: did.flatMap((one) => one.clears ?? []).length,
            };
          };
          await steps([
            {
              name: "A small doc",
              what: "run",
              args: ["tc-docs.press=open=~/docs/small-0/plan.md"],
              key: "~/docs/small-0/plan.md",
            },
            { name: "rest", what: "rest", wait: 4000 },
          ]);
          out.before = memoryOf(pid);
          if (busy)
            for (let i = 0; i < cpus().length; i++)
              burners.push(spawn(process.execPath, ["-e", "for(;;);"], { windowsHide: true }));
          const visit = async (name) => {
            await steps([{ name: "watch", what: "watch" }]);
            const opened = await part(name, [
              { name, what: "run", args: [`tc-docs.press=open=${KEY}`], key: KEY },
              { name: "comes in", what: "rest", wait: 6000, whole: true, atOnce: true },
            ]);
            if (shots) await shot(join(shots, `${name}-open.png`));
            const one = { opened: { ...opened, ...(await saw(`${name}-open`)) } };
            if (openOnly) return one;
            await say("active");
            const y = Math.round(1200 * zoom),
              x = Math.round(1000 * zoom);
            const scrolls = steps([{ name: "scroll", what: "rest", wait: 14_000, whole: true, atOnce: true }]);
            for (let n = 0; n < 220; n++) {
              await say(`wheel ${x} ${y} -1`);
              await sleep(40);
            }
            const [did] = await scrolls,
              stood = did.stood ?? [];
            one.scrolled = {
              longest: Math.max(0, ...stood),
              over50: stood.filter((ms) => ms > 50).length,
              over100: stood.filter((ms) => ms > 100).length,
              cut: did.cut,
              draws: did.draws,
              clears: did.clears?.length,
              ...(await saw(`${name}-scroll`)),
            };
            if (shots) await shot(join(shots, `${name}-end.png`));
            one.memory = memoryOf(pid);
            return one;
          };
          out.first = await visit("first");
          if (openOnly) return out;
          await steps([
            {
              name: "Back to a small doc",
              what: "run",
              args: ["tc-docs.press=open=~/docs/small-0/plan.md"],
              key: "~/docs/small-0/plan.md",
            },
            { name: "rest", what: "rest", wait: 1500 },
          ]);
          out.again = await visit("again");
          out.engine = (await steps([{ name: "engine", what: "memory" }]))[0].mb;
          return out;
        }),
    });
  } finally {
    for (const one of burners) one.kill();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2),
    after = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const shots = after("--shots"),
    json = after("--json");
  if (shots && !existsSync(shots)) mkdirSync(shots, { recursive: true });
  const out = await pictures({
    doc: after("--doc"),
    code: after("--code"),
    busy: args.includes("--busy"),
    shots,
    openOnly: args.includes("--open"),
  });
  if (json) writeFileSync(json, JSON.stringify(out));
  const brief = (one) =>
    JSON.stringify(one, (key, value) => (["rows", "ran", "tally"].includes(key) ? undefined : value));
  console.log(`before ${JSON.stringify(out.before)}`);
  for (const name of ["first", "again"])
    for (const [part, one] of Object.entries(out[name] ?? {})) console.log(`${name} ${part} ${brief(one)}`);
  // What the window stood still for, by what of ours ran in it.
  const ran = Object.values(out)
    .flatMap((one) => [one?.scrolled?.ran].filter(Boolean))
    .at(-1);
  if (ran) console.log(`stood ${JSON.stringify(ran.slice(-25)).slice(0, 4000)}`);
  console.log(`script memory ${out.engine} MB`);
  process.exit(0);
}
