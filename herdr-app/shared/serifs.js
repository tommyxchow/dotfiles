// The serifs a doc can be read in, the one place they're listed: Aa on the page offers these (page-bar.js),
// Serif draws the picked one (page.js), and the installer gives Herdr each one's files (install-mods.sh, which reads
// each `folder` from here, a line at a time). To add one, put its files with their license, as OFL.txt, in a folder under
// fonts/, and an entry here; taking one out is deleting both and naming its files in the two installers (install-mods.sh,
// install-fonts.sh), and a pick of it goes back to the first.
// - `value` is what a pick is saved as.
// - `family` is the text's, the name inside the font's files. Most of these are drawn anew for each size, sturdier and more open
//   for small text and finer for big, as a family each, so the headings, 18 and 22, and the title, 30, name their own: `headings`, and `title`
//   where that's another one again. One without them is one drawing at every size.
// - Herdr asks for 700 for bold in text and nothing can change that, but takes the nearest there is. So the text's family has
//   its regular, a SemiBold and both italics, and no Bold, which made a page look spotted. The headings' have only a Bold, since
//   nothing in one is slanted. IBM Plex Serif has one family for both, so it keeps its Bold in text: without it, its headings would thin too.
// - `twice` is for one whose files say their size in a way that Windows puts in the family's name once more.
// The first is what Serif means until another is picked.
export const SERIFS = [
  // Its makers' sizes are 7, 12, 36 and 72 points, and text here is 12.
  { value: "literata", label: "Literata", family: "Literata", headings: "Literata 36pt", folder: "literata" },
  { value: "plex", label: "IBM Plex Serif", family: "IBM Plex Serif", folder: "ibm-plex-serif" },
  // Small Text is for 16, the plain name for 20 and Subhead for 32 (github.com/adobe-fonts/source-serif/discussions/148).
  {
    value: "source",
    label: "Source Serif 4",
    family: "Source Serif 4 SmText",
    headings: "Source Serif 4",
    title: "Source Serif 4 Subhead",
    folder: "source-serif-4",
  },
  {
    value: "roboto",
    label: "Roboto Serif",
    family: "Roboto Serif 14pt",
    headings: "Roboto Serif 20pt",
    twice: true,
    folder: "roboto-serif",
  },
];

// The family for each part of a page, by the name this system knows it by.
export function facesOf({ family, headings = family, title = headings, twice = false }, windows) {
  const named = (name) => (twice && windows ? `${name} ${name.split(" ").at(-1)}` : name);
  return { text: named(family), headings: named(headings), title: named(title) };
}
