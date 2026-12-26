// For what only turns a text into something else, and is asked for over and over: the sidebar works out each question's words and reasons
// again each second, and with 18 open that was most of what it did in a window at rest (2026-12-25). What it gives is everyone's, never to be
// changed. It goes by the text itself, so it can't be old. No host calls, so Node tests it directly.

const KEPT = 500;

export function byText(make) {
  const known = new Map();
  return (text) => {
    if (known.has(text)) return known.get(text);
    const its = make(text);
    if (known.size >= KEPT) known.clear();
    known.set(text, its);
    return its;
  };
}
