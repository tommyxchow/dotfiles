// The one way into Changes from anything that shows changed code: it opens at the window's right, beside what you're looking at, on just
// that change, and the keyboard stays where it was. The same press again, or the × there, puts the side back as it was.
//
// What it's on is kept under SHOWN for as long as it's open, by the space it was opened in, since each has a side of its own. The Changes
// panel reads it (`visit` in tc-changes/main.js): { id, folder, on, target, compare, commit, pull, path, line, back, at }. `id` is the row that asked, `target` the session its comments
// go to, and `back` how the side was before.

import { focused, layout, panes, run, shared, spaces } from "herdr";
import { setShared } from "./one-read.js";
import { openChangesOf } from "./panel-tab.js";
import { findNode } from "./sidebar.js";

export const SHOWN = "tc-changes.shown";

const PANEL = "panel",
  BODY = "panel-body",
  CHANGES = "changes";

function side() {
  const root = layout(),
    panel = findNode(root, PANEL);
  return panel && { hidden: Boolean(panel.hidden), active: findNode(root, BODY)?.active ?? CHANGES };
}
const spaceNow = () => spaces().find((space) => space.active)?.id ?? null;

// What Changes at the side is on by such a press, or null while it follows the session you're in. It belongs to the space it was opened in.
export function shownChange() {
  return shared(SHOWN)?.[spaceNow()] ?? null;
}
// Keeps `shown` for this space, or nothing, and drops what closed spaces had.
function keep(shown) {
  const here = spaceNow(),
    open = new Set(spaces().map(({ id }) => id)),
    rest = Object.entries(shared(SHOWN) ?? {}).filter(([id]) => id !== here && open.has(id)),
    all = shown ? [...rest, [here, shown]] : rest;
  setShared(SHOWN, all.length ? Object.fromEntries(all) : null);
}
// The same while it's in sight, which it isn't behind Files or with the side closed.
function inSight() {
  const now = side();
  return now && !now.hidden && now.active === CHANGES ? shownChange() : null;
}
const plain = (folder) => folder?.replaceAll("\\", "/"); // A space and a session can write the same one either way on Windows.
// Whether this code is in sight, whatever asked for it, so its row looks pressed after a press on its count too.
export const isChangeShown = ({ folder, on = null, compare = "branch", commit = null, pull = null }) => {
  const shown = inSight();
  return (
    shown !== null &&
    plain(shown.folder) === plain(folder) &&
    shown.on === on &&
    shown.compare === compare &&
    (shown.commit ?? null) === commit &&
    (shown.pull ?? null) === pull
  );
};

let tabbed = null; // The last one opened in a tab, as { id, space }.
const changesInFront = () => {
  const tab = focused()?.tab,
    held = panes().filter((pane) => pane.tab === tab);
  return held.length > 0 && held.every(({ mod }) => mod === "tc-changes");
};

// `compare` is one of COMPARE in tc-changes/diff.js, "commit" for just the one `commit` names, or "pull" for the pull request at the
// address `pull` (open-pull.js opens those).
export function openChange({
  id,
  folder,
  on = null,
  target = null,
  compare = "branch",
  commit = null,
  pull = null,
  path = null,
  line = null,
}) {
  const was = shownChange();
  // The same again closes it. One of its files is a place to go in it, and another session in that folder is who its comments go to.
  if (
    isChangeShown({ folder, on, compare, commit, pull }) &&
    (!path || was.path === path) &&
    (!target || !was.target || was.target === target)
  ) {
    closeChange();
    return;
  }
  const now = side();
  if (!now) {
    // A layout with no side has it in a tab. A second press while that's in front has nothing to add.
    if (tabbed?.id === id && tabbed.space === spaceNow() && changesInFront()) return;
    tabbed = { id, space: spaceNow() };
    openChangesOf({ cwd: folder, on, target, compare, commit, pull, path, line });
    return;
  }
  // From one change to the next, the way back is still to where you were before the first, and so it is for the same one after a look at
  // one of its files in Files. From such a file to another change it's to that file, whose folder is the one `was` is on.
  const again = inSight() || (was?.id === id && !now.hidden),
    back = again ? was.back : { ...now, ...(was && !now.hidden && { was }) };
  keep({
    ...{ id, folder, on, target, compare, path, line, back },
    ...(commit && { commit }),
    ...(pull && { pull }),
    at: Date.now(),
  });
  run("layout.select", { stack: BODY, child: CHANGES });
  if (now.hidden) run("layout.show", { id: PANEL });
}

export function closeChange() {
  const { back } = shownChange() ?? {};
  if (back?.was) keep(back.was);
  else leaveChange();
  if (!back) return;
  run("layout.select", { stack: BODY, child: back.active });
  if (back.hidden) run("layout.hide", { id: PANEL });
}
// The change opened `at` that time, while it's open or what closing leads back to, or null. Files stays in its folder for as long.
export function changeFrom(at) {
  let shown = at ? shownChange() : null;
  while (shown && shown.at !== at) shown = shown.back?.was ?? null;
  return shown;
}
// Changes goes back to following the session you're in, and the side stays as it is.
export function leaveChange() {
  if (shownChange()) keep(null);
}
