// The work no one agent has, like a pull request whose session has closed, as rows in the sidebar (tc-side) and on Home
// (tc-docs). What they're headed, whose they are and what a click on one does is here, so both say and do the same.

import { focused } from "./one-read.js";
import { div } from "gpui-kit";
import { whoHas } from "./failures.js";
import { called } from "./session-name.js";
import { computer } from "./leave.js";
import { hiddenRepos, repoName } from "./hidden-repos.js";
import { isChangeShown, openChange } from "./open-changes.js";
import { isPullShown, openPull, staysHere } from "./open-pull.js";
import { menuTall, openMenu } from "./open-menu.js";
import { OUT_PX, openOut, openPage, outArrow, outLast } from "./outward.js";
import { tipOn } from "./tip.js";
import { textPx } from "./lines.js";
import { TEXT } from "./look.js";

// In order. They never go by "agent", since under that they read as sessions that had closed. `says` adds detail in a tooltip.
const GROUPS = [
  {
    id: "prs",
    name: "Your PRs",
    says: "Your open pull requests that aren't on an agent's row",
    has: ({ url, number }) => url && number,
  },
  { id: "pushes", name: "Failed", says: "Pushes that failed CI", has: ({ url, number }) => url && !number },
  { id: "folder", name: "Unpushed", says: () => `Only on ${computer()}, not on GitHub yet`, has: ({ url }) => !url },
];
// The groups that have any of `rows`, each { id, name, rows }.
export const grouped = (rows) =>
  GROUPS.map(({ has, says, ...group }) => ({
    ...group,
    says: typeof says === "function" ? says() : says,
    rows: rows.filter(has),
  })).filter((group) => group.rows.length);

// Whether a press on `row` shows its code: work that's only on this computer, with no page of its own to go to. Home's rows have its state
// as `code`, since theirs is how it stands.
const codeIn = ({ code, state }) => code ?? state;
export const showsCode = (row) => Boolean(row.folder) && !row.url && ["lines", "push"].includes(codeIn(row));
// The change a row stands for, as `openChange` takes it.
export const changeOf = (row) => ({
  id: row.id,
  folder: row.folder,
  // Sessions that share a folder share its changes too, so none of them is named as the one they're from.
  target: (row.whose?.length ?? 1) > 1 ? null : (row.address ?? null),
  compare: codeIn(row) === "push" ? "unpushed" : "uncommitted",
});
export const isShown = (row) =>
  showsCode(row) ? isChangeShown(changeOf(row)) : Boolean(row.url) && isPullShown(row.url);

const OUT_BOX = 18;
// Keep the same space beside each PR age, even when only some arrows have a press of their own.
export function pageArrow(t, row) {
  const id = `github-${row.id}`,
    local = staysHere(row.url);
  if (!local && !row.number) return outLast(outArrow(t));
  return div()
    .size(OUT_BOX)
    .flex_none()
    .map((el) => outLast(el, (OUT_BOX - OUT_PX) / 2))
    .flex()
    .items_center()
    .justify_center()
    .when(local, (e) =>
      e
        .id(id)
        .cursor_pointer()
        .map(tipOn(t, id, "Open on GitHub"))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          openPage(row.url, cx);
        }),
    )
    .child(outArrow(t));
}

// Its way to the session, at the row's end (row-end.js) and in its right-click menu.
export const TO_SESSION = { icon: "mods/tc-docs/terminal.svg", label: "Go to session" };
export const changeMenu = (row, leaving) => (el) =>
  el.on_mouse_down("right", (e, cx) => {
    cx.stop_propagation();
    leaving?.(cx);
    openMenu(
      e.position,
      { width: 190, height: menuTall(2) },
      { tab: "change", target: { address: row.address, folder: row.folder } },
    );
  });

// A PR's menu can hide its repo and bring back any hidden one. The heading offers just the latter.
export const menuSays = (repo) => `Hide ${repoName(repo)}'s pull requests`;
export const showSays = (repo) => `Show ${repoName(repo)}'s pull requests`;
export function pullSize(repo, rows) {
  const labels = hiddenRepos().map(showSays);
  if (repo) labels.push(menuSays(repo));
  return {
    width: Math.max(190, Math.min(340, 70 + Math.max(...labels.map((label) => textPx(label, TEXT))))),
    height: menuTall(rows + labels.length),
  };
}
export const pullMenu = (row, leaving) => (el) =>
  el.on_mouse_down("right", (e, cx) => {
    cx.stop_propagation();
    leaving?.(cx);
    openMenu(e.position, pullSize(row.repo, 1), { tab: "pull", target: { url: row.url, repo: row.repo } });
  });
export const openHidden = (position) => openMenu(position, pullSize(null, 0), { tab: "hidden", target: {} });

// "shared by nav and menu": the sessions in one folder it could be from, since Git can't say which did it, or "by nav".
// Null for one that's no session's here.
const NAMED = 3;
const known = (names = []) => names.filter(Boolean).map((name) => called(name)); // One that has just started has no name yet.
export function byline(names, most = NAMED) {
  const by = known(names);
  if (by.length < 2) return by.length ? `by ${by[0]}` : null;
  const more = by.length - most,
    shown = more > 0 ? [...by.slice(0, most - 1), `${more + 1} more`] : by;
  return `shared by ${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}`;
}

// The same where the names don't fit, "3 agents share it", since half of each says nothing. Null for fewer than two.
export function shareline(names) {
  const { length } = known(names);
  return length > 1 ? `${length} agents share it` : null;
}

// Long enough to read two words, and gone before the next click.
const SAID_MS = 2500;

// The last click on a row, and what the row says of it for a moment. A page opens in the browser, which can be behind
// this window or on another screen, and a session can be in front already, so without a word either looks like a click
// that did nothing. `goTo(address)` shows a session.
export class Clicks {
  constructor() {
    this.last = null;
  }
  says(id) {
    return this.last?.id === id ? this.last.words : null;
  }

  // One that CI failed goes to whoever has it by now.
  press(row, cx, goTo) {
    if (showsCode(row)) {
      openChange(changeOf(row));
      cx.notify();
    } else this.go(row, cx, goTo);
  }
  // To its page or its session, which for one that shows its code is the button at its end.
  go(row, cx, goTo) {
    const { id, url: page, address: at0, failure } = row;
    const has = failure && whoHas(failure),
      url = has?.on && has.to?.address ? null : page,
      address = url || !has ? at0 : has.to.address;
    // `shown` is one with no pane of its own, like a helper, over whatever has the focus.
    const at = focused(),
      words = url
        ? this.open(url, cx, { id, target: at0 ?? null })
        : (at?.shown ?? at?.terminal) === address
          ? "Already open"
          : null;
    if (!url && !words) goTo(address);
    const last = (this.last = words && { id, words });
    if (last)
      cx.timer.after(SAID_MS, (cx) => {
        if (this.last !== last) return;
        this.last = null;
        cx.notify();
      });
    cx.notify();
  }

  // Herdr turns down an address that isn't a web page's. What opens beside the row needs no word.
  open(url, cx, from) {
    try {
      if (openPull(url, from)) return null;
      openOut(url, cx);
      return "Opening…";
    } catch {
      return "Couldn't open it";
    }
  }
}
