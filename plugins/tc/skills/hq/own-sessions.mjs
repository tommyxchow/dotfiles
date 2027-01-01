#!/usr/bin/env node
// For hq: the sessions Tommy started himself, which aren't HQ's children, so `hc wait` says nothing of them. It names each and
// how it stands, and never opens what one says.
//
//   own-sessions.mjs wait      what hq-wait.sh runs: names each that needs him, finished or failed, once. Exit 0 with something to
//                              say, 3 while one may still have news, 1 with none, 2 when it can't tell
//   own-sessions.mjs list      all of them and how each stands, for pickup.sh and a status, and any computer that can't be reached
//   own-sessions.mjs look      the same for a program that shows only some of it, as JSON: [{ who, place, state, says }]. It marks nothing as
//                              told, so the wait still says it
//   own-sessions.mjs working   the names of those at work, for reminders.sh
//   own-sessions.mjs outside   the names of those outside Herdr that work, however long, or don't say, for sleep-now.sh. Exit 2 when
//                              it can't tell
//
// Any agent in Herdr comes from `hc ls`, also on a computer added with `hc machine add`, as `<computer>/t3`. Claude Code's sessions
// outside Herdr come from `claude agents --json`, its supported way to read them from a script
// (https://code.claude.com/docs/en/agent-view). Neither says since when, so each look is kept and compared with the next.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { leaves } from "../../../../bin/activity.mjs";

const MIN = 60_000,
  HOUR = 60 * MIN;
// He's often right there, answering a prompt or typing the next message, so neither is news at once.
export const PROMPT_MS = 2 * MIN;
export const REST_MS = 10 * MIN;
// One that has stood the same for this long, like at a prompt since yesterday, no longer keeps HQ's wait up.
export const OLD_MS = 12 * HOUR;
// With no look for this long, HQ can't say it stood the same all along.
export const GAP_MS = HOUR;
const KEEP_MS = 14 * 24 * HOUR;

const NOTES = path.join(process.env.HOME || os.homedir(), ".local/state/hq/own-sessions.json");

// What Claude Code and hc call each state.
const STATES = {
  busy: "working",
  working: "working",
  waiting: "needs",
  blocked: "needs",
  idle: "rests",
  done: "rests",
  failed: "failed",
  error: "failed",
  stopped: "stopped",
};
const NEWS = { needs: "needs Tommy", rests: "finished", failed: "stopped on an error" };
const STANDS = {
  ...NEWS,
  rests: "at rest",
  working: "working",
  stopped: "stopped",
  unknown: "running, with no word on how it stands",
};
const AFTER = { needs: PROMPT_MS, rests: REST_MS, failed: 0 };

// A folder as `~/Developer/shop`, or null outside his code, which is in the same two places on every computer.
export function codeFolder(folder) {
  const at = path.posix.normalize(String(folder ?? "").replaceAll("\\", "/")),
    found = /^(?:[a-z]:)?\/(?:users|home)\/[^/]+\/((?:Developer|\.herdr\/worktrees)(?:\/.*)?)$/i.exec(at);
  return found && `~/${found[1].replace(/\/$/, "")}`;
}
const same = (folder) => String(folder).replaceAll("\\", "/").toLowerCase();
const isClaude = (k) => /^claude/.test(k.agent ?? "");
const isAgent = (k) => k.status != null || /^(claude|opencode|codex)/.test(k.agent ?? "");

// Those that are his, out of everything that runs. `details` is what `hc get` says of each agent with no parent, by address.
function ownIn({ sessions, terminals, details, session }) {
  // One with a parent is somebody's helper, and one with a goal is a worker of an HQ before this one. Others set `tc.agent` too.
  const isHis = (k) => {
    const labels = details[k.address]?.labels ?? {};
    return !k.parent && !labels["tc.goal"] && !/^hq/.test(labels["tc.agent"] ?? "");
  };
  let left = sessions.filter((s) => s.sessionId !== session && s.name !== "hq");
  const sessionOf = new Map(),
    take = (k, isIt) => {
      const it = !sessionOf.has(k) && left.find(isIt);
      if (!it) return;
      sessionOf.set(k, it);
      left = left.filter((s) => s !== it);
    };
  // Each terminal's own session, by its process, else its name, and for one that took a new name its folder.
  const inHerdr = terminals.filter((k) => !k.address.includes("/") && isClaude(k)),
    pidOf = (k) => details[k.address]?.foreground?.pid;
  for (const k of inHerdr) take(k, (s) => (pidOf(k) ? s.pid === pidOf(k) : k.name && s.name === k.name));
  // One with no turn yet may have none, and of two in a folder nobody can say which is the terminal's.
  for (const k of inHerdr)
    if (!pidOf(k) && k.turn) {
      const beside = left.filter((s) => same(s.cwd) === same(k.cwd));
      if (beside.length === 1) take(k, (s) => s === beside[0]);
    }
  return (
    [
      ...left.map((s) => ({ id: s.sessionId ?? s.id ?? s.pid, name: s.name, cwd: s.cwd, status: s.state ?? s.status })),
      ...terminals.filter(isHis).map((k) => ({
        id: k.address,
        address: k.address,
        name: k.name || sessionOf.get(k)?.name,
        // Where the terminal was opened, and what runs in it can be somewhere else.
        cwd: details[k.address]?.foreground?.cwd ?? k.cwd,
        status: k.status,
        isLost: !details[k.address],
      })),
    ]
      // quit.sh --old-hqs opens an old HQ as ended-hq for a moment, to take it off Claude's list.
      .filter((one) => !leaves(one.cwd ?? "", one.name ?? "", "") && one.name !== "ended-hq")
      .map((one) => ({ ...one, state: STATES[one.status] ?? "unknown" }))
  );
}

// What runs outside Herdr for all anyone can prove, which is what a sleeping computer would stop: a name or a folder that fits is no proof,
// only the process `hc get` gave for a terminal here that still runs.
function outsideIn({ sessions, terminals, details, session }) {
  const live = terminals.filter((k) => !k.address.includes("/") && (k.state ?? "live") === "live"),
    pids = new Set(live.flatMap((k) => details[k.address]?.foreground?.pid ?? []));
  return sessions.filter((s) => s.sessionId !== session && !pids.has(s.pid));
}

// A chat can title itself, so its name is one short line and never more.
const clean = (words) => {
  const line = String(words ?? "")
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, " ")
    .trim();
  return line.length > 60 ? `${line.slice(0, 59)}…` : line;
};
const whoIs = ({ name, address }) => `"${clean(name) || "no name"}"${address ? ` (${address})` : ""}`;
const placeOf = ({ cwd }) => (codeFolder(cwd) ? `in ${clean(codeFolder(cwd))}` : "outside the code folders");
const lineOf = (one, says) => `${whoIs(one)} ${placeOf(one)}: ${says}`;

const json = (command, ...args) =>
  new Promise((resolve) =>
    // Asked twice in a row, which has to fit in the ten seconds reminders.sh's hook has.
    execFile(command, args, { timeout: 4000, windowsHide: true, maxBuffer: 32 << 20 }, (error, out) => {
      try {
        resolve(error ? (error.code === "ENOENT" ? undefined : null) : JSON.parse(out));
      } catch {
        resolve(null);
      }
    }),
  );
// What a test puts its own in place of.
const computer = {
  me: process.env.HC_TERMINAL_ID,
  session: process.env.CLAUDE_CODE_SESSION_ID,
  now: () => Date.now(),
  sessions: () => json("claude", "agents", "--json", "--all"),
  terminals: () => json("hc", "ls", "--json"),
  details: (address) => json("hc", "get", address, "--json"),
  notes() {
    try {
      return JSON.parse(fs.readFileSync(NOTES, "utf8"));
    } catch {
      return {};
    }
  },
  keep(notes) {
    if (!fs.existsSync(path.dirname(NOTES))) return;
    fs.writeFileSync(`${NOTES}.${process.pid}`, JSON.stringify(notes));
    fs.renameSync(`${NOTES}.${process.pid}`, NOTES);
  },
  say: (line) => console.log(line),
};

const fail = (why, code) => {
  console.error(`own-sessions: ${why}`);
  return code;
};

export async function main([command], world = computer) {
  if (!["wait", "list", "look", "working", "outside"].includes(command))
    return fail("use it as own-sessions.mjs wait | list | look | working | outside", 64);
  const [found, listed] = await Promise.all([world.sessions(), world.terminals()]);
  // Where Claude Code isn't installed there are none. It is where HQ is one of its sessions, though this can't find it.
  const sessions = found === undefined && !(command === "outside" && world.session) ? [] : found;
  if (!Array.isArray(sessions) || !Array.isArray(listed?.terminals)) return fail("claude or hc didn't answer", 2);
  const terminals = listed.terminals.filter((k) => isAgent(k) && k.address !== world.me),
    // `hc get` takes a child's news from the wait, so none of HQ's is asked.
    alone = terminals.filter((k) => !k.parent),
    details = Object.fromEntries(
      await Promise.all(alone.map(async (k) => [k.address, await world.details(k.address)])),
    ),
    own = ownIn({ sessions, terminals, details, session: world.session });
  const now = world.now(),
    notes = world.notes(),
    lines = [],
    rows = [], // What `list` and `look` say of each.
    isAll = command !== "wait";
  // Since when one stands as it does, as far as HQ has looked, and whether that's too long to keep the wait up for.
  const standing = ({ id, state }) => {
    const last = notes[id];
    return last?.state === state && now - last.at < GAP_MS ? last : { state, since: now, owed: last?.owed ?? false };
  };
  const isOld = (note) => now - note.since >= OLD_MS;
  if (command === "working") {
    for (const one of own)
      if (one.state === "working" && !one.isLost && !isOld(standing(one))) world.say(clean(one.name) || "no name");
    return 0;
  }
  if (command === "outside") {
    for (const { name, state, status } of outsideIn({ sessions, terminals, details, session: world.session }))
      if (["working", undefined].includes(STATES[state ?? status])) world.say(clean(name) || "no name");
    return 0;
  }
  let later = false;
  for (const one of own) {
    // Whose it is and where it runs only `hc get` says, so with no answer nothing is told but that.
    // One that never answers doesn't keep the wait up for good.
    const lost = `${one.id} lost`;
    if (one.isLost) {
      notes[lost] = { ...standing({ id: lost, state: "lost" }), at: now };
      if (now - notes[lost].since < REST_MS) later = true;
      rows.push({ who: one.address, state: "lost", says: "didn't answer, so there's no telling whose it is" });
      continue;
    }
    delete notes[lost];
    const { state } = one,
      // `owed` once it worked, until he's told how that ended. One first seen at rest finished before HQ looked, so it's no news.
      note = standing(one);
    if (state === "working" || state === "needs") note.owed = true;
    note.at = now;
    notes[one.id] = note;
    const isNews = state in NEWS && (state === "needs" ? !note.told : note.owed),
      isDue = isNews && (isAll || now - note.since >= AFTER[state]);
    if (isDue && state === "needs") note.told = true;
    else if (isDue) note.owed = false;
    if (isDue) lines.push(lineOf(one, NEWS[state]));
    rows.push({ who: whoIs(one), place: placeOf(one), state, says: isDue ? NEWS[state] : STANDS[state] });
    // One at a prompt goes on once he answers it, and nothing else would say so.
    if ((state === "working" || state === "needs" || (isNews && !isDue)) && !isOld(note)) later = true;
  }
  for (const one of listed.machines ?? [])
    if (one.state !== "connected")
      rows.push({
        who: `The computer ${clean(one.name)}`,
        state: "away",
        says: `can't be reached (${clean(one.state)}), so nothing on it shows`,
      });
  if (command === "look") {
    world.say(JSON.stringify(rows));
    return 0;
  }
  const told =
    command === "list"
      ? rows.map(({ who, place, says }) => (place ? `${who} ${place}: ${says}` : `${who} ${says}`))
      : lines;
  for (const id in notes) if (!(now - notes[id].at < KEEP_MS)) delete notes[id];
  // Said first, since told twice is better than never.
  if (told.length) world.say(told.join("\n"));
  world.keep(notes);
  return command === "list" || told.length ? 0 : later ? 3 : 1;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)))
  process.exitCode = await main(process.argv.slice(2)).catch((error) => fail(error.message, 2)); // 1 would say there are none.
