// What an entry's card says, out of a report written for another reader: what happened in a few words and what that means for
// you. A closing message says all of it in full, with commits, paths and what CI did in between, and the
// whole of it is a click away, so what's left out here is never lost. Calls nothing of Herdr's, so Node can test it.

import { createHash } from "crypto";
import { fewOf } from "./format.js";
import { capital, shownTitle } from "./decision.js";
import { together } from "./carry-on.js";
import { panelIn } from "./panel-in.js";
import { forFont } from "./lines.js";
import { plain } from "./markdown.js";
import { fitting, lengthsOf } from "./short-title.js";

// A title past this is over a line and a half of a card, and says its news in its first part. One that starts to be a part
// has at least this many letters, so "Home, and" isn't one.
const LONG = 60,
  PART = 18;
// As many points as a glance takes in, and sentences where there's no list.
const POINTS = 3,
  SENTENCES = 2;
// How many letters fit on the three lines of a sentence on the narrowest card.
const SENTENCE = 140;

// How the work got there rather than what it is: commits, pushes, CI, installs, branches, and where a picture or plan is.
const HOW =
  /\bCI\b|\bcommit(?:s|ted)?\b|\bpush(?:ed|es|ing)?\b|\binstall(?:s|ed|er)?\b|\bbranch(?:es)?\b|\brebased?\b|\bworktree\b|\bmerged?\b|\b(?:on|to|into|with|from|of) main\b|\b(?=[0-9a-f]*\d)[0-9a-f]{7,40}\b|[A-Za-z]:[\\/]|(?:^|\s)~?\/[\w.-]+\/|\bgit \w|\b(?:no|any) (?:mod )?(?:errors|warnings)\b|\bred run\b|\bmain is (?:green|red)\b|\bnothing(?:'s| is| was)? (?:else )?left to\b|\breverting\b|\bgoes? red\b|\b(?:passed|passes|ran|green) on (?:both )?(?:macOS|Windows|the Mac)\b|\bWindows had already\b|\bmy (?:last|full|earlier) (?:close|report)\b|\b(?:your|HQ's) go\b|\bfor HQ\b|\bHQ (?:to|reads|brings|has)\b|^(?:it's|they're|both are|all of it is) (?:now )?live\b|^look (?:at|first)\b|^the (?:best )?(?:picture|doc|plan)\b/i;
export const isHow = (words) => HOW.test(words);
// What a builder adds for whoever checks the work: what was tried and what wasn't, and which calls can still be turned down.
const CHECKED =
  /^(?:I|I'm|I've|I'll|Nobody|My|No test)\b|\bprivate window\b|\bveto\b|\breal (?:mouse|window)\b|\buntried\b|\b(?:on|for) a (?:real )?Mac\b|\bis live\b/i;
// That it was checked, and what that found on the way. In a list of what changed that's no news. As a sentence it can be why something isn't live.
const FOUND =
  /^(?:and |but |so )?(?:(?:the|a|an|its|my|both|all|every|each|one|two|\d+|new|final|last|fresh|local|independent|code) )*(?:reviews?|reviewers?|critics?|tests?|checks?)\b(?: of [\w' -]{1,30}?)? (?:(?:has|have|now|also|then|still|again|all) )*(?:caught|found|raised|came|named|confirmed|pass(?:es|ed)?|failed|ran|runs?|covers?|makes?|made|compares?|says?|said|(?:is|are|was|were) (?:green|clean|done|fixed|run))\b/i;
const isAside = (words) => isHow(words) || CHECKED.test(words);

// The words a line of Markdown shows, without a commit or a link in brackets after what it's about. What's between two of those is
// never optional, and a commit ends where its digits do, or a few full ids in a row could be split so many ways that Herdr stops on them.
const PROOF = "(?:\\[[^\\]]{0,200}\\]\\([^)]{0,300}\\)|`?[0-9a-f]{7,40}(?![0-9a-f])`?)",
  PROOFS = new RegExp(` ?\\(${PROOF}(?:(?:,? and |, ?| )${PROOF})*\\)`, "g");
const said = (text) =>
  plain(
    text
      .replace(/\s+/g, " ")
      .replace(/!\[[^\]]{0,200}\]\([^)]{0,300}\)/g, "")
      .replace(PROOFS, ""),
  )
    .replace(/ {2,}/g, " ")
    .trim();
// A sentence ends at a mark before a capital or a digit, so "e.g. this" and "v2.1" don't end one.
// Nor does the one after a question's number, as in "41. Where does it go?"
export const sentences = (words) =>
  words.split(/(?<=[.!?]["'”’)\]]?)(?<!(?:^|[\s"“(])\d+\.)\s+(?=["'“‘(]?[\p{Lu}\p{N}])/u).filter(Boolean);
const bare = (words) => words.replace(/(?<![.:;,])[.:;,]+$/, "");

// The parts of a long first sentence that each say something: "The arrows turn with what they open, and it's live".
const JOINTS =
  /(?:[:;]\s+|,\s+(?=(?:and|so|but|while|with|where|which|in|as|since|because|pushed|installed|rebased)\s))/;
const parts = (sentence) => {
  const out = [];
  for (const part of sentence.split(JOINTS))
    if (out.length && out[0].length < PART) out[0] += `, ${part}`;
    else out.push(part);
  return out;
};
const joined = (part) => capital(part.replace(/^(?:and|so|but|while|with|where)\s+/i, ""));
// Its icon says it's live, so where that is, and on which commit, goes. So does the path of what's ready to read.
const LIVE = /\b(is|are) (?:now )?(?:live|on main)\b(?: (?:on|in|and|for|at|to)\b.*)?$/i,
  WHERE = /\s+(?:for|at|in|as|on|to)\s+(?:(?:[A-Za-z]:[\\/]|~?\/)\S.*|[0-9a-f]{7,40}\b)$/i;
const short = (part) => {
  const words = bare(bare(part).replace(LIVE, "$1 live")),
    cut = bare(words.replace(WHERE, ""));
  return says(cut) ? cut : words;
};
// A commit's subject without its kind, "fix(tabs): closing Changes waits" as "Closing Changes waits". One GitHub cut short ends at
// its last whole thought, where it has one.
export const subject = (change) => {
  const words = capital(change.replace(/^[a-z]+(?:\([^)]+\))?!?: /, "")),
    end = words.endsWith("…") ? words.search(/[,;:] [^,;:]*$/) : -1;
  return end >= PART ? words.slice(0, end) : words;
};
// A path that has to stay in a sentence is only its file and the folder that's in.
const PATH = /(?<![\w:/\\.-])(?:[A-Za-z]:|~)?[\\/](?:[^\s\\/]+[\\/])+(?=[^\s\\/]+[\\/][^\s\\/]+)/g,
  hasPath = (words) => words.search(PATH) >= 0;

// A part that only points back, or that lost its end with a path, is no headline.
const POINTS_BACK = /^(?:so (?:is|are)|it|they|this|that|nothing|i haven't)\b/i,
  says = (part) => part.split(" ").length > 2 && !/(?<!\bwh\w+ (?:they|it|you) )\b(?:is|are|in|at|to)$/i.test(part);
// How much news a closing message leads with: 2 for what changed, 1 for only that some work is done, committed or live, and 0 for
// how CI went or that nothing is left. A session's last message is often one of those, and what it built is in the one before.
const WORK =
  /^(?:and |so )?(?:(?:the|this|that|my|your|both|all|of) )*(?:[\w-]+ ){0,2}[\w-]+(?: \([^)]*\))? (?:is|are|were) (?:done|finished|built|ready|complete|fixed)\b|^(?:(?:the|my|your|both|all|of|this) )*(?:\w+ )?(?:fix(?:es)?|changes?|edits?|picks?|commits?|rules?|pieces?|findings?|items?|\d+)(?: \w+)?(?: \([^)]*\))? (?:is|are|were)\b|^(?:installed|live|tested|pushed|rebased)\b/i;
const NEWS_KEPT = 1000,
  news = new Map(); // The log is read again at each change, and says the same.
// An opening with nothing in it at all, like "I haven't pushed" or "I'm reverting nothing".
const EMPTY = /^(?:I (?:haven't|didn't)|I'm (?:not |\w+ing nothing))\b/i;
export function newsIn(title) {
  if (!news.has(title)) {
    if (news.size >= NEWS_KEPT) news.clear();
    news.set(title, weigh(title));
  }
  return news.get(title);
}
function weigh(title) {
  const [first = ""] = sentences(said(title));
  if (/^(?:CI|main|nothing)\b/i.test(first)) return 0;
  return parts(bare(first))
    .map(short)
    .some((part) => !isHow(part) && !WORK.test(part) && !POINTS_BACK.test(joined(part)))
    ? 2
    : 1;
}
// Whether a message only says how work already told of went: its CI, which has a row of its own where it failed, or that it's
// done, pushed or live. Anything that's wrong or still open is news, and so is what `more` it says of the work, so every
// sentence has to be only that. In doubt it's news: a dull row costs less than one that hides something.
const WENT =
    /\b(?:committed|pushed|installed|rebased|live|green|(?:on|to) (?:\w+ )?main)\b|^nothing (?:(?:is|was|else|more) )*(?:left|to do|to run|running)\b/i,
  WRONG =
    /\b(?:fail\w*|broken?|red|wrong|blank|missing|crash\w*|stuck|slow\w*|flaky|los[et]\w*|errors?|timed out|never|but|though|however|need\w*|not|can't|cannot|key|except|only|until|unless|revert(?:ed|ing|s)?\b(?! nothing)|rolled back|undone|wait\w*|open|blocked|untested|half|partly|skipped|\w+n't)\b/i;
const TROUBLE =
  /\b(?:fail\w*|broken?|crash\w*|stuck|slow|never|timed out|(?:is|are) needed|needs?|(?:is|are|do|does)n't work\w*|(?:open|waiting|waits?) (?:for|on) you\w*|revert(?:ed|ing|s)?\b(?! nothing)|rolled back)\b/i;
// What work can be said to be with nothing left to tell, and where. Any other end of "the fix is ..." is news.
const OVER =
  /\b(?:is|are|were)\b(?!(?: (?:now|all|both|already|also))* (?:done|finished|built|written|ready|complete|fixed|live|green|committed|pushed|installed|rebased|merged|on main|in (?:place|the worktree)|left)\b)/i;
export function isStatus(title, more = "") {
  const [first = "", ...rest] = sentences(said(title)),
    isDone = (part) => WORK.test(part) && !OVER.test(part),
    isOnly = (part) => !OVER.test(part) && (WORK.test(part) || WENT.test(part) || POINTS_BACK.test(joined(part)));
  // One about its CI goes on to tell the whole close again, so only what it says first can be news, or what it adds to that.
  if (/^CI (?:is (?:still )?(?:green|running)|has passed|passed|came|went)\b/.test(first))
    return (
      !WRONG.test(title) &&
      !TROUBLE.test(sentences(said(more))[0] ?? "") &&
      bare(first)
        .split(/,? (?:and|so) (?=(?:the|a|an|this|that|it|\w+s) (?:[\w-]+ ){0,3}(?:is|are) )/i)
        .slice(1)
        .every((part) => !OVER.test(part))
    );
  return (
    !WRONG.test(`${title} ${more}`) &&
    parts(bare(first)).map(short).every(isOnly) &&
    [...rest, more].filter(Boolean).every((one) => parts(bare(one)).every((part) => isHow(part) || isDone(part)))
  );
}
// The headline and what's left of its sentence, as a sentence of its own. The first part that says what happened leads, since "CI passed for 1a2b3c4,
// so the speed work is finished" is about the speed work. Where none does, the commit says it, as on Home.
export function headline(sentence, change = "") {
  const whole = short(sentence);
  if (whole.length <= LONG && !isHow(whole) && !JOINTS.test(whole)) return { title: whole, rest: "" };
  const all = parts(bare(sentence)).map(short),
    at = all.findIndex(
      (part, i) =>
        !isHow(part) &&
        (!i || /^(?:and|so|but)\s|^(?!(?:while|with|where|which|in|as|since|because|pushed|installed)\s)/i.test(part)),
    );
  if (at < 0 || !says(all[at]) || (at && change && POINTS_BACK.test(joined(all[at]))))
    return { title: change ? subject(change) : says(all[0]) ? all[0] : bare(sentence), rest: "" };
  if (whole.length <= LONG && !at) return { title: isHow(whole) ? all[0] : whole, rest: "" };
  const rest = joined(
    all
      .slice(at + 1)
      .filter((part) => !isAside(part))
      .join(", "),
  );
  return { title: at ? joined(all[at]) : all[0], rest: rest.split(" ").length > 2 ? rest : "" };
}

// A report as its paragraphs and lists in order, each with the heading it's under, up to its line of checks.
const CHECKS = /^\W*Checks\W*:/;
// Only an explicit note from the author counts. In particular, a list of tests that ran says nothing about what didn't.
const GAP =
  /^(?:still |what(?:'s|’s| remains) (?:still )?)?(?:unproven|unverified|untested|what nobody checked|not (?:proven|verified|tested|checked|tried))(?: or left alone)?(?:\s*[:.]\s*|$)(.*)$/i;
const GAP_END = /\b(?:remains?|is|are) (?:still )?(?:unverified|unproven|untested)\.?$/i;
const HEADING = /^(?:#{1,6}\s+(.+)|\*\*([^*]+)\*\*:?)$/,
  ITEM = /^(?:[-*+]|\d+[.)])\s+(.+)$/;
function blocks(markdown) {
  const out = [];
  let unproven,
    belowGap = false,
    checks = false;
  let under = "",
    open = null;
  let fence = "";
  for (const line of markdown.replace(/\r/g, "").split("\n")) {
    const words = line.trim(),
      item = /^\s{2,}/.test(line) ? null : ITEM.exec(words),
      [, mark = ""] = /^(`{3,}|~{3,})[^`]*$/.exec(words) ?? [];
    // Code says nothing at a glance. A block of it that never closes runs to the end.
    if (fence || mark) {
      if (!fence) {
        fence = mark;
        if (!open?.items) open = null;
      } else if (mark.startsWith(fence)) fence = "";
      continue;
    }
    if (CHECKS.test(words)) {
      checks = true;
      belowGap = false;
    }
    if (!words) {
      if (open && !open.items) open = null;
      continue;
    }
    const heading = HEADING.exec(words);
    if (heading) belowGap = false;
    if (belowGap || /unproven|unverified|untested|nobody checked|not /i.test(words)) {
      const line = said(item?.[1] ?? heading?.[1] ?? words).replace(/^Checks:\s*/, ""),
        gap = belowGap ? line : GAP.exec(line)?.[1];
      if (gap !== undefined) {
        belowGap = belowGap || !gap;
        if (gap) unproven ??= sentences(gap)[0];
        open = null;
        continue;
      }
      if (checks && !unproven) {
        for (const sentence of sentences(line)) {
          // A platform like macOS can start a new sentence with a lowercase letter.
          const last = sentence.split(/(?<=[.!?;])\s+/).at(-1);
          unproven = GAP.exec(sentence)?.[1];
          if (!unproven && CHECKS.test(words) && GAP_END.test(last) && !/^nothing\b/i.test(last)) unproven = last;
          if (unproven) break;
        }
      }
    }
    if (checks) continue;
    // Bold words are a heading only on a line of their own, and first of all they're the news itself.
    if (heading && (heading[1] || (out.length && !open?.text))) {
      under = said(heading[1] ?? heading[2]);
      open = null;
      continue;
    }
    if (/^(?:\||>|-{3,}$|!\[)/.test(words)) {
      open = null;
      continue;
    }
    if (item) {
      // A line that ends in a colon right over a list is its heading.
      if (!open?.items) {
        const over = out.at(-1),
          names = over?.text?.endsWith(":") && !over.first ? said(over.text) : "";
        out.push((open = { under: names || under, items: [] }));
      }
      open.items.push(item[1]);
    } else if (open?.items && /^\s{2,}/.test(line)) {
      // A wrapped sentence belongs to its opening, a nested list doesn't.
      if (!ITEM.test(words)) open.items[open.items.length - 1] += ` ${words}`;
    } else if (open?.text) open.text += ` ${words}`;
    else out.push((open = { under, text: words, first: !out.length }));
  }
  return { all: out, unproven };
}
// What a report has for whoever builds or reviews next. Its lists aren't what the work means for you.
const ASIDE =
  /built this way|turned down|left alone|\bnext\b|still |\bopen\b|not (?:proven|checked|fixed|tried)|unproven|\bcode\b|word(?:s|ing)|mobbin|\bhq\b|lands?\b|review|commits?|picture|options?|question|check|principle|source|leftover|files?\b|for whoever|read first/i;

// Words that end at a whole thought where they'd run past `most` letters, so nothing on a card stops halfway through one. A start
// like "When it opens," is no thought yet.
const quoting = (words) => words.split('"').length % 2 === 0; // A quote that has begun and not ended.
const OPENER = /^(?:when|if|with|after|before|from|while|once|to|in|on|at|for|since|because)\b/i;
export function whole(words, most) {
  if (words.length <= most) return words;
  const ends = [...words.matchAll(/[,;:]\s|\s\(|\s[-–—]\s/g)]
    .map(({ index }) => index)
    .filter((at) => at >= 24 && at <= most && !OPENER.test(words) && !quoting(words.slice(0, at)));
  return ends.length ? words.slice(0, ends.at(-1)) : words;
}

const unfinished = (words) =>
  quoting(words) || /(?:…|\.{3}|[:,;]|\b(?:when|if|while|because|unless|and|but|with|the|to))$/i.test(words);

// "**Section arrows** turn from right to down" as what it's about and what it says of it. A bold sentence stands by itself.
function point(item) {
  // What's right against the bold is the end of its last word, as in "**Home**'s cards".
  const [, bold = "", end = "", after = ""] = /^\*\*(.+?)\*\*(['’\p{L}\p{N}]*)(.*)$/su.exec(item) ?? [],
    lead = said(bold + end),
    rest = said(bold ? after : item).replace(/^[:.]\s*/, "");
  if (/^[a-z]?\.?$/.test(lead) && bold) return null; // A choice behind its letter.
  const [first = ""] = sentences(rest);
  if (FOUND.test(`${bare(lead)} ${first}`.trim())) return null;
  if (/[.!?]$/.test(lead) && lead.split(" ").length > 2) {
    if (isHow(lead) || FOUND.test(lead)) return null;
    // "It says the same as before" says nothing by itself, so it has what comes after it too, or isn't there.
    if (!POINTS_BACK.test(lead)) return { lead: bare(lead), words: "" };
    return !first || isAside(first) || FOUND.test(first) || unfinished(first) ? null : { lead, words: bare(first) };
  }
  if (!first || isHow(lead) || isAside(first) || FOUND.test(first) || unfinished(first)) return null;
  return {
    lead: /^[:.]/.test(after) || /[:.]$/.test(lead) ? `${bare(lead)}:` : lead,
    words: bare(first),
  };
}

// A single sentence has no title over it to explain "it", and no room for a list of checks.
// Read from the original words: a headline may already have lost the condition at its end.
export function shippedWords(markdown, { request = false } = {}) {
  if (!markdown) return "";
  for (const block of blocks(markdown).all) {
    if (ASIDE.test(block.under)) continue;
    for (const line of block.items ?? [block.text]) {
      // The second sentence of a review bullet describes the finding, not a separate change.
      const parts = sentences(said(line));
      if (block.items && (FOUND.test(parts[0]) || /^(?:checks?|tests?|reviews?):/i.test(parts[0]))) continue;
      for (const sentence of parts) {
        if (
          // "I" and "my" in the request are the reader's words, not the builder reporting back.
          (request ? sentence.includes(" ") && !isHow(sentence) : says(sentence) && !isAside(sentence)) &&
          !FOUND.test(sentence) &&
          !POINTS_BACK.test(sentence) &&
          !WORK.test(sentence) &&
          !unfinished(sentence) &&
          !/^[a-z]+(?:\([^)]*\))?!?:|^[-\w]+\/\S+|https?:\/\//.test(sentence) &&
          !/^(?:checks?|tested|also|reviews?):/i.test(sentence)
        )
          return sentence;
      }
    }
  }
  return "";
}

// What went wrong, as what was pushed when it did, since its own words don't say why: a line for each commit's subject in the log, and
// last whether it has passed since.
function wrong({ title, more, fixed }) {
  const lines = more.split("\n").filter(Boolean);
  const state = lines.pop() ?? "",
    cut = (line) =>
      line.endsWith("…") && lines.some((other) => other !== line && other.startsWith(line.slice(0, -1).trim()));
  const names = [...new Set(lines.filter((line) => !cut(line)).map(subject))];
  const [one, another] = names,
    listed = another ? names : [];
  return {
    title,
    points: fewOf(listed, POINTS).map((lead) => ({ lead, words: "" })),
    more: listed.length - fewOf(listed, POINTS).length,
    says: !one ? [] : another ? ["What was pushed:"] : [`What was pushed: ${one}`],
    state: state ? { words: bare(state), good: Boolean(fixed) } : null,
  };
}

// One that somebody wrote down has no report to open, so its words stand as they are, all of them, with what its session said
// last under them where the title is the whole work's.
const own = ({ kind, title, more = "", last = "" }) => ({
  title: shownTitle({ kind, title }),
  points: [],
  more: 0,
  says: [...more.split("\n"), last && `Last step: ${last}`].map((line) => line.trim()).filter(Boolean),
  state: null,
  own: true,
});

// { title, points: [{ lead, words }], more, says: [sentence], state }: `points` where the report has a list of what changed,
// `more` how many went unsaid, and `says` what it means. `state` is { words, good } for what went wrong: whether it still is.
// `report` is its Markdown, or null for one that isn't read yet or is gone, whose first few words in the log are then all there is.
// `own` is true for one with no report, whose words nobody cuts.
export function gistOf(entry, report = null) {
  if (entry.kind === "wrong" && entry.id?.startsWith("failed-")) return wrong(entry);
  if (entry.kind === "decided" || !entry.report) return own(entry); // A decision that has a report still keeps its own words.
  // One told by its commits or its pull request is headed by that, and says what they say first, since its report can be only
  // the last step of the work. The points are still the report's, which is where a list of what changed is.
  if (entry.last) {
    const { points, more, unproven } = gistOf({ ...entry, last: "", title: entry.last, more: "" }, report),
      [first = "", ...rest] = entry.more.split("\n");
    const says = sentences(said(first)).filter((words) => !isAside(words)),
      also = rest.find((line) => line.startsWith("Also: "));
    if (also && !points.length) says.splice(1, says.length, said(also));
    return {
      title: entry.title,
      unproven,
      points,
      more,
      says: (says.length || points.length ? says : [entry.last])
        .slice(0, SENTENCES)
        .map((words) => whole(bare(words), SENTENCE)),
      state: null,
    };
  }
  const { title, more = "", change = "" } = entry,
    { all, unproven } = blocks(report ?? `${title.replace(/…$/, "")}\n\n${more}`),
    at = all.findIndex((block) => block.text),
    first = all[at]?.text ?? title;
  const [opening = title, ...after] = sentences(said(first));
  // A paragraph under a heading, or that starts with a name of its own, is about one part of it.
  const plainly = all
    .slice(at + 1)
    .filter((block) => block.text && !block.under && !/^\*\*/.test(block.text))
    .flatMap((block) => sentences(said(block.text)));
  // One that only says where a file is, or what wasn't done, leaves the news to the next that says something.
  let lead = opening,
    { title: news, rest } = headline(lead, change);
  if (!change && !hasPath(news) && newsIn(opening) < 2 && EMPTY.test(opening)) {
    lead =
      [...after, ...plainly].find(
        (words) => newsIn(words) > 1 && !isAside(words) && !words.endsWith(":") && !quoting(words),
      ) ?? opening;
    ({ title: news, rest } = headline(lead));
  }
  if (hasPath(news)) {
    lead =
      [...after, ...plainly].find((words) => !isAside(words) && !words.endsWith(":") && !quoting(words)) ?? opening;
    ({ title: news, rest } = headline(lead));
    news = news.replace(PATH, "");
  }
  const lists = all
      .filter((block) => block.items && !ASIDE.test(block.under))
      .map(({ items }) => items.map(point).filter(Boolean)),
    found = lists.find((list) => list.length > 1) ?? [];
  const says = [...new Set(rest || found.length ? [rest] : [...after, ...plainly])].filter(
    (words) => words && !isAside(words) && !words.endsWith(":") && words !== lead && bare(words) !== news,
  );
  // The log cuts a long title short, and one that ends where it did still says so until the report has the rest.
  if (
    report === null &&
    /[^.!?]…$/.test(title) &&
    bare(title.slice(0, -1).trim()).toLowerCase().endsWith(news.toLowerCase())
  )
    news += "…";
  return {
    title: news,
    unproven,
    points: fewOf(found, POINTS),
    more: found.length - fewOf(found, POINTS).length,
    says: says.slice(0, SENTENCES).map((words) => whole(bare(words), SENTENCE)),
    state: null,
  };
}
// The same out of the log alone, which is there at once. Working one out takes Herdr about a millisecond, and a tall page's worth
// is more than a draw may take, so whoever loads the log has them ready first (`ready`), and a draw only looks (`glance`).
// Kept by what the entry says, since each load of the log makes every entry anew.
const SPARE = 500,
  SLICE = 8,
  panel = panelIn(new Error().stack),
  // Take over under each panel's old name too, so the first update releases its separate copy.
  headlines = together(`headlines of ${panel}`, globalThis.TC_LOG_CODE, (was) => {
    // Herdr keeps the old file even after an update. Its last read may still be on a pause in `ready`.
    if (was) {
      was.replaced = true;
      was.kept.clear();
      was.keys = new WeakMap();
    }
    // The log hands the same entries to the sidebar and Activity. Share the keys as well as the headlines.
    return together("activity headlines", globalThis.TC_LOG_CODE, () => ({
      kept: new Map(),
      keys: new WeakMap(),
      lists: new Map(),
      replaced: false,
    }));
  });
export const keyOf = (entry) => {
  const { keys } = headlines;
  if (!keys.has(entry)) keys.set(entry, createHash("sha256").update(JSON.stringify(entry)).digest("hex"));
  return keys.get(entry);
};
export function atFirst(entry) {
  const key = keyOf(entry);
  if (!headlines.kept.has(key)) headlines.kept.set(key, gistOf(entry));
  return headlines.kept.get(key);
}
// The same for a draw, which can ask for any number, since it never works one out: one that isn't ready yet has the log's own words.
export const glance = (entry) =>
  headlines.kept.get(keyOf(entry)) ?? { title: entry.title, points: [], more: 0, says: [], state: null };
export const titleOf = (entry) => glance(entry).title;
// Only Home and the sidebar need widths. They depend on this panel's font and
// text size, so a new look can reuse the log without carrying over measurements.
const titleWidths = forFont(() => new WeakMap());
export function shortTitleOf(entry, room) {
  const gist = headlines.kept.get(keyOf(entry));
  if (!gist) return entry.title;
  const lengths = titleWidths();
  if (!lengths.has(gist)) lengths.set(gist, lengthsOf(entry, gist.title));
  return fitting(lengths.get(gist), room);
}
// Lets go of those no entry in the log has any more, once there are enough of them.
export function forget(entries) {
  // A page can show older days than the sidebar. Keep both lists' headlines, without holding a closed page's entries.
  headlines.lists.set(panel, new WeakRef(entries));
  const lists = new Set();
  for (const ref of headlines.lists.values()) {
    const list = ref.deref();
    if (!list) continue;
    if (headlines.kept.size <= list.length + SPARE) return;
    lists.add(list);
  }
  const now = new Set();
  for (const list of lists) for (const entry of list) now.add(keyOf(entry));
  for (const key of [...headlines.kept.keys()]) if (!now.has(key)) headlines.kept.delete(key);
}
// Works out those of `entries` that aren't yet, a few milliseconds at a time, and says whether there were any.
export async function ready(entries, cx) {
  let since = Date.now(),
    any = false;
  for (const entry of entries) {
    if (headlines.replaced) return false;
    if (headlines.kept.has(keyOf(entry))) continue;
    atFirst(entry);
    any = true;
    if (Date.now() - since >= SLICE) {
      await cx.sleep(1);
      since = Date.now();
    }
  }
  return any;
}
