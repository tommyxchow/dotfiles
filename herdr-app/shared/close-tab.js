// Closes a tab, asking first while an agent in it is still working, since closing ends its session for good. The
// shortcut for it is Herdr's own and doesn't ask.

import { openOverlay, panes, run, spaces } from "herdr";
import { count } from "./format.js";
import { liveTerminals, tabFace } from "./tab.js";

// The most of a name the title takes, so it stays one line: a session's own title can be a whole sentence.
const NAME = 28;
const short = (name) => { const letters = [...name]; return letters.length > NAME ? `${letters.slice(0, NAME - 1).join("").trimEnd()}…` : name; };

export function closeTab(id) {
  const all = panes(), live = liveTerminals(), tabs = spaces().find((space) => space.tabs?.some((tab) => tab.id === id))?.tabs ?? [], tab = tabs.find((one) => one.id === id);
  const busy = all.filter((pane) => pane.tab === id && (live.get(pane.terminal)?.told ?? pane.status) === "working").length;
  // A space's last tab takes the space with it, and Herdr asks about that itself.
  if (!busy || tabs.length < 2) return run("tab.close", { id });
  openOverlay({ mod: "confirm", kind: "dialog", width: 380, height: 160, props: {
    title: `Close ${short(tabFace(tab, all, live).name)}?`,
    detail: busy > 1 ? `Closing it ends ${count(busy, "agent")} still working in it.` : "Its agent is still working, and closing the tab ends it.",
    command: { name: "tab.close", args: { id, confirmed: true } },
  } });
}
