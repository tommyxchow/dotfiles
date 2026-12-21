// Points the shortcut for Herdr's command list at our search, or back (shared/search.js says which).
//
//   node herdr-app/set-keys.mjs <app home>/keys.json
//
// Prints the file with the change, or nothing when there's none to make; install-mods.sh writes it. Only the keys that
// open the other list change, and only while no key opens the wanted one. So SEARCH is how you go back: a shortcut put
// back by hand is switched again on the next install, unless another key opens our search.
// Herdr updates keys.json only while nobody has edited it, so from then on a new default key is added by hand
// (docs/resync.md).

import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { HERDRS, OURS, SEARCH, bindingOf } from "./shared/search.js";

export function withSearch(keys, search = SEARCH) {
  const want = bindingOf(search), other = bindingOf(search === OURS ? HERDRS : OURS), bound = Object.entries(keys.global ?? {});
  if (bound.some(([, action]) => action === want) || !bound.some(([, action]) => action === other)) return null;
  return { ...keys, global: Object.fromEntries(bound.map(([key, action]) => [key, action === other ? want : action])) };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const changed = withSearch(JSON.parse(readFileSync(process.argv[2], "utf8")));
  if (changed) console.log(JSON.stringify(changed, null, 2));
}
