// Which session a doc belongs to, or a name in it means, as the sidebar's agents list names them, so
// a doc and its session can be told to be the same thing at a glance.

import { terminals, home, panes, run } from "herdr";
import { ANSWERS } from "./doc-answers.js";
import { read } from "./one-read.js";
import { slash } from "./docs-open.js";
import { PLAN_LABEL, labelPath } from "./plan-file.js";
import { isAgent, sessionName } from "./sessions.js";

const named = (k) => sessionName(k, "");
const same = (a, b) => Boolean(a && b) && a.toLowerCase() === b.toLowerCase();

// Reads the sessions once, for many lookups, each giving { name, address }.
// A session with no name goes by its folder's, then its address, so it can still be answered.
// - `of(doc, its task's folder)` is the session that asked, else the newest here that calls the doc its
//   plan, else the one here its folder is named for, marked `guessed`, since another session can have
//   the same name. `address` is null once that has closed, and the folder's name stands, since that's
//   what the session was called. Null for a doc with neither. Another computer's sessions are never
//   guessed at: a plan there has the same path as one here.
// - `named(name)` is the newest running one with that name, or null.
export function sessionFinder() {
  const live = terminals()
      .filter(isAgent)
      .sort((a, b) => (b.created_ms ?? 0) - (a.created_ms ?? 0)),
    here = live.filter((k) => !k.address.includes("/")),
    asked = read(ANSWERS) ?? {};
  const plans = here
    .map((k) => [labelPath(k.labels?.[PLAN_LABEL], home()), k])
    .filter(([path]) => path)
    .map(([path, k]) => [slash(path), k]);
  const byName = (name) => live.find((k) => same(named(k), name));
  return {
    of(doc, task) {
      const from = asked[doc.key]?.from;
      const sure =
        (from && live.find((k) => k.address === from.address)) || plans.find(([path]) => same(path, doc.path))?.[1];
      const found = sure || here.find((k) => same(named(k), task));
      const name =
        (found && named(found)) || task || (found ? sessionName(found, found.cwd ?? "") || found.address : from?.name);
      return name ? { name, address: found?.address ?? null, ...(found && !sure && { guessed: true }) } : null;
    },
    named(name) {
      const found = byName(name);
      return found ? { name: named(found), address: found.address } : null;
    },
  };
}

// Shows a session: its pane, or a peek at one with none.
export function goToSession(address) {
  if (!address) return;
  const pane = panes().find((p) => p.terminal === address)?.pane;
  run(pane ? "pane.focus" : "terminal.peek", pane ? { pane } : { terminal: address });
}
