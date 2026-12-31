// What the buttons for a request's links say, on Home and in the Inbox alike.

import { linkName } from "./activity-view.js";
import { isVideo } from "./markdown.js";
import { PICTURE } from "./request-pictures.js";

// What each link's button says: "Doc", or "Open the doc" where it's a step you take beside "I've done it" (`isStep`). Of several docs it's
// each one's title, and "Picture 1" and "Picture 2" for any that would say the same.
const DOC = /\.md(?:#.*)?$/i,
  CHANGE = /\/(?:commit|pull)\//;
const kindOf = (link) =>
  isVideo(link)
    ? "Video"
    : PICTURE.test(link)
      ? "Picture"
      : DOC.test(link)
        ? "Doc"
        : CHANGE.test(link)
          ? "What changed"
          : linkName(link);
export function linkLabels(links, names, { isStep = false } = {}) {
  const kinds = links.map(kindOf),
    many = kinds.filter((kind) => kind === "Doc").length > 1,
    says = kinds.map((kind, i) => (kind !== "Doc" ? kind : many ? names[i] : isStep ? "Open the doc" : kind)),
    same = (label, upTo) => says.slice(0, upTo).filter((one) => one === label).length;
  return says.map((label, i) => (same(label) > 1 ? `${label} ${same(label, i + 1)}` : label));
}
