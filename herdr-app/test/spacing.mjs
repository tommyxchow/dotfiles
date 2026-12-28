// How far apart two things in a list are, by the margins, paddings and spacers between them. The made-up Herdr lays nothing out, so this adds
// up what the code asks for, and what a row holds counts for nothing.
import assert from "node:assert/strict";
import { find, kids, style } from "./fake-host.mjs";

const px = (el, ...names) => names.reduce((sum, name) => sum + (Number(style(el, name)) || 0), 0);

// `marks` says what a heading or a row is, by its id. Gives each in order as { id, over, line }, `over` the room between it and the one before and
// `line` whether a line parts them, and the room under the last, which ends at a line or the sidebar's end, as { id: null, line: true }.
export function spaced(root, marks) {
  const out = [];
  let room = 0,
    line = false;
  const walk = (el) => {
    if (!el || typeof el !== "object" || style(el, "absolute")) return;
    const id = el.elementId ?? "";
    room += px(el, "mt", "my");
    line ||= id.startsWith("rule-");
    if (marks(id)) {
      out.push({ id, over: room, line });
      room = 0;
      line = false;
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
  return [...out, { id: null, over: room, line: true }];
}

// Presses each heading in `root()` twice, and gives their ids. None may move as it's pressed, and what's under the last row of each goes by
// what's next: a heading stands further off than from a folded one, and a line as far as from a folded one, so it has as much room over it as under it. `heads` and `rows` tell which ids are which. A press has to be over at once (`setStill`).
export function pressEach({ root, cx, heads, rows }) {
  const look = () => spaced(root(), (id) => heads.test(id) || rows.test(id)),
    isHead = ({ id }) => id !== null && heads.test(id);
  // The room over a heading, and that under the last thing before the next one.
  const around = (id) => {
    const all = look(),
      at = all.findIndex((one) => one.id === id),
      next = all.findIndex((one, i) => i > at && (one.id === null || isHead(one)));
    return { over: all[at].over, opens: next > at + 1, under: all[next].over, line: all[next].line };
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
      assert.equal(open.under - shut.under, open.line ? 0 : 16 - 2, `${id} has the room under its last row`); // A heading has 2 under itself.
      assert.equal(style(find(root(), id), "h"), 28, `${id} is as tall as the others`);
      return id;
    });
}
