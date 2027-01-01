#!/usr/bin/env node
// For hq: a worker that stopped at something only Tommy can clear shows beside HQ while it waits, without ever taking the
// keyboard, and goes away once it's answered. One at a time: the next opens when the first is answered.
//
//   side.mjs sync [last]      what hq-wait.sh runs: puts away what's answered and opens the next that waits. With `last`, as
//                             the wait ends, it sees one that was just answered through
//   side.mjs open <terminal>  opens one that can't say it waits, like a sign-in, or lines it up behind the open one
//   side.mjs show <terminal>  opens one he asked to see, until `away` or a prompt that needs its place
//   side.mjs away             puts the open one away, answered or not
//
// It prints which one is open, which wait their turn, and which it put away. Exit 1 says why nothing opened.
//
// Claude Code says what it stopped at: trust, tool permission, and plan prompts are "permission", and a question card is
// "question", which goes to the Inbox instead. The prompt about a repo's own servers says nothing, so start-worker.sh opens that one.
//
// Herdr's own `terminal.keep` always moves the keyboard into the new pane, where a key meant for HQ could answer the prompt, and a
// label puts the pane beside the tab's last one, which halves Docs. So the pane is written into the layout Herdr keeps in hc, as
// herdr-app/mods/tc-docs/no-handle.mjs does, on the version that was read, so nothing Herdr saved meanwhile is lost. Once
// `terminal.keep` can leave the focus alone and split a pane it's given, that can take the place of `place` (Herdr 0.1.21, 12/24).

import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DOC = "herdr-app",
  TRIES = 5,
  LIMIT_MS = 15_000,
  // Answered this long before it goes, since one prompt often follows another.
  CALM_MS = 3000,
  // In a pane he's in, no key or mouse for this long, or the rest of what he types there would land in HQ.
  STILL_S = 3,
  // HQ gives half its width, unless that leaves two panes too narrow to read, as with Docs at its right. Then it gives half its height.
  NARROW_COLS = 100,
  TALL_ROWS = 40;

// The home folder the shell scripts beside it use, which a test sets.
const HOME = process.env.HOME || os.homedir();

// The pane's id says whose it is, so one the state file never got to name is still found. The × over it goes by the same start
// (herdr-app/shared/close-tab.js), and puts it away instead of ending the worker.
const OURS = "side:";

const isPrompt = (k) => k.status?.state === "blocked" && k.status.kind === "permission";
// What a terminal stands at. One opened by hand waits until this changes.
const standing = (k) => `${k.turn ?? 0} ${k.status?.state ?? ""} ${k.status?.msg ?? ""}`;
const named = (k) => `${k.name ?? "a terminal"} (${k.address})`;
const isLive = (k) => (k.state ?? "live") === "live";

const roots = (doc) => (doc?.spaces ?? []).flatMap((s) => s.tabs ?? []).map((t) => t.root);
function find(node, address, parent = null) {
  if (node?.type === "block" && node.content?.terminal === address) return { node, parent };
  for (const child of node?.children ?? []) {
    const found = find(child, address, node);
    if (found) return found;
  }
  return null;
}
const findIn = (doc, address) =>
  roots(doc)
    .map((root) => find(root, address))
    .find(Boolean) ?? null;

// Puts `address` beside HQ in the layout. Only HQ gives room, so Docs keeps its place and size. Says which side it's on.
export function place(doc, { address: hq, cols = 0, rows = 0 }, address) {
  const at = findIn(doc, hq);
  if (!at?.parent) throw new Error("HQ has no pane to open it beside");
  const { node, parent } = at,
    type = cols < NARROW_COLS && rows >= TALL_ROWS ? "column" : "row",
    id = `${OURS}${address}:${Date.now()}`,
    pane = { type: "block", id, content: { terminal: address } },
    i = parent.children.indexOf(node);
  if (parent.type === type) {
    const half = { weight: (node.size?.weight ?? 1) / 2 };
    node.size = half;
    parent.children.splice(i + 1, 0, { ...pane, size: half });
  } else {
    const { size, ...own } = node,
      even = { weight: 1 };
    parent.children[i] = {
      type,
      id: `${id}:both`,
      ...(size && { size }),
      children: [
        { ...own, size: even },
        { ...pane, size: even },
      ],
    };
  }
  return type === "row" ? "at the right of HQ" : "under HQ";
}

// One look. `state` is what the last one left: the open one, those opened by hand that wait their turn, and what he closed himself.
// `world` reads and changes the window. Gives the state to keep, and a line for each thing it did.
export async function look(state, world) {
  const all = (await world.terminals()).filter(isLive),
    get = (address) => all.find((k) => k.address === address),
    waits = (k, mark) => isPrompt(k) || standing(k) === mark,
    says = [];
  let { open = null, asked = [], closed = {} } = state;
  // A look that was cut off between opening one and noting it left it with no name in the state.
  if (!open) {
    const left = (await world.ours()).find((address) => get(address));
    if (left)
      open = {
        address: left,
        mark: get(left).status ? "" : standing(get(left)),
        says: `Open beside HQ: ${named(get(left))}`,
      };
  }
  // One he closed himself stays closed until it stops at something else.
  closed = Object.fromEntries(
    Object.entries(closed).filter(([address, mark]) => get(address) && standing(get(address)) === mark),
  );

  // Those that wait for its place, in order: one opened by hand first, then the longest waiting.
  const line = async () => {
    asked = asked.filter(({ address, mark }) => get(address) && waits(get(address), mark));
    const waiting = [
        ...asked,
        ...all
          .filter((k) => k.parent === world.me && isPrompt(k) && closed[k.address] !== standing(k))
          .filter((k) => !asked.some((one) => one.address === k.address))
          .sort((a, b) => (a.status_ms ?? 0) - (b.status_ms ?? 0))
          .map((k) => ({ address: k.address, mark: standing(k) })),
      ],
      free = [];
    for (const one of waiting) if (!(await world.isShown(one.address))) free.push(one); // One he has open himself needs nothing.
    return free;
  };
  const done = async () => {
    for (const { address } of await line()) says.push(`Next in line: ${named(get(address))}`);
    asked = asked.filter(({ address }) => address !== open?.address);
    return { open, asked, closed, says };
  };

  if (open) {
    const k = get(open.address),
      isShown = k && (await world.isShown(k.address)),
      // One he only looks at gives way to a prompt, and any other goes once it's answered.
      isWanted = isShown && (open.stays ? !(await line()).length : waits(k, open.mark));
    if (k && !isShown) closed = { ...closed, [k.address]: standing(k) };
    if (!isShown) open = null;
    else if (isWanted) {
      const { calm, ...still } = open;
      open = still;
      says.push(open.says);
      return done();
    } else {
      open = { ...open, calm: open.calm ?? world.now() };
      // Another prompt can only follow while it works.
      const settling = !open.stays && k.status?.state === "working" && world.now() - open.calm < CALM_MS;
      if (settling || (await world.isTyping(k.address))) return done();
      await world.putAway(k.address);
      says.push(
        open.stays ? `${named(k)} gives its place to one that waits.` : `${named(k)} is answered, so it's put away.`,
      );
      open = null;
    }
  }

  const [next] = await line();
  if (next) {
    const k = get(next.address),
      where = await world.show(get(world.me) ?? { address: world.me }, k.address),
      msg = (k.status?.msg ?? "").replace(/\s+/g, " ").slice(0, 200);
    open = { ...next, says: `Open ${where}: ${named(k)}${msg && `, "${msg}"`}` };
    says.push(open.says);
  }
  return done();
}

export function connect() {
  const hc = spawn("hc", ["connect"], { stdio: ["pipe", "pipe", "ignore"], windowsHide: true }),
    waiting = new Map();
  let left = "",
    id = 0,
    over = null;
  const end = (why) => {
    over = why;
    for (const { fail } of waiting.values()) fail(new Error(why));
    waiting.clear();
  };
  hc.on("error", (err) => end(err.message)).on("close", () => end("hc ended"));
  hc.stdin.on("error", () => {}); // It ended, which `close` says.
  hc.stdout.setEncoding("utf8").on("data", (text) => {
    const lines = (left + text).split("\n");
    left = lines.pop();
    for (const line of lines.filter((one) => one.trim())) {
      let said;
      try {
        said = JSON.parse(line);
      } catch {
        end("hc said something else");
        continue;
      }
      const asked = waiting.get(said.id);
      waiting.delete(said.id);
      if (said.error) asked?.fail(Object.assign(new Error(said.error.message), { kind: said.error.data?.kind }));
      else asked?.done(said.result);
    }
  });
  const call = (method, params) =>
    new Promise((done, fail) => {
      if (over) return fail(new Error(over));
      id += 1;
      waiting.set(id, { done, fail });
      hc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  return { call, stop: () => hc.kill() };
}

const run = (command, args) =>
  new Promise((done, fail) => {
    execFile(command, args, { encoding: "utf8", timeout: 5000, windowsHide: true }, (err, out) =>
      err
        ? fail(
            new Error(`${path.basename(command)} ${args.slice(0, 2).join(" ")} failed: ${(out || err.message).trim()}`),
          )
        : done(out),
    );
  });
const pause = (ms) =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

export function realWorld(call, me, app = run) {
  const here = path.dirname(fileURLToPath(import.meta.url)),
    home = process.env.HERDR_APP_HOME || path.join(HOME, ".config/herdr-app"),
    layout = () => call("doc.get", { name: DOC }),
    ours = async () => {
      const blocks = (node) => (node?.type === "block" ? [node] : (node?.children ?? []).flatMap(blocks));
      return roots((await layout()).value)
        .flatMap(blocks)
        .filter((one) => `${one.id}`.startsWith(OURS) && one.content?.terminal)
        .map((one) => one.content.terminal);
    },
    isShown = async (address) => Boolean(findIn((await layout()).value, address)),
    paneOf = async (address) => findIn((await layout()).value, address)?.node.id,
    focused = async () => JSON.parse(await app("herdr-app", ["status"])).focused_pane;
  // HQ zoomed over its tab would hide the new pane. Anything else zoomed is what he's reading, so it stays.
  const unzoom = async (hq) => {
    let view = null;
    try {
      view = JSON.parse(fs.readFileSync(path.join(home, "view.json"), "utf8"));
    } catch {
      return;
    }
    const pane = await paneOf(hq);
    if (Object.values(view.tabs ?? {}).some((tab) => pane && tab.zoomed === pane))
      await app("herdr-app", ["do", "pane.zoom", "--pane", pane]);
  };
  return {
    me,
    now: Date.now,
    terminals: async () => (await call("terminal.list", {})).terminals,
    isShown,
    ours,
    // Herdr's newest write wins, so one it was making at the same time can drop this one: it's looked at again, and written again.
    async show(hq, address) {
      let where = "beside HQ";
      for (let i = 0; i < TRIES; i += 1) {
        const { value, version } = await layout();
        if (!findIn(value, address)) {
          where = place(value, hq, address);
          try {
            await call("doc.set", { name: DOC, value, version });
          } catch (err) {
            if (err.kind !== "conflict") throw err;
          }
        }
        await pause(400);
        if (await isShown(address)) {
          await unzoom(hq.address).catch(() => {}); // It's open either way.
          return where;
        }
      }
      throw new Error("Herdr didn't keep the pane");
    },
    async putAway(address) {
      await app("herdr-app", ["do", "terminal.park", "--terminal", address]);
      for (let i = 0; i < TRIES; i += 1) {
        if (!(await isShown(address))) return;
        await pause(200);
      }
      throw new Error("Herdr kept the pane open");
    },
    async isTyping(address) {
      if ((await focused()) !== (await paneOf(address))) return false;
      const still = parseInt(await run("bash", [path.join(here, "untouched.sh")]).catch(() => ""), 10);
      return still < STILL_S; // Unknown counts as still.
    },
  };
}

async function main([command, name]) {
  const me = process.env.HC_TERMINAL_ID,
    folder = path.join(HOME, ".local/state/hq"),
    file = path.join(folder, "side"),
    lock = `${file}.lock`;
  if (
    !["sync", "open", "show", "away"].includes(command) ||
    ["open", "show"].includes(command) !== Boolean(name && name !== "last")
  ) {
    console.error("usage: side.mjs sync [last] | open <terminal> | show <terminal> | away");
    return 2;
  }
  if (!me) throw new Error("this isn't running in Herdr");
  fs.mkdirSync(folder, { recursive: true });
  // The wait and a worker's start can both come at once, and one at a time keeps to one pane. A lock left by a killed one goes stale.
  for (let i = 0; ; i += 1) {
    try {
      fs.mkdirSync(lock);
      break;
    } catch (err) {
      if (err.code !== "EEXIST" && err.code !== "EPERM") throw err;
      const age = Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? 0);
      if (age > LIMIT_MS + 5000) fs.rmSync(lock, { recursive: true, force: true });
      else if (i > 100) throw new Error("another look at it is still running");
      await pause(100);
    }
  }
  const { call, stop } = connect();
  const late = setTimeout(() => {
    console.error("side: hc or Herdr didn't answer");
    stop();
    fs.rmSync(lock, { recursive: true, force: true });
    process.exit(1);
  }, LIMIT_MS);
  try {
    let state = {};
    try {
      state = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      // None is open.
    }
    const world = realWorld(call, me);
    let address = null;
    if (command === "away") {
      if (state.open && (await world.isShown(state.open.address))) await world.putAway(state.open.address);
      // Still waiting on him, it would open again at the next look.
      const k = (await world.terminals()).find((one) => one.address === state.open?.address);
      if (k) state.closed = { ...state.closed, [k.address]: standing(k) };
      state.open = null;
    } else {
      if (name && name !== "last") {
        const k = (await world.terminals()).find((one) => one.address === name || one.name === name);
        if (!k) throw new Error(`there is no terminal ${name}`);
        address = k.address;
        if (await world.isShown(k.address)) {
          console.log(`${named(k)} already has a pane.`);
          return 0;
        }
        if (state.closed) delete state.closed[k.address];
        if (state.open?.address !== k.address)
          if (command === "show") {
            if (state.open) throw new Error(`${state.open.says}, and that one comes first`);
            const where = await world.show(
              (await world.terminals()).find((one) => one.address === me) ?? { address: me },
              k.address,
            );
            state.open = { address: k.address, stays: true, says: `Open ${where}: ${named(k)}, to look at` };
          } else
            state.asked = [
              ...(state.asked ?? []).filter((one) => one.address !== k.address),
              { address: k.address, mark: standing(k) },
            ];
      }
      let says = [];
      for (let i = 0; ; i += 1) {
        const { says: said, ...next } = await look(state, world);
        // What's open and in line is said once, as it stands at the end.
        says = [...says.filter((line) => /put away|gives its place/.test(line)), ...said];
        state = next;
        if (name !== "last" || !state.open?.calm || i === 2) break;
        await pause(CALM_MS);
      }
      for (const line of new Set(says)) console.log(line);
    }
    // The wait looks again every few seconds while this file holds an address, so it goes once nothing is left.
    if (state.open || state.asked?.length || Object.keys(state.closed ?? {}).length) {
      fs.writeFileSync(`${file}.new`, JSON.stringify(state));
      fs.renameSync(`${file}.new`, file);
    } else fs.rmSync(file, { force: true });
    return 0;
  } finally {
    clearTimeout(late);
    stop();
    fs.rmSync(lock, { recursive: true, force: true });
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)))
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (err) {
    console.error(`side: ${err.message}`);
    process.exitCode = 1;
  }
