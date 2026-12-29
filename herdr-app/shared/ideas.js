// An offer has its own id. Only the request made by Start ever has a request number.
import { alike } from "./answer-text.js";
import { ASK_OPEN } from "./activity.js";

export const freshIdea = (one, now) => now - one.at < 7 * 86400_000;

export function ideasOf(lines, asks, now = Date.now()) {
  const offers = new Map(),
    taken = new Set();
  for (const line of lines) {
    if (line.offer) taken.add(line.offer);
    if (line.idea && line.title && line.more && (!line.kept || !offers.has(line.id))) offers.set(line.id, line);
  }
  const skipped = new Map(),
    open = [];
  if (offers.size) {
    const requests = new Set(asks.filter((ask) => ASK_OPEN.includes(ask.stands)).map((ask) => alike(ask.title)));
    for (const one of offers.values()) {
      const key = alike(one.title);
      if (one.idea === "skipped") skipped.set(key, one);
      else if (freshIdea(one, now) && !taken.has(one.id) && !requests.has(key)) open.push(one);
    }
  }
  return { open: open.reverse(), skipped: [...skipped.values()] };
}
