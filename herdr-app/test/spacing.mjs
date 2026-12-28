// How far apart two things in a list are, by the margins, paddings and spacers between them. The made-up Herdr lays nothing out, so this adds
// up what the code asks for, and what a row holds counts for nothing.
import assert from "node:assert/strict";
import { find, kids, style } from "./fake-host.mjs";

const px = (el, ...names) => names.reduce((sum, name) => sum + (Number(style(el, name)) || 0), 0);

// `marks` says what a heading or a row is, by its id. Gives each in order as { id, over }, `over` the room between it and the one before,
// and the room under the last as { id: null }.
export function spaced(root, marks) {
  const out = [];
  let room = 0;
  const walk = (el) => {
    if (!el || typeof el !== "object" || style(el, "absolute")) return;
    const id = el.elementId ?? "";
    room += px(el, "mt", "my");
    if (marks(id)) {
      out.push({ id, over: room });
      room = 0;
    } else {
      const inside = kids(el).filter((kid) => kid && typeof kid === "object");
      room += px(el, "pt", "py");
      if (inside.length) inside.forEach(walk);
      else room += px(el, "h");
      room += px(el, "pb", "py");
    }
    room += px(el, "mb", "my");
  };
  walk(root);
  return [...out, { id: null, over: room }];
}

// Presses each heading in `root()` twice, and gives their ids. None may move as it's pressed, and the last row of each has the same room under
// it. `heads` and `rows` tell which ids are which. A press has to be over at once (`setStill`).
export function pressEach({ root, cx, heads, rows }) {
  const look = () => spaced(root(), (id) => heads.test(id) || rows.test(id)),
    isHead = ({ id }) => id !== null && heads.test(id);
  // The room over a heading, and that under the last thing before the next one.
  const around = (id) => {
    const all = look(),
      at = all.findIndex((one) => one.id === id),
      next = all.findIndex((one, i) => i > at && (one.id === null || isHead(one)));
    return { over: all[at].over, opens: next > at + 1, under: all[next].over };
  };
  return look()
    .filter(isHead)
    .map(({ id }) => {
      const seen = [0, 1].map(() => {
        const now = around(id);
        find(root(), id).handlers.on_click({}, cx);
        for (const fn of cx.after?.splice(0) ?? []) fn(cx);
        return now;
      });
      const [open, shut] = seen.toSorted((a, b) => Number(b.opens) - Number(a.opens));
      assert.deepEqual([open.opens, shut.opens], [true, false], `${id} opens and folds`);
      assert.equal(open.over, shut.over, `${id} stays where it was pressed`);
      assert.equal(open.under - shut.under, 16 - 2, `${id} has the room under its last row`); // A heading has 2 under itself.
      assert.equal(style(find(root(), id), "h"), 28, `${id} is as tall as the others`);
      return id;
    });
}
