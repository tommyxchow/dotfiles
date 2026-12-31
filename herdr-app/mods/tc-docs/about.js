// What a doc is for and what it's about, read from the doc itself so nobody has to tag one: its
// kind, one plain line, and the first points of its summary. No host calls, so Node tests it directly.

import { brief, gist, isGuide, isReport, signIn, withoutLead } from "./docs.js";
import { pointsIn } from "./tldr.js";
import { CUSTOM } from "./shared/custom.js";
import { isToday } from "./shared/docs-page.js";
import { together } from "./shared/carry-on.js";
import { plain } from "./shared/markdown.js";

// In the order the grouped list has them: what's there to read, then what's there to look up. The
// colors are the theme's names, and two of them mixed for one it has no name for: the plain one behind
// the word and the bright one for the word, which reads better as text. None is the red of what needs
// you or the blue of what's unread.
export const KINDS = [
  { id: "research", one: "Research", many: "Research", color: ["accent", "ansi5"], ink: ["ansi12", "ansi13"] },
  { id: "review", one: "Review", many: "Reviews", color: "ansi5", ink: "ansi13" },
  { id: "plan", one: "Plan", many: "Plans", color: "ansi6", ink: "ansi14" },
  { id: "report", one: "Report", many: "Reports", color: "ansi2", ink: "ansi10" },
  { id: "post", one: "Post", many: "Posts", color: ["ansi2", "ansi3"], ink: ["ansi10", "ansi11"] },
  { id: "guide", one: "Guide", many: "Guides", color: "ansi3", ink: "ansi11" },
  ...CUSTOM.kinds,
  // One that none of the rest fits says so, since a wrong label is worse than a vague one.
  { id: "note", one: "Note", many: "Notes", color: "muted", ink: "muted" },
];

const RESEARCH = /\b(?:research|survey|rankings?|toolkit|vet|second look|references?$)/i,
  ASKS = /^(?:what|which|how|why)\b/i;
const REVIEW = /\b(?:reviews?|audits?|retro|checks?|triage|bugs|sweep|drive|calls|trials?|probe|findings)\b/i;
const PLAN = /\bplan\b/i,
  PLAN_PARTS =
    /^(?:where it stands|done when|out of scope|what gets built|what is left|acceptance|for the next session)\b/i;
// Words to send to someone, by the file's whole name or one like "reply-to-sam", or by a title that opens with what it is. A plan has titles
// like "Post on Enter" and "Reply to a comment in place", which are about posting, so a verb-like opening counts only with a colon or an article.
const TO_SEND = "(?:post|reply|announcement|pr (?:body|text|description)|pull request (?:body|text|description))",
  POST_FILE = new RegExp(
    `^(?:drafts?|posts?|replies|(?:launch|release|blog|slack) (?:post|reply)|${TO_SEND}|reply to .+)$`,
    "i",
  ),
  POST = new RegExp(
    `^(?:drafts?:|(?:(?:a|the) )?(?:draft )?(?:\\w+ )?${TO_SEND}:|(?:a|the) (?:\\w+ )?${TO_SEND} (?:to|for|about|on)\\b|(?:a |the )?draft (?:of|for) (?:an? |the )?(?:\\w+ )?${TO_SEND}\\b|(?:slack|pr|pull request) (?:reply|post|text|body|description) (?:to|for|about|on)\\b)`,
    "i",
  ),
  TO_SOMEONE = /^(?:a |the )?[Rr]eply to [A-Z]/; // "Reply to Sam", and not "Reply to a comment".
// What a title says the doc is, and not what it's about: "Review of the menu", and not "Reviews show in the menu" or "Audit on every save".
const NAMED = (words) => new RegExp(`^(?:(?:an?|the) )?(?:${words})(?: (?:of|into)\\b|:|\\s+\\d|$)`, "i"),
  IS_RESEARCH = NAMED("research|survey|rankings?|references|second look"),
  IS_REVIEW = NAMED("(?:code )?review|audit|retro|triage|findings");
// A doc that links to this many pages on the web looked things up. Of 118 docs on 12/20, those with
// as many that no word named were all research, and plans link to a few.
const LOOKED_UP = 8;
const links = (body) => new Set([...body.matchAll(/\]\((https?:\/\/[^)\s]+)/g)].map((m) => m[1])).size;

const hasPlanParts = ({ blocks }) => blocks.some((b) => /^h[23]$/.test(b.kind) && PLAN_PARTS.test(b.text));

function sorted(doc) {
  const parts = doc.key.split("/"),
    file = parts
      .at(-1)
      .replace(/\.md$/i, "")
      .replace(/[-_ ]*\d{4}-\d{2}-\d{2}$/, ""),
    words = [file, doc.task].map((s) => (s ?? "").replace(/[-_]/g, " "));
  // Someone's own first, since they named what they look for and the rest of these guess. A name counts with its hyphens too.
  const own = CUSTOM.kinds.find(({ when }) => [file, doc.task ?? "", ...words, doc.title].some((s) => when.test(s)));
  if (own) return own.id;
  if (isToday(doc)) return "note"; // Whatever its file is called.
  if (isGuide(doc)) return "guide";
  if (isReport(doc) || /^report\b/i.test(doc.title)) return "report";
  if (POST.test(doc.title) || TO_SOMEONE.test(doc.title)) return "post";
  // The plan of a piece of work links to pages and says "checks" as often as any, so the guesses under this aren't for one that's called that.
  if (/^plan$/i.test(file)) {
    // "Which icons to use" is a question it answers, and "What broke is fixed" a piece of work, which has a plan's parts.
    if ((ASKS.test(doc.title) && !hasPlanParts(doc)) || IS_RESEARCH.test(doc.title)) return "research";
    return IS_REVIEW.test(doc.title) ? "review" : "plan";
  }
  if (POST_FILE.test(words[0])) return "post";
  if (ASKS.test(doc.title) || [...words, doc.title].some((s) => RESEARCH.test(s))) return "research";
  if ([...words, doc.title].some((s) => REVIEW.test(s))) return "review";
  if (links(doc.body) >= LOOKED_UP) return "research";
  if (PLAN.test(file) || PLAN.test(doc.title) || doc.key.includes("/.claude/plans/") || hasPlanParts(doc))
    return "plan";
  return "note";
}

const ITEM = /^\s*(?:[-*+]|\d+[.)])\s+/;
const asText = (source) => withoutLead(plain(source.replace(/\s+/g, " ").trim()));

// A doc's TL;DR as plain words: its opening sentence, if it has one, and its items, whole.
function summary({ blocks, tldr }) {
  if (!tldr) return [];
  const { said, items } = pointsIn(blocks, tldr),
    first = asText(said);
  return [...(first && !(items.length && first.endsWith(":")) ? [first] : []), ...items.map(asText)]; // "In short:" only leads into the list.
}

// The first paragraph that isn't a list, like a report's opening sentence. A TL;DR label with nothing under it isn't one.
const BARE = /^\W*tl;?dr\W*$/i;
// What's kept for the next agent is about the code, so a doc with no summary never takes its line from there.
const FOR_AGENTS = /^(?:for the next session|history)\W*(?:\(.*\)\W*)?$/i,
  forYou = (blocks) => {
    const to = blocks.findIndex(({ kind, text }) => /^h[1-6]$/.test(kind) && FOR_AGENTS.test(text));
    return to < 0 ? blocks : blocks.slice(0, to);
  };
const opener = ({ blocks, tldr }) =>
    forYou(blocks).find(
      (b, i) => b.kind === "text" && !ITEM.test(b.text) && !(tldr && i >= tldr.at && i < tldr.to) && !BARE.test(b.text),
    )?.text ?? "",
  opening = (doc) => asText(opener(doc));

const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// A verdict of good says where the work stands, which the summary's first point doesn't, so that
// leads. Any other verdict is the answer itself, but for Today's, which only says whether something waits.
function lineOf(doc, points) {
  const says = gist(doc),
    kind = doc.verdict?.kind;
  if (kind === "other" && says && !isToday(doc)) return capital(brief(says));
  return capital(brief(points[0] || (kind === "needs" ? "" : opening(doc)) || (kind === "needs" ? "" : says)));
}

// How the line says something came out, by the emoji it had before `asText` took that off (`signIn`), or null.
function signOf(doc, line) {
  const { said = "", items = [] } = doc.tldr ? pointsIn(doc.blocks, doc.tldr) : {},
    from = [doc.verdict?.text ?? "", said, ...items, opener(doc)]
      .map((text) => text.trim())
      .find((text) => signIn(text) && capital(brief(asText(text))) === line);
  return from ? signIn(from) : null;
}

// What it's about in a sentence or two, for a doc with room to say so: the start of its summary, or else
// its first paragraph. Where it stands is its verdict's to say.
const summaryOf = (doc, points) => capital(brief(points.join(" ") || opening(doc), 180));

// Where its work stands, for a doc of work that's still going: the first sentence under that heading, or else the first thing left to do
// there. Empty in a doc that doesn't say.
const STANDS = /^where it stands\b/i,
  LEFT = /^\s*[-*+]\s+\[ \]\s+/;
function standsOf({ blocks }) {
  const from = blocks.findIndex(({ kind, text }) => /^h[23]$/.test(kind) && STANDS.test(text));
  if (from < 0) return "";
  const rest = blocks.slice(from + 1),
    to = rest.findIndex(({ kind }) => /^h[1-6]$/.test(kind)),
    said = rest.slice(0, to < 0 ? rest.length : to).filter(({ kind }) => kind === "text"),
    words = said.find(({ text }) => !ITEM.test(text)),
    left = said.find(({ text }) => LEFT.test(text));
  if (words) return capital(brief(asText(words.text), 180));
  return left ? `Next: ${brief(asText(left.text.replace(LEFT, "")), 170)}` : "";
}

// { kind, line, sign, about, points, stands } for a doc. Reading one takes longer than a draw allows for a whole list, so it's
// kept for each version of a doc, and the page asks for all of them as they load.
const known = together("docs.about", globalThis.TC_DOCS_CODE, () => new WeakMap());
// The same to save and to take back later (saved-docs.js), with the kind by its name.
export const aboutToSave = (doc) => ({ ...aboutOf(doc), kind: aboutOf(doc).kind.id });
export const recallAbout = (doc, about) =>
  known.set(doc, { ...about, kind: KINDS.find(({ id }) => id === about.kind) });
export function aboutOf(doc) {
  if (!known.has(doc)) {
    const points = summary(doc),
      line = lineOf(doc, points);
    known.set(doc, {
      kind: KINDS.find(({ id }) => id === sorted(doc)),
      line,
      sign: signOf(doc, line),
      about: summaryOf(doc, points),
      points,
      stands: standsOf(doc),
    });
  }
  return known.get(doc);
}
