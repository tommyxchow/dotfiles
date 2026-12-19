// The plan file a session names for itself, read by Changes and Docs. No Herdr imports, so
// Node can test it (tc-changes/plan.test.mjs).

// The terminal label a session sets to name its plan file.
export const PLAN_LABEL = "tc.plan";

// A label's path as this computer reads it: a leading ~ is this computer's home folder,
// and on Windows Git Bash's /c/... is C:/..., since Bash writes $HOME that way. A
// session on another machine keeps its path as written.
export function labelPath(label, home, remote = false) {
  const path = String(label ?? "").trim();
  if (!path) return null;
  if (remote) return path;
  if (/^~(?=$|[\\/])/.test(path)) return home.replace(/[\\/]+$/, "") + path.slice(1);
  const bash = /^[a-z]:[\\/]/i.test(home) ? path.match(/^\/([a-z])(\/.*)$/i) : null;
  return bash ? `${bash[1].toUpperCase()}:${bash[2]}` : path;
}
