// Claude Code keeps a session's 7501 status at working after its turn ends while a
// background command it started still runs, so Herdr spins a row that is only waiting,
// like HQ holding its wait or a worker watching CI. Two shapes, both seen 2026-12-09
// on Claude Code 2.1.341: its own report ended the turn (done) while a background
// record still works, or its own report stays working with only Claude Code's count,
// like "1 shell still running". Either counts as waiting when every background record
// still working is a shell command. A background subagent is model work, so it keeps
// the spinner, and so does anything these checks don't recognize, like a new wording.

// Claude Code's task ids lead with their kind: b for a shell command, a for a subagent.
const isShell = ([id, record]) => id.startsWith("b") && record?.app === "claude-code";
export const SHELLS_ONLY = /^\d+ shells? still running$/;

export const ownReport = (k) => (k?.report && typeof k.report === "object" ? k.report : null);
export const running = (k) => Object.entries(k?.records ?? {}).filter(([, record]) => record?.state === "working");

export function onlyWaits(k) {
  const own = ownReport(k);
  if (k?.status !== "working" || own?.app !== "claude-code") return false;
  const background = running(k);
  if (!background.length || !background.every(isShell)) return false;
  return own.state === "done" || (own.state === "working" && SHELLS_ONLY.test(own.msg ?? ""));
}
export const hasHelp = (k) => running(k).some((one) => !isShell(one));
