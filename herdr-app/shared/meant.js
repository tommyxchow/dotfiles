// Whether a press was meant for what its button says now. Herdr counts presses at one spot within about half a second as one, and says how
// many in `click_count`, however long the button has stood there. A pick puts Send right under the pointer, so a press on that Send counts as
// the second of a double click, and to drop all of those lost each quick Send without a word (2026-12-25: 0 of 13 went at the first press).
//
// So one of several presses counts by how long you could see what it does: what the button says now, under a pointer that was last pressed
// on something else. That's one rule for a Send that came up, one that says something new since, and another's that slid into its place.

const SEEN_MS = 280, // Nobody sees a button come and presses it in less, and the second press of a double click is mostly sooner.
  // After a Send that went, since pressing it a few times over is how it's done where one press didn't always do, and those aren't for the next.
  NEXT_MS = 800,
  LASTS_MS = 1000, // How much later the next press can still be one of the same few.
  AGAIN_MS = 2500,
  MOST = 200;

const up = new Map(); // Each button that's up, by its name: { says, since }, `since` when it was first drawn saying that.
let last = null; // The last press: { id, says, count, at, took, moved, sent }, `moved` when the few were last on another button, and `sent` whether one of them sent something.
let early = null; // The button whose press came too soon to count, while it says so.

// Called as a button is drawn that takes a press. `says` is all it stands for, so that another answer or question is something new.
export function stands(id, says = "") {
  if (up.get(id)?.says === says) return;
  up.delete(id);
  up.set(id, { says, since: Date.now() });
  if (up.size > MOST) up.delete(up.keys().next().value);
}
// For what puts the button `id` under the pointer, like a choice its Send. It's new from here, also where it was up before.
export function pressedOn(e, id) {
  const now = Date.now();
  up.delete(id);
  last = { id: null, says: "", count: e?.click_count ?? 1, at: now, took: true, moved: now, sent: false };
}
// What a press on `id` is: "meant", "again" for one more on what just went, or "early".
export function pressOf(e, id) {
  const now = Date.now(),
    count = e?.click_count ?? 1,
    { says, since } = up.get(id) ?? { says: "", since: now },
    few = last && last.count < count && now - last.at < LASTS_MS ? last : null,
    isSame = few?.id === id,
    // One that was up before the last press, which was on another, slid here since, and nothing says when.
    moved = count <= 1 ? 0 : isSame ? few.moved : few && since >= few.at ? few.at : now,
    sent = Boolean(few?.sent);
  const what =
    count <= 1
      ? "meant"
      : isSame && few.took && few.says === says
        ? "again"
        : now - Math.max(since, moved) >= (sent ? NEXT_MS : SEEN_MS)
          ? "meant"
          : "early";
  last = { id, says, count, at: now, took: what !== "early", moved, sent: sent || what !== "early", before: sent };
  return what;
}
// Its press was meant and still did nothing, so what it says from here on is new to you.
export function turnedDown(id) {
  up.delete(id);
  if (last?.id === id) last = { ...last, took: false, sent: Boolean(last.before) };
}

// Has the button say that its press didn't count, for a moment. `isNew` where that's because of what it stands for by now.
export function saysEarly(id, cx, isNew = false) {
  early = { id, says: isNew ? null : last?.id === id ? last.says : "", at: Date.now() };
  cx.notify();
  cx.timer?.after(AGAIN_MS + 20, (cx) => cx.notify());
}
// `says` as for `stands`: once it stands for something else that's no longer about it.
export const isEarly = (id, says = "") =>
  early?.id === id && [null, says].includes(early.says) && Date.now() - early.at < AGAIN_MS;
export const pressedWell = (id) => {
  if (early?.id === id) early = null;
};
