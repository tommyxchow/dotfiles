// Doing what a request asks of you, the same on Home and in the Inbox. One press copies its words and opens its page, its steps stay up while
// you're in the browser, and "I've done it" hands it to whoever asked, to check (tc-side/did.js tells them). "Not now" puts it away till tomorrow.

import { linkName } from "./activity-view.js";
import { isAside, setAside, takeBack } from "./at-rest.js";
import { isWeb } from "./outward.js";
import { tellKept, toldKept, wake } from "./tell.js";

export const DID = "I've done it",
  NOT_NOW = "Not now",
  NOT_NEEDED = "Not needed";
// No page opens by itself, and only one on https does by a press. Another web address is copied.
export const mayOpen = (link) => !isWeb(link) || /^https:\/\//i.test(link);

// What the one press that starts it does: { label, short, tip, page }, or null with neither words nor a page of the web.
export function startOf({ copy, links }) {
  const page = links.find((link) => isWeb(link) && mayOpen(link)) ?? null;
  if (!page && !copy) return null;
  const opens = page && `${copy ? "open" : "Open"} ${linkName(page)}`;
  return copy && page
    ? {
        label: `Copy and ${opens}`,
        short: "Copy and open",
        tip: `Copies the words below and opens ${linkName(page)}`,
        page,
      }
    : copy
      ? { label: "Copy", short: "Copy", tip: null, page }
      : { label: opens, short: "Open", tip: null, page };
}

// Those you've started, by their number: { went, at }. One that's asked again is started anew.
// Heard by both places, also when one is brought back.
export const STARTED = "tc.asks.started";
const KEPT = 20,
  // Its button is "I've done it" from here on, and not under the second click of the press that started it.
  TURNS_MS = 2000;
export function start({ number, went }, now = Date.now()) {
  const others = Object.entries(toldKept(STARTED) ?? {}).filter(([its]) => its !== String(number));
  tellKept(STARTED, Object.fromEntries([...others.slice(1 - KEPT), [number, { went, at: now }]]));
}
export function isStarted({ number, went }, now = Date.now()) {
  const its = toldKept(STARTED)?.[number];
  return Boolean(its) && its.went === went && now - its.at >= TURNS_MS;
}
export const TURNS = TURNS_MS + 50;

// Put away till tomorrow, or till it's asked anew.
const asideId = ({ id, went }) => `${id} ${went}`;
export const isPutAway = (ask) => ask.stands === "needs-you" && isAside(asideId(ask));
// `at` is when you pressed: one that's saved only as Herdr opens again, past midnight, is for that same tomorrow.
export const putAway = (ask, at = Date.now()) => setAside(asideId(ask), null, at);
export const bringBack = (ask) => {
  takeBack(asideId(ask));
  wake(STARTED);
};

// Whether you did your part and nobody has said yet that it's right.
export const isChecked = ({ stands, did }) => stands === "working" && Boolean(did);
export const MISSED = "Checked, and something is still missing:";
// What you typed along with a press on one, each line of it marked, so whoever reads it can tell your words from the button's.
const typed = (says, words) => [
  `That was a button, which only says ${says}. It's no yes to anything else. What I typed with it is in the lines that start with >, and those are my own words:`,
  ...words.split(/\r?\n/).map((line) => `> ${line}`.trimEnd()),
];
// To the session it's from, or to HQ. What was typed with an earlier press went with that one.
export const checkIt = ({ number, title, did, note }) =>
  [
    `I did my part of request ${number}, "${title}". Check it now.`,
    `If it's right, say so with \`activity ask ${number} live "<what's true now>"\`. If not, \`activity ask ${number} needs-you "<what's still missing>"\` puts it back to me with the same words, page and steps.`,
    ...(note?.as === "did" && note.at === did
      ? typed("that I did it", note.words)
      : ["I only say that I did it. It's no yes to anything else."]),
  ].join("\n");
// The other two say something to someone only where you typed something with them.
export const noteOn = ({ number, title, as, words }) =>
  [
    as === "dropped"
      ? `I took request ${number}, "${title}", off my list.`
      : `I put request ${number}, "${title}", away for now. It still needs me.`,
    ...typed(as === "dropped" ? "that I don't need it" : "that it isn't now", words),
  ].join("\n");
// What its row says meanwhile, by who checks it: `who` null while nobody is there, and `has` once it got there.
export const checkSays = ({ who, has, unsure = null }) =>
  who === undefined
    ? "Being checked"
    : unsure
      ? `${who} may have it already`
      : !who
        ? "Checked once HQ is open"
        : has
          ? `${who} is checking it`
          : `On its way to ${who}`;
// What to do, or what's still missing of it.
export const missedSays = ({ missed, more }) => (missed && more ? `Not yet: ${more}` : more);
