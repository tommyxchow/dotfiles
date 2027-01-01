// What this computer is doing in the made-up window, in place of the real one: stand-ins for the sidebar's machine.mjs, vitals.mjs, parts.mjs and
// leftovers.mjs, which read and can end real programs. The numbers are the Kitchen sink's (../parts/tc-parts/made-up.js).
import { readFileSync } from "node:fs";

// By itself, since the rest of that file draws.
const text = readFileSync(new URL("../parts/tc-parts/made-up.js", import.meta.url), "utf8");
const taken = (name) => {
  const at = new RegExp(`(?:const|,)\\s+${name} = \\{`).exec(text);
  if (!at) throw new Error(`parts/tc-parts/made-up.js no longer has ${name}`);
  // To the brace that closes it, over those inside.
  const from = at.index + at[0].length - 1;
  let end = from;
  for (let open = 0; end < text.length; end++) {
    if (text[end] === "{") open++;
    else if (text[end] === "}" && !--open) break;
  }
  return `const GB = 2 ** 30, ${name} = ${text.slice(from, end + 1)};`;
};
const says = (words) => `console.log(JSON.stringify(${words}));\n`;
const WAVE = "const wave = (n) => Math.round(n * (1 + Math.sin(Date.now() / 9000) / 6));\n"; // So the rings and the chart move.

export const machine = () =>
  `${WAVE}const [what, ...pids] = process.argv.slice(2);\n${says(`what === "closer" ? { swap: { used: 2.9 * 2 ** 30, total: 22 * 2 ** 30 }, by: Object.fromEntries(pids.map((pid, i) => [pid, (1.1 - i * 0.07) * 2 ** 30])) } : { at: Date.now(), busy: wave(34), memory: 62 }`)}`;
export const vitals = () =>
  `${WAVE}${taken("VITALS")}\n${says("{ ...VITALS, from: Date.now() - 2500, at: Date.now(), cpu: wave(VITALS.cpu), network: { down: wave(VITALS.network.down), up: wave(VITALS.network.up) } }")}`;
export const parts = () => `${taken("PARTS")}\n${says("PARTS")}`;
// Ending one only says so. They come back with the next look.
export const leftovers = (set) => {
  const left = set === "few" ? [] : ["vite", "jest", "jq"].slice(0, set === "heavy" ? 3 : 1);
  return `const [what, , which] = process.argv.slice(2),
  all = ${JSON.stringify(left)}.map((what, i) => ({ pid: 900_001 + i, at: new Date().setMinutes(0, 0, 0) - (i + 1) * 3_600_000, what, folder: "shop", bytes: 0.4 * 2 ** 30 }));
${says(`what === "end" ? JSON.parse(which) : what === "sweep" ? { left: all, ended: [] } : all`)}`;
};
