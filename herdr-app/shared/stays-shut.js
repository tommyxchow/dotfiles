// A list you folded yourself opens again only for something that wasn't in it when you did, wherever lists fold: Home's requests, the
// Inbox and the agents. `had` is a key for each thing that was in it, and this is what's left of that while it stays shut, or null once
// something new is there. `leaves(key)` says which ones, once they've gone, count as new when they come back.
export function staysShut(had, keys, leaves = (_key) => false) {
  if (keys.some((key) => !had.includes(key))) return null;
  const left = had.filter((key) => keys.includes(key) || !leaves(key));
  return left.length < had.length ? left : had;
}
