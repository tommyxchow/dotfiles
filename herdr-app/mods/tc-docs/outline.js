// What a doc's outline lists: every main heading, with the sub-headings of the section being read
// under it, since all of them at once would run longer than the page. A heading says when something
// under it changed since the doc was read, and where its questions stand.

const levelOf = ({ kind }) => (kind === "h2" ? 2 : kind === "h3" ? 3 : null);

// The main heading and the sub-heading the reader is in, given the last piece they've reached.
export function readingAt(blocks, last) {
  let sub = -1;
  for (let i = Math.min(last, blocks.length - 1); i >= 0; i--) {
    if (blocks[i].kind === "h2") return { section: i, sub };
    if (sub < 0 && blocks[i].kind === "h3") sub = i;
  }
  return { section: blocks.findIndex((b) => b.kind === "h2"), sub: -1 };
}

// Every heading as { at, level, end }, `end` being the piece after all that's under it. Found once for each doc.
const heads = new WeakMap();
function headsOf(blocks) {
  if (heads.has(blocks)) return heads.get(blocks);
  const all = [],
    open = [];
  blocks.forEach((block, at) => {
    const level = levelOf(block);
    if (!level) return;
    while (open.at(-1)?.level >= level) open.pop().end = at;
    const head = { at, level, end: blocks.length };
    all.push(head);
    open.push(head);
  });
  heads.set(blocks, all);
  return all;
}

// Whether the section under the heading `at` is new down to its last piece. One inside another that is says nothing of its own.
export function isNewSection(blocks, at, isNew) {
  const all = (head) => {
    for (let i = head.at; i < head.end; i++) if (!isNew(i) && blocks[i].text) return false;
    return true;
  };
  const over = headsOf(blocks).filter((head) => head.at <= at && at < head.end && all(head));
  return over.length > 0 && over[0].at === at;
}

const STATES = ["open", "picked", null, "sent"];
// What a heading says of the questions under it, as { state, letter }: the one furthest from done, and a letter only where there's one.
export const standsFor = (asked) => ({
  state: STATES.find((state) => asked.some((q) => q.state === state)) ?? null,
  letter: asked.length === 1 ? asked[0].letter : null,
});
// Each row is { at, sub, under, fresh, asks, state, letter }, `at` its heading's piece and `under` a sub-heading's main one.
// `opens` says which main headings list theirs, `changed` whether a piece did, and `questions` are { at, state, letter },
// as `Answers.standings` has them.
export function outlineOf(blocks, opens, { changed = () => false, questions = [] } = {}) {
  let under = -1,
    open = false;
  const anyChanged = (at, end) => {
    for (let i = at; i < end; i++) if (changed(i)) return true;
    return false;
  };
  return headsOf(blocks).flatMap(({ at, level, end }) => {
    if (level === 2) {
      under = at;
      open = opens(at);
    } else if (!open) return [];
    const asked = questions.filter((q) => q.at >= at && q.at < end);
    return [
      {
        at,
        sub: level === 3,
        under,
        fresh: anyChanged(at, end),
        asks: asked.length > 0,
        ...standsFor(asked),
      },
    ];
  });
}
