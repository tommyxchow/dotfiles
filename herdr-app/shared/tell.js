// What one panel tells another without Herdr's shared state, which draws every panel in the window at each write
// (docs/mods.md, "What a drawing costs"). All our panels run in one script engine, so what's told is there at once, and the
// one it's for looks for news on its own timer and draws itself. Nothing here outlives Herdr, so what has to goes in shared
// state as well.

const all = (globalThis.tcTold ??= { news: 0, by: new Map() });

// `value` is plain data, to read and never to change.
export function tell(key, value) {
  all.by.set(key, value);
  all.news++;
}
export const told = (key) => all.by.get(key);
// Goes up with each thing told.
export const news = () => all.news;
