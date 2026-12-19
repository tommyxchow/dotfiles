// Where the docs come from, and what this machine remembers about reading them.

import { exec, home, readTextFile, shared, setShared, window, appHome } from "herdr";
import * as fs from "fs/promises";
import { parseDoc, parseListing, hash, lineKeys, changedLines, resolvePath, imageSize } from "./docs.js";

export const slash = (p) => p.replace(/\\/g, "/");
// Only the top level of each: the folders inside hold screenshots and scratch files.
export const folders = () => [".claude/plans", "Developer/dotfiles/docs"].map((d) => `${slash(home())}/${d}`);
export const keyOf = (path) => path.replace(slash(home()), "~");

// Files parsed so far by path, shared by every copy of the page, so a refresh reads only
// what was saved since.
const parsed = new Map();

const windows = () => window()?.platform === "windows" || /^[a-z]:/i.test(home());

// Both scripts end in `exit 0`, so any other code means the system didn't run them.
function listed({ code, stdout, stderr }) {
  if (code !== 0) throw new Error(stderr.trim().split("\n")[0] || `Listing the files failed (${code}).`);
  return parseListing(stdout);
}

// Herdr's fs has no modified time, so the system lists the files.
async function listing(dirs) {
  if (windows()) {
    const list = dirs.map((d) => `'${d.replace(/'/g, "''")}'`).join(",");
    const script = `[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); Get-ChildItem -LiteralPath ${list} -Filter *.md -File -ErrorAction SilentlyContinue | ForEach-Object { "$([DateTimeOffset]::new($_.LastWriteTimeUtc).ToUnixTimeMilliseconds()) $($_.Length) $($_.FullName)" }; exit 0`;
    return listed(await exec("powershell", ["-NoProfile", "-Command", script]));
  }
  // BSD stat on macOS, GNU's elsewhere; both give whole seconds.
  const script = 'for d; do for f in "$d"/*.md; do [ -f "$f" ] || continue; stat -f "%m000 %z %N" "$f" 2>/dev/null || stat -c "%Y000 %s %n" "$f"; done; done; exit 0';
  return listed(await exec("sh", ["-c", script, "docs", ...dirs]));
}

// The last list any copy loaded. Listing takes up to a second on Windows, so a page that
// opens starts from the sidebar row's.
let latest = null, asked = 0, landed = 0;
export const lastDocs = () => latest;

export async function loadDocs() {
  const turn = ++asked;
  const files = await listing(folders());
  const docs = await Promise.all(files.map(async ({ path, at, size }) => {
    const known = parsed.get(path);
    if (known && known.at === at && known.size === size) return known;
    try {
      const text = await readTextFile(path);
      if (text == null) return null; // Deleted since the listing.
      const doc = { ...parseDoc(path.slice(path.lastIndexOf("/") + 1), text), path, key: keyOf(path), at, size };
      parsed.set(path, doc);
      return doc;
    } catch (e) {
      console.log(`tc-docs: can't read ${path}: ${e?.message ?? e}`);
      return null;
    }
  }));
  // Two saves close together list twice, and the older list can land last.
  if (turn > landed) { landed = turn; latest = docs.filter(Boolean); }
  return latest;
}

// Which docs were read and which verdicts were marked done, in Herdr's shared state so the
// sidebar row and every copy of the page agree. `since` is three days before the first run:
// docs older than that start out read, so the first visit isn't a wall of new ones.
const STATE = "tc.docs";
const DAY = 86400000;
export const state = () => ({ since: 0, seen: {}, done: {}, ...shared(STATE) });
export function firstRun() {
  if (!shared(STATE)) setShared(STATE, { since: Date.now() - 3 * DAY, seen: {}, done: {} });
}
export function setDone(doc, done) {
  const s = state(), marks = { ...s.done };
  if (done) marks[doc.key] = doc.verdict.text;
  else delete marks[doc.key];
  setShared(STATE, { ...s, done: marks });
}

// The lines a doc had when it was read (`lines:`) and the time before that (`before:`), kept
// by the page alone: they are too long for the shared state, which every mod reads.
export function markRead(doc) {
  const s = state();
  if (s.seen[doc.key] === doc.hash) return false;
  const last = localStorage.getItem(`lines:${doc.key}`);
  // Herdr gives undefined for a missing key, though its typings say null.
  if (last == null) localStorage.removeItem(`before:${doc.key}`);
  else localStorage.setItem(`before:${doc.key}`, last);
  localStorage.setItem(`lines:${doc.key}`, lineKeys(doc.body));
  setShared(STATE, { ...s, seen: { ...s.seen, [doc.key]: doc.hash } });
  return true;
}
// Opened again with nothing new: last time's marks have been seen.
export const forgetMarks = (doc) => localStorage.removeItem(`before:${doc.key}`);

// What changed since the doc was last read. Until this version counts as read, that is the
// last version read; after, the one before it, so the marks stay while it's being read.
const marked = new Map();
export function marks(doc) {
  const read = state().seen[doc.key] === doc.hash;
  const before = localStorage.getItem(`${read ? "before" : "lines"}:${doc.key}`);
  const known = marked.get(doc.key);
  if (known && known.hash === doc.hash && known.before === before) return known.marks;
  const found = changedLines(doc.body, before);
  marked.set(doc.key, { hash: doc.hash, before, marks: found });
  return found;
}

const IMAGES = "docs-images";
// The folder starts empty each time Herdr does. Copies made since stay, because another open
// doc may still be drawing one.
let emptied = null;
async function emptyFolder(dir) {
  await fs.mkdir(dir, { recursive: true });
  for (const old of await fs.readdir(dir)) await fs.unlink(`${dir}/${old}`).catch(() => {});
}
const written = new Map();

// Herdr draws images only from its own folder, so a doc's image is copied there. The name
// carries a sample of the file, so a redrawn picture gets a new name.
export async function copyImage(src, docPath) {
  const path = resolvePath(src, docPath), ext = /\.(png|jpe?g|gif|webp|svg|bmp)$/i.exec(path ?? "")?.[0].toLowerCase();
  // Reading `//host/share` would sign in to that host, just from opening the doc.
  if (!ext || path.startsWith("//")) return null;
  const bytes = await fs.readFile(path), step = Math.max(1, Math.floor(bytes.length / 4096));
  let sample = `${bytes.length}`;
  for (let i = 0; i < bytes.length; i += step) sample += String.fromCharCode(bytes[i]);
  const name = `${hash(path)}-${hash(sample)}${ext}`, dir = `${slash(appHome())}/${IMAGES}`;
  await (emptied ??= emptyFolder(dir));
  if (!written.has(name)) written.set(name, fs.writeFile(`${dir}/${name}`, bytes));
  try { await written.get(name); } catch (e) { written.delete(name); throw e; }
  return { path: `${IMAGES}/${name}`, size: imageSize(bytes) };
}

export const folderThere = (dir) => fs.readdir(dir).then(() => true, () => false);
