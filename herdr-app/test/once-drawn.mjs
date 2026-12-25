// Looks at each part a test draws once it's whole, since its words and its id can come after what tells of it. That's when the test next
// waits for something, and for the oldest of many already before: a test that draws a page four hundred times in a row kept
// every one of those pages, which took over 1 GB (2026-12-24).
const MANY = 500; // More than are ever half made at once.
export function onceDrawn(look) {
  let parts = [];
  return (part) => {
    if (!parts.length)
      queueMicrotask(() => {
        const all = parts;
        parts = [];
        all.forEach(look);
      });
    parts.push(part);
    if (parts.length > 2 * MANY) parts.splice(0, MANY).forEach(look);
  };
}
