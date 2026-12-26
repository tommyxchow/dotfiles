// Draws the picture of question 845: node ~/.claude/skills/uat/picture.mjs for-tommy/845-animals/picture.mjs for-tommy/845-animals/animals.png
import { readFileSync } from "node:fs";

const at = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const ANIMALS = ["seal", "giraffe", "tiger", "lion", "cat", "dog", "wolf", "rhino"];
const WORN = JSON.parse(at("today/worn.json"));
const PAGES = { dark: ["#0a0a0a", "#1c1b1a", "#cecdc3"], light: ["#f4f4f2", "#edece7", "#1c1b1a"] };
const sized = (svg, times) =>
  svg.replace(
    /width="(\d+)" height="(\d+)"/,
    (_, w, h) => `width="${w * times}" height="${h * times}" shape-rendering="crispEdges"`,
  );
const now = (name, small) => at(`../../herdr-app/mods/tc-docs/animal-${name}-${small ? 14 : "stands"}.svg`);
// The app draws the figure in Claude's color, so this does too.
const was = (name, small) =>
  at(`today/claude-${small ? 14 : 30}.svg`).replace("<svg", '<svg style="color:#D97757;fill:#D97757"') +
  at(`today/${WORN[name]}${small ? "-14" : ""}.svg`);
const cell = (html, w) =>
  `<div style="position:relative;width:${w}px;display:flex;justify-content:center;align-items:end">${html}</div>`;
const stack = (svg, times) => {
  const size = Number(svg.match(/width="(\d+)"/)[1]);
  const parts = svg.match(/<svg[\s\S]*?<\/svg>/g).map((one) => sized(one, times));
  return parts.length === 1
    ? parts[0]
    : `<div style="position:relative;width:${size * times}px;height:${size * times}px">${parts.map((one) => `<div style="position:absolute;inset:0">${one}</div>`).join("")}</div>`;
};
const eight = (theme, of) => {
  const [page, card, ink] = PAGES[theme],
    line = (bg, small, times) =>
      `<div style="background:${bg};display:flex;gap:4px;padding:12px 10px;align-items:end">${ANIMALS.map((name) => cell(stack(of(name, small), times), 80)).join("")}</div>`;
  return `<div style="color:${ink};font:13px Inter,sans-serif;width:688px">${line(page, true, 1)}${line(page, true, 4)}${line(card, false, 1)}${line(card, false, 2)}
    <div style="background:${card};display:flex;gap:4px;padding:0 10px 12px">${ANIMALS.map((name) => cell(name[0].toUpperCase() + name.slice(1), 80)).join("")}</div></div>`;
};
const pair = (theme) => [
  { html: eight(theme, was), w: 688, h: 300, cap: "Today: one figure in eight costumes" },
  { html: eight(theme, now), w: 688, h: 300, cap: "New: eight animals" },
];
const both = (theme, crop) => [
  { img: `today-${theme}.png`, crop: crop[0], cap: "Today" },
  { img: `new-${theme}.png`, crop: crop[1], cap: "New" },
];

export default {
  title: "Every agent is its animal, whatever program it runs",
  note: "Each block has the list's size and the card's size, as they are and enlarged. The rest is the real window with made-up work.",
  rows: [
    "The regular eight, dark",
    pair("dark"),
    "The regular eight, light",
    pair("light"),
    "In the list",
    both("dark", [
      [0, 700, 576, 112],
      [0, 700, 576, 112],
    ]),
    both("light", [
      [0, 700, 576, 112],
      [0, 700, 576, 112],
    ]),
    "On a card",
    both("dark", [
      [626, 1156, 540, 116],
      [626, 1156, 540, 116],
    ]),
    both("light", [
      [626, 1156, 540, 116],
      [626, 1156, 540, 116],
    ]),
    "On the hills",
    both("dark", [
      [0, 1964, 576, 140],
      [0, 1964, 576, 140],
    ]),
  ],
  foot: "Today's figures already stand here under their new names. The hills keep their own light in both themes, and the moves are in moves.gif beside this.",
};
