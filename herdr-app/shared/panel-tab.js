// Files and Changes, which open at the window's right side, as a tab: from the + menu, on the folder of the terminal it's
// opened from. In a tab each follows the terminal last used, as it does at the side.

import { focused, panes, run, spaces } from "herdr";
import { setShared, shared } from "./one-read.js";
import { SEND_LIMIT } from "./doc-answers.js";

export const PANELS = [
  { id: "files", name: "Files", icon: "mods/tc-docs/file.svg", mod: "tc-files" },
  { id: "changes", name: "Changes", icon: "mods/tc-docs/git-branch.svg", mod: "tc-changes" },
];

// When each checkout's send still under way was last known to be, by its comments' key. Shared, since a copy that closes or
// reloads during one never hears whether it went, and the next one would send the same comments again.
export const CHANGES_SENDING = "tc.changes.sending";
// Whichever checkout that is, since a tab can show another one than the copy that asks.
export const changesSending = () =>
  Object.values(shared(CHANGES_SENDING) ?? {}).some((at) => Date.now() - at < SEND_LIMIT);

/** @type {(mod: string) => `${string}.tabFrom`} */
const fromOf = (mod) => `${mod}.tabFrom`,
  FROM_MS = 10000;

// The tab this space has with only that in it, or else a new one.
export function openPanelTab(id) {
  const { mod, name } = PANELS.find((panel) => panel.id === id),
    space = spaces().find((s) => s.active),
    all = panes();
  const has = (space?.tabs ?? [])
    .map((tab) => tab.id)
    .filter((tab) => {
      const held = all.filter((p) => p.tab === tab);
      return held.length === 1 && held[0].mod === mod;
    });
  if (has.includes(focused()?.tab)) return;
  if (has.length) {
    run("tab.select", { id: has[0] });
    return;
  }
  // A new tab's own pane has the focus by the time it asks which folder to show. Its props can't say, since a mod with
  // props keeps its settings apart.
  const from = all.find((p) => p.pane === focused()?.pane && p.terminal);
  if (from?.cwd)
    setShared(fromOf(mod), { cwd: from.cwd, on: space?.machine ?? null, target: from.terminal, at: Date.now() });
  run("tab.new", { mod, name });
}
// The changes in one folder, in a tab of their own, for a layout with no side (open-changes.js). `compare`, `path` and `line` are as there.
export function openChangesOf({ cwd, on, target, compare, commit, pull, path, line }) {
  setShared(fromOf("tc-changes"), {
    ...{ cwd, on, target, compare, path, line },
    ...(commit && { commit }),
    ...(pull && { pull }),
    at: Date.now(),
  });
  run("tab.new", { mod: "tc-changes", name: "Changes" });
}
// What a tab just made was opened from, once, or null: { cwd, on, target }, as those two keep it.
export function openedOn(mod) {
  const from = shared(fromOf(mod));
  if (!from) return null;
  setShared(fromOf(mod), null);
  const { at, ...location } = from;
  return Date.now() - at < FROM_MS ? location : null;
}

// Herdr titles a mod's pane with its folder's name, "tc-files", so one in a tab names its pane for the checkout it shows, as
// a terminal's pane names its folder; the tab says the rest. It follows the checkout, until you give the pane a name
// yourself. An inactive tab's copy keeps running, so a copy names a pane only while it is the one pane of that mod there
// is, which makes it surely its own. The names it gave are kept in storage, so after a restart it still knows them from yours.
export function nameTabPane(mod, name) {
  const ours = panes().filter((p) => p.mod === mod);
  if (ours.length !== 1 || ours[0].name === name) return;
  const [pane] = ours,
    given = JSON.parse(localStorage.getItem("pane-names") ?? "{}");
  if (pane.name && pane.name !== given[pane.pane]) return;
  localStorage.setItem("pane-names", JSON.stringify({ [pane.pane]: name }));
  run("pane.rename", { pane: pane.pane, name });
}
