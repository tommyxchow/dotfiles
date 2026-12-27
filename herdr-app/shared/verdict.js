// A doc's verdict, the line under its title that says whether it needs you. Docs reads it (tc-docs/docs.js), and so does the
// script that takes an answered question out of a doc (plugins/tc/skills/hq/record.mjs). No host calls, so Node tests it directly.

import { capital } from "./decision.js";

// What a verdict asks for, or null when it asks nothing. The ask can come second, like "done; needs you for
// one test", "good, with two picks that need you" or "live, but question 3 needs you". A part that says nothing
// needs you, or that something shows what does, like "Home shows who needs you", isn't an ask. A doc wrongly on your list is
// a click to clear and one wrongly off it is never seen, so anything else counts. Its words are what's asked, or the
// whole verdict where taking "needs you" out would break the sentence or leave two asks reading the same.
const ASK = /\bneeds? (?:(?:you|tommy)\b(?!'s|’s)[:;,.]?\s*|(?=your\b|tommy['’]s\b))/gi;
const PART = /[;:.,()–]\s+|\s*—\s*|\s(?:and|but|so|though|yet)\s+/g,
  LEAD = /^(?:(?:and|but|so|though|yet|it|this|still|also|now|then|only|just|which|that|what)\s+)+/i,
  AFTER = /^(?:$|(?:before|by|for|to|on|in|at|with)\b)/i;
const NOT_ASKED =
  /\b(?:no|not|none|nothing|nobody|never|neither|nor|without|\w+n['’]t|who|whoever|where|how|any\w*|every\w*|says?)\b|\w\W+what(?:ever)?\b/i;
function askIn(s) {
  for (const m of s.matchAll(ASK)) {
    const before = s.slice(0, m.index),
      part = before.slice([...before.matchAll(PART)].reduce((_, cut) => cut.index + cut[0].length, 0));
    if (NOT_ASKED.test(part)) continue;
    const what = part
        .trimStart()
        .replace(LEAD, "")
        .replace(/\s+(?:that|which)\s*$/i, " "),
      rest = s.slice(m.index + m[0].length).trim();
    const apart = what.trim() ? AFTER.test(rest) && !/\b(?:it|this|they)\s*$/i.test(what) : rest || !before.trim();
    return apart ? `${what}${rest}`.trim() : s;
  }
  return null;
}

// "needs you: pick one" is a needs verdict that says "Pick one".
function parseVerdict(raw) {
  // Bold around its first words, or around the whole line, isn't part of what it says.
  let s = raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\*\*(.+?)\*\*/, "$1");
  if ((s.match(/\*\*/g)?.length ?? 0) % 2) s = s.replace(/\*\*(?!.*\*\*)/, "");
  const ask = askIn(s);
  // A worker's says who it's with at its end, "needs you: pick one: with HQ", which is no part of what it asks.
  if (ask !== null)
    return { kind: "needs", label: "Needs you", text: capital(ask.replace(/(\S)\s*[:;,.]\s*with HQ\.?$/i, "$1")) };
  const word = /^(good|done|fixed|shipped|applied|adopt|paused)\b(?:\s*([:;,.])\s*|$)?(.*)$/i.exec(s);
  if (!word) return { kind: "other", label: "Verdict", text: capital(s) };
  const alone = Boolean(word[2]) || !word[3];
  return {
    kind: word[1].toLowerCase() === "paused" ? "paused" : "good",
    label: capital(word[1].toLowerCase()),
    text: capital(alone ? word[3] : s),
  };
}

// One that asks only by number, like "41 and 42" or "answer question 41".
export const BARE_ASK = /^(?:(?:please )?answer )?(?:questions? )?\d+(?:(?:,? (?:and|or) |, ?| to |-|–)\d+)*\.?$/i;

// What a session writes over a doc's first section for the line at its top: why you have it, and what changed in it since.
// And what's in it for a quiet moment, which only the Inbox's "Reads" says (reads.js).
export const SAYS = /^\*\*(why you have this|what changed|worth a read)(?::\*\*|\*\*:)\s+(\S.*)$/i;
// Where a paragraph ends: at an empty line, or at one that starts something else, so a list or a heading right under it stays in the page.
// A line that starts with any number but 1 is a sentence that wrapped there, as Markdown has it.
const ENDS = /^\s*(?:$|#{1,6}\s|(?:[-*+]|1[.)])\s|>|\||`{3}|~{3})/;
export const paragraphEnd = (lines, i) => {
  let end = i + 1;
  while (end < lines.length && !ENDS.test(lines[end]) && !SAYS.test(lines[end])) end++;
  return end;
};

// The verdict sits under the title, so a later line that starts with the word is prose.
const VERDICT_WITHIN = 12;

// The verdict that starts on line `i`, as { verdict, end }: what it says, and the line after its last. Null for any other line.
export function verdictAt(lines, i) {
  const v = i < VERDICT_WITHIN && /^\**verdict:?\**:?\s*(.*)$/i.exec(lines[i]);
  if (!v || !/^\**verdict\**:/i.test(lines[i].replace(/:\**/, ":"))) return null;
  const end = paragraphEnd(lines, i);
  return { verdict: parseVerdict([v[1], ...lines.slice(i + 1, end)].join(" ")), end };
}
