// Claude Code keeps a session's 7501 status at working after its turn ends while a
// background command it started still runs, so Herdr spins a row that is only waiting,
// like HQ holding its wait or a worker watching CI. Two shapes, both seen 2026-12-09
// on Claude Code 2.1.341: its own report ended the turn (done) while a background
// record still works, or its own report stays working with only Claude Code's count,
// like "1 shell still running". Either counts as waiting when every background record
// still working is a shell command. A background subagent is model work, so it keeps
// the spinner, and so does anything these checks don't recognize, like a new wording.

import { agents, terminals } from "./one-read.js";

// Claude Code's task ids lead with their kind: b for a shell command, a for a subagent.
const isShell = ([id, record]) => id.startsWith("b") && record?.app === "claude-code";
export const SHELLS_ONLY = /^\d+ shells? still running$/;

const ownReport = (k) => (k?.report && typeof k.report === "object" ? k.report : null);
const running = (k) => Object.entries(k?.records ?? {}).filter(([, record]) => record?.state === "working");

// True for a terminal from terminals() whose model is out of its turn and only waits.
export function waitingOnly(k) {
  const own = ownReport(k);
  if (k?.status !== "working" || own?.app !== "claude-code") return false;
  const background = running(k);
  if (!background.length || !background.every(isShell)) return false;
  return own.state === "done" || (own.state === "working" && SHELLS_ONLY.test(own.msg ?? ""));
}

// One you stopped partway says it's idle, where one that finished says done, and Herdr calls both done until you've looked. So a
// turn you cut off yourself would get the check of finished work. OpenCode says idle after every turn, so there it can't be told.
const cutOff = (k) => k?.report?.app === "claude-code" && k.report.state === "idle";
// agents(), with each status as its session means it.
export function agentsNow(all = terminals()) {
  const byAddress = new Map(all.map((k) => [k.address, k]));
  return agents().map((a) => (a.status === "done" && cutOff(byAddress.get(a.address)) ? { ...a, status: "idle" } : a));
}

// A terminal's status as a row draws it: "waiting" in place of "working" when it only waits.
export const shownStatus = (k) => (waitingOnly(k) ? "waiting" : k?.status);

// One that stopped at a limit of its plan, by what it says: "You've hit your 5-hour limit · resets 7pm (America/Los_Angeles)".
export const atLimit = ({ says }) => /\bhit your\b.*\blimit\b/i.test(says ?? "");

// What a waiting session waits on: the commands it left running, by the description each was started with. One that
// never ends, like a dev server, keeps it waiting for good, so its last words alone would never say why. HQ always has
// a wait of its own running, so there its words say more.
export function waitingOn(k) {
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
