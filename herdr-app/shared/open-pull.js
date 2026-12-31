// A pull request's row opens beside what you're looking at, as long as its repo has a folder here.
// Any other goes to the browser, like every web page (outward.js). Its page on GitHub is one press away from there.
//
// Which repos have one is what the sidebar has seen of each folder it knows (tc-side/spaces.js), so a press, a tooltip and an arrow all
// know at once where it goes.

import { panes } from "herdr";
import { focused, oneRead } from "./one-read.js";
import { isChangeShown, openChange } from "./open-changes.js";
import { menuTall, openMenu } from "./open-menu.js";
import { isIn, pullOf } from "./pull-address.js";
import { toldKept } from "./tell.js";

// { "github.com/owner/name": { folder, on } }, one for each address a repo here is fetched from.
export const CHECKOUTS = "tc.checkouts";

function checkoutOf(pull) {
  /** @type {[string, { folder: string, on: string | null }][]} */
  const known = Object.entries(toldKept(CHECKOUTS) ?? {}),
    /** @type {(one: [string, unknown]) => boolean} */
    says = ([place]) => place.startsWith(`${pull.host}/`);
  const fits = known.filter(([place]) => isIn(place, pull));
  // The one that says the server beats one that hides it, and that one is trusted only for a server some repo here is on: a link can
  // name any, and what's asked there goes with your sign-in.
  return (fits.find(says) ?? (pull.host === "github.com" || known.some(says) ? fits[0] : null))?.[1] ?? null;
}
const placed = (link) => {
  const pull = pullOf(link),
    at = pull && oneRead(() => checkoutOf(pull));
  return at && { pull, at };
};

// Whether a press on it stays in Herdr, so no arrow says it leaves.
export const staysHere = (link) => Boolean(placed(link));

// A press on a link in a doc's text, or any page's that reads as one. One to a pull request with a checkout here asks where: on GitHub or in
// Changes (tc-menu). A chat has a link for each instead (plugins/doc-links). It opens where the pointer is, since a press on a link never
// says where that was, and clear of the link's line. Says whether it took the press: any other link only leaves for its page.
const OFF_LINE = 12; // From the pointer, about half a line.
export function pressPull(link) {
  if (!staysHere(link)) return false;
  openMenu(
    globalThis.window?.mouse_position?.() ?? null,
    { width: 190, height: menuTall(2) },
    { tab: "pull-link", target: { url: link } },
    "tc-menu",
    { gap: OFF_LINE },
  );
  return true;
}
export function isPullShown(link) {
  const found = placed(link);
  return Boolean(found) && isChangeShown({ ...found.at, compare: "pull", pull: found.pull.url });
}
// Whether a session's terminal is in the tab you're in.
export function isInFront(address) {
  const tab = focused()?.tab;
  return Boolean(tab) && panes().some((pane) => pane.tab === tab && pane.terminal === address);
}
// `id` is the row that asked, and `target` the session its comments go to where one has it. Says whether it opened here.
export function openPull(link, { id = null, target = null, folder = null } = {}) {
  const found = placed(link);
  if (!found) return false;
  const { pull, at } = found;
  openChange({
    id: id ?? `pull-${pull.url}`,
    folder: folder ?? at.folder,
    on: folder ? null : (at.on ?? null),
    target,
    compare: "pull",
    pull: pull.url,
  });
  return true;
}
