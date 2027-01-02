// How each thing you asked for stands now, for Home and for the search over the whole window, so both say the same of one.

import { svg } from "gpui-kit";
import { NEEDS_DOCS } from "./docs-page.js";
import { NEEDS, WORK, homeData } from "./home-data.js";
import { shared, terminals } from "./one-read.js";
import { known } from "./projects.js";
import { liveWorkers, ownersOf, requestRuns } from "./request-owners.js";
import { nameOf } from "./titles.js";
import { stateMark } from "./work-states.js";

// Where an ask can stand, the ones still open first and in the order they matter: its mark, as every session's
// (work-states.js) and what the row says. What's over what came of it is `cameLine` in two-parts.js.
export const STANDS = new Map(
  Object.entries({
    "needs-you": { mark: "blocked", says: "Needs you" },
    working: { mark: "working", says: "Being worked on" },
    next: { mark: "next", says: "Not started" },
    live: { mark: "shipped", says: "Live" },
    done: { mark: "done", says: "Done" },
    answered: { mark: "done", says: "Answered" },
    "not-doing": { says: "Not doing" },
  }),
);
// None of the six states says that one won't be done.
const notDoing = () => svg("mods/tc-side/circle-slash.svg").size(12).flex_none();
// The mark of how one stands. That of one at work turns, where the panel can have that.
export const standsMark = (t, stands) =>
  STANDS.get(stands)?.mark ? stateMark(t, STANDS.get(stands).mark) : notDoing().text_color(t.dim);

// The sessions running now, by the name the agents list gives each: { address, program }. The newest of a name, since a
// session started again keeps it. Asked once for a draw, since every row looks in it.
export const running = () =>
  new Map(
    liveWorkers(terminals())
      .sort((a, b) => (a.created_ms ?? 0) - (b.created_ms ?? 0))
      .map((k) => [nameOf(k), k]),
  );

export const requestOwners = (agents, cloud, alone) =>
  ownersOf(liveWorkers(terminals()), known(), agents, cloud, alone);

// `asks` as the log has them, with what you've answered and what a session is on. `heard` (activity.js) is whoever asks' own.
export function nowOf(heard, asks, answers) {
  const runs = requestRuns(asks, terminals(), known(), homeData(WORK));
  return heard.in(asks, answers, shared(NEEDS_DOCS), {
    runs,
    items: homeData(NEEDS)?.items, // As the Inbox has it now.
  });
}
