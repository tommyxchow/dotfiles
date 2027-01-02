// The live sessions: what each is called, which are agents, and the checkout each works in. Files and Changes keep their own `roots` cache and draw the
// list as a button and its menu (session-picker.js).

import { exec } from "herdr";
import { terminals } from "./one-read.js";
import { ownTitle } from "./titles.js";
import { shownStatus } from "./waiting.js";
import { withAnimal } from "./who.js";
import { called } from "./session-name.js";
import { spaced } from "./spaced.js";

export const machineOf = (address) => (address?.includes("/") ? address.split("/")[0] : null);
export const basename = (path) =>
  path
    .replace(/[\\/]+$/, "")
    .split(/[\\/]/)
    .pop();
// Its terminal goes on as a shell once it quits, and `hc` then names the shell as its `agent`, so what runs there now says it.
export const isAgent = (t) => t && t.state === "live" && Boolean(t.program ? t.program.agent : t.report || t.agent);
export const rootKey = (on, cwd) => JSON.stringify([on, cwd]);
// A session's name, as tc-side's agents list names a row: the terminal's name, else its
// tc.agent label, else its title when that names the work, and its checkout's folder last.
export const sessionName = (t, root) =>
  t.name || t.labels?.["tc.agent"] || ownTitle(t.title, t.program, t.address) || basename(root);

// A folder's root is looked up again after this long, in case the checkout moved.
const ROOT_TTL = 60000;

// Each agent folder's checkout, kept in the mod's storage so a new copy of the panel (app
// start, a layout switch) names its session on the first frame. Saved ones count as stale, so
// each is checked again on the first tick.
export function savedRoots() {
  try {
    return new Map(JSON.parse(localStorage.getItem("roots") ?? "[]").map(([id, root]) => [id, { root, at: 0 }]));
  } catch {
    return new Map();
  }
}
const saveRoots = (roots) =>
  localStorage.setItem(
    "roots",
    JSON.stringify(
      [...roots]
        .filter(([, v]) => v.root)
        .slice(-100)
        .map(([id, v]) => [id, v.root]),
    ),
  );

// Finds each live agent's checkout in the background into `panel.roots`; render reads the cache.
export function resolveRoots(panel, cx) {
  if (panel.resolving) return;
  const now = Date.now();
  const stale = terminals()
    .filter((t) => isAgent(t) && t.cwd)
    .filter((t) => {
      const cached = panel.roots.get(rootKey(machineOf(t.address), t.cwd));
      return !cached || now - cached.at > ROOT_TTL;
    });
  if (!stale.length) return;
  panel.resolving = true;
  cx.spawn(async (cx) => {
    let changed = false;
    try {
      for (const t of stale) {
        const on = machineOf(t.address),
          id = rootKey(on, t.cwd);
        const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: t.cwd, on }).catch(() => null);
        const root = top?.code === 0 ? top.stdout.trim() : null;
        if (panel.roots.get(id)?.root !== root) changed = true;
        panel.roots.set(id, { root, at: Date.now() });
      }
    } finally {
      panel.resolving = false;
      if (changed) {
        saveRoots(panel.roots);
        cx.notify();
      }
    }
  });
}

// The sessions the picker lists, in the order they started, each with the label its row
// reads: a name two sessions share gets each one's address after it. `label` is by its own name, and `says` in plain words, for people. Start order holds a
// row in place when a session is retitled or changes status, and a new one joins at the end.
export function sessionList(roots) {
  const list = [];
  for (const t of terminals()) {
    if (!isAgent(t) || !t.cwd) continue;
    const on = machineOf(t.address),
      root = roots.get(rootKey(on, t.cwd))?.root;
    if (!root) continue;
    list.push({
      address: t.address,
      on,
      root,
      name: sessionName(t, root),
      status: shownStatus(t) || "idle",
      app: withAnimal(t.program, t.address) ?? null,
      started: t.created_ms ?? 0,
    });
  }
  list.sort((a, b) => a.started - b.started);
  const uses = {};
  for (const s of list) uses[s.name] = (uses[s.name] ?? 0) + 1;
  for (const s of list) {
    s.label = uses[s.name] > 1 ? spaced(s.name, s.address) : s.name;
    s.says = uses[s.name] > 1 ? spaced(called(s.name, s.address), s.address) : called(s.name, s.address);
  }
  return list;
}
