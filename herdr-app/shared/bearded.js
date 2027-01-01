// The Bearded themes, BeardedBear's for VS Code, in Herdr's theme picker: this is the one list of them.
// Each is its name there and its file in the extension, so to swap one, change its line, and the next install does the rest (bearded.mjs).
// The names leave out "Bearded", since the picker cuts one off after about 13 letters and most would read the same. It has them in the order of the alphabet, whatever the order here.
export const BEARDED = [
  ["Monokai Black", "monokai-black"],
  ["OLED", "oled"],
];
// Every theme we support, and the one list of them for whatever offers a choice (tc-search/commands.js). Herdr's own name none of our colors
// (ROLES in look.js), so ours only keep them readable for somebody who has one on.
export const OUR_THEMES = ["tidy-dark", "tidy-light", ...BEARDED.map(([name]) => name)];
