// The words typed in a box on Home or on a question's own page, on their way to the sidebar, which alone keeps them (home-words.js). They're written down
// for it (shared/written-down.js), where they last however long it takes, as while it's starting over. Until it has said it took them, a moment later, they're
// also here, for the page to show.

import { HOME_ANSWERS, NEEDS, heardOf, homeData } from "./shared/home-data.js";
import { told } from "./shared/tell.js";
import { typedOver } from "./shared/doc-answers.js";
import { nextAt, writeDown, writtenDown } from "./shared/written-down.js";

// By a question's id for the sidebar: { words, at }. It outlives a reload, whose new boxes would start with the draft from before that, and Home and the
// page of one question side by side show the same.
const handed = (globalThis[Symbol.for("tc.handed")] ??= new Map());
const HANDED_MS = 60_000; // How long one that's kept stays there, for a page that hasn't looked since.

const boxOf = (name) => `home ${name}`;

// What was handed over for the question `name` and isn't in the draft the sidebar tells of yet, or null. It has `heard` of all up to then.
export function stillOver(name, heard = heardOf(homeData(NEEDS), name)) {
  const over = handed.get(name);
  return over && over.at > (heard ?? 0) ? over.words : null;
}
// What was typed while the answer before it was on its way, which the sidebar takes only after that, where Herdr was closed meanwhile, or HQ has reworded
// the question: it's still under the old name. By the page's own `key`, since HQ can give another question its number.
export const waitingFor = (key, name) =>
  writtenDown().findLast((one) => one.box === boxOf(name) || one.key === key)?.words ?? null;

// `one` is { id, name, ask, read }: what its page and the sidebar know it by, what the sidebar says of it, and what you read as you typed. `tried` is what
// can be kept of these words by now, where Herdr stopped that.
export function handOver({ id: key, name, ask, read }, words, had, tried = undefined) {
  const at = nextAt(),
    needs = homeData(NEEDS);
  for (const [other, one] of handed)
    if (one.at <= heardOf(needs, other) && at - one.at > HANDED_MS) handed.delete(other);
  const box = boxOf(name),
    before = writtenDown().findLast((one) => one.box === box)?.at,
    isApart = (told(HOME_ANSWERS) ?? []).some((press) => press.id === name && press.at > before);
  // Words pressed on in between went with that press, so more of them is an entry of its own.
  const stands = writeDown({ box, id: name, key, words, had, tried, read, ask, at }, isApart ? null : before);
  handed.set(name, { words, at: stands });
}
// Those of a box that has gone or isn't back: over what it `had`, and with what was kept from elsewhere since, `note` being what's kept now.
// The sidebar can have taken a try that was stopped here right after it was written down, and says so only later, so it's told of those (`tries`).
export function handsOver(one, note, words, had, { over = typedOver, tries = [] } = {}) {
  const tried = tries.map(({ as }) => ({ as, had: as }));
  handOver(one, over(note, had, words), note ?? had, tried); // With all of that in it, so that's what it goes over in the sidebar too.
}
