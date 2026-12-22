// Closes a tab, a pane or a space, asking first while an agent in it is still working, since closing ends its session for
// good. The shortcuts come here too, through tc-tabs (close-keys.js). A command from a shell or an agent never asks.

import { closeOverlay, openOverlay, panes, run, spaces } from "herdr";
import { count } from "./format.js";
import { liveTerminals, paneName, tabFace } from "./tab.js";

// The most of a name the title takes, so it stays one line: a session's own title can be a whole sentence.
const NAME = 28;
const short = (name) => { const letters = [...name]; return letters.length > NAME ? `${letters.slice(0, NAME - 1).join("").trimEnd()}…` : name; };

// How many of these panes have an agent at work.
const busyIn = (own, live) => own.filter((pane) => (live.get(pane.terminal)?.told ?? pane.status) === "working").length;
// The last question, from whichever mod asked it: the key pressed again puts a new one in its place, not on top of it.
const last = globalThis[Symbol.for("tc.closeQuestion")] ??= { id: null };
function ask(what, name, busy, command) {
  if (last.id) closeOverlay(last.id);
  last.id = openOverlay({ mod: "confirm", kind: "dialog", width: 380, height: 160, props: {
    title: `Close ${short(name)}?`,
    detail: busy > 1 ? `Closing it ends ${count(busy, "agent")} still working in it.` : `Its agent is still working, and closing the ${what} ends it.`,
    command,
  } });
}

export function closeTab(id) {
  const all = panes(), live = liveTerminals(), tabs = spaces().find((space) => space.tabs?.some((tab) => tab.id === id))?.tabs ?? [], tab = tabs.find((one) => one.id === id);
  const busy = busyIn(all.filter((pane) => pane.tab === id), live);
  // A space's last tab takes the space with it, and Herdr asks about that itself.
  if (!busy || tabs.length < 2) return run("tab.close", { id });
  ask("tab", tabFace(tab, all, live).name, busy, { name: "tab.close", args: { id, confirmed: true } });
}

export function closePane(id) {
  const all = panes(), live = liveTerminals(), pane = all.find((one) => one.pane === id);
  if (!pane || !busyIn([pane], live)) return run("pane.close", { pane: id });
  // Alone in its tab, it takes the tab with it.
  if (all.filter((one) => one.tab === pane.tab).length < 2) return closeTab(pane.tab);
  ask("pane", paneName(pane, live.get(pane.terminal)), 1, { name: "pane.close", args: { pane: id } });
}

// Herdr asks before it closes any space, without saying what is at work in it, so its question stays for the rest.
export function closeSpace(id) {
  const space = spaces().find((one) => one.id === id), tabs = new Set(space?.tabs?.map((tab) => tab.id));
  const busy = busyIn(panes().filter((pane) => tabs.has(pane.tab)), liveTerminals());
  if (!busy) return run("space.close", { id });
  ask("space", space.name, busy, { name: "space.close", args: { id, confirmed: true } });
}

// The same for what's in front of you, by Herdr's command.
export function closeHere(command) {
  const space = spaces().find((one) => one.active), tab = space?.tabs.find((one) => one.active), pane = panes().find((one) => one.focused && one.tab === tab?.id);
  const [close, id] = { "tab.close": [closeTab, tab?.id], "pane.close": [closePane, pane?.pane], "space.close": [closeSpace, space?.id] }[command];
  if (id) close(id); else run(command, {});
}
