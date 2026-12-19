// What tc-docs and tc-side's To answer section agree on.

// Where the Docs page's docs are, under the home folder: each task's own folder in `~/docs`, then
// where Claude Code's plan mode writes, then this repo's. Each is read with the folders right
// inside it, and no deeper, since what is below those is pictures and scratch files.
export const DOC_FOLDERS = ["docs", ".claude/plans", "Developer/dotfiles/docs"];

const fold = (p) => (/^[a-z]:/i.test(p) ? p.toLowerCase() : p);
// The folder of its own a doc sits in, "" for one right in a docs folder, and null for a file
// the page doesn't list. `home` and `path` are written with forward slashes.
export function taskOf(path, home) {
  if (!/\.md$/i.test(path)) return null;
  for (const dir of DOC_FOLDERS) {
    const root = `${home}/${dir}/`;
    if (!fold(path).startsWith(fold(root))) continue;
    const under = path.slice(root.length).split("/");
    return under.length > 2 ? null : under.length === 2 ? under[0] : "";
  }
  return null;
}

// Herdr's shared state under this key lists the docs that need the person, newest first, as
// { path, title, ask, at }. The Docs sidebar row keeps it current.
export const NEEDS_DOCS = "tc.docs.needs";
