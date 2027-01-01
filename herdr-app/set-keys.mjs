// Points the shortcut for Herdr's command list at our search, or back (shared/search.js says which), and the ones that close, make
// or rename something at our own commands, which ask in our own box (shared/own-keys.js). Takes the key that goes to the next
// layout out, since one slip on it swaps the whole window.
//
//   node herdr-app/set-keys.mjs <app home>/keys.json
//
// Prints the file with the change, or nothing when there's none to make; install-mods.sh writes it. Only the keys that
// open the other list change, and only while no key opens the wanted one. So SEARCH is how you go back: a shortcut put
// back by hand is switched again on the next install, unless another key opens our search.
// Those keep their place under "global", which every other layout uses, and get a second line under
// "layout:tc", which wins over it there. A key moved or taken away under "global" takes its second line with it.
// Herdr updates keys.json only while nobody has edited it, so from then on a new default key is added by hand
// (docs/resync.md).

import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { OWN_KEYS, LAYOUT_KEYS, LISTENS } from "./shared/own-keys.js";
import { HERDRS, OURS, SEARCH, bindingOf } from "./shared/search.js";

export function withSearch(keys, search = SEARCH) {
  const want = bindingOf(search),
    other = bindingOf(search === OURS ? HERDRS : OURS),
    bound = Object.entries(keys.global ?? {});
  if (bound.some(([, action]) => action === want) || !bound.some(([, action]) => action === other)) return null;
  return { ...keys, global: Object.fromEntries(bound.map(([key, action]) => [key, action === other ? want : action])) };
}

// Herdr's keys we go without. Take one out of here before binding it by hand, or the next install drops it again.
const DROPPED = new Set(["layout.switch"]);
export function withoutDropped(keys) {
  const bound = Object.entries(keys.global ?? {}),
    kept = bound.filter(([, action]) => !DROPPED.has(commandOf(action)));
  return kept.length === bound.length ? null : { ...keys, global: Object.fromEntries(kept) };
}

// A key's command, whether it's written as "pane.close" or as { "command": "pane.close" }.
const commandOf = (action) => (action?.command && Object.keys(action).length === 1 ? action.command : action);

// A line of ours for a command that's gone goes too, or after a revert the key would do nothing.
export function withOwn(keys) {
  const ours = new Map(Object.entries(OWN_KEYS).map(([name, command]) => [command, `${LISTENS}.${name}`])),
    line = new RegExp(`^${LISTENS}\\.(close|rename|new)-`);
  const had = keys[LAYOUT_KEYS] ?? {},
    own = Object.entries(had).filter(([, action]) => !line.test(commandOf(action))),
    taken = new Set(own.map(([key]) => key));
  const want = Object.fromEntries([
    ...own,
    ...Object.entries(keys.global ?? {})
      .map(([key, action]) => [key, commandOf(action)])
      .filter(([key, command]) => ours.has(command) && !taken.has(key))
      .map(([key, command]) => [key, ours.get(command)]),
  ]);
  if (
    Object.keys(want).length === Object.keys(had).length &&
    Object.entries(want).every(([key, action]) => had[key] === action)
  )
    return null;
  const { [LAYOUT_KEYS]: _had, ...rest } = keys;
  return Object.keys(want).length ? { ...rest, [LAYOUT_KEYS]: want } : rest;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const keys = JSON.parse(readFileSync(process.argv[2], "utf8")),
    changed = [withSearch, withoutDropped, withOwn].reduce((now, step) => step(now) ?? now, keys);
  if (changed !== keys) console.log(JSON.stringify(changed, null, 2));
}
