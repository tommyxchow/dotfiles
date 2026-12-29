// Takes Herdr's drag handle off a page beside a terminal, since it shows over the middle of the page's row and takes every
// press there. The terminal keeps its own, and dropped on the page it swaps with it or goes to that side.
//
//   node no-handle.mjs <pane id>...
//
// Herdr has `movable` for one pane, but no command that sets it. A tab's panes are a layout tree in the document Herdr keeps
// in hc, so it's set there. That document's shape is Herdr's own: anything it doesn't know, this leaves as it is, and the handle
// stays. A write goes through only on the version that was read, so nothing Herdr saved meanwhile is lost.

import { spawn } from "node:child_process";
import { realpathSync } from "node:fs";

const DOC = "herdr-app",
  MOD = "tc-docs",
  TRIES = 8,
  WAIT_MS = 500,
  LIMIT_MS = 8000;

// How many of these panes are in `doc`, and how many lost it. One that says `movable` already was set by someone, or by this.
export function takeOff(doc, panes) {
  let found = 0,
    lost = 0;
  const walk = (node) => {
    if (node?.type === "block" && panes.includes(node.id) && node.content?.mod === MOD) {
      found += 1;
      if (node.movable === undefined) {
        node.movable = false;
        lost += 1;
      }
    }
    if (Array.isArray(node?.children)) node.children.forEach(walk);
  };
  for (const space of Array.isArray(doc?.spaces) ? doc.spaces : [])
    for (const tab of Array.isArray(space?.tabs) ? space.tabs : []) walk(tab?.root);
  return { found, lost };
}

// `call` asks hc one thing. True once written, and false with nothing to write. A pane can be on screen a moment before Herdr
// has saved it, so one that isn't there yet is looked for again.
export async function noHandle(
  call,
  panes,
  wait = () =>
    new Promise((done) => {
      setTimeout(done, WAIT_MS);
    }),
) {
  for (let i = 1; i <= TRIES; i += 1) {
    const { value, version } = await call("doc.get", { name: DOC }),
      { found, lost } = takeOff(value, panes),
      all = found === panes.length;
    if (!all && i < TRIES) {
      await wait();
      continue;
    }
    try {
      if (lost) await call("doc.set", { name: DOC, value, version });
      if (!all) throw new Error("Herdr hasn't saved that pane");
      return lost > 0;
    } catch (err) {
      if (err.kind !== "conflict") throw err;
    }
  }
  throw new Error(`Herdr saved its tabs ${TRIES} times meanwhile`);
}

// Also what mods/tc-tabs/move-pane.mjs asks hc through.
export function connect() {
  const hc = spawn("hc", ["connect"], { stdio: ["pipe", "pipe", "ignore"], windowsHide: true }),
    waiting = new Map();
  let left = "",
    id = 0;
  const end = (why, failedStart = false) => {
    for (const { fail } of waiting.values()) fail(Object.assign(new Error(why), { failedStart }));
    waiting.clear();
  };
  hc.on("error", (err) => end(err.message, hc.pid === undefined)).on("close", () => end("hc ended"));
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
      id += 1;
      waiting.set(id, { done, fail });
      hc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  return { call, stop: () => hc.kill() };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(new URL(import.meta.url))) {
  const { call, stop } = connect(),
    late = setTimeout(() => {
      console.error("hc didn't answer");
      stop();
      process.exit(1);
    }, LIMIT_MS);
  try {
    await noHandle(call, process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
  clearTimeout(late);
  stop();
}
