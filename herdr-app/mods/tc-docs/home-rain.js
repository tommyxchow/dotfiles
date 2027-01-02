// A light rain over the bay on Home, at the right end of the agents' land, on the same days as over the sidebar's hills (shared/weather.js). Herdr turns it by itself,
// so it asks for no draw, and like a firework it does so only in the page's own view, so home-rings.js draws it.
import { div } from "gpui-kit";
import { isDark } from "./shared/look.js";
import { LAND_PICTURES } from "./shared/sky.js";
import { turning } from "./shared/turning.js";
import { FALLS, RAIN, rainFile, weatherAt } from "./shared/weather.js";

const CELL = 2,
  FOOT = 24, // In cells over the land's foot, where the far shore is. Over whoever stands there it starts higher, so it's on nobody.
  LEAST = 24, // How high a sheet has to be, in px, to be worth showing.
  // How strong each sheet of it is, from the land's side to its end, so it starts and stops softly.
  SHEETS = ["24", "48", "60", "48"];

// As `firesOn` gives its own (home-fires.js), and null on a dry day.
export function rainOn(t, { room, up, over, short = false, now = Date.now() }) {
  if (weatherAt(now) !== "rain") return null;
  const from = Math.max(0, room - CELL * LAND_PICTURES.city),
    wide = Math.floor((room - from) / SHEETS.length),
    high = CELL * (short ? 30 : 46),
    color = isDark(t) ? "#c3d0e2" : "#5f7488";
  const top = CELL * FOOT + high,
    sheets = SHEETS.flatMap((part, i) => {
      const x = from + i * wide,
        foot = Math.max(
          CELL * FOOT,
          ...over.filter((box) => x < box.x + box.w && box.x < x + wide).map((box) => box.y + box.h),
        );
      return top - foot < LEAST ? [] : [{ x, part, foot, ms: 11_000 + 1300 * i }];
    });
  return {
    key: "rain",
    up,
    left: 0,
    high: top,
    looks: JSON.stringify(["rain", color, wide, high, sheets]),
    draw: () =>
      div().children(
        sheets.map(({ x, part, foot, ms }) =>
          turning({ ...RAIN, file: rainFile, wide, tall: top - foot, color: color + part, ms, turned: FALLS })
            .absolute()
            .left(x)
            .bottom(foot),
        ),
      ),
  };
}
