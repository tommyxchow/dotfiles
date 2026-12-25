// The one picture with every way in it: node plugins/tc/skills/uat/picture.mjs for-tommy/numbers-page/all.mjs for-tommy/numbers-page/all.png
const HALF = [0, 0, 1920, 2160],
  FULL = [0, 0, 3840, 2160];
const row = (theme, size, crop, ...ways) =>
  ways.map(([file, cap, pick]) => ({ img: `${file}-${size}-${theme}.png`, crop, cap, pick }));
const PAGES = [
  ["1a-own-page", "1a: a page of its own", true],
  ["1b-in-activity", "1b: inside Activity"],
  ["1c-one-timeline", "1c: Activity as one timeline"],
];
const VIEWS = [
  ["2a-board", "2a: list and board", true],
  ["2b-list", "2b: the list alone, no switch"],
];
export default {
  title: "Where the numbers go, and a board for your requests",
  note: "Made-up numbers of a real size: 612 things shipped in a week, 90 requests in a day. Each one is also a picture of its own in this folder.",
  rows: [
    "1. Where do the numbers go? Half of a 4K screen",
    row("dark", "half", HALF, ...PAGES),
    "1. The same at full width",
    row("light", "full", FULL, ...PAGES),
    "2. Do your requests get a board? Half of a 4K screen",
    row("dark", "half", HALF, ...VIEWS),
    "2. The same at full width",
    row("light", "full", FULL, ...VIEWS),
  ],
};
