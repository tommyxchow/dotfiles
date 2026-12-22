// The picture an agent saved for its card, with a `card` line in the list its before and after is drawn from
// (plugins/tc/skills/uat/picture.mjs): the one spot worth a glance, with what's around it for the card at rest and whole for the one that
// opens. It's in card/ in a folder of the agent's own. Most agents have none, and their cards are words.

import { home } from "herdr";
import * as fs from "fs/promises";
import { image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { imageCopier } from "./shared/doc-images.js";
import { isDark } from "./shared/look.js";
import { foldersOf } from "./home-looks.js";
import { PICTURE } from "./home-style.js";

// A picture is saved a few times a day, and asking is one small file read for each folder.
const EVERY_MS = 30_000;
const SIZES = ["small", "big"];

// Shared by every Home, so one opened later draws whole at once: address -> { from, dark, light }, each { small, big } of { image, width, height }.
const known = new Map();
const copy = imageCopier("card-images");

// What card.json says, or null for one that's missing, half written or not ours, or whose small one isn't the shape a card draws.
async function saved(folder) {
  try {
    const it = JSON.parse(await fs.readFile(`${folder}/card/card.json`, "utf8")), sizes = SIZES.map((name) => it[name]);
    return typeof it.at === "number" && sizes.every((size) => size?.length === 2 && size.every((px) => px > 0)) && it.small[0] === 2 * PICTURE.wide && it.small[1] === 2 * PICTURE.high ? { ...it, folder } : null;
  } catch { return null; }
}

export class Pictures {
  constructor() { this.wanted = []; this.asked = null; this.at = 0; }

  // The agents with a card on the page. Asks at once when they're others than last time. Another computer's files aren't here.
  want(agents, cx = null) { this.wanted = agents.filter(({ address }) => !address.includes("/")); if (cx) this.tick(cx); }

  // One agent's picture in this theme, { image, width, height } in the pixels it's drawn at, or null. One saved in the dark theme only is that in both.
  of({ address }, size, dark) { const it = known.get(address); return (it && (dark ? it.dark : it.light ?? it.dark)[size]) || null; }

  // One agent's big picture whole across the top of a card `wide` px wide, { el, high }, or null with none. The room is as tall as the picture,
  // between `least` and `most`. `corner` is how round the card's top is. A picture with its own corners that near is as round, since a card
  // doesn't cut what's in it.
  across(t, agent, wide, { least, most }, corner) {
    const it = this.of(agent, "big", isDark(t));
    if (!it) return null;
    const high = Math.min(most, Math.max(least, it.height)), near = Math.max(wide - it.width, high - it.height) / 2 < corner;
    return { high, el: h_flex().flex_none().w(wide).h(high).items_center().justify_center().bg(t.background).rounded_t(corner)
      .child(image(it.image).w(it.width).h(it.height).flex_none().when(near, (el) => el.rounded_t(corner))) };
  }

  tick(cx, now = Date.now()) {
    const who = this.wanted.map(({ address }) => address).sort().join("\n");
    if (!who || (who === this.asked && now - this.at < EVERY_MS)) return;
    this.asked = who; this.at = now;
    const wanted = this.wanted;
    cx.spawn(async (cx) => { if ((await Promise.all(wanted.map((agent) => this.find(agent, cx)))).some(Boolean)) cx.notify(); });
  }

  // True when what its card shows changed.
  async find(agent, cx) {
    const all = (await Promise.all(foldersOf(agent, home()).map(saved))).filter(Boolean), was = known.get(agent.address);
    // One from before it began is an earlier session's of the same name.
    const it = all.filter(({ at }) => at >= (agent.born ?? 0)).sort((a, b) => b.at - a.at)[0];
    if (!it) return known.delete(agent.address);
    const from = `${it.folder} ${it.at}`;
    if (was?.from === from) return false;
    const theme = async (name) => Object.fromEntries(await Promise.all(SIZES.map(async (size) => [size, { image: (await copy(`${it.folder}/card/${name}-${size}.png`, null, (ms) => cx.sleep(ms))).path, width: it[size][0] / 2, height: it[size][1] / 2 }])));
    try { known.set(agent.address, { from, dark: await theme("dark"), light: it.light ? await theme("light") : null }); return true; } catch { return false; } // Being written: the next look has it.
  }
}
