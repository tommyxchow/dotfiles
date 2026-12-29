// All that some days of the activity log say, for the pages and lists that show it (activity-view.js), in steps. The next look at them has
// only what's new to do: each part goes on from the first day that has anything else (by-day.js), and one that has nothing new is the very
// same as it was.

import { answersOf, arrayKey, asksByDay, asksNow, entriesByDay, partsInSteps, summariesOf } from "./activity.js";
import { byDay } from "./by-day.js";
import { answerSaid, answeredNow } from "./decision.js";
import { appSaid, noApps } from "./harness.js";
import { linksByDay } from "./links.js";
import { decisionsAgain } from "./stories.js";
import { ideasOf } from "./ideas.js";

// `days` has the lines of each day, the very same list as last time where nothing was added to it. `since` is when the days asked for start,
// or null, and `more` whether there are days before them. `last` is the `kept` of the look before, or null. Gives { said, ...kept }.
export function* workedOut(days, { since, more }, last = null) {
  const was = last && Number(last.said.since) === Number(since) ? last : null,
    parts = [];
  for (const [i, lines] of days.entries()) {
    parts.push(was?.days[i] === lines ? was.parts[i] : yield* partsInSteps(lines, was?.parts[i]));
    yield;
  }
  const all = (name) => parts.flatMap((one) => one[name]),
    of = (name) => parts.map((one) => one[name]),
    closes = all("closes"),
    log = yield* entriesByDay(parts, was?.log);
  yield;
  const entries =
    log.entries === was?.log.entries ? was.said.entries : log.entries.filter((entry) => !since || entry.at >= since);
  // A session's closing line can say its harness and add no entry.
  const apps = yield* byDay(of("sessions"), was?.apps, {
    none: noApps,
    copy: ({ entries, names }) => ({ entries: new Map(entries), names: new Map(names) }),
    step: appSaid,
  });
  yield;
  const asked = yield* asksByDay(parts, was?.asked);
  yield;
  const asks = asked.now === was?.asked.now ? was.said.asks : asksNow(asked.now),
    decided = yield* decisionsAgain(entries, asks, was?.decided);
  yield;
  const links = yield* linksByDay(parts, was?.links);
  yield;
  // Each question's last answer, for the Inbox.
  const latest = yield* byDay(of("answers"), was?.latest, {
    none: () => new Map(),
    copy: (found) => new Map(found),
    step: (found, line) => {
      if (!since || line.at >= since) answerSaid(found, line);
    },
  });
  yield;
  const { pushes } = log,
    summaries = summariesOf(all("sums")),
    said = {
      entries,
      pushes,
      asks,
      ideas: ideasOf(all("ideas"), asks).open,
      decisions: decided.decisions,
      answers: answersOf(all("sums")),
      latest: latest.now === was?.latest.now ? was.said.latest : answeredNow(latest.now),
      summaries,
      closes,
      apps: apps.now,
      links: links.links,
      since,
      more,
    };
  yield;
  const told = yield* arrayKey([
    ...apps.now.names,
    ...pushes,
    ...asks,
    ...said.ideas,
    ...summaries,
    closes.length,
    closes.at(-1)?.at,
  ]);
  return { said: { ...said, told }, days, parts, log, apps, asked, decided, links, latest };
}
