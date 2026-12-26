// What a session waits on, and how that shows. What counts as only waiting is in jobs.js.

import { SHELLS_ONLY, ownReport, running } from "./jobs.js";
import { factOf } from "./lists.js";
import { agents, terminals } from "./one-read.js";

export { SHELLS_ONLY };

// True for a terminal from terminals() whose model is out of its turn and only waits.
export const waitingOnly = (k) => factOf(k, "waits");

// Whether a helper of its own, a subagent, is at work inside it. Its record says only that, and nothing of how it goes.
export const isHelped = (k) => factOf(k, "helped");

// One you stopped partway says it's idle, where one that finished says done, and Herdr calls both done until you've looked. So a
// turn you cut off yourself would get the check of finished work. OpenCode says idle after every turn, so there it can't be told.
export const cutOff = (k) => k?.report?.app === "claude-code" && k.report.state === "idle";

// One that stopped at a limit of its plan: "You've hit your 5-hour limit · resets 7pm (America/Los_Angeles)". It's an error to Claude Code,
// but nothing you answer gets it going before that resets, so it waits. Any other error needs you, and so does a limit on what you spend,
// which stays until someone raises it.
const LIMIT = /\bhit your\b(?!.*\bspend\b).*\blimit\b.*\bresets?\b/i,
  RESETS = /\bresets? (?:at )?([^·(]*[^·(\s])/i;
export const isLimited = (k) => k?.status === "error" && LIMIT.test(ownReport(k)?.msg ?? "");
// When it can go on, "Resets 7pm". Past that it still waits until something starts it, so it says that in the past. Its `limits` label has
// the moment itself for two of them, like "5h:100:1766273400 7d:40:", and one of another kind, like Opus's own, only says when.
function resetSays(k, now = Date.now()) {
  const { msg } = ownReport(k),
    [, at] = RESETS.exec(msg) ?? [],
    which = /\b5-hour limit/i.test(msg)
      ? /\b5h:[\d.]+:(\d+)/
      : /\bweekly limit/i.test(msg)
        ? /\b7d:[\d.]+:(\d+)/
        : null,
    [, resets] = which?.exec(k.labels?.limits ?? "") ?? [];
  if (!at) return "At its usage limit";
  return resets && Number(resets) * 1000 <= now ? `Limit reset at ${at}` : `Resets ${at}`;
}

// agents(), with each status as its session means it.
export function agentsNow(all = terminals()) {
  const byAddress = new Map(all.map((k) => [k.address, k])),
    // One stopped by an error gets no further without you.
    means = (a, k) =>
      isLimited(k)
        ? "waiting"
        : a.status === "error"
          ? "blocked"
          : a.status === "done" && cutOff(k)
            ? "idle"
            : a.status;
  return agents().map((a) => {
    const status = means(a, byAddress.get(a.address));
    return status === a.status ? a : { ...a, status };
  });
}

// One that was given something to do and still hasn't said how it is stands at a question its program asks before the first turn, like whether
// to use the servers in a repo's .mcp.json. Herdr has no status for it until that's answered, where one with nothing to ask had one within
// two seconds (Claude Code 2.1.358, 12/26). Only for one that has a task: one that was just opened says nothing until you do.
const SAYS_BY = 20_000;
export const isHeldUp = (k, now = Date.now()) => !k.status && !k.turn && now - (k.created_ms ?? 0) > SAYS_BY;

// A terminal's status as a row draws it: "waiting" in place of "working" when it only waits, and in place of "error" at its plan's limit.
export const shownStatus = (k) => (waitingOnly(k) || isLimited(k) ? "waiting" : k?.status);

// The same in a few words, for its mark's tooltip. Null where it's no command of its own and no limit, which its work says.
export function waitsFor(k) {
  if (isLimited(k)) return resetSays(k).replace(/^Resets/, "Its usage limit resets");
  if (!waitingOnly(k)) return null;
  const titles = running(k).map(([, record]) => record.title ?? "");
  if (titles.some((title) => /\b(?:re-?)?(?:run|watch|wait for)\b.*\b(?:tests|test suite)\b/i.test(title)))
    return "Waiting for its tests";
  return titles.some((title) => /\bCI\b/.test(title)) ? "Waiting for CI" : "Waiting for a command it runs";
}

// What a waiting session waits on: the commands it left running, by the description each was started with. One that
// never ends, like a dev server, keeps it waiting for good, so its last words alone would never say why. HQ always has
// a wait of its own running, so there its words say more.
export function waitingOn(k) {
  if (isLimited(k)) return resetSays(k);
  const msg = ownReport(k)?.msg,
    said = msg && !SHELLS_ONLY.test(msg) ? msg : null,
    commands = waitingOnly(k)
      ? running(k)
          .map(([, record]) => record.title)
          .filter(Boolean)
      : [];
  if (!commands.length || (said && k.labels?.["tc.agent"] === "hq")) return said;
  return `Still running: ${commands[0]}${commands.length > 1 ? `, and ${commands.length - 1} more` : ""}`;
}
