// How long a video is, on the small picture of its first frame, which says that it's one. With no ffmpeg nobody knows, and it's a play sign then.
// It's light on a shade of its own in both themes, as what's under it can be any color.

import { svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { lengthOf } from "./clip-length.js";
import { figures, figuresPx } from "./figures.js";
import { typeSize } from "./look.js";

const TALL = 16,
  SIDE = 4;
// The same as what goes in one's box: nothing for a picture.
export const lengthOn = (picture, wide, inset = undefined) =>
  picture?.clip ? [clipLength(picture.clip, wide, inset)] : [];
// In the corner of a picture `wide` across, `inset` from its edges.
export function clipLength(clip, wide, inset = 2) {
  const says = clip.seconds ? lengthOf(clip.seconds) : null,
    fits = says && figuresPx(says, typeSize.small) + 2 * SIDE + 2 * inset <= wide;
  return h_flex()
    .absolute()
    .left(inset)
    .bottom(inset)
    .h(TALL)
    .px(SIDE)
    .items_center()
    .rounded(4)
    .bg("#000000b3")
    .text_size(typeSize.small)
    .text_color("#ffffff")
    .child(fits ? figures(says, typeSize.small) : svg("mods/tc-docs/play.svg").size(10).text_color("#ffffff"));
}
