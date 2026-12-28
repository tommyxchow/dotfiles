// Writes the answers sent from Docs or the sidebar into the activity log, which is the one record of
// them: HQ's wait reads it there. decision.js has the words.

import { exec, home } from "herdr";
import { decision, recorded } from "./decision.js";
import { terminals } from "./one-read.js";
import { isAgent } from "./sessions.js";
import { nameOf } from "./titles.js";

const LOG_MS = 20_000;

// `by` is the session that asked, `to` the recipient and `instead` says Docs sent to HQ for a missing asker.
// The answers have gone by now, so a write failure goes only to Herdr's log.
export async function logDecision(asks, answers, { by = "", to = null, path = null, instead = false }) {
  const { title, more } = decision(asks, answers),
    file = `${home().replace(/\\/g, "/")}/.local/bin/activity`,
    live = terminals().filter(isAgent),
    sent = recorded(asks, answers, { to, path });
  for (const [i, answer] of sent.entries()) {
    const ask = asks[i],
      address = ask.board ? (ask.terminal ?? (ask.who === "hq" ? to : null)) : to,
      own = live.find((k) => k.address === address),
      viaHQ =
        own?.labels?.["tc.agent"] === "hq" && by && !["hq", nameOf(own)?.toLowerCase()].includes(by.toLowerCase());
    if (!instead && !viaHQ) answer.asker = own?.labels?.["tc.session"];
    // With only HQ's address the old card reader would guess by name, even after that name changed hands.
    if (ask.board && ask.who !== "hq" && !answer.asker) delete answer.to;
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
