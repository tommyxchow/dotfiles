// An entry's headline short enough for the row it stands in, so a list says whole things and not the starts of them. It's worked out
// from the entry's own words the first time a row needs it (`shortTitleOf` in gist.js), then the row picks the longest that fits. The
// whole headline is on the entry's card and on Activity's page. Calls nothing of Herdr's, so Node can test it.

import { capital } from "./decision.js";
import { textPx } from "./lines.js";
import { TEXT } from "./look.js";

// Without how many more changes came along, which its card and its story list.
export const shippedAs = ({ title }) => title.replace(/, and \d+ more changes?$/, "");
const ellipsisPx = () => textPx("…", TEXT);

// A piece shorter than this says too little to stand for all of it, in letters and as a share of the room. One with dots fills nearly all of its row,
// or it looks cut with room to spare.
const LEAST = 18,
  NEAR = 0.85,
  SHARE = { clause: 0.35, place: 0.5 };

// Where a headline can stop and still be a whole thought: before a clause, or before the words that say where, when or for what. A comma
// between the things of a list is neither.
const CLAUSE =
    /[;:]\s|\s\(|\s[–—-]\s|,\s(?=(?:and|so|but|while|with|where|which|in|on|as|since|because|not|from|for|when|even|then|or|instead|by|until|unless|after|before|without|to)\s)|\s(?=(?:when|while|whenever|because|since|so|until|once|whether|even|instead of|as soon as|after|before)\s)/g,
  PLACE = /\s(?=(?:in|on|for|with|without|from|at|by|into|across|through|over|under|like|as|than|that|which|where)\s)/g,
  // The clauses that only add to what was said. Without any other, "Pages have no handle when they sit beside a terminal" would claim
  // more than it did, so a stop there has dots, and so has one whose rest limits it after all, or that says what doesn't happen.
  ADDS = /^(?:[;:(–—-]|, (?:and|so|since|because|even|then) |(?:because|since|so) )/,
  LIMITS =
    /\b(?:only|never|not|no|nothing|nobody|none|cannot|\w+n't|unless|without|except|until|less|fewer|but|instead|if|when|while|once|or)\b/i;
// An aside in brackets that the sentence goes on after, and one between dashes under it.
const ASIDE = /^\([^)]*\).*\S/;
const DASH = /\s[–—-]\s/;
const onlyAdds = (kept, rest) =>
  ADDS.test(rest) &&
  !ASIDE.test(rest) &&
  `${kept} ${rest}`.split(DASH).length < 3 &&
  !LIMITS.test(kept) &&
  !LIMITS.test(rest) &&
  // The last of a list, as in "Home, Docs, and the Inbox have it".
  !(kept.includes(",") && rest.startsWith(", and "));
// What can't end one.
const DANGLES =
  /\b(?:the|an?|of|to|and|or|but|(?<!\b(?:they|it|you|we) )(?:is|are|was|were)|be|its?|their|your|my|every|each|no|not|only|just|than|that|which|with|for|in|on|at|by|from|as|so|says?|means?|goes|gets?|makes?|take[sn]?|stands?|has|have|it's|more|both|between|how|what|who|if|asks?|looks?|even|still|now|then|right|one|two)$/i;
const quoting = (words) => words.split('"').length % 2 === 0 || words.split("(").length > words.split(")").length;

const bare = (words) => words.replace(/[\s,;:.–—-]+$/, "");
const stopsOf = (words, at) =>
  [...words.matchAll(at)]
    .map(({ index }) => ({
      // A word left alone behind a comma, as in "comes before its answer, names", goes too.
      part: bare(bare(words.slice(0, index)).replace(/, \S+$/, "")),
      rest: words.slice(index).replace(/^\s/, ""),
    }))
    .filter(({ part }) => part.length >= LEAST && part.split(" ").length > 2 && !DANGLES.test(part) && !quoting(part))
    .reverse();

// "Backup: add your history to it?" and "HQ: how many ...?" start with what they're about, for a list of questions.
const asked = (title) => bare(title.replace(/^[\p{Lu}][\w' ]{0,24}: (?=\S)/u, "").replace(/\?.*$/s, ""));
const lower = (words) => (/^[A-Z][a-z]/.test(words) ? words.charAt(0).toLowerCase() + words.slice(1) : words);
// What was picked, first, since the end is what goes. One that says little alone, like "Yes" or "Remove it", has its question after it:
// "Yes: remove the old Ubuntu". One of several has them all.
const ALONE = 3;
function decidedAs({ answers = [] }, title) {
  const given = answers.filter(({ back }) => !back),
    [one] = given;
  // One whose choice had no words is only told by its letter, which the entry's own headline has.
  if (!one || given.some(({ says, note }) => !says && !note)) return title;
  const saysOf = ({ says, note }) => capital(bare(says || note)),
    back = answers.length - given.length;
  if (answers.length > 1)
    return `${given.length} ${given.length > 1 ? "answers" : "answer"}${back ? `, ${back} sent back` : ""}: ${given.map(saysOf).join("; ")}`;
  const says = saysOf(one),
    ask = asked(one.title),
    isShort = says.split(" ").length < ALONE || /^(?:yes|no) to (?:both|all)$/i.test(says);
  if (!isShort || !ask) return says;
  // After a no the question stays one, or "No: delete the logs" would read as an order.
  return /^no\b/i.test(says) ? `${says}: ${lower(ask)}?` : `${says}: ${lower(ask.replace(/^should /i, ""))}`;
}

const pxOf = (words) => textPx(words, TEXT);
// Every length of it with how wide it is, the longest first, and after them where it can be cut at a word: { whole, stops, words }.
export function lengthsOf(entry, title) {
  const whole = entry.kind === "decided" ? decidedAs(entry, title) : shippedAs({ title }),
    sized =
      (least) =>
      ({ part, rest }) => {
        // What else was decided always shows as cut.
        const isWhole = entry.kind !== "decided" && onlyAdds(part, rest),
          words = isWhole ? part : `${part}…`;
        return { words, px: pxOf(words), least, isWhole };
      },
    words = [];
  // Each word's width is added to those before it, so a long one is measured once.
  let at = 0;
  for (const word of whole.split(" ")) {
    words.push({ word, px: at + pxOf(word), ends: !DANGLES.test(` ${bare(word)}`) });
    at += pxOf(`${word} `);
  }
  return {
    whole: { words: whole, px: pxOf(whole) },
    stops: [...stopsOf(whole, CLAUSE).map(sized(SHARE.clause)), ...stopsOf(whole, PLACE).map(sized(SHARE.place))],
    words,
  };
}

// The one that fits `room`: whole, or up to a clause that only adds to it, and else with dots, at a clause or a place near the end or at a word.
export function fitting({ whole, stops, words }, room) {
  if (whole.px <= room) return whole.words;
  // A clause's end reads best, unless one of the others keeps a good deal more.
  const fits = stops.filter(({ px, least, isWhole }) => px <= room && px >= room * (isWhole ? least : NEAR)),
    found = fits.find(({ isWhole }) => isWhole) ?? fits[0];
  if (found) return found.words;
  const upTo = (every) => words.findLastIndex(({ px, ends }) => (every || ends) && px + ellipsisPx() <= room),
    good = upTo(false),
    last = words[good]?.px >= room * NEAR ? good : upTo(true); // Before one like "the" only where that leaves little of the row empty.
  return `${bare(
    words
      .slice(0, Math.max(1, last + 1))
      .map(({ word }) => word)
      .join(" "),
  )}…`;
}
