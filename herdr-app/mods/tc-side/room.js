// How many rows each of the sidebar's sections shows of its own, and how the room under them is shared: each has a few to start with, and what's
// left goes a row at a time to the one that has the fewest. So two long ones end up as tall as each other, and a short one leaves the others
// what it doesn't need.

import { ROW } from "./shared/look.js";

// A list of `rows`, each as tall as it's drawn, which shows `least` of them however little room there is. What has to be in sight is part of that.
// It never holds back just one, since the button for the rest takes its room. `under` is how tall what always stands under them is, which isn't
// part of what's shared.
/** @typedef {{ id: string, least: number, rows: number[], under?: number }} List */

// How tall it is with `most` of them showing.
/** @param {List} list @param {number} most */
const tallAt = ({ rows }, most) =>
  most >= rows.length - 1
    ? rows.reduce((all, tall) => all + tall, 0)
    : rows.slice(0, most).reduce((all, tall) => all + tall, ROW);
export const leastTall = (list) => tallAt(list, list.least);

/** @param {List[]} lists @param {number} room @returns {Record<string, number>} */
function filled(lists, room) {
  const has = new Map(lists.map((list) => [list, list.least]));
  let left = room - lists.reduce((all, list) => all + leastTall(list), 0),
    next = lists;
  for (;;) {
    next = next.filter((list) => has.get(list) < list.rows.length - 1);
    if (!next.length) return Object.fromEntries(lists.map((list) => [list.id, has.get(list)]));
    const list = next.reduce((few, other) => (has.get(other) < has.get(few) ? other : few)),
      { rows } = list,
      most = has.get(list),
      // The last one but one comes with the last, in place of the button.
      tall = rows[most] + (most + 2 === rows.length ? rows[most + 1] - ROW : 0);
    if (tall > left) next = next.filter((other) => other !== list);
    else {
      left -= tall;
      has.set(list, most + 1);
    }
  }
}

// How many rows each of `lists` may show in `room`, by its id. For one that has fewer it's how many it could have, so one more row there is
// in sight at once, and the others make way for it after.
/** @param {List[]} lists @param {number} room @returns {Record<string, number>} */
export function shares(lists, room) {
  const spare = Array(Math.ceil(Math.max(0, room) / ROW) + 2).fill(ROW),
    asIf = (list) => lists.map((one) => (one === list ? { ...one, rows: [...one.rows, ...spare] } : one));
  return Object.fromEntries(lists.map((list) => [list.id, filled(asIf(list), room)[list.id]]));
}
