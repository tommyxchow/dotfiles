// Opens the Docs page next to the session in the shown tab, so it can be read while the
// session works, or in a tab of its own, as Settings > Look says. What to show travels through
// shared state, since a command only reaches a page on screen.

import { panes, spaces, focused, run, setShared, layoutOptions } from "herdr";

export const HANDOFF = "tc.docs.open";

// The page in the shown tab, as one pane of it or its only one.
export function shownDocs() {
  const here = panes().filter((p) => p.tab === focused()?.tab), page = here.find((p) => p.mod === "tc-docs");
  return page ? { pane: page.pane, alone: here.length === 1 } : null;
}

// Beside a session the page takes a pane and the session keeps the keyboard. A tab of its own
// is reused when this space has one.
function open() {
  const place = layoutOptions().docs_open ?? "below";
  if (place === "tab") {
    const tabs = new Set((spaces().find((s) => s.active)?.tabs ?? []).map((tab) => tab.id));
    const tab = panes().find((p) => p.mod === "tc-docs" && tabs.has(p.tab))?.tab;
    if (tab) run("tab.select", { id: tab });
    else run("tab.new", { mod: "tc-docs", name: "Docs" });
    return;
  }
  const session = focused()?.pane;
  run("pane.split", { direction: place === "beside" ? "right" : "down", mod: "tc-docs" });
  if (session) run("pane.focus", { pane: session });
}

// The sidebar row opens the page as it was left and closes it again. In a tab of its own,
// where closing would close the tab, it goes to the list.
export function toggleDocs() {
  const shown = shownDocs();
  if (!shown) open();
  else if (shown.alone) setShared(HANDOFF, { path: null, at: Date.now() });
  else run("pane.close", { pane: shown.pane });
}

export function openDoc(path) {
  setShared(HANDOFF, { path, at: Date.now() });
  if (!shownDocs()) open();
}
