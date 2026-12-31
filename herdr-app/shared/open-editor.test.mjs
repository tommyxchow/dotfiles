// A draft you have open in an editor, like Notepad or vim after Ctrl+G in Claude Code, is never sent, whatever a look at the session finds:
// all of the picture, only its first part, or nothing, with or without an old box on the shell's screen behind it. Herdr's list can lack the
// session meanwhile, and getting the words ready can take a while.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host, loadMod } from "../test/fake-host.mjs";
import { boxOf } from "../mods/tc-side/finish.mjs";

const SCREENS = JSON.parse(readFileSync(new URL("../test/claude-screens.json", import.meta.url), "utf8"));
const RULE = "─".repeat(60),
  LEFT = ["C:\\shop>", RULE, "❯ ", RULE, "Resume this session with:", "claude --resume 1", ""].join("\r\n"),
  FRONT = "\x1b[?1049h";
// One that has news of the theme turned on for itself.
SCREENS["another editor"] = SCREENS.vim.replaceAll(FRONT, `\x1b[?2031h${FRONT}`);
const EDITORS = ["another editor", "notepad", "notepad, small window", "vim", "editor in its own window"],
  ALL = ["at rest", "draft", "menu", ...EDITORS];
// The Inbox and Docs each load a copy of their own.
const panels = [await loadMod("../shared/deliver.js"), await loadMod("../shared/deliver.js")];

const randomFrom = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};

// One run: messages sent and Send both now pressed from both panels, while you open and close editors. Time moves only while all of
// them wait, so nothing changes between a look and what's done on it.
async function day(seed) {
  const random = randomFrom(seed),
    any = (list) => list[Math.floor(random() * list.length)],
    { now: real } = Date;
  let now = 1_798_000_000_000,
    shows = any(ALL),
    keyed = false, // There's room under the draft, and nothing was done there since.
    keyedAt = 0,
    steady = false;
  const asleep = [],
    went = [],
    wrong = [];
  const cx = {
    spawn: (fn) => void Promise.resolve(fn(cx)).catch((e) => wrong.push(`${e.stack}`)),
    sleep: (ms) => new Promise((resolve) => asleep.push({ at: now + ms, resolve })),
  };
  const terminals = [{ address: "t1", status: "idle", turn: 3, program: { key: "claude", agent: true } }];
  host.reset({
    terminals,
    arrived: () => "no",
    boxes: () => {
      const isLeft = random() < 0.5,
        paint = isLeft ? SCREENS[shows].replace(FRONT, `${LEFT}${FRONT}`) : SCREENS[shows],
        how = steady ? 1 : random();
      if (how < 0.1) throw new Error("timed out");
      return boxOf(how < 0.45 ? paint.slice(0, Math.floor(random() * paint.length)) : paint, "claude-code");
    },
    hc: async (args, options) => {
      if (args[0] !== "send") throw new Error(`not in this test: ${args}`);
      // The panel's own can't start, so Herdr's is used.
      if (options && random() < 0.2) throw new Error("not found");
      // herdr-core holds one for what's typed there after a press made that room, until its time is over.
      if (shows === "draft" && !keyed && now - keyedAt < 20_000) {
        now += 40_000;
        throw new Error("timed out");
      }
      if (shows !== "at rest" && !keyed) wrong.push(`"${args[2]}" was sent with this there: ${shows}`);
      went.push(...args[2].split("\n\n"));
      shows = "at rest"; // It went, with the draft it was put under.
      keyed = false;
      return { code: 0, stdout: "", stderr: "" };
    },
  });
  host.refuse = (_command, { keys }) => {
    if (keys === "ctrl-u" && !keyed ? shows !== "at rest" : !["at rest", "draft"].includes(shows))
      wrong.push(`${keys} was pressed with this there: ${shows}`);
    if (keys === "ctrl-end") {
      keyed = true;
      keyedAt = now;
    }
    return false;
  };
  Date.now = () => now;
  globalThis.tcSendWaits.clear();
  const turns = async () => {
    for (let i = 0; i < 40; i++) await new Promise((resolve) => setImmediate(resolve));
  };
  const ends = [];
  let sent = 0;
  try {
    for (let step = 0; step < 60 || ends.some((one) => !one.how); step++) {
      steady = step >= 60;
      assert.ok(step < 2000, "a message never went and never failed");
      if (steady) {
        shows = "at rest";
        keyed = false;
        host.state.terminals = terminals;
      } else {
        if (random() < 0.3) {
          shows = any(ALL);
          keyed = false;
        }
        host.state.terminals = random() < 0.4 ? [] : terminals;
        if (sent < 4 && random() < 0.15) {
          const words = `m${sent++}`,
            isSlow = random() < 0.5,
            says = async () => (await cx.sleep(isSlow ? 300 + random() * 1000 : 0), words),
            end = { words, how: null };
          ends.push(end);
          any(panels)
            .deliver({ address: "t1", chat: "90001 a" }, isSlow ? says : words, cx)
            .then(
              () => (end.how = "went"),
              (e) => (end.how = e.message),
            );
        }
        if (random() < 0.2) void any(panels).sendBoth("t1", 1, cx);
      }
      await turns();
      const next = Math.min(...asleep.map(({ at }) => at));
      if (next < Infinity) now = Math.max(now, next);
      for (const one of asleep.splice(0)) one.at <= now ? one.resolve() : asleep.push(one);
      await turns();
    }
  } finally {
    Date.now = real;
    host.refuse = null;
  }
  assert.deepEqual(wrong, [], `seed ${seed}`);
  // Each arrived once, however long an editor was in the way.
  assert.deepEqual(went.toSorted(), ends.map(({ words }) => words).toSorted(), `seed ${seed}`);
}

test("whatever each look finds, nothing goes into an editor or a menu, and each message arrives once", async () => {
  const seeds = process.env.SEED ? [Number(process.env.SEED)] : Array.from({ length: 150 }, (_, i) => i + 1);
  for (const seed of seeds) await day(seed);
});
