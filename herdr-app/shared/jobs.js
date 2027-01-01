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

// OpenCode's plugins send just a kind. The same words replace Claude's tool
// previews when those contain a command, a path or possible credentials.
const actions = new Map(
  Object.entries({
    read: "Reading files",
    grep: "Searching the code",
    glob: "Looking for files",
    patch: "Editing files",
    shell: "Running a command",
    test: "Running tests",
    diff: "Checking the changes",
    commit: "Committing changes",
    ci: "Checking CI",
    websearch: "Searching the web",
    webfetch: "Reading a web page",
    skill: "Reading instructions",
    subagent: "Asking another agent",
    todowrite: "Updating the plan",
    retry: "Waiting to retry",
    summary: "Summarizing the conversation",
    work: "Working on the task",
  }),
);

function plainActivity(words) {
  const msg = words.trim();
  // Numbers, tickets and file names are useful in a description. Reject
  // shell syntax, paths and credentials even after a natural opening.
  const unsafe =
    /[\\/~$=<>|;"{}`&\r\n]|--|(?:^|\s)\.\w|\b(?:secret|password|bearer|token|api[ _-]?key)\b/i.test(msg) ||
    /\b(?=[\w-]{22})(?=[\w-]*[a-z])[\w-]*\d/i.test(msg);
  if (/^running\b/i.test(msg)) {
    if (!unsafe && /^running (?:the|an?) /i.test(msg)) return msg;
    if (/^running (?:(?:the )?tests\b|node --test\b|bun (?:run )?test\b)/i.test(msg)) return actions.get("test");
    if (/^running git (?:diff|status|show)\b/i.test(msg)) return actions.get("diff");
    return actions.get("shell");
  }
  if (!unsafe && !/^(?:echo|printf|git|node|bun|npm|bash|sh|pwsh|curl|cat|env|python3?)\s/i.test(msg)) return msg;
  if (/^reading\b/i.test(msg)) return actions.get("read");
  if (/^(?:editing|writing)\b/i.test(msg)) return actions.get("patch");
  if (/^searching\b/i.test(msg)) return actions.get("grep");
  return actions.get("work");
}

// Use Claude's report.msg for both. Drop the time stamp before comparing
// lists, so a refresh wakes only readers of words that actually changed.
export function withActivity(k) {
  const doing = k.labels?.["tc.doing"];
  if (doing) delete k.labels["tc.doing"];
  const report = ownReport(k);
  if (k.state !== "live" || k.status !== "working" || !["claude-code", "opencode"].includes(report?.app)) return k;
  if (report.msg) {
    if ((!report.state || report.state === "working") && !SHELLS_ONLY.test(report.msg))
      k.report = { ...report, msg: plainActivity(report.msg) };
    return k;
  }
  if (!doing || report.app !== "opencode") return k;
  // A label survives a crash. Ignore it on another turn, in another
  // session or after a minute without a fresh event.
  const [id, at, kind] = doing.split(":"),
    age = Date.now() - Number(at);
  if (
    id !== k.labels["tc.session"] ||
    (Object.keys(k.records ?? {}).length && !k.records[id]) ||
    !(Number(at) >= (k.status_ms ?? 0) && age >= 0 && age < 60_000)
  )
    return k;
  const msg = actions.get(kind);
  if (msg) k.report = { ...report, msg };
  return k;
}
