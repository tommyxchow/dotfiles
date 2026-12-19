// Where the docs come from, and what this machine remembers about reading them.

import { exec, home, readTextFile, shared, setShared, window, appHome } from "herdr";
import * as fs from "fs/promises";
import { parseDoc, parseListing, hash, lineKeys, changedLines, resolvePath, imageSize, needsYou } from "./docs.js";
import { DOC_FOLDERS, NEEDS_DOCS, taskOf } from "./shared/docs-page.js";

export const slash = (p) => p.replace(/\\/g, "/");
export const folders = () => DOC_FOLDERS.map((d) => `${slash(home())}/${d}`);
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
    const script = `[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); Get-ChildItem -LiteralPath ${list} -Filter *.md -File -Recurse -Depth 1 -ErrorAction SilentlyContinue | ForEach-Object { "$([DateTimeOffset]::new($_.LastWriteTimeUtc).ToUnixTimeMilliseconds()) $($_.Length) $($_.FullName)" }; exit 0`;
    return listed(await exec("powershell", ["-NoProfile", "-Command", script]));
  }
  // BSD stat on macOS, GNU's elsewhere; both give whole seconds.
  const script = 'for d; do for f in "$d"/*.md "$d"/*/*.md; do [ -f "$f" ] || continue; stat -f "%m000 %z %N" "$f" 2>/dev/null || stat -c "%Y000 %s %n" "$f"; done; done; exit 0';
  return listed(await exec("sh", ["-c", script, "docs", ...dirs]));
}

// The last list any copy loaded. Listing takes up to a second on Windows, so a page that
// opens starts from the sidebar row's.
let latest = null, asked = 0, landed = 0;
export const lastDocs = () => latest;

export async function loadDocs() {
  const turn = ++asked;
  const [files] = await Promise.all([listing(folders()), loadLines()]);
  const docs = await Promise.all(files.map(async ({ path, at, size }) => {
    const known = parsed.get(path);
    if (known && known.at === at && known.size === size) return known;
    try {
      const text = await readTextFile(path);
      if (text == null) return null; // Deleted since the listing.
      const doc = { ...parseDoc(path.slice(path.lastIndexOf("/") + 1), text), path, key: keyOf(path), task: taskOf(path, slash(home())), at, size };
      parsed.set(path, doc);
      return doc;
    } catch (e) {
      console.log(`tc-docs: can't read ${path}: ${e?.message ?? e}`);
      return known ?? null; // Often a save still going on, and the next one reads it again.
    }
  }));
  // Two saves close together list twice, and the older list can land last.
  if (turn > landed) { landed = turn; latest = docs.filter(Boolean); followMoves(latest); publishNeeds(); }
  return latest;
}

// Which docs were read and which verdicts were marked done, in Herdr's shared state so the
// sidebar row and every copy of the page agree. `since` is three days before the first run:
// docs older than that start out read, so the first visit isn't a wall of new ones.
const STATE = "tc.docs";
const DAY = 86400000;
export function state() {
  const s = { since: 0, seen: {}, done: {}, ...shared(STATE) };
  // Kept since 12/19. A doc read before then counts as opened.
  return s.opened ? s : { ...s, opened: Object.fromEntries(Object.keys(s.seen).map((key) => [key, true])) };
}
export function firstRun() {
  if (!shared(STATE)) setShared(STATE, { since: Date.now() - 3 * DAY, seen: {}, opened: {}, done: {} });
}
// Every doc ever listed, as { key: hash }, kept so a doc that moves while Herdr is closed is
// still followed. A doc moved to another folder keeps its marks: its path is new, and a path
// that's gone last held the same text. Of several with the same text, the one whose folder and
// name match is taken first. A path a doc left is kept as "-" and its hash: the same text back
// there finds its marks, since it was only missing for a moment, and any other doc starts clean.
// A copy whose original is deleted later, or a path once used by another doc, starts over as
// new, since asking twice is better than hiding a question.
const LISTED = "tc.docs.listed";
function followMoves(docs) {
  // With no record yet, what was read stands in for it.
  const was = shared(LISTED) ?? Object.fromEntries(Object.entries(state().seen).filter(([, read]) => read)), now = { ...was, ...Object.fromEntries(docs.map((doc) => [doc.key, doc.hash])) };
  const here = new Set(docs.map((doc) => doc.key)), gone = new Set(Object.keys(was).filter((key) => !here.has(key)));
  const tail = (key, parts) => key.split("/").slice(-parts).join("/");
  const moved = new Map();
  for (const alike of [(a, b) => tail(a, 2) === tail(b, 2), (a, b) => tail(a, 1) === tail(b, 1), () => true]) {
    for (const doc of docs) {
      if ((doc.key in was && !was[doc.key].startsWith("-")) || moved.has(doc.key)) continue;
      const from = [...gone].find((key) => was[key] === doc.hash && alike(key, doc.key));
      if (from) { moved.set(doc.key, from); gone.delete(from); now[from] = `-${was[from]}`; }
    }
  }
  for (const doc of docs) if (was[doc.key]?.startsWith("-") && !moved.has(doc.key) && was[doc.key] !== `-${doc.hash}`) moved.set(doc.key, null);
  if (moved.size) {
    const s = state(), carry = (all) => {
      const next = { ...all };
      for (const [to, from] of moved) { if (from in next) next[to] = next[from]; else delete next[to]; }
      return next;
    };
    setShared(STATE, { ...s, seen: carry(s.seen), opened: carry(s.opened), done: carry(s.done) });
    if (shared(ANSWERS)) setShared(ANSWERS, carry(shared(ANSWERS)));
    for (const [to, from] of moved) if (readLines[from]) keepLines(to, readLines[from]);
  }
  if (JSON.stringify(now) !== JSON.stringify(was)) setShared(LISTED, now);
}
export function setDone(doc, done) {
  if (done) markRead(doc); // Answered, so it isn't new either.
  const s = state(), marks = { ...s.done };
  if (done) marks[doc.key] = doc.verdict.text;
  else { delete marks[doc.key]; reopen(doc); }
  setShared(STATE, { ...s, done: marks });
  publishNeeds();
}

// The sidebar lists the docs that need you, so a load or a doc marked done tells it.
function publishNeeds() {
  const needs = (latest ?? []).filter((d) => needsYou(d, state())).sort((a, b) => b.at - a.at)
    .map(({ path, title, at, verdict }) => ({ path, title, ask: verdict.text, at }));
  if (JSON.stringify(needs) !== JSON.stringify(shared(NEEDS_DOCS) ?? [])) setShared(NEEDS_DOCS, needs);
}

// What was picked for each doc's questions, and the session that asked, if it said:
// { [doc's key]: { from: { address, name }, said: { [question's key]: { pick, note, sent, copied } } } }.
// `sent` is when it went, and `sending` beside `from` is when a send still under way began. Shared, so the tab that waits with a doc and the page agree.
const ANSWERS = "tc.docs.answers";
export const answersTo = (doc) => ({ from: null, said: {}, ...shared(ANSWERS)?.[doc.key] });
export function keepAnswers(doc, change) { setShared(ANSWERS, { ...shared(ANSWERS), [doc.key]: { ...answersTo(doc), ...change } }); }
export function say(doc, question, change) {
  const { said } = answersTo(doc);
  keepAnswers(doc, { said: { ...said, [question.key]: { ...said[question.key], ...change } } });
}
// Asked again with Undo: what was picked stays, and can be changed and sent again.
function reopen(doc) {
  const { said } = answersTo(doc);
  if (Object.values(said).some((answer) => answer.sent)) keepAnswers(doc, { said: Object.fromEntries(Object.entries(said).map(([key, { pick, note }]) => [key, { pick, note }])) });
}

// The lines each doc had when it was read (`lines`) and the time before that (`before`). They are
// too long for the shared state, which every mod reads, and a page's own storage is kept by its
// props, so a doc read in a waiting tab would look unread in the other: they get a file.
const LINES = "docs-read.json";
let readLines = {}, loadingLines = null;
const loadLines = () => (loadingLines ??= readTextFile(`${slash(appHome())}/${LINES}`)
  .then((text) => { readLines = { ...JSON.parse(text ?? "{}"), ...readLines }; }).catch(() => {}));
let saving = Promise.resolve();
function keepLines(key, lines) {
  readLines = { ...readLines, [key]: lines };
  const text = JSON.stringify(readLines);
  saving = saving.then(() => fs.writeFile(`${slash(appHome())}/${LINES}`, text)).catch((e) => console.log(`tc-docs: can't save ${LINES}: ${e?.message ?? e}`));
}
// Someone had the doc on screen. Its dot or Done in the list can mark it read before that, and
// then nothing in it has been seen, so there's nothing for a change to be marked against.
export function markOpened(doc) {
  const s = state();
  if (s.opened[doc.key]) return;
  const seen = { ...s.seen };
  // Marked read as a version that has since been replaced, so this one is new, not changed.
  if (seen[doc.key] != null && seen[doc.key] !== doc.hash) delete seen[doc.key];
  setShared(STATE, { ...s, seen, opened: { ...s.opened, [doc.key]: true } });
  if (s.seen[doc.key] === doc.hash) keepLines(doc.key, { lines: lineKeys(doc.body) });
}
export function markRead(doc) {
  const s = state();
  if (s.seen[doc.key] === doc.hash) return false;
  if (s.opened[doc.key]) keepLines(doc.key, { lines: lineKeys(doc.body), before: readLines[doc.key]?.lines });
  setShared(STATE, { ...s, seen: { ...s.seen, [doc.key]: doc.hash } });
  return true;
}
// Undoes markRead, so what had changed is marked again too.
export function markUnread(doc) {
  const s = state(), read = readLines[doc.key], before = read?.before ?? read?.seenBefore;
  if (before != null) keepLines(doc.key, { lines: before });
  setShared(STATE, { ...s, seen: { ...s.seen, [doc.key]: null } });
}
// Opened again with nothing new: last time's marks have been seen. They're kept aside for markUnread.
export const forgetMarks = (doc) => { const read = readLines[doc.key]; if (read?.before != null) keepLines(doc.key, { lines: read.lines, seenBefore: read.before }); };

// What changed since the doc was last read. Until this version counts as read, that is the
// last version read; after, the one before it, so the marks stay while it's being read.
const marked = new Map();
export function marks(doc) {
  const read = state().seen[doc.key] === doc.hash;
  const before = readLines[doc.key]?.[read ? "before" : "lines"];
  const known = marked.get(doc.key);
  if (known && known.hash === doc.hash && known.before === before) return known.marks;
  const found = changedLines(doc.body, before);
  marked.set(doc.key, { hash: doc.hash, before, marks: found });
  return found;
}

// Which docs are open as tabs in the page. Herdr keeps a page's storage by its props, so a tab
// that waits with one doc has a list of its own.
export const openDocs = () => JSON.parse(localStorage.getItem("open") ?? "[]");
// The open docs nobody has looked at for two days, with nothing left in them to read or answer.
// One with no time yet, from before times were kept, starts from now.
const STALE = 2 * DAY;
export function staleDocs(docs, finished) {
  const looked = JSON.parse(localStorage.getItem("looked") ?? "{}"), open = openDocs(), now = Date.now();
  const times = Object.fromEntries(open.map((key) => [key, looked[key] ?? now]));
  localStorage.setItem("looked", JSON.stringify(times));
  return docs.filter((doc) => now - times[doc.key] > STALE && finished(doc)).map((doc) => doc.key);
}
export function lookedAt(key) {
  localStorage.setItem("looked", JSON.stringify({ ...JSON.parse(localStorage.getItem("looked") ?? "{}"), [key]: Date.now() }));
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
