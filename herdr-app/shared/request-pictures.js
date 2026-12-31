// Which of a request's links are pictures, and which of those is the one to show. It needs nothing of a window's, as `activity` reads it too
// (changed-parts.js).

export const PICTURE = /\.(?:png|jpe?g|gif|webp|svg|mp4|m4v|mov|webm|mkv)$/i; // A video too, by its first frame.
// The picture of how it was and the one of how it is, among a request's links, as [before, after], or null. Their names say it and are the same
// but for that, like `menu-before.webp` and `menu-after.webp`, or `menu-after.mp4`.
const nameOf = (link) =>
    link
      .replace(/\\/g, "/")
      .split("/")
      .at(-1)
      .toLowerCase()
      .replace(/\.\w+$/, ""),
  SIDE = { before: /(?<![a-z])before(?![a-z])/, after: /(?<![a-z])after(?![a-z])/ };
export function beforeAfter(links) {
  const pictures = links.filter((link) => PICTURE.test(link));
  for (const before of pictures) {
    const name = nameOf(before);
    if (!SIDE.before.test(name)) continue;
    const after = pictures.find((link) => {
      const its = nameOf(link);
      return SIDE.after.test(its) && its.replace(SIDE.after, "") === name.replace(SIDE.before, "");
    });
    if (after) return [before, after];
  }
  return null;
}
// The one that stands for what came of it where only one is shown: its first, but the after where that first one is only how it was.
export function resultIn(links) {
  const first = links.find((link) => PICTURE.test(link)),
    [before, after] = beforeAfter(links) ?? [];
  return first && first === before ? after : (first ?? null);
}
