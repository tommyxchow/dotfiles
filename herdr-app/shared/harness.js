// Which harness a session ran in, Claude Code or OpenCode, for its icon beside its name (app-icon.js). A running
// session's terminal says so itself. Once it has closed, the activity log still does, by the id each harness gives its
// sessions. No host calls, so Node tests it directly.

// As Herdr describes each one's program.
export const HARNESSES = {
  claude: { name: "Claude Code", icon: "icons/claude.svg", tint: false },
  opencode: { name: "OpenCode", icon: "icons/opencode.svg", tint: true },
};

// OpenCode's ids start with "ses_" and Claude Code's are UUIDs. Null for anything else, like the terminal's address
// that stands in where a harness gave none, since a wrong icon is worse than none.
export const harnessOf = (session) =>
  /^ses_/.test(session ?? "")
    ? HARNESSES.opencode
    : /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(session ?? "")
      ? HARNESSES.claude
      : null;

// What the activity log's lines say, given oldest first: each entry's harness by its id, and each session's by its
// name in lowercase, the newest of a name winning.
export function appsIn(lines) {
  const apps = noApps();
  for (const line of lines) appSaid(apps, line);
  return apps;
}
export const noApps = () => ({ entries: new Map(), names: new Map() });
export function appSaid({ entries, names }, { id, session, by }) {
  const app = harnessOf(session);
  if (!app) return;
  entries.set(id, app);
  if (by) names.set(by.toLowerCase(), app);
}
