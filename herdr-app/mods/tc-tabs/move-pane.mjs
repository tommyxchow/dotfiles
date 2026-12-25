// Puts one tab beside a pane of another, or a pane in a tab of its own, with every program in them running on.
//
//   node move-pane.mjs beside <tab> <pane> left|right|top|bottom [name]
//   node move-pane.mjs apart <pane> [name]
//
// `name` is what someone called the tab, or for `apart` what its new one is called. It prints the tab it's in now. Exit 1 says why nothing moved.
//
// Herdr has no command for it (herdrdev/herdr-app#434, #913 and #1452, and their pull request #1756): this file and shared/beside.js can go
// once `pane.move` or the like takes another tab. Its `terminal.park` and `terminal.keep` leave a program with no tab in between, give the
// new pane the keyboard and split the tab's last one. So the pane moves in the document where Herdr keeps its tabs, in one write on the
// version that was read, as in plugins/tc/skills/hq/side.mjs. It's in one tab or the other at every moment, with the id it had, and Herdr
// goes on showing the same terminal. A write that comes to nothing leaves it where it was.

import { randomBytes } from "node:crypto";
import { realpathSync } from "node:fs";
import { connect } from "../tc-docs/no-handle.mjs";

const DOC = "herdr-app",
  TRIES = 6,
  // How long until a write of Herdr's own, begun before this one, would have shown.
  SETTLED_MS = 400,
  LIMIT_MS = 10_000;

const ACROSS = { left: "row", right: "row", top: "column", bottom: "column" },
  FIRST = new Set(["left", "top"]);
const fresh = (kind) => `${kind}${randomBytes(16).toString("hex")}`;
const isSplit = (node) => node?.type === "row" || node?.type === "column";
const weight = (node) => node.size?.weight ?? 1;
const sized = (node, share) => ({ ...node, size: { weight: share } });
const blocks = (node) => (isSplit(node) ? (node.children ?? []).flatMap(blocks) : node ? [node] : []);
const tabsOf = (doc) => (doc?.spaces ?? []).flatMap((space) => (space.tabs ?? []).map((tab, i) => ({ space, tab, i })));

// The tab a pane is in, and what of that tab's tree holds it.
function find(doc, id) {
  const within = (node) => {
    const at = (node.children ?? []).findIndex((one) => one.id === id);
    if (at >= 0) return { parent: node, at };
    for (const one of node.children ?? []) {
      const found = isSplit(one) && within(one);
      if (found) return found;
    }
    return null;
  };
  for (const one of tabsOf(doc)) {
    const found = within(one.tab.root);
    if (found) return { ...one, ...found };
  }
  return null;
}

// The pane carries its tab's name while it's in another, and gives it back. A page's own title stays: it says what it is.
const isSession = (block) => Boolean(block.content?.terminal);

// Changes `doc`, and says which panes moved and which tab they're in now.
export function beside(doc, tabId, paneId, side, name = "") {
  const from = tabsOf(doc).find(({ tab }) => tab.id === tabId),
    to = find(doc, paneId),
    type = ACROSS[side];
  if (!type) throw new Error(`there is no side called ${side}`);
  if (!from) throw new Error("That tab has closed.");
  if (!to) throw new Error("What you dropped it on has closed.");
  if (from.space !== to.space) throw new Error("It's in another space.");
  if (from.tab === to.tab) throw new Error("It's already in this tab.");
  const { root } = from.tab,
    panes = blocks(root),
    { parent, at } = to,
    target = parent.children[at],
    // A tab split already comes as it is, in the room of one pane.
    own = root.children.length > 1 ? { type: root.type, id: fresh("s"), children: root.children } : root.children[0];
  if (!own) throw new Error("That tab is empty.");
  if (name && panes.length === 1 && isSession(own)) own.title = name;
  const pair = (one, other) => (FIRST.has(side) ? [other, one] : [one, other]);
  if (parent.type === type) {
    const half = weight(target) / 2,
      all = own.type === type ? own.children : [own],
      sum = all.reduce((most, one) => most + weight(one), 0),
      moved = all.map((one) => sized(one, (half * (own === one ? sum : weight(one))) / sum));
    parent.children.splice(at, 1, ...pair([sized(target, half)], moved).flat());
  } else {
    const { size, ...rest } = target;
    parent.children[at] = {
      type,
      id: fresh("s"),
      ...(size && { size }),
      children: pair(sized(rest, 1), sized(own, 1)),
    };
  }
  from.space.tabs.splice(from.space.tabs.indexOf(from.tab), 1);
  return { panes, tab: to.tab.id };
}

export function apart(doc, paneId, name = "") {
  const found = find(doc, paneId);
  if (!found) throw new Error("That pane has closed.");
  const { space, tab, i, parent, at } = found;
  if (blocks(tab.root).length < 2) throw new Error("It has a tab of its own already.");
  const [pane] = parent.children.splice(at, 1),
    near = parent.children[Math.max(0, at - 1)];
  // As Herdr has it when a pane closes: its share goes to the one before it, and a split of one gives way to that one.
  if (near && !near.size?.px) near.size = { weight: weight(near) + weight(pane) };
  const tidy = (node) => {
    if (!isSplit(node)) return node;
    node.children = node.children.map((one) => {
      const kept = tidy(one),
        [only, ...more] = isSplit(kept) ? kept.children : [];
      if (!only || more.length) return kept;
      const { size: _, ...rest } = only;
      return kept.size ? { ...rest, size: kept.size } : rest;
    });
    return node;
  };
  tidy(tab.root);
  return { panes: [pane], tab: ownTab(space, i + 1, pane, name) };
}
function ownTab(space, at, { size: _, title, ...pane }, name = "") {
  const id = fresh("tb"),
    keeps = title !== undefined && !isSession(pane);
  if (keeps) pane.title = title;
  space.tabs.splice(at, 0, { id, name: name || (title ?? ""), root: { type: "row", id, children: [pane] } });
  return id;
}

// `call` asks hc one thing, and `change` is one of the two above. Herdr can save its tabs in the same moment and leave this out, so it's
// looked at again: still where it was, it's moved again. Every pane this wrote is watched to the end, whichever move it was of, and a
// program with no pane at all, which nothing here brings about, gets a tab.
export async function moved(call, change, wait = (ms) => new Promise((done) => setTimeout(done, ms))) {
  const wrote = new Map(),
    ended = new Set(), // Those whose program is over, or that Herdr gave a pane again by itself.
    set = async (value, version) => {
      try {
        await call("doc.set", { name: DOC, value, version });
        return true;
      } catch (err) {
        if (err.kind !== "conflict") throw err;
        return false; // Nothing was written, so it starts over on what's there now.
      }
    };
  let last = null;
  for (let i = 0; i < 2 * TRIES; i += 1) {
    const { value, version } = await call("doc.get", { name: DOC }),
      space = value.spaces.find((one) => one.id === last?.space) ?? value.spaces[0],
      lost = [...wrote.values()].filter(({ id }) => !ended.has(id) && !find(value, id));
    if (lost.length) {
      const { terminals } = await call("terminal.list", {}),
        shown = new Set(tabsOf(value).flatMap(({ tab }) => blocks(tab.root).map((one) => one.content?.terminal)));
      for (const pane of lost) {
        const address = pane.content?.terminal;
        if (!space || !terminals.some((k) => k.address === address && k.state === "live") || shown.has(address))
          ended.add(pane.id);
        else ownTab(space, space.tabs.length, pane);
      }
      if (lost.some(({ id }) => !ended.has(id))) {
        if (await set(value, version)) await wait(SETTLED_MS);
        continue;
      }
    }
    if (last?.panes.every(({ id }) => ended.has(id) || find(value, id).tab.id !== last.from.get(id))) return last.tab;
    if (i >= TRIES) break; // Past that it only looks after what it moved.
    const was = new Map(tabsOf(value).flatMap(({ tab }) => blocks(tab.root).map((one) => [one.id, tab.id]))),
      now = change(value),
      next = { ...now, from: was, space: find(value, now.panes[0].id).space.id };
    if (!(await set(value, version))) continue;
    last = next;
    for (const pane of now.panes) wrote.set(pane.id, pane);
    await wait(SETTLED_MS);
  }
  throw new Error("Herdr kept saving its tabs meanwhile.");
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(new URL(import.meta.url))) {
  const [command, ...given] = process.argv.slice(2),
    { call, stop } = connect(),
    late = setTimeout(() => {
      console.error("Herdr's terminals didn't answer.");
      stop();
      process.exit(1);
    }, LIMIT_MS);
  try {
    if (!["beside", "apart"].includes(command))
      throw new Error("usage: move-pane.mjs beside <tab> <pane> <side> | apart <pane>");
    console.log(await moved(call, (doc) => (command === "beside" ? beside : apart)(doc, ...given)));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
  clearTimeout(late);
  stop();
}
