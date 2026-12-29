// Shared with the pane edges. Loading all of edges.js from the tooltip
// renderer loops back through Motion while Herdr is loading the panels.
export const heard = (globalThis.tcEdges ??= { at: null, strips: [], card: false });
export const onCard = () => {
  heard.card = true;
  heard.at = null;
};
