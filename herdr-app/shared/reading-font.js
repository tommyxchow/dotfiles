// The font docs are read in, as Aa on the page sets it. It's in Herdr's shared state, so every mod that draws a page has it
// at once and it's there after a restart. `font` is "allo" for Sans or "libron" for Serif, the first serif there was, and
// `serif` is which one that means (serifs.js).

import { appHome, readTextFile, shared, setShared } from "herdr";
import { read, write } from "./one-read.js";

const KEY = "tc.docs.font";
export const readingFont = () => read(KEY) ?? {};
export const setReadingFont = (change) => write(KEY, { ...shared(KEY), ...change });

// Until December 2026 both were choices under Settings > Look, which Herdr keeps in settings.json even once a layout has no
// such choice. What was picked there is taken over once, and one made on the page meanwhile stands.
export async function takeOverFont() {
  if (shared(KEY)) return;
  try {
    const { docs_font: font, docs_serif: serif } =
      JSON.parse((await readTextFile(`${appHome()}/settings.json`)) ?? "{}").layouts?.[shared("layout")] ?? {};
    if (!shared(KEY)) setShared(KEY, { ...(font && { font }), ...(serif && { serif }) });
  } catch (e) {
    console.log(
      `tc-docs: the reading font saved in Settings couldn't be read, so it's tried again next time: ${e?.message ?? e}`,
    );
  }
}
