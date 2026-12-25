// The texts in what a panel drew that can wrap and could end with one word alone on their last line, since nobody held that to the word before
// it (shared/pretty.js). One that's kept on a line by itself, or short enough for one anywhere, is left out.
import { RAW } from "./fake-modules/gpui-kit.mjs";

const { pretty } = await import("../shared/pretty.js"),
  { heldWords } = await import("../shared/quotes.js"),
  { textPx } = await import("../shared/lines.js");
const ONE_LINE = ["truncate", "whitespace_nowrap", "text_ellipsis"],
  CODE = /^(?:\s*(?:```|~~~)|\|)/,
  SHORT = 230; // What the narrowest place has for a line of 13px words.

export function looseIn(node, one = false, out = []) {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (typeof node !== "object") {
    const words = String(node);
    if (!one && textPx(words, 13) > SHORT && pretty(words) !== words) out.push(words);
    return out;
  }
  const own = node[RAW] ?? node,
    did = (name) => own.calls?.some(([call]) => call === name);
  if (own.kind === "text_view") {
    const { text } = own.arg;
    if (!CODE.test(text) && textPx(text, 13) > SHORT && heldWords(text) !== text) out.push(text);
    return out;
  }
  // One that doesn't shrink and has no width of its own is as wide as its words.
  const wide = did("flex_none") && !["w", "max_w", "w_full"].some(did),
    // A tooltip breaks its own lines, all about as long (tip-face.js), and nothing else says it wraps.
    now = one || wide || did("whitespace_normal") || ONE_LINE.some(did);
  for (const child of own.children ?? []) looseIn(child, now, out);
  return out;
}
