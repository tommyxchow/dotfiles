import { typeSize } from "./look.js";

// The serifs a doc can be read in, the one place they're listed: the menu on the page offers these (page-bar.js),
// Serif draws the picked one (page.js), and the installer gives Herdr each one's files (install-mods.sh, which reads
// each `folder` from here). To add one, put its files with their license, as OFL.txt, in a folder under
// fonts/, and an entry here. Remove just the entry to stop offering and installing it. Already installed copies stay.
// A saved pick falls back to the first family, or Sans if none are left.
// - `value` is what a pick is saved as.
// - `family` is the text family inside the files. `headings` gives the 18px heading its own Bold.
//   `title` is a separate family with just Light so Herdr can't pick Bold for a page's title.
// - `section` is a section heading: Regular, and larger than a small heading, which is Bold (question 513). It has its size,
//   the height of its line, and the space over and under it. `family` is a cut drawn for that size, where the text's isn't one.
// - Herdr asks for 700 for bold in text and nothing can change that, but takes the nearest there is. So the text's family has
//   its regular, a SemiBold and both italics, and no Bold, which made a page look spotted. The small headings' have only a Bold,
//   and the sections' only a Regular, since nothing in one is slanted.
// - `twice` is for text and heading files whose optical size Windows repeats in the family name.
//   The separate Light title families have no size in their names.
// - `size` and `line` override the paragraph size and line height in look.js.
// - `answerTop` moves the answer and copy button to the middle of the heading's ink, in a section's and in a small one.
//   Measured at 1x on Windows.
// The first is what Serif means until another is picked.
export const SERIFS = [
  // Its makers' sizes are 7, 12, 36 and 72 points, and text here is 12.
  {
    value: "literata",
    label: "Literata",
    family: "Literata",
    headings: "Literata 36pt",
    title: "TC Title LT",
    section: { family: "TC Section LT", size: typeSize.serifHeading, line: 1.24, over: 40, under: 6 },
    size: 17, // An x is then 8.62px tall, with about 80 characters across the 640px column.
    folder: "literata",
    answerTop: [2, 0],
  },
  // At the smallest optical size (18), 600 has only 14% more ink across the stem of I than 400.
  // Use the release's 700 for the SemiBold slot and 900 for headings.
  {
    value: "merriweather",
    label: "Merriweather",
    family: "TC Text MW",
    headings: "TC Heading MW",
    title: "TC Title MW",
    // The text's own Regular is drawn for 18, and its letters are the largest of the three.
    section: { family: "TC Text MW", size: typeSize.serifHeading - 1, line: 1.3, over: 40, under: 6 },
    line: 1.7, // Its taller lowercase gets one more pixel between lines at 100% on Windows.
    answerTop: [0, -3],
    folder: "merriweather",
  },
  {
    value: "roboto",
    label: "Roboto Serif",
    family: "Roboto Serif 14pt",
    headings: "Roboto Serif 20pt",
    title: "TC Title RS",
    section: { family: "TC Section RS", size: typeSize.serifHeading, line: 1.24, over: 40, under: 6 },
    twice: true,
    answerTop: [0, -1],
    folder: "roboto-serif",
  },
];

// The family for each part of a page, by the name this system knows it by.
export function facesOf({ family, headings = family, title, section, twice = false }, windows) {
  const named = (name) => (twice && windows ? `${name} ${name.split(" ").at(-1)}` : name);
  return {
    text: named(family),
    headings: named(headings),
    title: title ?? named(headings),
    section: section?.family ?? named(headings),
  };
}
