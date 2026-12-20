// What the sidebar's Inbox says: the questions on an HQ session's board. No host calls, so Node
// tests it directly; inbox.js reads the files and draws.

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

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function shortDay(at, now) {
  const d = new Date(at), today = new Date(now), hour = d.getHours();
  if (d.toDateString() === today.toDateString()) return `${hour % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}${hour < 12 ? "am" : "pm"}`;
  const days = Math.round((new Date(today).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
  return days < 7 ? DAYS[d.getDay()] : `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}
