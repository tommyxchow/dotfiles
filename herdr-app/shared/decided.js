// Writes the answers sent from Docs or the sidebar into the activity log, which is the one record of
// them: HQ's wait reads it there. decision.js has the words.

import { exec, home } from "herdr";
import { decision, recorded } from "./decision.js";
import { terminals } from "./one-read.js";
import { isAgent } from "./sessions.js";
import { nameOf } from "./titles.js";

const LOG_MS = 20_000;

// `by` is the session that asked, `to` its terminal and `path` its doc. The answers have gone by now, so
// a log that can't be written says so in Herdr's log only.
export async function logDecision(asks, answers, { by = "", to = null, path = null }) {
  const { title, more } = decision(asks, answers),
    file = `${home().replace(/\\/g, "/")}/.local/bin/activity`,
    live = terminals().filter(isAgent),
    sent = recorded(asks, answers, { to, path });
  for (const answer of sent) {
    const who = answer.who || by,
      named = live.filter((k) => !who || nameOf(k)?.toLowerCase() === who.toLowerCase()),
      own = named.find((k) => k.address === to) ?? (answer.who && named.length === 1 ? named[0] : null);
    answer.asker = own?.labels?.["tc.session"];
  }
  const r = await exec(
    "node",
    [
      file,
      "add",
      "decided",
      `--more=${more}`,
      `--by=${by}`,
      ...(path ? [`--link=${path}`] : []),
      `--answers=${JSON.stringify(sent)}`,
      "--",
      title,
    ],
    { timeout: LOG_MS },
  ).catch((err) => ({ code: 1, stderr: String(err) }));
  if (r.code !== 0) console.log(`activity add decided: ${r.stderr.trim().split("\n")[0]}`);
}
