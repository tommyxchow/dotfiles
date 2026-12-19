// Claude Code keeps a session's 7501 status at working after its turn ends while a
// background command it started still runs, so Herdr spins a row that is only waiting,
// like HQ holding its wait or a worker watching CI. Two shapes, both seen 2026-12-09
// on Claude Code 2.1.341: its own report ended the turn (done) while a background
// record still works, or its own report stays working with only Claude Code's count,
// like "1 shell still running". Either counts as waiting when every background record
// still working is a shell command. A background subagent is model work, so it keeps
// the spinner, and so does anything these checks don't recognize, like a new wording.
import { svg } from "gpui-kit";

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

// A terminal's status as a row draws it: "waiting" in place of "working" when it only waits.
export const shownStatus = (k) => (waitingOnly(k) ? "waiting" : k?.status);

// What a waiting session waits on: its own last words, unless they're only the count,
// then its first background command's description.
export function waitingOn(k) {
  const msg = ownReport(k)?.msg;
  if (msg && !SHELLS_ONLY.test(msg)) return msg;
  return running(k)[0]?.[1]?.title || null;
}

// A still clock in the muted gray, the spinner's size: nothing moves and nothing is the
// working color, so a waiting row can't be read as busy (a ring in the spinner's color
// looked like the spinner in a still frame).
export const waitingMark = (t) => svg("mods/workspace-chrome/clock.svg").size(12).flex_none().text_color(t.muted);
