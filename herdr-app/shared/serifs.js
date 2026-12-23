// The serifs a doc can be read in, the one place they're listed: Settings > Look offers these (make-layout.mjs),
// Serif draws the picked one (page.js), and the installer gives Herdr each one's files (install-mods.sh, which reads
// `folder` from here a line at a time, so an entry stays on its own line). To add one, put its regular, bold and both
// italics with their license, as OFL.txt, in a folder under fonts/, and an entry here;
// taking one out is deleting both and having the two installers remove its files, as 529147f1 did, and a pick of it goes
// back to the first. Herdr's Settings takes six at most.
// - `value` is what a pick is saved as, `family` is the name inside the font's files.
// The first is what Serif means until another is picked.
export const SERIFS = [
  { value: "libron", label: "Libron", family: "Libron H", folder: "libron" },
  { value: "literata", label: "Literata", family: "Literata", folder: "literata" },
  { value: "plex", label: "IBM Plex Serif", family: "IBM Plex Serif", folder: "ibm-plex-serif" },
  { value: "platypi", label: "Platypi", family: "Platypi", folder: "platypi" },
  { value: "source", label: "Source Serif 4", family: "Source Serif 4", folder: "source-serif-4" },
];
