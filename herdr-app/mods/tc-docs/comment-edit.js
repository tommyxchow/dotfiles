// The list always holds the last accepted version, in place. Only the draft
// changes as you type. An empty edit cancels. Only Remove takes a saved comment away.
import { into, isBare, received, saysOf } from "./shared/doc-comments.js";

export const without = (list, id) => list.filter((c) => c.id !== id);
const find = (list, id) => list.find((c) => c.id === id);
export function putBack(list, comment, before) {
  const at = list.reduce((at, c, i) => (before.includes(c.id) ? i + 1 : at), 0);
  return [...list.slice(0, at), comment, ...list.slice(at)];
}

// A plain insertion or deletion leaves the rest of the shorter string intact.
export function replacesWords(before, after) {
  const shorter = before.length < after.length ? before : after,
    longer = shorter === before ? after : before;
  if (longer.startsWith(shorter)) return false;
  let i = 0;
  while (shorter[i] === longer[i]) i++;
  return !longer.endsWith(shorter.slice(i));
}

export function writeEdit(state, { id, on, quote }, text, at) {
  const { list, drafts, gone } = state,
    saved = find(list, id),
    was = saved?.sent ?? saved?.was ?? find(gone, id)?.sent,
    edit = { id, on, text, at, ...(quote && { quote }), ...(was && { was }) },
    next = without(drafts, id);
  if (saved || saysOf(edit) || isBare(edit)) next.push(edit);
  return { ...state, drafts: next };
}

export function accept(state, edit, close = false) {
  const { list, drafts } = state,
    saved = find(list, edit.id),
    rest = without(drafts, edit.id);
  if (!saysOf(edit)) {
    if (!saved && isBare(edit)) rest.push(edit);
    return { ...state, drafts: rest };
  }
  // Closing a new whole-picture comment leaves its position undecided.
  // Add fixes it on the whole picture, just as picking a spot fixes it there.
  const loose = close && edit.on.kind === "image" && !edit.on.spot && !edit.on.re && (!saved || saved.loose);
  const placed = into(list, edit).map((c) => {
    if (c.id !== edit.id) return c;
    if (loose) return { ...c, loose: true };
    const { loose: _old, ...fixed } = c;
    return fixed;
  });
  return { ...state, list: placed, drafts: rest };
}

// A row shows one preview, but Remove moves every part of the record.
// Keep its place in each collection, even when other comments arrive.
export function removeEdit(state, ids) {
  const next = { ...state },
    record = {};
  for (const field of ["list", "drafts", "gone"]) {
    const before = [];
    record[field] = [];
    next[field] = state[field].filter((item) => {
      const take = ids.has(item.id);
      if (take) record[field].push({ item, before: [...before] });
      before.push(item.id);
      return !take;
    });
  }
  return { next, record };
}

export function undoEdit(state, back) {
  const { id } = back.comment;
  if (find(state.list, id) || find(state.drafts, id)) return state;
  // Older rows and Cancel of a new comment carry just the displayed copy.
  const record = back.record ?? {
    list: [{ item: back.comment, before: back.before }],
    drafts: [],
    gone: [],
  };
  const next = { ...state };
  for (const { item, before } of record.list) {
    if (find(state.list, item.id)) continue;
    // Only receipts that arrived while the row was removed are new.
    next.list = putBack(next.list, received(item, state.gone), before);
    next.gone = without(next.gone, item.id);
  }
  for (const { item, before } of record.drafts)
    if (!find(state.drafts, item.id)) next.drafts = putBack(next.drafts, item, before);
  for (const { item, before } of record.gone) next.gone = putBack(next.gone, item, before);
  for (const reply of back.along ?? []) if (!find(next.list, reply.id)) next.list.push(reply);
  return next;
}

// Docs takes drafts too. An unfinished drawing of its own stays a draft.
export function sendEdits(state) {
  return {
    ...state,
    list: state.drafts.reduce(into, state.list),
    drafts: state.drafts.filter((d) => isBare(d) && !find(state.list, d.id)),
  };
}
