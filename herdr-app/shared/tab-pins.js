// Which of the window's tabs are pinned, and where they stand: first in their space, for real and not only as drawn, so the keys that go to a
// tab by its number go by what you see. HQ is pinned until you unpin it, whichever session HQ is by then. Herdr has no pins for tabs (0.1.21).

import { run } from "herdr";
import { inDraw, panes, read, terminals, write } from "./one-read.js";
import { isHq } from "./session-name.js";

// { ids, hq, at, nth }: the pinned tabs but HQ's, `false` once HQ was unpinned, the tab HQ was last seen in, and its place among the pinned.
const PINS = "tc.tabs.pins";
// A tab's id is never used again, so one that's gone does nothing here but take room. It isn't taken out as it goes, since while Herdr starts,
// or another computer is away, a tab can look gone that isn't.
const MOST = 60;
const kept = () => /** @type {{ ids?: string[], hq?: boolean, at?: string, nth?: number }} */ (read(PINS) ?? {});
const within = (id) => panes().filter((pane) => pane.tab === id);
const termOf = (pane) => terminals().find((one) => one.address === pane.terminal);

// While Herdr starts it doesn't say yet what runs where, and then HQ is where it was.
export const hasHq = (id) =>
  within(id).some((pane) => {
    const k = termOf(pane);
    return pane.terminal && (k ? isHq(k) : id === kept().at && !terminals().length);
  });
// Whether everything in it has ended, for a tab that Herdr leaves open then.
export const isOver = (id) => {
  const all = within(id);
  return all.length > 0 && all.every((pane) => pane.terminal && (termOf(pane)?.state ?? "live") !== "live");
};
export const isPinned = (id) => (hasHq(id) ? kept().hq !== false : Boolean(kept().ids?.includes(id)) && !isOver(id));
// Whether it stays until it's unpinned. HQ's has its own way to close (close-tab.js).
export const staysOpen = (id) => isPinned(id) && !hasHq(id);

export function pinTab(id, on) {
  const { ids = [], ...was } = kept(),
    others = ids.filter((one) => one !== id);
  // Pinned again, HQ is first again.
  if (hasHq(id)) write(PINS, { ids: others, hq: on });
  else write(PINS, { ...was, ids: (on ? [...others, id] : others).slice(-MOST) });
}

// The tabs of a space with the pinned ones first, and how many those are. HQ in a new tab takes the place the last one had, the first to begin with.
export function pinnedFirst(tabs) {
  const pins = tabs.filter(({ id }) => isPinned(id)),
    rest = tabs.filter((tab) => !pins.includes(tab)),
    { at, nth = 0 } = kept(),
    hqs = pins.filter(({ id }) => hasHq(id));
  if (hqs.length && !hqs.some(({ id }) => id === at)) {
    pins.splice(pins.indexOf(hqs[0]), 1);
    pins.splice(nth, 0, hqs[0]);
  }
  return { tabs: [...pins, ...rest], many: pins.length };
}

// Has Herdr keep them in that order too. Each order is asked for once, so one Herdr won't change isn't asked for again and again.
export class PinOrder {
  asked = null;
  keep(tabs) {
    // As in a draw, where Herdr is asked for its lists once and not for each tab.
    const want = inDraw(() => pinnedFirst(tabs).tabs.map(({ id }) => id)),
      now = tabs.map(({ id }) => id);
    if (want.join() === now.join()) {
      this.asked = null;
      return this.note(now);
    }
    if (this.asked === `${now} ${want}`) return;
    this.asked = `${now} ${want}`;
    want.forEach((id, i) => {
      if (now[i] === id) return;
      run("tab.move", { id, index: i + 1 });
      now.splice(now.indexOf(id), 1);
      now.splice(i, 0, id);
    });
  }
  // Where HQ is, for the next one. Once it has left its tab, what's there is none of HQ's.
  note(ids) {
    const { at = null, nth = 0, ...was } = kept(),
      hqs = inDraw(() => ids.filter((id) => hasHq(id) && isPinned(id))),
      hq = hqs.find((id) => id === at) ?? hqs[0];
    if (hq && (hq !== at || ids.indexOf(hq) !== nth)) write(PINS, { ...was, at: hq, nth: ids.indexOf(hq) });
    else if (!hq && ids.includes(at)) write(PINS, { ...was, nth });
  }
}
