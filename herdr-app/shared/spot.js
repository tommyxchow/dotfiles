// The picture an agent saved for a card, with a `card` line in the list its before and after is drawn from
// (plugins/tc/skills/uat/picture.mjs): the one spot worth a glance, for each theme, `big` for a card that opened and `small`
// for one at rest. It's in card/ in a folder of the agent's own.

import * as fs from "fs/promises";

const SIZES = ["small", "big"];

// What card.json says, with its folder, or null for one that's missing, half written or not ours.
export async function savedIn(folder) {
  if (/^[\\/]{2}/.test(folder)) return null; // On another machine, which only looking would sign in to.
  try {
    const it = JSON.parse(await fs.readFile(`${folder}/card/card.json`, "utf8"));
    return typeof it.at === "number" && SIZES.every((name) => it[name]?.length === 2 && it[name].every((px) => px > 0))
      ? { ...it, folder }
      : null;
  } catch {
    return null;
  }
}

// It copied to where Herdr can draw it, as { dark, light }, each { small, big } of { image, width, height } in the pixels it's drawn at.
// `light` is null for one saved in the dark theme only. Null when a file is being written: the next look has it.
export async function drawnFrom(it, copy, sleep) {
  const theme = async (name) =>
    Object.fromEntries(
      await Promise.all(
        SIZES.map(async (size) => [
          size,
          {
            image: (await copy(`${it.folder}/card/${name}-${size}.png`, null, sleep)).path,
            width: it[size][0] / 2,
            height: it[size][1] / 2,
          },
        ]),
      ),
    );
  try {
    return { dark: await theme("dark"), light: it.light ? await theme("light") : null };
  } catch {
    return null;
  }
}
export const inTheme = (it, size, dark) => (it && (dark ? it.dark : (it.light ?? it.dark))[size]) || null;
