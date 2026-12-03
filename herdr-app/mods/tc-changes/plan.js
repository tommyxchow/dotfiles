// The Plan view's pure logic: no Herdr imports, so Node can test it (plan.test.mjs).

// The terminal label a session sets to name its plan file.
export const PLAN_LABEL = "tc.plan";
// How many of the newest plan files a guess reads before giving up.
export const GUESS_FILES = 50;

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

// Branches every checkout has, which name no particular piece of work.
const SHARED_BRANCHES = new Set(["main", "master", "head", "trunk", "develop"]);
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Paths compare with forward slashes and in any case, since Windows paths come both ways.
const normalize = (text) => text.replace(/\\/g, "/").toLowerCase();

// The ways a plan might write a checkout: its full path, under ~, as Git Bash spells a
// Windows drive, a worktree's folder name, and the branch when it's one of its own.
export function checkoutNames({ root, home, branch }) {
  const names = new Set();
  const full = normalize(root).replace(/\/+$/, "");
  names.add(full);
  const homeFolder = home ? normalize(home).replace(/\/+$/, "") : null;
  if (homeFolder && full.startsWith(homeFolder + "/")) names.add("~" + full.slice(homeFolder.length));
  const drive = full.match(/^([a-z]):(\/.*)$/);
  if (drive) names.add(`/${drive[1]}${drive[2]}`);
  if (/\/\.herdr\/worktrees\//.test(full)) names.add(full.split("/").pop());
  if (branch && !SHARED_BRANCHES.has(branch.toLowerCase())) names.add(normalize(branch));
  return [...names];
}

// Whether a plan's text names the checkout, as a whole word: "dotfiles" isn't "dotfiles-work".
export function namesCheckout(text, checkout) {
  const haystack = normalize(text);
  return checkoutNames(checkout).some(name => new RegExp(`(?<![\\w./-])${escapeRegex(name)}(?![\\w-])`).test(haystack));
}

// How an item reads: done or dropped only when a status marker says so, like a leading
// "Done:" or "Dropped (why):", a closing "Done." / ": done" / "— done" (a sha or date
// may follow), or "(done)" / "(done 12-01)", so ordinary wording ("items marked done",
// "Not verified") stays open.
const LEADING = /^[\s([]*(done|verified|dropped)\s*(?:[:)\],(]|\s[—–-]\s)/i;
const CLOSING = /(?:^|[.;!?)]\s+|:\s*|\s[—–-]\s+)(done|verified|dropped)(?:\s*\([^)]*\)|\s+\d[\d-]*)?[.!]?\s*$/i;
const NOTED = /\((done|verified|dropped)(?:[):,]|\s+\d)/i;
function itemStatus(text) {
  const plain = text.replace(/[*_`]/g, "").trim();
  if (/^~~.+~~\W*$/.test(plain)) return "dropped";
  const word = plain.match(LEADING) ?? plain.match(CLOSING) ?? plain.match(NOTED);
  if (word) return word[1].toLowerCase() === "dropped" ? "dropped" : "done";
  if (/[✅✓✔]/.test(plain)) return "done";
  return "open";
}

const HEADING = /^#{1,6}\s+(.*)$/;
const CHECKBOX = /^\s*(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s*(.*)$/;
const NUMBERED = /^ {0,3}\d+[.)]\s+(.*)$/;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s/;

// Counts a plan's checklist: every `- [ ]` / `- [x]` box, plus the numbered items under
// a heading that says acceptance or checklist, read as done or dropped by their words.
export function planProgress(markdown) {
  const items = [];
  let section = "", fenced = false, current = null;
  for (const line of String(markdown ?? "").split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) { fenced = !fenced; current = null; continue; }
    if (fenced) continue;
    const heading = line.match(HEADING);
    if (heading) { section = heading[1]; current = null; continue; }
    if (!line.trim()) { current = null; continue; }
    const box = line.match(CHECKBOX);
    if (box) {
      const done = box[1] !== " ";
      current = { text: box[2], box: true, done };
      items.push(current);
      continue;
    }
    const numbered = /acceptance|checklist/i.test(section) ? line.match(NUMBERED) : null;
    if (numbered) {
      current = { text: numbered[1] };
      items.push(current);
      continue;
    }
    // A wrapped item's next line still belongs to it; a nested list doesn't.
    if (current && !LIST_ITEM.test(line)) current.text += " " + line.trim();
    else current = null;
  }
  const progress = { done: 0, dropped: 0, total: items.length };
  for (const item of items) {
    const status = itemStatus(item.text);
    if (status === "dropped") progress.dropped++;
    else if (item.box ? item.done : status === "done") progress.done++;
  }
  return progress;
}

// The progress line's words, or null for a plan with no checklist.
export function progressText({ done, dropped, total }) {
  if (!total) return null;
  const counted = total - dropped;
  return `${done} of ${counted} done${dropped ? `, ${dropped} dropped` : ""}`;
}
