// The rings that say how an agent stands, in what a panel draws: one that turns, a dashed one, the half circle where nothing turns, and the
// plain one on a step. One agent has one of them at most in any one view, so a test counts them here, the same way for every view.

import { findAll, style } from "./fake-host.mjs";

export function ringsIn(el) {
  const unseen = new Set(findAll(el, (n) => style(n, "opacity") === 0).flatMap((n) => findAll(n, () => true)));
  return findAll(
    el,
    (n) =>
      !unseen.has(n) &&
      (n.kind === "svg"
        ? /\/(ring|circle-dots|circle-half)\.svg$/.test(n.arg)
        : /^here-/.test(n.elementId ?? "") && style(n, "border_color") !== undefined),
  ).length;
}
