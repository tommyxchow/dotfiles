// Where you are in the window, told from Herdr's lists of spaces and panes. Its own answer, `focused()`, changes at each step of a selection
// in a terminal, and Herdr draws every panel that ever asked for it at each: 2.4 seconds of drawing over 80 steps (2026-12-31). Those two
// lists don't change then, and Herdr publishes all three together, so what's told from them is never behind.
//
// Three things aren't in them, which the row that reads for all has from Herdr itself (lists.js): another terminal shown in a pane's place,
// the terminal of a window over the page, like a helper's, and an agent that a layout shows with no pane. They can be a frame behind, and
// until the terminal of such a window is known, the answer has `isComing`: what follows your chat then stays where it is.

// `undefined` when the lists don't say, as with no space marked as yours, and null when there's nothing to be in.
export function placeBy(spaces, panes) {
  const space = spaces.find((one) => one.active),
    tab = space?.tabs?.find((one) => one.active);
  if (!space || (space.tabs?.length && !tab)) return undefined;
  const all = tab ? panes.filter((one) => one.tab === tab.id) : [];
  if (!all.length) return null;
  const pane = all.find((one) => one.focused), // None while a window over the page has the keyboard.
    terminal = pane?.terminal ?? null;
  return {
    ...{ space: space.id, tab: tab.id, pane: pane?.pane ?? null, terminal, cwd: pane?.cwd ?? null },
    agent: pane?.status ? terminal : null,
  };
}

// What's kept of Herdr's own answer, without the selection. Beside a page Herdr names the first agent of the list, which has a pane: that
// says nothing of where you are, so only one with none counts.
export function keptOf(now, panes) {
  if (!now) return null;
  const { selection: _picked, agent, ...rest } = now;
  return { ...rest, agent: agent && !panes.some((one) => one.terminal === agent) ? agent : null };
}

// Both together. What's kept of another place is old, so it isn't used.
export function toldBy(place, kept) {
  if (place === undefined) return kept ? { ...kept } : null;
  if (!place) return null;
  const isThere = kept && ["space", "tab", "pane"].every((key) => (kept[key] ?? null) === place[key]);
  if (!isThere) return { ...place, shown: null, ...(!place.pane && { isComing: true }) };
  const over = place.pane ? {} : { terminal: kept.terminal, cwd: kept.cwd };
  return { ...place, ...over, shown: kept.shown ?? null, agent: kept.agent ?? place.agent };
}
