// Whether each scroll bar can move its list. Herdr pairs the two by name, and only within one view: from another, the bar lights up under the
// pointer and a drag on it does nothing.
import { RAW } from "./fake-modules/gpui-kit.mjs";

const raw = (node) => node?.[RAW] ?? node;

// { drives, stuck }: the names of the bars whose list is in their own view, and of those with none there.
export function bars(root) {
  const seen = { bars: [], lists: [] };
  const walk = (node, view) => {
    if (!node || typeof node !== "object") return;
    const own = raw(node).kind === undefined && node.view ? node : view,
      { kind, arg, children = [], elementId, calls = [] } = raw(node);
    if (kind === "scrollbar") seen.bars.push({ id: arg, own });
    else if (calls.some(([name]) => /^overflow_(x_|y_)?scroll$/.test(name))) seen.lists.push({ id: elementId, own });
    for (const child of children) walk(child, own);
  };
  walk(root, null);
  const isPaired = (bar) => seen.lists.some((list) => list.id === bar.id && list.own === bar.own),
    names = (some) => [...new Set(some.map(({ id }) => id))].sort();
  return { drives: names(seen.bars.filter(isPaired)), stuck: names(seen.bars.filter((bar) => !isPaired(bar))) };
}
