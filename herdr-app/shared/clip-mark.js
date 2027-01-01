// How long a video is, on the small picture of its first frame, which says that it's one. With no ffmpeg nobody knows, and it's a play sign then.
// It's light on a shade of its own in both themes, as what's under it can be any color. A large one in a doc has the same (clip.js).

import { svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { lengthOf } from "./clip-length.js";
import { figures, figuresPx } from "./figures.js";
import { inCorner, typeSize } from "./look.js";

export const ON_PICTURE = /** @type {const} */ ({ shade: "#000000b3", words: "#ffffff" });
const TALL = 16,
  SIDE = 4;
// The same as what goes in one's box: nothing for a picture.
export const lengthOn = (picture, wide, round, line = 1) =>
  picture?.clip ? [clipLength(picture.clip, wide, round, line)] : [];
// In the corner of a picture `wide` across whose own corner is `round`, as far in as the button opposite. `line` is how much of that its place
// is in already: the 1px line of the box it's put in, 0 with none, or -1 where that box is 1px larger than the picture.
export function clipLength(clip, wide, round, line = 1) {
  const { gap, corner } = inCorner(round),
    inset = gap - line,
    says = clip.seconds ? lengthOf(clip.seconds) : null,
    fits = says && figuresPx(says, typeSize.small) + 2 * SIDE + 2 * inset <= wide;
  return h_flex()
    .absolute()
    .left(inset)
    .bottom(inset)
    .h(TALL)
    .px(SIDE)
    .items_center()
    .rounded(corner)
    .bg(ON_PICTURE.shade)
    .text_size(typeSize.small)
    .text_color(ON_PICTURE.words)
    .child(fits ? figures(says, typeSize.small) : svg("mods/tc-docs/play.svg").size(10).text_color(ON_PICTURE.words));
}
