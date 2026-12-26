// Puts one tab beside a pane of another, or a pane in a tab of its own, with every program in them running on.
//
//   node move-pane.mjs beside <tab> <pane> left|right|top|bottom [name]
//   node move-pane.mjs apart <pane> [name]
//
// `name` is what someone called the tab, or for `apart` what its new one is called. It prints the tab it's in now. Exit 1 says why nothing moved.
//
// Herdr has no command for it (herdrdev/herdr-app#434, #913 and #1452). This file can go once one puts a pane on any side of a pane in
// another tab, as their pull requests #1268 and #444 do (`pane.move`), and one gives a pane a tab of its own, as #2164 does. #1756
// alone isn't enough: its `tab.merge` puts a whole tab to the right or below, never a pane where you point. Herdr's `terminal.park` and
// `terminal.keep` leave a program with no tab in between, give the new pane the keyboard and split the tab's last one. So the pane moves in the document where Herdr keeps its tabs, in one write on the
// version that was read, as in plugins/tc/skills/hq/side.mjs. It's in one tab or the other at every moment, with the id it had, and Herdr
// goes on showing the same terminal. A write that comes to nothing leaves it where it was.

import { randomBytes } from "node:crypto";
import { realpathSync } from "node:fs";
import { connect } from "../tc-docs/no-handle.mjs";

const DOC = "herdr-app",
  TRIES = 12,
  AGAIN_MS = 20,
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

// Only what this knows is taken out of its tab, since the rest would be gone with it, program and all: a pane that floats over a tab
// (herdrdev/herdr-app#718), or panes in a stack.
const KNOWN = { tab: ["id", "name", "root"], root: ["type", "id", "children", "size"] };
const isKnown = (node) => (isSplit(node) ? (node.children ?? []).every(isKnown) : node?.type === "block");
const comesWhole = ({ root, ...tab }) =>
  Object.keys(tab).every((key) => KNOWN.tab.includes(key)) &&
  Object.keys(root).every((key) => KNOWN.root.includes(key)) &&
  isKnown(root);

// Changes `doc`, and says which tab the panes are in now.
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
    { parent, at } = to,
    target = parent.children[at],
    // A tab split already comes as it is, in the room of one pane.
    own = root.children.length > 1 ? { type: root.type, id: fresh("s"), children: root.children } : root.children[0];
  if (!own) throw new Error("That tab is empty.");
  if (!comesWhole(from.tab)) throw new Error("There's something in that tab that can't be moved yet.");
  if (name && isSession(own) && !own.title) own.title = name; // One with a name of its own keeps it, and beside.js the tab's.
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
  return { tab: to.tab.id };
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
  return { tab: ownTab(space, i + 1, pane, name) };
}
function ownTab(space, at, { size: _, title, ...pane }, name = "") {
  const id = fresh("tb"),
    keeps = title !== undefined && (!isSession(pane) || Boolean(name && name !== title));
  if (keeps) pane.title = title;
  space.tabs.splice(at, 0, { id, name: name || (title ?? ""), root: { type: "row", id, children: [pane] } });
  return id;
}

// `call` asks hc one thing, and `change` is one of the two above. A write goes through only on the version that was read, and Herdr's own
// saves do too: one of its that's too late gives way to what's there. So one that went through holds, and a pane that's somewhere else after
// it was moved there by someone, which is never undone here.
export async function moved(call, change, wait = (ms) => new Promise((done) => setTimeout(done, ms))) {
  for (let i = 1; i <= TRIES; i += 1) {
    const { value, version } = await call("doc.get", { name: DOC }),
      { tab } = change(value);
    try {
      await call("doc.set", { name: DOC, value, version });
      return tab;
    } catch (err) {
      if (err.kind !== "conflict") throw err;
    }
    await wait(i * AGAIN_MS); // Nothing was written, so it starts over on what's there now.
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
