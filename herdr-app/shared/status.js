// Green as words, counts and letters. In light the plain green is 4.3:1 on a panel and 3.9:1 on the
// sidebar, pale beside the red's 6.1:1, and the theme's bright green is a deeper one at 5.9:1. In dark
// the bright one is lighter and reads as glare while the plain one is 6.1:1, so the deeper of the two
// always wins. The red needs no such step: its plain shade is about as clear as this in light.
const lightness = (hex) => [0.2126, 0.7152, 0.0722].reduce((sum, part, i) => sum + part * (parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255) ** 2.2, 0);
export const greenText = (t) => (lightness(t.ansi10) < lightness(t.ansi2) ? t.ansi10 : t.ansi2);

// A file's git status letter's color, the same in Changes and Files: added green, deleted or
// conflicted red, renamed or copied blue, and modified amber, as GitHub and VS Code draw it,
// so a modified file never reads as a deleted one.
export const statusColor = (status, t) =>
  status === "A" ? greenText(t) : status === "D" || status === "U" ? t.ansi1 : status === "R" || status === "C" ? t.ansi4 : t.ansi3;
// Amber words take the brighter of the theme's two, which reads at this size.
export const amberText = (t) => t.ansi11;
