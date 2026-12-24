// The font docs are read in, as Aa on the page sets it. It's in Herdr's shared state, so every mod that draws a page has it
// at once and it's there after a restart. `font` is "allo" for Sans or "libron" for Serif, the first serif there was, and
// `serif` is which one that means (serifs.js).

import { shared } from "herdr";
import { takeOver } from "./once-in-settings.js";
import { read, write } from "./one-read.js";

const KEY = "tc.docs.font";
export const readingFont = () => read(KEY) ?? {};
export const setReadingFont = (change) => write(KEY, { ...shared(KEY), ...change });

export const takeOverFont = () =>
  takeOver(KEY, ({ docs_font: font, docs_serif: serif }) => ({ ...(font && { font }), ...(serif && { serif }) }));
