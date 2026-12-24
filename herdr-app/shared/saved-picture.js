// The picture an entry's agent saved for its card on Home (spot.js), for the entry's own card: where to find it, and how it's drawn.

import { image } from "gpui-kit";
import { pictureKind } from "./doc-images.js";
import { isDark } from "./look.js";
import { drawnFrom, inTheme, savedIn } from "./spot.js";

// Pictures a report names by where they are, in the order it does. The first is the one it says to look at. One on another machine is
// left out, since only looking for `//host/share` signs in to that host.
const PICTURE =
  /!\[[^\]]{0,300}\]\(<?([^)>]{1,300})>?\)|(?<![\w:/])(?:[A-Za-z]:|~)?[\\/][^\s`()<>"*|]{0,300}?(?: [^\s`()<>"*|]{1,100}?){0,6}?\.(?:png|jpe?g|gif|webp)\b/gi;
export const picturesOf = (report) =>
  [...new Set([...report.matchAll(PICTURE)].map(([whole, linked]) => linked ?? whole))].filter(
    (path) => pictureKind(path) && !/^(?:[\\/]{2}|[a-z][a-z+.-]+:)/i.test(path),
  );

// A picture belongs to what its agent finished within this long of saving it. One saved later is of other work.
const BEFORE = 24 * 3600_000,
  AFTER = 10 * 60_000;
// Whether one may still come for an entry with none.
export const mayCome = (entry) => Date.now() < entry.at + AFTER;
const folderOf = (path) => path.replace(/\\/g, "/").replace(/\/[^/]*$/, "");

// Finds an entry's, beside the first picture its report names or in its agent's folder, or null. `copy` puts it in the folder in Herdr's own
// that the view's mod has, one for all its views since each copier starts by emptying that (doc-images.js), and `home` is where the agents' folders are.
export const finder = (copy, home) => async (entry, report, sleep) => {
  const named = picturesOf(report ?? "")[0]?.replace(/^~(?=[\\/])/, home),
    folders = [
      ...new Set(
        [named && folderOf(named), /^[\w.-]+$/.test(entry.by) && `${home.replace(/\\/g, "/")}/docs/${entry.by}`].filter(
          Boolean,
        ),
      ),
    ];
  const [it] = (await Promise.all(folders.map(savedIn)))
    .filter((one) => one && one.at >= entry.at - BEFORE && one.at <= entry.at + AFTER)
    .sort((a, b) => b.at - a.at);
  return it ? drawnFrom(it, copy, sleep) : null;
};

// One as wide as `wide` at most, as { image, width, high }, or null with none.
export function fitted(t, saved, wide) {
  const it = inTheme(saved, "big", isDark(t));
  if (!it) return null;
  const width = Math.min(wide, it.width);
  return { image: it.image, width, high: Math.round((it.height * width) / it.width) };
}
// As an element, anew in each draw, since Herdr takes one only once.
export const drawn = (it) => image(it.image).w(it.width).h(it.high).flex_none();
