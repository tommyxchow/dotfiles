// A paste into one of our boxes, as Herdr does it: the words go in at the caret and the box hears of it, and it's drawn after that. Gives
// how often the box was scrolled to its caret once it was drawn, which is what brings the end of a long paste into sight.
export function paste(input, words, cx, event = "change") {
  const waits = [],
    { listeners } = input,
    set = input.set_selected_range;
  let scrolled = 0;
  input.set_value(input.value() + words);
  const end = input.value().length;
  input.set_selected_range({ start: end, end });
  input.set_selected_range = (range) => {
    if (range.start !== end || range.end !== end) throw new Error(`the caret moved to ${range.start}`);
    scrolled++;
  };
  const live = { ...cx, timer: { every() {}, after: (_ms, fn) => waits.push(fn) } };
  listeners[event]({}, live);
  if (scrolled) throw new Error("scrolled before the box was drawn, when Herdr still goes by its old height");
  for (const fn of waits) fn(live);
  input.set_selected_range = set;
  return scrolled;
}
