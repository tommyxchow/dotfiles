// The close-ups of the pins and areas in the comments of one send, which tc-docs/close-up.mjs cuts from their pictures.

import { appHome, writeTextFile } from "herdr";
import { resolvePath } from "./markdown.js";
import { helperOnPc, seenOnPc } from "./where.js";

const LIMIT_MS = 20_000; // For all of one send's, which take about a second.
const homeOf = () => appHome().replace(/\\/g, "/");

// What it takes to cut one: the copy of the picture that was on screen, and the picture itself, `src` in the doc at `path`. What's marked before
// the whole picture is there is on the page's own copy (doc-pictures.js), whose name begins with which version of the file it's of. A mark
// never changes which it says: a send knows it by all that's in it, so a name that came later left one unsent, or sent it twice.
const PAGES = /^[0-9a-f]{16}[-.]/;
export const isPagesCopy = (file) => PAGES.test(file?.split("/").at(-1) ?? "");
export const pinOf = ({ id, on: { spot } }, path, src = spot.src) => ({
  id,
  files: [
    `${homeOf()}/${isPagesCopy(spot.file) ? "docs-ready" : "docs-images"}/${spot.file}`,
    seenOnPc(resolvePath(src, path) ?? ""),
  ],
  x: spot.x,
  y: spot.y,
  area: spot.area,
  shape: spot.shape,
  ink: spot.ink,
  of: spot.of,
  second: spot.second, // Of a video.
});
// By the comment's id, as close-up.mjs has them. One that couldn't be cut is left out, and stops no send: its comment still says its spot.
export async function closeUps(pins) {
  if (!pins.length) return {};
  const home = homeOf();
  try {
    let asks = JSON.stringify({ folder: `${home}/close-ups`, pins });
    // Windows takes 32,000 characters with a command, and a lot of ink is more than that. The script deletes the file.
    if (asks.length > 20_000) {
      const file = `${home}/close-ups-${pins[0].id}.json`;
      await writeTextFile(file, asks, null);
      asks = file;
    }
    const { code, stdout, stderr } = await helperOnPc("tc-docs/close-up.mjs", [asks], {
      timeout: LIMIT_MS,
    });
    if (stderr?.trim()) console.log(`tc-docs: ${stderr.trim()}`);
    return code === 0 ? JSON.parse(stdout) : {};
  } catch (e) {
    console.log(`tc-docs: no close-ups: ${e?.message ?? e}`);
    return {};
  }
}
