// A picture big over the page: a question's, beside the sidebar it's asked in, so its choices and Send are there to press while you look,
// or one an agent saved (saved-picture.js). It's the picture view of Docs (tc-docs, `part: "picture"`), and closing it leaves everything as it was.
// Every copy of the sidebar and of Docs shares which one is up: `of` is the question's id or the file, and `unsent` whether a comment on it waits.

import { closeOverlay, layout, openOverlay, run, settings } from "herdr";
import { focused } from "./one-read.js";
import { apart } from "./gaps.js";
import { FRAME } from "./folded.js";
import { request, shownPage } from "./pages.js";
import { findNode, panesAt } from "./sidebar.js";
import { wake } from "./tell.js";

const none = {
  source: null,
  page: null,
  id: null,
  of: null,
  place: "",
  tab: null,
  pane: null,
  terminal: null,
  card: false,
  unsent: false,
  keys: false,
  pasted: false,
  full: false,
  words: null,
  left: null,
};
const up = (globalThis[Symbol.for("tc.ask-picture")] ??= { ...none });
const windowSize = () => {
  const { width = 1440, height = 900 } = globalThis.window?.viewport_size?.() ?? {};
  return { width, height };
};
const px = (id, or) => findNode(layout(), id)?.size?.px ?? or;
// Where you are: the tab, the page in it and what that was last asked for, and the room there is.
const placeNow = () => {
  const { width, height } = windowSize();
  return [focused()?.tab, shownPage(), request()?.at, width, height, settings().zoom ?? 1, px("sidebar", 0)].join();
};

export const bigPicture = () => up.of;
// The light in the corner of a pane is a popup, above even a window overlay.
export const FULL_PICTURE = "tc.picture.full";
export const fullPicture = () => up.full;
export const isUp = (id) => up.id === id;
export const hasUnsent = () => up.unsent;
export const sayUnsent = (unsent) => {
  up.unsent = unsent;
};
// It takes the keyboard, once: its question was answered beside it, and it stays for the comment.
export const giveKeys = () => {
  up.keys = true;
};
export const takesKeys = () => {
  const { keys } = up;
  up.keys = false;
  return keys;
};
// The same picture, for a question that has another id since it was put another way.
export const goesOnAs = (of) => {
  up.of = of;
};
// Herdr closed it by itself, as it does all of them when the layout changes.
export const pictureGone = (id) => {
  if (up.id !== id) return;
  const { full, page } = up;
  Object.assign(up, none);
  page?.notify(); // Show the new split on return, without drawing the page on every move.
  if (full) wake(FULL_PICTURE);
};
// The folded sidebar's card has closed under it, so it's the pane that gets the keyboard back.
export const cardClosed = () => {
  up.card = false;
};
// It had the keyboard, so what's under it gets it back, unless `back` is false: something else has it by then, as in another tab.
export function shutPicture(back = up.tab === focused()?.tab) {
  const { id, card } = up,
    pane = card ? null : up.pane;
  if (!id) return;
  pictureGone(id);
  closeOverlay(id);
  if (back && pane) run("pane.focus", { pane });
}
// The current key still follows the old focus path. Only give it to the terminal the picture covered.
export function shutForKey(keys, cx) {
  const { tab, pane, terminal, card } = up,
    now = focused();
  shutPicture();
  if (!terminal || !pane || card || now?.tab !== tab || now?.pane !== pane) return;
  if ((now.shown ?? now.terminal) !== terminal) return;
  run("terminal.send_key", { terminal, keys });
  cx.stop_propagation();
}
// For a paste, which takes the keyboard to the chat, so nothing here takes it back, nor does the folded sidebar's card.
export function shutForPaste() {
  shutPicture(false);
  up.pasted = true;
}
export const wentForPaste = () => up.pasted;
// `left` is where the sidebar ends, and `card` how much of the page the folded one's card is over, which the picture keeps clear of.
// That card then has the keyboard back, and no pane. `doc` is { key }, and `index` the picture's place in it.
export const showPicture = (of, { left, card = 0 }, { doc, index }) => openBig(of, left, card, { doc, index });
// One that's in no doc. `file` is where it is, or null, and `drawn` a smaller one Herdr has its own copy of, as { path, light, size }, for a file that's gone.
export const showFile = ({ file, drawn, alt }) =>
  openBig(file ?? drawn.path, px("sidebar", 0), 0, { file, drawn, alt });
// Comparisons have no question beside them. Keep the doc in memory for files opened from outside Docs.
export const showPair = (pair, doc = null, index = null, pin = null, page = null) =>
  openBig(
    doc?.key ?? pair.pictures[0].path,
    0,
    0,
    { pair, ...(doc && { doc: { key: doc.key }, index, pin }) },
    doc,
    page,
  );
// A still of the window, over all of it, which opens ready for a comment. `still` is { src, copy, size }: its file's name in the doc, wherever
// that puts it by then, and the copy Herdr draws.
// `words` begin the comment, once: the window outlives an update of its panel, which would put them in again.
export function showStill(key, still, words = null) {
  openBig(key, 0, 0, { doc: { key }, still });
  up.words = words;
}
export const takeWords = () => {
  const { words } = up;
  up.words = null;
  return words;
};
// Where you are in it, for its page to open again there after an update: `src` is the picture's in the doc, `shape` the tool that's on, or null,
// and `id` and `spot` the open box's.
export const standNow = () => up.left;
export const keepStand = (left) => {
  up.left = left;
};
export const pairSource = () => up.source;
// Only the page that opened it is covered, even with the same doc in another pane.
export const pairPage = () => up.page;
function openBig(of, left, card, picture, source = null, page = null) {
  shutPicture(false);
  up.source = source;
  const zoom = settings().zoom ?? 1,
    full = Boolean(picture.pair || picture.still),
    { width, height } = windowSize(),
    top = full ? 0 : apart() ? panesAt() : px("tabs", 46),
    past = (id) => (!full && apart() ? px(id, FRAME) : 0),
    from = left + (full || apart() ? 0 : 1);
  // `at` is in the window's own pixels, and the size isn't.
  const id = openOverlay({
    mod: "tc-docs",
    kind: "window",
    frame: "none",
    at: { x: from * zoom, y: top * zoom },
    props: {
      part: "picture",
      ...picture,
      card,
      width: width / zoom - from - past("sheet-right-margin"),
      height: height / zoom - top - past("work-bottom"),
    },
  });
  const here = focused();
  Object.assign(up, none, {
    source,
    page,
    id,
    of,
    place: placeNow(),
    tab: here?.tab,
    pane: here?.pane ?? null,
    terminal: here?.shown ?? here?.terminal ?? null,
    card: card > 0,
    full,
  });
  if (up.full) wake(FULL_PICTURE);
}
// It's over one page, at one size and beside one sidebar, so it goes with any of them.
export const strayed = () => up.id !== null && placeNow() !== up.place;
