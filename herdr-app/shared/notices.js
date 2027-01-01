// What Herdr or a mod's notify() says, on its way from the toast Herdr opens for it (tc-notice) to the row of tabs, which draws it
// (mods/tc-tabs/strip-notice.js). Newest last. Held for as long as our panels run, since one from before a restart is no news.
// What the row has no room to say opens in a card under it, which is tc-notice again (mods/tc-notice/card.js).

import { div } from "gpui-kit";
import { closeOverlay, openOverlay, run, settings } from "herdr";
import { FLARE } from "./motion.js";
import { wake } from "./tell.js";

export const NOTICES = "tc.notices";
const all = (globalThis.tcNotices ??= { list: [], n: 0, card: null });

// Those whose light has begun to go out, and those that have been read and are down to their title. Kept here, since an install starts the
// row and its card over.
all.lit ??= new Set();
all.short ??= new Set();

export const notices = () => all.list;
export const isLit = (id) => all.lit.has(id);
export const lightUp = (id) => all.lit.add(id);
export const isShort = (id) => all.short.has(id);
export const shorten = (id) => all.short.add(id);
// The same one said again, like a second press on what still can't be done, takes the place of the first.
export function addNotice(notice) {
  const same = ({ title, body }) => title === notice.title && body === notice.body;
  all.list = [...all.list.filter((one) => !same(one)), { id: ++all.n, ...notice }];
  wake(NOTICES);
}
export function dropNotice(id) {
  all.list = all.list.filter((one) => one.id !== id);
  all.lit.delete(id);
  all.short.delete(id);
}

/** @type {Record<string, [string, (t: Theme) => Color]>} */
const MARKS = {
  error: ["mods/tc-side/triangle-alert.svg", (t) => t.error],
  warning: ["mods/tc-side/triangle-alert.svg", (t) => t.wrong],
  success: ["mods/tc-docs/check.svg", (t) => t.finished],
};
/** @returns {[string, (t: Theme) => Color]} */
export const markOf = ({ level }) => MARKS[level] ?? ["mods/tc-search/info.svg", (t) => t.muted];
// Herdr words this one for a terminal, so its command gets a button that copies it.
const LOGIN = /^([a-z0-9][a-z0-9_.-]{0,31}) needs login; run hc machine login \1$/;
const loginOf = ({ body }) => LOGIN.exec(body)?.[1];
// What went wrong stays until you close it, and so does what waits for a sign-in.
// A panel waiting for a save can clear its own reminder.
export const isReminder = (one) =>
  one.level === "info" && Boolean(one.title) && one.title === globalThis.tcEngine?.reminder;
export const stays = (one) => one.level === "error" || Boolean(loginOf(one)) || isReminder(one);
export function saysOf(one) {
  const login = loginOf(one);
  return {
    title: login ? `${login} needs a login` : one.title || one.body,
    body: login || !one.title ? "" : one.body,
    command: login ? `hc machine login ${login}` : null,
  };
}

// What a press on a failure's Comment button asks of the row of tabs, which goes on when a card closes (shared/stills.js).
export const COMMENT_TIP = "Comment on this";
export const commentOn = (one) => run(`tc-tabs.still=${one.id}`);
export const isFailure = (one) => one.level === "error";

// The light on something that failed, in its own color, which goes out once and for good when it's `seen`. Under its words.
export const flare = (t, one, seen, radius) =>
  div()
    .id(`notice-flare-${one.id}`)
    .absolute()
    .inset_0()
    .rounded(radius)
    .bg(`${markOf(one)[1](t)}66`)
    .opacity(seen ? 0 : 1)
    .transition("opacity", FLARE);

// The card that says one whole. It's a window of Herdr's, which leaves the keyboard where it is. `end` is how far its right side is from the
// window's, `top` how far down it starts, and `lit` whether it's news, so a card you open yourself has no light. Round it there's room for its shadow, but little over it, where that would lie on the tabs.
export const CARD_PX = 340,
  CARD_SHADE = { top: 4, right: 20, bottom: 28, left: 20 };
export const cardIsUp = (id) => all.card?.of === id;
export const cardIsLit = () => Boolean(all.card?.lit);
export function cardSeen() {
  if (all.card) all.card.lit = false; // Not again, when an install draws it anew.
}
export function openCard(one, { end, top }, lit = false) {
  closeCard();
  const zoom = settings()?.zoom ?? 1,
    wide = (globalThis.window?.viewport_size?.().width ?? 1920) / zoom;
  all.card = {
    of: one.id,
    lit,
    id: openOverlay({
      mod: "tc-notice",
      kind: "window",
      frame: "none",
      at: {
        x: Math.max(0, wide - end - CARD_PX - CARD_SHADE.left) * zoom,
        y: (top - CARD_SHADE.top) * zoom,
      },
      width: CARD_SHADE.left + CARD_PX + CARD_SHADE.right,
      props: { card: one.id },
    }),
  };
}
// One Herdr closed by itself, as with a change of layout.
export function cardGone(overlay) {
  if (all.card?.id === overlay) all.card = null;
}
export function closeCard() {
  const { card } = all;
  all.card = null;
  if (!card) return;
  try {
    closeOverlay(card.id);
  } catch {} // Gone by itself.
}
