// A pull request's row or explicit Changes link opens beside what you're looking at, as long as its repo has a folder here.
// Any other goes to the browser, like every web page (outward.js). Its page on GitHub is one press away from there.
//
// Which repos have one is what the sidebar has seen of each folder it knows (tc-side/spaces.js), so a press, a tooltip and an arrow all
// know at once where it goes.

import { focused, panes } from "herdr";
import { oneRead } from "./one-read.js";
import { isChangeShown, openChange } from "./open-changes.js";
import { CHANGES_LINK, isIn, pullOf } from "./pull-address.js";
import { toldKept } from "./tell.js";
import { LINK, placeIn, readRuns } from "./word-boxes.js";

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

// Herdr gives us a range in Markdown but the selected words as they appear on screen.
function selected(source, { start, end }) {
  const runs = readRuns(source),
    line = { runs, text: runs.map((run) => run.text).join("") };
  return line.text.slice(placeIn(line, start), placeIn(line, end));
}

const ADDRESS = new RegExp(
  String.raw`\x60+[^\x60]*\x60+|^[ \t>]*\[[^\]\n]+\]:[^\n]*|[!\\]?${LINK.source}|<(?<auto>https?:\/\/[^\s<>]+)>|(?<![^\s(*_"'])(?<bare>https?:\/\/[^\s<>()]+?)(?=[)*_"']*[.,:;!?]?(?:\s|$))`,
  "gim",
);

// Decorate the reader's Markdown only. Keep search, highlights and comments in the original text's coordinates.
export function pullLinks(words) {
  if (!words.includes("/pull/")) return null;
  const edits = [];
  const insert = (at, value, replace = 0) => edits.push({ at, value, replace, added: value.length - replace });
  for (const { 0: all, 1: label, 2: url, groups, index } of words.matchAll(ADDRESS)) {
    if (all.startsWith("!") || all.startsWith("\\")) continue;
    const { bare, auto } = groups,
      pull = pullOf(url?.replace(/^<|>$/g, "") ?? bare ?? auto);
    if (!pull) continue;
    const end = index + all.length,
      changes = staysHere(pull.url) ? ` [Changes](${pull.url}${CHANGES_LINK})` : "";
    if (auto || bare) {
      // Replace the brackets of <url> or insert around a bare address. Keep the URL's letters in place.
      const bracket = auto ? 1 : 0;
      insert(index, "[", bracket);
      insert(end - bracket, ` ↗](${auto ?? bare})${changes}`, bracket);
    } else {
      insert(index + 1 + label.length, " ↗");
      if (changes) insert(end, changes);
    }
  }
  if (!edits.length) return null;
  let text = words;
  for (const { at, value, replace } of edits.toReversed()) text = text.slice(0, at) + value + text.slice(at + replace);
  const from = (offset) => edits.reduce((pos, { at, added }) => (pos > at ? Math.max(at, pos - added) : pos), offset);
  return {
    text,
    to: (offset) => edits.reduce((pos, { at, added }) => pos + (offset > at ? added : 0), offset),
    selection(found) {
      if (!found?.range) return found;
      const { start, end } = found.range,
        range = { start: from(start), end: from(end) };
      if (range.start === range.end) return null;
      if (end - start === range.end - range.start || selected(text, found.range) !== found.text)
        return { ...found, range };
      const original = selected(words, range);
      return original ? { ...found, text: original, range } : null;
    },
  };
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
