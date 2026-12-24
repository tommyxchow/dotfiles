// The Kitchen sink, a page with every part of Herdr on it (docs/mods.md), is drawn again when what it shows has changed since, and only
// once someone opens it: a drawing takes about a minute, and a panel's own time couldn't be spared for it.

import { appHome, exec } from "herdr";

export const SINK = "~/docs/ui-board/plan.md";
const AGAIN_MS = 10 * 60_000,
  LEAST_MS = 30_000; // However often it's opened, since each look reads all the code there is.
let asked = 0; // By whichever of the Docs that are open.
const on = new WeakSet(); // Those that show it.
// Each second from each Docs, `view`, with the key of the doc someone is on there, or null. The script says at once when there's nothing new to draw.
export function freshSink(view, key, now = Date.now()) {
  if (key !== SINK) return void on.delete(view);
  const comes = !on.has(view);
  on.add(view);
  if (Math.abs(now - asked) < (comes ? LEAST_MS : AGAIN_MS)) return;
  asked = now;
  Promise.resolve(exec("node", [`${appHome()}/mods/tc-docs/kitchen-sink.mjs`], { timeout: 20_000 })).catch((error) =>
    console.log(`tc-docs: couldn't look at the Kitchen sink page: ${error?.message ?? error}`),
  );
}
