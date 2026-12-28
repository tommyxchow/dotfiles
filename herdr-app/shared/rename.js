// Asks for a tab's, a pane's or a space's new name, in our own box (tc-ask). Left empty, it goes back to the name it has
// by itself, which the box shows, so nobody has to know what that is.

import { panes, run, spaces } from "herdr";
import { openDialog } from "./dialog.js";
import { liveTerminals, paneName, stripName, tabFace } from "./tab.js";

export function rename(what, id) {
  const all = panes(),
    live = liveTerminals(),
    pane = what === "pane" && all.find((one) => one.pane === id),
    space = what === "space" && spaces().find((one) => one.id === id),
    tab =
      what === "tab" &&
      spaces()
        .flatMap((one) => one.tabs ?? [])
        .find((one) => one.id === id);
  const it = pane || space || tab;
  if (!it) return run(`${what}.rename`, what === "pane" ? { pane: id } : { id });
  // A tab named after its program was named by Herdr, and shows another name (tabFace). What a named space goes back to is
  // where its first terminal is by then, which only Herdr works out.
  const given = pane
    ? pane.name
    : (space || tab).named && (space || tabFace(tab, all, live).name === tab.name)
      ? it.name
      : null;
  // A page of ours has a name of its own, and a panel's follows the folder it shows.
  const bare = pane && { ...pane, name: null },
    page = pane?.mod && paneName(bare);
  const own = pane
    ? !pane.mod
      ? stripName(bare, live.get(pane.terminal))
      : page === pane.mod || page === pane.title
        ? null
        : page
    : space
      ? space.name
      : tabFace({ ...tab, named: false }, all, live).task;
  const back = space ? "its folder's name" : own && `“${own}”`,
    hint = given ? back && `Leave it empty to go back to ${back}.` : own && `It goes by “${own}” until you name it.`;
  openDialog({
    name: given ?? "",
    hint,
    title: `Rename ${what}`,
    action: "Rename",
    command: { name: `${what}.rename`, args: pane ? { pane: id } : { id } },
  });
}

// The one in front of you, by Herdr's command.
export function renameHere(command) {
  const space = spaces().find((one) => one.active),
    tab = space?.tabs.find((one) => one.active),
    pane = panes().find((one) => one.focused && one.tab === tab?.id),
    what = command.split(".")[0];
  const id = { tab: tab?.id, pane: pane?.pane, space: space?.id }[what];
  if (id) rename(what, id);
  else run(command, {});
}
