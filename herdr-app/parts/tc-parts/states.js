// The states a part can be in: what in its code says it has one, and how the caption of the picture that shows it reads. A part that
// has one it isn't drawn in fails parts.test.mjs, until it has a picture of it or a `not` in sections.js, with why in a few words.
// What code can't tell is up to whoever adds the part: the longest name, one letter, none, a huge count, no time.

export const STATES = {
  over: { code: /\.hover\(|\blit\(t,/, says: /pointed at/i },
  down: { code: /\.active\(/, says: /pressed/i },
  chosen: {
    code: /\b(on|picked|chosen|selected|current)\b\s*(\?|&&|\))/,
    says: /\b(on|picked|chosen|shown|open|yours|recommended)\b/i,
  },
  off: { code: /\b(off|disabled|enabled|faded)\b/, says: /\boff\b|hidden|nothing to|closed/i },
  busy: {
    code: /\b(busy|sending|testing|loading)\b/,
    says: /sending|loading|testing|working|on it|under way|at work/i,
  },
  failed: { code: /\b(failed|failure|error|wrong)\b/, says: /fail|couldn't|wrong|didn't/i },
  empty: { code: /"(No |Nothing|None)/, says: /\b(none|nothing|empty|no|not)\b/i },
  long: { code: /\.truncate\(\)|text_ellipsis/, says: /long|narrow|\bcut\b|less room|half a window|more than fits/i },
};
// What each whole page is drawn in, since each of them reads something first that can be slow, missing or out of reach.
export const PAGE_STATES = {
  loading: /still reading/i,
  empty: /^(none|no|nothing)\b/i,
  failed: /fail|couldn't/i,
  narrow: /narrow|one column|folded/i,
  full: /more than fits?|heavy/i,
};
