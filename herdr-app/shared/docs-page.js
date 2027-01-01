// What tc-docs and tc-side's Inbox section agree on.

// Where the Docs page's docs are, under the home folder: each task's own folder in `~/docs`, then
// where Claude Code's plan mode writes, the stills of this window, then this repo's. Each is read with the folders right
// inside it, and no deeper, since what is below those is pictures and scratch files.
export const STILLS_FOLDER = ".local/state/herdr-stills";
export const DOC_FOLDERS = ["docs", ".claude/plans", STILLS_FOLDER, "Developer/dotfiles/docs"];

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

// The doc behind the fixed Today button. bin/today.mjs rewrites it throughout the day.
export const TODAY = "~/docs/today/plan.md",
  ROADMAP = "~/docs/roadmap/plan.md"; // What HQ plans past today, for those who keep one.
export const isToday = ({ key }) => key === TODAY;
// The one doc with every still of the window you comment on (stills.js). It isn't in ~/docs, which is backed up off this PC.
export const STILLS = `~/${STILLS_FOLDER}/stills.md`;
export const isStills = ({ key }) => key === STILLS;
// A day before it, as `activity today --day` writes it to be opened, or any days as one, as `activity recap --page` does.
export const isRange = ({ key }) => /^~\/\.local\/state\/today\/[\d-]{10}--[\d-]{10}\.md$/.test(key),
  isEarlierDay = (doc) => /^~\/\.local\/state\/today\/\d{4}-\d\d-\d\d\.md$/.test(doc.key) || isRange(doc);

// Herdr's shared state under this key lists the docs that need the person, newest first, as
// { path, title, ask, why, at, asked, points }, where `asked` is when it asked, `why` is why they have it and `points` start its summary. The Docs part in the sidebar keeps it current.
export const NEEDS_DOCS = "tc.docs.needs";
// Those worth a read in a quiet moment, best first, as { path, title, says, minutes, pictures, why, at, points }, where `says`
// is why it's worth it and `pictures` how many it has. None of them needs anyone (tc-docs/reads.js).
export const READS = "tc.docs.reads";
// Every doc the page lists, newest first, as { path, title, at, says }, for the search over the whole window and for links to them (link-says.js). `says`
// is how one stands by its verdict, if it has one, while it isn't in the first of those.
export const DOC_LIST = "tc.docs.list";
// Under this one `told` (tell.js) has every word of those docs, as the `Words` of words.js with each by its path, for whoever searches them. It's only in
// memory, on this computer: what docs say is never written down or logged by it.
// Search and Docs can reload in either order. Older searches only understand arrays.
export const DOC_WORDS = "tc.docs.words.packed";
// Whether a doc that was in the first of those was dealt with. One that was deleted or moved has left both.
export const isDealtWith = (path, needs, list) =>
  !(needs ?? []).some((doc) => doc.path === path) && (list ?? []).some((doc) => doc.path === path);
// The one doc of each session running now, for its card and the Docs list: { address, path, title, at, says } each, whatever the file is called, where `says`
// is where the work stands and `at` when it was saved, with `settled` on one whose verdict leaves nothing for you.
export const PLANS = "tc.docs.plans";

// And under this one, what those docs ask, for the sidebar to answer: { key, path, title, at, asked,
// needs, whole, to, questions }. `needs` is false for one just answered, `whole` says every choice in
// it could be read, `to` is { address, name } of the session that asked, with no address once it
// has closed, and each question is { key, id, title, options: [{ letter, label, why, recommended }] }, with `alone` on one
// that needs its own answer (questions.js).
export const DOC_QUESTIONS = "tc.docs.questions";

// A doc that needs the person is asking now if it asked today or yesterday: yesterday's is
// often read the next morning, and one older has been seen and left. The Docs page lists the
// older ones under "Still waiting", and the sidebar leaves them to it. `at` is when it asked, and not when it was last
// saved, or an agent's small edit would bring back what was left (askedAt in doc-answers.js).
export function asksNow(at, now = Date.now()) {
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  return at >= yesterday.setHours(0, 0, 0, 0);
}
// The same for one from the two lists above.
export const asksStill = (/** @type {{ asked?: number, at: number }} */ { asked, at }) => asksNow(asked ?? at);
