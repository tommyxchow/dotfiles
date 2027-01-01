// A number that rolls to its new value where it stands, up for more and down for less, like the counter of an old meter. For a count that means
// something and changes a few times an hour, in a place you look at. Never for a clock, a percent or tokens that tick while an agent works, nor code.
//
// Each digit is a slot one line high with a column behind it, and only a digit that changed moves. A column never goes back to its start
// while it moves: it counts on from where it is, so one draw starts it, and a number that changes again halfway goes on from there. What's drawn
// for the first time stands there at once, since Herdr moves only what it drew before. Nothing runs while it stands still.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { digitPx, figures } from "./figures.js";
import { HELD, ROLL, isStill } from "./motion.js";

// How long the digits before stay drawn, with room for a draw that comes late.
const ROLLS_MS = ROLL.duration + 400;

// What each number of a view shows, by its id.
const all = new WeakMap();
const ofView = (motion) => all.get(motion) ?? all.set(motion, new Map()).get(motion);

// The digits of `n` by their place from the right, each with where its column stands and the digits still on it.
function stateOf(t, id, n, now) {
  const kept = ofView(t.motion),
    was = kept.get(id),
    digits = [...String(n)].reverse();
  if (was?.n === n) {
    // Its column starts over under a new name once nobody can see that, so none grows through a day.
    if (was.at && now - was.at > ROLLS_MS) kept.set(id, { n, at: 0, turn: was.turn + 1, places: digits.map(fresh) });
    return kept.get(id);
  }
  const up = was && n > was.n ? 1 : -1,
    places = digits.map((digit, i) => {
      const its = was?.places[i];
      if (!its) return fresh(digit);
      if (its.on.get(its.stands) === digit) return its;
      const stands = its.stands + up,
        on = new Map([...its.on].filter(([at]) => Math.abs(at - stands) <= 2));
      return { stands, on: on.set(stands, digit) };
    });
  const is = { n, at: was ? now : 0, turn: was?.turn ?? 0, places };
  kept.set(id, is);
  return is;
}
const digitsOn = (digits, size, line) =>
  div().flex_none().h(line).line_height(`${line}px`).child(figures(digits, size));
const fresh = (digit) => ({ stands: 0, on: new Map([[0, digit]]) });

// `n`, a whole number, in digits of one width, `size` large on a line `line` high. Give each number of a view its own `id`, and one that
// counts something else from now on, like another project, another. `strong` is for one in the weight of a headline.
export function rolling(t, id, n, size, line, { strong = false, now = Date.now() } = {}) {
  if (isStill()) return digitsOn(n, size, line);
  const { at, turn, places } = stateOf(t, id, n, now),
    wide = digitPx(size, strong),
    policy = at && now - at < ROLLS_MS ? ROLL : HELD;
  return h_flex()
    .flex_none()
    .children(
      places
        .map(({ stands, on }, i) =>
          div()
            .relative()
            .flex_none()
            .w(wide)
            .h(line)
            .overflow_hidden()
            .child(
              div()
                .id(`roll-${id}-${turn}-${i}`)
                .absolute()
                .left(0)
                .top(-stands * line)
                .transition("top", policy)
                .children(
                  [...on].map(([at, digit]) =>
                    digitsOn(digit, size, line)
                      .absolute()
                      .left(0)
                      .top(at * line),
                  ),
                ),
            ),
        )
        .reverse(),
    );
}
