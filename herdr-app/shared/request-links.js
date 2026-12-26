// What the buttons for a request's links say, on Home and in the Inbox alike.

import { linkName } from "./activity-view.js";

// What each link's button says: "Doc", or "Open the doc" where it's a step you take beside "I've done it" (`isStep`). Of several docs it's
// each one's title, and "Picture 1" and "Picture 2" for any that would say the same.
export const PICTURE = /\.(?:png|jpe?g|gif|webp|svg)$/i;
// The picture of how it was and the one of how it is, among a request's links, as [before, after], or null. Their names say it and are the same
// but for that, like `menu-before.webp` and `menu-after.webp`.
const nameOf = (link) => link.replace(/\\/g, "/").split("/").at(-1).toLowerCase(),
  SIDE = { before: /(?<![a-z])before(?![a-z])/, after: /(?<![a-z])after(?![a-z])/ };
export function beforeAfter(links) {
  const pictures = links.filter((link) => PICTURE.test(link));
  for (const before of pictures) {
    const name = nameOf(before);
    if (!SIDE.before.test(name)) continue;
    const after = pictures.find((link) => {
      const its = nameOf(link);
      return SIDE.after.test(its) && its.replace(SIDE.after, "") === name.replace(SIDE.before, "");
    });
    if (after) return [before, after];
  }
  return null;
}
const DOC = /\.md(?:#.*)?$/i,
  CHANGE = /\/(?:commit|pull)\//;
const kindOf = (link) =>
  PICTURE.test(link) ? "Picture" : DOC.test(link) ? "Doc" : CHANGE.test(link) ? "What changed" : linkName(link);
export function linkLabels(links, names, { isStep = false } = {}) {
  const kinds = links.map(kindOf),
    many = kinds.filter((kind) => kind === "Doc").length > 1,
    says = kinds.map((kind, i) => (kind !== "Doc" ? kind : many ? names[i] : isStep ? "Open the doc" : kind)),
    same = (label, upTo) => says.slice(0, upTo).filter((one) => one === label).length;
  return says.map((label, i) => (same(label) > 1 ? `${label} ${same(label, i + 1)}` : label));
}
