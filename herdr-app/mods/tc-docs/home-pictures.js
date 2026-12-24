// The picture an agent saved for its card, with a `card` line in the list its before and after is drawn from
// (plugins/tc/skills/uat/picture.mjs): the one spot worth a glance, with what's around it for the card at rest and whole for the one that
// opens. It's in card/ in a folder of the agent's own. Most agents have none, and their cards are words.

import { appHome, checking, home } from "herdr";
import * as fs from "fs/promises";
import { image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { imageCopier } from "./shared/doc-images.js";
import { isDark } from "./shared/look.js";
import { drawnFrom, inTheme, savedIn } from "./shared/spot.js";
import { foldersOf } from "./home-looks.js";
import { SAVED } from "./home-style.js";

// A picture is saved a few times a day, and asking is one small file read for each folder.
const EVERY_MS = 30_000;

// Shared by every Home, so one opened later draws whole at once: address -> { from, born, dark, light, full }, as spot.js has them.
// Kept for the next load too, or every card would lose its picture for a moment each time a file of ours is saved. Those are `unsure` until
// their copy is found, and nobody else's: after a restart another agent can have the address, but not have begun at the same moment.
const KEPT = "home.pictures";
const known = new Map();
try {
  for (const [address, it] of JSON.parse(localStorage.getItem(KEPT)) ?? []) known.set(address, { ...it, unsure: true });
} catch {
  /* None kept, or not ours. */
}
const copiesOf = ({ dark, light }) =>
  [dark, light].filter(Boolean).flatMap(({ small, big }) => [small.image, big.image]);
const COPIES = "card-images",
  copy = imageCopier(COPIES, () => [...known.values()].flatMap(copiesOf));
const there = async (it) => {
  const all = await fs.readdir(`${appHome()}/${COPIES}`).catch(() => []);
  return copiesOf(it).every((path) => all.includes(path.split("/").at(-1)));
};

// One whose small picture isn't the shape a card draws is none.
const saved = async (folder) => {
  const it = await savedIn(folder);
  return it?.small[0] === SAVED[0] && it.small[1] === SAVED[1] ? it : null;
};

export class Pictures {
  constructor() {
    this.wanted = [];
    this.asked = null;
    this.at = 0;
  }

  // The agents with a card on the page. Asks at once when they're others than last time. Another computer's files aren't here.
  want(agents, cx = null) {
    this.wanted = agents.filter(({ address }) => !address.includes("/"));
    if (cx) this.tick(cx);
  }

  // One agent's picture as it was found, or null.
  whole({ address, born }) {
    const it = known.get(address);
    return it && !(it.unsure && it.born !== born) ? it : null;
  }
  // And in this theme, { image, width, height } in the pixels it's drawn at. One saved in the dark theme only is that in both.
  of(agent, size, dark) {
    return inTheme(this.whole(agent), size, dark);
  }

  // One agent's big picture whole across the top of a card `wide` px wide, { el, high }, or null with none. The room is as tall as the picture,
  // between `least` and `most`. `corner` is how round the card's top is. A picture with its own corners that near is as round, since a card
  // doesn't cut what's in it.
  across(t, agent, wide, { least, most }, corner) {
    const it = this.of(agent, "big", isDark(t));
    if (!it) return null;
    const high = Math.min(most, Math.max(least, it.height)),
      near = Math.max(wide - it.width, high - it.height) / 2 < corner;
    return {
      high,
      el: h_flex()
        .flex_none()
        .w(wide)
        .h(high)
        .items_center()
        .justify_center()
        .bg(t.background)
        .rounded_t(corner)
        .child(
          image(it.image)
            .w(it.width)
            .h(it.height)
            .flex_none()
            .when(near, (el) => el.rounded_t(corner)),
        ),
    };
  }

  tick(cx, now = Date.now()) {
    const who = this.wanted
      .map(({ address }) => address)
      .sort()
      .join("\n");
    if (!who || (who === this.asked && now - this.at < EVERY_MS)) return;
    this.asked = who;
    this.at = now;
    const wanted = this.wanted;
    cx.spawn(async (cx) => {
      if ((await Promise.all(wanted.map((agent) => this.find(agent, cx)))).some(Boolean)) {
        this.keep();
        cx.notify();
      }
    });
  }

  // The last hundred, far more than run in a day.
  keep() {
    if (!checking())
      localStorage.setItem(
        KEPT,
        JSON.stringify([...known].slice(-100).map(([address, { unsure, ...it }]) => [address, it])),
      );
  }

  // True when what its card shows changed.
  async find(agent, cx) {
    const all = (await Promise.all(foldersOf(agent, home()).map(saved))).filter(Boolean),
      was = known.get(agent.address);
    // One from before it began is an earlier session's of the same name.
    const it = all.filter(({ at }) => at >= (agent.born ?? 0)).sort((a, b) => b.at - a.at)[0];
    if (!it) return known.delete(agent.address);
    const from = `${it.folder} ${it.at}`;
    if (was?.from === from && (!was.unsure || (was.born === agent.born && (await there(was))))) {
      delete was.unsure;
      return false;
    }
    const drawn = await drawnFrom(it, copy, (ms) => cx.sleep(ms));
    if (drawn) known.set(agent.address, { from, born: agent.born, ...drawn });
    return Boolean(drawn);
  }
}
