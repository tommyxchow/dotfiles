// What the sidebar's Inbox and Finished sections say: the questions on an HQ session's
// board, and the sessions that ended, with their last words. No host calls, so Node tests it
// directly; inbox.js and sections.js read the files and draw.

const plain = (s) => s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/`([^`]+)`/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1").trim();
const sentence = (s) => /^.*?[.!?](?=\s|$)/.exec(s)?.[0] ?? s;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// The bracketed part that holds the pick, with any brackets inside it: where it starts, and its words.
function optionsIn(says) {
  for (let i = says.indexOf("("); i >= 0; i = says.indexOf("(", i + 1)) {
    let depth = 0, end = i;
    do { if (says[end] === "(") depth++; else if (says[end] === ")") depth--; end++; } while (depth && end < says.length);
    const words = says.slice(i + 1, end - 1);
    if (!depth && /\bpick\b/.test(words)) return { at: i, words };
  }
  return null;
}

// "a, pick: yes / b: no", "pick a: yes" and "a: yes / b: no; pick a" all read "a, yes".
function pickOf(words) {
  const parts = words.split(/ \/ |;/).map((part) => part.trim());
  for (const part of parts) {
    const [, letter, says] = /\b([a-z]), pick(?:: *(.*))?$/.exec(part) ?? /\bpick ([a-z])\b(?:: *(.*))?$/.exec(part) ?? [];
    if (!letter) continue;
    const own = says || parts.map((p) => /^([a-z]): *(.*)$/.exec(p)).find((p) => p?.[1] === letter)?.[2];
    return own ? `${letter}, ${own}` : letter;
  }
  return null;
}

// Every choice in the brackets, in letter order. They split only before a letter, so one whose own
// words hold " / " stays whole. What follows a ";" is a remark, not the choice.
function choicesOf(words, pick) {
  const found = new Map();
  for (const part of words.split(/(?: \/ |, |;\s*)(?=(?:pick )?[a-z](?:, pick)?\s*(?::|$|;| \/ |, pick\b))/)) {
    const [, letter, says] = /^([a-z])(?:, pick)?\s*(?::\s*(.*))?$/.exec(part.trim()) ?? /^pick ([a-z])\s*(?::\s*(.*))?$/.exec(part.trim()) ?? [];
    if (letter && !found.get(letter)?.label) found.set(letter, { letter, label: plain((says ?? "").split(";")[0]), why: "", recommended: letter === pick });
  }
  return [...found.values()].sort((a, b) => a.letter.localeCompare(b.letter));
}

// One line each in the board's "## Needs you" section, like
// "- 10. nav-menu: menu look (a, pick: one list / b: two lists). See ~/.claude/plans/menu.md".
// A line with no number isn't waiting on an answer.
const needsYou = (board) => (/^## Needs you\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec((board ?? "").replace(/\r/g, ""))?.[1] ?? "").split("\n");
// The number can be bold, as chat writes it.
const QUESTION = /^- (?:\*\*(\d+)\.\*\*|(\d+)\.) ([^:\s]+): (.+)$/;

// Whether a numbered line there isn't in that shape, so a question may be missing from the list.
export const unreadable = (board) => needsYou(board).some((line) => /^\s*[-*] \**\d+\**[.)]/.test(line) && !QUESTION.test(line));

export function questionsOn(board, home) {
  return needsYou(board).map((line) => {
    const [, bold, bare, who, says] = QUESTION.exec(line) ?? [], number = bold ?? bare;
    if (!number) return null;
    const options = optionsIn(says), pick = options && pickOf(options.words), doc = /~(\/[^`;()]*?\.md)\b/.exec(says)?.[1];
    // A file it names reads by its name alone, as a path would take both lines.
    const text = plain(options ? says.slice(0, options.at) : sentence(says)).replace(/~\/[^;()]*?([^/;()]+\.md)\b/g, "$1").replace(/\.$/, "");
    return { number, who, text: capital(text), pick: pick && plain(`${number}${pick}`), options: pick ? choicesOf(options.words, pick[0]) : [], doc: doc ? home + doc : null };
  }).filter(Boolean).sort((a, b) => a.number - b.number);
}

// The reports HQ saves as a worker ends, "<name>-<date>-<time>.md", newest first.
export const archived = (files) => files.map((file) => {
  const [, name, y, mo, d, h, mi, s] = /^(.+)-(\d{4})-(\d\d)-(\d\d)-(\d\d)(\d\d)(\d\d)\.md$/.exec(file) ?? [];
  return name ? { name, at: new Date(y, mo - 1, d, h, mi, s).getTime(), file } : null;
}).filter(Boolean).sort((a, b) => b.at - a.at);

export function outcome(report) {
  const line = report.split(/\r?\n/).find((l) => l.trim());
  return line ? sentence(plain(line)) : null;
}

// A program can drop out of Herdr's list for a moment, so a session counts as ended once two
// looks in a row (sections.js, every 5 seconds) miss it.
const GONE_MS = 10_000;
// The last-seen time is kept to the minute, the finest a row shows, to spare the store a write
// at every look.
const SEEN_MS = 60_000;
// A week, so Monday still shows Friday's and a weekday names one day.
const KEEP_MS = 7 * 86400000;
// About what ends on a usual day here: the median over twelve days of December 2026 was 7 to 8.
export const SHOWN = 8;
// More than are shown, since some read the same as another or as a saved report.
const STORED = 3 * SHOWN;

const BUSY = ["working", "blocked"];

// Takes what was known, { live: { address: { name, say, status, worked, seen } }, ended }, and
// the terminals now, and gives the same back with the sessions that ended moved over, each with
// `cut` when it wasn't seen to finish: "working" or "blocked" if that's how it was left,
// "unseen" if it ended while Herdr was closed. `missing` holds since when each
// one is gone, and `read` gives a terminal's { name, say, status } as a row shows them. It gives
// back the same object when nothing changed.
export function endedSessions(known, terminals, now, missing, read) {
  if (!terminals.length) return known; // Herdr is still starting.
  const live = { ...known.live }, ended = [];
  let changed = false;
  const here = new Set();
  for (const k of terminals) {
    if (k.state !== "live" || !k.program?.agent || k.address.includes("/")) continue;
    here.add(k.address);
    missing.delete(k.address);
    const was = live[k.address], { name, say, status = null } = read(k);
    const is = { name: name || was?.name || k.program.name, say: say || was?.say || null, status, worked: Boolean(was?.worked || say || status === "waiting" || BUSY.includes(status)) };
    if (was && was.name === is.name && was.say === is.say && was.status === status && was.worked === is.worked && now - was.seen < SEEN_MS) continue;
    live[k.address] = { ...is, seen: now };
    changed = true;
  }
  for (const [address, was] of Object.entries(live)) {
    if (here.has(address)) continue;
    if (!missing.has(address)) missing.set(address, now);
    if (now - missing.get(address) < GONE_MS) continue;
    // Gone since before this run started: all that's known is that it ended after it was last
    // seen (`at`) and by the time it was missed (`by`).
    const since = missing.get(address), unseen = since - was.seen > 2 * SEEN_MS, cut = BUSY.includes(was.status) && (unseen ? "unseen" : was.status);
    if (was.worked) ended.push({ address, name: was.name, say: was.say, at: unseen ? was.seen : since, ...(unseen && { by: since }), ...(cut && { cut }) });
    missing.delete(address);
    delete live[address];
    changed = true;
  }
  if (!changed) return known;
  return { live, ended: [...ended, ...known.ended].filter((e) => now - e.at < KEEP_MS).slice(0, STORED) };
}

// The newest few of both, each session once: a saved report says more than a last status, and
// two rows that would read the same are one.
export function finishedList(reports, ended, now) {
  // HQ saves the report as it ends the worker, so the two times are minutes apart at most.
  const near = 5 * 60000;
  const same = (report, e) => report.name === e.name && report.at > e.at - near && report.at < (e.by ?? e.at) + near;
  return [...reports, ...ended.filter((e) => !reports.some((r) => same(r, e)))]
    .filter((f) => now - f.at < KEEP_MS).sort((a, b) => b.at - a.at)
    .filter((f, i, all) => all.findIndex((g) => g.name === f.name && g.say === f.say) === i).slice(0, SHOWN);
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function shortDay(at, now) {
  const d = new Date(at), today = new Date(now), hour = d.getHours();
  if (d.toDateString() === today.toDateString()) return `${hour % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}${hour < 12 ? "am" : "pm"}`;
  const days = Math.round((new Date(today).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
  return days < 7 ? DAYS[d.getDay()] : `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}
