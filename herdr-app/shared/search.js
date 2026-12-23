// What the search icon and its shortcut open: our own search (tc-search), in place of Herdr's command list. To go
// back to Herdr's, make SEARCH `HERDRS` and run the installer, which points the shortcut at it too (set-keys.mjs).
// No Herdr imports, so Node can read it.

export const OURS = { name: "mod.open", args: { name: "tc-search" } };
export const HERDRS = { name: "app.palette", args: {} };
export const SEARCH = OURS;
// The same as a key in keys.json says it.
export const bindingOf = ({ name, args }) => [name, ...Object.values(args)].join(":");
