// The picture an agent saved for its card, with a `card` line in the list its before and after is drawn from
// (plugins/tc/skills/uat/picture.mjs): the one spot worth a glance, whole, in one size for the card at rest and one for the one that
// opens. It's in card/ in a folder of the agent's own. Most agents have none, and their cards are words.

import { appHome, checking, home } from "herdr";
import * as fs from "fs/promises";
import { image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { imageCopier } from "./shared/doc-images.js";
import { isDark, lookOf } from "./shared/look.js";
import { drawnFrom, inTheme, savedIn } from "./shared/spot.js";
import { asksFor } from "./shared/stalls.js";
import { foldersOf } from "./home-looks.js";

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

  // One agent's picture whole in a `frame` of { wide, high }, as { el, wide, high } with the frame's edge, or null with none. Every picture
  // has the same frame there and stands in its middle, on its own color, so the frame reads as one picture. One with its own corners near
  // the frame's is as round, since a frame doesn't cut what's in it. `corner` is for a frame near the corner of a box.
  framed(t, agent, size, frame, corner = lookOf(t).corner) {
    const it = this.of(agent, size, isDark(t));
    if (!it) return null;
    const by = Math.min(1, frame.wide / it.width, frame.high / it.height),
      [width, height] = [it.width, it.height].map((px) => Math.round(px * by)),
      near = Math.max(frame.wide - width, frame.high - height) / 2 < corner,
      [wide, high] = [frame.wide + 2, frame.high + 2]; // Its edge is inside its size.
    return {
      wide,
      high,
      el: h_flex()
        .flex_none()
        .w(wide)
        .h(high)
        .items_center()
        .justify_center()
        .bg(it.ground ?? t.background)
        .rounded(corner)
        .border_1()
        .border_color(lookOf(t).line)
        .child(
          image(it.image)
            .w(width)
            .h(height)
            .flex_none()
            .when(near, (el) => el.rounded(corner - 1)),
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
        asksFor("a picture on Home", cx);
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
    const all = (await Promise.all(foldersOf(agent, home()).map(savedIn))).filter(Boolean),
      was = known.get(agent.address);
    // Only its own finished work: one saved before 12/24 doesn't say what it's of, one from before it began is an earlier session's of the
    // same name, and in a folder two sessions share one can be the other's.
    const it = all
      .filter(({ at, after, by }) => after && at >= (agent.born ?? 0) && (!by || by === agent.address))
      .sort((a, b) => b.at - a.at)[0];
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
