// The folder of unsaved edits with two script engines on it, as for some seconds when Herdr swaps in a fresh one: you type in the old one and then in the
// fresh one, any call to the disk can fail, and the old one ends in the middle of whatever it does. Every word that was typed is in the folder in the end,
// in the edit or in one that's set aside, and where there was nobody else the folder has just the edit.
//
//   RUNS=20000 node --test herdr-app/mods/tc-files/two-engines.test.mjs     more of them, and SEED=17 one again
//   COUNT=1                                                                 nothing fails, and it says how many lost a word
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { random } from "../../random.mjs";
import { host, loadMod } from "../../test/fake-host.mjs";

const STORE = "tcFileEdits",
  ONE = "C:/repos/api/a.js",
  HARD = [3511, 7691, 34931, 90983, 10601], // Each lost a word once: with an old engine that stayed, and the last with one name for two files.
  SEEDS = process.env.SEED
    ? process.env.SEED.split(",").map(Number)
    : [
        ...Array.from({ length: Number(process.env.RUNS ?? 300) }, (_, i) => i + 1 + Number(process.env.FROM ?? 0)),
        ...HARD,
      ],
  sleep = () => new Promise((done) => setImmediate(done)),
  never = new Promise(() => {});

// A disk in memory, which says what Herdr does of a file that isn't there. `who` is the engine that asks, and nothing comes back to one that ended.
function diskOf(fails) {
  const files = new Map(),
    ended = new Set();
  let isMade = false;
  const call = (name, work) => async (who, args) => {
    if (ended.has(who)) return never;
    await null;
    if (ended.has(who)) return never;
    const how = fails(name);
    if (how === "before") throw new Error("os error 32");
    const gives = work(...args);
    if (how === "after") throw new Error("out of memory");
    return ended.has(who) ? never : gives;
  };
  const outside = (path) => {
    throw new Error(`\`${path}\` is outside every granted read root`);
  };
  return {
    files,
    ended,
    calls: {
      readdir: call("readdir", (path) => (isMade ? [...files.keys()] : outside(path))),
      mkdir: call("mkdir", () => void (isMade = true)),
      readFile: call("readFile", (path) => files.get(nameOf(path)) ?? outside(path)),
      exists: call("exists", (path) => files.has(nameOf(path))),
      unlink: call("unlink", (path) => void files.delete(nameOf(path))),
      writeFile: call("writeFile", (path, text) => void files.set(nameOf(path), text)),
      writeTextFile: call("writeTextFile", (path, text, had) => {
        if ((files.get(nameOf(path)) ?? null) !== had) throw new Error("The file changed outside Herdr.");
        files.set(nameOf(path), text);
      }),
    },
  };
}
const nameOf = (path) => path.split("/").at(-1);

// Each engine has a copy of drafts.js of its own, which asks the disk in its name.
const names = ["old", "fresh", "next"];
let disk = null;
globalThis.asksDisk = (who, name, args) => disk.calls[name](who, args);
registerHooks({
  resolve(specifier, { parentURL = "" }, next) {
    const who = /\/tc-files\/drafts\.js\?engine=(\w+)$/.exec(parentURL)?.[1];
    const what = {
      "fs/promises": "fs",
      herdr: "herdr",
      "./shared/handoff.js": "swap",
      "./shared/one-read.js": "start",
    }[specifier];
    return who && what ? { url: `disk:${who}/${what}`, shortCircuit: true } : next(specifier);
  },
  load(url, context, next) {
    const [, who, what] = /^disk:(\w+)\/(\w+)$/.exec(url) ?? [];
    if (!who) return next(url, context);
    if (what === "swap")
      return {
        format: "module",
        source: `export const SWAP_MS = 60_000;\nexport const isSwapping = () => globalThis.isOnItsWayOut("${who}");`,
        shortCircuit: true,
      };
    if (what === "start")
      return {
        format: "module",
        source: `export const startedAt = () => globalThis.startOf.${who};`,
        shortCircuit: true,
      };
    const all =
      what === "herdr" ? ["writeTextFile"] : ["readdir", "mkdir", "readFile", "exists", "unlink", "writeFile"];
    return {
      format: "module",
      source: `export const appHome = () => "/app";\n${all.map((name) => `export const ${name} = (...args) => globalThis.asksDisk("${who}", "${name}", args);`).join("\n")}`,
      shortCircuit: true,
    };
  },
});
await loadMod("tc-files/drafts.js"); // What they share.
const engines = {};
for (const who of names) {
  delete globalThis[STORE];
  const drafts = await import(`${new URL("./drafts.js", import.meta.url).href}?engine=${who}`);
  engines[who] = { who, drafts, all: globalThis[STORE] };
}
const emptied = ({ all }) => {
  for (const [name, known] of Object.entries(all))
    if (known?.clear) known.clear();
    else if (name !== "asked") all[name] = typeof known === "number" ? 0 : null;
};

let clock = Date.now();
async function round(seed, steps) {
  const roll = random(seed),
    pick = (all) => all[Math.floor(roll() * all.length)],
    isCalm = seed % 3 === 0,
    isAlone = seed % 6 === 0;
  let canFail = !isCalm;
  // In some rounds nothing can be read for a while, though it can be written.
  const cantRead = seed % 5 === 1 ? { from: Math.floor(roll() * 60), for: Math.floor(roll() * 60) } : null;
  let calls = 0;
  disk = diskOf((name) => {
    if (canFail && cantRead && name === "readFile" && ++calls > cantRead.from && calls < cantRead.from + cantRead.for)
      return "before";
    return canFail && roll() < 0.12 ? pick(["before", "before", "after"]) : null;
  });
  for (const one of Object.values(engines)) emptied(one);
  const typed = [],
    saved = [],
    safe = new Set(); // Those that the engine they were typed in has said are on disk.
  let count = 0;
  // A tab with the file open in one of them, as editing.js has it.
  const tab = (engine) => {
    const { drafts, all } = engine,
      me = { build: drafts.BUILD, at: 0, flush() {} };
    let text = null;
    const its = [];
    const one = {
      engine,
      jobs: new Set(),
      opens() {
        if (text !== null) return;
        drafts.take(ONE, me);
        text = drafts.draftOf(ONE)?.text ?? "";
      },
      types() {
        one.opens();
        const word = `w${++count}.`;
        typed.push(word);
        its.push(word);
        text += word;
        drafts.keepDraft(ONE, "", text);
      },
      ticks() {
        if (text !== null) {
          drafts.beat(me);
          const next = drafts.takesIn?.(ONE);
          if (next) drafts.keepDraft(ONE, next.base, (text = next.text));
        }
        if (roll() < 0.6) all.lookedAt = 0;
        if (drafts.isDue?.() ?? true) one.writes();
      },
      writes() {
        const job = drafts.writeDrafts(sleep).finally(() => one.jobs.delete(job));
        one.jobs.add(job);
      },
      // Saved and then put back, if there's something to.
      saves() {
        if (text === null || drafts.draftOf(ONE)?.text !== text) return;
        saved.push(text);
        drafts.dropDraft(ONE);
        const back = drafts.asides?.(ONE).at(-1);
        if (back && roll() < 0.5) drafts.keepDraft(ONE, back.base, (text = back.text));
      },
      notes() {
        if (!drafts.isBehind()) for (const word of its) safe.add(word);
      },
      isCalm: () => !one.jobs.size && !drafts.isBehind(),
    };
    return one;
  };
  const [old, fresh] = names.map((who) => tab(engines[who]));
  old.writes();
  const has = { fresh: false, old: true };
  globalThis.startOf = { old: clock - 1e6, fresh: null, next: clock + 1e6 };
  let now = old;
  const waits = async () => {
    const ms = pick([0, 1, 30, 500, 1200, 6000]); // The last is longer than a write waits for the one before it.
    clock += ms;
    if (has.fresh && has.old) globalThis.startOf.fresh += ms; // They're side by side for less than a minute.
    for (let i = pick([0, 0, 1, 2, 5, 20]); i > 0; i--) await sleep();
  };
  globalThis.isOnItsWayOut = (who) => has.fresh && who === "old";
  for (let i = 0; i < 24; i++) {
    const step = pick([
      "types",
      "types",
      "types",
      "ticks",
      "ticks",
      "both",
      "writes",
      "saves",
      "starts",
      "goes",
      "ends",
    ]);
    clock += 1;
    if (step === "starts" && !isAlone && !has.fresh) {
      has.fresh = true;
      globalThis.startOf.fresh = clock;
      fresh.writes();
    } else if (step === "goes" && has.fresh && now === old) now = fresh;
    else if (step === "ends" && now === fresh && has.old) {
      has.old = false;
      old.notes();
      disk.ended.add("old");
    } else if (step === "both") {
      if (has.old) old.ticks();
      if (has.fresh) fresh.ticks();
    } else if (now[step]) {
      if (step === "saves" && roll() < 0.6) continue;
      now[step]();
    } else continue;
    steps.push(`${now === old ? "old" : "fresh"} ${step}${step === "types" ? ` ${typed.at(-1)}` : ""}`);
    if (has.old && now === old) old.notes();
    await waits();
  }
  canFail = false;
  for (const one of [old, fresh]) {
    if (one === fresh ? !has.fresh : !has.old) continue;
    for (let i = 0; i < 40 && (i < 3 || !one.isCalm()); i++) {
      clock += 6000;
      one.engine.all.lookedAt = 0;
      one.ticks();
      for (let i = 0; i < 40 && one.jobs.size; i++) await sleep();
    }
    one.notes();
    assert.equal(one.engine.drafts.isBehind(), false, "all of it is on disk in the end");
  }
  // The minute is over in which no file is deleted, and the old one has mostly ended by then.
  if (has.fresh && seed % 2) {
    if (seed % 4 === 1) disk.ended.add("old");
    const live = [fresh, ...(disk.ended.has("old") || !has.old ? [] : [old])];
    globalThis.isOnItsWayOut = () => false;
    clock += 120_000;
    for (let i = 0; i < 6; i++) {
      clock += 6000;
      for (const one of live) {
        one.ticks();
        for (let i = 0; i < 60 && one.jobs.size; i++) await sleep();
      }
    }
  }
  const texts = () =>
    [...disk.files].filter(([name]) => !name.endsWith(".unread")).flatMap(([, text]) => JSON.parse(text).text ?? []);
  const left = texts();
  for (const word of typed)
    if (safe.has(word) && ![...left, ...saved].some((text) => text.includes(word)))
      throw Object.assign(new Error(`${word} is lost in ${JSON.stringify(left)}`), { isLost: true });
  if (isAlone) assert.ok(left.length < 2, `there's one edit: ${JSON.stringify(left)}`);
  // The next start finds all of it.
  const { drafts } = engines.next;
  await drafts.loadDrafts(sleep);
  const found = [...drafts.drafts(), ...(drafts.asides?.(ONE) ?? [])].map(({ text }) => text);
  for (const text of left) assert.ok(found.includes(text), `${text} is found`);
  assert.equal(new Set(found).size, found.length, `each is there once: ${JSON.stringify(found)}`); // A write nobody heard the end of can be there twice.
  return left.length;
}

test("what's typed while a fresh engine takes over is all in the folder of unsaved edits, whatever fails", async () => {
  const { now } = Date,
    { log } = console,
    ends = {};
  host.reset({});
  Date.now = () => clock;
  console.log = () => {};
  try {
    for (const seed of SEEDS) {
      clock += 400_000;
      const steps = [];
      let how;
      try {
        how = `${await round(seed, steps)} in the folder`;
      } catch (e) {
        if (!process.env.COUNT) throw new Error(`seed ${seed}, ${steps.join(", ")}: ${e.message}`, { cause: e });
        how = e.isLost ? "a word is lost" : e.message.slice(0, 40);
        if (process.env.LIST) process.stderr.write(`FAILS ${seed} ${how}\n`);
      }
      ends[how] = (ends[how] ?? 0) + 1;
    }
  } finally {
    Date.now = now;
    console.log = log;
  }
  if (process.env.COUNT) process.stderr.write(`COUNT ${JSON.stringify(ends)}\n`);
});
