#!/usr/bin/env node
// For finished-workers.sh: whether a close says in words that something the worker started still runs, like an upload or
// a dev server left up. It reads the close on stdin and prints "running" or "nothing", since Node's own failures exit 1.
//
// A worker is ended without asking, which stops what it left, so every doubt counts as running: that only leaves a
// terminal open. In a sentence that says something runs, each part has to match one of the short shapes below: CI, tests
// or a review, an open PR or question, nothing running, or work that is over. Anything else in it counts. So "the upload
// and the review are still running" does, and "the fix is pushed and the review is still running" doesn't. To free more
// closes, add to a shape, never a word that also fits a server or an upload.
import fs from "node:fs";

const END = "(?![a-z0-9-])",
  START = "(?<![a-z0-9-])";
const RUNNING = new RegExp(
  `${START}(?:(?:is|are|[a-z]+'(?:s|re)|still|left|leave|leaves|leaving|kept|keep|keeps|keeping|stay|stays|staying|remains?|have (?:a|the|an|it|both))(?: \\S+){0,4} (?:running|going|in progress|up|open)|(?:left|leaving|kept|keeping)(?: (?!in |on |at |to |for )\\S+){1,9} (?:running|going|up|open|on$)|still (?:runs|[a-z]+ing|on$)|runs (?:in|until|for (?:another|an|the))|(?:runs|goes) on(?: for (?:another|an)|$)|stays on|ongoing|(?:will|should) finish|(?:hasn't|has not) (?:finished|completed)|(?:isn't|is not) (?:done|finished) yet|needs another|runs (?:overnight|all|till|by itself|on its own)|goes on (?:overnight|until|till)|finishes (?:in|at|around)|[0-9]+% done|continues?|(?:is|are|[a-z]+'(?:s|re|m))(?: \\S+)? (?:uploading|downloading|encoding|exporting|copying|syncing|seeding)|(?:hours?|minutes?|mins?) (?:left|to go))${END}|^(?:(?:still|now|left) )*running${END}|^(?:\\S+ ){1,3}in progress$|(?:upload|server|job|script|encode|emulator|simulator) (?:is )?(?:running|in progress|on|left (?:up|open|on)|at (?:about )?[0-9]+(?:%| percent))(?: for you)?$`,
);
// Even without "still", the worker waiting to install needs to stay alive.
const runsIn = (part) => RUNNING.test(part) || /\bis waiting for (?:your |the )?(?:herdr )?window to close$/.test(part);
const LEFT = new RegExp(
  `${START}(?:start(?:ed)?|left|leav(?:e|es|ing)|kept|keep(?:s|ing)?|stay(?:s|ing)?|have|has)${END}`,
);
const EXCEPT = new RegExp(`${START}(?:except|apart|aside|besides|beyond|but|only|just|other than)${END}`);

const TO_BE = "(?: (?:is|are|was|were|of|mine|it|this|else|left|now|here|still|being|currently))*";
const NOTHING = new RegExp(
  `^(?:(?:with|and|so|now|there's|there is|i have|i left|leaving) )*(?:(?:nothing|none)${TO_BE}|no(?: (?!the|my|is|are|still)\\S+){1,3}?${TO_BE}|(?:(?:the|a|an|my|its|dev|test|preview|server|upload|it|app|emulator|simulator) ?)+(?:(?:is|are)(?: not| no longer)|(?:is|are)n't)(?: (?:left|now|still|currently))*) (?:running|going|up|open|in progress)(?: (?:now|here|any ?more|on this machine|for it|from this|from it))*$`,
);

const WHICH =
  "(?:(?:the|its|a|an|my|your|another|both|all|one|fresh|full|final|whole|last|first|second|third|code|background|windows|macos|mac|local|draft|open|github) )*";
const CHECKS =
    "(?:ci|checks?|tests?|suites?|reviews?|reviewers?|(?:ci|tests?|review|suite|check) (?:runs?|jobs?|watch))",
  ASKS = "(?:prs?|pull requests?|drafts?|issues?|tickets?|questions?|picks?|choices?)";
const ABOUT =
  "(?: (?:in|on|for|of|by|and|now|again|just|agent|round|the|a|its|my|this|that|it|them|background|fresh|main|windows|macos|mac|last|latest|final|whole|full|both|each|commits?|machines|push|diff|branch|branches|changes?|ci|prs?|github|#?[0-9]+|(?=[0-9]*[a-f])[0-9a-f]{7,40}))*";
const LEAD = "(?:(?:with|while|only|just|now|and|so) )*";
const CHECK = new RegExp(`^${LEAD}${WHICH}(?:${CHECKS}|${ASKS})${ABOUT}$`);
const CHECK_RUNS = new RegExp(
  `^${LEAD}${WHICH}${CHECKS}${ABOUT}(?: is| are| keeps?)?(?: still| now| just| both| all)*(?: (?:running|going|runs|continues?|in progress|pending))${ABOUT}$`,
);
const STILL_OPEN = new RegExp(
  `^${LEAD}(?:(?:i|it|this) )?(?:(?:left|leaves?|leaving|kept|keeps?) )?${WHICH}${ASKS}(?: (?:#?[0-9]+[a-z]?|[a-z]|to|and|on|for|the|this|that|it))*(?: (?:is|are|stays?|still|left|kept|now|both|all))* open(?: (?:on|for|to|as|until|at|github|a|the|draft|review|veto|you|your|his|her|their|tonight|[a-z]+'s|answer|yes|it|merges?|now))*$`,
);

const DONE =
  "(?:pushed|merged|landed|installed|committed|passed|pass|passes|works?|worked|fixed|updated|finished|done|clean|green|live|in|on main)";
const WORK =
  "(?:(?:the|its|a|my|this|that|both|all|two|three|last|local|fix|fixes|change|changes|commit|commits|branch|branches|work|plan|docs?|tests?|checks?|suites?|review|title|body|pr|prs|ci|it|they|everything|all of it) ?)+";
const WHERE =
  "(?: (?:on|in|to|at|now|today|already|cleanly|here|locally|too|main|github|both|macos|windows|it|and|with|nothing|no|findings?|installed|pushed))*";
const OVER = new RegExp(
  `^${LEAD}(?:(?:(?:it's|that's|they're) |${WORK})(?:(?:is|are|was|were|has|have|been|all|both|now|already|also) ?)*)?${DONE}${WHERE}$|^(?:i|we)(?:'ve| have)? (?:pushed|committed|merged|fixed|updated|installed) (?:${WORK})?${WHERE}$`,
);
// What is said next about the check itself: "so I'll wait for it", "takes about eight minutes", "not passed yet".
const WAITS = new RegExp(
  `^${LEAD}(?:i'll(?: (?:wait|watch|check|report|fix|tell|say|look|come|back|at|on|for|to|it|you|that|if|when|once|goes|turns|comes|is|red|green|fails|passes|its|the|result|here|or|revert))+|i'm (?:watching|waiting (?:on|for)) (?:it|that|them)|a red run is mine(?: to fix)?|(?:the push |it |that )?waits? (?:on|for) (?:it|that|them|you|your (?:yes|answer|review))|(?:it )?(?:takes?|needs?) (?:about |around |up to )?\\S+ minutes|(?:it has )?not (?:passed|finished|green)(?: yet)?)$`,
);

// A failure mode describes what could happen, not a process left by this run.
const RISK =
  /^(?:the|this) (?:rewrite|change|script|fix) (?:can|could|may|might) leave (?:programs|processes|children) running after (?:a |an )?(?:very )?(?:short |quick )?(?:suite|test|run)$/;
const TESTS =
  /^(?:the )?(?:(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|affected(?:-files?)?|full|worker|[a-z]+'s|github|corrected|recovery) )+(?:tests?|test files?|suites?|trials?|checks?)(?: (?:is|are) (?:still )?running(?: sequentially| in parallel)?)?$/;
const OK = [CHECK, CHECK_RUNS, STILL_OPEN, NOTHING, OVER, WAITS, RISK, TESTS];

function saidIn(text) {
  const sentences = text
    .replace(/\bup[- ]to[- ]date\b/g, "live")
    .replace(/\bas well as\b/g, "and")
    .replace(/\bas well\b/g, "too")
    // "Dev server: running" is one statement.
    .replace(/(?:: +| \| +)((?:still |now |left )*(?:running|going|up|open|on)\b)/g, " is $1")
    .split(/[.!?](?=["')\]]*(?:\s|$))|[;:()|\n]|\s[-–→/]+\s|--|—/)
    .map((s) => s.replace(/[^\S\n]+/g, " ").trim())
    .filter(Boolean);
  let before = false;
  return sentences.some((sentence) => {
    const parts = sentence
      .split(/,|(?<![a-z-])(?:and|but|so|while|because|since|as|though|although|then|plus)(?![a-z-])/)
      .map((s) => s.replace(/^[^a-z0-9#]+|[^a-z0-9%]+$/g, ""))
      .filter(Boolean);
    const runs = runsIn(sentence.replace(/[^a-z0-9%]+$/, "")) || parts.some(runsIn);
    // "So is the upload", after a sentence about the review.
    const same =
      before &&
      (/^(?:and )?(?:so|as) (?:is|are|does|do) /.test(sentence) ||
        /(?<![a-z])(?:too|also|likewise|same)(?![a-z])/.test(sentence));
    before = runs;
    if (!runs && !same) return false;
    // "Nothing is left running" says nothing of the parts beside it, unless one of them left something.
    const nothing = parts.some((part) => NOTHING.test(part)),
      others = parts.filter((part) => !NOTHING.test(part));
    if (nothing && EXCEPT.test(sentence)) return true;
    if (nothing && !same && !others.some((part) => runsIn(part) || LEFT.test(part))) return false;
    return !others.every((part) => OK.some((shape) => shape.test(part)));
  });
}

export function saysRunning(text) {
  const plain = text
    .replace(/\r/g, "")
    .replace(/[‘’]/g, "'")
    .toLowerCase()
    .replace(/(reviews?) `[^`\n]*`/g, "$1 thing")
    .replace(/`[^`\n]*`/g, "it")
    .replace(/[*_]+/g, "")
    .replace(/\[([^\]\n]*)\]\([^)\s]*\)/g, "$1")
    .replace(/^[ \t]*(?:[-+>#]+|[0-9]+[.)])[ \t]+/gm, "\n");
  // A line can go on from the one above, or stand alone under a heading like "Nothing for you", so it's read both ways.
  return saidIn(plain) || saidIn(plain.replace(/([^\n])\n(?=[^\n])/g, "$1 "));
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(new URL(import.meta.url)))
  console.log(saysRunning(fs.readFileSync(0, "utf8")) ? "running" : "nothing");
