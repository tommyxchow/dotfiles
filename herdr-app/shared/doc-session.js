// Which session a doc belongs to, or a name in it means, as the sidebar's agents list names them, so
// a doc and its session can be told to be the same thing at a glance.

import { home, run } from "herdr";
import { openSession } from "./session-window.js";
import { ANSWERS } from "./doc-answers.js";
import { panes, read, terminals } from "./one-read.js";
import { slash } from "./doc-paths.js";
import { isStills, isToday } from "./docs-page.js";
import { isHq } from "./session-name.js";
import { PLAN_LABEL, labelPath } from "./plan-file.js";
import { isAgent, sessionName } from "./sessions.js";

const named = (k) => sessionName(k, "");
// The first of `list` under each name, in any letter case, since a page looks up hundreds of docs on every draw.
const firsts = (list, nameOf) => {
  const by = new Map();
  for (const k of list) {
    const name = nameOf(k)?.toLowerCase();
    if (name && !by.has(name)) by.set(name, k);
  }
  return (name) => (name ? by.get(name.toLowerCase()) : undefined);
};

// Reads the sessions once, for many lookups, each giving { name, address }.
// A session with no name goes by its folder's, then its address, so it can still be answered.
// - `of(doc, its task's folder)` is the session that asked, else the newest here that calls the doc its
//   plan, else the one here its folder is named for. That one is marked `guessed` unless it's the
//   only one here with the name and the doc was saved since it started, as another session can have, or
//   have had, the same name. `address` is null once that has closed, and the folder's name stands, since
//   that's what the session was called. Null for a doc with neither. Another computer's sessions are
//   never guessed at: a plan there has the same path as one here.
// - `naming(doc)` is the addresses of those here that call the doc their plan, the newest first: two can be on one subject.
// - `named(name)` is the newest running one with that name, or null.
export function sessionFinder() {
  const live = terminals()
      .filter(isAgent)
      .sort((a, b) => (b.created_ms ?? 0) - (a.created_ms ?? 0)),
    here = live.filter((k) => !k.address.includes("/")),
    asked = read(ANSWERS) ?? {};
  const planOf = (k) => {
      const path = labelPath(k.labels?.[PLAN_LABEL], home());
      return path && slash(path).toLowerCase();
    },
    onPlan = Map.groupBy(here, planOf),
    byPlan = (path) => onPlan.get(path.toLowerCase())?.[0],
    byName = firsts(live, named),
    hereByName = firsts(here, named),
    names = here.map((k) => named(k)?.toLowerCase()),
    isOnly = (name) => names.indexOf(name.toLowerCase()) === names.lastIndexOf(name.toLowerCase()),
    byAddress = new Map(live.map((k) => [k.address, k])),
    hq = here.find(isHq);
  return {
    // What `of` goes by, for what's kept until it changes.
    key: () =>
      JSON.stringify([
        live.map((k) => [k.address, named(k), k.cwd, k.labels?.[PLAN_LABEL], isHq(k)]),
        Object.entries(asked).map(([doc, { from }]) => from && [doc, from.address, from.name]),
      ]),
    of(doc, task) {
      // Today is HQ's, whichever day its session began, and with none running it's nobody's.
      if (isToday(doc)) return hq ? { name: named(hq) || "hq", address: hq.address } : null;
      const from = asked[doc.key]?.from;
      // So are the stills of this window, unless you picked a session for them.
      if (isStills(doc) && !from) return hq ? { name: named(hq) || "hq", address: hq.address } : null;
      const sure = (from && byAddress.get(from.address)) || byPlan(doc.path);
      const found = sure || hereByName(task),
        isKnown = sure || (found?.created_ms && doc.at > found.created_ms && isOnly(task));
      const name =
        (found && named(found)) || task || (found ? sessionName(found, found.cwd ?? "") || found.address : from?.name);
      return name ? { name, address: found?.address ?? null, ...(found && !isKnown && { guessed: true }) } : null;
    },
    naming: (doc) => (onPlan.get(doc.path.toLowerCase()) ?? []).map((k) => k.address),
    named(name) {
      const found = byName(name);
      return found ? { name: named(found), address: found.address } : null;
    },
  };
}

// Shows a session: its pane, or the window one with none opens in.
export function goToSession(address) {
  if (!address) return;
  const pane = panes().find((p) => p.terminal === address)?.pane;
  if (pane) run("pane.focus", { pane });
  else openSession(address);
}
