// The serifs a doc can be read in, the one place they're listed: the menu on the page offers these (page-bar.js),
// Serif draws the picked one (page.js), and the installer gives Herdr each one's files (install-mods.sh, which reads
// each `folder` from here). To add one, put its files with their license, as OFL.txt, in a folder under
// fonts/, and an entry here. Remove just the entry to stop offering and installing it. Already installed copies stay.
// A saved pick falls back to the first family, or Sans if none are left.
// - `value` is what a pick is saved as.
// - `family` is the text's, the name inside the font's files. Most of these are drawn anew for each size, sturdier and more open
//   for small text and finer for big, as a family each, so the headings, 18 and 22, and the title, 30, name their own: `headings`, and `title`
//   where that's another one again. One without them is one drawing at every size.
// - Herdr asks for 700 for bold in text and nothing can change that, but takes the nearest there is. So the text's family has
//   its regular, a SemiBold and both italics, and no Bold, which made a page look spotted. The headings' have only a Bold, since
//   nothing in one is slanted.
// - `twice` is for one whose files say their size in a way that Windows puts in the family's name once more.
// - `size` changes the 16px body only where a line runs long. Bitter fits 88 characters to Literata's 85 and Roboto's 79
//   on the same page at 16px. At 17px it fits 83.
// - `answerTop` moves the answer and copy button to the middle of the heading's ink at 22 and 18px.
//   Measured at 1x on Windows. Sans and Besley use the same offsets.
// The first is what Serif means until another is picked.
export const SERIFS = [
  // Its makers' sizes are 7, 12, 36 and 72 points, and text here is 12.
  {
    value: "literata",
    label: "Literata",
    family: "Literata",
    headings: "Literata 36pt",
    folder: "literata",
    answerTop: [1, 0],
  },
  {
    value: "roboto",
    label: "Roboto Serif",
    family: "Roboto Serif 14pt",
    headings: "Roboto Serif 20pt",
    twice: true,
    answerTop: [-1, -1],
    folder: "roboto-serif",
  },
  // At the smallest optical size (18), 600 has only 14% more ink across the stem of I than 400.
  // Use the release's 700 for the SemiBold slot and 900 for headings.
  {
    value: "merriweather",
    label: "Merriweather",
    family: "TC Text MW",
    headings: "TC Heading MW",
    answerTop: [-3, -3],
    folder: "merriweather",
  },
  {
    value: "bitter",
    label: "Bitter",
    family: "Bitter Pro",
    headings: "TC Heading BT",
    folder: "bitter",
    size: 17,
    answerTop: [1, 0],
  },
  { value: "besley", label: "Besley", family: "Besley", headings: "TC Heading BS", folder: "besley" },
];

// The family for each part of a page, by the name this system knows it by.
export function facesOf({ family, headings = family, title = headings, twice = false }, windows) {
  const named = (name) => (twice && windows ? `${name} ${name.split(" ").at(-1)}` : name);
  return { text: named(family), headings: named(headings), title: named(title) };
}
