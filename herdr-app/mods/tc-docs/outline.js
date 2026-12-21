// What a doc's outline lists: every main heading, with the sub-headings of the section being read
// under it, since all of them at once would run longer than the page. A heading says when something
// under it changed since the doc was read, or that its questions are answered.

const levelOf = ({ kind }) => (kind === "h2" ? 2 : kind === "h3" ? 3 : null);

// The main heading and the sub-heading the reader is in, given the last piece they've reached.
export function readingAt(blocks, last) {
  const h2 = blocks.slice(0, last + 1).findLastIndex((b) => b.kind === "h2");
  if (h2 < 0) return { section: blocks.findIndex((b) => b.kind === "h2"), sub: -1 };
  const sub = blocks.slice(h2, last + 1).findLastIndex((b) => b.kind === "h3");
  return { section: h2, sub: sub < 0 ? -1 : h2 + sub };
}

// Each row is { at, sub, mark }, `at` its heading's piece. `changed` says whether a piece did, and
// `questions` are { at, answered }. A change comes first: it's what to look at on the way back.
export function outlineOf(blocks, section, { changed = () => false, questions = [] } = {}) {
  let open = false;
  return blocks.flatMap((block, at) => {
    const level = levelOf(block);
    if (level === 2) open = at === section;
    if (!level || (level === 3 && !open)) return [];
    const next = blocks.findIndex((b, i) => i > at && levelOf(b) && levelOf(b) <= level), end = next < 0 ? blocks.length : next;
    const asked = questions.filter((q) => q.at >= at && q.at < end);
    const mark = blocks.slice(at, end).some((_, i) => changed(at + i)) ? "changed" : asked.length && asked.every((q) => q.answered) ? "answered" : null;
    return [{ at, sub: level === 3, mark }];
  });
}
